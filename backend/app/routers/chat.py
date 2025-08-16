import requests
import json
from fastapi import APIRouter, HTTPException, Response
from datetime import datetime
from ..schemas import ChatByLineRequest, ApiResponse, Message
from ..crud import create_message, get_messages
from app.config import settings
from ..database import db as _db
from pydantic import BaseModel

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

@router.post("/chat/send", response_model=ApiResponse)
async def send_msg(req: ChatByLineRequest):
    """
    输入: { "lineId": "...", "checkpointId": "...", "content": "...", "timestamp": "..." }
    行为:
      1) 通过 lineId 找到 milestone_lines 文档，取 legend（此线包含的 checkpointId 有序列表）
      2) 按 legend 顺序聚合整条线的历史消息，作为 GPT 的上下文
      3) 使用前端给的 checkpointId 作为“当前 checkpoint”，把本轮 user / ai 都保存到它下面
    返回: { userMessage, aiResponse }
    """
    db = _db

    line = await db.milestone_lines.find_one({"lineId": req.lineId})
    if not line:
        raise HTTPException(status_code=404, detail=f"lineId '{req.lineId}' 不存在")

    legend = list(map(str, (line.get("legend") or [])))
    if not legend:
        raise HTTPException(status_code=400, detail=f"lineId '{req.lineId}' 暂无 checkpoints（legend 为空）")

    if req.checkpointId not in legend:
        raise HTTPException(
            status_code=400,
            detail=f"checkpointId '{req.checkpointId}' 不在 lineId '{req.lineId}' 的 legend 中"
        )

    history = []
    for cp_id in legend:
        try:
            msgs = await get_messages(cp_id)
        except Exception:
            msgs = []
        for m in msgs:
            role = "user" if m.get("type") == "user" else "assistant"
            content = (m.get("content") or "").strip()
            if content:
                history.append({"role": role, "content": content})

    user_msg = Message(
        checkpointId=req.checkpointId,
        type="user",
        content=req.content,
        timestamp=req.timestamp
    )
    saved_user = await create_message(user_msg)

    messages_payload = [{"role": "system", "content": "You are a helpful assistant."}]
    messages_payload.extend(history)
    messages_payload.append({"role": "user", "content": req.content})

    payload = {"model": MODEL_ID, "messages": messages_payload}
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=60)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise HTTPException(status_code=502, detail=f"AI request failed: {e}")

    try:
        data = resp.json()
        choice = data.get("choices", [])
        if not choice:
            raise ValueError("No choices in AI response")
        msg = choice[0].get("message") or {}
        ai_content = (msg.get("content") or "").strip()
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
