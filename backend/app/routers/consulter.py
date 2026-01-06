import requests, json
from fastapi import APIRouter, Depends, HTTPException
from datetime import datetime, timezone
from typing import List
from bson import ObjectId
from ..schemas import (
    ApiResponse,
    IntentionSuggestion,
    IntentionsRequest,
    GenerateExpressionRequest,
    GenerateExpressionResponse,
    AcceptExpressionRequest,
    Message,
)
from ..crud import create_message
from ..database import settings
from app.config import settings
from ..database import db as _db
from ..dependencies import require_username

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

def _to_plain(o):
    if isinstance(o, ObjectId):
        return str(o)
    if isinstance(o, datetime):
        return o.isoformat()
    if isinstance(o, dict):
        return {k: _to_plain(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_to_plain(x) for x in o]
    return o



@router.post("/consulter/intentions", response_model=ApiResponse)
async def get_intentions(
    req: IntentionsRequest,
    username: str = Depends(require_username),
):
    db =_db
    payload = {
        "model": MODEL_ID,
        "messages": [
            {"role": "system", "content": 
"""你是一个意图识别引擎。请从用户问题中抽取 3~5 个互不重复、覆盖面尽量不同的可选意图。严格遵守以下要求：
1) 只输出 JSON 数组；不得输出任何解释、前后缀、代码块标记或额外字段。
2) 数组中每个元素仅包含两个字段：
   - "id": 以 "I1","I2","I3"… 递增的字符串；
   - "description": 用中文简洁描述该意图（不超过20个字，动宾短语，如“学习路线规划”“代码示例生成”）。
3) 保持与用户问题的语境一致；若信息不足，也要给出合理的泛化意图。
4) 输出必须是合法 JSON（UTF-8，无转义的多余引号/反斜杠），不能是 Markdown。
注意必须是json。"""},
            {"role": "user",   "content": req.question},
        ],
    }
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=15)
        resp.raise_for_status()
        data = resp.json()
        content = data["choices"][0]["message"]["content"].strip()
    except Exception as e:
        await db.consulter_logs.insert_one({
            "type": "intentions",
            "ok": False,
            "reason": str(e),
            "request": _to_plain(req.model_dump()),
            "username": username,
            "timestamp": datetime.now(timezone.utc),
        })
        raise HTTPException(status_code=500, detail=f"Intention API error: {e}")

    suggestions: list[IntentionSuggestion]
    try:
        parsed = json.loads(content)
        if isinstance(parsed, list):
            suggestions = [IntentionSuggestion(**item) for item in parsed]
        else:
            suggestions = [IntentionSuggestion(id="1", description=str(parsed))]
    except (json.JSONDecodeError, TypeError, ValueError) as err:
        suggestions = [IntentionSuggestion(id="1", description=content)]

    await db.consulter_logs.insert_one({
        "type": "intentions",
        "ok": True,
        "request": _to_plain(req.model_dump()),
        "raw_output": content,
        "parsed": [s.model_dump() for s in suggestions],
        "username": username,
        "timestamp": datetime.now(timezone.utc),
    })
    
    return ApiResponse(success=True, data={"allIntentions": suggestions})


@router.post("/consulter/generate", response_model=ApiResponse)
async def generate_expression(
    req: GenerateExpressionRequest,
    username: str = Depends(require_username),
):
    db = _db
    system_msg = f"""你是表达生成助手，
根据意图 {req.selectedIntentions} 和原始问题 “{req.originalQuestion}”，
给出一句完整的建议表达。
你是“表达改写器”。把“原始问题”和“选中意图”合并，生成一条可以直接发送给AI助理的指令式表达。
务必遵守：
1) 角色与口吻：从“用户”视角对助理发出请求，使用请求式/命令式（如“请…/帮我…/生成…/给出…”），
   不要与用户寒暄，不要说“我建议/当然可以/作为你的助手”，不要反问或闲聊。
2) 任务聚焦：覆盖选中意图的要点；若意图有多个，合并成一条清晰的请求，按先后逻辑组织。
3) 信息完整：保留原问题中的关键信息（实体、约束、上下文、输入输出要求、技术栈、边界条件）。
   信息缺失时，可引导性补充占位符（如“<开始日期>”）或给出合理默认，但不要多问用户问题。
4) 语言与长度：与原问题同语言；中文时控制在1~2句、30~120字；尽量具体，避免空泛。
5) 输出格式：只输出最终表达本身，不要加引号、前后缀、标题、项目符号或额外解释。只输出一条。
"""
    payload = {
        "model": MODEL_ID,
        "messages": [
            {"role": "system", "content": system_msg},
            {"role": "user", "content": req.originalQuestion},
        ],
    }
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=15)
        resp.raise_for_status()
        data = resp.json()
        expression = data["choices"][0]["message"]["content"].strip()
    except Exception as e:
        await db.consulter_logs.insert_one({
            "type": "generate",
            "ok": False,
            "reason": str(e),
            "request": _to_plain(req.model_dump()),
            "username": username,
            "timestamp": datetime.now(timezone.utc),
        })
        raise HTTPException(status_code=500, detail=f"Generate API error: {e}")

    conv_id = f"consulter-{datetime.now(timezone.utc).timestamp()}"
    ai_msg = Message(
        checkpointId=req.checkpointId,
        type="ai",
        content=expression,
        timestamp=datetime.now(timezone.utc),
        username=username,
    )
    await create_message(ai_msg, username=username)
    
    await db.consulter_logs.insert_one({
        "type": "generate",
        "ok": True,
        "request": _to_plain(req.model_dump()),
        "response": expression,
        "conversationId": conv_id,
        "linkedMessageId": getattr(ai_msg, "_id", None),  # 若 create_message 会回写 _id，可补上
        "isAccepted": False,
        "username": username,
        "timestamp": datetime.now(timezone.utc),
    })

    result = GenerateExpressionResponse(
        expression=expression,
        conversationId=conv_id,
    )
    return ApiResponse(success=True, data={"expression": result})


@router.post("/consulter/accept", response_model=ApiResponse)
async def accept_expression(
    req: AcceptExpressionRequest,
    username: str = Depends(require_username),
):
    db = _db
    query = {
        "type": "generate",
        "username": username,
    }
    if req.linkedMessageId:
        query["linkedMessageId"] = req.linkedMessageId
    else:
        query["conversationId"] = req.conversationId
        query["request.checkpointId"] = req.checkpointId

    accepted_at = datetime.now(timezone.utc) if req.accepted else None
    update = {
        "$set": {
            "isAccepted": req.accepted,
            "acceptedAt": accepted_at,
        }
    }

    result = await db.consulter_logs.update_one(query, update)
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Consulter log not found for accept")

    return ApiResponse(success=True, data={
        "matched": result.matched_count,
        "modified": result.modified_count,
    })
