"""Typed course models: lesson blueprints, widget interaction events and post-class question items.

Pure Pydantic v2 models, frozen, with no I/O. The curriculum catalog, the post-class loader, the
lesson state machine and the course API all build on these.

ID conventions (the course API and the web app rely on them):
  - a concept step's id is ``f"{lesson_id}--s{order}"``;
  - a lesson's exam step id is ``f"{lesson_id}--exam"``.
"""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from ragbot.a2ui_contract import CalculatorPreset, WidgetName
from ragbot.filters import MODULE_MAP, SourceKind

LessonLevel = Literal["Introductory", "Core", "Advanced", "Seminar"]
InteractionType = Literal[
    "slider_change",
    "scenario_select",
    "stage_select",
    "bridge_stage_click",
    "quiz_answer",
    "experiment_complete",
]
# What a learner's turn asks of the tutor inside a lesson.
TurnAction = Literal["start_step", "user_message", "widget_interaction", "advance_step", "remediate"]

MIN_LESSON_STEPS = 3
MAX_LESSON_STEPS = 4
MAX_LESSON_ORDER = 4  # four lessons per course
ASSESSMENT_QUESTION_COUNTS = (4, 5)
DEFAULT_PASS_THRESHOLD = 0.75
CALCULATOR_WIDGET: WidgetName = "ValuationCalculator"

# A lesson id is a lowercase slug ("val-online-01-dcf-wacc"). "--" is reserved: it joins step ids.
_LESSON_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_OPTION_ID = re.compile(r"^[a-z]$")

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


def step_id_for(lesson_id: str, order: int) -> str:
    """The id of concept step ``order`` (1-based) of a lesson."""
    return f"{lesson_id}--s{order}"


def exam_step_id_for(lesson_id: str) -> str:
    """The id of a lesson's exam step."""
    return f"{lesson_id}--exam"


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ConceptStepSpec(_Frozen):
    """One concept step of a lesson: what to learn, how to retrieve evidence, and which widget to use."""

    id: Text
    order: int = Field(ge=1, le=MAX_LESSON_STEPS)
    title: Text
    learning_objective: Text
    retrieval_query: Text
    target_widget: WidgetName
    calculator_preset: CalculatorPreset | None = None
    guided_experiment: Text
    key_takeaway: Text
    preferred_source_kind: SourceKind | None = None

    @model_validator(mode="after")
    def _preset_matches_widget(self) -> ConceptStepSpec:
        if self.target_widget == CALCULATOR_WIDGET and self.calculator_preset is None:
            raise ValueError(f"step {self.id}: a ValuationCalculator step needs a calculator_preset")
        if self.target_widget != CALCULATOR_WIDGET and self.calculator_preset is not None:
            raise ValueError(
                f"step {self.id}: calculator_preset is only for ValuationCalculator steps, not {self.target_widget}"
            )
        return self


class AssessmentBlueprint(_Frozen):
    """The lesson's mastery test: its step id, size, pass mark, and where its questions come from."""

    step_id: Text
    title: Text
    question_count: int
    pass_threshold: float = Field(default=DEFAULT_PASS_THRESHOLD, gt=0.0, le=1.0)
    postclass_sessions: tuple[str, ...] = ()  # canonical post-class session keys, e.g. ("2A", "2B")
    topics: tuple[str, ...] = ()

    @field_validator("question_count")
    @classmethod
    def _four_or_five(cls, value: int) -> int:
        if value not in ASSESSMENT_QUESTION_COUNTS:
            raise ValueError(f"question_count must be 4 or 5, got {value}")
        return value


class LessonSpec(_Frozen):
    """One structured lesson: 3 or 4 ordered concept steps, then a mastery test."""

    id: Text
    course_slug: Text
    order: int = Field(ge=1, le=MAX_LESSON_ORDER)
    title: Text
    summary: Text
    estimated_minutes: int = Field(gt=0)
    level: LessonLevel
    prerequisites: tuple[str, ...] = ()
    steps: tuple[ConceptStepSpec, ...] = Field(min_length=MIN_LESSON_STEPS, max_length=MAX_LESSON_STEPS)
    assessment: AssessmentBlueprint

    @model_validator(mode="after")
    def _check_structure(self) -> LessonSpec:
        if not _LESSON_ID.match(self.id):
            raise ValueError(f"lesson id {self.id!r} must be a lowercase slug such as 'val-online-01-dcf-wacc'")
        if self.course_slug not in MODULE_MAP:
            raise ValueError(f"lesson {self.id}: course_slug {self.course_slug!r} is not a course module")
        orders = [step.order for step in self.steps]
        if orders != list(range(1, len(self.steps) + 1)):
            raise ValueError(f"lesson {self.id}: step orders must be 1..{len(self.steps)} in order, got {orders}")
        for step in self.steps:
            expected = step_id_for(self.id, step.order)
            if step.id != expected:
                raise ValueError(f"lesson {self.id}: step {step.order} id must be {expected!r}, got {step.id!r}")
        exam_id = exam_step_id_for(self.id)
        if self.assessment.step_id != exam_id:
            raise ValueError(f"lesson {self.id}: assessment step_id must be {exam_id!r}")
        if self.id in self.prerequisites:
            raise ValueError(f"lesson {self.id} cannot be its own prerequisite")
        return self

    @property
    def step_ids(self) -> tuple[str, ...]:
        return tuple(step.id for step in self.steps)

    def step(self, step_id: str) -> ConceptStepSpec:
        """The concept step with this id. Raises KeyError when the lesson has none."""
        for step in self.steps:
            if step.id == step_id:
                return step
        raise KeyError(f"lesson {self.id} has no step {step_id!r}")


class WidgetInteractionEvent(_Frozen):
    """What the learner did with a widget, reported to the tutor so it can react to the exact numbers."""

    widget_name: WidgetName
    interaction_type: InteractionType
    summary: str
    inputs: dict[str, float | str | bool]
    outputs: dict[str, float | str | None]
    baseline_outputs: dict[str, float | str | None] = Field(default_factory=dict)


class PostClassOption(_Frozen):
    """One lettered option of a post-class multiple-choice question."""

    id: str  # the option letter, lowercase: "a".."e"
    text: Text

    @field_validator("id")
    @classmethod
    def _letter(cls, value: str) -> str:
        if not _OPTION_ID.match(value):
            raise ValueError(f"option id must be one lowercase letter, got {value!r}")
        return value


class PostClassQuestionItem(_Frozen):
    """One numbered question from a course's post-class test, with its solution when the corpus has one."""

    id: Text
    course_slug: Text
    session: Text  # the canonical session key from the file name, e.g. "2A"
    number: int = Field(ge=1)
    prompt: Text
    options: tuple[PostClassOption, ...] = ()
    correct_option_id: str | None = None
    solution_text: str = ""
    source_chunk_id: Text
    solution_chunk_id: str | None = None

    @model_validator(mode="after")
    def _check_options(self) -> PostClassQuestionItem:
        if self.course_slug not in MODULE_MAP:
            raise ValueError(f"post-class item {self.id}: course_slug {self.course_slug!r} is not a course module")
        option_ids = [option.id for option in self.options]
        if len(set(option_ids)) != len(option_ids):
            raise ValueError(f"post-class item {self.id}: option ids repeat")
        if self.correct_option_id is not None and self.correct_option_id not in option_ids:
            raise ValueError(f"post-class item {self.id}: correct_option_id is not one of its options")
        return self


__all__ = [
    "ASSESSMENT_QUESTION_COUNTS",
    "DEFAULT_PASS_THRESHOLD",
    "MAX_LESSON_STEPS",
    "MIN_LESSON_STEPS",
    "AssessmentBlueprint",
    "ConceptStepSpec",
    "InteractionType",
    "LessonLevel",
    "LessonSpec",
    "PostClassOption",
    "PostClassQuestionItem",
    "TurnAction",
    "WidgetInteractionEvent",
    "exam_step_id_for",
    "step_id_for",
]
