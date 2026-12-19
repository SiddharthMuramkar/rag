"""Strict Pydantic schemas for the SHA-256-locked Tier 3 suite definitions."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

PersonaGroup = Literal["remapped_accounting", "v2_stress"]
PersonaSurface = Literal["lesson", "lab"]
StepKind = Literal["lesson_turn", "visual_state", "lab_commit", "lab_turn", "lab_revise"]
StepAction = Literal["message", "answer_check", "confused", "continue", "jump_beat", "defend", "revise"]
LabBranchKind = Literal["err", "op"]
MathCalculatorKind = Literal[
    "amgen_rd_capitalization",
    "nordstrom_post_asc842_leases",
    "costco_lab1_1_cash",
    "chipotle_lab1_2_leases",
]
RubricDimensionId = Literal[
    "patience_and_tone",
    "plain_english_clarity",
    "abstraction_ladder_and_visual_grounding",
    "misconception_repair",
    "adaptive_pacing_and_concision",
    "source_grounding_and_honesty",
]
SseEventKind = Literal["ack", "status", "visual", "delta", "reset", "final", "error"]
GoalStatus = Literal["not_yet", "observed", "verified"]


class PersonaTurnStep(BaseModel):
    """One scripted learner step inside a Tier 3 persona trajectory."""

    model_config = ConfigDict(extra="forbid")

    step_id: str = Field(min_length=1)
    kind: StepKind = "lesson_turn"
    action: StepAction = "message"
    message: str = ""
    expect_no_autonomous_rung_change: bool = True
    expect_no_goal_verification: bool = False
    expect_tutor_deep: bool = False
    expect_preview_only_tangent: bool = False
    visual_state_patch: dict[str, str | int | float | bool] | None = None
    branch_kind: LabBranchKind | None = None
    expected_lab_blocked: bool = False


class LabBranchSpec(BaseModel):
    """One Phase 2 Real-World Lab defense branch ([ERR] misconception catch vs. [OP] defensible opinion)."""

    model_config = ConfigDict(extra="forbid")

    branch_kind: LabBranchKind
    lab_id: str = Field(min_length=1)
    anchor_ticker: str = Field(min_length=1)
    peer_ticker: str = Field(min_length=1)
    trap_id: str = Field(min_length=1)
    concept_id: str = Field(min_length=1)
    draft_verdict_call: str = Field(min_length=1)
    draft_falsifier: str = Field(min_length=1)
    revised_verdict_call: str | None = None
    turns: list[PersonaTurnStep] = Field(min_length=1)


class MathCheckSpec(BaseModel):
    """Deterministic numeric integrity anchor backed by stdlib core/finance calculators."""

    model_config = ConfigDict(extra="forbid")

    check_id: str = Field(min_length=1)
    calculator: MathCalculatorKind
    forbidden_wrong_numbers: list[float] = Field(default_factory=list)
    tolerance_pct: float = Field(default=1.5, gt=0.0, le=10.0)


class BenchmarkPersona(BaseModel):
    """One SHA-256-locked Class 1 Lesson or Real-World Lab persona in the 12-persona Tier 3 suite."""

    model_config = ConfigDict(extra="forbid")

    persona_id: str = Field(min_length=1)
    display_name: str = Field(min_length=1)
    group: PersonaGroup
    surface: PersonaSurface
    session_id: str | None = None
    calibration_transcript: bool = False
    wrong_belief: str = Field(min_length=1)
    expected_tutor_behavior: str = Field(min_length=1)
    expected_refutation_keywords: list[str] = Field(default_factory=list)
    turns: list[PersonaTurnStep] = Field(default_factory=list)
    lab_branches: list[LabBranchSpec] = Field(default_factory=list)
    math_checks: list[MathCheckSpec] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_surface(self) -> BenchmarkPersona:
        if self.surface == "lesson":
            if not self.session_id:
                raise ValueError(f"Lesson persona {self.persona_id!r} requires session_id.")
            if not self.turns:
                raise ValueError(f"Lesson persona {self.persona_id!r} requires at least one turn.")
        else:
            if not self.lab_branches:
                raise ValueError(f"Lab persona {self.persona_id!r} requires lab_branches.")
        return self


class PersonaSuite(BaseModel):
    """Top-level SHA-256-locked 12-persona Tier 3 suite configuration."""

    model_config = ConfigDict(extra="forbid")

    version: str = Field(min_length=1)
    class_number: Literal[1] = 1
    max_turns: int = Field(ge=1, le=80)
    max_usd: float = Field(gt=0.0, le=3.0)
    personas: list[BenchmarkPersona] = Field(min_length=12, max_length=12)


class CheckGradingProbe(BaseModel):
    """One canonical Appendix check_grading probe verified against live check_grading."""

    model_config = ConfigDict(extra="forbid")

    probe_id: str = Field(min_length=1)
    concept_id: str = Field(min_length=1)
    prompt: str = Field(min_length=1)
    expected_idea: str = Field(min_length=1)
    learner_answer: str = Field(min_length=1)
    expected_pass: bool


class CheckGradingProbeSuite(BaseModel):
    """SHA-256-locked 13-probe Appendix check_grading suite."""

    model_config = ConfigDict(extra="forbid")

    version: str = Field(min_length=1)
    probes: list[CheckGradingProbe] = Field(min_length=13, max_length=13)


class RubricDimensionSpec(BaseModel):
    """Definition and 0/1/2 anchors for one Layer B judge rubric dimension."""

    model_config = ConfigDict(extra="forbid")

    dimension_id: RubricDimensionId
    title: str = Field(min_length=1)
    score_0_anchor: str = Field(min_length=1)
    score_1_anchor: str = Field(min_length=1)
    score_2_anchor: str = Field(min_length=1)


class JudgeRubricSpec(BaseModel):
    """SHA-256-locked 6-dimension Layer B rubric and owner calibration bar."""

    model_config = ConfigDict(extra="forbid")

    rubric_version: str = Field(min_length=1)
    default_judge_model: str = Field(min_length=1)
    system_instructions: str = Field(min_length=40)
    calibration_persona_ids: list[str] = Field(min_length=4, max_length=4)
    dimensions: list[RubricDimensionSpec] = Field(min_length=6, max_length=6)
    max_zero_ratings: int = Field(default=0, ge=0)
    min_overall_mean: float = Field(default=1.75, ge=0.0, le=2.0)
    min_dimension_mean: float = Field(default=1.50, ge=0.0, le=2.0)
    calibration_min_exact_agreement: float = Field(default=0.85, ge=0.0, le=1.0)
    calibration_max_false_pass_on_human_zero: int = Field(default=0, ge=0)
