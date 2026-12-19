"""Strict Pydantic report schemas for Layer A, Layer B (Kimi K3.1 Pro), Calibration, and Telemetry Gates."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from eval.v2_tutor_benchmark.schemas import RubricDimensionId

ScoreValue = Literal[0, 1, 2]


class LayerAFailure(BaseModel):
    """One deterministic Layer A hard-contract violation."""

    model_config = ConfigDict(extra="forbid")

    rule_id: str = Field(min_length=1)
    persona_id: str = Field(min_length=1)
    step_id: str | None = None
    detail: str = Field(min_length=1)


class LayerAReport(BaseModel):
    """Deterministic Layer A pass/fail report (100% pass bar required for Tier 3)."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    checked_personas: int = Field(ge=0)
    check_probes_passed: int = Field(ge=0)
    check_probes_total: int = Field(ge=0)
    failures: list[LayerAFailure] = Field(default_factory=list)


class DimensionRating(BaseModel):
    """Strict 0/1/2 rating with evidence rationale for one Layer B rubric dimension."""

    model_config = ConfigDict(extra="forbid")

    score: ScoreValue
    rationale: str = Field(min_length=5)


class JudgeTranscriptScore(BaseModel):
    """Strict Kimi K3.1 Pro structured output schema (zero dict[str, Any] for NativeOutput strict=True)."""

    model_config = ConfigDict(extra="forbid")

    patience_and_tone: DimensionRating
    plain_english_clarity: DimensionRating
    abstraction_ladder_and_visual_grounding: DimensionRating
    misconception_repair: DimensionRating
    adaptive_pacing_and_concision: DimensionRating
    source_grounding_and_honesty: DimensionRating
    overall_notes: str = Field(min_length=5)

    def scores_by_dimension(self) -> dict[RubricDimensionId, ScoreValue]:
        """Return all 6 explicit rubric scores keyed by canonical dimension ID."""
        return {
            "patience_and_tone": self.patience_and_tone.score,
            "plain_english_clarity": self.plain_english_clarity.score,
            "abstraction_ladder_and_visual_grounding": self.abstraction_ladder_and_visual_grounding.score,
            "misconception_repair": self.misconception_repair.score,
            "adaptive_pacing_and_concision": self.adaptive_pacing_and_concision.score,
            "source_grounding_and_honesty": self.source_grounding_and_honesty.score,
        }


class PersonaJudgeResult(BaseModel):
    """Scored Layer B output for one persona transcript."""

    model_config = ConfigDict(extra="forbid")

    persona_id: str = Field(min_length=1)
    judge_model_id: str = Field(min_length=1)
    judge_provider: str = Field(min_length=1)
    reasoning_effort: str = Field(min_length=1)
    scores: JudgeTranscriptScore
    latency_ms: int = Field(default=0, ge=0)
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)


class LayerBReport(BaseModel):
    """Aggregate Layer B cross-family Kimi K3.1 Pro judge report."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    run_sha256: str = ""
    judge_model_id: str = Field(min_length=1)
    judge_provider: str = Field(min_length=1)
    transcripts_scored: int = Field(ge=0)
    zero_rating_count: int = Field(ge=0)
    overall_mean: float = Field(ge=0.0, le=2.0)
    dimension_means: dict[RubricDimensionId, float] = Field(default_factory=dict)
    failures: list[str] = Field(default_factory=list)
    results: list[PersonaJudgeResult] = Field(default_factory=list)


class OwnerScoreSlot(BaseModel):
    """One blinded owner-hand-scored slot inside the 4-transcript (24-rating) calibration sheet."""

    model_config = ConfigDict(extra="forbid")

    persona_id: str = Field(min_length=1)
    dimension_id: RubricDimensionId
    score: ScoreValue | None = None
    notes: str = ""


class OwnerCalibrationSheet(BaseModel):
    """Blinded owner calibration template/submission bound to one Tier 3 run via run_sha256."""

    model_config = ConfigDict(extra="forbid")

    run_sha256: str = Field(min_length=1)
    rubric_version: str = Field(min_length=1)
    calibration_persona_ids: list[str] = Field(min_length=4, max_length=4)
    slots: list[OwnerScoreSlot] = Field(min_length=24, max_length=24)


class CalibrationVerificationReport(BaseModel):
    """Owner-vs-Kimi calibration agreement report (>=85% exact agreement, 0 false-passes on human 0s)."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    run_sha256: str
    total_ratings: int = Field(ge=0)
    exact_matches: int = Field(ge=0)
    exact_agreement_rate: float = Field(ge=0.0, le=1.0)
    false_passes_on_human_zero: int = Field(ge=0)
    failures: list[str] = Field(default_factory=list)


class TelemetryGateReport(BaseModel):
    """Operational telemetry gate evaluation over persisted model_calls and SSE stream records."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    routine_sample_count: int = Field(ge=0)
    routine_p50_ttft_ms: float | None = None
    routine_p90_ttft_ms: float | None = None
    routine_p90_total_ms: float | None = None
    escalated_sample_count: int = Field(ge=0)
    escalated_p90_ttft_ms: float | None = None
    escalated_p90_total_ms: float | None = None
    turn2plus_sample_count: int = Field(ge=0)
    turn2plus_cache_hit_rate: float | None = None
    turn2plus_input_tokens: int = Field(default=0, ge=0)
    turn2plus_cached_tokens: int = Field(default=0, ge=0)
    unlogged_fallback_count: int = Field(default=0, ge=0)
    total_streamed_turns: int = Field(default=0, ge=0)
    reset_turn_count: int = Field(default=0, ge=0)
    reset_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    usage_limit_breach_count: int = Field(default=0, ge=0)
    failures: list[str] = Field(default_factory=list)
