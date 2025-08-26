import json
import httpx
import requests
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from datetime import datetime, timezone
from bson import ObjectId

from ..schemas import ChatByLineRequest, Message, ApiResponse
from ..crud import create_message, get_messages_by_checkpoint_id, get_messages
from ..database import db as _db
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5"

router = APIRouter()

@router.post("/chat/send")
async def send_msg_stream(req: ChatByLineRequest):
    """
    流式返回 AI 回复（SSE / text/event-stream）
    前端可用 fetch 流或 EventSource(仅GET)读取。
    """

    SYSTEM_PROMPT = """你是一个有帮助的助手。请**始终**用 GitHub-Flavored Markdown (GFM) 回复：
                    - 默认使用中文（除非用户另有要求）
                    - 合适时使用 # / ## 标题、列表与表格
                    - 代码用三反引号并标注语言：```python
                    - 不要把普通段落整体包在代码块里
                    """

    db = _db
    line = await db.milestone_lines.find_one({"lineId": req.lineId})
    if not line:
        raise HTTPException(status_code=404, detail=f"lineId '{req.lineId}' 不存在")
    legend = list(map(str, (line.get("legend") or [])))
    if not legend:
        raise HTTPException(status_code=400, detail=f"lineId '{req.lineId}' 暂无 milestones（legend 为空）")

    checkpoint_sequence: list[str] = []
    for mid in legend:
        try:
            oid = ObjectId(mid)
        except Exception:
            oid = mid
        ms_doc = await db.milestones.find_one({"_id": oid})
        if not ms_doc:
            continue
        for cp in (ms_doc.get("checkpoints") or []):
            checkpoint_sequence.append(str(cp))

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

    saved_user = await create_message(Message(
        checkpointId=req.checkpointId,
        type="user",
        content=req.content,
        timestamp=req.timestamp
    ))

    messages_payload = [{"role": "system", "content": SYSTEM_PROMPT}, *history,
                        {"role": "user", "content": f"{req.content}\n\n（请用 Markdown 回复）"}]
    payload = {"model": MODEL_ID, "messages": messages_payload, "stream": True}
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

    async def sse_event_generator():
        """
        逐块读取上游 SSE，并按 SSE 协议往前端发送：
        - event: start/delta/end/error
        - data: JSON 或文本
        """
        
        yield "event: start\ndata: {}\n\n"

        acc_chunks = []
        try:
            timeout = httpx.Timeout(600.0)
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream("POST", API_URL, headers=headers, json=payload) as r:
                    if r.status_code != 200:
                        body = await r.aread()
                        err = {"status": r.status_code, "body": body.decode("utf-8", "ignore")}
                        yield f"event: error\ndata: {json.dumps(err, ensure_ascii=False)}\n\n"
                        return

                    async for raw_line in r.aiter_lines():
                        if raw_line is None:
                            continue
                        line = raw_line.strip()
                        if not line:
                            continue

                        if line.startswith("data:"):
                            data_str = line[5:].strip()
                            if data_str == "[DONE]":
                                break

                            try:
                                jd = json.loads(data_str)
                                delta = (jd.get("choices", [{}])[0]
                                           .get("delta", {})
                                           .get("content", ""))
                                if delta:
                                    acc_chunks.append(delta)

                                    yield f"event: delta\ndata: {json.dumps(delta, ensure_ascii=False)}\n\n"
                            except Exception:

                                yield f"event: delta\ndata: {json.dumps(data_str, ensure_ascii=False)}\n\n"
        except Exception as e:
            yield f"event: error\ndata: {json.dumps({'message': str(e)}, ensure_ascii=False)}\n\n"
            return

        full_text = "".join(acc_chunks).strip()
        if full_text:
            ai_msg = Message(
                checkpointId=req.checkpointId,
                type="ai",
                content=full_text,
                timestamp=datetime.now(timezone.utc)
            )
            try:
                await create_message(ai_msg)
                yield f"event: end\ndata: {json.dumps({'saved': True}, ensure_ascii=False)}\n\n"
            except Exception as e:
                yield f"event: error\ndata: {json.dumps({'save_failed': str(e)}, ensure_ascii=False)}\n\n"
        else:
            yield "event: end\ndata: {\"saved\": false}\n\n"

    resp_headers = {
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }
    return StreamingResponse(
        sse_event_generator(),
        media_type="text/event-stream; charset=utf-8",
        headers=resp_headers
    )

@router.get("/chat/history", response_model=ApiResponse)
async def history(checkpointId: str):
    msgs = await get_messages(checkpointId)
    return ApiResponse(success=True, data={"messages": msgs})
