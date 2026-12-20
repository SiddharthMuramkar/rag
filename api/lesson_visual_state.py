"""Non-LLM local-first Visual surface checkpoint endpoints under /api/lesson/{lesson_id}/visual-state (§5, §8.3)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from core.domain import Lesson, Session, SessionId, VisualSurfaceSnapshot
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.lessons import get_lesson_progress
from persistence.progression import get_unlock_all, list_completed_session_ids
from persistence.visual_state import load_visual_state_checkpoint, save_visual_state_checkpoint
from visuals import VisualValidationError, validate_snapshot

router = APIRouter(prefix="/api/lesson", tags=["lesson"])

MAX_VISUAL_HISTORY_INPUT = 10


class LessonVisualStateSaveRequest(BaseModel):
    """Debounced local-first Visual surface checkpoint posted by the lesson workspace (zero LLM calls)."""

    model_config = ConfigDict(extra="forbid")

    snapshot: VisualSurfaceSnapshot
    active_rung: Annotated[int, Field(ge=1, le=3)] | None = None
    history: list[VisualSurfaceSnapshot] | None = Field(default=None, max_length=MAX_VISUAL_HISTORY_INPUT)


class LessonVisualStateResponse(BaseModel):
    """Persisted active Visual surface snapshot and compact history for one Lesson."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    active_rung: Annotated[int, Field(ge=1, le=3)] = 1
    snapshot: VisualSurfaceSnapshot | None = None
    history: list[VisualSurfaceSnapshot] = Field(default_factory=list, max_length=MAX_VISUAL_HISTORY_INPUT)
    updated_at: datetime | None = None


def _resolve_unlocked_lesson(request: Request, *, user_id: str, lesson_id: str) -> tuple[Session, Lesson]:
    catalog: CurriculumCatalog = request.app.state.catalog
    session: Session | None = next((s for s in catalog.sessions if s.session_id == lesson_id), None)
    lesson: Lesson | None = catalog.lessons_by_session.get(session.session_id) if session is not None else None
    if session is None or lesson is None:
        for candidate_session in catalog.sessions:
            candidate_lesson = catalog.lessons_by_session.get(candidate_session.session_id)
            if candidate_lesson is not None and candidate_lesson.lesson_id == lesson_id:
                session = candidate_session
                lesson = candidate_lesson
                break

    if session is None or lesson is None:
        raise HTTPException(status_code=404, detail=f"Unknown lesson or session {lesson_id!r}")

    db: Database = request.app.state.db
    existing = get_lesson_progress(db, user_id=user_id, session_id=session.session_id)
    if existing is None:
        completed = list_completed_session_ids(db, user_id=user_id)
        lab_repo: LabRepository = getattr(request.app.state, "lab_repo", None) or LabRepository(db)
        completed_labs = lab_repo.list_completed_lab_ids(user_id=user_id)
        unlock_all = get_unlock_all(db, user_id=user_id)
        progression = compute_curriculum_progression(
            catalog,
            completed_session_ids=completed,
            completed_lab_ids=completed_labs,
            unlock_all=unlock_all,
        )
        session_prog = progression.get_session(session.session_id)
        if not session_prog.unlocked:
            missing = [session_prog.previous_session_id] if session_prog.previous_session_id else []
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "session_locked",
                    "session_id": session.session_id,
                    "missing_prerequisites": missing,
                    "locked_reason": session_prog.locked_reason,
                    "message": session_prog.locked_reason or f"Session {session.session_id} is locked.",
                },
            )
    return session, lesson


@router.get("/{lesson_id}/visual-state", response_model=LessonVisualStateResponse)
def get_lesson_visual_state(lesson_id: str, request: Request) -> LessonVisualStateResponse:
    """Reload the learner's persisted active A2UI Visual surface checkpoint without invoking any LLM."""
    user_id = resolve_user_id(request)
    session, _lesson = _resolve_unlocked_lesson(request, user_id=user_id, lesson_id=lesson_id)
    db: Database = request.app.state.db
    active, history, progress = load_visual_state_checkpoint(db, user_id=user_id, session_id=session.session_id)
    return LessonVisualStateResponse(
        session_id=session.session_id,
        active_rung=progress.active_rung if progress is not None else 1,
        snapshot=active,
        history=history,
        updated_at=progress.updated_at if progress is not None else None,
    )


@router.post("/{lesson_id}/visual-state", response_model=LessonVisualStateResponse)
def post_lesson_visual_state(
    lesson_id: str,
    body: LessonVisualStateSaveRequest,
    request: Request,
) -> LessonVisualStateResponse:
    """Validate and persist a debounced A2UI Visual surface checkpoint with zero LLM calls."""
    user_id = resolve_user_id(request)
    session, lesson = _resolve_unlocked_lesson(request, user_id=user_id, lesson_id=lesson_id)
    try:
        validate_snapshot(body.snapshot)
        if body.history is not None:
            for item in body.history:
                validate_snapshot(item)
    except VisualValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_visual_state",
                "issues": list(exc.issues),
                "message": str(exc),
            },
        ) from exc

    db: Database = request.app.state.db
    try:
        saved, merged_history = save_visual_state_checkpoint(
            db,
            user_id=user_id,
            session=session,
            lesson=lesson,
            snapshot=body.snapshot,
            active_rung=body.active_rung,
            history=body.history,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_visual_state",
                "issues": [str(exc)],
                "message": str(exc),
            },
        ) from exc
    return LessonVisualStateResponse(
        session_id=session.session_id,
        active_rung=saved.active_rung,
        snapshot=body.snapshot,
        history=merged_history,
        updated_at=saved.updated_at,
    )
