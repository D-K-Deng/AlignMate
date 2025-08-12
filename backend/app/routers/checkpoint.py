import requests
import json
from fastapi import APIRouter, HTTPException
from typing import List
from ..schemas import ApiResponse, Checkpoint, Message, MessageInputBatch
from ..crud import (
    get_checkpoints,
    create_checkpoint,
    create_branch_checkpoint,
    add_messages_to_checkpoint,
    get_messages,
    get_milestones
)

from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

@router.get("/checkpoints", response_model=List[Checkpoint])
async def list_checkpoints():
    return await get_checkpoints()

@router.post("/checkpoints", response_model=Checkpoint)
async def add_checkpoint(cp: Checkpoint):
    return await create_checkpoint(cp)

@router.post("/checkpoints/branch", response_model=Checkpoint)
async def branch_checkpoint(cp: Checkpoint):
    if not cp.parentId:
        raise HTTPException(status_code=400, detail="parentId is required")
    return await create_branch_checkpoint(cp.parentId, cp)

@router.post(
    "/checkpoints/{checkpoint_id}/messages",
    response_model=List[Message],
    summary="Add Messages to a Checkpoint"
)
async def add_messages(
    checkpoint_id: str,
    batch: MessageInputBatch
):
    """
    请求体:
    {
      "messages": [
        { "type": "user", "content": "Hello" },
        { "type": "ai",   "content": "Hi there!" }
      ]
    }
    返回: 保存后的 Message[] 列表
    """
    try:
        saved = await add_messages_to_checkpoint(checkpoint_id, batch.messages)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    return saved
@router.post("/checkpoints/generate", response_model=ApiResponse)
async def generate_checkpoint_dot(msg: Message):

    history_raw = await get_messages(msg.id)

    def _simplify_history(items):

        simplified = []
        for it in items or []:

            t = it.get("type")
            if not t:
                t = it.get("role") or it.get("sender") or "user"

            c = (
                it.get("content")
                or it.get("text")
                or it.get("message")
                or it.get("body")
                or ""
            )
            c = str(c).strip()
            if not c:
                continue
            simplified.append({"type": str(t), "content": c})

        MAX_ITEMS = 200 # 限制最大条目数
        return simplified[-MAX_ITEMS:]

    history = _simplify_history(history_raw)

    system_prompt = (
        "你是一个严格且审慎的对话“打点”判定器。默认不打点，只有在明确触发或综合评分达到阈值时才打点。\n"
        "【标签与示例】\n"
        "规划-宏观：整体结构、阶段划分；规划-微观：具体步骤/任务划分；\n"
        "决策-工具：选前端框架/后端语言/数据库；决策-方法：选算法/研究方法/设计模式；\n"
        "实现-实施：开始编码/算法实现；实现-原型：UI草图/功能原型；实现-细节：代码或性能优化；\n"
        "评估-中期：阶段性评价；评估-完成：整体完成评价；\n"
        "修改回溯-微调：小范围调整；修改回溯-重构：结构性重构；修改回溯-全局重启：回到初始规划。\n"
        "【自动触发规则】\n"
        "强触发（必打点）：阶段完成或进入新阶段；全局重启；结构性重构；完成评估。\n"
        "一般触发（计分评估）：\n"
        "  - State-transition：明确开始/切换一个实质性阶段或子任务（如“开始做后端”）。\n"
        "  - Label-transition：当前与上一阶段标签明显不同（如从规划→实施）。\n"
        "  - Uncertainty-based：明显的不确定/犹豫（如“不太确定要不要用这个”）。\n"
        "  - Intent-shift-strength：与上一个 checkpoint 的目标/意图差异大。\n"
        "  - Feedback-driven：明确负反馈或推翻（如“之前想错了/这个方案不太好”）。\n"
        "【评分与阈值】\n"
        "为上述一般触发打分（0~1）：Sstate、Slabel、Uuncertainty、Dintent、Ffeedback；\n"
        "总分 = 0.35*Sstate + 0.25*Slabel + 0.10*Uuncertainty + 0.20*Dintent + 0.10*Ffeedback。\n"
        "若无强触发，且总分 < 0.6 或证据不足 → 不打点。\n"
        "【去重/抑制】\n"
        "若与最近一次打点高度相似、仅属轻微进展/澄清/寒暄/重复询问 → 不打点。\n"
        "【输出格式（必须严格遵守）】\n"
        "只输出两种之一：\n"
        "  1) 不打点：输出小写 no；\n"
        "  2) 打点：输出一个中文简短摘要（≤10个字），不带标点、括号、引号、前后缀、编号或解释；只保留关键信息（动作+对象），如“开始后端开发”“改用postgresql”“完成阶段一”。"
    )

    user_prompt = (
        "请基于以下材料，严格按上面的规则与阈值做出是否打点的判定：\n"
        "【当前消息对象】\n"
        f"{msg.json()}\n\n"
        "【历史对话（仅含 type 与 content）】\n"
        f"{json.dumps(history, ensure_ascii=False)}\n\n"
        "输出必须仅为：no（不打点）或 ≤10个中文字符的摘要（需要打点）。"
    )

    payload = {
        "model": MODEL_ID,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_prompt}
        ]
    }
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=15)
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"].strip().lower()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 请求失败: {e}")

    if content == "no":
        return ApiResponse(success=True, data={"needDot": "no"})
    else:
        return ApiResponse(success=True, data={
            "needDot": "yes",
            "summary": content
        })
