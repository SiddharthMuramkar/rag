"""Protocol contracts and domain errors for the isolated assessment runtime (§4.2, §8.3)."""

from __future__ import annotations

from typing import Literal, Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field

from core.domain import CriterionScore, InterpretationItem, SessionId


class RubricGradeOutput(BaseModel):
    """Structured per-criterion scores and plain-language justification for one interpretation response (§8.3)."""

    model_config = ConfigDict(extra="forbid")

    criterion_scores: list[CriterionScore] = Field(min_length=1)
    justification: str = Field(min_length=1)


@runtime_checkable
class RubricGraderPort(Protocol):
    """Isolated rubric grader that sees strictly the Item, its rubric, and the learner's response (§4.2, §8.3)."""

    def grade_interpretation(
        self,
        *,
        item: InterpretationItem,
        response_text: str,
        session_id: SessionId | None = None,
    ) -> RubricGradeOutput: ...


class AssessmentNotFoundError(LookupError):
    """Raised when an assessment_id, item_id, or session_id does not exist."""


class AttemptImmutableError(ValueError):
    """Raised when attempting to mutate or re-submit a sealed or discarded Attempt (§4.2)."""


class EmptyItemPoolError(RuntimeError):
    """Raised when a session Objective has no active Items available to sample."""


AssessmentLockCode = Literal["session_locked", "lesson_not_ready"]


class AssessmentLockedError(PermissionError):
    """Raised when a learner tries to start a test for a locked or unfinished lesson."""

    def __init__(
        self,
        session_id: SessionId,
        *,
        error_code: AssessmentLockCode,
        locked_reason: str,
    ) -> None:
        self.session_id = session_id
        self.error_code: AssessmentLockCode = error_code
        self.locked_reason = locked_reason
        super().__init__(f"Assessment for {session_id} is locked ({error_code}): {locked_reason}")
