"""Typed FastAPI router for interactive lessons, structured tutor turns, and exact resume (§4.1, §5, §11)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError
from agent.service import LessonState, SessionLockedError, TutorLessonService, UnknownSessionError
from agent.tutor_stream import start_or_resume_lesson_async, stream_lesson_turn_sse
from agent.tutor_types import LadderCommand, TurnVisualContext, ViewportMode
from api.identity import resolve_user_id
from core.domain import BeatId, ConceptId, LessonProgress, RungNumber, SessionId
from persistence.lessons import UserTurnAction
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError

router = APIRouter(prefix="/api/lesson", tags=["lesson"])


class LessonTurnRequest(BaseModel):
    """One learner action posted to the lesson tutor surface."""

    model_config = ConfigDict(extra="forbid")

    action: UserTurnAction
    message: str = ""
    beat_id: BeatId | None = None
    rung: RungNumber | None = None
    concept_id: ConceptId | None = None
    ladder_command: LadderCommand | None = None
    selected_choice: str | None = None
    viewport: ViewportMode = "split"
    client_turn_id: str | None = Field(default=None, max_length=128)
    visual_context: TurnVisualContext | None = None


class LessonProgressSaveRequest(BaseModel):
    """Continuous beat/rung position and widget-state checkpoint saved by the lesson UI (§4.1)."""

    model_config = ConfigDict(extra="forbid")

    current_beat_id: BeatId | None = None
    active_rung: RungNumber | None = None
    widget_states: dict[str, dict[str, Any]] = Field(default_factory=dict)


class LessonProgressSaveResponse(BaseModel):
    """Persisted LessonProgress returned after saving a checkpoint."""

    model_config = ConfigDict(extra="forbid")

    progress: LessonProgress


def _locked_http_error(exc: SessionLockedError) -> HTTPException:
    return HTTPException(
        status_code=403,
        detail={
            "error": "session_locked",
            "session_id": exc.session_id,
            "missing_prerequisites": exc.missing_prerequisites,
            "locked_reason": exc.locked_reason,
            "message": exc.locked_reason or str(exc),
        },
    )


def _model_http_error(exc: ModelExecutionError) -> HTTPException:
    return HTTPException(
        status_code=502,
        detail={
            "error": "model_execution_failed",
            "call_id": exc.call_record.call_id,
            "message": PUBLIC_MODEL_ERROR_MESSAGE,
        },
    )


def _retrieval_http_error() -> HTTPException:
    return HTTPException(
        status_code=503,
        detail={
            "error": "retrieval_unavailable",
            "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE,
        },
    )


@router.post("/{session_id}/start", response_model=LessonState)
async def post_start_or_resume_lesson(session_id: SessionId, request: Request) -> LessonState:
    """Start a Session at Beat 1 or restore exact beat position, turns, remediation, and widget state."""
    service: TutorLessonService = request.app.state.lesson_service
    user_id = resolve_user_id(request)
    try:
        return await start_or_resume_lesson_async(service, user_id=user_id, session_id=session_id)
    except UnknownSessionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SessionLockedError as exc:
        raise _locked_http_error(exc) from exc
    except RetrievalBackendError as exc:
        raise _retrieval_http_error() from exc
    except ModelExecutionError as exc:
        raise _model_http_error(exc) from exc


@router.post("/{session_id}/turn", response_model=LessonState)
def post_lesson_turn(session_id: SessionId, body: LessonTurnRequest, request: Request) -> LessonState:
    """Submit a learner message, check answer, confusion signal, or beat transition."""
    service: TutorLessonService = request.app.state.lesson_service
    user_id = resolve_user_id(request)
    try:
        return service.submit_turn(
            user_id=user_id,
            session_id=session_id,
            action=body.action,
            message=body.message,
            beat_id=body.beat_id,
            rung=body.rung,
            concept_id=body.concept_id,
            ladder_command=body.ladder_command,
            selected_choice=body.selected_choice,
            viewport=body.viewport,
            client_turn_id=body.client_turn_id,
            visual_context=body.visual_context,
        )
    except UnknownSessionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SessionLockedError as exc:
        raise _locked_http_error(exc) from exc
    except RetrievalBackendError as exc:
        raise _retrieval_http_error() from exc
    except ModelExecutionError as exc:
        raise _model_http_error(exc) from exc


@router.post("/{session_id}/turn/stream")
async def post_lesson_turn_stream(
    session_id: SessionId, body: LessonTurnRequest, request: Request
) -> StreamingResponse:
    """Stream one tutor turn over Server-Sent Events (ack, delta paragraphs, final LessonState)."""
    service: TutorLessonService = request.app.state.lesson_service
    user_id = resolve_user_id(request)
    try:
        # Validate session/unlock upfront so 403/404 return standard HTTP errors before SSE headers commit.
        gen = stream_lesson_turn_sse(
            service,
            user_id=user_id,
            session_id=session_id,
            action=body.action,
            message=body.message,
            beat_id=body.beat_id,
            rung=body.rung,
            concept_id=body.concept_id,
            ladder_command=body.ladder_command,
            selected_choice=body.selected_choice,
            viewport=body.viewport,
            client_turn_id=body.client_turn_id,
            visual_context=body.visual_context,
        )
        first_frame = await anext(gen)
    except UnknownSessionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SessionLockedError as exc:
        raise _locked_http_error(exc) from exc
    except RetrievalBackendError as exc:
        raise _retrieval_http_error() from exc
    except ModelExecutionError as exc:
        raise _model_http_error(exc) from exc

    async def _body() -> AsyncIterator[str]:
        yield first_frame
        async for frame in gen:
            yield frame

    return StreamingResponse(
        _body(),
        media_type="text/event-stream",
        headers={"cache-control": "no-cache", "x-accel-buffering": "no"},
    )


@router.post("/{session_id}/complete", response_model=LessonState)
def post_complete_non_test_lesson(session_id: SessionId, request: Request) -> LessonState:
    """Mark an exercise-only (has_test=False) lesson completed and unlock the next lesson."""
    service: TutorLessonService = request.app.state.lesson_service
    user_id = resolve_user_id(request)
    try:
        return service.complete_non_test_session(user_id=user_id, session_id=session_id)
    except UnknownSessionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SessionLockedError as exc:
        raise _locked_http_error(exc) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{session_id}/progress", response_model=LessonProgressSaveResponse)
def post_save_lesson_progress(
    session_id: SessionId,
    body: LessonProgressSaveRequest,
    request: Request,
) -> LessonProgressSaveResponse:
    """Persist live beat position and widget control states without invoking the tutor model."""
    service: TutorLessonService = request.app.state.lesson_service
    user_id = resolve_user_id(request)
    try:
        saved = service.save_progress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=body.current_beat_id,
            widget_states=body.widget_states,
            active_rung=body.active_rung,
        )
    except UnknownSessionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SessionLockedError as exc:
        raise _locked_http_error(exc) from exc
    return LessonProgressSaveResponse(progress=saved)
