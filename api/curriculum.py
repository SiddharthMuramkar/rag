"""Typed FastAPI router for curriculum tracks, DAG session unlock state, and Concept Drawer cards (§3, §4.1, §11)."""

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
    Mastery,
    Module,
    Session,
    Track,
)
from core.loader import CurriculumCatalog
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.lessons import list_lesson_progress_for_user

router = APIRouter(prefix="/api/curriculum", tags=["curriculum"])


class SessionOverview(BaseModel):
    """One Session card with live DAG unlock state and saved resume progress."""

    model_config = ConfigDict(extra="forbid")

    session: Session
    beat_count: int = Field(ge=1)
    unlocked: bool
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


class TrackOverview(BaseModel):
    """One of the seven top-level Tracks paired with its authored Modules and Sessions."""

    model_config = ConfigDict(extra="forbid")

    track: Track
    modules: list[ModuleOverview] = Field(default_factory=list)


class CurriculumOverviewResponse(BaseModel):
    """Complete curriculum map, per-session DAG unlock status, and learner mastery snapshot."""

    model_config = ConfigDict(extra="forbid")

    tracks: list[TrackOverview]
    concepts: list[Concept]
    mastery: dict[ConceptId, Mastery] = Field(default_factory=dict)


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
    """Return all seven Tracks, authored Sessions with DAG unlock state, and learner progress."""
    catalog: CurriculumCatalog = request.app.state.catalog
    mastery_service: MasteryService = request.app.state.mastery_service
    db: Database = request.app.state.db
    user_id = resolve_user_id(request)

    mastery = mastery_service.get_effective_mastery(user_id)
    progress_by_session = list_lesson_progress_for_user(db, user_id=user_id)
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
                objectives = catalog.get_objectives(sid)
                unlocked, missing = graph.is_session_unlockable(session, objectives, mastery)
                prog = progress_by_session.get(sid)
                sess_attempts = attempts_by_session.get(sid, [])
                in_prog_id = next((aid for aid, st, _ in sess_attempts if st == "in_progress"), None)
                submitted_results = [p for _, st, p in sess_attempts if st == "submitted" and p is not None]
                asmt_passed: bool | None = True if any(submitted_results) else (False if submitted_results else None)
                session_overviews.append(
                    SessionOverview(
                        session=session,
                        beat_count=len(lesson.beats),
                        unlocked=unlocked or prog is not None,
                        missing_prerequisites=[] if prog is not None else missing,
                        started=prog is not None,
                        completed_beat_count=len(prog.completed_beat_ids) if prog else 0,
                        current_beat_id=prog.current_beat_id if prog else None,
                        assessment_passed=asmt_passed,
                        in_progress_assessment_id=in_prog_id,
                    )
                )
            module_overviews.append(ModuleOverview(module=mod, sessions=session_overviews))
        track_overviews.append(TrackOverview(track=track, modules=module_overviews))

    return CurriculumOverviewResponse(
        tracks=track_overviews,
        concepts=graph.all_concepts(),
        mastery=mastery,
    )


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
