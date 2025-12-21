import json
import os
import requests
from datetime import datetime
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
from ..schemas import (
    ApiResponse,
    Checkpoint,
    CheckpointSummaryRequest,
    CheckpointPreferencesRequest,
    Message,
    MessageInputBatch,
)
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

DIMENSION_DEFS = {
    "plan_stage": {
        "label": "规划-阶段",
        "desc": "阶段划分/进入新阶段/里程碑",
        "example": "第一阶段结束，进入执行阶段。",
        "output": "进入执行阶段",
    },
    "plan_task": {
        "label": "规划-任务",
        "desc": "任务拆解/步骤清单",
        "example": "先整理资料，再写提纲，最后完善内容。",
        "output": "拆解三步任务",
    },
    "decision_stack": {
        "label": "决策-技术栈",
        "desc": "框架/语言/数据库/服务选型",
        "example": "这次用线上表单收集数据。",
        "output": "选用线上表单",
    },
    "decision_method": {
        "label": "决策-方法",
        "desc": "算法/流程/方法/模式选择",
        "example": "用访谈加问卷的方式来调研。",
        "output": "采用访谈问卷",
    },
    "implementation_start": {
        "label": "实现-开始",
        "desc": "开始/推进功能实现",
        "example": "开始撰写第一章内容。",
        "output": "开始写第一章",
    },
    "implementation_prototype": {
        "label": "实现-原型",
        "desc": "原型/交互方案",
        "example": "先画一版流程图草稿。",
        "output": "制作流程草稿",
    },
    "implementation_opt": {
        "label": "实现-优化",
        "desc": "优化/重构/性能",
        "example": "把结构调整得更清晰易读。",
        "output": "优化结构表述",
    },
    "evaluation_mid": {
        "label": "评估-阶段",
        "desc": "阶段性评价",
        "example": "目前进度正常，但有两个风险点。",
        "output": "阶段性评估",
    },
    "evaluation_done": {
        "label": "评估-完成",
        "desc": "整体完成评价/收尾",
        "example": "整体完成，结果符合预期。",
        "output": "完成整体评估",
    },
    "scope_change": {
        "label": "范围变更",
        "desc": "新增/删除/改变需求范围",
        "example": "新增用户访谈这一部分。",
        "output": "新增访谈内容",
    },
    "risk_blocker": {
        "label": "风险阻塞",
        "desc": "明显阻塞/风险暴露/不可行",
        "example": "关键资料缺失，进度卡住。",
        "output": "资料缺失阻塞",
    },
    "constraint_assumption": {
        "label": "约束假设",
        "desc": "关键约束/假设变化",
        "example": "必须在两周内完成。",
        "output": "新增时间约束",
    },
    "data_api_change": {
        "label": "数据接口变更",
        "desc": "数据模型/接口契约变化",
        "example": "数据模板新增联系方式字段。",
        "output": "模板新增字段",
    },
    "ux_change": {
        "label": "体验交互变更",
        "desc": "UI/UX方案调整",
        "example": "流程顺序调整为先收集再总结。",
        "output": "调整流程顺序",
    },
    "testing_quality": {
        "label": "测试质量",
        "desc": "测试策略/覆盖/质量门槛",
        "example": "需要同伴复核再提交。",
        "output": "加入复核流程",
    },
    "release_deploy": {
        "label": "发布部署",
        "desc": "上线/环境/发布流程决定",
        "example": "准备发布对外版本。",
        "output": "准备对外发布",
    },
    "feedback_reversal": {
        "label": "反馈推翻",
        "desc": "明确否定或推翻先前方案",
        "example": "之前思路不成立，全部重来。",
        "output": "推翻原思路",
    },
}

STRONG_TRIGGERS = {
    "plan_stage": "阶段完成或进入新阶段",
    "implementation_opt": "结构性重构",
    "evaluation_done": "完成评估",
    "feedback_reversal": "明确推翻或否定已执行方向",
}

def _normalize_dimensions(raw_dims: Optional[list]) -> List[str]:
    if not raw_dims:
        return []
    dims = []
    for item in raw_dims:
        key = str(item).strip()
        if key and key in DIMENSION_DEFS:
            dims.append(key)
    return dims

def _build_few_shot_examples(selected_dims: List[str]) -> str:
    if not selected_dims:
        return ""
    blocks = []
    for dim in selected_dims:
        info = DIMENSION_DEFS.get(dim)
        if not info:
            continue
        blocks.append(
            "【示例】\n"
            f"用户选择维度: [\"{dim}\"]\n"
            f"消息: “{info['example']}”\n"
            f"输出: “{info['output']}”"
        )
    return "\n\n".join(blocks)

def _append_checkpoint_rules_log(username: str, prev_dims: List[str], new_dims: List[str]) -> None:
    log_dir = os.path.join(os.path.dirname(__file__), "..", "logs")
    log_path = os.path.join(log_dir, "checkpoint_rules.log")
    try:
        os.makedirs(log_dir, exist_ok=True)
        payload = {
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "username": username,
            "prevDimensions": prev_dims,
            "dimensions": new_dims,
        }
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(payload, ensure_ascii=False) + "\n")
    except Exception:
        pass

@router.get("/checkpoints/preferences", response_model=ApiResponse)
async def get_checkpoint_preferences(
    username: str = Depends(require_username),
):
    db = _db
    user = await db.users.find_one({"username": username}, {"checkpointDimensions": 1})
    has_preferences = bool(user and "checkpointDimensions" in user)
    dimensions = _normalize_dimensions(user.get("checkpointDimensions") if user else [])
    return ApiResponse(success=True, data={"dimensions": dimensions, "hasPreferences": has_preferences})

@router.post("/checkpoints/preferences", response_model=ApiResponse)
async def set_checkpoint_preferences(
    payload: CheckpointPreferencesRequest,
    username: str = Depends(require_username),
):
    db = _db
    existing = await db.users.find_one({"username": username}, {"checkpointDimensions": 1})
    prev_dimensions = _normalize_dimensions(existing.get("checkpointDimensions") if existing else [])
    dimensions = _normalize_dimensions(payload.dimensions)
    await db.users.update_one(
        {"username": username},
        {"$set": {"checkpointDimensions": dimensions}},
    )
    if dimensions != prev_dimensions:
        await db.checkpoint_rules.insert_one({
            "username": username,
            "timestamp": datetime.utcnow(),
            "prevDimensions": prev_dimensions,
            "dimensions": dimensions,
            "source": "preferences_update",
        })
        _append_checkpoint_rules_log(username, prev_dimensions, dimensions)
    return ApiResponse(success=True, data={"dimensions": dimensions, "hasPreferences": True})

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
            
            

    db = _db
    user = await db.users.find_one({"username": username}, {"checkpointDimensions": 1})
    selected_dimensions = _normalize_dimensions(user.get("checkpointDimensions") if user else [])

    if not selected_dimensions:
        return ApiResponse(success=True, data={"needDot": "no"})

    selected_lines = "\n".join(
        [f"- {dim}: {DIMENSION_DEFS[dim]['desc']}" for dim in selected_dimensions]
    )
    strong_lines = "\n".join(
        [f"- {dim}: {STRONG_TRIGGERS[dim]}" for dim in selected_dimensions if dim in STRONG_TRIGGERS]
    )
    few_shot = _build_few_shot_examples(selected_dimensions)

    system_prompt = (
        "你是一个严格且审慎的对话“打点”判定器。默认不打点。\n"
        "你只能在【用户选择的维度】内判断是否打点，未选择维度一律忽略。\n"
        "如果没有命中任一已选维度的触发或证据不足 → 不打点。\n"
        "【用户选择的维度】\n"
        f"{json.dumps(selected_dimensions, ensure_ascii=False)}\n"
        "【维度说明】\n"
        f"{selected_lines}\n"
        "【自动触发规则（只对已选维度生效）】\n"
        "强触发（必打点）：\n"
        f"{strong_lines if strong_lines else '（无）'}\n"
        "一般触发（计分评估）：\n"
        "  - State-transition：明确开始/切换一个实质性阶段或子任务（如“开始做后端”）。\n"
        "  - Label-transition：与上一阶段或上一 checkpoint 意图明显不同。\n"
        "  - Uncertainty-based：明显的不确定/犹豫（如“不太确定要不要用这个”）。\n"
        "  - Intent-shift-strength：与上一个 checkpoint 的目标/意图差异大。\n"
        "  - Feedback-driven：明确负反馈或推翻（如“之前想错了/这个方案不太好”）。\n"
        "【评分与阈值】\n"
        "为上述一般触发打分（0~1）：Sstate、Slabel、Uuncertainty、Dintent、Ffeedback；\n"
        "总分 = 0.35*Sstate + 0.25*Slabel + 0.10*Uuncertainty + 0.20*Dintent + 0.10*Ffeedback。\n"
        "若无强触发，且总分 < 0.6 或证据不足 → 不打点。\n"
        "【去重/抑制】\n"
        "若与最近一次打点高度相似、仅属轻微进展/澄清/寒暄/重复询问 → 不打点。\n"
        "【Few-shot 示例】\n"
        f"{few_shot}\n"
        "【输出格式（必须严格遵守）】\n"
        "只输出两种之一：\n"
        "  1) 不打点：输出小写 no；\n"
        "  2) 打点：输出一个中文简短摘要（≤10个字），不带标点、括号、引号、前后缀、编号或解释；只保留关键信息（动作+对象），如“开始后端开发”“改用postgresql”“完成阶段一”。"
    )

    milestone_note = ""
    if "plan_stage" in selected_dimensions:
        milestone_note = (
            "特别说明：如果从当前信息可以判断“当前进行中的里程碑(in_progress)已完成”，也需要打点（输出≤10字摘要）。\n"
        )

    user_prompt = (
        "请基于以下材料，严格按上面的规则与阈值做出是否打点的判定：\n"
        "【当前消息对象】\n"
        f"{msg.json()}\n\n"
        "【历史对话（仅含 type 与 content）】\n"
        f"{json.dumps(history, ensure_ascii=False)}\n\n"
        "【里程碑上下文（已完成前缀/当前进行中/后续待进行，按顺序）】\n"
        f"{json.dumps(milestones_ctx, ensure_ascii=False)}\n\n"
        f"{milestone_note}"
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
