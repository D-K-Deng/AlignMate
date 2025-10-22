from datetime import datetime

from fastapi import APIRouter, HTTPException

from ..database import db as _db
from ..schemas import ApiResponse, UserLoginRequest
from ..utils.security import hash_pin

router = APIRouter()


@router.post("/auth/login", response_model=ApiResponse)
async def login(payload: UserLoginRequest):
    username = (payload.username or "").strip()
    if not username:
        raise HTTPException(status_code=400, detail="Username is required")

    db = _db
    now = datetime.utcnow()
    user = await db.users.find_one({"username": username})
    pin_hash = hash_pin(payload.pin) if payload.pin else None

    if user:
        stored_pin = user.get("pinHash")
        if stored_pin:
            if not pin_hash or stored_pin != pin_hash:
                raise HTTPException(status_code=403, detail="Invalid PIN")
        elif pin_hash:
            await db.users.update_one(
                {"_id": user["_id"]},
                {"$set": {"pinHash": pin_hash, "updatedAt": now}},
            )
        await db.users.update_one(
            {"_id": user["_id"]},
            {"$set": {"lastLoginAt": now}},
        )
        has_pin = bool(user.get("pinHash") or pin_hash)
    else:
        doc = {
            "username": username,
            "pinHash": pin_hash,
            "createdAt": now,
            "updatedAt": now,
            "lastLoginAt": now,
        }
        await db.users.insert_one(doc)
        has_pin = bool(pin_hash)

    return ApiResponse(success=True, data={"username": username, "hasPin": has_pin})
