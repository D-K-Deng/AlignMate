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
    },
    "plan_task": {
        "label": "规划-任务",
        "desc": "任务拆解/步骤清单",
        "example": "先整理资料，再写提纲，最后完善内容。",
    },
    "decision_stack": {
        "label": "决策-技术栈",
        "desc": "框架/语言/数据库/服务选型",
        "example": "这次用线上表单收集数据。",
    },
    "decision_method": {
        "label": "决策-方法",
        "desc": "算法/流程/方法/模式选择",
        "example": "用访谈加问卷的方式来调研。",
    },
    "implementation_start": {
        "label": "实现-开始",
        "desc": "开始/推进功能实现",
        "example": "开始撰写第一章内容。",
    },
    "implementation_prototype": {
        "label": "实现-原型",
        "desc": "原型/交互方案",
        "example": "先画一版流程图草稿。",
    },
    "implementation_opt": {
        "label": "实现-优化",
        "desc": "优化/重构/性能",
        "example": "把结构调整得更清晰易读。",
    },
    "evaluation_mid": {
        "label": "评估-阶段",
        "desc": "阶段性评价",
        "example": "目前进度正常，但有两个风险点。",
    },
    "evaluation_done": {
        "label": "评估-完成",
        "desc": "整体完成评价/收尾",
        "example": "整体完成，结果符合预期。",
    },
    "scope_change": {
        "label": "范围变更",
        "desc": "新增/删除/改变需求范围",
        "example": "新增用户访谈这一部分。",
    },
    "risk_blocker": {
        "label": "风险阻塞",
        "desc": "明显阻塞/风险暴露/不可行",
        "example": "关键资料缺失，进度卡住。",
    },
    "constraint_assumption": {
        "label": "约束假设",
        "desc": "关键约束/假设变化",
        "example": "必须在两周内完成。",
    },
    "data_api_change": {
        "label": "数据接口变更",
        "desc": "数据模型/接口契约变化",
        "example": "数据模板新增联系方式字段。",
    },
    "ux_change": {
        "label": "体验交互变更",
        "desc": "UI/UX方案调整",
        "example": "流程顺序调整为先收集再总结。",
    },
    "testing_quality": {
        "label": "测试质量",
        "desc": "测试策略/覆盖/质量门槛",
        "example": "需要同伴复核再提交。",
    },
    "release_deploy": {
        "label": "发布部署",
        "desc": "上线/环境/发布流程决定",
        "example": "准备发布对外版本。",
    },
    "feedback_reversal": {
        "label": "反馈推翻",
        "desc": "明确否定或推翻先前方案",
        "example": "之前思路不成立，全部重来。",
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
    seen = set()
    out = []
    for k in dims:
        if k not in seen:
            seen.add(k)
            out.append(k)
    return out

def _suggest_main_tag(dim: str) -> str:
    if dim.startswith("plan_"):
        return "规划"
    if dim.startswith("decision_"):
        return "决策"
    if dim.startswith("implementation_"):
        return "实施"
    if dim.startswith("evaluation_"):
        return "评估"
    if dim in ("scope_change", "constraint_assumption", "feedback_reversal"):
        return "决策"
    if dim in ("risk_blocker", "data_api_change", "ux_change", "release_deploy"):
        return "实施"
    if dim in ("testing_quality",):
        return "评估"
    return "实施"

def _render_dimension_lines(dims: List[str]) -> str:
    if not dims:
        return "（无）"
    lines = []
    for dim in dims:
        info = DIMENSION_DEFS.get(dim) or {}
        label = info.get("label", "")
        desc = info.get("desc", "")
        if label:
            lines.append(f"- {dim}（{label}）：{desc}")
        else:
            lines.append(f"- {dim}：{desc}")
    return "\n".join(lines)

def _build_few_shot_examples(selected_dims: List[str]) -> str:
    if not selected_dims:
        return "（无）"

    examples_map = {
        "plan_stage": {
            "dialogue": (
                "用户：阶段一（需求梳理）我们已经做完了，PRD也确认了。\n"
                "助手：那下一步打算怎么推进？\n"
                "用户：进入开发阶段，先把后端接口做完再做前端。"
            ),
            "output": "【规划/规划-阶段】完成需求梳理阶段，进入开发阶段并先做后端接口"
        },
        "plan_task": {
            "dialogue": (
                "用户：我要写一份竞品分析报告，但不知道从哪开始。\n"
                "助手：你可以先定结构，再填内容。你准备怎么拆？\n"
                "用户：拆成三步：先收集竞品资料，再做对比表，最后写结论和建议。"
            ),
            "output": "【规划/规划-任务】拆解竞品分析三步：收集资料→对比表→结论建议"
        },
        "decision_stack": {
            "dialogue": (
                "用户：这个项目后端用什么技术栈？\n"
                "助手：你更看重开发效率还是生态成熟度？\n"
                "用户：决定用 FastAPI + Postgres，上线先用 Redis 做缓存。"
            ),
            "output": "【决策/决策-技术栈】确定后端技术栈为FastAPI+Postgres，并引入Redis缓存"
        },
        "decision_method": {
            "dialogue": (
                "用户：我们要验证这个功能有没有价值，你建议怎么做？\n"
                "助手：可以用小样本访谈或问卷，也可以做A/B测试。\n"
                "用户：先用10个用户访谈+问卷做验证，通过后再考虑A/B。"
            ),
            "output": "【决策/决策-方法】确定先用访谈+问卷验证价值，通过后再做A/B"
        },
        "implementation_start": {
            "dialogue": (
                "用户：方案定了，不再讨论。\n"
                "助手：那你准备从哪块开始实现？\n"
                "用户：我现在就开始写登录接口和用户表，先把基础跑通。"
            ),
            "output": "【实施/实现-开始】开始实现登录接口与用户表，先跑通基础链路"
        },
        "implementation_prototype": {
            "dialogue": (
                "用户：这个流程太抽象了，团队理解不一致。\n"
                "助手：可以先做个原型或流程图对齐。\n"
                "用户：我先画一版低保真原型，把3个关键页面串起来。"
            ),
            "output": "【实施/实现-原型】制作低保真原型，串联关键页面用于对齐流程"
        },
        "implementation_opt": {
            "dialogue": (
                "用户：现在代码越写越乱，后面很难维护。\n"
                "助手：你想怎么调整结构？\n"
                "用户：重构一遍：按领域拆模块，把业务逻辑从路由层抽到 service。"
            ),
            "output": "【实施/实现-优化】结构性重构：按领域拆模块并将业务逻辑下沉到service层"
        },
        "evaluation_mid": {
            "dialogue": (
                "用户：目前进度怎么样？\n"
                "助手：看板上完成率挺高，有风险吗？\n"
                "用户：总体正常，但支付回调还没联调，可能会卡在第三方配合。"
            ),
            "output": "【评估/评估-阶段】阶段进度总体正常，但支付回调联调存在第三方配合风险"
        },
        "evaluation_done": {
            "dialogue": (
                "用户：我们这次版本能不能算完成？\n"
                "助手：验收标准都过了吗？\n"
                "用户：核心用例都通过了，性能也达标，可以收尾进入发布。"
            ),
            "output": "【评估/评估-完成】验收通过且性能达标，当前工作可收尾进入发布"
        },
        "scope_change": {
            "dialogue": (
                "用户：原本只做注册登录就够了。\n"
                "助手：现在有什么变化？\n"
                "用户：新增“找回密码”和“短信验证码”两个功能，范围扩大了。"
            ),
            "output": "【决策/范围变更】新增找回密码与短信验证码功能，扩展需求范围"
        },
        "risk_blocker": {
            "dialogue": (
                "用户：联调进展如何？\n"
                "助手：接口都准备好了吗？\n"
                "用户：对方还没给token和回调地址，我们这边被卡住没法继续。"
            ),
            "output": "【实施/风险阻塞】外部依赖未提供关键配置，导致联调被阻塞无法推进"
        },
        "constraint_assumption": {
            "dialogue": (
                "用户：之前我们预估一个月交付。\n"
                "助手：现在排期有变化吗？\n"
                "用户：老板要求两周内上线，时间约束变了，需要调整计划。"
            ),
            "output": "【决策/约束假设】交付周期从一月压缩到两周，关键时间约束变化需重排计划"
        },
        "data_api_change": {
            "dialogue": (
                "用户：前端这边报错了，说字段缺失。\n"
                "助手：接口契约改了吗？\n"
                "用户：是的，接口新增 contact_phone 字段，并把 address 改成可选。"
            ),
            "output": "【实施/数据接口变更】接口契约调整：新增contact_phone字段并修改address为可选"
        },
        "ux_change": {
            "dialogue": (
                "用户：用户反馈这个流程太长。\n"
                "助手：你准备怎么改交互？\n"
                "用户：把“填写信息”和“确认提交”合并一步，并把顺序改成先选择再填写。"
            ),
            "output": "【实施/体验交互变更】调整流程交互：合并步骤并重排顺序以缩短路径"
        },
        "testing_quality": {
            "dialogue": (
                "用户：这次线上出了问题，感觉质量门槛不够。\n"
                "助手：你想加什么质量措施？\n"
                "用户：后续必须有同伴Review+核心接口单测覆盖≥80%才允许合并。"
            ),
            "output": "【评估/测试质量】提高质量门槛：同伴Review+核心接口单测覆盖率≥80%才合并"
        },
        "release_deploy": {
            "dialogue": (
                "用户：功能都好了，下一步怎么走？\n"
                "助手：你要先上测试还是预生产？\n"
                "用户：今晚发到预生产环境，观察一晚指标，明天再决定生产发布。"
            ),
            "output": "【实施/发布部署】发布到预生产并安排指标观察，作为生产发布前置步骤"
        },
        "feedback_reversal": {
            "dialogue": (
                "用户：我们按之前方案做了一半。\n"
                "助手：效果怎么样？\n"
                "用户：验证结果不成立，之前方向错了，全部推倒重来换新方案。"
            ),
            "output": "【决策/反馈推翻】验证不成立，推翻原方向并重启采用新方案"
        },
    }

    blocks = []
    max_items = 6
    for dim in selected_dims[:max_items]:
        info = DIMENSION_DEFS.get(dim)
        if not info:
            continue
        label = info.get("label", dim)
        ex = examples_map.get(dim)
        if not ex:
            tag = _suggest_main_tag(dim)
            blocks.append(
                f"- 场景（规则：{dim}｜{label}）：\n"
                f"  用户：{info.get('example','')}\n"
                f"  → 【{tag}/{label}】发生关键变化"
            )
            continue

        blocks.append(
            f"- 场景（规则：{dim}｜{label}）：\n"
            f"{ex['dialogue']}\n"
            f"  → {ex['output']}"
        )

    return "\n\n".join(blocks) if blocks else "（无）"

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

    all_dimensions = list(DIMENSION_DEFS.keys())
    disabled_dimensions = [d for d in all_dimensions if d not in selected_dimensions]

    selected_lines = _render_dimension_lines(selected_dimensions)
    disabled_lines = _render_dimension_lines(disabled_dimensions)

    strong_selected_lines = "\n".join(
        [f"- {dim}: {STRONG_TRIGGERS[dim]}" for dim in selected_dimensions if dim in STRONG_TRIGGERS]
    )
    strong_disabled_lines = "\n".join(
        [f"- {dim}: {STRONG_TRIGGERS[dim]}" for dim in STRONG_TRIGGERS.keys() if dim not in selected_dimensions]
    )

    few_shot = _build_few_shot_examples(selected_dimensions)

    system_prompt = (
        "你是“对话关键节点打点判定器”。默认不打点；只有出现【强触发】或“综合分≥2”时才打点。请仅输出最终结论，不要解释推理过程。\n\n"
        "【规则开关（用户选择=rules）】\n"
        "请仅对【用户已选规则】做触发判断与计分；若变化只落在【未选规则】里，或证据不足 → 输出 no。\n"
        "【用户已选规则（只在这些情况下才允许打点/计分）】\n"
        f"{selected_lines}\n"
        "【未选规则（即使出现这些情况也不要打点/不计分）】\n"
        f"{disabled_lines}\n\n"
        "【标签集（单选其一，必要时可加副标签）】\n"
        "规划｜决策｜实施｜评估｜回溯\n\n"
        "【强触发（每项计2分，出现任一即打点）】\n"
        "- 阶段完成 / 宣告完成当前任务或里程碑\n"
        "- 进入新阶段 / 明确切换到下一阶段\n"
        "- 全局重启 / 目标或方案被推翻并重来\n"
        "- 结构性重构 / 计划、信息结构或任务拆解被大幅改写\n"
        "- 完成评估 / 得出清晰结论或通过/未通过判定\n\n"
        "（强触发拆分到规则：仅当规则被用户选择时才生效）\n"
        "【已选规则中可视为强触发的情况】\n"
        f"{strong_selected_lines if strong_selected_lines else '（无）'}\n"
        "【未选规则中的强触发情况（即使出现也不要打点）】\n"
        f"{strong_disabled_lines if strong_disabled_lines else '（无）'}\n\n"
        "【一般触发（每项计1分）】\n"
        "- 状态切换（暂停/继续/阻塞解除等）\n"
        "- 标签切换（从“规划→实施”等）\n"
        "- 不确定性显著上升（需要决策依据/数据）\n"
        "- 意图偏移（目标、受众、成功标准改变）\n"
        "- 负反馈（明确失败、质量问题、需要改进）\n\n"
        "【抑制条件（每项-1分；若与最近一次可能的关键变更高度相似，或仅轻微进展/澄清/寒暄/重复询问，则倾向不打点）】\n"
        "- 轻微增量（小修小补、格式微调）\n"
        "- 仅澄清/寒暄/复述/确认\n"
        "- 与最近一次明显变更几乎同义\n\n"
        "【里程碑信号（基于 milestones_ctx）】\n"
        "- 若能判断“current 已完成”或“进入下一个 after_current”，且该变化落在用户已选规则范围内（通常是 plan_stage），视为强触发。\n"
        "- 若 plan_stage 未被选择：即使里程碑变化明显，也不要打点。\n\n"
        "【评分与阈值】\n"
        "- 计算：强触发=2分；一般触发=1分；抑制=-1分。\n"
        "- 结论：若出现任一强触发或总分≥2 → 打点；否则不打点。\n\n"
        "【输出格式（必须二选一，禁止额外文本）】\n"
        "- 不打点：输出  `no`\n"
        "- 打点：输出  `［标签］摘要`\n"
        "  - 用全角中括号如【决策】放在开头；摘要≤120字，描述“新意图/新决定/完成节点/结构性改变”。避免口水话与引用大段原句。\n\n"
        "【正例】\n"
        "- 用户：我们放弃 A，改走 B，并开始实现接口。→ 【决策】放弃A转向B，并开始实施接口开发\n"
        "- 用户：验收通过，准备发布到预生产。→ 【评估】用例通过，进入预发布\n"
        "- 用户：把需求切成三块：后端、前端、部署，先做后端。→ 【规划】重划三模块，先行后端\n"
        "- 用户：当前里程碑 1 已完成，进入里程碑 2。→ 【规划】完成M1，进入M2\n\n"
        "【反例】\n"
        "- “谢谢/收到/先这样” → no\n"
        "- “把标题再加个句号” → no\n"
        "- 仅重复问题或小范围澄清 → no\n\n"
        "【Few-shot 示例（仅用户已选规则；未选规则不提供示例）】\n"
        f"{few_shot}\n"
    )

    user_prompt = (
        "请基于以下材料，严格按上面的规则做出是否打点的判定：\n"
        "【当前消息对象】\n"
        f"{msg.json()}\n\n"
        "【历史对话（仅含 type 与 content）】\n"
        f"{json.dumps(history, ensure_ascii=False)}\n\n"
        "【里程碑上下文（已完成前缀/当前进行中/后续待进行，按顺序）】\n"
        f"{json.dumps(milestones_ctx, ensure_ascii=False)}\n\n"
        "输出必须仅为：no（不打点）或【标签】摘要（需要打点）。"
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
        content_raw = (resp.json()["choices"][0]["message"]["content"] or "").strip()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 请求失败: {e}")

    if content_raw.strip().lower() == "no":
        return ApiResponse(success=True, data={"needDot": "no"})
    else:
        return ApiResponse(success=True, data={
            "needDot": "yes",
            "summary": content_raw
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
