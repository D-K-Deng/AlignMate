import requests
import json
from fastapi import APIRouter, HTTPException, Response
from datetime import datetime, timezone
from ..schemas import ChatByLineRequest, ApiResponse, Message
from ..crud import create_message, get_messages, get_messages_by_checkpoint_id
from app.config import settings
from ..database import db as _db
from pydantic import BaseModel
from bson import ObjectId
API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5"

router = APIRouter()



@router.post("/chat/send", response_model=ApiResponse)
async def send_msg(req: ChatByLineRequest):
    """
    输入: { "lineId": "...", "checkpointId": "...", "content": "...", "timestamp": "..." }
    行为:
      1) 用 lineId 找到 milestone_lines，读取 legend
      2) 依次取每个 milestone 的 checkpoints
      3) 把本次用户消息保存到前端传入的 checkpointId 下，并把这条消息也作为最后一条 user 发给 GPT
    返回: { userMessage, aiResponse }
    """
    SYSTEM_PROMPT = """你是一个有帮助的助手。请**始终**用 GitHub-Flavored Markdown (GFM) 回复：
                    - 默认使用中文（除非用户另有要求）
                    - 合适时使用 # / ## 标题、列表与表格
                    - 代码用三反引号并标注语言：```python
                    - 不要把普通段落整体包在代码块里
                    """
    print("request:", req)
    db = _db
    line = await db.milestone_lines.find_one({"lineId": req.lineId})
    if not line:
        raise HTTPException(status_code=404, detail=f"lineId '{req.lineId}' 不存在")
    legend = list(map(str, (line.get("legend") or [])))
    if not legend:
        raise HTTPException(status_code=400, detail=f"lineId '{req.lineId}' 暂无 milestones（legend 为空）")

    print("legend:", legend)
    print("\n")

    checkpoint_sequence: list[str] = []
    for mid in legend:
        try:
            oid = ObjectId(mid)
        except Exception:
            oid = mid
        ms_doc = await db.milestones.find_one({"_id": oid})
        if not ms_doc:
            continue
        cps = ms_doc.get("checkpoints") or []
        for cp in cps:
            checkpoint_sequence.append(str(cp))

    if not checkpoint_sequence:
        checkpoint_sequence = []
    
    print("checkpoint_sequence:", checkpoint_sequence)
    print("\n")
    history = []
    for cp_id in checkpoint_sequence:
        try:
            msgs = await get_messages_by_checkpoint_id(cp_id)
        except Exception:
            msgs = []


        msgs = sorted(msgs, key=lambda m: m.get("timestamp") or "")
        for m in msgs:
            role = "user" if m.get("type") == "user" else "assistant"
            content = (m.get("content") or "").strip()
            if content:
                history.append({"role": role, "content": content})
                
    print("history:")        
    print(history)
    
    user_msg = Message(
        checkpointId=req.checkpointId,
        type="user",
        content=req.content,
        timestamp=req.timestamp
    )
    saved_user = await create_message(user_msg)

    messages_payload = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages_payload.extend(history)
    messages_payload.append({"role": "user", "content": f"{req.content}\n\n（请用 Markdown 回复）"})

    payload = {"model": MODEL_ID, "messages": messages_payload}
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=600)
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
        timestamp=datetime.now(timezone.utc)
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
