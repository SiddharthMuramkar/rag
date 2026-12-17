"""Typed course models: lesson blueprints, widget interaction events and post-class question items.

Pure Pydantic v2 models, frozen, with no I/O. The curriculum catalog, the post-class loader, the
lesson state machine and the course API all build on these.

ID conventions (the course API and the web app rely on them):
  - a concept step's id is ``f"{lesson_id}--s{order}"``;
  - a lesson's exam step id is ``f"{lesson_id}--exam"``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Annotated, Literal, get_args

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from ragbot.a2ui_contract import CalculatorPreset, WidgetName
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, SourceKind

LessonLevel = Literal["Introductory", "Core", "Advanced", "Seminar"]
InteractionType = Literal[
    "slider_change",
    "scenario_select",
    "stage_select",
    "bridge_stage_click",
    "quiz_answer",
    "experiment_complete",
    "predict_answer",
    "classify_submit",
    "statement_spot",
    "statement_fill",
    "statement_what_if",
    "reveal_answer",
    "confusion_diagnosis",
    "warmup_submit",
    "detour_complete",
]
StepCheckKind = Literal[
    "predict_mcq",
    "predict_numeric",
    "classify_sort",
    "statement_spot",
    "statement_fill",
    "statement_what_if",
    "concept_quiz",
]
StepCheckStatus = Literal["pending", "attempted_wrong", "revealed", "passed"]
WeakConceptReason = Literal["revealed", "wrong_check", "failed_exam"]
ConfusionGapKind = Literal[
    "needs_diagnosis",
    "vocab_gap",
    "math_gap",
    "misconception",
    "prerequisite_gap",
    "example_gap",
]
# What a learner's turn asks of the tutor inside a lesson: the v1 actions, plus the warm lesson welcome and the
# "I don't understand" button (v2 SPEC 7.1), in the order of ragbot.ai.deps.TutorAction.
TurnAction = Literal[
    "welcome_lesson",
    "start_step",
    "user_message",
    "widget_interaction",
    "still_confused",
    "advance_step",
    "remediate",
]

MIN_LESSON_STEPS = 3
MAX_LESSON_STEPS = 6
# The seven unified courses: five to twelve lessons each, in course order 1..7.
MIN_LESSONS_PER_COURSE = 5
MAX_LESSONS_PER_COURSE = 12
MAX_LESSON_ORDER = 12
COURSE_COUNT = 7
WORLD_CONTEXT_MAX_CHARS = 64
ASSESSMENT_QUESTION_COUNTS = (4, 5)
DEFAULT_PASS_THRESHOLD = 0.75
CALCULATOR_WIDGET: WidgetName = "ValuationCalculator"

# A lesson id is a lowercase slug ("acc-01-financial-statements-overview"). "--" is reserved: it joins step ids.
_LESSON_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_OPTION_ID = re.compile(r"^[a-z]$")

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]

# Request limits the course API (``ragbot.server``) and the A2UI action bridge (``ragbot.a2ui_composer``) share.
COURSE_ID_MAX_CHARS = 200  # lesson, step and assessment ids are far shorter
ASSESSMENT_ANSWERS_MAX_ITEMS = 50  # a mastery test has at most 5 questions
# A widget reports a handful of named inputs and outputs. The tutor's prompt carries the whole event on every model
# request of its turn, so each map is bounded: entries, key length, and the length of a text value.
INTERACTION_MAX_ENTRIES = 32
INTERACTION_KEY_MAX_CHARS = 64
INTERACTION_TEXT_MAX_CHARS = 200

InteractionKey = Annotated[str, StringConstraints(min_length=1, max_length=INTERACTION_KEY_MAX_CHARS)]
InteractionText = Annotated[str, StringConstraints(max_length=INTERACTION_TEXT_MAX_CHARS)]
InteractionInputs = Annotated[
    dict[InteractionKey, FiniteFloat | InteractionText | bool], Field(max_length=INTERACTION_MAX_ENTRIES)
]
InteractionOutputs = Annotated[
    dict[InteractionKey, FiniteFloat | InteractionText | None], Field(max_length=INTERACTION_MAX_ENTRIES)
]


def step_id_for(lesson_id: str, order: int) -> str:
    """The id of concept step ``order`` (1-based) of a lesson."""
    return f"{lesson_id}--s{order}"


def exam_step_id_for(lesson_id: str) -> str:
    """The id of a lesson's exam step."""
    return f"{lesson_id}--exam"


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class TermDefinition(_Frozen):
    """A finance word first defined in plain English on a specific step."""

    term: Text
    plain_definition: Text
    aliases: tuple[str, ...] = ()


class MisconceptionSpec(_Frozen):
    """A planted beginner wrong belief attached to a step so the tutor can spot and counter it."""

    tag: Text
    wrong_belief: Text
    counter_example: Text
    remediation_focus: Text


class StepCheckSpec(_Frozen):
    """An active in-lesson check on a step that must be tried or revealed before advancing."""

    check_id: Text
    kind: StepCheckKind
    prompt: Text
    misconception_tags: tuple[str, ...] = ()
    expected_answer_summary: str = ""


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
    everyday_hook: str = ""
    remember_line: str = ""
    introduces_terms: tuple[TermDefinition, ...] = ()
    prerequisite_step_ids: tuple[str, ...] = ()
    misconceptions: tuple[MisconceptionSpec, ...] = ()
    check_spec: StepCheckSpec | None = None
    concept_tags: tuple[str, ...] = ()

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
            raise ValueError(
                f"lesson id {self.id!r} must be a lowercase slug such as 'acc-01-financial-statements-overview'"
            )
        if self.course_slug not in COURSE_CORPUS_MODULES:
            raise ValueError(f"lesson {self.id}: course_slug {self.course_slug!r} is not one of the seven courses")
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
    """What the learner did with a widget, reported to the tutor so it can react to the exact numbers. Each map
    holds at most INTERACTION_MAX_ENTRIES entries, under keys of 1 to INTERACTION_KEY_MAX_CHARS characters: finite
    numbers, texts of at most INTERACTION_TEXT_MAX_CHARS characters, booleans (inputs) or nulls (outputs)."""

    widget_name: WidgetName
    interaction_type: InteractionType
    summary: str
    inputs: InteractionInputs
    outputs: InteractionOutputs
    baseline_outputs: InteractionOutputs = Field(default_factory=dict)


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


# ---------------------------------------------------------------------------------------------------
# Curriculum: tracks and the seven courses (v2 SPEC 5.1)
# ---------------------------------------------------------------------------------------------------

TrackId = Literal["foundations", "corporate-finance", "valuation-investing"]  # the web TrackId
TRACK_IDS: tuple[TrackId, ...] = get_args(TrackId)
CourseLevel = LessonLevel  # the web CourseLevel: a course uses the same four levels as its lessons

# prepared/*.jsonl doc_type values (ARCHITECTURE §10). A lesson step retrieves teaching material only, so the
# company annual reports (case data) and the post-class tests never crowd it out. A mastery test draws on the
# post-class tests, their solutions and the self-contained post-class documents.
LESSON_DOC_TYPES: tuple[str, ...] = (
    "slides",
    "session",
    "overview",
    "quiz-review",
    "tools-webcast",
    "in-practice-webcast",
    "other",
)
ASSESSMENT_DOC_TYPES: tuple[str, ...] = ("test", "soln", "postclass")


class CourseTrackSpec(_Frozen):
    """One of the three tracks, with its courses in catalog order."""

    id: TrackId
    code: Text
    label: Text
    description: Text
    course_slugs: tuple[str, ...] = Field(min_length=1)

    @model_validator(mode="after")
    def _known_courses(self) -> CourseTrackSpec:
        unknown = [slug for slug in self.course_slugs if slug not in COURSE_CORPUS_MODULES]
        if unknown:
            raise ValueError(f"track {self.id}: {unknown} are not among the seven courses")
        if len(set(self.course_slugs)) != len(self.course_slugs):
            raise ValueError(f"track {self.id}: course slugs repeat")
        return self


class CourseSpec(_Frozen):
    """One of the seven unified courses (v2 SPEC 5.1): its catalog copy, its place in the 1..7 sequence (each course
    after the first requires the one before it), the MODULE_MAP modules whose corpus it teaches from
    (``COURSE_CORPUS_MODULES``), and its five to eight lessons in order."""

    slug: Text
    code: Text
    order: int = Field(ge=1, le=COURSE_COUNT)
    prerequisite_course_slug: str | None = None
    corpus_modules: tuple[str, ...] = Field(min_length=1)
    title: Text
    short_title: Text
    track_id: TrackId
    tagline: Text
    outcome: Text
    level: CourseLevel
    estimated_hours: Text
    lessons: tuple[LessonSpec, ...]

    @model_validator(mode="after")
    def _check_lessons(self) -> CourseSpec:
        if self.slug not in COURSE_CORPUS_MODULES:
            raise ValueError(
                f"course slug {self.slug!r} is not one of the seven courses: {list(COURSE_CORPUS_MODULES)}"
            )
        unknown = [module for module in self.corpus_modules if module not in MODULE_MAP]
        if unknown:
            raise ValueError(f"course {self.slug}: corpus modules {unknown} are not MODULE_MAP modules")
        raw = [name for module in self.corpus_modules for name in MODULE_MAP[module]]
        if sorted(raw) != sorted(COURSE_CORPUS_MODULES[self.slug]):
            raise ValueError(f"course {self.slug}: corpus_modules must be the modules COURSE_CORPUS_MODULES unifies")
        if self.prerequisite_course_slug == self.slug:
            raise ValueError(f"course {self.slug} cannot be its own prerequisite")
        if not MIN_LESSONS_PER_COURSE <= len(self.lessons) <= MAX_LESSONS_PER_COURSE:
            raise ValueError(
                f"course {self.slug}: needs {MIN_LESSONS_PER_COURSE} to {MAX_LESSONS_PER_COURSE} lessons, "
                f"got {len(self.lessons)}"
            )
        orders = [lesson.order for lesson in self.lessons]
        if orders != list(range(1, len(self.lessons) + 1)):
            raise ValueError(f"course {self.slug}: lesson orders must be 1..{len(self.lessons)} in order, got {orders}")
        foreign = [lesson.id for lesson in self.lessons if lesson.course_slug != self.slug]
        if foreign:
            raise ValueError(f"course {self.slug}: lessons {foreign} belong to another course")
        if len(set(self.lesson_ids)) != len(self.lessons):
            raise ValueError(f"course {self.slug}: lesson ids repeat")
        return self

    @property
    def lesson_ids(self) -> tuple[str, ...]:
        return tuple(lesson.id for lesson in self.lessons)

    def lesson(self, lesson_id: str) -> LessonSpec:
        """The lesson with this id. Raises KeyError when the course has none."""
        for lesson in self.lessons:
            if lesson.id == lesson_id:
                return lesson
        raise KeyError(f"course {self.slug} has no lesson {lesson_id!r}")


# ---------------------------------------------------------------------------------------------------
# Learner progress (SPEC 4.3, 7.2)
# ---------------------------------------------------------------------------------------------------

StepStatus = Literal["locked", "active", "interacted", "completed", "needs_review"]
LessonStatus = Literal["not_started", "in_progress", "ready_for_exam", "passed", "needs_remediation"]
STEP_STATUSES: tuple[StepStatus, ...] = get_args(StepStatus)
LESSON_STATUSES: tuple[LessonStatus, ...] = get_args(LessonStatus)

LEARNER_STATE_SCHEMA_VERSION = 2
DEFAULT_LEARNER_ID = "default"
MAX_LEARNER_ID_LENGTH = 128

LearnerId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_LEARNER_ID_LENGTH)]
Score = Annotated[float, Field(ge=0.0, le=1.0, allow_inf_nan=False)]  # a share of questions, 0..1


@dataclass(frozen=True)
class LearnerProfile:
    """Profile fields from the authenticated WorkOS session."""

    email: str | None = None
    first_name: str | None = None
    last_name: str | None = None


class _State(BaseModel):
    """Learner progress. The client keeps it (localStorage) and posts it back as ``session_state``.

    Frozen like every course model: a transition (``ragbot.course.state``) returns a new object built with
    ``model_copy``, never edits one. Unlike the blueprints it IGNORES keys it does not know (they are dropped on
    load): a state saved by another app version, older or newer, must still load, and a key the client adds for
    its own use must never cost a learner their progress. Every field has a default except a step's status (a
    lesson's progress that leaves out its ``lesson_id`` takes the key it is filed under in
    ``LearnerCourseState.lessons``), so a state missing newer fields loads with them at their defaults.
    """

    model_config = ConfigDict(frozen=True, extra="ignore")


class WeakConceptRecord(_State):
    """A concept revealed via 'Show me the answer' or missed in a check/test so spaced review brings it back."""

    concept_id: Text
    lesson_id: Text
    step_id: Text
    reason: WeakConceptReason = "revealed"
    times_missed: int = Field(default=1, ge=1)
    next_review_lesson_order: int = Field(default=2, ge=1)


class PrerequisiteDetour(_State):
    """An active mini-detour back to an earlier concept step to repair a missing prerequisite."""

    prereq_lesson_id: Text
    prereq_step_id: Text
    return_lesson_id: Text
    return_step_id: Text
    reason: str = ""
    completed: bool = False


class StepProgress(_State):
    """One concept step's progress: its status, active check state, widget interactions, and misconceptions."""

    status: StepStatus
    interaction_count: int = Field(default=0, ge=0)
    visited: bool = False
    check_status: StepCheckStatus = "pending"
    attempt_count: int = Field(default=0, ge=0)
    revealed_answer: bool = False
    misconception_tags: tuple[str, ...] = ()


class LessonProgress(_State):
    """One lesson's progress. ``steps`` is keyed by concept-step id; the exam step's status is derived from
    ``exam_unlocked`` and ``status`` (``ragbot.course.state.lesson_view``). Scores are shares of questions, 0..1.
    ``mastered`` is the mastery badge (it unlocks the next lesson): once set it stays set, while a failed retake
    makes ``status`` ``needs_remediation`` again."""

    lesson_id: Text
    status: LessonStatus = "not_started"
    active_step_id: str | None = None
    steps: dict[str, StepProgress] = Field(default_factory=dict)
    exam_unlocked: bool = False
    attempts: int = Field(default=0, ge=0)
    best_score: Score = 0.0
    last_score: Score | None = None
    last_attempt_at: AwareDatetime | None = None
    mastered: bool = False
    remediation_step_ids: tuple[str, ...] = ()
    remediation_summary: str = ""
    warmup_completed: bool = False
    seen_question_ids: tuple[str, ...] = ()

    @property
    def started(self) -> bool:
        return self.status != "not_started" or self.finished

    @property
    def finished(self) -> bool:
        return self.exam_unlocked or self.mastered or self.status in {"ready_for_exam", "passed", "needs_remediation"}


class LearnerCourseState(_State):
    """Everything one learner has done in the course, keyed by lesson id. JSON round-trippable:
    ``LearnerCourseState.model_validate(state.model_dump(mode="json")) == state``. A lesson's progress may leave
    out its ``lesson_id`` (a migrated entry may hold only a status): it is the key; one that names another lesson
    is rejected."""

    schema_version: int = Field(default=LEARNER_STATE_SCHEMA_VERSION, ge=1)
    learner_id: LearnerId = DEFAULT_LEARNER_ID
    lessons: dict[str, LessonProgress] = Field(default_factory=dict)
    last_lesson_id: str | None = None
    unlock_all_mode: bool = False  # every lesson open instead of the sequential Course 1 -> N order
    world_context: str = ""
    weak_concepts: dict[str, WeakConceptRecord] = Field(default_factory=dict)
    active_detour: PrerequisiteDetour | None = None

    @field_validator("world_context")
    @classmethod
    def _clean_world(cls, value: str) -> str:
        return " ".join(value.split())[:WORLD_CONTEXT_MAX_CHARS]

    @model_validator(mode="before")
    @classmethod
    def _lesson_ids_from_keys(cls, data: object) -> object:
        lessons = data.get("lessons") if isinstance(data, dict) else None
        if not isinstance(data, dict) or not isinstance(lessons, dict):
            return data
        filled = {
            key: {**progress, "lesson_id": key}
            if isinstance(progress, dict) and progress.get("lesson_id") is None
            else progress
            for key, progress in lessons.items()
        }
        return {**data, "lessons": filled}

    @model_validator(mode="after")
    def _keys_match_lessons(self) -> LearnerCourseState:
        for key, progress in self.lessons.items():
            if progress.lesson_id != key:
                raise ValueError(f"lessons[{key!r}] holds the progress of lesson {progress.lesson_id!r}")
        return self


# ---------------------------------------------------------------------------------------------------
# The course journey (v2 SPEC 6.3): what is unlocked, mastered and next (``ragbot.course.state.course_journey``)
# ---------------------------------------------------------------------------------------------------


class LessonUnlockStatus(_Frozen):
    """One lesson of the journey: whether the learner may start it, and why not when locked."""

    lesson_id: Text
    course_slug: Text
    order: int = Field(ge=1)
    unlocked: bool
    mastered: bool
    status: LessonStatus
    lock_reason: str | None = None


class CourseUnlockStatus(_Frozen):
    """One course of the journey, in course order: open when any of its lessons is, complete when all are mastered."""

    slug: Text
    code: Text
    title: Text
    order: int = Field(ge=1)
    unlocked: bool
    completed: bool
    mastered_lessons: int = Field(ge=0)
    total_lessons: int = Field(ge=0)
    next_lesson_id: str | None
    lock_reason: str | None = None
    lessons: tuple[LessonUnlockStatus, ...]


class CourseJourneySummary(_Frozen):
    """The learner's whole journey: every course and lesson in order, the counts, and the lesson to take next."""

    learner_id: Text
    unlock_all_mode: bool
    mastered_lessons: int = Field(ge=0)
    total_lessons: int = Field(ge=0)
    completed_courses: int = Field(ge=0)
    total_courses: int = Field(ge=0)
    recommended_lesson_id: str | None
    all_courses_completed: bool
    courses: tuple[CourseUnlockStatus, ...]


# ---------------------------------------------------------------------------------------------------
# Mastery test grading (SPEC 4.3 rule 4, 5.2)
# ---------------------------------------------------------------------------------------------------


class AssessmentAnswer(_Frozen):
    """The learner's answer to one question: an option id for mcq/case_mcq, a number for numeric."""

    question_id: Text
    selected_option_id: str | None = None
    numeric_value: FiniteFloat | None = None


class AssessmentSubmission(_Frozen):
    """A completed mastery test. Answers to unknown questions are ignored; a repeated question counts once."""

    assessment_id: Text
    lesson_id: Text
    answers: tuple[AssessmentAnswer, ...] = ()


class QuestionResult(_Frozen):
    """How one question was graded, with the answer key and the step to review when it was missed."""

    question_id: str
    correct: bool
    selected_option_id: str | None = None
    numeric_value: float | None = None
    correct_option_id: str | None = None
    expected_numeric: float | None = None
    explanation: str = ""
    remediation_step_id: str | None = None


class AssessmentResult(_Frozen):
    """A graded mastery test. ``remediation_step_ids`` (lesson order) and ``remediation_summary`` are set only
    when the test was failed."""

    assessment_id: str
    lesson_id: str
    score: Score
    passed: bool
    correct_count: int = Field(ge=0)
    total_count: int = Field(ge=0)
    pass_threshold: float = Field(gt=0.0, le=1.0)
    question_results: tuple[QuestionResult, ...] = ()
    remediation_step_ids: tuple[str, ...] = ()
    remediation_summary: str = ""


class LessonView(_Frozen):
    """What the studio shows for one lesson: the SSE ``lesson_state`` frame (the course API adds ``state``).

    ``step_statuses`` maps every concept step id, then the exam step id, to its status, in lesson order.
    ``guided_experiment`` and ``key_takeaway`` are the active concept step's (None while the exam is active or
    the lesson has not started).
    """

    lesson_id: str
    active_step_id: str | None
    lesson_status: LessonStatus
    step_statuses: dict[str, StepStatus]
    can_advance: bool
    exam_unlocked: bool
    next_step_id: str | None
    guided_experiment: str | None
    key_takeaway: str | None
    active_step_check_status: StepCheckStatus = "pending"
    warmup_pending: bool = False
    active_detour: PrerequisiteDetour | None = None
    world_context: str = ""


__all__ = [
    "ASSESSMENT_ANSWERS_MAX_ITEMS",
    "ASSESSMENT_DOC_TYPES",
    "ASSESSMENT_QUESTION_COUNTS",
    "COURSE_ID_MAX_CHARS",
    "DEFAULT_LEARNER_ID",
    "DEFAULT_PASS_THRESHOLD",
    "INTERACTION_KEY_MAX_CHARS",
    "INTERACTION_MAX_ENTRIES",
    "INTERACTION_TEXT_MAX_CHARS",
    "LEARNER_STATE_SCHEMA_VERSION",
    "COURSE_COUNT",
    "LESSON_DOC_TYPES",
    "LESSON_STATUSES",
    "MAX_LEARNER_ID_LENGTH",
    "MAX_LESSONS_PER_COURSE",
    "MAX_LESSON_ORDER",
    "MAX_LESSON_STEPS",
    "MIN_LESSONS_PER_COURSE",
    "MIN_LESSON_STEPS",
    "STEP_STATUSES",
    "TRACK_IDS",
    "WORLD_CONTEXT_MAX_CHARS",
    "AssessmentAnswer",
    "AssessmentBlueprint",
    "AssessmentResult",
    "AssessmentSubmission",
    "ConceptStepSpec",
    "ConfusionGapKind",
    "CourseJourneySummary",
    "CourseLevel",
    "CourseSpec",
    "CourseTrackSpec",
    "CourseUnlockStatus",
    "InteractionType",
    "LearnerCourseState",
    "LearnerProfile",
    "LessonLevel",
    "LessonProgress",
    "LessonSpec",
    "LessonStatus",
    "LessonUnlockStatus",
    "LessonView",
    "MisconceptionSpec",
    "PostClassOption",
    "PostClassQuestionItem",
    "PrerequisiteDetour",
    "QuestionResult",
    "StepCheckKind",
    "StepCheckSpec",
    "StepCheckStatus",
    "StepProgress",
    "StepStatus",
    "TermDefinition",
    "TrackId",
    "TurnAction",
    "WeakConceptReason",
    "WeakConceptRecord",
    "WidgetInteractionEvent",
    "exam_step_id_for",
    "step_id_for",
]
