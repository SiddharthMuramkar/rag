"""The short test's API: open one, save answers, hand it in, read the result."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from api.identity import resolve_user_id
from assessment.ports import (
    AssessmentLockedError,
    AssessmentNotFoundError,
    AttemptImmutableError,
    NoShortTestError,
    TestReplacedError,
)
from assessment.runtime import AssessmentRuntime
from assessment.views import AssessmentAttemptView, AssessmentResultView, DraftAnswerView
from core.domain import AssessmentId, ItemId, SessionId

router = APIRouter(prefix="/api/assessment", tags=["assessment"])


class AssessmentCreateRequest(BaseModel):
    """Which lesson's test to open. `resume_existing` carries on with a test already under way."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    resume_existing: bool = True


class AssessmentResponseSaveRequest(BaseModel):
    """One answer to save while the test is open. A page from before the rebuild may still send more, so extras pass."""

    model_config = ConfigDict(extra="ignore")

    item_id: ItemId
    answer: dict[str, Any]


@contextmanager
def _plain_errors() -> Iterator[None]:
    """Turn the test engine's refusals into HTTP errors the page can explain."""
    try:
        yield
    except AssessmentNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except TestReplacedError as exc:
        detail = {
            "error": "test_replaced",
            "session_id": exc.session_id,
            "session_title": exc.session_title,
            "message": "This lesson's test has new questions now, so this one can't be opened.",
        }
        raise HTTPException(status_code=410, detail=detail) from exc
    except AttemptImmutableError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except AssessmentLockedError as exc:
        detail = {
            "error": exc.error_code,
            "session_id": exc.session_id,
            "locked_reason": exc.locked_reason,
            "message": exc.locked_reason,
        }
        raise HTTPException(status_code=403, detail=detail) from exc
    except NoShortTestError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _runtime(request: Request) -> AssessmentRuntime:
    rt: AssessmentRuntime = request.app.state.assessment_runtime
    return rt


@router.post("/create", response_model=AssessmentAttemptView)
def create_assessment(body: AssessmentCreateRequest, request: Request) -> AssessmentAttemptView:
    """Open a lesson's test. The questions are frozen here, before the first one is shown."""
    with _plain_errors():
        return _runtime(request).create_assessment(
            user_id=resolve_user_id(request), session_id=body.session_id, resume_existing=body.resume_existing
        )


@router.get("/{assessment_id}", response_model=AssessmentAttemptView)
def get_assessment(assessment_id: AssessmentId, request: Request) -> AssessmentAttemptView:
    """The questions, without their answers, and what has been picked so far."""
    with _plain_errors():
        return _runtime(request).get_assessment_view(user_id=resolve_user_id(request), assessment_id=assessment_id)


@router.post("/{assessment_id}/save", response_model=DraftAnswerView)
def save_response(
    assessment_id: AssessmentId, body: AssessmentResponseSaveRequest, request: Request
) -> DraftAnswerView:
    """Save one answer. 409 once the test has been handed in."""
    with _plain_errors():
        return _runtime(request).save_response(
            user_id=resolve_user_id(request),
            assessment_id=assessment_id,
            item_id=body.item_id,
            answer=body.answer,
        )


@router.post("/{assessment_id}/submit", response_model=AssessmentResultView)
def submit_assessment(assessment_id: AssessmentId, request: Request) -> AssessmentResultView:
    """Hand the test in and return its result. Safe to repeat: the second time returns the same result."""
    with _plain_errors():
        return _runtime(request).submit_assessment(user_id=resolve_user_id(request), assessment_id=assessment_id)


@router.get("/{assessment_id}/result", response_model=AssessmentResultView)
def get_assessment_result(assessment_id: AssessmentId, request: Request) -> AssessmentResultView:
    """The result of a test that has been handed in. 409 while it is still open."""
    with _plain_errors():
        return _runtime(request).get_result(user_id=resolve_user_id(request), assessment_id=assessment_id)
