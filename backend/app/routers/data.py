from fastapi import APIRouter, HTTPException
from typing import Any, Dict, List
from bson import ObjectId
from datetime import datetime
from ..database import db as _db
from ..schemas import ApiResponse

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
async def dump_all_data():
    """
    返回数据库中所有核心集合的数据快照：
    - checkpoints
    - messages
    - milestone_lines
    - milestones
    - consulter_logs
    """
    db = _db
    try:
        checkpoints     = [doc async for doc in db.checkpoints.find({})]
        messages        = [doc async for doc in db.messages.find({})]
        milestone_lines = [doc async for doc in db.milestone_lines.find({})]
        milestones      = [doc async for doc in db.milestones.find({})]
        consulter_logs  = [doc async for doc in db.consulter_logs.find({}).sort("timestamp", -1)]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB read error: {e}")

    return ApiResponse(success=True, data={
        "checkpoints":     _to_plain(checkpoints),
        "messages":        _to_plain(messages),
        "milestone_lines": _to_plain(milestone_lines),
        "milestones":      _to_plain(milestones),
        "consulter_logs":  _to_plain(consulter_logs),
    })
