"""Structured outputs of the four agents (Pydantic v2).

The field descriptions are part of the output tool's JSON schema, so a live model reads them as
instructions. Assessment option fields mirror the web ``QuizOption`` (``id``, ``label``, ``text``).
"""

from __future__ import annotations

from typing import Any, Literal, get_args

from pydantic import BaseModel, Field
from pydantic.json_schema import SkipJsonSchema

from ragbot.a2ui_contract import CalculatorPreset, WidgetName

ModelRole = Literal["tutor", "widget", "assessment", "judge"]
MODEL_ROLES: tuple[ModelRole, ...] = get_args(ModelRole)

QuestionKind = Literal["mcq", "numeric", "case_mcq"]
QUESTION_KINDS: tuple[QuestionKind, ...] = get_args(QuestionKind)
CHOICE_KINDS: frozenset[QuestionKind] = frozenset({"mcq", "case_mcq"})  # graded by option id

Difficulty = Literal["foundational", "applied", "exam"]  # the web DIFFICULTIES
DIFFICULTY_LEVELS: tuple[Difficulty, ...] = get_args(Difficulty)

MIN_ASSESSMENT_QUESTIONS = 4
MAX_ASSESSMENT_QUESTIONS = 5
MIN_CHOICE_OPTIONS = 2
DEFAULT_TOLERANCE_PCT = 1.0

# How a simpler visual makes a concept clearer for a confused learner (SPEC 3.2).
SimplificationAngle = Literal[
    "analogy_map",
    "formula_parts",
    "visual_distribution",
    "growth_curve",
    "concrete_numbers",
]
SIMPLIFICATION_ANGLES: tuple[SimplificationAngle, ...] = get_args(SimplificationAngle)

# The widget an adaptive directive swaps in: any catalog widget, the beginner-first visuals of SPEC 8 included.
AdaptiveWidgetName = WidgetName


class AdaptiveWidgetDirective(BaseModel):
    """The simpler widget a confused learner gets instead of the step's own, and why (SPEC 3.2)."""

    widget: AdaptiveWidgetName = Field(description="Simpler interactive widget to render for the confused learner.")
    calculator_preset: CalculatorPreset | None = Field(
        default=None,
        description="The calculator preset whose formula the widget shows (a ValuationCalculator or FormulaBreakdownCard), "
        "or null.",
    )
    reason: str = Field(description="One plain sentence explaining why this visual makes the concept clearer.")
    simplification_angle: SimplificationAngle = Field(
        default="analogy_map",
        description="How the visual simplifies: analogy_map, formula_parts, visual_distribution, growth_curve or "
        "concrete_numbers.",
    )
    focus_concept: str = Field(description="Short concept label the simplified widget breaks down.")


class TutorTurnOutput(BaseModel):
    """One tutor reply, for a free-form question or a lesson step."""

    answer_markdown: str = Field(
        description=(
            "The reply shown to the learner, in Markdown. Write in warm, plain English like a finance professor: "
            'never say "widget", "widgets", "chunks", "sources", "RAG", "A2UI", "breakdown card", '
            '"confusion-breaker", PascalCase component names (e.g. ValuationCalculator, FormulaBreakdownCard), or '
            'course codes (e.g. ACC-101, VAL-301); say "this calculator", "this chart", "this visual", or '
            '"this model" instead. For a free-form question the excerpts cannot answer, '
            "exactly the refusal sentence from the instructions and nothing else."
        )
    )
    used_excerpt_numbers: list[int] = Field(
        description=(
            "The n attribute of every numbered excerpt the reply relies on, e.g. [1, 3]. "
            "Only numbers of excerpts shown in the instructions. [] for a refusal."
        )
    )
    is_refusal: bool = Field(
        description="True only when answer_markdown is exactly the refusal sentence; otherwise false."
    )
    key_takeaway: str = Field(
        default="",
        description=(
            "One plain-English sentence the learner should remember from this reply, with zero internal UI or "
            "engineering jargon. Empty for a refusal."
        ),
    )
    next_action_hint: str = Field(
        default="",
        description=(
            "One short plain-English suggestion for what the learner should do next, e.g. an experiment to try in "
            'this calculator, chart, visual, or model. Never say "widget", "chunks", "sources", "RAG", "A2UI", '
            '"breakdown card", "confusion-breaker", PascalCase component names, or course codes.'
        ),
    )
    ready_to_advance: bool = Field(
        default=False,
        description=(
            "True when the learner has engaged with the current lesson step (reported a widget interaction, "
            "completed the guided experiment, or asked to advance). Always false outside a lesson."
        ),
    )
    recommended_widget: WidgetName | None = Field(
        default=None,
        description="The interactive widget that would best illustrate this reply, or null.",
    )
    confusion_detected: bool = Field(
        default=False, description="True when the learner signaled confusion or needs a simpler visual."
    )
    adaptive_widget: AdaptiveWidgetDirective | None = Field(
        default=None, description="Optional dynamically chosen simpler widget when confusion_detected is true."
    )


class WidgetSurfaceOutput(BaseModel):
    """The A2UI v1.0 messages of the widgets surface."""

    messages: list[dict[str, Any]] = Field(
        description=(
            "The A2UI v1.0 messages, in order: one createSurface message, then one updateComponents message "
            "whose components include the component with id 'root'."
        )
    )
    widget_names: list[str] = Field(
        default_factory=list,
        description="The custom widget component names the surface uses, e.g. ['ValuationCalculator'].",
    )


class AssessmentOption(BaseModel):
    """One answer option of a multiple-choice question (the web QuizOption)."""

    id: str = Field(description="Short option id, unique within the question, e.g. 'a'.")
    label: str = Field(description="The label shown on the option tile, e.g. 'A'.")
    text: str = Field(description="The option text.")


class AssessmentQuestion(BaseModel):
    """One graded question of a lesson mastery test."""

    id: str = Field(description="Question id, unique within the test, e.g. 'q1'.")
    kind: QuestionKind = Field(
        description="mcq (multiple choice), case_mcq (multiple choice about a short scenario), or numeric."
    )
    prompt: str = Field(description="The question as the learner reads it. A numeric question states every input.")
    topic_label: str = Field(description="Short name of the concept tested, e.g. 'WACC'.")
    difficulty: Difficulty = Field(description="foundational, applied, or exam.")
    options: list[AssessmentOption] = Field(
        default_factory=list,
        description="The options of an mcq or case_mcq question (at least 2). [] for a numeric question.",
    )
    correct_option_id: str | None = Field(
        default=None, description="For mcq and case_mcq: the id of the correct option. Null for numeric."
    )
    expected_numeric: float | None = Field(
        default=None, description="For numeric: the exact expected answer in expected_unit. Null otherwise."
    )
    tolerance_pct: float = Field(
        default=DEFAULT_TOLERANCE_PCT,
        description="For numeric: the accepted relative error in percent of the expected answer (1.0 means 1%).",
    )
    expected_unit: str = Field(default="", description="Unit of a numeric answer, e.g. '%' or '$M'. '' otherwise.")
    hint: str = Field(description="A patient hint that points to the idea without giving the answer away.")
    explanation: str = Field(description="Why the correct answer is correct, grounded in the course material.")
    remediation_step_id: str = Field(description="The id of the lesson step to review when this question is missed.")
    source_chunk_id: str = Field(
        description="The chunk_id of the excerpt or post-class item this question is grounded in."
    )


class GeneratedAssessment(BaseModel):
    """A lesson mastery test. ``assessment_id`` is assigned by the runner, never by the model."""

    lesson_id: str = Field(description="The id of the lesson being tested.")
    title: str = Field(description="The title of the test.")
    pass_threshold: float = Field(description="Share of questions that must be correct to pass, e.g. 0.75.")
    questions: list[AssessmentQuestion] = Field(description="4 or 5 graded questions.")
    assessment_id: SkipJsonSchema[str] = ""


class GroundingVerdict(BaseModel):
    """Whether an answer is supported by the excerpts it was given."""

    grounded: bool = Field(description="True only if every factual claim in the answer is supported by the excerpts.")
    reason: str = Field(description="One sentence explaining the verdict.")


__all__ = [
    "CHOICE_KINDS",
    "DIFFICULTY_LEVELS",
    "MAX_ASSESSMENT_QUESTIONS",
    "MIN_ASSESSMENT_QUESTIONS",
    "MIN_CHOICE_OPTIONS",
    "MODEL_ROLES",
    "QUESTION_KINDS",
    "SIMPLIFICATION_ANGLES",
    "AdaptiveWidgetDirective",
    "AdaptiveWidgetName",
    "AssessmentOption",
    "AssessmentQuestion",
    "Difficulty",
    "GeneratedAssessment",
    "GroundingVerdict",
    "ModelRole",
    "QuestionKind",
    "SimplificationAngle",
    "TutorTurnOutput",
    "WidgetSurfaceOutput",
]
