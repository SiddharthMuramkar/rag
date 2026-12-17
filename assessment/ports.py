"""Protocol contracts and domain errors for the isolated assessment runtime (§4.2, §8.3)."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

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
