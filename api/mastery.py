"""`GET /api/mastery`: the ideas a learner is due to look at again. The progress page reads it."""

from __future__ import annotations

from fastapi import APIRouter, Request

from api.identity import resolve_user_id
from mastery.refresh import MasteryOverviewResponse, ideas_to_refresh

router = APIRouter(prefix="/api/mastery", tags=["mastery"])


@router.get("", response_model=MasteryOverviewResponse)
def get_mastery_overview(request: Request) -> MasteryOverviewResponse:
    state = request.app.state
    return ideas_to_refresh(state.catalog, state.mastery_repo, resolve_user_id(request))
