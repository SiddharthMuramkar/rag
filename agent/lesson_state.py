"""Lesson state response model, unlock errors, readiness messaging, and widget state merging (§4.1)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from agent.ladder_state import ladder_rung_beat_id, read_ladder_state
from core.domain import (
    Concept,
    ConceptId,
    Lesson,
    LessonProgress,
    Mastery,
    RemediationPath,
    Session,
    SessionId,
)
from core.progression import is_lesson_ready
from persistence.lessons import LessonTurnEntry


class UnknownSessionError(KeyError):
    """Raised when a lesson operation targets an unknown session_id."""


class SessionLockedError(PermissionError):
    """Raised when a learner attempts to open a Session before linear prerequisites are complete."""

    def __init__(
        self,
        session_id: SessionId,
        missing_prerequisites: list[ConceptId] | None = None,
        *,
        locked_reason: str | None = None,
    ) -> None:
        self.session_id = session_id
        self.missing_prerequisites = list(missing_prerequisites or [])
        self.locked_reason = locked_reason or (
            "Opens after you finish the earlier lessons it builds on."
            if self.missing_prerequisites
            else "Opens after you finish the lesson before it."
        )
        super().__init__(f"Session {session_id} is locked: {self.locked_reason}")


class LessonState(BaseModel):
    """Complete restorable lesson workspace payload returned by start/resume and turn endpoints."""

    model_config = ConfigDict(extra="forbid")

    session: Session
    lesson: Lesson
    progress: LessonProgress
    turns: list[LessonTurnEntry] = Field(default_factory=list)
    active_remediation: RemediationPath | None = None
    remediation_history: list[RemediationPath] = Field(default_factory=list)
    mastery: dict[ConceptId, Mastery] = Field(default_factory=dict)
    callbacks: list[Concept] = Field(default_factory=list)
    resurfaced_callbacks: list[Concept] = Field(default_factory=list)
    has_test: bool = True
    session_completed: bool = False
    next_session_id: SessionId | None = None
    next_session_title: str | None = None
    can_continue: bool = False
    ready_for_assessment: bool = False
    readiness_message: str


def compute_can_continue(
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
) -> bool:
    """Server-authoritative Continue gate: true once the current step is complete and another step follows."""
    if active_remediation is not None:
        return False
    if lesson.pedagogy_version == "v2_ladder":
        return read_ladder_state(progress).phase != "wrap_up"
    ordered = sorted(lesson.beats, key=lambda beat: beat.order)
    idx = next((i for i, beat in enumerate(ordered) if beat.beat_id == progress.current_beat_id), -1)
    if idx < 0 or idx >= len(ordered) - 1:
        return False
    beat = ordered[idx]
    return beat.check is None or beat.beat_id in set(progress.completed_beat_ids)


def compute_readiness(
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
    *,
    has_test: bool = True,
    session_completed: bool = False,
) -> tuple[bool, str]:
    """Compute the honest assessment readiness flag and learner-facing status message (§4.1)."""
    completed = set(progress.completed_beat_ids)
    if lesson.pedagogy_version == "v2_ladder":
        rung_ids = [ladder_rung_beat_id(lesson.session_id, r.rung) for r in lesson.rungs]
        remaining = sum(1 for bid in rung_ids if bid not in completed)
    else:
        remaining = sum(1 for beat in lesson.beats if beat.beat_id not in completed)
    steps_ready = is_lesson_ready(lesson, progress, active_remediation)
    if not has_test:
        if session_completed:
            return False, "Lesson complete — go on to the next lesson whenever you're ready."
        if steps_ready:
            return (
                False,
                "You've finished every step — mark this lesson complete to open the next one.",
            )
        if active_remediation is not None:
            return False, "Let's finish a few building blocks first, then come back to this step."
        return (
            False,
            f"{remaining} step{'s' if remaining != 1 else ''} left in this lesson.",
        )

    if steps_ready:
        return (
            True,
            "You've finished every step — take the short test whenever you're ready.",
        )
    if active_remediation is not None:
        return (
            False,
            "Let's finish a few building blocks first, then you can take the short test.",
        )
    return (
        False,
        f"{remaining} step{'s' if remaining != 1 else ''} left in this lesson (you can go back to any step).",
    )


def merge_widget_states(
    existing: LessonProgress | None,
    widget_states: dict[str, dict[str, Any]] | None,
) -> dict[str, dict[str, Any]]:
    """Shallow-merge incoming widget control updates on top of previously saved widget states."""
    merged: dict[str, dict[str, Any]] = {k: dict(v) for k, v in existing.widget_states.items()} if existing else {}
    for w_name, controls in (widget_states or {}).items():
        cur = dict(merged.get(w_name, {}))
        cur.update(controls)
        merged[w_name] = cur
    return merged


def build_lesson_state(
    *,
    session: Session,
    lesson: Lesson,
    progress: LessonProgress,
    turns: list[LessonTurnEntry],
    active_remediation: RemediationPath | None,
    remediation_history: list[RemediationPath],
    mastery: dict[ConceptId, Mastery],
    callbacks: list[Concept],
    resurfaced_callbacks: list[Concept],
    session_completed: bool = False,
    next_session_id: SessionId | None = None,
    next_session_title: str | None = None,
) -> LessonState:
    """Assemble a complete restorable LessonState payload with honest readiness status."""
    ready, msg = compute_readiness(
        lesson,
        progress,
        active_remediation,
        has_test=session.has_test,
        session_completed=session_completed,
    )
    can_continue = compute_can_continue(lesson, progress, active_remediation)
    return LessonState(
        session=session,
        lesson=lesson,
        progress=progress,
        turns=turns,
        active_remediation=active_remediation,
        remediation_history=remediation_history,
        mastery=mastery,
        callbacks=callbacks,
        resurfaced_callbacks=resurfaced_callbacks,
        has_test=session.has_test,
        session_completed=session_completed,
        next_session_id=next_session_id,
        next_session_title=next_session_title,
        can_continue=can_continue,
        ready_for_assessment=ready,
        readiness_message=msg,
    )
