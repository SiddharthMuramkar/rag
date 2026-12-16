"""Maintainer /api/dev/items router for pre-test item pool inspection, generation, approval, and editing (§8.2, §11)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from assessment.generator import ItemPoolGenerator
from core.domain import (
    ConceptId,
    Distractor,
    Item,
    ItemId,
    ObjectiveId,
    RubricCriterion,
    SessionId,
)
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository

router = APIRouter(prefix="/api/dev/items", tags=["dev"])
_ITEM_ADAPTER: TypeAdapter[Item] = TypeAdapter(Item)


class DevItemPoolMetaObjective(BaseModel):
    """Session Objective metadata shown in /dev/items for filtering and triggering pool generation."""

    model_config = ConfigDict(extra="forbid")

    objective_id: ObjectiveId
    session_id: SessionId
    session_title: str = Field(min_length=1)
    description: str = Field(min_length=1)
    critical: bool
    concept_ids: list[ConceptId] = Field(min_length=1)


class DevItemPoolListResponse(BaseModel):
    """Filtered item_pool snapshot paired with Session Objectives for the /dev/items review UI."""

    model_config = ConfigDict(extra="forbid")

    items: list[Item] = Field(default_factory=list)
    objectives: list[DevItemPoolMetaObjective] = Field(default_factory=list)
    total_count: int = Field(ge=0)
    unreviewed_count: int = Field(ge=0)


class DevItemGenerateRequest(BaseModel):
    """Trigger pre-test grounded item generation for one Session Objective (always lands reviewed=False)."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    objective_id: ObjectiveId
    count: int = Field(default=2, ge=1, le=6)


class DevItemGenerateResponse(BaseModel):
    """Newly generated unreviewed Items persisted to item_pool."""

    model_config = ConfigDict(extra="forbid")

    generated: list[Item] = Field(default_factory=list)
    total_pool_count: int = Field(ge=0)


class DevItemPatchRequest(BaseModel):
    """Maintainer approval, edit, or deactivation patch applied to one pool Item in /dev/items."""

    model_config = ConfigDict(extra="forbid")

    reviewed: bool | None = None
    active: bool | None = None
    prompt: str | None = Field(default=None, min_length=1)
    distractors: list[Distractor] | None = None
    rubric: list[RubricCriterion] | None = None


@router.get("", response_model=DevItemPoolListResponse)
def list_dev_items(
    request: Request,
    session_id: SessionId | None = None,
    objective_id: ObjectiveId | None = None,
    reviewed: bool | None = None,
    active: bool | None = None,
) -> DevItemPoolListResponse:
    """List assessment pool items with optional filters and Objective catalog metadata."""
    catalog: CurriculumCatalog = request.app.state.catalog
    repo: AssessmentRepository = request.app.state.assessment_repo

    meta_objectives: list[DevItemPoolMetaObjective] = []
    for session in catalog.sessions:
        for obj in catalog.get_objectives(session.session_id):
            meta_objectives.append(
                DevItemPoolMetaObjective(
                    objective_id=obj.objective_id,
                    session_id=session.session_id,
                    session_title=session.title,
                    description=obj.description,
                    critical=obj.critical,
                    concept_ids=list(obj.concept_ids),
                )
            )

    objective_filter: list[ObjectiveId] | None = None
    if objective_id is not None:
        objective_filter = [objective_id]
    elif session_id is not None:
        objective_filter = [m.objective_id for m in meta_objectives if m.session_id == session_id]

    items = repo.list_pool_items(objective_ids=objective_filter, reviewed=reviewed, active=active)
    all_items = repo.list_pool_items()
    return DevItemPoolListResponse(
        items=items,
        objectives=meta_objectives,
        total_count=len(all_items),
        unreviewed_count=sum(1 for it in all_items if not it.reviewed and it.active),
    )


@router.post("/generate", response_model=DevItemGenerateResponse)
def generate_dev_items(body: DevItemGenerateRequest, request: Request) -> DevItemGenerateResponse:
    """Generate new grounded Items ahead of time into item_pool with reviewed=False (§8.2)."""
    generator: ItemPoolGenerator = request.app.state.item_generator
    repo: AssessmentRepository = request.app.state.assessment_repo
    try:
        generated = generator.generate_for_objective(
            session_id=body.session_id,
            objective_id=body.objective_id,
            count=body.count,
        )
    except (KeyError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return DevItemGenerateResponse(
        generated=generated,
        total_pool_count=len(repo.list_pool_items()),
    )


@router.patch("/{item_id}", response_model=Item)
def patch_dev_item(item_id: ItemId, body: DevItemPatchRequest, request: Request) -> Item:
    """Approve, edit, or kill (active=False) an existing pool Item from /dev/items (§8.2)."""
    repo: AssessmentRepository = request.app.state.assessment_repo
    existing = repo.get_pool_item(item_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Unknown item_id: {item_id!r}")

    payload = existing.model_dump(mode="python")
    if body.reviewed is not None:
        payload["reviewed"] = body.reviewed
    if body.active is not None:
        payload["active"] = body.active
    if body.prompt is not None:
        payload["prompt"] = body.prompt
    if body.distractors is not None:
        if existing.item_type != "multiple_choice":
            raise HTTPException(status_code=422, detail="distractors can only be patched on multiple_choice items.")
        payload["distractors"] = [d.model_dump(mode="python") for d in body.distractors]
    if body.rubric is not None:
        if existing.item_type != "interpretation":
            raise HTTPException(status_code=422, detail="rubric can only be patched on interpretation items.")
        payload["rubric"] = [c.model_dump(mode="python") for c in body.rubric]

    try:
        updated = _ITEM_ADAPTER.validate_python(payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc

    return repo.upsert_pool_item(updated)
