import requests
import json
from fastapi import APIRouter, HTTPException
from datetime import datetime
from ..schemas import ChatRequest, ApiResponse, Message
from ..crud import create_message, get_messages
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

@router.post("/chat/send", response_model=ApiResponse)
async def send_msg(req: ChatRequest):
    print(API_KEY,API_URL)
    history = await get_messages(req.checkpointId)
    user_msg = Message(**req.dict(), type="user")
    saved_user = await create_message(user_msg)

    messages_payload = [
        {"role": "system", "content": "You are a helpful assistant."}
    ]
    for m in history:
        role = "user" if m["type"] == "user" else "assistant"
        messages_payload.append({
            "role": role,
            "content": m["content"]
        })
    messages_payload.append({
        "role": "user",
        "content": req.content
    })

    payload = {
        "model": MODEL_ID,
        "messages": messages_payload
    }
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=60)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise HTTPException(status_code=502, detail=f"AI request failed: {e}")

    if resp.status_code != 200:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"AI API returned {resp.status_code}: {resp.text}"
        )

    try:
        data = resp.json()
        choice = data.get("choices", [])
        if not choice:
            raise ValueError("No choices in AI response")
        msg = choice[0].get("message") or {}
        ai_content = msg.get("content", "").strip()
        if not ai_content:
            raise ValueError("Empty AI content")
    except (ValueError, json.JSONDecodeError) as e:
        raise HTTPException(status_code=500, detail=f"Error parsing AI response: {e}")

    ai_msg = Message(
        checkpointId=req.checkpointId,
        type="ai",
        content=ai_content,
        timestamp=datetime.utcnow()
    )
    saved_ai = await create_message(ai_msg)

    return ApiResponse(success=True, data={
        "userMessage": saved_user,
        "aiResponse": saved_ai
    })


@router.get("/chat/history", response_model=ApiResponse)
async def history(checkpointId: str):
    msgs = await get_messages(checkpointId)
    return ApiResponse(success=True, data={"messages": msgs})
