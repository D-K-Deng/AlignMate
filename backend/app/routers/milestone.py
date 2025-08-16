import requests, json
from fastapi import APIRouter, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List, Dict, Any, Optional, Tuple
from ..schemas import ApiResponse, MilestoneGenerationRequest
from ..crud import get_milestones, create_milestone
from bson import ObjectId
from datetime import datetime
from app.config import settings

API_URL = settings.api_url
API_KEY = settings.api_key
MODEL_ID = "gpt-5-mini"

router = APIRouter()

@router.get("/milestones", response_model=ApiResponse)
async def list_milestones(
    id: Optional[str] = Query(
        default=None,
        description="可选的里程碑线 ID（lineId）。不传则返回所有 line 的里程碑。"
    ),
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

    def _to_plain(obj):
        from bson import ObjectId as _OID
        if isinstance(obj, _OID):
            return str(obj)
        if isinstance(obj, dict):
            return {k: _to_plain(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [_to_plain(x) for x in obj]
        return obj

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
            async for doc in db.milestones.find({"_id": {"$in": oid_list}})
        }
        ordered = [items_by_id[k] for k in legend if k in items_by_id]
        return ordered

    def _line_sort_key(s: str):

        try:
            return (0, int(s))
        except Exception:
            return (1, str(s))

    if id is not None:
        line = await db.milestone_lines.find_one({"lineId": str(id)})
        if not line:
            return ApiResponse(success=True, data={"milestones": []})
        legend = line.get("legend") or []
        ms = await _fetch_by_legend_order(legend)
        return ApiResponse(success=True, data={"milestones": _to_plain(ms)})

    lines = [doc async for doc in db.milestone_lines.find({}, {"lineId": 1, "legend": 1})]
    if not lines:
        return ApiResponse(success=True, data={"milestones": []})

    lines.sort(key=lambda x: _line_sort_key(str(x.get("lineId", ""))))

    all_ms: List[dict] = []
    for line in lines:
        legend = line.get("legend") or []
        part = await _fetch_by_legend_order(legend)
        all_ms.extend(part)

    return ApiResponse(success=True, data={"milestones": _to_plain(all_ms)})


@router.post("/milestones/generate", response_model=ApiResponse)
async def generate_milestones(req: MilestoneGenerationRequest, request: Request):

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
        print("\n[milestones.generate][AI raw]:\n" + content[:2000] + "\n", flush=True)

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
        used = await db.milestone_lines.distinct("lineId")
        nums = {int(x) for x in used if str(x).isdigit()}
        n = 1
        while n in nums:
            n += 1
        return str(n)

    async def _ensure_line_doc(db, line_id: str, parent_line_id: Optional[str] = None):
        doc = await db.milestone_lines.find_one({"lineId": line_id})
        if doc:
            return doc
        to_insert = {"lineId": line_id, "parentLineId": parent_line_id, "legend": [], "activeIndex": 0}
        await db.milestone_lines.insert_one(to_insert)
        return await db.milestone_lines.find_one({"lineId": line_id})

    async def _fetch_line_with_milestones(db, line_id: str):
        line = await db.milestone_lines.find_one({"lineId": line_id})
        if not line:
            return None, []
        legend = line.get("legend", [])
        if not legend:
            cur = db.milestones.find({"lineId": line_id}).sort("_id", 1)
            ms = [doc async for doc in cur]
            if ms:
                legend_ids = [str(d["_id"]) for d in ms]
                await db.milestone_lines.update_one({"_id": line["_id"]}, {"$set": {"legend": legend_ids}})
                line["legend"] = legend_ids
            return line, ms
        from bson import ObjectId as _OID
        ids = [_OID(x) if isinstance(x, str) else x for x in legend]
        items_by_id = {str(doc["_id"]): doc async for doc in db.milestones.find({"_id": {"$in": ids}})}
        ordered = [items_by_id[k] for k in legend if k in items_by_id]
        return line, ordered

    async def _upsert_ms(title: str, desc: str, *, status: str, line_id: str, reuse: bool = True):
        from bson import ObjectId as _OID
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
            existing = await db.milestones.find_one({"title": title, "lineId": line_id})
            if existing:
                oid = existing["_id"]

        if not oid:
            if reuse:
                doc = await create_milestone({"title": title, "description": desc})
                if doc and "_id" in doc:
                    oid = _to_oid(doc["_id"])
            if not oid:
                ins = await db.milestones.insert_one({
                    "title": title,
                    "description": desc,
                    "status": status,
                    "checkpoints": [],
                    "lineId": line_id
                })
                oid = ins.inserted_id

        await db.milestones.update_one(
            {"_id": _to_oid(oid)},
            {"$set": {
                "status": status,
                "checkpoints": [],
                "lineId": line_id,
                "title": title,
                "description": desc
            }},
            upsert=True
        )
        fresh = await db.milestones.find_one({"_id": _to_oid(oid)})
        if not fresh:
            raise HTTPException(status_code=500, detail="Failed to fetch milestone after insert/update.")
        return fresh

    async def _clone_line(source_line_id: str, new_line_id: str, parent_line_id: Optional[str]):
        await _ensure_line_doc(db, new_line_id, parent_line_id=parent_line_id)
        src_line, src_ms = await _fetch_line_with_milestones(db, source_line_id)
        if not src_line or not src_ms:
            return
        legend_ids = []
        for it in src_ms:
            fresh = await _upsert_ms(
                it.get("title",""), it.get("description",""),
                status=it.get("status","pending"),
                line_id=new_line_id,
                reuse=True
            )
            legend_ids.append(str(fresh["_id"]))
        await db.milestone_lines.update_one(
            {"lineId": new_line_id},
            {"$set": {"legend": legend_ids, "activeIndex": src_line.get("activeIndex", 0)}}
        )

    from ..database import db as _db
    db = _db

    # 目标线 ID 分配
    parent_line_id = None
    target_line_id = None
    if getattr(req, "branch", False):
        parent_line_id = getattr(req, "id", None)
        target_line_id = await _allocate_next_line_id(db)
        await _ensure_line_doc(db, target_line_id, parent_line_id=parent_line_id)
        if parent_line_id:
            await _clone_line(parent_line_id, target_line_id, parent_line_id=parent_line_id)
    else:
        if getattr(req, "id", None):
            target_line_id = req.id
            await _ensure_line_doc(db, target_line_id)
        else:
            target_line_id = await _allocate_next_line_id(db)
            await _ensure_line_doc(db, target_line_id)

    #  空线生成基础线
    line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
    if line_doc is None:
        raise HTTPException(status_code=500, detail="Milestone line doc not found or failed to create.")

    did_generate = False
    if not milestones:
        gen_messages = [
            {"role": "system", "content": (
                "你是一个里程碑生成助手。只输出如下 JSON："
                '{"mode":"create","milestones":[{"title":"...","description":"..."}]}'
                "。不要输出多余文字/代码块。生成 3-6 个，标题简短，描述<=40字。"
            )},
            {"role": "user", "content": f"任务/目标：{req.msg}"}
        ]
        result = _call_gpt(gen_messages)
        if not isinstance(result, dict) or "milestones" not in result:
            raise HTTPException(status_code=500, detail=f"AI JSON missing 'milestones': {result}")

        legend_ids: List[str] = []
        for idx, ms in enumerate(result["milestones"]):
            fresh = await _upsert_ms(
                (ms.get("title") or "").strip(),
                (ms.get("description") or "").strip(),
                status=("in_progress" if idx == 0 else "pending"),
                line_id=target_line_id,
                reuse=True
            )
            legend_ids.append(str(fresh["_id"]))
        await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"legend": legend_ids, "activeIndex": 0}})
        line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
        did_generate = True

    # 如果是刚生成，先把 checkpointId 记到当前 in_progress 再返回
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

        return ApiResponse(success=True, data={
            "id": target_line_id,
            "milestones": _to_plain(milestones),
            "currentInProgress": _to_plain(cur_ms)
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
            "currentInProgress": None
        })

    current_ms = milestones[current_index]
    done_prefix = milestones[:current_index]
    after_current = milestones[current_index+1:] if current_index + 1 < len(milestones) else []

    if (req.msg or "").strip():
        def _brief(ms_list):
            return [{"title": m.get("title",""), "description": m.get("description","")} for m in ms_list]

        eval_messages = [
            {"role": "system", "content": (
                "你是里程碑评估助手。严格输出如下 JSON：\n"
                '{ "action": "no" | "completed" | "pivot",'
                '  "reason": "简短中文说明",'
                '  "new": [ {"title":"...","description":"...","status":"in_progress|pending|completed"} ] }'
                "。规则：无法判断或用户无进展→no；方向未变且当前已完成→completed；"
                "方向改变→pivot，并返回**整条新线**（从头到尾，含状态），后端仅从当前起替换，所以请不要生成上面已经完成的重复内容。"
            )},
            {"role": "user", "content": (
                "已完成前缀（保留）：\n"
                f"{json.dumps(_brief(done_prefix), ensure_ascii=False)}\n\n"
                "当前进行中：\n"
                f"{json.dumps(_brief([current_ms])[0], ensure_ascii=False)}\n\n"
                "后续待进行：\n"
                f"{json.dumps(_brief(after_current), ensure_ascii=False)}\n\n"
                f"最新用户消息：{req.msg}\n"
                "请严格按 JSON 返回。"
            )}
        ]
        result = _call_gpt(eval_messages)
        action = None
        if isinstance(result, dict) and "action" in result:
            action = str(result["action"]).lower()
        if action is None and "completed_current" in result:
            action = "completed" if bool(result["completed_current"]) else "no"
        if action not in ("no", "completed", "pivot"):
            raise HTTPException(status_code=500, detail=f"AI JSON invalid 'action': {result}")

        if action == "completed":
            await db.milestones.update_one({"_id": current_ms["_id"]}, {"$set": {"status": "completed"}})
            next_index = current_index + 1
            if next_index < len(milestones):
                await db.milestones.update_one({"_id": milestones[next_index]["_id"]}, {"$set": {"status": "in_progress"}})
                await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": next_index}})
            else:
                await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": len(milestones)}})

        elif action == "pivot":
            new_list = result.get("new") or []
            if isinstance(new_list, list) and new_list:
                new_ids: List[str] = []
                for j, it in enumerate(new_list):
                    title = (it.get("title") or "").strip()
                    desc  = (it.get("description") or "").strip()
                    status = "in_progress" if j == 0 else "pending"
                    fresh = await _upsert_ms(title, desc, status=status, line_id=target_line_id, reuse=False)
                    new_ids.append(str(fresh["_id"]))

                kept_prefix_ids = line_doc.get("legend", [])[:current_index]

                from bson import ObjectId as _OID
                if kept_prefix_ids:
                    await db.milestones.update_many(
                        {"_id": {"$in": [_OID(x) for x in kept_prefix_ids]}},
                        {"$set": {"status": "completed"}}
                    )

                updated_legend = kept_prefix_ids + new_ids
                await db.milestone_lines.update_one(
                    {"_id": line_doc["_id"]},
                    {"$set": {"legend": updated_legend, "activeIndex": len(kept_prefix_ids)}}
                )
                await db.milestones.delete_many({
                    "lineId": target_line_id,
                    "_id": {"$nin": [_OID(x) for x in updated_legend]}
                })

        line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)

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

    return ApiResponse(success=True, data={
        "id": target_line_id,
        "milestones": _to_plain(milestones),
        "currentInProgress": _to_plain(cur_ms)
    })

# @router.post("/milestones/generate", response_model=ApiResponse)
# async def generate_milestones(req: MilestoneGenerationRequest, request: Request):

#     def _to_plain(obj):
#         from bson import ObjectId as _OID
#         if isinstance(obj, _OID):
#             return str(obj)
#         if isinstance(obj, dict):
#             return {k: _to_plain(v) for k, v in obj.items()}
#         if isinstance(obj, list):
#             return [_to_plain(x) for x in obj]
#         return obj

#     def _call_gpt(messages_payload: list) -> dict:
#         headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
#         payload = {"model": MODEL_ID, "messages": messages_payload}
#         try:
#             resp = requests.post(API_URL, headers=headers, json=payload, timeout=(10, 120))
#             resp.raise_for_status()
#         except requests.HTTPError as e:
#             detail_text = getattr(e.response, "text", "") if getattr(e, "response", None) is not None else str(e)
#             raise HTTPException(status_code=e.response.status_code if getattr(e, "response", None) else 502,
#                                 detail=f"AI bad request: {detail_text}")
#         except requests.RequestException as e:
#             raise HTTPException(status_code=502, detail=f"AI request failed: {e}")

#         try:
#             body = resp.json()
#         except Exception as e:
#             raise HTTPException(status_code=502, detail=f"AI JSON parse error: {e}; raw={resp.text[:200]}")
#         choices = body.get("choices") or []
#         if not choices or not isinstance(choices[0], dict):
#             raise HTTPException(status_code=502, detail=f"AI response missing choices: {body}")
#         message = choices[0].get("message") or {}
#         content = (message.get("content") or "").strip()
#         print("\n[milestones.generate][AI raw]:\n" + content[:2000] + "\n", flush=True)

#         if content.startswith("```"):
#             lines = [ln for ln in content.splitlines() if not ln.strip().startswith("```")]
#             content = "\n".join(lines).strip()

#         try:
#             parsed = json.loads(content)
#         except json.JSONDecodeError:
#             import re
#             m = re.search(r'(\{.*\}|\[.*\])', content, re.S)
#             if not m:
#                 raise HTTPException(status_code=500, detail=f"AI returned non-JSON: {content[:200]}")
#             parsed = json.loads(m.group(1))

#         if isinstance(parsed, list):
#             return {"mode": "create", "milestones": parsed}
#         return parsed

#     async def _allocate_next_line_id(db) -> str:
#         used = await db.milestone_lines.distinct("lineId")
#         nums = {int(x) for x in used if str(x).isdigit()}
#         n = 1
#         while n in nums:
#             n += 1
#         return str(n)

#     async def _ensure_line_doc(db, line_id: str, parent_line_id: Optional[str] = None):
#         doc = await db.milestone_lines.find_one({"lineId": line_id})
#         if doc:
#             return doc
#         to_insert = {"lineId": line_id, "parentLineId": parent_line_id, "legend": [], "activeIndex": 0}
#         await db.milestone_lines.insert_one(to_insert)
#         return await db.milestone_lines.find_one({"lineId": line_id})

#     async def _fetch_line_with_milestones(db, line_id: str):
#         line = await db.milestone_lines.find_one({"lineId": line_id})
#         if not line:
#             return None, []
#         legend = line.get("legend", [])
#         if not legend:
#             cur = db.milestones.find({"lineId": line_id}).sort("_id", 1)
#             ms = [doc async for doc in cur]
#             if ms:
#                 legend_ids = [str(d["_id"]) for d in ms]
#                 await db.milestone_lines.update_one({"_id": line["_id"]}, {"$set": {"legend": legend_ids}})
#                 line["legend"] = legend_ids
#             return line, ms
#         from bson import ObjectId as _OID
#         ids = [_OID(x) if isinstance(x, str) else x for x in legend]
#         items_by_id = {str(doc["_id"]): doc async for doc in db.milestones.find({"_id": {"$in": ids}})}
#         ordered = [items_by_id[k] for k in legend if k in items_by_id]
#         return line, ordered

#     async def _upsert_ms(title: str, desc: str, *, status: str, line_id: str, reuse: bool = True):
#         from bson import ObjectId as _OID
#         def _to_oid(v):
#             if isinstance(v, _OID):
#                 return v
#             if isinstance(v, str):
#                 try:
#                     return _OID(v)
#                 except Exception:
#                     return v
#             return v

#         oid = None
#         if reuse:
#             existing = await db.milestones.find_one({"title": title, "lineId": line_id})
#             if existing:
#                 oid = existing["_id"]

#         if not oid:
#             if reuse:
#                 doc = await create_milestone({"title": title, "description": desc})
#                 if doc and "_id" in doc:
#                     oid = _to_oid(doc["_id"])
#             if not oid:
#                 ins = await db.milestones.insert_one({
#                     "title": title,
#                     "description": desc,
#                     "status": status,
#                     "checkpoints": [],
#                     "lineId": line_id
#                 })
#                 oid = ins.inserted_id

#         await db.milestones.update_one(
#             {"_id": _to_oid(oid)},
#             {"$set": {
#                 "status": status,
#                 "checkpoints": [],
#                 "lineId": line_id,
#                 "title": title,
#                 "description": desc
#             }},
#             upsert=True
#         )
#         fresh = await db.milestones.find_one({"_id": _to_oid(oid)})
#         if not fresh:
#             raise HTTPException(status_code=500, detail="Failed to fetch milestone after insert/update.")
#         return fresh

#     async def _clone_line(source_line_id: str, new_line_id: str, parent_line_id: Optional[str]):
#         await _ensure_line_doc(db, new_line_id, parent_line_id=parent_line_id)
#         src_line, src_ms = await _fetch_line_with_milestones(db, source_line_id)
#         if not src_line or not src_ms:
#             return
#         legend_ids = []
#         for it in src_ms:
#             fresh = await _upsert_ms(
#                 it.get("title",""), it.get("description",""),
#                 status=it.get("status","pending"),
#                 line_id=new_line_id,
#                 reuse=True
#             )
#             legend_ids.append(str(fresh["_id"]))
#         await db.milestone_lines.update_one(
#             {"lineId": new_line_id},
#             {"$set": {"legend": legend_ids, "activeIndex": src_line.get("activeIndex", 0)}}
#         )
        
#     from ..database import db as _db
#     db = _db

#     # 目标线 ID 分配
#     parent_line_id = None
#     target_line_id = None
#     if getattr(req, "branch", False):
#         parent_line_id = getattr(req, "id", None)
#         target_line_id = await _allocate_next_line_id(db)
#         await _ensure_line_doc(db, target_line_id, parent_line_id=parent_line_id)
#         if parent_line_id:
#             await _clone_line(parent_line_id, target_line_id, parent_line_id=parent_line_id)
#     else:
#         if getattr(req, "id", None):
#             target_line_id = req.id
#             await _ensure_line_doc(db, target_line_id)
#         else:
#             target_line_id = await _allocate_next_line_id(db)
#             await _ensure_line_doc(db, target_line_id)

#     #  空线生成基础线
#     line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
#     if line_doc is None:
#         raise HTTPException(status_code=500, detail="Milestone line doc not found or failed to create.")

#     did_generate = False
#     if not milestones:
#         gen_messages = [
#             {"role": "system", "content": (
#                 "你是一个里程碑生成助手。只输出如下 JSON："
#                 '{"mode":"create","milestones":[{"title":"...","description":"..."}]}'
#                 "。不要输出多余文字/代码块。生成 3-6 个，标题简短，描述<=40字。"
#             )},
#             {"role": "user", "content": f"任务/目标：{req.msg}"}
#         ]
#         result = _call_gpt(gen_messages)
#         if not isinstance(result, dict) or "milestones" not in result:
#             raise HTTPException(status_code=500, detail=f"AI JSON missing 'milestones': {result}")

#         legend_ids: List[str] = []
#         for idx, ms in enumerate(result["milestones"]):
#             fresh = await _upsert_ms(
#                 (ms.get("title") or "").strip(),
#                 (ms.get("description") or "").strip(),
#                 status=("in_progress" if idx == 0 else "pending"),
#                 line_id=target_line_id,
#                 reuse=True
#             )
#             legend_ids.append(str(fresh["_id"]))
#         await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"legend": legend_ids, "activeIndex": 0}})
#         line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)
#         did_generate = True

#     if did_generate:
#         cur_idx = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
#         cur_ms = milestones[cur_idx] if cur_idx is not None else None
#         return ApiResponse(success=True, data={
#             "id": target_line_id,
#             "milestones": _to_plain(milestones),
#             "currentInProgress": _to_plain(cur_ms)
#         })

#     # 处理当前进行中
#     current_index = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
#     if current_index is None:
#         pending_index = next((i for i, m in enumerate(milestones) if m.get("status") == "pending"), None)
#         if pending_index is not None:
#             await db.milestones.update_one({"_id": milestones[pending_index]["_id"]}, {"$set": {"status": "in_progress"}})
#             await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": pending_index}})
#             current_index = pending_index

#     if current_index is None:
#         return ApiResponse(success=True, data={
#             "id": target_line_id,
#             "milestones": _to_plain(milestones),
#             "currentInProgress": None
#         })

#     current_ms = milestones[current_index]
#     done_prefix = milestones[:current_index]
#     after_current = milestones[current_index+1:] if current_index + 1 < len(milestones) else []

#     if (req.msg or "").strip():
#         def _brief(ms_list):
#             return [{"title": m.get("title",""), "description": m.get("description","")} for m in ms_list]

#         eval_messages = [
#             {"role": "system", "content": (
#                 "你是里程碑评估助手。严格输出如下 JSON：\n"
#                 '{ "action": "no" | "completed" | "pivot",'
#                 '  "reason": "简短中文说明",'
#                 '  "new": [ {"title":"...","description":"...","status":"in_progress|pending|completed"} ] }'
#                 "。规则：无法判断或用户无进展→no；方向未变且当前已完成→completed；"
#                 "方向改变→pivot，并返回**整条新线**（从头到尾，含状态），后端仅从当前起替换，所以请不要生成上面已经完成的重复内容。"
#             )},
#             {"role": "user", "content": (
#                 "已完成前缀（保留）：\n"
#                 f"{json.dumps(_brief(done_prefix), ensure_ascii=False)}\n\n"
#                 "当前进行中：\n"
#                 f"{json.dumps(_brief([current_ms])[0], ensure_ascii=False)}\n\n"
#                 "后续待进行：\n"
#                 f"{json.dumps(_brief(after_current), ensure_ascii=False)}\n\n"
#                 f"最新用户消息：{req.msg}\n"
#                 "请严格按 JSON 返回。"
#             )}
#         ]
#         result = _call_gpt(eval_messages)
#         action = None
#         if isinstance(result, dict) and "action" in result:
#             action = str(result["action"]).lower()
#         if action is None and "completed_current" in result:
#             action = "completed" if bool(result["completed_current"]) else "no"
#         if action not in ("no", "completed", "pivot"):
#             raise HTTPException(status_code=500, detail=f"AI JSON invalid 'action': {result}")

#         if action == "completed":
#             await db.milestones.update_one({"_id": current_ms["_id"]}, {"$set": {"status": "completed"}})
#             next_index = current_index + 1
#             if next_index < len(milestones):
#                 await db.milestones.update_one({"_id": milestones[next_index]["_id"]}, {"$set": {"status": "in_progress"}})
#                 await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": next_index}})
#             else:
#                 await db.milestone_lines.update_one({"_id": line_doc["_id"]}, {"$set": {"activeIndex": len(milestones)}})

#         elif action == "pivot":
#             new_list = result.get("new") or []
#             if isinstance(new_list, list) and new_list:
#                 new_ids: List[str] = []
#                 for j, it in enumerate(new_list):
#                     title = (it.get("title") or "").strip()
#                     desc  = (it.get("description") or "").strip()
#                     status = "in_progress" if j == 0 else "pending"
#                     fresh = await _upsert_ms(title, desc, status=status, line_id=target_line_id, reuse=False)
#                     new_ids.append(str(fresh["_id"]))

#                 kept_prefix_ids = line_doc.get("legend", [])[:current_index]

#                 from bson import ObjectId as _OID
#                 if kept_prefix_ids:
#                     await db.milestones.update_many(
#                         {"_id": {"$in": [_OID(x) for x in kept_prefix_ids]}},
#                         {"$set": {"status": "completed"}}
#                     )

#                 updated_legend = kept_prefix_ids + new_ids
#                 await db.milestone_lines.update_one(
#                     {"_id": line_doc["_id"]},
#                     {"$set": {"legend": updated_legend, "activeIndex": len(kept_prefix_ids)}}
#                 )
#                 await db.milestones.delete_many({
#                     "lineId": target_line_id,
#                     "_id": {"$nin": [_OID(x) for x in updated_legend]}
#                 })

#         line_doc, milestones = await _fetch_line_with_milestones(db, target_line_id)

#     cur_idx = next((i for i, m in enumerate(milestones) if m.get("status") == "in_progress"), None)
#     cur_ms = milestones[cur_idx] if cur_idx is not None else None

#     return ApiResponse(success=True, data={
#         "id": target_line_id,
#         "milestones": _to_plain(milestones),
#         "currentInProgress": _to_plain(cur_ms)
#     })
