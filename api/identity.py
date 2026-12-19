"""Verified learner identity from the WorkOS BFF."""

import hmac
import os

from fastapi import HTTPException, Request

DEFAULT_OFFLINE_USER_ID = "offline-learner"


def is_local_offline() -> bool:
    """Allow unsigned synthetic learners only in explicit local offline mode."""
    return os.getenv("RAGBOT_OFFLINE") == "1" and os.getenv("VERCEL_ENV") not in {"production", "preview"}


def resolve_user_id(request: Request) -> str:
    """Require a signed WorkOS learner identity on every hosted API request."""
    claimed_id = (request.headers.get("x-learner-id") or "").strip()
    if is_local_offline():
        return claimed_id or DEFAULT_OFFLINE_USER_ID

    secret = (os.getenv("RAGBOT_BFF_HMAC_SECRET") or "").strip()
    if not secret:
        raise HTTPException(status_code=503, detail="Backend authentication is not configured.")

    signature = request.headers.get("x-learner-sig", "")
    expected = hmac.digest(secret.encode(), claimed_id.encode(), "sha256").hex()
    if not claimed_id or not hmac.compare_digest(signature.encode("utf-8"), expected.encode("ascii")):
        raise HTTPException(status_code=401, detail="Invalid learner identity signature.")
    return claimed_id


def require_maintainer(request: Request) -> None:
    """Restrict maintainer APIs to explicitly allowed, signed-in WorkOS users."""
    if is_local_offline():
        return
    user_id = resolve_user_id(request)
    maintainer_ids = {value.strip() for value in os.getenv("RAGBOT_MAINTAINER_IDS", "").split(",") if value.strip()}
    if user_id not in maintainer_ids:
        raise HTTPException(status_code=404, detail="Not Found")
