import requests, json
from fastapi import APIRouter, HTTPException
from datetime import datetime
from ..schemas import (
    ApiResponse,
    IntentionSuggestion,
    IntentionsRequest,
    GenerateExpressionRequest,
    GenerateExpressionResponse,
    Message,
)
from ..crud import create_message
from ..database import settings
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-nano"

router = APIRouter()


@router.post("/consulter/intentions", response_model=ApiResponse)
async def get_intentions(req: IntentionsRequest):
    payload = {
        "model": MODEL_ID,
        "messages": [
            {"role": "system", "content": "你是一个意图识别助手，请从用户问题中提取 3~5 个可选意图，用 JSON 数组形式返回，每个元素含 id 和 description。注意必须是json。"},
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

    return ApiResponse(success=True, data={"allIntentions": suggestions})


@router.post("/consulter/generate", response_model=ApiResponse)
async def generate_expression(req: GenerateExpressionRequest):
    system_msg = (
        "你是表达生成助手，"
        f"根据意图 {req.selectedIntentions} 和原始问题 “{req.originalQuestion}”，"
        "给出一句完整的建议表达。"
    )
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
        raise HTTPException(status_code=500, detail=f"Generate API error: {e}")

    conv_id = f"consulter-{datetime.now(datetime.timezone.utc).timestamp()}"
    ai_msg = Message(
        checkpointId=req.checkpointId,
        type="ai",
        content=expression,
        timestamp=datetime.now(datetime.timezone.utc),
    )
    await create_message(ai_msg)

    result = GenerateExpressionResponse(
        expression=expression,
        conversationId=conv_id,
    )
    return ApiResponse(success=True, data={"expression": result})
