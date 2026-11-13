import json
import httpx
import requests
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from datetime import datetime, timezone
from bson import ObjectId

from ..schemas import ChatByLineRequest, Message, ApiResponse
from ..crud import create_message, get_messages_by_checkpoint_id, get_messages
from ..database import db as _db
from app.config import settings
from ..dependencies import require_username

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = settings.model_id

router = APIRouter()

@router.post("/chat/send")
async def send_msg_stream(
    req: ChatByLineRequest,
    username: str = Depends(require_username),
):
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
    line = await db.milestone_lines.find_one({"lineId": req.lineId, "username": username})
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
        ms_doc = await db.milestones.find_one({"_id": oid, "username": username})
        if not ms_doc:
            continue
        for cp in (ms_doc.get("checkpoints") or []):
            checkpoint_sequence.append(str(cp))

    history = []
    for cp_id in checkpoint_sequence:
        try:
            msgs = await get_messages_by_checkpoint_id(cp_id, username=username)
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
        timestamp=req.timestamp,
        username=username,
    ), username=username)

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

        acc_chunks: list[str] = []
        last_usage = None  # 缓存最后一个 usage，随 end 一起返回给前端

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
                        sse_line = raw_line.strip()
                        if not sse_line:
                            continue
                        if not sse_line.startswith("data:"):
                            # 只处理 data: 行，其他 SSE 字段直接忽略
                            continue

                        data_str = sse_line[5:].strip()
                        if data_str == "[DONE]":
                            break

                        # 尝试解析 JSON；OpenAI 的 SSE 分片是单行 JSON
                        try:
                            jd = json.loads(data_str)
                        except Exception:
                            # 非 JSON（不应出现），忽略而不是把它当 delta 发出去
                            continue

                        # 优先处理 usage（有些实现会在最后一个分片里给出 usage）
                        if "usage" in jd and jd.get("usage"):
                            last_usage = jd["usage"]

                        # 处理标准流式块：choices[0].delta.content
                        choices = jd.get("choices")
                        if isinstance(choices, list) and len(choices) > 0:
                            delta_obj = (choices[0] or {}).get("delta") or {}

                            # 有些分片只会带 role/tool_calls/finish_reason，不带 content
                            content_piece = delta_obj.get("content")
                            if content_piece:
                                acc_chunks.append(content_piece)
                                # 只把纯文本片段发给前端
                                yield f"event: delta\ndata: {json.dumps(content_piece, ensure_ascii=False)}\n\n"
                        # 其他字段（如 finish_reason、system_fingerprint 等）此处无需下发
        except Exception as e:
            yield f"event: error\ndata: {json.dumps({'message': str(e)}, ensure_ascii=False)}\n\n"
            return

        full_text = "".join(acc_chunks).strip()
        if full_text:
            ai_msg = Message(
                checkpointId=req.checkpointId,
                type="ai",
                content=full_text,
                timestamp=datetime.now(timezone.utc),
                username=username,
            )
            try:
                await create_message(ai_msg, username=username)
                # 在 end 里把 usage 一并返回给前端，便于展示或统计
                yield f"event: end\ndata: {json.dumps({'saved': True, 'usage': last_usage}, ensure_ascii=False)}\n\n"
            except Exception as e:
                yield f"event: error\ndata: {json.dumps({'save_failed': str(e)}, ensure_ascii=False)}\n\n"
        else:
            yield f"event: end\ndata: {json.dumps({'saved': False, 'usage': last_usage}, ensure_ascii=False)}\n\n"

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
async def history(
    checkpointId: str,
    username: str = Depends(require_username),
):
    msgs = await get_messages(checkpointId, username=username)
    return ApiResponse(success=True, data={"messages": msgs})
