from datetime import datetime
from typing import Optional

from fastapi import Header, HTTPException, status

from .database import db as _db
from .utils.security import hash_pin


async def require_username(
    x_align_user: str = Header(..., alias="X-Align-User"),
    x_align_pin: Optional[str] = Header(None, alias="X-Align-Pin"),
) -> str:
    """
    Extract the username from headers and verify the optional PIN if one is set.
    """
    username = (x_align_user or "").strip()
    if not username:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Username header missing")

    db = _db
    user = await db.users.find_one({"username": username})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unknown user")

    stored_hash = user.get("pinHash")
    if stored_hash:
        if not x_align_pin:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="PIN required")
        if hash_pin(x_align_pin) != stored_hash:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid PIN")

    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"lastSeenAt": datetime.utcnow()}},
    )

    return username
