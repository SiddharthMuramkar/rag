"""What the practice pages and the backend say to each other; exported to web/src/generated/labs.ts."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

from classroom.models import AskRequest, ChoiceIndex, ClassroomTurn, StepKey, readable_text
from core.domain import LabId, TickerSymbol

CallValue = Annotated[str, Field(min_length=1, max_length=40)]
MOST_MIND_LETTERS = 500


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SavedDecision(_Model):
    """What a learner decided about one company, in the order the page asks."""

    ticker: TickerSymbol
    calls: list[CallValue]
    change_mind: str = Field(description="What would change their mind, or empty if they haven't said.")
    decided_at: datetime


class LabTalk(_Model):
    """The conversation with the tutor about one company: on the three steps, and about the decision."""

    ticker: TickerSymbol
    steps: list[ClassroomTurn] = Field(default_factory=list)
    decision: list[ClassroomTurn] = Field(default_factory=list)


class LabView(_Model):
    """Everything saved about one learner in one lab.

    `learner` is the same made-up name the classroom uses, so a shared device can tell whose copy it keeps.
    `company` is the one they looked at last, in either lab. Decisions come newest first, one for each company.
    """

    lab_id: LabId
    learner: str
    finished: bool
    company: TickerSymbol | None = None
    decisions: list[SavedDecision] = Field(default_factory=list)
    talk: LabTalk | None = None


class DecisionUpdate(_Model):
    """What the learner decided. Safe to send twice, and to send again once they've said what would change their mind.

    `answers` are the choices they picked on the three steps. A right one counts as remembering that idea.
    """

    ticker: TickerSymbol
    calls: list[CallValue] = Field(min_length=1, max_length=2)
    change_mind: str = Field(default="", max_length=MOST_MIND_LETTERS)
    answers: dict[StepKey, ChoiceIndex] = Field(default_factory=dict)

    @field_validator("change_mind")
    @classmethod
    def _tidy(cls, value: str) -> str:
        return readable_text(value)


class LabAskRequest(AskRequest):
    """A question for the tutor about one company. With `calls`, it is about the decision they have made."""

    ticker: TickerSymbol
    picks: list[ChoiceIndex] = Field(default_factory=list, max_length=4)
    calls: list[CallValue] = Field(default_factory=list, max_length=2)
