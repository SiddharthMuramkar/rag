"""Pure linear progression engine across the seven ordered Damodaran classes and 17 Real-World Labs."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from core.domain import LabId, Lesson, LessonProgress, RemediationPath, Session, SessionId, TrackId
from core.domain.labs import ClassNumber
from core.lab_milestones import (
    REAL_WORLD_LAB_MILESTONES,
    LabMilestone,
    class_gate_for_track,
    default_enabled_lab_ids,
)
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
class LabProgression:
    """Computed unlock, enablement, and completion state for one Real-World Lab milestone."""

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str
    summary: str
    is_class_gate: bool
    enabled: bool
    unlocked: bool
    completed: bool
    locked_reason: str | None


@dataclass(frozen=True)
class TrackProgression:
    """Per-class linear completion counts and unlock status."""

    track_id: TrackId
    unlocked: bool
    completed_count: int
    total_count: int
    lab_completed_count: int = 0
    lab_total_count: int = 0


@dataclass(frozen=True)
class CurriculumProgression:
    """Complete linear unlock snapshot for one learner across all Tracks, Sessions, and Real-World Labs."""

    ordered_session_ids: tuple[SessionId, ...]
    sessions: dict[str, SessionProgression]
    tracks: dict[str, TrackProgression]
    labs: dict[str, LabProgression]
    ordered_lab_ids: tuple[LabId, ...]
    unlock_all: bool
    resume_session_id: SessionId | None

    def get_session(self, session_id: str) -> SessionProgression:
        return self.sessions[session_id]

    def get_track(self, track_id: str) -> TrackProgression:
        return self.tracks[track_id]

    def get_lab(self, lab_id: str) -> LabProgression:
        return self.labs[lab_id]

    def labs_for_track(self, track_id: TrackId) -> list[LabProgression]:
        return [self.labs[lid] for lid in self.ordered_lab_ids if self.labs[lid].track_id == track_id]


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


def _lab_gate_locked_reason(gate_lab: LabMilestone) -> str:
    return f"Opens after you finish “{gate_lab.title}”."


def compute_curriculum_progression(
    catalog: CurriculumCatalog,
    *,
    completed_session_ids: Collection[str],
    started_session_ids: Collection[str] = (),
    completed_lab_ids: Collection[str] = (),
    enabled_lab_ids: Collection[str] | None = None,
    unlock_all: bool = False,
) -> CurriculumProgression:
    """Compute linear unlock status, Lab milestones, completion counts, next-session links, and resume target."""
    completed_set = set(completed_session_ids)
    started_set = set(started_session_ids)
    completed_labs = set(completed_lab_ids)
    active_enabled_labs = default_enabled_lab_ids() if enabled_lab_ids is None else set(enabled_lab_ids)
    ordered = ordered_catalog_sessions(catalog)
    sessions_by_id = {s.session_id: s for s in ordered}

    lab_states: dict[str, LabProgression] = {}
    ordered_lab_ids: list[LabId] = []
    for milestone in REAL_WORLD_LAB_MILESTONES:
        anchor = sessions_by_id.get(milestone.after_session_id)
        if anchor is None:
            continue
        is_enabled = milestone.lab_id in active_enabled_labs
        lab_completed = milestone.lab_id in completed_labs
        lab_unlocked = unlock_all or lab_completed or (anchor.session_id in completed_set)
        lab_reason = None if lab_unlocked else _locked_reason(anchor)
        lab_states[milestone.lab_id] = LabProgression(
            lab_id=milestone.lab_id,
            track_id=milestone.track_id,
            class_number=milestone.class_number,
            after_session_id=milestone.after_session_id,
            title=milestone.title,
            summary=milestone.summary,
            is_class_gate=milestone.is_class_gate,
            enabled=is_enabled,
            unlocked=lab_unlocked,
            completed=lab_completed,
            locked_reason=lab_reason,
        )
        ordered_lab_ids.append(milestone.lab_id)

    session_states: dict[str, SessionProgression] = {}
    for idx, session in enumerate(ordered):
        prev_session = ordered[idx - 1] if idx > 0 else None
        next_session = ordered[idx + 1] if idx + 1 < len(ordered) else None
        completed = session.session_id in completed_set
        prev_done = prev_session is not None and prev_session.session_id in completed_set

        gate_lab: LabMilestone | None = None
        if prev_session is not None and prev_session.track_id != session.track_id:
            candidate = class_gate_for_track(prev_session.track_id)
            if candidate is not None and candidate.lab_id in active_enabled_labs:
                gate_lab = candidate

        gate_cleared = gate_lab is None or (gate_lab.lab_id in completed_labs)
        unlocked = unlock_all or idx == 0 or completed or (prev_done and gate_cleared)
        if unlocked or prev_session is None:
            reason = None
        elif prev_done and gate_lab is not None and not gate_cleared:
            reason = _lab_gate_locked_reason(gate_lab)
        else:
            reason = _locked_reason(prev_session)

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
        track_labs = [lab_states[lid] for lid in ordered_lab_ids if lab_states[lid].track_id == track.track_id]
        completed_count = sum(1 for s in track_sessions if s.session_id in completed_set)
        lab_completed_count = sum(1 for lab in track_labs if lab.completed)
        track_unlocked = unlock_all or any(session_states[s.session_id].unlocked for s in track_sessions)
        track_states[track.track_id] = TrackProgression(
            track_id=track.track_id,
            unlocked=track_unlocked,
            completed_count=completed_count,
            total_count=len(track_sessions),
            lab_completed_count=lab_completed_count,
            lab_total_count=len(track_labs),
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
        labs=lab_states,
        ordered_lab_ids=tuple(ordered_lab_ids),
        unlock_all=unlock_all,
        resume_session_id=resume_session_id,
    )
