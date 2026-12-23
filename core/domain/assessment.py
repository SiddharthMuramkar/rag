"""Short tests: the questions as they were frozen, what was answered, and how each question and idea went."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain.ids import (
    AssessmentId,
    AttemptId,
    ConceptId,
    ItemId,
    ResponseId,
    SessionId,
    SlugId,
    UserId,
)


class ChoiceOption(BaseModel):
    """One answer to a short-test question, as it is shown."""

    model_config = ConfigDict(extra="forbid")

    option_id: SlugId
    label: str = Field(min_length=1)


class Distractor(BaseModel):
    """A wrong answer, with what the lesson says to somebody who picks it."""

    model_config = ConfigDict(extra="forbid")

    option_id: SlugId
    label: str = Field(min_length=1)
    misconception: str = Field(min_length=1)


class MultipleChoiceItem(BaseModel):
    """One short-test question from a lesson's own file, frozen with its answers when the test starts."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    item_type: Literal["multiple_choice"] = "multiple_choice"
    concept_ids: list[ConceptId] = Field(min_length=1)
    step: Literal[1, 2, 3] = Field(description="The lesson step that teaches this.")
    prompt: str = Field(min_length=1)
    options: list[ChoiceOption] = Field(min_length=2)
    correct_option_id: SlugId
    explanation: str = Field(min_length=1, description="What the lesson says to somebody who picks the right answer.")
    distractors: list[Distractor] = Field(min_length=1)
    his_own: bool = Field(default=False, description="Adapted from one of Prof. Damodaran's own test questions.")

    @model_validator(mode="after")
    def validate_options_and_distractors(self) -> "MultipleChoiceItem":
        option_ids = {opt.option_id for opt in self.options}
        if self.correct_option_id not in option_ids:
            raise ValueError("correct_option_id must match one of options")
        if {d.option_id for d in self.distractors} != option_ids - {self.correct_option_id}:
            raise ValueError("every wrong option needs a Distractor, and only the wrong ones")
        return self


class Assessment(BaseModel):
    """One short test: its questions in the order they are asked. Saved before the first one is shown."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    user_id: UserId
    session_id: SessionId
    items: list[MultipleChoiceItem] = Field(min_length=1)
    created_at: datetime


class Response(BaseModel):
    """One saved answer. Every save is a new row, and the last one counts."""

    model_config = ConfigDict(extra="forbid")

    response_id: ResponseId
    attempt_id: AttemptId
    item_id: ItemId
    answer: dict[str, Any]
    answered_at: datetime


class ItemGrade(BaseModel):
    """How one question went, kept with the finished test."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    concept_ids: list[ConceptId] = Field(min_length=1)
    correct: bool
    justification: str = Field(min_length=1)


class ConceptBreakdown(BaseModel):
    """How the questions about one idea went, kept with the finished test."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    status: Literal["solid", "gap"]
    summary: str = Field(min_length=1)


class Attempt(BaseModel):
    """One learner's run at a short test. It can be picked up again until it is handed in, and never changes after."""

    model_config = ConfigDict(extra="forbid")

    attempt_id: AttemptId
    assessment_id: AssessmentId
    user_id: UserId
    session_id: SessionId
    status: Literal["in_progress", "submitted", "discarded"] = "in_progress"
    started_at: datetime
    submitted_at: datetime | None = None
    responses: list[Response] = Field(default_factory=list)
    item_grades: list[ItemGrade] = Field(default_factory=list)
    concept_breakdown: list[ConceptBreakdown] = Field(default_factory=list)
    passed: bool | None = None
