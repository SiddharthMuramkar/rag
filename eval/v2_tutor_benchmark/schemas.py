"""Strict Pydantic schemas for Tier 3 SSE run traces, telemetry snapshots, and bundle output."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from eval.v2_tutor_benchmark.suite_schemas import (
    BenchmarkPersona,
    CheckGradingProbe,
    CheckGradingProbeSuite,
    GoalStatus,
    JudgeRubricSpec,
    LabBranchKind,
    LabBranchSpec,
    MathCalculatorKind,
    MathCheckSpec,
    PersonaGroup,
    PersonaSuite,
    PersonaSurface,
    PersonaTurnStep,
    RubricDimensionId,
    RubricDimensionSpec,
    SseEventKind,
    StepAction,
    StepKind,
)

__all__ = [
    "BenchmarkPersona",
    "CheckGradingProbe",
    "CheckGradingProbeSuite",
    "CheckProbeOutcome",
    "GoalStatus",
    "JudgeRubricSpec",
    "LabBranchKind",
    "LabBranchSpec",
    "MathCalculatorKind",
    "MathCheckSpec",
    "MisconceptionSnapshot",
    "PersonaGroup",
    "PersonaRunRecord",
    "PersonaSuite",
    "PersonaSurface",
    "PersonaTurnStep",
    "RetrievalCallSnapshot",
    "RubricDimensionId",
    "RubricDimensionSpec",
    "SseEventKind",
    "SseFrameRecord",
    "StepAction",
    "StepKind",
    "StreamedTurnRecord",
    "TelemetryCallSnapshot",
    "Tier3RunBundle",
]


class SseFrameRecord(BaseModel):
    """One parsed Server-Sent Event frame captured during a streamed turn."""

    model_config = ConfigDict(extra="forbid")

    event: SseEventKind
    elapsed_ms: int = Field(ge=0)
    status_message: str | None = None
    reset_reason: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    visual_macro_or_widget: str | None = None
    paragraph_count: int = Field(default=0, ge=0)


class StreamedTurnRecord(BaseModel):
    """Observed SSE timing, prose, visual, and state delta for one benchmark turn."""

    model_config = ConfigDict(extra="forbid")

    step_id: str = Field(min_length=1)
    kind: StepKind = "lesson_turn"
    action: StepAction = "message"
    branch_kind: LabBranchKind | None = None
    endpoint: str = Field(min_length=1)
    http_status: int = Field(ge=100, le=599)
    learner_message: str = ""
    tutor_paragraphs: list[str] = Field(default_factory=list)
    status_messages: list[str] = Field(default_factory=list)
    visual_summaries: list[str] = Field(default_factory=list)
    cited_titles: list[str] = Field(default_factory=list)
    frames: list[SseFrameRecord] = Field(default_factory=list)
    ttft_ms: int | None = Field(default=None, ge=0)
    total_latency_ms: int = Field(default=0, ge=0)
    reset_count: int = Field(default=0, ge=0)
    visual_before_delta: bool | None = None
    active_rung_before: int | None = Field(default=None, ge=1, le=3)
    active_rung_after: int | None = Field(default=None, ge=1, le=3)
    goal_evidence_before: dict[str, GoalStatus] = Field(default_factory=dict)
    goal_evidence_after: dict[str, GoalStatus] = Field(default_factory=dict)
    assessment_attempts_delta: int = Field(default=0, ge=0)
    call_site: str | None = None
    reasoning_effort: str | None = None
    lab_status_after: str | None = None
    decision_brief_saved: bool = False
    error: str | None = None


class TelemetryCallSnapshot(BaseModel):
    """Persisted model_calls snapshot enriched with stream-order turn index for turn-2+ cache analysis."""

    model_config = ConfigDict(extra="forbid")

    call_id: str = Field(min_length=1)
    persona_id: str | None = None
    session_id: str | None = None
    turn_number_in_session: int = Field(default=1, ge=1)
    call_site: str = Field(min_length=1)
    provider: str | None = None
    model_id: str = Field(min_length=1)
    expected_primary_model_id: str | None = None
    reasoning_effort: str | None = None
    input_tokens: int = Field(default=0, ge=0)
    cached_input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    ttft_ms: int | None = Field(default=None, ge=0)
    latency_ms: int = Field(default=0, ge=0)
    first_attempt_valid: bool = True
    fallback_used: bool = False
    error: str | None = None
    created_at: datetime | None = None


class RetrievalCallSnapshot(BaseModel):
    """Persisted retrieval_calls snapshot recorded for one persona."""

    model_config = ConfigDict(extra="forbid")

    call_id: str = Field(min_length=1)
    persona_id: str
    query_text: str
    preview_only: bool = False
    hit_count: int = Field(default=0, ge=0)
    max_difficulty: int | None = None
    session_id: str | None = None


class MisconceptionSnapshot(BaseModel):
    """Persisted misconception_ledger row captured for Layer A verification."""

    model_config = ConfigDict(extra="forbid")

    misconception_id: str
    concept_id: str
    source_kind: str
    source_id: str
    summary: str
    state: Literal["active", "reviewed", "resolved"]


class CheckProbeOutcome(BaseModel):
    """Result of executing one canonical Appendix check_grading probe."""

    model_config = ConfigDict(extra="forbid")

    probe_id: str
    expected_pass: bool
    actual_pass: bool
    passed: bool
    reason: str = ""
    latency_ms: int = Field(default=0, ge=0)


class PersonaRunRecord(BaseModel):
    """Complete captured transcript, state transitions, and persisted rows for one Tier 3 persona."""

    model_config = ConfigDict(extra="forbid")

    persona_id: str
    display_name: str
    group: PersonaGroup
    surface: PersonaSurface
    session_id: str | None = None
    calibration_transcript: bool = False
    turns: list[StreamedTurnRecord] = Field(default_factory=list)
    model_calls: list[TelemetryCallSnapshot] = Field(default_factory=list)
    retrieval_calls: list[RetrievalCallSnapshot] = Field(default_factory=list)
    misconceptions: list[MisconceptionSnapshot] = Field(default_factory=list)
    lab_err_blocked_until_revised: bool | None = None
    lab_op_stress_turns: int | None = None
    lab_op_brief_accepted: bool | None = None
    endpoint_available: bool = True


class Tier3RunBundle(BaseModel):
    """Complete serialized output of one Tier 3 benchmark execution, bound by run_sha256."""

    model_config = ConfigDict(extra="forbid")

    suite_version: str
    manifest_hashes: dict[str, str]
    mode: Literal["offline", "live"]
    provider: str
    tutor_model_id: str
    started_at: datetime
    turns_used: int = Field(ge=0)
    estimated_usd: float = Field(ge=0.0)
    personas: list[PersonaRunRecord] = Field(default_factory=list)
    check_probes: list[CheckProbeOutcome] = Field(default_factory=list)
    model_calls: list[TelemetryCallSnapshot] = Field(default_factory=list)
    run_sha256: str = Field(default="")
