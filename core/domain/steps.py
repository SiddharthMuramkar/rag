"""Contracts for the three authored steps that make up every lesson."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from core.domain.ids import ConceptId, SessionId
from core.domain.retrieval import SourceRef
from core.domain.scene_cards import Scene
from core.domain.scene_controls import _Model

StepNumber = Literal[1, 2, 3]
Prose = Annotated[str, Field(min_length=1, max_length=420)]


class StepChoice(_Model):
    """One answer a learner can tap, with the reply they see straight away."""

    text: str = Field(min_length=1, max_length=170)
    reply: str = Field(min_length=1, max_length=320)
    correct: bool = False


class StepQuestion(_Model):
    """One question about the idea just shown; exactly one answer is right."""

    prompt: str = Field(min_length=1, max_length=260)
    choices: list[StepChoice] = Field(min_length=2, max_length=4)

    @model_validator(mode="after")
    def _one_right_answer(self) -> Self:
        if sum(c.correct for c in self.choices) != 1:
            raise ValueError("a step question needs exactly one correct choice")
        if len({c.text for c in self.choices}) != len(self.choices):
            raise ValueError("step question choices must all differ")
        return self


class StepClip(_Model):
    """The stretch of the original lecture where Prof. Damodaran explains this idea."""

    video_id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")
    start: int = Field(ge=0)
    end: int = Field(gt=0)
    title: str = Field(min_length=1)


class LessonStep(_Model):
    """One idea, one picture and one question."""

    step: StepNumber
    title: str = Field(min_length=1, max_length=80)
    concept_ids: list[ConceptId] = Field(min_length=1, max_length=4)
    opening: list[Prose] = Field(min_length=1, max_length=3)
    simpler: Prose
    scene: Scene
    question: StepQuestion
    goal: str = Field(min_length=1, max_length=160)
    notes: str = Field(default="", max_length=900)
    clip: StepClip | None = None
    sources: list[SourceRef] = Field(default_factory=list, max_length=3)


class LessonExtra(_Model):
    """Something else from the same lecture, for anyone who wants more. Never needed for the test."""

    title: str = Field(min_length=1, max_length=80)
    text: Prose
    clip: StepClip | None = None


class TestQuestion(StepQuestion):
    """One short-test question about a step's idea, in a situation the lesson did not use."""

    __test__ = False  # the name starts with "Test"; this keeps pytest from collecting it
    step: StepNumber
    his_own: bool = Field(default=False, description="Adapted from one of Prof. Damodaran's own test questions.")


class StepLesson(_Model):
    """The complete authored lesson for one session: three steps, optional extras and a short test."""

    session_id: SessionId
    steps: list[LessonStep] = Field(min_length=3, max_length=3)
    more: list[LessonExtra] = Field(default_factory=list, max_length=5)
    test: list[TestQuestion] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def _in_order(self) -> Self:
        if [s.step for s in self.steps] != [1, 2, 3]:
            raise ValueError("lesson steps must be numbered 1, 2, 3 in order")
        return self
