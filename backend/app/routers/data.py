from fastapi import APIRouter, Depends, HTTPException
from typing import Any, Dict, List
from bson import ObjectId
from datetime import datetime
from ..database import db as _db
from ..schemas import ApiResponse
from ..dependencies import require_username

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

@router.get("/data/all", response_model=ApiResponse)
async def dump_all_data(username: str = Depends(require_username)):
    """
    返回数据库中所有核心集合的数据快照：
    - checkpoints
    - messages
    - milestone_lines
    - milestones
    - milestone_backup
    - consulter_logs
    - checkpoint_click_logs
    """
    db = _db
    try:
        checkpoints     = [doc async for doc in db.checkpoints.find({"username": username})]
        messages        = [doc async for doc in db.messages.find({"username": username})]
        milestone_lines = [doc async for doc in db.milestone_lines.find({"username": username})]
        milestones      = [doc async for doc in db.milestones.find({"username": username})]
        milestone_backup = [doc async for doc in db.milestone_backup.find({"username": username}).sort("createdAt", -1)]
        consulter_logs  = [doc async for doc in db.consulter_logs.find({"username": username}).sort("timestamp", -1)]
        checkpoint_rules = [doc async for doc in db.checkpoint_rules.find({"username": username}).sort("timestamp", -1)]
        checkpoint_click_logs = [doc async for doc in db.checkpoint_click_logs.find({"username": username}).sort("timestamp", -1)]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB read error: {e}")

    return ApiResponse(success=True, data={
        "checkpoints":     _to_plain(checkpoints),
        "messages":        _to_plain(messages),
        "milestone_lines": _to_plain(milestone_lines),
        "milestones":      _to_plain(milestones),
        "milestone_backup": _to_plain(milestone_backup),
        "consulter_logs":  _to_plain(consulter_logs),
        "checkpoint_rules": _to_plain(checkpoint_rules),
        "checkpoint_click_logs": _to_plain(checkpoint_click_logs),
    })
