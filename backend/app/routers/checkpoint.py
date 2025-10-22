import json
import requests
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from typing import List, Optional

from ..crud import (
    add_messages_to_checkpoint,
    create_branch_checkpoint,
    create_checkpoint,
    get_aggregated_messages,
    get_checkpoints,
    get_messages,
    get_milestones,
)
from ..database import db as _db
from ..dependencies import require_username
from ..schemas import ApiResponse, Checkpoint, CheckpointSummaryRequest, Message, MessageInputBatch
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

@router.get(
    "/checkpoints",
    response_model=List[Checkpoint],
    summary="获取 Checkpoints（可选按 id 精确获取）",
    description="带 `id` 查询参数时仅返回该条（单元素数组）；未提供时返回全部。"
)
async def list_checkpoints(
    id: Optional[str] = Query(
        None,
        description="可选：checkpoint 的 _id",
        example="689d98083723544bcccfe825"
    ),
    username: str = Depends(require_username),
):
    cp_id = id
    if not cp_id:
        return await get_checkpoints(username)

    db = _db
    try:
        filt = {"_id": ObjectId(cp_id), "username": username}
    except Exception:
        filt = {"_id": cp_id, "username": username}

    doc = await db.checkpoints.find_one(filt)
    if not doc:
        try:
            alt = (
                {"_id": cp_id, "username": username}
                if isinstance(filt["_id"], ObjectId)
                else {"_id": ObjectId(cp_id), "username": username}
            )
            doc = await db.checkpoints.find_one(alt)
        except Exception:
            doc = None

    if not doc:
        return []

    doc["_id"] = str(doc["_id"])
    return [doc]

@router.post("/checkpoints", response_model=Checkpoint)
async def add_checkpoint(
    cp: Checkpoint,
    username: str = Depends(require_username),
):
    cp.username = username
    return await create_checkpoint(cp, username)

@router.post("/checkpoints/branch", response_model=Checkpoint)
async def branch_checkpoint(
    cp: Checkpoint,
    username: str = Depends(require_username),
):
    if not cp.parentId:
        raise HTTPException(status_code=400, detail="parentId is required")
    cp.username = username
    return await create_branch_checkpoint(cp.parentId, cp, username)

@router.post(
    "/checkpoints/{checkpoint_id}/messages",
    response_model=List[Message],
    summary="Add Messages to a Checkpoint"
)
async def add_messages(
    checkpoint_id: str,
    batch: MessageInputBatch,
    username: str = Depends(require_username),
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
        saved = await add_messages_to_checkpoint(checkpoint_id, batch.messages, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    return saved
@router.post("/checkpoints/generate", response_model=ApiResponse)
async def generate_checkpoint_dot(
    msg: Message,
    username: str = Depends(require_username),
):

    history_raw = await get_messages(msg.id, username=username)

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
    
    milestones_ctx = {"done_prefix": [], "current": None, "after_current": []}
    try:
        db = _db
        line_doc = await db.milestone_lines.find_one({
            "$or": [
                {"lineId": msg.lineId, "username": username},
                {"lineID": msg.lineId, "username": username},
            ]
        })
        if line_doc:
            legend = line_doc.get("legend", []) or []
            ids= []
            for v in legend:
                try:
                    ids.append(str(ObjectId(v)))
                except Exception:
                    ids.append(v)
            
            items_by_id = {
                str(doc["_id"]): doc
                async for doc in db.milestones.find({"_id": {"$in": ids}, "username": username})
            }
            ordered = [items_by_id[str(_id)] for _id in ids if str(_id) in items_by_id]
            
            cur_idx = next((i for i, m in enumerate(ordered) if m.get("status") == "in_progress"), None)
            if cur_idx is None and isinstance(line_doc.get("activeIndex"), int):
                ai = line_doc["activeIndex"]
                if 0 <= ai < len(ordered):
                    cur_idx = ai
            def _brief(ms):
                return {"title": ms.get("title", ""), "description": ms.get("description", "")}

            if cur_idx is not None:
                milestones_ctx["done_prefix"] = [_brief(m) for m in ordered[:cur_idx]]
                if cur_idx < len(ordered):
                    milestones_ctx["current"] = _brief(ordered[cur_idx])
                    milestones_ctx["after_current"] = [_brief(m) for m in ordered[cur_idx + 1:]]
            else:
                milestones_ctx["after_current"] = [_brief(m) for m in ordered]
    except Exception:
        pass
            
            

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
        "【里程碑上下文（已完成前缀/当前进行中/后续待进行，按顺序）】\n"
        f"{json.dumps(milestones_ctx, ensure_ascii=False)}\n\n"
        "特别说明：如果从当前信息可以判断“当前进行中的里程碑(in_progress)已完成”，也需要打点（输出≤10字摘要）。\n"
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

@router.post("/checkpoints/summary", status_code=204)
async def summarize_checkpoint(
    req: CheckpointSummaryRequest,
    username: str = Depends(require_username),
):
    """
    输入: { "checkpointId": "<id>" }
    行为:
      1) 读取该 checkpoint 下所有 messages
      2) 调用模型生成 JSON: {"summary":"<=10字", "intention":"较详细意图"}
      3) 回写 checkpoints: title=summary, summary=intention
    成功: 204 No Content（不返回任何内容）
    """

    checkpoint_id = req.checkpointId
    try:
        msgs = await get_messages(checkpoint_id, username=username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取消息失败: {e}")

    if not msgs:

        raise HTTPException(status_code=400, detail="该 checkpoint 暂无消息，无法生成摘要。")

    simplified = []
    for m in msgs:
        role = "user" if (m.get("type") == "user") else "assistant"
        content = (m.get("content") or "").strip()
        if content:
            simplified.append({"role": role, "content": content})

    system_prompt = (
        "你是一个对话总结助手。请严格返回 JSON："
        '{"summary":"不超过10个汉字的高度概括","intention":"较详细、准确的中文意图描述"}'
        "。不要输出除 JSON 外的任何文字或代码块。"
    )
    user_prompt = (
        "以下是同一主题下的全部对话，请基于整体语义生成总结与意图：\n"
        f"{json.dumps(simplified, ensure_ascii=False)}"
    )

    payload = {
        "model": MODEL_ID,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_prompt},
        ],
    }
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

    try:
        resp = requests.post(API_URL, headers=headers, json=payload, timeout=30)
        resp.raise_for_status()
        content = (resp.json()["choices"][0]["message"]["content"] or "").strip()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI 请求失败: {e}")

    if content.startswith("```"):
        lines = [ln for ln in content.splitlines() if not ln.strip().startswith("```")]
        content = "\n".join(lines).strip()

    try:
        parsed = json.loads(content)
    except json.JSONDecodeError:
        import re
        m = re.search(r'(\{.*\})', content, re.S)
        if not m:
            raise HTTPException(status_code=500, detail=f"AI 返回非 JSON：{content[:200]}")
        parsed = json.loads(m.group(1))

    summary  = (parsed.get("summary") or "").strip()
    intention = (parsed.get("intention") or "").strip()
    if len(summary) > 10:
        summary = summary[:10]
    if not summary:
        summary = "（无）"
    if not intention:
        intention = "（无）"

    db = _db
    try:
        filt = {"_id": ObjectId(checkpoint_id), "username": username}
    except Exception:
        filt = {"_id": checkpoint_id, "username": username}

    res = await db.checkpoints.update_one(filt, {"$set": {"title": summary, "summary": intention}})
    if res.matched_count == 0:
        try:
            alt = (
                {"_id": checkpoint_id, "username": username}
                if isinstance(filt["_id"], ObjectId)
                else {"_id": ObjectId(checkpoint_id), "username": username}
            )
            await db.checkpoints.update_one(alt, {"$set": {"title": summary, "summary": intention}})
        except Exception:
            pass
    return Response(status_code=204)

@router.get(
    "/checkpoints/{checkpoint_id}/aggregated-messages",
    response_model=ApiResponse,
    summary="获取 Checkpoint 的聚合消息",
    description="返回从根节点到当前 checkpoint 的所有消息，以及下一个 checkpoint 的预览消息（如果存在）"
)
async def get_checkpoint_aggregated_messages(
    checkpoint_id: str,
    username: str = Depends(require_username),
):
    """
    获取 checkpoint 的聚合消息（包含所有祖先路径的消息 + preview）
    """
    try:
        result = await get_aggregated_messages(checkpoint_id, username=username)
        return ApiResponse(success=True, data=result)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error fetching aggregated messages: {e}"
        )
