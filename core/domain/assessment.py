"""Assessment pool items, frozen test snapshots, immutable attempts, responses, and per-concept results."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain.ids import (
    AssessmentId,
    AttemptId,
    BeatId,
    ConceptId,
    ItemId,
    ObjectiveId,
    ResponseId,
    SessionId,
    SlugId,
    UserId,
)
from core.domain.retrieval import SourceRef

ItemProvenance = Literal["damodaran", "diversified_authored"]
FormGroup = Literal["A", "B", "shared"]
AssessmentItemRole = Literal["current_lesson", "interleaved_review"]


class Distractor(BaseModel):
    """A wrong multiple-choice option encoding an optional misconception note and its remediation target."""

    model_config = ConfigDict(extra="forbid")

    option_id: SlugId
    label: str = Field(min_length=1)
    misconception: Annotated[str, Field(min_length=1)] | None = None
    remediation_concept_id: ConceptId
    remediation_beat_id: BeatId | None = None


class ChoiceOption(BaseModel):
    """An answer choice displayed on a multiple-choice item, written by item authors or generator."""

    model_config = ConfigDict(extra="forbid")

    option_id: SlugId
    label: str = Field(min_length=1)


class RubricCriterion(BaseModel):
    """One scorable standard inside an open-ended interpretation rubric, written by item authors or generator."""

    model_config = ConfigDict(extra="forbid")

    criterion_id: SlugId
    description: str = Field(min_length=1)
    max_points: Annotated[int, Field(ge=1, le=10)]


class _BaseItem(BaseModel):
    """Shared metadata enforced across every Item variant in the persisted pool."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    objective_id: ObjectiveId
    concept_ids: list[ConceptId] = Field(min_length=1)
    prompt: str = Field(min_length=1)
    explanation: str | None = None
    source_refs: list[SourceRef] = Field(default_factory=list)
    reviewed: bool = False
    active: bool = True
    provenance: ItemProvenance = "damodaran"
    form_group: FormGroup = "shared"
    exhibit_ready: bool = True


class MultipleChoiceItem(_BaseItem):
    """A closed test question with one correct option and named misconception distractors, stored in item_pool."""

    item_type: Literal["multiple_choice"] = "multiple_choice"
    options: list[ChoiceOption] = Field(min_length=2)
    correct_option_id: SlugId
    distractors: list[Distractor] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_options_and_distractors(self) -> "MultipleChoiceItem":
        option_ids = {opt.option_id for opt in self.options}
        if self.correct_option_id not in option_ids:
            raise ValueError("correct_option_id must match one of options")
        distractor_ids = {d.option_id for d in self.distractors}
        wrong_option_ids = option_ids - {self.correct_option_id}
        if distractor_ids != wrong_option_ids:
            raise ValueError("every wrong option must have a named Distractor with remediation target")
        return self


class NumericItem(_BaseItem):
    """A calculation test question graded deterministically with tolerance and unit checking, stored in item_pool."""

    item_type: Literal["numeric"] = "numeric"
    expected_value: float
    tolerance: Annotated[float, Field(ge=0.0)]
    unit: str = Field(min_length=1)
    accepts_work: bool = True
    remediation_concept_id: ConceptId
    remediation_beat_id: BeatId | None = None


class ClassificationItem(_BaseItem):
    """A categorization test question mapping line items or scenarios to financial categories, stored in item_pool."""

    item_type: Literal["classification"] = "classification"
    prompt_items: list[str] = Field(min_length=1)
    categories: list[str] = Field(min_length=2)
    expected_mapping: dict[str, str]
    explanations: dict[str, str]
    remediation_concept_id: ConceptId

    @model_validator(mode="after")
    def validate_mapping(self) -> "ClassificationItem":
        cat_set = set(self.categories)
        for key in self.prompt_items:
            if key not in self.expected_mapping:
                raise ValueError(f"missing expected_mapping for {key}")
            if self.expected_mapping[key] not in cat_set:
                raise ValueError(f"mapped category for {key} not in categories")
        return self


class InterpretationItem(_BaseItem):
    """An open short-answer question probing a real filing excerpt or chart against a structured rubric, stored in item_pool."""

    item_type: Literal["interpretation"] = "interpretation"
    artifact_excerpt: str = Field(min_length=1)
    rubric: list[RubricCriterion] = Field(min_length=1)
    remediation_concept_id: ConceptId


class ModelTaskItem(_BaseItem):
    """A hands-on valuation model task graded deterministically on resulting model values, stored in item_pool."""

    item_type: Literal["model_task"] = "model_task"
    initial_props: dict[str, Any]
    expected_assertions: dict[str, float] = Field(min_length=1)
    tolerance: Annotated[float, Field(ge=0.0)]
    remediation_concept_id: ConceptId


Item = Annotated[
    MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem,
    Field(discriminator="item_type"),
]


class AssessmentItem(BaseModel):
    """One frozen Assessment Item paired with its grading role (current lesson vs. interleaved spaced review)."""

    model_config = ConfigDict(extra="forbid")

    item: Item
    role: AssessmentItemRole = "current_lesson"


class Assessment(BaseModel):
    """A frozen set of sampled Items persisted before a learner starts an isolated test, written by assessment/sampler.py."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    user_id: UserId
    session_id: SessionId
    items: list[Item] = Field(min_length=1)
    item_roles: dict[ItemId, AssessmentItemRole] = Field(default_factory=dict)
    created_at: datetime
    frozen: Literal[True] = True

    @model_validator(mode="after")
    def _validate_item_roles(self) -> "Assessment":
        known = {item.item_id for item in self.items}
        unknown = [item_id for item_id in self.item_roles if item_id not in known]
        if unknown:
            raise ValueError(f"item_roles references item IDs not present in items: {unknown}")
        return self

    def role_for(self, item_id: ItemId) -> AssessmentItemRole:
        return self.item_roles.get(item_id, "current_lesson")

    def frozen_items(self) -> list[AssessmentItem]:
        return [AssessmentItem(item=item, role=self.role_for(item.item_id)) for item in self.items]


class Response(BaseModel):
    """One learner answer to one Assessment Item within an Attempt, append-only after submit and written by the assessment API."""

    model_config = ConfigDict(extra="forbid")

    response_id: ResponseId
    attempt_id: AttemptId
    item_id: ItemId
    answer: dict[str, Any]
    work_shown: str | None = None
    answered_at: datetime


class CriterionScore(BaseModel):
    """One rubric criterion score and plain-language justification, written by assessment/grader.py."""

    model_config = ConfigDict(extra="forbid")

    criterion_id: SlugId
    points_awarded: Annotated[int, Field(ge=0)]
    max_points: Annotated[int, Field(ge=1)]
    justification: str = Field(min_length=1)


class RemediationTarget(BaseModel):
    """A concrete pointer to the Concept and specific Beat that fixes a missed item, written by assessment/remediation.py."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    beat_id: BeatId | None = None
    reason: str = Field(min_length=1)


class ItemGrade(BaseModel):
    """The deterministic or rubric-graded outcome for one Item in a submitted Attempt, written by assessment/grader.py."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    objective_id: ObjectiveId
    concept_ids: list[ConceptId] = Field(min_length=1)
    correct: bool
    justification: str = Field(min_length=1)
    criterion_scores: list[CriterionScore] = Field(default_factory=list)
    remediation: RemediationTarget | None = None
    role: AssessmentItemRole = "current_lesson"


class ConceptBreakdown(BaseModel):
    """A per-Concept diagnostic work order displayed on the assessment result page, written by assessment/remediation.py."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    status: Literal["solid", "gap"]
    summary: str = Field(min_length=1)
    remediation_beat_ids: list[BeatId] = Field(default_factory=list)


class Attempt(BaseModel):
    """One learner run at a frozen Assessment, resumable until submitted and immutable afterward, written by assessment runtime."""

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
