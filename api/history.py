"""Compatibility endpoint for the signed-in learner's previous course history."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response

from api.identity import DEFAULT_OFFLINE_USER_ID, resolve_user_id
from persistence.legacy_history import LegacyHistory, read_legacy_history

router = APIRouter(prefix="/api/course/history", tags=["history"])
_PRIVATE = {"Cache-Control": "private, no-store"}


@router.get("", response_model=LegacyHistory)
def legacy_history(
    request: Request,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
) -> LegacyHistory:
    user_id = resolve_user_id(request)
    if user_id == DEFAULT_OFFLINE_USER_ID:
        raise HTTPException(status_code=401, detail="Authentication required.", headers=_PRIVATE)
    response.headers.update(_PRIVATE)
    return read_legacy_history(request.app.state.db, user_id, limit, offset)
