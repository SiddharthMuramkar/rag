"""Isolated FastAPI router for frozen assessments, draft saves, submission, and per-concept results (§4.2, §11)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from assessment.ports import (
    AssessmentLockedError,
    AssessmentNotFoundError,
    AttemptImmutableError,
    EmptyItemPoolError,
)
from assessment.runtime import AssessmentRuntime
from assessment.views import (
    AssessmentAttemptView,
    AssessmentResultView,
    AssessmentReviewHandoffResponse,
    DraftAnswerView,
    SessionAttemptSummary,
)
from core.domain import AssessmentId, ConceptId, ItemId, SessionId

router = APIRouter(prefix="/api/assessment", tags=["assessment"])


class AssessmentCreateRequest(BaseModel):
    """Request body to freeze a new Session Assessment (or resume an in_progress Attempt)."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    resume_existing: bool = True


class AssessmentResponseSaveRequest(BaseModel):
    """Append-only draft answer save for one frozen Item prior to submit (§4.2)."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    answer: dict[str, Any]
    work_shown: str | None = None


class SessionAttemptsResponse(BaseModel):
    """List of prior and active Assessment Attempts for one Session."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    attempts: list[SessionAttemptSummary] = Field(default_factory=list)


class AssessmentReviewHandoffRequest(BaseModel):
    """Request body to record a learner's Review with Tutor handoff for one missed concept."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    item_id: ItemId | None = None


def _runtime(request: Request) -> AssessmentRuntime:
    rt: AssessmentRuntime = request.app.state.assessment_runtime
    return rt


@router.post("/create", response_model=AssessmentAttemptView)
def create_assessment(body: AssessmentCreateRequest, request: Request) -> AssessmentAttemptView:
    """Assemble and freeze a fresh Assessment from item_pool before the test begins (§4.2, §8.2)."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).create_assessment(
            user_id=user_id,
            session_id=body.session_id,
            resume_existing=body.resume_existing,
        )
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AssessmentLockedError as exc:
        raise HTTPException(
            status_code=403,
            detail={
                "error": exc.error_code,
                "session_id": exc.session_id,
                "locked_reason": exc.locked_reason,
                "message": exc.locked_reason,
            },
        ) from exc
    except EmptyItemPoolError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/session/{session_id}", response_model=SessionAttemptsResponse)
def list_session_attempts(session_id: SessionId, request: Request) -> SessionAttemptsResponse:
    """List past and in-progress Assessment attempts for one Session."""
    user_id = resolve_user_id(request)
    attempts = _runtime(request).list_session_attempts(user_id=user_id, session_id=session_id)
    return SessionAttemptsResponse(session_id=session_id, attempts=attempts)


@router.get("/{assessment_id}", response_model=AssessmentAttemptView)
def get_assessment(assessment_id: AssessmentId, request: Request) -> AssessmentAttemptView:
    """Fetch a frozen Assessment and saved draft responses with all answer keys stripped (§4.2)."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).get_assessment_view(user_id=user_id, assessment_id=assessment_id)
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{assessment_id}/save", response_model=DraftAnswerView)
def save_response(
    assessment_id: AssessmentId,
    body: AssessmentResponseSaveRequest,
    request: Request,
) -> DraftAnswerView:
    """Append one draft learner response while the Attempt is in_progress (409 once sealed)."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).save_response(
            user_id=user_id,
            assessment_id=assessment_id,
            item_id=body.item_id,
            answer=body.answer,
            work_shown=body.work_shown,
        )
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/{assessment_id}/discard", response_model=SessionAttemptSummary)
def discard_assessment(assessment_id: AssessmentId, request: Request) -> SessionAttemptSummary:
    """Discard a partial in_progress Attempt without scoring or penalizing the learner (§4.2)."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).discard_assessment(user_id=user_id, assessment_id=assessment_id)
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/{assessment_id}/submit", response_model=AssessmentResultView)
def submit_assessment(assessment_id: AssessmentId, request: Request) -> AssessmentResultView:
    """Seal an Attempt, run deterministic/rubric grading, update Mastery evidence, and return work order."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).submit_assessment(user_id=user_id, assessment_id=assessment_id)
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/{assessment_id}/result", response_model=AssessmentResultView)
def get_assessment_result(assessment_id: AssessmentId, request: Request) -> AssessmentResultView:
    """Fetch the immutable per-Concept diagnostic result of a submitted Assessment."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).get_result(user_id=user_id, assessment_id=assessment_id)
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/{assessment_id}/review-handoff", response_model=AssessmentReviewHandoffResponse)
def start_review_handoff(
    assessment_id: AssessmentId,
    body: AssessmentReviewHandoffRequest,
    request: Request,
) -> AssessmentReviewHandoffResponse:
    """Mark a missed concept's active misconception(s) reviewed and return the answer-key-free tutor handoff."""
    user_id = resolve_user_id(request)
    try:
        return _runtime(request).start_review_handoff(
            user_id=user_id,
            assessment_id=assessment_id,
            concept_id=body.concept_id,
            item_id=body.item_id,
        )
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
