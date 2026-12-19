"""Pure linear progression engine across the seven ordered Damodaran classes."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from core.domain import Lesson, LessonProgress, RemediationPath, Session, SessionId, TrackId
from core.loader import CurriculumCatalog


@dataclass(frozen=True)
class SessionProgression:
    """Computed unlock, completion, and neighbor links for one Session."""

    session_id: SessionId
    track_id: TrackId
    unlocked: bool
    completed: bool
    locked_reason: str | None
    previous_session_id: SessionId | None
    previous_session_title: str | None
    next_session_id: SessionId | None
    next_session_title: str | None


@dataclass(frozen=True)
class TrackProgression:
    """Per-class linear completion counts and unlock status."""

    track_id: TrackId
    unlocked: bool
    completed_count: int
    total_count: int


@dataclass(frozen=True)
class CurriculumProgression:
    """Complete linear unlock snapshot for one learner across all Tracks and Sessions."""

    ordered_session_ids: tuple[SessionId, ...]
    sessions: dict[str, SessionProgression]
    tracks: dict[str, TrackProgression]
    unlock_all: bool
    resume_session_id: SessionId | None

    def get_session(self, session_id: str) -> SessionProgression:
        return self.sessions[session_id]

    def get_track(self, track_id: str) -> TrackProgression:
        return self.tracks[track_id]


def ordered_catalog_sessions(catalog: CurriculumCatalog) -> list[Session]:
    """Return every session in canonical Track 1 -> Track 7 linear order."""
    track_order = {track.track_id: track.number for track in catalog.tracks}
    return sorted(catalog.sessions, key=lambda s: (track_order[s.track_id], s.order))


def _ladder_rung_beat_ids(lesson: Lesson) -> tuple[str, ...]:
    slug = lesson.session_id.removeprefix("session.")
    return tuple(f"beat.{slug}.rung_{rung.rung}" for rung in lesson.rungs)


def is_lesson_ready(
    lesson: Lesson,
    progress: LessonProgress | None,
    active_remediation: RemediationPath | None,
) -> bool:
    """Return True once a lesson reaches completion/wrap-up readiness and no refresher is open."""
    if progress is None or active_remediation is not None:
        return False
    completed = set(progress.completed_beat_ids)
    if lesson.pedagogy_version == "v2_ladder":
        ladder_meta = progress.visual_state.get("ladder")
        if isinstance(ladder_meta, dict) and bool(ladder_meta.get("wrap_up_reached")):
            return True
        rung_ids = _ladder_rung_beat_ids(lesson)
        return bool(rung_ids) and all(rid in completed for rid in rung_ids)
    return bool(lesson.beats) and all(beat.beat_id in completed for beat in lesson.beats)


def _locked_reason(previous: Session) -> str:
    if previous.has_test:
        return f"Opens after you finish “{previous.title}” and pass its short test."
    return f"Opens after you finish “{previous.title}”."


def compute_curriculum_progression(
    catalog: CurriculumCatalog,
    *,
    completed_session_ids: Collection[str],
    started_session_ids: Collection[str] = (),
    unlock_all: bool = False,
) -> CurriculumProgression:
    """Compute linear unlock status, completion counts, next-session links, and resume target."""
    completed_set = set(completed_session_ids)
    started_set = set(started_session_ids)
    ordered = ordered_catalog_sessions(catalog)

    session_states: dict[str, SessionProgression] = {}
    for idx, session in enumerate(ordered):
        prev_session = ordered[idx - 1] if idx > 0 else None
        next_session = ordered[idx + 1] if idx + 1 < len(ordered) else None
        completed = session.session_id in completed_set
        unlocked = (
            unlock_all
            or idx == 0
            or completed
            or (prev_session is not None and prev_session.session_id in completed_set)
        )
        reason = None if unlocked or prev_session is None else _locked_reason(prev_session)
        session_states[session.session_id] = SessionProgression(
            session_id=session.session_id,
            track_id=session.track_id,
            unlocked=unlocked,
            completed=completed,
            locked_reason=reason,
            previous_session_id=prev_session.session_id if prev_session else None,
            previous_session_title=prev_session.title if prev_session else None,
            next_session_id=next_session.session_id if next_session else None,
            next_session_title=next_session.title if next_session else None,
        )

    track_states: dict[str, TrackProgression] = {}
    for track in catalog.tracks:
        track_sessions = [s for s in ordered if s.track_id == track.track_id]
        completed_count = sum(1 for s in track_sessions if s.session_id in completed_set)
        track_unlocked = unlock_all or any(session_states[s.session_id].unlocked for s in track_sessions)
        track_states[track.track_id] = TrackProgression(
            track_id=track.track_id,
            unlocked=track_unlocked,
            completed_count=completed_count,
            total_count=len(track_sessions),
        )

    resume_session_id: SessionId | None = None
    for session in ordered:
        state = session_states[session.session_id]
        if state.unlocked and not state.completed and session.session_id in started_set:
            resume_session_id = session.session_id
            break
    if resume_session_id is None:
        for session in ordered:
            state = session_states[session.session_id]
            if state.unlocked and not state.completed:
                resume_session_id = session.session_id
                break
    if resume_session_id is None and ordered:
        resume_session_id = ordered[-1].session_id

    return CurriculumProgression(
        ordered_session_ids=tuple(s.session_id for s in ordered),
        sessions=session_states,
        tracks=track_states,
        unlock_all=unlock_all,
        resume_session_id=resume_session_id,
    )
