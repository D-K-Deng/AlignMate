import json
import os
import requests
from datetime import datetime
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query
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
    CheckpointClickRequest,
    CheckpointSummaryRequest,
    CheckpointPreferencesRequest,
    Message,
    MessageInputBatch,
)
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = settings.auxiliary_model

router = APIRouter()

DIMENSION_DEFS = {
    "plan_stage": {
        "label": "规划-阶段变化",
        "desc": "把事情分阶段/阶段完成/进入下一阶段（比如从准备进入执行）",
        "example": "准备工作做完了，接下来开始正式去做。",
    },
    "plan_task": {
        "label": "规划-步骤清单",
        "desc": "把事情拆成几步/列步骤/确定先后顺序",
        "example": "先列清单，再去办事，最后回家整理结果。",
    },
    "decision_stack": {
        "label": "决策-工具/方式选择",
        "desc": "决定用什么工具/方式/渠道来做（比如电话、当面、网购、线下）",
        "example": "这次不当面跑了，改用线上下单更方便。",
    },
    "decision_method": {
        "label": "决策-做法/策略选择",
        "desc": "决定用哪种做法/策略/流程（比如先试一试、先问问、分两步走）",
        "example": "先小范围试试，如果效果好再扩大。",
    },
    "implementation_start": {
        "label": "实施-开始行动",
        "desc": "从讨论/计划进入真正开始做（开始执行第一步）",
        "example": "不再纠结了，我现在就开始整理桌面。",
    },
    "implementation_prototype": {
        "label": "实施-先做个草稿/试做版",
        "desc": "先做一个草稿/样例/试做版，用来对齐或验证",
        "example": "我先写个简单草稿，给你看看方向对不对。",
    },
    "implementation_opt": {
        "label": "实施-大调整/优化",
        "desc": "把结构/流程大幅调整，让更顺、更清晰（不是小修小补）",
        "example": "我把整个安排重新排了一遍，顺序也改了。",
    },
    "evaluation_mid": {
        "label": "评估-阶段检查",
        "desc": "阶段性回顾当前情况（进度/问题/风险点）",
        "example": "目前进展还行，但有两件事可能会拖慢进度。",
    },
    "evaluation_done": {
        "label": "评估-完成确认/结果结论",
        "desc": "明确做完了/效果如何/通过或不通过/给出结论",
        "example": "这件事算完成了，结果符合预期。",
    },
    "scope_change": {
        "label": "决策-范围变更",
        "desc": "要做的内容增删改（多做/少做/改目标）",
        "example": "除了原来的事情，还要加上这一项。",
    },
    "risk_blocker": {
        "label": "实施-卡住/阻碍",
        "desc": "遇到阻碍/风险暴露/被卡住导致推进不了",
        "example": "关键东西没拿到，导致我现在没法继续。",
    },
    "constraint_assumption": {
        "label": "决策-条件/限制变化",
        "desc": "关键条件变化（时间、预算、规则、假设变了）",
        "example": "时间变紧了，必须在今天之内完成。",
    },
    "data_api_change": {
        "label": "实施-信息/表格规则变化",
        "desc": "需要记录/填写的信息格式变了（新增字段/改规则/改模板）",
        "example": "清单里要新增一项联系方式，之前没这项。",
    },
    "ux_change": {
        "label": "实施-流程体验调整",
        "desc": "步骤顺序/操作方式调整，让体验更顺（比如减少来回、换顺序）",
        "example": "流程改成先预约再去办，避免现场排队。",
    },
    "testing_quality": {
        "label": "评估-检查标准/质量要求",
        "desc": "增加/调整检查方式或质量门槛（比如复核、对照清单）",
        "example": "做完后要按清单逐条检查，并让别人再看一遍。",
    },
    "release_deploy": {
        "label": "实施-交付/正式发布",
        "desc": "把成果交出去/正式对外发布/进入交付环节",
        "example": "我把最终版本发给对方确认，准备正式提交。",
    },
    "feedback_reversal": {
        "label": "决策-推翻重来",
        "desc": "明确否定之前方向或做法，推翻并重来/换方案",
        "example": "之前那条路不行，我们换个办法从头再来。",
    },
}

STRONG_TRIGGERS = {
    "plan_stage": "阶段完成或进入新阶段（从准备到执行/从A到B）",
    "implementation_opt": "结构性大调整（不是小改）",
    "evaluation_done": "完成评估（明确结论/完成确认）",
    "feedback_reversal": "明确推翻或否定已执行方向并重来",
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
                "用户：我先把要带的东西都收拾好了。\n"
                "助手：那接下来准备做什么？\n"
                "用户：收拾完就出门去办事，正式开始行动。"
            ),
            "output": "【规划/规划-阶段变化】准备已完成，进入外出办事的执行阶段"
        },
        "plan_task": {
            "dialogue": (
                "用户：我想把房间整理干净，但不知道怎么下手。\n"
                "助手：你可以按步骤来，会更轻松。\n"
                "用户：我打算先把衣服分类收好，再清理桌面，最后拖地。"
            ),
            "output": "【规划/规划-步骤清单】整理房间分三步：收衣服→清桌面→拖地"
        },
        "decision_stack": {
            "dialogue": (
                "用户：我需要买点日用品，你觉得怎么更省事？\n"
                "助手：你可以线下去买，也可以网上下单。\n"
                "用户：我决定直接网上下单，送到家里。"
            ),
            "output": "【决策/决策-工具/方式选择】决定改用线上下单完成采购"
        },
        "decision_method": {
            "dialogue": (
                "用户：我想开始健身，但怕坚持不下来。\n"
                "助手：可以先从小目标开始。\n"
                "用户：那我先每天走20分钟，稳定一周再加量。"
            ),
            "output": "【决策/决策-做法/策略选择】决定先小目标起步：每天走20分钟，稳定后再加量"
        },
        "implementation_start": {
            "dialogue": (
                "用户：我一直拖着没做，越想越焦虑。\n"
                "助手：要不先做第一步？\n"
                "用户：行，我现在就开始把资料整理出来。"
            ),
            "output": "【实施/实施-开始行动】开始动手整理资料，进入执行"
        },
        "implementation_prototype": {
            "dialogue": (
                "用户：我想写一份申请，但怕写跑偏。\n"
                "助手：你可以先写个简短草稿给我看看。\n"
                "用户：好，我先写一版简短草稿，我们再一起调整。"
            ),
            "output": "【实施/实施-先做个草稿/试做版】先写简短草稿用于对齐方向再完善"
        },
        "implementation_opt": {
            "dialogue": (
                "用户：我现在的安排太乱了，做着做着就忘了。\n"
                "助手：你想怎么调整？\n"
                "用户：我把整个计划重新排一遍，按重要程度排序，还把步骤合并了。"
            ),
            "output": "【实施/实施-大调整/优化】重排整体计划并合并步骤，优化执行结构"
        },
        "evaluation_mid": {
            "dialogue": (
                "用户：我这周进展怎么样？\n"
                "助手：你觉得哪里可能卡住？\n"
                "用户：总体还行，但周末家里有事，可能会影响进度。"
            ),
            "output": "【评估/评估-阶段检查】当前进展正常，但周末安排可能带来延期风险"
        },
        "evaluation_done": {
            "dialogue": (
                "用户：这件事算做完了吗？\n"
                "助手：你自己满意吗？有没有达到预期？\n"
                "用户：我检查过了，效果符合预期，可以收尾了。"
            ),
            "output": "【评估/评估-完成确认/结果结论】完成并确认效果符合预期，进入收尾"
        },
        "scope_change": {
            "dialogue": (
                "用户：我原本只打算把客厅收拾一下。\n"
                "助手：现在计划变了吗？\n"
                "用户：我决定顺便把厨房也整理了，范围变大了。"
            ),
            "output": "【决策/决策-范围变更】从只整理客厅扩大为客厅+厨房一起整理"
        },
        "risk_blocker": {
            "dialogue": (
                "用户：我准备去办手续。\n"
                "助手：材料都齐了吗？\n"
                "用户：缺了一个证明，今天办不了，被卡住了。"
            ),
            "output": "【实施/实施-卡住/阻碍】缺关键材料导致无法继续办理，被阻塞"
        },
        "constraint_assumption": {
            "dialogue": (
                "用户：我原来打算慢慢来。\n"
                "助手：现在有什么新情况吗？\n"
                "用户：突然通知明天就要交，我必须今晚完成。"
            ),
            "output": "【决策/决策-条件/限制变化】截止时间提前到明天，需改计划赶在今晚完成"
        },
        "data_api_change": {
            "dialogue": (
                "用户：我在填表的时候发现跟之前不一样。\n"
                "助手：哪里不一样？\n"
                "用户：现在多了一栏要填紧急联系人电话，之前没有。"
            ),
            "output": "【实施/实施-信息/表格规则变化】表格新增紧急联系人电话字段，需要按新规则填写"
        },
        "ux_change": {
            "dialogue": (
                "用户：我每次去办事都要排很久的队。\n"
                "助手：有没有更省事的流程？\n"
                "用户：我改成先线上预约，到点再去，省得排队。"
            ),
            "output": "【实施/实施-流程体验调整】流程改为先预约再到场，减少排队等待"
        },
        "testing_quality": {
            "dialogue": (
                "用户：我总是做完就交，结果老出小问题。\n"
                "助手：可以给自己加个检查流程。\n"
                "用户：以后做完先按清单自查，再让朋友帮我再看一遍。"
            ),
            "output": "【评估/评估-检查标准/质量要求】新增自查清单与他人复核，提高交付质量"
        },
        "release_deploy": {
            "dialogue": (
                "用户：我把东西都整理好了。\n"
                "助手：接下来要给谁看或提交吗？\n"
                "用户：我把最终版发给对方确认，准备正式提交。"
            ),
            "output": "【实施/实施-交付/正式发布】发送最终版本给对方确认，进入正式提交/交付"
        },
        "feedback_reversal": {
            "dialogue": (
                "用户：我按之前的方法试了几天。\n"
                "助手：效果怎么样？\n"
                "用户：不行，越做越乱，我决定换个办法从头再来。"
            ),
            "output": "【决策/决策-推翻重来】否定原做法并更换策略，从头重启"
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

@router.post("/checkpoints/click", response_model=ApiResponse)
async def log_checkpoint_click(
    payload: CheckpointClickRequest,
    username: str = Depends(require_username),
):
    db = _db
    now = datetime.utcnow()
    last_click = await db.checkpoint_click_logs.find_one(
        {"username": username},
        sort=[("seq", -1)],
    )
    seq = int(last_click.get("seq") or 0) + 1 if last_click else 1

    doc = {
        "checkpointId": payload.checkpointId,
        "source": payload.source or "memotree",
        "username": username,
        "timestamp": now,
        "seq": seq,
    }
    result = await db.checkpoint_click_logs.insert_one(doc)
    return ApiResponse(success=True, data={"id": str(result.inserted_id), "seq": seq})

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

@router.post("/checkpoints/summary", response_model=ApiResponse)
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
    成功: 返回更新后的 checkpoint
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
    updated_doc = None
    if res.matched_count == 0:
        try:
            alt = (
                {"_id": checkpoint_id, "username": username}
                if isinstance(filt["_id"], ObjectId)
                else {"_id": ObjectId(checkpoint_id), "username": username}
            )
            await db.checkpoints.update_one(alt, {"$set": {"title": summary, "summary": intention}})
            updated_doc = await db.checkpoints.find_one(alt)
        except Exception:
            pass
    if not updated_doc:
        updated_doc = await db.checkpoints.find_one(filt)
    if not updated_doc:
        return ApiResponse(success=True, data=None)
    updated_doc["_id"] = str(updated_doc["_id"])
    return ApiResponse(success=True, data=updated_doc)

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
