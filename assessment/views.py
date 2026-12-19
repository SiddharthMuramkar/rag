"""Answer-key-stripped UI views and result contracts for the isolated assessment surface (§4.2, §4.3)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from assessment.remediation import ObjectiveOutcome
from core.domain import (
    Assessment,
    AssessmentId,
    Attempt,
    AttemptId,
    ChoiceOption,
    ConceptBreakdown,
    ConceptId,
    Item,
    ItemGrade,
    ItemId,
    ObjectiveId,
    Response,
    Session,
    SessionId,
)


class AssessmentItemView(BaseModel):
    """Answer-key-stripped Item served to the isolated test UI while an Attempt is in_progress (§4.2)."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    item_type: Literal["multiple_choice", "numeric", "classification", "interpretation", "model_task"]
    objective_id: ObjectiveId
    concept_ids: list[ConceptId] = Field(min_length=1)
    prompt: str = Field(min_length=1)
    options: list[ChoiceOption] = Field(default_factory=list)
    unit: str | None = None
    accepts_work: bool = False
    prompt_items: list[str] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    artifact_excerpt: str | None = None
    initial_props: dict[str, Any] | None = None
    is_interleaved_review: bool = False


class DraftAnswerView(BaseModel):
    """Latest saved learner draft response for one frozen Item prior to submit (§4.2)."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    answer: dict[str, Any]
    work_shown: str | None = None
    answered_at: datetime


class AssessmentAttemptView(BaseModel):
    """Full isolated test payload for /test/:assessmentId (zero tutor, zero retrieval, zero answer keys)."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    attempt_id: AttemptId
    session_id: SessionId
    session_title: str = Field(min_length=1)
    status: Literal["in_progress", "submitted", "discarded"]
    frozen: Literal[True] = True
    started_at: datetime
    submitted_at: datetime | None = None
    items: list[AssessmentItemView]
    draft_answers: dict[ItemId, DraftAnswerView] = Field(default_factory=dict)


class AssessmentResultView(BaseModel):
    """Per-Concept diagnostic work order and objective gating outcome shown after Submit (§4.3, §8.4)."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    attempt_id: AttemptId
    session_id: SessionId
    session_title: str = Field(min_length=1)
    status: Literal["submitted"] = "submitted"
    submitted_at: datetime
    passed: bool
    failed_critical_objective_ids: list[ObjectiveId] = Field(default_factory=list)
    objective_outcomes: list[ObjectiveOutcome]
    concept_breakdown: list[ConceptBreakdown]
    item_grades: list[ItemGrade]
    unlocked_session_ids: list[SessionId] = Field(default_factory=list)
    blocked_session_ids: list[SessionId] = Field(default_factory=list)
    next_session_id: SessionId | None = None
    next_session_title: str | None = None


class SessionAttemptSummary(BaseModel):
    """Compact summary of one past or in-progress Assessment Attempt for a Session."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    attempt_id: AttemptId
    status: Literal["in_progress", "submitted", "discarded"]
    passed: bool | None = None
    started_at: datetime
    submitted_at: datetime | None = None
    item_count: int = Field(ge=1)


def strip_item_answer_key(item: Item, *, is_interleaved_review: bool = False) -> AssessmentItemView:
    """Project a pool Item into a leak-free UI view omitting answers, distractors, and rubrics."""
    if item.item_type == "multiple_choice":
        return AssessmentItemView(
            item_id=item.item_id,
            item_type=item.item_type,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            prompt=item.prompt,
            options=list(item.options),
            is_interleaved_review=is_interleaved_review,
        )
    if item.item_type == "numeric":
        return AssessmentItemView(
            item_id=item.item_id,
            item_type=item.item_type,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            prompt=item.prompt,
            unit=item.unit,
            accepts_work=item.accepts_work,
            is_interleaved_review=is_interleaved_review,
        )
    if item.item_type == "classification":
        return AssessmentItemView(
            item_id=item.item_id,
            item_type=item.item_type,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            prompt=item.prompt,
            prompt_items=list(item.prompt_items),
            categories=list(item.categories),
            is_interleaved_review=is_interleaved_review,
        )
    if item.item_type == "interpretation":
        return AssessmentItemView(
            item_id=item.item_id,
            item_type=item.item_type,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            prompt=item.prompt,
            artifact_excerpt=item.artifact_excerpt,
            is_interleaved_review=is_interleaved_review,
        )
    return AssessmentItemView(
        item_id=item.item_id,
        item_type=item.item_type,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        prompt=item.prompt,
        initial_props=dict(item.initial_props),
        is_interleaved_review=is_interleaved_review,
    )


def build_attempt_view(
    *,
    assessment: Assessment,
    attempt: Attempt,
    session: Session,
    latest_responses: dict[ItemId, Response],
) -> AssessmentAttemptView:
    """Build an answer-key-stripped AssessmentAttemptView marking any interleaved decay-review items."""
    session_obj_ids = set(session.objective_ids)
    drafts = {
        iid: DraftAnswerView(
            item_id=resp.item_id,
            answer=resp.answer,
            work_shown=resp.work_shown,
            answered_at=resp.answered_at,
        )
        for iid, resp in latest_responses.items()
    }
    return AssessmentAttemptView(
        assessment_id=assessment.assessment_id,
        attempt_id=attempt.attempt_id,
        session_id=assessment.session_id,
        session_title=session.title,
        status=attempt.status,
        frozen=True,
        started_at=attempt.started_at,
        submitted_at=attempt.submitted_at,
        items=[
            strip_item_answer_key(
                item,
                is_interleaved_review=(
                    assessment.role_for(item.item_id) == "interleaved_review"
                    or item.objective_id not in session_obj_ids
                ),
            )
            for item in assessment.items
        ],
        draft_answers=drafts,
    )
