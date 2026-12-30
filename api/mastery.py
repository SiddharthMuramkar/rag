"""`GET /api/mastery`: unified Worth Another Look queue after anti-avalanche formula lazy backfill."""

from __future__ import annotations

from fastapi import APIRouter, Request

from api.identity import resolve_user_id
from core.progression import ordered_catalog_sessions
from mastery.formula_vault import ensure_backfilled
from mastery.refresh import MasteryOverviewResponse, ideas_to_refresh
from persistence.formula_repo import FormulaRepository

router = APIRouter(prefix="/api/mastery", tags=["mastery"])


@router.get("", response_model=MasteryOverviewResponse)
def get_mastery_overview(request: Request) -> MasteryOverviewResponse:
    state = request.app.state
    user_id = resolve_user_id(request)
    formula_repo = getattr(state, "formula_repo", None) or FormulaRepository(state.db)
    lessons = getattr(state, "lessons", None)
    if lessons is not None:
        order = [s.session_id for s in ordered_catalog_sessions(state.catalog)]
        ensure_backfilled(lessons, formula_repo, user_id, session_order=order)
    return ideas_to_refresh(
        state.catalog,
        state.mastery_repo,
        user_id,
        lessons=lessons,
        formula_repo=formula_repo,
        misconception_repo=getattr(state, "misconception_repo", None),
    )
