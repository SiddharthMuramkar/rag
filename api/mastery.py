"""Typed FastAPI router for per-learner Mastery state, decay schedules, evidence audit, and ConceptMap (§9, §11)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from api.identity import resolve_user_id
from core.dag import UnknownConceptError
from core.domain import ConceptId
from mastery.service import MasteryService
from mastery.views import ConceptMasteryDetailResponse, MasteryOverviewResponse

router = APIRouter(prefix="/api/mastery", tags=["mastery"])


@router.get("", response_model=MasteryOverviewResponse)
def get_mastery_overview(
    request: Request,
    current_concept_id: ConceptId | None = None,
) -> MasteryOverviewResponse:
    """Return live per-Concept mastery state, decay due queue, recent evidence, and validated ConceptMap mount."""
    service: MasteryService = request.app.state.mastery_service
    user_id = resolve_user_id(request)
    if current_concept_id is not None:
        try:
            request.app.state.concept_graph.get(current_concept_id)
        except UnknownConceptError as exc:
            raise HTTPException(status_code=404, detail=f"Unknown concept_id: {current_concept_id!r}") from exc
    return service.get_overview(user_id, current_concept_id=current_concept_id)


@router.get("/{concept_id}", response_model=ConceptMasteryDetailResponse)
def get_concept_mastery_detail(concept_id: ConceptId, request: Request) -> ConceptMasteryDetailResponse:
    """Return one Concept's decay schedule, DAG links, and immutable MasteryEvidence ledger (§9.2)."""
    service: MasteryService = request.app.state.mastery_service
    user_id = resolve_user_id(request)
    try:
        return service.get_concept_detail(user_id, concept_id)
    except UnknownConceptError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown concept_id: {concept_id!r}") from exc
