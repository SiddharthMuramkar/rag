"""Lesson state response model, unlock errors, readiness messaging, and widget state merging (§4.1)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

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
            f"Prerequisites below working: {', '.join(self.missing_prerequisites)}"
            if self.missing_prerequisites
            else "Complete the previous session first or enable Unlock all."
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
    ready_for_assessment: bool = False
    readiness_message: str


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
    remaining = sum(1 for beat in lesson.beats if beat.beat_id not in completed)
    if not has_test:
        if session_completed:
            return False, "Lesson completed — continue to the next session whenever you're ready."
        if remaining == 0 and active_remediation is None:
            return (
                False,
                "You've worked through every beat and exercise — mark this lesson complete to unlock the next session.",
            )
        if active_remediation is not None:
            return False, "Working through a prerequisite detour first — finish reassembly to continue."
        return (
            False,
            f"{remaining} beat{'s' if remaining != 1 else ''} remaining in this exercise-only session.",
        )

    ready = remaining == 0 and active_remediation is None
    if ready:
        return (
            True,
            "You've worked through every beat in this session — ready to try the isolated test whenever you choose.",
        )
    if active_remediation is not None:
        return (
            False,
            "Working through a prerequisite detour first — finish reassembly before heading to the test.",
        )
    return (
        False,
        f"{remaining} beat{'s' if remaining != 1 else ''} remaining in this session (re-enter any beat anytime).",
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
        ready_for_assessment=ready,
        readiness_message=msg,
    )
