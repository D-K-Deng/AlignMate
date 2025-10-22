from .database import db
from .schemas import Message, Checkpoint, Milestone, MessageInput
from bson import ObjectId
from typing import List, Dict, Any, Sequence, Optional
from datetime import datetime, timezone

async def create_message(msg: Message, username: Optional[str] = None) -> dict:
    doc = msg.dict(by_alias=True, exclude={"id"})
    if username:
        doc["username"] = username
    res = await db.messages.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    return doc

async def get_messages(checkpoint_id: str, username: Optional[str] = None) -> List[dict]:
    query: Dict[str, Any] = {"checkpointId": checkpoint_id}
    if username:
        query["username"] = username

    cursor = db.messages.find(query).sort("timestamp", 1)
    docs = await cursor.to_list(length=1000)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


async def get_messages_by_checkpoint_id(
    checkpoint_id: str,
    *,
    asc: bool = True,
    limit: Optional[int] = None,
    username: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    按 checkpointId 拉取消息，默认按时间升序（timestamp → _id）返回。
    不依赖外部函数；适配你当前 messages 表结构：{ checkpointId: <str>, type, content, timestamp, ... }
    """
    sort_dir = 1 if asc else -1
    query: Dict[str, Any] = {"checkpointId": str(checkpoint_id)}
    if username:
        query["username"] = username

    cursor = db.messages.find(query).sort([("timestamp", sort_dir), ("_id", sort_dir)])
    if limit:
        cursor = cursor.limit(int(limit))

    docs = [doc async for doc in cursor]
    for d in docs:
        # 统一成字符串，便于直接序列化
        if "_id" in d:
            d["_id"] = str(d["_id"])
    return docs


async def get_messages_by_checkpoint_ids_in_order(
    checkpoint_ids: Sequence[str],
    *,
    asc: bool = True,
    per_cp_limit: Optional[int] = None,
    username: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    依照传入 checkpoint_ids 的顺序依次取消息，并拼接为一段历史。
    用于“按 legend 的 milestone -> checkpoints 顺序”构造上下文。
    """
    all_msgs: List[Dict[str, Any]] = []
    for cp_id in checkpoint_ids:
        msgs = await get_messages_by_checkpoint_id(
            checkpoint_id=str(cp_id),
            asc=asc,
            limit=per_cp_limit,
            username=username,
        )
        all_msgs.extend(msgs)
    return all_msgs

async def get_checkpoints(username: Optional[str] = None) -> List[dict]:
    filt: Dict[str, Any] = {}
    if username:
        filt["username"] = username
    docs = await db.checkpoints.find(filt).to_list(1000)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs

async def create_checkpoint(cp: Checkpoint, username: Optional[str] = None) -> dict:
    doc = cp.dict(by_alias=True, exclude={"id"})
    if username:
        doc["username"] = username
    res = await db.checkpoints.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    return doc

async def create_branch_checkpoint(parent_id: str, cp: Checkpoint, username: Optional[str] = None) -> dict:
    cp.parentId = parent_id
    return await create_checkpoint(cp, username)

async def get_milestones(username: Optional[str] = None) -> List[dict]:
    filt: Dict[str, Any] = {}
    if username:
        filt["username"] = username
    docs = await db.milestones.find(filt).to_list(1000)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs

async def refresh_milestones(current_checkpoint_id: str, username: Optional[str] = None) -> List[dict]:
    return await get_milestones(username)

async def get_aggregated_messages(current_checkpoint_id: str, username: Optional[str] = None) -> dict:
    path = []
    cid = current_checkpoint_id
    while cid:
        lookup: Dict[str, Any] = {"_id": ObjectId(cid)}
        if username:
            lookup["username"] = username
        cp = await db.checkpoints.find_one(lookup)
        if not cp:
            break
        path.append(str(cp["_id"]))
        cid = cp.get("parentId")
    path.reverse()

    msg_query: Dict[str, Any] = {"checkpointId": {"$in": path}}
    if username:
        msg_query["username"] = username
    msgs_cursor = db.messages.find(msg_query).sort("timestamp", 1)
    msgs = await msgs_cursor.to_list(1000)
    for m in msgs:
        m["_id"] = str(m["_id"])

    next_query: Dict[str, Any] = {"parentId": current_checkpoint_id}
    if username:
        next_query["username"] = username
    next_cp = await db.checkpoints.find_one(next_query, sort=[("timestamp", 1)])
    preview = None
    if next_cp:
        preview_query: Dict[str, Any] = {
            "checkpointId": str(next_cp["_id"]),
            "type": "user",
        }
        if username:
            preview_query["username"] = username
        first = await db.messages.find_one(preview_query, sort=[("timestamp", 1)])
        if first:
            first["_id"] = str(first["_id"])
            preview = first

    return {"messages": msgs, "preview": preview}

async def add_messages_to_checkpoint(
    checkpoint_id: str,
    msgs: List[MessageInput],
    username: Optional[str] = None,
) -> List[dict]:
    saved = []
    for m in msgs:
        doc = {
            "checkpointId": checkpoint_id,
            "type": m.type,
            "content": m.content,
            "timestamp": datetime.now(timezone.utc),
        }
        if username:
            doc["username"] = username
        res = await db.messages.insert_one(doc)
        doc["_id"] = str(res.inserted_id)
        saved.append(doc)
    return saved


async def create_milestone(data: Dict[str, Any], username: Optional[str] = None) -> Dict[str, Any]:
    doc = {
        "title": data["title"],
        "description": data.get("description", ""),
        "status": data.get("status", "pending"),
        "checkpoints": data.get("checkpoints", []),
        "timestamp": datetime.now(timezone.utc),
    }
    if username:
        doc["username"] = username
    if "type" in data:
        doc["type"] = data["type"]
    if "lineId" in data:
        doc["lineId"] = data["lineId"]
    res = await db.milestones.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    return doc
