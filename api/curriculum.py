"""The lesson list: seven courses with their lessons and labs, what is open, what is done, and where to carry on."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from core.domain import (
    AssessmentId,
    BeatId,
    LabId,
    Module,
    Session,
    SessionId,
    Track,
    TrackId,
)
from core.domain.labs import ClassNumber
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.lessons import list_lesson_places
from persistence.progression import get_unlock_all, list_completion_times, set_unlock_all

router = APIRouter(prefix="/api/curriculum", tags=["curriculum"])


class SessionOverview(BaseModel):
    """One lesson in the list: whether it is open or done, and the step the learner is on."""

    model_config = ConfigDict(extra="forbid")

    session: Session
    unlocked: bool
    completed: bool = False
    completed_at: datetime | None = None
    locked_reason: str | None = None
    started: bool = False
    current_beat_id: BeatId | None = None
    assessment_passed: bool | None = None
    in_progress_assessment_id: AssessmentId | None = None


class ModuleOverview(BaseModel):
    """One Module containing ordered Session cards."""

    model_config = ConfigDict(extra="forbid")

    module: Module
    sessions: list[SessionOverview] = Field(default_factory=list)


class LabMilestoneOverview(BaseModel):
    """One practice lab and the lesson it follows. It is optional: no lesson waits for it."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    enabled: bool = False
    unlocked: bool = False
    completed: bool = False
    locked_reason: str | None = None


class TrackOverview(BaseModel):
    """One of the seven top-level Classes paired with its authored Modules, Sessions, and Real-World Labs."""

    model_config = ConfigDict(extra="forbid")

    track: Track
    modules: list[ModuleOverview] = Field(default_factory=list)
    labs: list[LabMilestoneOverview] = Field(default_factory=list)
    completed_count: int = Field(default=0, ge=0)
    total_count: int = Field(default=0, ge=0)
    unlocked: bool = True


class CurriculumOverviewResponse(BaseModel):
    """Everything the lesson list shows."""

    model_config = ConfigDict(extra="forbid")

    tracks: list[TrackOverview]
    unlock_all: bool = False
    resume_session_id: SessionId | None = None


class CurriculumPreferencesRequest(BaseModel):
    """Request body for updating persisted learner curriculum preferences."""

    model_config = ConfigDict(extra="forbid")

    unlock_all: bool


class CurriculumPreferencesResponse(BaseModel):
    """Persisted learner curriculum preferences."""

    model_config = ConfigDict(extra="forbid")

    unlock_all: bool


@router.get("", response_model=CurriculumOverviewResponse)
def get_curriculum_overview(request: Request) -> CurriculumOverviewResponse:
    """Return all seven Classes, linear unlock state, completion counts, and learner progress."""
    catalog: CurriculumCatalog = request.app.state.catalog
    db: Database = request.app.state.db
    user_id = resolve_user_id(request)

    places = list_lesson_places(db, user_id=user_id)
    finished_at = list_completion_times(db, user_id=user_id)
    last = max(places.values(), key=lambda place: place.updated_at.timestamp(), default=None)
    lab_repo: LabRepository = request.app.state.lab_repo
    completed_lab_ids = lab_repo.list_completed_lab_ids(user_id=user_id)
    unlock_all = get_unlock_all(db, user_id=user_id)
    progression = compute_curriculum_progression(
        catalog,
        completed_session_ids=finished_at.keys(),
        started_session_ids=places.keys(),
        completed_lab_ids=completed_lab_ids,
        unlock_all=unlock_all,
        last_session_id=last.session_id if last is not None else None,
    )

    assessment_repo: AssessmentRepository = request.app.state.assessment_repo
    attempts_by_session: dict[str, list[tuple[AssessmentId, str, bool | None]]] = {}
    for test in assessment_repo.list_test_statuses(user_id=user_id):
        attempts_by_session.setdefault(test.session_id, []).append((test.assessment_id, test.status, test.passed))

    modules_by_id = {m.module_id: m for m in catalog.modules}
    sessions_by_id = {s.session_id: s for s in catalog.sessions}

    track_overviews: list[TrackOverview] = []
    for track in catalog.tracks:
        module_overviews: list[ModuleOverview] = []
        for mod_id in track.module_ids:
            mod = modules_by_id.get(mod_id)
            if mod is None:
                continue
            session_overviews: list[SessionOverview] = []
            for sid in mod.session_ids:
                session = sessions_by_id.get(sid)
                if session is None:
                    continue
                sess_prog = progression.get_session(sid)
                place = places.get(sid)
                unlocked = (sess_prog.unlocked if sess_prog is not None else False) or place is not None
                completed = sess_prog.completed if sess_prog is not None else False
                locked_reason = None if unlocked else (sess_prog.locked_reason if sess_prog is not None else None)
                sess_attempts = attempts_by_session.get(sid, [])
                in_prog_id = next((aid for aid, st, _ in sess_attempts if st == "in_progress"), None)
                submitted_results = [p for _, st, p in sess_attempts if st == "submitted" and p is not None]
                asmt_passed: bool | None = True if any(submitted_results) else (False if submitted_results else None)
                session_overviews.append(
                    SessionOverview(
                        session=session,
                        unlocked=unlocked,
                        completed=completed,
                        completed_at=finished_at.get(sid),
                        locked_reason=locked_reason,
                        started=place is not None,
                        current_beat_id=place.current_step_id if place is not None else None,
                        assessment_passed=asmt_passed,
                        in_progress_assessment_id=in_prog_id,
                    )
                )
            module_overviews.append(ModuleOverview(module=mod, sessions=session_overviews))
        track_prog = progression.tracks.get(track.track_id)
        track_labs = [
            LabMilestoneOverview(
                lab_id=lab.lab_id,
                track_id=lab.track_id,
                class_number=lab.class_number,
                after_session_id=lab.after_session_id,
                title=lab.title,
                summary=lab.summary,
                enabled=lab.enabled,
                unlocked=lab.unlocked,
                completed=lab.completed,
                locked_reason=lab.locked_reason,
            )
            for lab in progression.labs_for_track(track.track_id)
        ]
        track_overviews.append(
            TrackOverview(
                track=track,
                modules=module_overviews,
                labs=track_labs,
                completed_count=track_prog.completed_count if track_prog is not None else 0,
                total_count=track_prog.total_count if track_prog is not None else 0,
                unlocked=track_prog.unlocked if track_prog is not None else True,
            )
        )

    return CurriculumOverviewResponse(
        tracks=track_overviews,
        unlock_all=unlock_all,
        resume_session_id=progression.resume_session_id,
    )


@router.put("/preferences", response_model=CurriculumPreferencesResponse)
def put_curriculum_preferences(body: CurriculumPreferencesRequest, request: Request) -> CurriculumPreferencesResponse:
    """Persist learner curriculum preferences such as 'Unlock all / Jump ahead' mode."""
    db: Database = request.app.state.db
    user_id = resolve_user_id(request)
    stored = set_unlock_all(db, user_id=user_id, unlock_all=body.unlock_all)
    return CurriculumPreferencesResponse(unlock_all=stored)
