"""Loads and validates curriculum Tracks, Concept DAG, Modules, Sessions, Lessons, and Objectives."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict

from core.dag import ConceptGraph
from core.domain import (
    Beat,
    Concept,
    ConceptEdge,
    LadderRung,
    Lesson,
    Module,
    Objective,
    Session,
    Track,
)
from visuals.macros import UnknownMacroError, get_macro

DEFAULT_CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"
LESSON_STARTER_MACROS: frozenset[str] = frozenset(
    {
        "clinic_scenario",
        "three_statements",
        "accrual_vs_cash",
        "statement_sorter",
        "accounting_cleanup",
        "ratio_stress",
    }
)


class _ConceptSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    concepts: list[Concept]
    edges: list[ConceptEdge]


class _TracksSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tracks: list[Track]


class _SessionBundleSeed(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session: Session
    objectives: list[Objective]
    lesson: Lesson


class _ModuleSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    module: Module
    sessions: list[_SessionBundleSeed]


class _TrackModulesSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    modules: list[_ModuleSeedFile]


@dataclass(frozen=True)
class CurriculumCatalog:
    """Validated in-memory snapshot of all Tracks, Concepts, Modules, Sessions, Lessons, and Objectives."""

    tracks: list[Track]
    concept_graph: ConceptGraph
    modules: list[Module]
    sessions: list[Session]
    lessons_by_session: dict[str, Lesson]
    objectives_by_session: dict[str, list[Objective]]

    def get_session(self, session_id: str) -> Session:
        for session in self.sessions:
            if session.session_id == session_id:
                return session
        raise KeyError(f"Unknown session_id: {session_id}")

    def get_lesson(self, session_id: str) -> Lesson:
        if session_id not in self.lessons_by_session:
            raise KeyError(f"Unknown lesson for session_id: {session_id}")
        return self.lessons_by_session[session_id]

    def get_objectives(self, session_id: str) -> list[Objective]:
        return list(self.objectives_by_session.get(session_id, []))

    def get_beat(self, session_id: str, beat_id: str) -> Beat:
        for beat in self.get_lesson(session_id).beats:
            if beat.beat_id == beat_id:
                return beat
        raise KeyError(f"Unknown beat_id {beat_id!r} in session {session_id!r}")

    def find_beat_for_concept(self, concept_id: str) -> Beat | None:
        for session in self.sessions:
            lesson = self.lessons_by_session[session.session_id]
            for beat in lesson.beats:
                if beat.concept_id == concept_id:
                    return beat
        return None

    def find_rung_for_concept(self, concept_id: str) -> tuple[Session, LadderRung] | None:
        """Locate the first v2_ladder Session and LadderRung teaching `concept_id`."""
        for session in self.sessions:
            lesson = self.lessons_by_session[session.session_id]
            if lesson.pedagogy_version != "v2_ladder":
                continue
            for rung in lesson.rungs:
                if concept_id in rung.concept_ids:
                    return session, rung
        return None


def _validate_v2_lesson(
    session: Session,
    lesson: Lesson,
    bundle_objective_ids: set[str],
    graph: ConceptGraph,
) -> None:
    """Cross-validate v2_ladder rungs, starter @macros, learning goals, and optional practice."""
    for rung in lesson.rungs:
        for cid in rung.concept_ids:
            graph.get(cid)
        if rung.starter_macro is not None:
            try:
                spec = get_macro(rung.starter_macro)
            except UnknownMacroError as exc:
                raise ValueError(
                    f"Lesson {lesson.lesson_id} rung {rung.rung} references unknown starter_macro {rung.starter_macro!r}"
                ) from exc
            if spec.mode != "lesson":
                raise ValueError(
                    f"Lesson {lesson.lesson_id} rung {rung.rung} starter_macro {rung.starter_macro!r} "
                    f"has mode {spec.mode!r}, expected 'lesson'"
                )
    if not (2 <= len(lesson.learning_goals) <= 4):
        raise ValueError(
            f"Lesson {lesson.lesson_id} must declare between 2 and 4 learning_goals, got {len(lesson.learning_goals)}."
        )
    for goal in lesson.learning_goals:
        if goal.objective_id not in bundle_objective_ids:
            raise ValueError(
                f"LearningGoal {goal.goal_id} references objective_id {goal.objective_id!r} "
                f"outside session {session.session_id}"
            )
        graph.get(goal.concept_id)
    if not session.has_test and lesson.optional_practice:
        raise ValueError(f"Non-tested lesson {lesson.lesson_id} must not declare optional_practice.")
    if len(lesson.optional_practice) > 2:
        raise ValueError(
            f"Lesson {lesson.lesson_id} optional_practice is capped at 2 questions, got {len(lesson.optional_practice)}."
        )
    seen_practice_ids: set[str] = set()
    for practice in lesson.optional_practice:
        if practice.practice_id in seen_practice_ids:
            raise ValueError(f"Duplicate practice_id {practice.practice_id!r} in lesson {lesson.lesson_id}")
        seen_practice_ids.add(practice.practice_id)
        graph.get(practice.concept_id)


def _hydrate_widget_tokens(raw: Any, *, companies: list[dict[str, Any]]) -> Any:
    if isinstance(raw, dict):
        return {
            key: (companies if val == "$real_statements" else _hydrate_widget_tokens(val, companies=companies))
            for key, val in raw.items()
        }
    if isinstance(raw, list):
        return [_hydrate_widget_tokens(item, companies=companies) for item in raw]
    return raw


def load_tracks(content_dir: Path = DEFAULT_CONTENT_DIR) -> list[Track]:
    """Load and validate the 7 canonical curriculum Tracks from content/curriculum/tracks.json."""
    path = content_dir / "curriculum" / "tracks.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    parsed = _TracksSeedFile.model_validate(raw)
    return sorted(parsed.tracks, key=lambda t: t.number)


def load_concept_graph(content_dir: Path = DEFAULT_CONTENT_DIR) -> ConceptGraph:
    """Load every concept seed JSON file in content/concepts/ and build a validated ConceptGraph."""
    concepts_dir = content_dir / "concepts"
    all_concepts: list[Concept] = []
    all_edges: list[ConceptEdge] = []
    for seed_path in sorted(concepts_dir.glob("*.json")):
        raw = json.loads(seed_path.read_text(encoding="utf-8"))
        parsed = _ConceptSeedFile.model_validate(raw)
        all_concepts.extend(parsed.concepts)
        all_edges.extend(parsed.edges)
    return ConceptGraph(all_concepts, all_edges)


def load_curriculum(content_dir: Path = DEFAULT_CONTENT_DIR) -> CurriculumCatalog:
    """Load and cross-validate tracks, concepts, modules, sessions, lessons, beats, and objectives."""
    tracks = load_tracks(content_dir)
    graph = load_concept_graph(content_dir)

    statements_path = content_dir / "datasets" / "real_statements.json"
    companies: list[dict[str, Any]] = []
    if statements_path.is_file():
        companies = json.loads(statements_path.read_text(encoding="utf-8")).get("companies", [])

    track_number_by_id = {track.track_id: track.number for track in tracks}
    sessions_dir = content_dir / "sessions"
    modules: list[Module] = []
    sessions: list[Session] = []
    lessons_by_session: dict[str, Lesson] = {}
    objectives_by_session: dict[str, list[Objective]] = {}

    if sessions_dir.is_dir():
        for seed_path in sorted(sessions_dir.glob("*.json")):
            raw = json.loads(seed_path.read_text(encoding="utf-8"))
            hydrated = _hydrate_widget_tokens(raw, companies=companies)
            if isinstance(hydrated, dict) and "modules" in hydrated:
                module_seeds = _TrackModulesSeedFile.model_validate(hydrated).modules
            else:
                module_seeds = [_ModuleSeedFile.model_validate(hydrated)]
            for parsed in module_seeds:
                if parsed.module.track_id not in track_number_by_id:
                    raise ValueError(f"Unknown track_id {parsed.module.track_id!r} on module {parsed.module.module_id}")
                modules.append(parsed.module)
                for bundle in parsed.sessions:
                    session = bundle.session
                    lesson = bundle.lesson
                    if session.track_id not in track_number_by_id:
                        raise ValueError(f"Unknown track_id {session.track_id!r} on session {session.session_id}")
                    if lesson.session_id != session.session_id or lesson.lesson_id != session.lesson_id:
                        raise ValueError(f"Lesson/Session mismatch for {session.session_id}")
                    bundle_objective_ids: set[str] = set()
                    for obj in bundle.objectives:
                        if obj.session_id != session.session_id:
                            raise ValueError(f"Objective {obj.objective_id} session_id mismatch")
                        bundle_objective_ids.add(obj.objective_id)
                        for cid in obj.concept_ids:
                            graph.get(cid)
                    for beat in lesson.beats:
                        if beat.session_id != session.session_id:
                            raise ValueError(f"Beat {beat.beat_id} session_id mismatch")
                        graph.get(beat.concept_id)
                        for para in beat.paragraphs:
                            for term in para.terms:
                                graph.get(term)
                        if beat.check is not None:
                            graph.get(beat.check.concept_id)
                    if lesson.pedagogy_version == "v2_ladder":
                        _validate_v2_lesson(session, lesson, bundle_objective_ids, graph)
                    sessions.append(session)
                    lessons_by_session[session.session_id] = lesson
                    objectives_by_session[session.session_id] = list(bundle.objectives)

    session_tracks = {s.session_id: s.track_id for s in sessions}
    for concept in graph.all_concepts():
        intro_sid = concept.introduced_in_session_id
        if intro_sid is not None and intro_sid in session_tracks and session_tracks[intro_sid] != concept.track_id:
            raise ValueError(
                f"Concept {concept.concept_id} belongs to {concept.track_id} "
                f"but is introduced in {intro_sid} ({session_tracks[intro_sid]})"
            )

    callback_errors = graph.validate_session_callbacks(sessions)
    if callback_errors:
        raise ValueError(f"Invalid session callbacks: {'; '.join(callback_errors)}")

    sessions.sort(key=lambda s: (track_number_by_id[s.track_id], s.order))
    modules.sort(key=lambda m: (track_number_by_id[m.track_id], m.order))
    return CurriculumCatalog(
        tracks=tracks,
        concept_graph=graph,
        modules=modules,
        sessions=sessions,
        lessons_by_session=lessons_by_session,
        objectives_by_session=objectives_by_session,
    )
