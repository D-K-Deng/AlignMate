import requests, json
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List, Dict, Any, Optional, Tuple
from ..schemas import ApiResponse, MilestoneGenerationRequest, BulkEditMilestonesRequest, AiSuggestedCancelRequest, AiSuggestedApplyRequest, AiSuggestedUpdateCheckpointRequest, RebindMilestoneCheckpointRequest
from ..crud import get_milestones, create_milestone
from bson import ObjectId
from datetime import datetime
from app.config import settings
from ..database import db as _db
from ..dependencies import require_username

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = settings.auxiliary_model

router = APIRouter()

BACKUP_LOG_PATH = Path(__file__).resolve().parents[2] / "milestone_backup.log"

def _to_plain(obj):
    from bson import ObjectId as _OID
    if isinstance(obj, _OID):
        return str(obj)
    if isinstance(obj, dict):
        return {k: _to_plain(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_plain(x) for x in obj]
    return obj

def _annotate_order(ms_list: List[dict]) -> List[dict]:
    for idx, ms in enumerate(ms_list or []):
        ms["orderIndex"] = idx
    return ms_list

def _snapshot_milestones(milestones: List[dict]) -> List[dict]:
    snapshot: List[dict] = []
    for m in milestones or []:
        mid = m.get("_id")
        if mid is None:
            mid = m.get("id")
        snapshot.append({
            "id": str(mid) if mid is not None else "",
            "title": m.get("title", ""),
            "description": m.get("description", ""),
            "status": m.get("status"),
            "type": m.get("type"),
            "lineId": m.get("lineId"),
            "checkpoints": [str(cp) for cp in (m.get("checkpoints") or [])],
        })
    return snapshot

def _append_backup_log(entry: dict) -> None:
    log_entry = {
        "lineId": entry.get("lineId"),
        "username": entry.get("username"),
        "source": entry.get("source"),
        "state": entry.get("state"),
        "createdAt": entry.get("createdAt").isoformat() if entry.get("createdAt") else None,
        "updatedAt": entry.get("updatedAt").isoformat() if entry.get("updatedAt") else None,
        "milestones": entry.get("milestones"),
        "aiOriginal": entry.get("aiOriginal"),
    }
    BACKUP_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with BACKUP_LOG_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(log_entry, ensure_ascii=False) + "\n")

async def _fetch_line_with_milestones(db, line_id: str, username: str):
    def _as_oid(v):
        try:
            return ObjectId(v)
        except Exception:
            return v

    line = await db.milestone_lines.find_one({"lineId": line_id, "username": username})
    if not line:
        return None, []
    legend = line.get("legend", []) or []
    if legend:
        ids = [_as_oid(x) for x in legend]
        items_by_id = {
            str(doc["_id"]): doc
            async for doc in db.milestones.find({"_id": {"$in": ids}, "username": username})
        }
        ordered = [items_by_id[k] for k in legend if k in items_by_id]
        return line, ordered

    cur = db.milestones.find({"lineId": line_id, "username": username}).sort("_id", 1)
    ms = [doc async for doc in cur]
    return line, ms

async def _insert_ai_suggested_log(
    db,
    *,
    line_id: str,
    username: str,
    ai_original: List[dict],
    state: str,
    apply_context: Optional[dict] = None,
    milestones: Optional[List[dict]] = None,
):
    doc = {
        "lineId": line_id,
        "username": username,
        "source": "ai-suggested",
        "state": state,
        "aiOriginal": ai_original,
        "milestones": milestones,
        "applyContext": apply_context or {},
        "createdAt": datetime.utcnow(),
        "updatedAt": datetime.utcnow(),
    }
    res = await db.milestone_backup.insert_one(doc)
    doc["_id"] = res.inserted_id
    try:
        _append_backup_log(doc)
    except Exception:
        pass
    return str(res.inserted_id)

async def _update_ai_suggested_log(
    db,
    *,
    draft_id: str,
    username: str,
    updates: dict,
):
    updates = dict(updates or {})
    updates["updatedAt"] = datetime.utcnow()
    try:
        oid = ObjectId(draft_id)
    except Exception:
        return None
    res = await db.milestone_backup.update_one(
        {"_id": oid, "username": username, "source": "ai-suggested"},
        {"$set": updates}
    )
    if not res.matched_count:
        return None
    doc = await db.milestone_backup.find_one({"_id": oid})
    if doc:
        try:
            _append_backup_log(doc)
        except Exception:
            pass
    return doc

def _prepend_project_start(ai_list: List[dict], milestones: List[dict]) -> List[dict]:
    project = next((m for m in (milestones or []) if m.get("type") == "project-start"), None)
    if not project:
        return ai_list
    head = {
        "title": project.get("title", ""),
        "description": project.get("description", ""),
        "status": project.get("status"),
        "type": project.get("type"),
    }
    return [head, *ai_list]

async def _maybe_backup_milestones(db, line_id: str, milestones: List[dict], username: str, source: str) -> bool:
    snapshot = _snapshot_milestones(milestones)
    last_doc = await db.milestone_backup.find_one(
        {"lineId": line_id, "username": username},
        sort=[("createdAt", -1), ("_id", -1)]
    )
    if last_doc and last_doc.get("milestones") == snapshot:
        return False
    doc = {
        "lineId": line_id,
        "username": username,
        "milestones": snapshot,
        "source": source,
        "createdAt": datetime.utcnow(),
    }
    await db.milestone_backup.insert_one(doc)
    try:
        _append_backup_log(doc)
    except Exception:
        pass
    return True

@router.get("/milestones", response_model=ApiResponse)
async def list_milestones(
    id: Optional[str] = Query(
        default=None,
        description="可选的里程碑线 ID（lineId）。不传则返回所有 line 的里程碑。"
    ),
    username: str = Depends(require_username),
):
    """
    - 传 `id`：只返回该 lineId 的 milestones。
      示例：
        GET /api/milestones?id=1
        GET /api/milestones?id=2

    - 不传 `id`：返回所有 milestone_lines。
      示例：
        GET /api/milestones
    """

    from ..database import db as _db
    db = _db

    async def _fetch_by_legend_order(legend: List[str]) -> List[dict]:
        from bson import ObjectId as _OID

        oid_list = []
        oid_map = {} 
        for v in legend or []:
            try:
                oid = _OID(v) if isinstance(v, str) else v
                oid_list.append(oid)
                oid_map[str(oid)] = True
            except Exception:
                continue

        if not oid_list:
            return []

        items_by_id = {
            str(doc["_id"]): doc
            async for doc in db.milestones.find({"_id": {"$in": oid_list}, "username": username})
        }
        ordered = [items_by_id[k] for k in legend if k in items_by_id]
        return ordered

    def _line_sort_key(s: str):

        try:
            return (0, int(s))
        except Exception:
            return (1, str(s))

    if id is not None:
        line = await db.milestone_lines.find_one({"lineId": str(id), "username": username})
        if not line:
            return ApiResponse(success=True, data={"milestones": []})
        legend = line.get("legend") or []
        ms = await _fetch_by_legend_order(legend)
        return ApiResponse(success=True, data={"milestones": _to_plain(_annotate_order(ms))})

    lines = [doc async for doc in db.milestone_lines.find({"username": username}, {"lineId": 1, "legend": 1})]
    if not lines:
        return ApiResponse(success=True, data={"milestones": []})

    lines.sort(key=lambda x: _line_sort_key(str(x.get("lineId", ""))))

    all_ms: List[dict] = []
    for line in lines:
        legend = line.get("legend") or []
        part = await _fetch_by_legend_order(legend)
        all_ms.extend(part)

    return ApiResponse(success=True, data={"milestones": _to_plain(_annotate_order(all_ms))})

@router.put("/milestones/bulk-edit", response_model=ApiResponse)
async def bulk_edit_milestones(
    req: BulkEditMilestonesRequest,
    username: str = Depends(require_username),
):
    """
    批量编辑同一条 line 的 milestones：
    - 仅允许修改/删除状态为 pending 或 in_progress 的里程碑；completed 不可改动。
    - items 顺序即为新的 legend 顺序（project-start 若存在会自动置顶）。
    - deleteIds 用于显式删除（仅 pending/in_progress）。
    """
    db = _db

    def _as_oid(v):
        try:
            return ObjectId(v)
        except Exception:
            return v

    async def _fetch_line_with_milestones(line_id: str):
        line = await db.milestone_lines.find_one({"lineId": line_id, "username": username})
        if not line:
            return None, []
        legend = line.get("legend", []) or []
        if legend:
            ids = [_as_oid(x) for x in legend]
            items_by_id = {
                str(doc["_id"]): doc
                async for doc in db.milestones.find({"_id": {"$in": ids}, "username": username})
            }
            ordered = [items_by_id[k] for k in legend if k in items_by_id]
            return line, ordered

        cur = db.milestones.find({"lineId": line_id, "username": username}).sort("_id", 1)
        ms = [doc async for doc in cur]
        return line, ms

    line_doc, milestones = await _fetch_line_with_milestones(req.lineId)
    if not line_doc:
        raise HTTPException(status_code=404, detail=f"Milestone line '{req.lineId}' not found.")

    existing = {str(m["_id"]): m for m in milestones}
    delete_ids = set([str(x) for x in (req.deleteIds or [])])

    def _normalize_type(item):
        t = item.type
        if not t:
            return "normal"
        return t

    existing_non_project = sum(1 for m in milestones if m.get("type") != "project-start")
    delete_non_project = sum(
        1 for mid in delete_ids
        if (existing.get(mid) or {}).get("type") != "project-start"
    )
    new_non_project = sum(
        1 for item in req.items
        if not (item.id or getattr(item, "_id", None)) and _normalize_type(item) != "project-start"
    )
    expected_non_project = existing_non_project - delete_non_project + new_non_project
    if expected_non_project <= 0:
        raise HTTPException(status_code=400, detail="Cannot delete the last remaining milestone in this line.")

    def _find_active_index(line_document, within):
        cur_idx = next((i for i, m in enumerate(within) if m.get("status") == "in_progress"), None)
        if cur_idx is None and isinstance(line_document.get("activeIndex"), int):
            idx = line_document["activeIndex"]
            if 0 <= idx < len(within):
                cur_idx = idx
        return cur_idx

    original_active_idx = _find_active_index(line_doc, milestones)
    original_active_checkpoints: Optional[List[str]] = None
    original_active_id: Optional[str] = None
    original_active_doc = None
    if original_active_idx is not None and 0 <= original_active_idx < len(milestones):
        original_active = milestones[original_active_idx]
        if original_active:
            original_active_id = str(original_active.get("_id"))
            original_active_checkpoints = [str(cpid) for cpid in (original_active.get("checkpoints") or [])]
            original_active_doc = original_active

    # Guard: cannot delete completed / project-start
    for del_id in list(delete_ids):
        m = existing.get(del_id)
        if not m:
            continue
        if m.get("status") == "completed" or m.get("type") == "project-start":
            raise HTTPException(status_code=400, detail="Completed or project-start milestones cannot be deleted.")

    # Process items in desired order (only editable items are in req.items)
    ordered_editable_ids: List[str] = []

    for item in req.items:
        incoming_id = item.id or getattr(item, "_id", None)
        if incoming_id:
            incoming_id = str(incoming_id)
            if incoming_id not in existing:
                raise HTTPException(status_code=400, detail=f"Milestone '{incoming_id}' not found in line {req.lineId}.")

            ms = existing[incoming_id]
            if ms.get("type") == "project-start":
                # Already added at top; skip edits
                continue
            if ms.get("status") == "completed":
                raise HTTPException(status_code=400, detail="Completed milestones cannot be edited.")

            update_fields: Dict[str, Any] = {
                "title": item.title,
                "description": item.description or ""
            }
            if item.type:
                update_fields["type"] = item.type

            await db.milestones.update_one(
                {"_id": _as_oid(incoming_id), "username": username},
                {"$set": update_fields}
            )
            ordered_editable_ids.append(incoming_id)
        else:
            # Insert new milestone (default pending)
            doc = await create_milestone({
                "title": item.title,
                "description": item.description or "",
                "status": "pending",
                "lineId": req.lineId,
                "type": item.type or "normal",
            }, username=username)
            ordered_editable_ids.append(str(doc["_id"]))

    # Append remaining editable milestones (pending/in_progress) not in req.items, preserving original order
    for m in milestones:
        mid = str(m["_id"])
        if mid in delete_ids:
            continue
        if m.get("type") == "project-start":
            continue
        if m.get("status") == "completed":
            continue
        if mid in ordered_editable_ids:
            continue
        ordered_editable_ids.append(mid)

    # Rebuild legend: keep completed milestones in their original positions
    new_ids: List[str] = []
    project_start = next((m for m in milestones if m.get("type") == "project-start"), None)
    if project_start:
        new_ids.append(str(project_start["_id"]))

    last_editable_idx: Optional[int] = None
    for idx, m in enumerate(milestones):
        mid = str(m["_id"])
        if m.get("type") == "project-start":
            continue
        if mid in delete_ids:
            continue
        if m.get("status") == "completed":
            continue
        last_editable_idx = idx

    editable_pos = 0
    for idx, m in enumerate(milestones):
        mid = str(m["_id"])
        if m.get("type") == "project-start":
            continue
        if mid in delete_ids:
            continue
        if m.get("status") == "completed":
            new_ids.append(mid)
        else:
            if editable_pos < len(ordered_editable_ids):
                new_ids.append(ordered_editable_ids[editable_pos])
                editable_pos += 1
            else:
                new_ids.append(mid)

        if last_editable_idx is not None and idx == last_editable_idx and editable_pos < len(ordered_editable_ids):
            new_ids.extend(ordered_editable_ids[editable_pos:])
            editable_pos = len(ordered_editable_ids)

    if last_editable_idx is None and editable_pos < len(ordered_editable_ids):
        new_ids.extend(ordered_editable_ids[editable_pos:])

    # Perform deletions (pending/in_progress only)
    if delete_ids:
        await db.milestones.delete_many({
            "_id": {"$in": [_as_oid(x) for x in delete_ids]},
            "username": username
        })

    # Update legend and activeIndex
    await db.milestone_lines.update_one(
        {"_id": line_doc["_id"], "username": username},
        {"$set": {"legend": new_ids}}
    )

    # Re-fetch ordered milestones to return
    line_doc, refreshed = await _fetch_line_with_milestones(req.lineId)

    def _select_active_index() -> Optional[int]:
        if not refreshed:
            return None
        raw_idx = line_doc.get("activeIndex")
        if isinstance(raw_idx, int):
            if raw_idx < 0:
                raw_idx = 0
            if raw_idx >= len(refreshed):
                raw_idx = len(refreshed) - 1
        else:
            raw_idx = None
        if raw_idx is not None:
            candidate = refreshed[raw_idx]
            if candidate.get("type") == "project-start" or candidate.get("status") == "completed":
                raw_idx = None
        if raw_idx is None:
            raw_idx = next(
                (i for i, m in enumerate(refreshed) if m.get("type") != "project-start" and m.get("status") in ("pending", "in_progress")),
                None
            )
        return raw_idx

    active_idx = _select_active_index()
    new_active_id: Optional[str] = None
    if active_idx is not None and active_idx < len(refreshed):
        new_active_id = str(refreshed[active_idx].get("_id"))

    if active_idx is not None:
        for idx, ms in enumerate(refreshed):
            if ms.get("type") == "project-start":
                continue
            if ms.get("status") == "completed":
                continue
            desired = "in_progress" if idx == active_idx else "pending"
            if ms.get("status") != desired:
                await db.milestones.update_one({"_id": ms["_id"], "username": username}, {"$set": {"status": desired}})
                ms["status"] = desired

        if original_active_checkpoints and new_active_id and original_active_id != new_active_id:
            target_ms = refreshed[active_idx]
            current_cps = target_ms.get("checkpoints") or []
            if not current_cps:
                await db.milestones.update_one(
                    {"_id": target_ms["_id"], "username": username},
                    {"$set": {"checkpoints": original_active_checkpoints}}
                )
                target_ms["checkpoints"] = list(original_active_checkpoints)
                if original_active_doc:
                    await db.milestones.update_one(
                        {"_id": original_active_doc["_id"], "username": username},
                        {"$set": {"checkpoints": []}}
                    )
                    original_active_doc["checkpoints"] = []
    else:
        active_idx = len(refreshed)

    await db.milestone_lines.update_one(
        {"_id": line_doc["_id"], "username": username},
        {"$set": {"activeIndex": active_idx}}
    )

    await _maybe_backup_milestones(db, req.lineId, refreshed, username, "bulk-edit")

    return ApiResponse(success=True, data={"id": req.lineId, "milestones": _to_plain(_annotate_order(refreshed))})

@router.post("/milestones/ai-suggested/apply", response_model=ApiResponse)
async def apply_ai_suggested(
    req: AiSuggestedApplyRequest,
    username: str = Depends(require_username),
):
    db = _db
    try:
        draft_oid = ObjectId(req.draftId)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid draftId.")
    draft_doc = await db.milestone_backup.find_one(
        {"_id": draft_oid, "username": username, "source": "ai-suggested", "state": "draft"}
    )
    if not draft_doc:
        raise HTTPException(status_code=404, detail="Draft not found or already finalized.")

    apply_context = draft_doc.get("applyContext") or {}
    origin_line_id = apply_context.get("originLineId") or draft_doc.get("lineId")
    prefix_ids = [str(x) for x in (apply_context.get("prefixIds") or [])]
    checkpoint_id = apply_context.get("checkpointId")
    carry_checkpoint_ids = [str(x) for x in (apply_context.get("carryCheckpointIds") or [])]

    line_doc, milestones = await _fetch_line_with_milestones(db, origin_line_id, username)
    if not line_doc:
        raise HTTPException(status_code=404, detail=f"Milestone line '{origin_line_id}' not found.")

    new_ids: List[str] = []
    first_new_id: Optional[str] = None
    for j, item in enumerate(req.items or []):
        title = (item.title or "").strip()
        desc = (item.description or "").strip()
        status = "in_progress" if j == 0 else "pending"
        doc = await create_milestone({
            "title": title,
            "description": desc,
            "status": status,
            "lineId": origin_line_id,
            "type": item.type or "normal",
        }, username=username)
        new_id = str(doc["_id"])
        new_ids.append(new_id)
        if j == 0:
            first_new_id = new_id

    updated_legend = prefix_ids + new_ids
    await db.milestone_lines.update_one(
        {"_id": line_doc["_id"], "username": username},
        {"$set": {"legend": updated_legend, "activeIndex": len(prefix_ids)}}
    )

    def _as_oid(v):
        try:
            return ObjectId(v)
        except Exception:
            return v

    if prefix_ids:
        await db.milestones.update_many(
            {"_id": {"$in": [_as_oid(x) for x in prefix_ids]}, "username": username},
            {"$set": {"status": "completed"}}
        )

    await db.milestones.delete_many({
        "lineId": origin_line_id,
        "username": username,
        "_id": {"$nin": [_as_oid(x) for x in updated_legend]}
    })

    checkpoint_ids: List[str] = []
    if carry_checkpoint_ids:
        checkpoint_ids.extend(carry_checkpoint_ids)
    if checkpoint_id:
        checkpoint_ids.append(str(checkpoint_id))
    if checkpoint_ids and first_new_id:
        normalized = list(dict.fromkeys(checkpoint_ids))
        existing = await db.milestones.find_one(
            {"_id": _as_oid(first_new_id), "username": username},
            {"checkpoints": 1}
        )
        existing_ids = [str(x) for x in (existing.get("checkpoints") or [])] if existing else []
        to_append = [cid for cid in normalized if cid not in existing_ids]
        if to_append:
            await db.milestones.update_one(
                {"_id": _as_oid(first_new_id), "username": username},
                {"$push": {"checkpoints": {"$each": to_append}}}
            )

    line_doc, refreshed = await _fetch_line_with_milestones(db, origin_line_id, username)

    await _update_ai_suggested_log(
        db,
        draft_id=req.draftId,
        username=username,
        updates={
            "state": "applied",
            "milestones": _snapshot_milestones(refreshed),
        }
    )

    await _maybe_backup_milestones(db, origin_line_id, refreshed, username, "ai-suggested-apply")

    return ApiResponse(success=True, data={
        "id": origin_line_id,
        "milestones": _to_plain(_annotate_order(refreshed)),
        "draftId": req.draftId,
        "draftState": "applied",
    })

@router.post("/milestones/ai-suggested/cancel", response_model=ApiResponse)
async def cancel_ai_suggested(
    req: AiSuggestedCancelRequest,
    username: str = Depends(require_username),
):
    db = _db
    try:
        draft_oid = ObjectId(req.draftId)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid draftId.")
    draft_doc = await db.milestone_backup.find_one(
        {"_id": draft_oid, "username": username, "source": "ai-suggested", "state": "draft"}
    )
    if not draft_doc:
        raise HTTPException(status_code=404, detail="Draft not found or already finalized.")
    doc = await _update_ai_suggested_log(
        db,
        draft_id=req.draftId,
        username=username,
        updates={"state": "canceled"}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Draft not found.")
    return ApiResponse(success=True, data={"draftId": req.draftId, "draftState": "canceled"})

@router.post("/milestones/ai-suggested/update-checkpoint", response_model=ApiResponse)
async def update_ai_suggested_checkpoint(
    req: AiSuggestedUpdateCheckpointRequest,
    username: str = Depends(require_username),
):
    db = _db
    try:
        draft_oid = ObjectId(req.draftId)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid draftId.")
    draft_doc = await db.milestone_backup.find_one(
        {"_id": draft_oid, "username": username, "source": "ai-suggested", "state": "draft"}
    )
    if not draft_doc:
        raise HTTPException(status_code=404, detail="Draft not found or already finalized.")
    doc = await _update_ai_suggested_log(
        db,
        draft_id=req.draftId,
        username=username,
        updates={"applyContext.checkpointId": str(req.checkpointId)}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Draft not found.")
    return ApiResponse(success=True, data={"draftId": req.draftId})

@router.post("/milestones/rebind-checkpoint", response_model=ApiResponse)
async def rebind_milestone_checkpoint(
    req: RebindMilestoneCheckpointRequest,
    username: str = Depends(require_username),
):
    db = _db
    line_doc, milestones = await _fetch_line_with_milestones(db, req.lineId, username)
    if not line_doc or not milestones:
        return ApiResponse(success=True, data={"updated": False})

    target = next(
        (m for m in milestones if m.get("type") != "project-start" and m.get("status") == "in_progress"),
        None
    )
    if not target:
        target = next(
            (m for m in milestones if m.get("type") != "project-start" and m.get("status") == "pending"),
            None
        )
    if not target:
        return ApiResponse(success=True, data={"updated": False})

    checkpoint_id = str(req.checkpointId)
    from_checkpoint_id = str(req.fromCheckpointId) if req.fromCheckpointId else None

    if from_checkpoint_id and from_checkpoint_id != checkpoint_id:
        await db.milestones.update_one(
            {"_id": target["_id"], "username": username},
            {"$pull": {"checkpoints": from_checkpoint_id}}
        )

    existing = await db.milestones.find_one(
        {"_id": target["_id"], "username": username},
        {"checkpoints": 1}
    )
    existing_ids = [str(x) for x in (existing.get("checkpoints") or [])] if existing else []
    if checkpoint_id not in existing_ids:
        await db.milestones.update_one(
            {"_id": target["_id"], "username": username},
            {"$push": {"checkpoints": checkpoint_id}}
        )
    refreshed = await db.milestones.find_one({"_id": target["_id"], "username": username})

    return ApiResponse(success=True, data={
        "updated": True,
        "milestone": _to_plain(refreshed) if refreshed else None
    })

@router.post("/milestones/generate", response_model=ApiResponse)
async def generate_milestones(
    req: MilestoneGenerationRequest,
    request: Request,
    username: str = Depends(require_username),
):
    def _to_plain(obj):
        from bson import ObjectId as _OID
        if isinstance(obj, _OID):
            return str(obj)
        if isinstance(obj, dict):
            return {k: _to_plain(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [_to_plain(x) for x in obj]
        return obj

    def _call_gpt(messages_payload: list) -> dict:
        headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
        payload = {"model": MODEL_ID, "messages": messages_payload}
        try:
            resp = requests.post(API_URL, headers=headers, json=payload, timeout=(10, 120))
            resp.raise_for_status()
        except requests.HTTPError as e:
            detail_text = getattr(e.response, "text", "") if getattr(e, "response", None) is not None else str(e)
            raise HTTPException(status_code=e.response.status_code if getattr(e, "response", None) else 502,
                                detail=f"AI bad request: {detail_text}")
        except requests.RequestException as e:
            raise HTTPException(status_code=502, detail=f"AI request failed: {e}")

        try:
            body = resp.json()
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"AI JSON parse error: {e}; raw={resp.text[:200]}")
        choices = body.get("choices") or []
        if not choices or not isinstance(choices[0], dict):
            raise HTTPException(status_code=502, detail=f"AI response missing choices: {body}")
        message = choices[0].get("message") or {}
        content = (message.get("content") or "").strip()

        if content.startswith("```"):
            lines = [ln for ln in content.splitlines() if not ln.strip().startswith("```")]
            content = "\n".join(lines).strip()

        try:
            parsed = json.loads(content)
        except json.JSONDecodeError:
            import re
            m = re.search(r'(\{.*\}|\[.*\])', content, re.S)
            if not m:
                raise HTTPException(status_code=500, detail=f"AI returned non-JSON: {content[:200]}")
            parsed = json.loads(m.group(1))

        if isinstance(parsed, list):
            return {"mode": "create", "milestones": parsed}
        return parsed

    async def _allocate_next_line_id(db) -> str:
        used = await db.milestone_lines.distinct("lineId", {"username": username})
        nums = {int(x) for x in used if str(x).isdigit()}
        n = 1
        while n in nums:
            n += 1
        return str(n)

    async def _ensure_line_doc(db, line_id: str, parent_line_id: Optional[str] = None):
        doc = await db.milestone_lines.find_one({"lineId": line_id, "username": username})
        if doc:
            return doc
        to_insert = {
            "lineId": line_id,
            "parentLineId": parent_line_id,
            "legend": [],
            "activeIndex": 0,
            "username": username,
        }
        await db.milestone_lines.insert_one(to_insert)
        return await db.milestone_lines.find_one({"lineId": line_id, "username": username})

    async def _fetch_line_with_milestones(db, line_id: str):
        line = await db.milestone_lines.find_one({"lineId": line_id, "username": username})
        if not line:
            return None, []
        legend = line.get("legend", [])
        if not legend:
            cur = db.milestones.find({"lineId": line_id, "username": username}).sort("_id", 1)
            ms = [doc async for doc in cur]
            if ms:
                legend_ids = [str(d["_id"]) for d in ms]
                await db.milestone_lines.update_one(
                    {"_id": line["_id"], "username": username},
                    {"$set": {"legend": legend_ids}}
                )
                line["legend"] = legend_ids
            return line, ms
        from bson import ObjectId as _OID
        ids = [_OID(x) if isinstance(x, str) else x for x in legend]
        items_by_id = {
            str(doc["_id"]): doc
            async for doc in db.milestones.find({"_id": {"$in": ids}, "username": username})
        }
        ordered = [items_by_id[k] for k in legend if k in items_by_id]
        return line, ordered

    async def _upsert_ms(
        title: str,
        desc: str,
        *,
        status: str,
        line_id: str,
        reuse: bool = True,
        ms_type: Optional[str] = None,
        checkpoints: Optional[List[str]] = None
    ):
        from bson import ObjectId as _OID
        def _reuse_key():
            key = {"title": title, "lineId": line_id, "username": username, "description": desc}
            if ms_type is not None:
                key["type"] = ms_type
            return key

        def _to_oid(v):
            if isinstance(v, _OID):
                return v
            if isinstance(v, str):
                try:
                    return _OID(v)
                except Exception:
                    return v
            return v

        oid = None
        if reuse:
            existing = await db.milestones.find_one(
                _reuse_key()
            )
            if existing:
                oid = existing["_id"]

        if not oid and reuse:
            base_doc = {"title": title, "description": desc, "lineId": line_id}
            if ms_type is not None:
                base_doc["type"] = ms_type
            doc = await create_milestone(base_doc, username=username)
            if doc and "_id" in doc:
                oid = _to_oid(doc["_id"])

        set_fields: Dict[str, Any] = {
            "status": status,
            "lineId": line_id,
            "title": title,
            "description": desc,
        }
        if ms_type is not None:
            set_fields["type"] = ms_type
        if checkpoints is not None:
            set_fields["checkpoints"] = [str(cp) for cp in checkpoints]
        set_fields["username"] = username

        set_on_insert: Dict[str, Any] = {}
        if checkpoints is None:
            set_on_insert["checkpoints"] = []

        update_doc: Dict[str, Any] = {"$set": set_fields}
        if set_on_insert:
            update_doc["$setOnInsert"] = set_on_insert

        if oid:
            await db.milestones.update_one(
                {"_id": _to_oid(oid), "username": username},
                update_doc,
                upsert=True
            )
            key = {"_id": _to_oid(oid), "username": username}
        else:
            key = _reuse_key()
            await db.milestones.update_one(key, update_doc, upsert=True)

        fresh = await db.milestones.find_one(key)
        if not fresh:
            raise HTTPException(status_code=500, detail="Failed to fetch milestone after insert/update.")
        return fresh

    async def _fetch_checkpoint_by_id(cp_id: Optional[str]) -> Optional[dict]:
        if not cp_id:
            return None
        filters = []
        try:
            filters.append({"_id": ObjectId(cp_id), "username": username})
        except Exception:
            pass
        filters.append({"_id": cp_id, "username": username})
        for filt in filters:
            doc = await db.checkpoints.find_one(filt)
            if doc:
                return doc
        return None

    async def _get_checkpoint_ancestry_ids(cp_id: Optional[str]) -> set:
        if not cp_id:
            return set()
        ids: set = set()
        current = await _fetch_checkpoint_by_id(cp_id)
        while current:
            cid = str(current.get("_id") or current.get("id") or "")
            if not cid or cid in ids:
                break
            ids.add(cid)
            parent_id = current.get("parentId")
            if not parent_id:
                break
            current = await _fetch_checkpoint_by_id(str(parent_id))
        return ids

    async def _clone_line_prefix(
        source_line_id: str,
        new_line_id: str,
        *,
        parent_line_id: Optional[str],
        branch_parent_checkpoint_id: Optional[str],
    ):
        await _ensure_line_doc(db, new_line_id, parent_line_id=parent_line_id)
        src_line, src_ms = await _fetch_line_with_milestones(db, source_line_id)
        if not src_line or not src_ms:
            return

        legend = src_line.get("legend", []) or []
        if not legend:
            return

        id2ms = {str(m["_id"]): m for m in src_ms}

        cutoff_idx = None
        if branch_parent_checkpoint_id:
            for i, mid in enumerate(legend):
                m = id2ms.get(str(mid))
                if not m:
                    continue
                cps = [str(x) for x in (m.get("checkpoints") or [])]
                if str(branch_parent_checkpoint_id) in cps:
                    cutoff_idx = i
                    break

        if cutoff_idx is None:
            ai = src_line.get("activeIndex")
            if isinstance(ai, int) and 0 <= ai < len(legend):
                cutoff_idx = ai

        if cutoff_idx is None:
            cutoff_idx = 0

        allowed_checkpoint_ids: Optional[set] = None
        if branch_parent_checkpoint_id:
            allowed_checkpoint_ids = await _get_checkpoint_ancestry_ids(branch_parent_checkpoint_id)

        cutoff_ms = id2ms.get(str(legend[cutoff_idx]))
        if cutoff_ms and cutoff_ms.get("type") == "project-start":
            prefix_ids = [str(x) for x in legend[: cutoff_idx + 1]]
            legend_ids: List[str] = []
            active_idx = None

            for pid in prefix_ids:
                it = id2ms.get(str(pid))
                if not it:
                    continue
                status = it.get("status", "pending")
                if status == "pending":
                    continue
                fresh = await _upsert_ms(
                    it.get("title", ""),
                    it.get("description", ""),
                    status=status,
                    line_id=new_line_id,
                    reuse=False,
                    ms_type=it.get("type")
                )
                cps = [str(x) for x in (it.get("checkpoints") or [])]
                if allowed_checkpoint_ids is not None:
                    cps = [cp for cp in cps if cp in allowed_checkpoint_ids]
                if cps:
                    await db.milestones.update_one(
                        {"_id": fresh["_id"], "username": username},
                        {"$set": {"checkpoints": cps}}
                    )

                legend_ids.append(str(fresh["_id"]))
                if status == "in_progress" and active_idx is None:
                    active_idx = len(legend_ids) - 1

            await db.milestone_lines.update_one(
                {"lineId": new_line_id, "username": username},
                {"$set": {"legend": legend_ids, "activeIndex": active_idx if active_idx is not None else len(legend_ids)}}
            )
            return

        legend_ids: List[str] = []
        active_idx = None
        new_ids_by_index: List[Optional[str]] = []

        for i, mid in enumerate(legend):
            it = id2ms.get(str(mid))
            if not it:
                new_ids_by_index.append(None)
                continue

            if i < cutoff_idx:
                status = "completed"
            elif i == cutoff_idx:
                status = "in_progress"
            else:
                status = "pending"

            fresh = await _upsert_ms(
                it.get("title", ""),
                it.get("description", ""),
                status=status,
                line_id=new_line_id,
                reuse=False,
                ms_type=it.get("type")
            )
            if i <= cutoff_idx:
                cps = [str(x) for x in (it.get("checkpoints") or [])]
                if allowed_checkpoint_ids is not None:
                    cps = [cp for cp in cps if cp in allowed_checkpoint_ids]
                if cps:
                    await db.milestones.update_one(
                        {"_id": fresh["_id"], "username": username},
                        {"$set": {"checkpoints": cps}}
                    )

            legend_ids.append(str(fresh["_id"]))
            new_ids_by_index.append(str(fresh["_id"]))
            if status == "in_progress" and active_idx is None:
                active_idx = len(legend_ids) - 1

        if active_idx is None:
            candidate_idx = None
            for i in range(cutoff_idx + 1, len(legend)):
                src_it = id2ms.get(str(legend[i]))
                if not src_it:
                    continue
                if src_it.get("type") == "project-start":
                    continue
                candidate_idx = i
                break

            if candidate_idx is not None:
                new_id = new_ids_by_index[candidate_idx]
                if new_id:
                    await db.milestones.update_one(
                        {"_id": ObjectId(new_id), "username": username},
                        {"$set": {"status": "in_progress"}}
                    )
                    try:
                        active_idx = legend_ids.index(new_id)
                    except ValueError:
                        active_idx = None

        await db.milestone_lines.update_one(
            {"lineId": new_line_id, "username": username},
            {"$set": {"legend": legend_ids, "activeIndex": active_idx if active_idx is not None else len(legend_ids)}}
        )

    async def _set_checkpoint_line(cp_id: Optional[str], line_id: str):
        if not cp_id:
            return
        filters = []
        try:
            filters.append({"_id": ObjectId(cp_id), "username": username})
        except Exception:
            pass
        filters.append({"_id": cp_id, "username": username})
        for filt in filters:
            res = await db.checkpoints.update_one(filt, {"$set": {"lineId": line_id}})
            if res.matched_count:
                return


    from ..database import db as _db
    db = _db

    parent_line_id = None
    target_line_id = None
    root_checkpoint_id = getattr(req, "rootCheckpointId", None)
    if root_checkpoint_id:
        root_checkpoint_id = str(root_checkpoint_id)
    if getattr(req, "branch", False):
        parent_line_id = getattr(req, "id", None)
        target_line_id = await _allocate_next_line_id(db)
        await _ensure_line_doc(db, target_line_id, parent_line_id=parent_line_id)
        if parent_line_id:
            branch_parent_checkpoint_id = None
            branch_checkpoint_id = getattr(req, "checkpointId", None)
            if branch_checkpoint_id:
                cp_doc = await _fetch_checkpoint_by_id(str(branch_checkpoint_id))
                if cp_doc and cp_doc.get("parentId"):
                    branch_parent_checkpoint_id = str(cp_doc.get("parentId"))
            await _clone_line_prefix(
                parent_line_id,
                target_line_id,
                parent_line_id=parent_line_id,
                branch_parent_checkpoint_id=branch_parent_checkpoint_id,
            )
    else:
        if getattr(req, "id", None):
            target_line_id = req.id
            await _ensure_line_doc(db, target_line_id)
        else:
            target_line_id = await _allocate_next_line_id(db)
            await _ensure_line_doc(db, target_line_id)

    line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
    if line_doc is None:
        raise HTTPException(status_code=500, detail="Milestone line doc not found or failed to create.")

    await _set_checkpoint_line(root_checkpoint_id, target_line_id)
    checkpoint_id_for_line = getattr(req, "checkpointId", None)
    if checkpoint_id_for_line:
        await _set_checkpoint_line(str(checkpoint_id_for_line), target_line_id)

    project_launch = next((m for m in milestones if m.get("type") == "project-start"), None)
    legend = line_doc.get("legend") or []
    if not project_launch and not legend:
        checkpoint_links: List[str] = []
        if root_checkpoint_id:
            checkpoint_links.append(root_checkpoint_id)
        elif getattr(req, "checkpointId", None):
            checkpoint_links.append(str(req.checkpointId))

        project_launch = await _upsert_ms(
            "Project Launch",
            "Project officially started with clear objectives",
            status="completed",
            line_id=target_line_id,
            reuse=False,
            ms_type="project-start",
            checkpoints=checkpoint_links
        )

        line_doc = await _ensure_line_doc(db, target_line_id, parent_line_id=parent_line_id)
        legend = line_doc.get("legend") or []
        launch_id = str(project_launch["_id"])
        new_legend = [launch_id, *[item for item in legend if str(item) != launch_id]]
        new_active_index = line_doc.get("activeIndex", 0)
        if new_active_index >= len(new_legend):
            new_active_index = 0 if len(new_legend) <= 1 else 1

        await db.milestone_lines.update_one(
            {"_id": line_doc["_id"]},
            {"$set": {"legend": new_legend, "activeIndex": new_active_index}}
        )
        line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)

    non_project_milestones = [m for m in milestones if m.get("type") != "project-start"]

    did_generate = False
    action = "no"
    if not non_project_milestones:
        gen_messages = [
            {"role": "system", "content":
                '你是一个里程碑生成助手。只输出如下 JSON：{"mode":"create","milestones":[{"title":"...","description":"..."}]}。不要输出多余文字/代码块。生成 3-6 个，标题简短，描述<=40字。'
            },
            {"role": "user", "content": f"任务/目标：{req.msg}"}
        ]
        result = _call_gpt(gen_messages)
        if not isinstance(result, dict) or "milestones" not in result:
            raise HTTPException(status_code=500, detail=f"AI JSON missing 'milestones': {result}")

        legend_ids: List[str] = []
        launch = next((m for m in milestones if m.get("type") == "project-start"), None)
        if launch:
            legend_ids.append(str(launch["_id"]))
        for idx, ms in enumerate(result["milestones"]):
            fresh = await _upsert_ms(
                (ms.get("title") or "").strip(),
                (ms.get("description") or "").strip(),
                status=("in_progress" if idx == 0 else "pending"),
                line_id=target_line_id,
                reuse=True,
                ms_type=(ms.get("type") if isinstance(ms, dict) else None)
            )
            legend_ids.append(str(fresh["_id"]))
        active_index = 1 if len(legend_ids) > 1 else 0
        await db.milestone_lines.update_one(
            {"_id": line_doc["_id"]},
            {"$set": {"legend": legend_ids, "activeIndex": active_index}}
        )
        line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
        did_generate = True
        action = "created"

    if did_generate:
        cur_idx = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
        cur_ms = milestones[cur_idx] if cur_idx is not None else None
        cpid = getattr(req, "checkpointId", None)
        if cpid and cur_ms:
            cpid = str(cpid)
            await db.milestones.update_one({"_id": cur_ms["_id"]}, {"$addToSet": {"checkpoints": cpid}})
            cur_ms.setdefault("checkpoints", [])
            if cpid not in cur_ms["checkpoints"]:
                cur_ms["checkpoints"].append(cpid)
            for i, m in enumerate(milestones):
                if m["_id"] == cur_ms["_id"]:
                    milestones[i] = cur_ms
                    break
        await _maybe_backup_milestones(db, target_line_id, milestones, username, "generate")
        try:
            await _insert_ai_suggested_log(
                db,
                line_id=target_line_id,
                username=username,
                ai_original=_prepend_project_start(result.get("milestones") or [], milestones),
                state="applied",
                apply_context={"originLineId": target_line_id, "branch": bool(getattr(req, "branch", False))},
                milestones=_snapshot_milestones(milestones)
            )
        except Exception:
            pass
        return ApiResponse(success=True, data={
            "id": target_line_id,
            "milestones": _to_plain(_annotate_order(milestones)),
            "currentInProgress": _to_plain(cur_ms),
            "draftState": "applied",
            "action": action,
        })

    current_index = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
    if current_index is None:
        pending_index = next((i for i, m in enumerate(milestones) if m.get("status") == "pending"), None)
        if pending_index is not None:
            await db.milestones.update_one({"_id": milestones[pending_index]["_id"]}, {"$set": {"status": "in_progress"}})
            await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": pending_index}})
            current_index = pending_index

    if current_index is None:
        return ApiResponse(success=True, data={
            "id": target_line_id,
            "milestones": _to_plain(milestones),
            "currentInProgress": None,
            "action": action,
        })

    current_ms = milestones[current_index]
    done_prefix = milestones[:current_index]
    after_current = milestones[current_index + 1:] if current_index + 1 < len(milestones) else []

    if (req.msg or "").strip():
        def _brief(ms_list):
            return [{"title": m.get("title", ""), "description": m.get("description", "")} for m in ms_list]

        eval_messages = [
            {"role": "system", "content":
                """你是里程碑评估助手。你的任务是根据当前对话状态判断用户行为，并严格只输出一个 JSON 对象，不得输出任何其他内容。

输出格式必须严格符合以下结构：

{
  "action": "no" | "completed" | "pivot",
  "reason": "简短中文说明",
  "replace_from": "current" | "next",
  "new": [
    { "title": "...", "description": "..." }
  ]
}

action 的含义如下：
action = "no" 表示无法判断用户是否取得进展，或用户尚未在当前里程碑上产生实质性推进。
action = "completed" 表示任务整体方向未发生变化，且当前里程碑已经完成。
action = "pivot" 表示任务整体方向发生变化，需要重新规划后续路线。

当 action 为 "no" 或 "completed" 时，replace_from 必须为 "current"，且 new 必须为空数组。

当 action 为 "pivot" 时，replace_from 的取值必须满足以下条件之一：
如果当前里程碑尚未完成，或用户的转向使当前里程碑不再继续执行，则 replace_from = "current"。
如果当前里程碑已经完成，但用户决定改变后续执行方向，则 replace_from = "next"。

当 action 为 "pivot" 时，new 仅表示从 replace_from 指定位置开始的后续新路线。
new 不得包含 replace_from 之前已经完成的任何里程碑。
new 中的每一项必须是可执行的后续里程碑，总数必须在 3 到 6 个之间。

除上述 JSON 对象外，不得输出任何解释、说明或代码块。"""
            },
            {"role": "user", "content":
                "已完成前缀（保留）：\n"
                f"{json.dumps(_brief(done_prefix), ensure_ascii=False)}\n\n"
                "当前进行中：\n"
                f"{json.dumps(_brief([current_ms])[0], ensure_ascii=False)}\n\n"
                "后续待进行：\n"
                f"{json.dumps(_brief(after_current), ensure_ascii=False)}\n\n"
                f"最新用户消息：{req.msg}\n"
                "请严格按 JSON 返回。"
            }
        ]
        result = _call_gpt(eval_messages)
        action = None
        if isinstance(result, dict) and "action" in result:
            action = str(result["action"]).lower()
        if action is None and "completed_current" in result:
            action = "completed" if bool(result["completed_current"]) else "no"
        if action not in ("no", "completed", "pivot"):
            raise HTTPException(status_code=500, detail=f"AI JSON invalid 'action': {result}")
        action = str(action).lower()

        if action == "completed":
            await db.milestones.update_one({"_id": current_ms["_id"]}, {"$set": {"status": "completed"}})
            cpid = getattr(req, "checkpointId", None)
            if cpid and current_ms and not getattr(req, "branch", False):
                cpid = str(cpid)
                await db.milestones.update_one(
                    {"_id": current_ms["_id"], "username": username},
                    {"$addToSet": {"checkpoints": cpid}}
                )
                current_ms.setdefault("checkpoints", [])
                if cpid not in current_ms["checkpoints"]:
                    current_ms["checkpoints"].append(cpid)
            next_index = current_index + 1
            if next_index < len(milestones):
                await db.milestones.update_one({"_id": milestones[next_index]["_id"]}, {"$set": {"status": "in_progress"}})
                await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": next_index}})
                if cpid and getattr(req, "branch", False):
                    await db.milestones.update_one(
                        {"_id": milestones[next_index]["_id"], "username": username},
                        {"$addToSet": {"checkpoints": cpid}}
                    )
            else:
                await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": len(milestones)}})

        elif action == "pivot":
            new_list = result.get("new") or []
            is_branch = bool(getattr(req, "branch", False)) 
            if isinstance(new_list, list) and new_list:
                replace_from = str(result.get("replace_from") or "current").lower()
                # if is_branch:
                #     replace_from = "current"
                if replace_from not in ("current", "next"):
                    replace_from = "current"
                if replace_from == "next":
                    prefix_ids = line_doc.get("legend", [])[: current_index + 1]
                else:
                    prefix_ids = line_doc.get("legend", [])[: current_index]
                carry_checkpoint_ids: List[str] = []
                if replace_from == "current":
                    carry_checkpoint_ids = [str(x) for x in (current_ms.get("checkpoints") or [])]

                id2ms = {str(m["_id"]): m for m in milestones}
                preview: List[dict] = []
                for pid in prefix_ids:
                    src_m = id2ms.get(pid)
                    if not src_m:
                        continue
                    preview.append({
                        "_id": str(src_m.get("_id")),
                        "title": src_m.get("title", ""),
                        "description": src_m.get("description", ""),
                        "status": "completed",
                        "type": src_m.get("type"),
                        "lineId": target_line_id,
                        "checkpoints": [str(x) for x in (src_m.get("checkpoints") or [])],
                    })

                for j, it in enumerate(new_list):
                    title = (it.get("title") or "").strip()
                    desc  = (it.get("description") or "").strip()
                    status = "in_progress" if j == 0 else "pending"
                    preview.append({
                        "title": title,
                        "description": desc,
                        "status": status,
                        "type": it.get("type") if isinstance(it, dict) else None,
                        "lineId": target_line_id,
                        "checkpoints": [],
                    })

                apply_context = {
                    "originLineId": target_line_id,
                    "branch": is_branch,
                    "prefixIds": [str(x) for x in prefix_ids],
                    "carryCheckpointIds": carry_checkpoint_ids,
                    "checkpointId": str(getattr(req, "checkpointId", "")) if getattr(req, "checkpointId", None) else None,
                }
                draft_id = await _insert_ai_suggested_log(
                    db,
                    line_id=target_line_id,
                    username=username,
                    ai_original=_prepend_project_start(new_list, milestones),
                    state="draft",
                    apply_context=apply_context,
                )

                if is_branch and replace_from == "current":
                    cpid = getattr(req, "checkpointId", None)
                    if cpid and current_ms:
                        cpid = str(cpid)
                        await db.milestones.update_one(
                            {"_id": current_ms["_id"], "username": username},
                            {"$addToSet": {"checkpoints": cpid}}
                        )
                        current_ms.setdefault("checkpoints", [])
                        if cpid not in current_ms["checkpoints"]:
                            current_ms["checkpoints"].append(cpid)

                return ApiResponse(success=True, data={
                    "id": target_line_id,
                    "milestones": _to_plain(_annotate_order(preview)),
                    "currentInProgress": _to_plain(current_ms),
                    "draftId": draft_id,
                    "draftState": "draft",
                    "action": "pivot",
                })


        line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)

    cur_idx = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
    cur_ms = milestones[cur_idx] if cur_idx is not None else None
    cpid = getattr(req, "checkpointId", None)
    if action != "completed" and cpid and cur_ms:
        cpid = str(cpid)
        await db.milestones.update_one({"_id": cur_ms["_id"]}, {"$addToSet": {"checkpoints": cpid}})
        cur_ms.setdefault("checkpoints", [])
        if cpid not in cur_ms["checkpoints"]:
            cur_ms["checkpoints"].append(cpid)
        for i, m in enumerate(milestones):
            if m["_id"] == cur_ms["_id"]:
                milestones[i] = cur_ms
                break

    await _maybe_backup_milestones(db, target_line_id, milestones, username, "generate")

    return ApiResponse(success=True, data={
        "id": target_line_id,
        "milestones": _to_plain(_annotate_order(milestones)),
        "currentInProgress": _to_plain(cur_ms),
        "action": action,
    })
