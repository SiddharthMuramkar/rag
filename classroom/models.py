"""Everything the lesson page and the classroom say to each other; exported to web/src/generated/classroom.ts."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from core.domain.ids import SessionId
from core.domain.retrieval import SourceRef
from core.domain.scene_breakdown import BreakdownTutorOutput as BreakdownTutorOutput
from core.domain.scene_cards import Scene
from core.domain.steps import StepNumber

AskKind = Literal["ask", "simpler", "example", "deeper", "breakdown"]
StepKey = Literal["1", "2", "3"]
ChoiceIndex = Annotated[int, Field(ge=0, le=3, strict=True)]
ControlName = Annotated[str, StringConstraints(max_length=40)]
ControlValue = float | bool | Annotated[str, StringConstraints(max_length=40)]
Positions = Annotated[dict[ControlName, ControlValue], Field(max_length=8)]


def readable_text(raw: str) -> str:
    """Drop invisible control characters, which a database may refuse to store, and tidy the ends."""
    return "".join(ch for ch in raw if ch in "\n\t" or ch.isprintable()).strip()


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PictureRef(_Model):
    """A picture from the library: the lesson it lives in and the step it belongs to."""

    session_id: SessionId
    step: StepNumber


class PictureMove(_Model):
    """One control the tutor moved: a slider gets a plain number ("0.2"), a switch "on" or "off", a choice its value."""

    control: str = Field(description="The control's name, copied exactly from the picture's list.")
    value: str = Field(description='The new setting as text: a number like "20", "on" or "off", or an option name.')


class RoutineTutorOutput(_Model):
    """Five routine reply fields emitted by `classroom_tutor` (keeps strict schema minimal and fast)."""

    moves: list[PictureMove] = Field(
        default_factory=list, description="Settings to change in the learner's own picture. Usually empty."
    )
    say: list[str] = Field(description="The reply itself: 1 to 4 short paragraphs of plain text, answer first.")
    picture: PictureRef | None = Field(
        default=None, description="One picture from the offered list to show in the chat, or null. Usually null."
    )
    next_questions: list[str] = Field(
        default_factory=list, description="0 to 2 short questions the learner could tap next, in their own voice."
    )
    cited_chunk_ids: list[str] = Field(
        default_factory=list, description="Ids of the lecture passages this reply relied on. Empty if none."
    )


class TutorAnswer(RoutineTutorOutput):
    """One reply from the tutor. `moves` comes first, so a claim about the picture can be checked while it is written."""

    breakdown: Scene | None = Field(
        default=None, description="Optional compiled interactive breakdown widget for this reply, or null."
    )


class ClassroomTurn(_Model):
    """One question and its reply, as saved in the lesson's conversation."""

    turn_id: str
    client_turn_id: str = Field(description="The page's own id for the question, so it knows which one was answered.")
    step: StepNumber
    kind: AskKind
    question: str
    answer: TutorAnswer
    sources: list[SourceRef] = Field(default_factory=list)
    created_at: datetime


class StepAnswer(_Model):
    """What the learner picked on one step, graded by the server; `tries` counts the different answers they tried."""

    choice: int = Field(ge=0)
    correct: bool
    tries: int = Field(ge=1)


class ClassroomView(_Model):
    """Everything saved about one learner in one lesson. `step` is the furthest step they have reached.

    `learner` is a stable made-up name for the signed-in person. The page also keeps progress on the device, and this
    tells it when that copy belongs to someone else.
    """

    session_id: SessionId
    learner: str
    step: StepNumber = 1
    answers: dict[StepKey, StepAnswer] = Field(default_factory=dict)
    positions: dict[StepKey, dict[str, ControlValue]] = Field(default_factory=dict)
    turns: list[ClassroomTurn] = Field(default_factory=list)
    finished: bool = False
    has_test: bool
    next_session_id: SessionId | None = None
    next_session_title: str | None = None
    warmup: PictureRef | None = None


class ProgressUpdate(_Model):
    """What the page knows right now. Safe to send twice, late, or from an older tab.

    `step` is the furthest step reached. To record the answer to a question shown outside its own lesson,
    send that one answer without `positions`: it is saved without moving the learner's place.
    """

    step: StepNumber | None = None
    answers: dict[StepKey, ChoiceIndex] = Field(default_factory=dict)
    positions: dict[StepKey, Positions] = Field(default_factory=dict)

    @property
    def is_lone_answer(self) -> bool:
        """Whether this is one fresh answer, as from "One from earlier". A lesson page always sends `positions`,
        and repeats every answer it has, so an answer in its saves says nothing about when it was given."""
        return len(self.answers) == 1 and "positions" not in self.model_fields_set


class AskRequest(_Model):
    """One question for the tutor. Send the same `client_turn_id` again to get the same reply again."""

    step: StepNumber
    kind: AskKind = "ask"
    message: str = Field(default="", max_length=2000)
    positions: Positions = Field(default_factory=dict)
    active_breakdown_turn_id: str | None = Field(default=None, max_length=80)
    breakdown_positions: Positions = Field(default_factory=dict)
    client_turn_id: str = Field(pattern=r"^[A-Za-z0-9._:-]{1,80}$")

    @field_validator("message")
    @classmethod
    def _tidy(cls, value: str) -> str:
        return readable_text(value)

    @model_validator(mode="after")
    def _a_question_has_words(self) -> Self:
        if self.kind == "ask" and not self.message:
            raise ValueError("Type a question first.")
        return self


class FinishFirst(_Model):
    """The lesson or lab that opens a locked lesson."""

    id: str
    title: str


class LessonLocked(_Model):
    """The `detail` of a 403: why this lesson is closed and what opens it."""

    error: Literal["session_locked"] = "session_locked"
    session_id: SessionId
    finish_first: FinishFirst | None = None
    locked_reason: str
    message: str


class AckFrame(_Model):
    """First frame of every reply: the question was received and this is how it will be shown."""

    step: StepNumber
    kind: AskKind
    question: str
    client_turn_id: str


class StatusFrame(_Model):
    """A short line to show while the tutor is working."""

    message: str


class DeltaFrame(_Model):
    """The reply so far. Each one replaces the one before it."""

    say: list[str]


class FinalFrame(_Model):
    """The finished, saved reply. Always the last frame when things went well."""

    turn: ClassroomTurn


class ErrorFrame(_Model):
    """Always the last frame when things went wrong; `simpler` is the written explanation to show instead."""

    code: Literal["tutor_unavailable", "tutor_slow", "asked_a_lot"]
    message: str
    simpler: str
