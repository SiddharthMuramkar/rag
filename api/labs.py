"""Typed FastAPI router for Real-World Lab Decision Briefs and Anchor Company timeline (§8.3)."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from core.domain import AnchorCompanySelection, DecisionBrief, LabId, TickerSymbol
from core.lab_milestones import REAL_WORLD_LAB_MILESTONES
from persistence.lab_repo import LabRepository

router = APIRouter(prefix="/api/labs", tags=["labs"])

_LAB_TITLES: dict[LabId, str] = {m.lab_id: m.title for m in REAL_WORLD_LAB_MILESTONES}


class DecisionBriefsResponse(BaseModel):
    """Chronological Anchor Company Decision Brief timeline for /progress and cross-Class carry-over."""

    model_config = ConfigDict(extra="forbid")

    anchor_company: AnchorCompanySelection | None = None
    briefs: list[DecisionBrief] = Field(default_factory=list)
    lab_titles: dict[LabId, str] = Field(default_factory=dict)


@router.get("/briefs", response_model=DecisionBriefsResponse)
def list_decision_briefs(
    request: Request,
    ticker: TickerSymbol | None = None,
) -> DecisionBriefsResponse:
    """Return the Learner's Anchor Company selection and saved Decision Briefs in chronological order."""
    lab_repo: LabRepository = request.app.state.lab_repo
    user_id = resolve_user_id(request)
    anchor_company = lab_repo.get_anchor_company(user_id)
    briefs = lab_repo.list_decision_briefs(user_id=user_id, ticker=ticker)
    return DecisionBriefsResponse(
        anchor_company=anchor_company,
        briefs=briefs,
        lab_titles=dict(_LAB_TITLES),
    )
