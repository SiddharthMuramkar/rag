"""Typed FastAPI router for 7-class Damodaran curriculum, linear progression, preferences, and Concept Drawer (§3, §4.1, §11)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from core.dag import UnknownConceptError
from core.domain import (
    AssessmentId,
    BeatId,
    Concept,
    ConceptId,
    LabId,
    Mastery,
    Module,
    Session,
    SessionId,
    Track,
    TrackId,
)
from core.domain.labs import ClassNumber
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.lessons import list_lesson_progress_for_user
from persistence.progression import get_unlock_all, list_completed_session_ids, set_unlock_all

router = APIRouter(prefix="/api/curriculum", tags=["curriculum"])


class SessionOverview(BaseModel):
    """One Session card with linear progression unlock state and saved resume progress."""

    model_config = ConfigDict(extra="forbid")

    session: Session
    beat_count: int = Field(ge=1)
    unlocked: bool
    completed: bool = False
    locked_reason: str | None = None
    missing_prerequisites: list[ConceptId] = Field(default_factory=list)
    started: bool = False
    completed_beat_count: int = Field(default=0, ge=0)
    current_beat_id: BeatId | None = None
    assessment_passed: bool | None = None
    in_progress_assessment_id: AssessmentId | None = None


class ModuleOverview(BaseModel):
    """One Module containing ordered Session cards."""

    model_config = ConfigDict(extra="forbid")

    module: Module
    sessions: list[SessionOverview] = Field(default_factory=list)


class LabMilestoneOverview(BaseModel):
    """One Real-World Lab milestone anchored inside a Class (recommended mid-Class or Class-end gate)."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    is_class_gate: bool = False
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
    """Complete 7-class curriculum map, linear unlock state, preferences, and learner mastery snapshot."""

    model_config = ConfigDict(extra="forbid")

    tracks: list[TrackOverview]
    concepts: list[Concept]
    mastery: dict[ConceptId, Mastery] = Field(default_factory=dict)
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


class ConceptCardResponse(BaseModel):
    """Self-contained Concept Drawer payload showing plain definition, mastery, and prerequisite links (§4.1)."""

    model_config = ConfigDict(extra="forbid")

    concept: Concept
    mastery: Mastery
    prerequisites: list[Concept] = Field(default_factory=list)
    dependents: list[Concept] = Field(default_factory=list)
    introduced_in_session_title: str | None = None


@router.get("", response_model=CurriculumOverviewResponse)
def get_curriculum_overview(request: Request) -> CurriculumOverviewResponse:
    """Return all seven Classes, linear unlock state, completion counts, and learner progress."""
    catalog: CurriculumCatalog = request.app.state.catalog
    mastery_service: MasteryService = request.app.state.mastery_service
    db: Database = request.app.state.db
    user_id = resolve_user_id(request)

    mastery = mastery_service.get_effective_mastery(user_id)
    progress_by_session = list_lesson_progress_for_user(db, user_id=user_id)
    completed_ids = list_completed_session_ids(db, user_id=user_id)
    lab_repo: LabRepository = request.app.state.lab_repo
    completed_lab_ids = lab_repo.list_completed_lab_ids(user_id=user_id)
    unlock_all = get_unlock_all(db, user_id=user_id)
    progression = compute_curriculum_progression(
        catalog,
        completed_session_ids=completed_ids,
        started_session_ids=progress_by_session.keys(),
        completed_lab_ids=completed_lab_ids,
        unlock_all=unlock_all,
    )

    assessment_repo: AssessmentRepository = request.app.state.assessment_repo
    attempts_by_session: dict[str, list[tuple[AssessmentId, str, bool | None]]] = {}
    for asmt, att in assessment_repo.list_assessments_and_attempts(user_id=user_id):
        attempts_by_session.setdefault(asmt.session_id, []).append((asmt.assessment_id, att.status, att.passed))
    graph = catalog.concept_graph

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
                lesson = catalog.lessons_by_session.get(sid)
                if session is None or lesson is None:
                    continue
                sess_prog = progression.get_session(sid)
                prog = progress_by_session.get(sid)
                unlocked = (sess_prog.unlocked if sess_prog is not None else False) or prog is not None
                completed = sess_prog.completed if sess_prog is not None else False
                locked_reason = None if unlocked else (sess_prog.locked_reason if sess_prog is not None else None)
                sess_attempts = attempts_by_session.get(sid, [])
                in_prog_id = next((aid for aid, st, _ in sess_attempts if st == "in_progress"), None)
                submitted_results = [p for _, st, p in sess_attempts if st == "submitted" and p is not None]
                asmt_passed: bool | None = True if any(submitted_results) else (False if submitted_results else None)
                is_v2 = lesson.pedagogy_version == "v2_ladder"
                step_count = len(lesson.rungs) if is_v2 else len(lesson.beats)
                completed_steps = (
                    step_count if completed else (min(len(prog.completed_beat_ids), step_count) if prog else 0)
                )
                current_beat = (prog.current_beat_id or None) if prog else None
                session_overviews.append(
                    SessionOverview(
                        session=session,
                        beat_count=step_count,
                        unlocked=unlocked,
                        completed=completed,
                        locked_reason=locked_reason,
                        missing_prerequisites=[],
                        started=prog is not None,
                        completed_beat_count=completed_steps,
                        current_beat_id=current_beat,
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
                is_class_gate=lab.is_class_gate,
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
        concepts=graph.all_concepts(),
        mastery=mastery,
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


@router.get("/concepts/{concept_id}", response_model=ConceptCardResponse)
def get_concept_card(concept_id: ConceptId, request: Request) -> ConceptCardResponse:
    """Return one clickable Concept Drawer definition card with prerequisite and origin links (§4.1)."""
    catalog: CurriculumCatalog = request.app.state.catalog
    mastery_service: MasteryService = request.app.state.mastery_service
    user_id = resolve_user_id(request)
    graph = catalog.concept_graph

    try:
        concept = graph.get(concept_id)
    except UnknownConceptError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown concept_id: {concept_id!r}") from exc

    all_mastery = mastery_service.get_effective_mastery(user_id)
    current_mastery = all_mastery.get(concept_id, Mastery(user_id=user_id, concept_id=concept_id))
    prereqs = [graph.get(cid) for cid in graph.direct_prerequisites(concept_id)]
    deps = [graph.get(cid) for cid in graph.dependents_of(concept_id)]
    intro_title: str | None = None
    if concept.introduced_in_session_id:
        try:
            intro_title = catalog.get_session(concept.introduced_in_session_id).title
        except KeyError:
            intro_title = None

    return ConceptCardResponse(
        concept=concept,
        mastery=current_mastery,
        prerequisites=prereqs,
        dependents=deps,
        introduced_in_session_title=intro_title,
    )
