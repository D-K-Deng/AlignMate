import hashlib


def hash_pin(pin: str) -> str:
    """
    Derive a deterministic hash for the provided PIN.
    Basic SHA256 is sufficient for lightweight username+PIN auth.
    """
    normalized = (pin or "").strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()
