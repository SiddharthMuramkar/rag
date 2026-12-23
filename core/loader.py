"""Loads and checks the course outline: seven courses, their lessons in order, and how the ideas build on each other.

The lessons themselves are in `content/lessons/` and load through `core/lessons.py`.
"""

import json
from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path

from pydantic import BaseModel, ConfigDict

from core.dag import ConceptGraph
from core.domain import Concept, ConceptEdge, Module, Objective, Session, Track
from core.lessons import LessonLibrary, load_lesson_library, with_own_test

DEFAULT_CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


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


class _ModuleSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    module: Module
    sessions: list[_SessionBundleSeed]


class _TrackModulesSeedFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    modules: list[_ModuleSeedFile]


@dataclass(frozen=True)
class CurriculumCatalog:
    """The course outline in memory, already checked, with the lessons it lists."""

    tracks: list[Track]
    concept_graph: ConceptGraph
    modules: list[Module]
    sessions: list[Session]
    objectives_by_session: dict[str, list[Objective]]
    lessons: LessonLibrary

    def get_session(self, session_id: str) -> Session:
        for session in self.sessions:
            if session.session_id == session_id:
                return session
        raise KeyError(f"Unknown session_id: {session_id}")

    def get_objectives(self, session_id: str) -> list[Objective]:
        return list(self.objectives_by_session.get(session_id, []))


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


def _check_session(bundle: _SessionBundleSeed, graph: ConceptGraph, track_ids: Collection[str]) -> None:
    session = bundle.session
    if session.track_id not in track_ids:
        raise ValueError(f"Unknown track_id {session.track_id!r} on session {session.session_id}")
    for objective in bundle.objectives:
        if objective.session_id != session.session_id:
            raise ValueError(f"Objective {objective.objective_id} session_id mismatch")
        for concept_id in objective.concept_ids:
            graph.get(concept_id)


def _check_introductions(graph: ConceptGraph, sessions: list[Session]) -> None:
    """An idea belongs to the course that introduces it."""
    session_tracks = {s.session_id: s.track_id for s in sessions}
    for concept in graph.all_concepts():
        intro_sid = concept.introduced_in_session_id
        if intro_sid is not None and session_tracks.get(intro_sid, concept.track_id) != concept.track_id:
            raise ValueError(
                f"Concept {concept.concept_id} belongs to {concept.track_id} "
                f"but is introduced in {intro_sid} ({session_tracks[intro_sid]})"
            )


def load_curriculum(content_dir: Path = DEFAULT_CONTENT_DIR) -> CurriculumCatalog:
    """Load the courses, their lessons in order and the ideas they teach, or raise ValueError when they don't agree."""
    tracks = load_tracks(content_dir)
    graph = load_concept_graph(content_dir)
    number_of = {track.track_id: track.number for track in tracks}
    lessons = load_lesson_library(content_dir / "lessons")
    modules: list[Module] = []
    sessions: list[Session] = []
    objectives_by_session: dict[str, list[Objective]] = {}
    for path in sorted((content_dir / "sessions").glob("*.json")):
        for parsed in _TrackModulesSeedFile.model_validate_json(path.read_text(encoding="utf-8")).modules:
            if parsed.module.track_id not in number_of:
                raise ValueError(f"Unknown track_id {parsed.module.track_id!r} on module {parsed.module.module_id}")
            modules.append(parsed.module)
            for bundle in parsed.sessions:
                _check_session(bundle, graph, number_of)
                sessions.append(with_own_test(bundle.session, lessons))
                objectives_by_session[bundle.session.session_id] = list(bundle.objectives)

    _check_introductions(graph, sessions)
    return CurriculumCatalog(
        tracks=tracks,
        concept_graph=graph,
        modules=sorted(modules, key=lambda m: (number_of[m.track_id], m.order)),
        sessions=sorted(sessions, key=lambda s: (number_of[s.track_id], s.order)),
        objectives_by_session=objectives_by_session,
        lessons=lessons,
    )
