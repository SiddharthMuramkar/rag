"""Pydantic contracts for the two-tier retrieval evaluation harness (§7.7)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from core.domain import ChunkId, ConceptId, SessionId, SourceKind, TrackId

EvalTier = Literal["expert", "beginner_regression", "beginner_unseen"]


class EvalCase(BaseModel):
    """One benchmark question with runtime scope filters, difficulty ceiling, and expected chunks."""

    model_config = ConfigDict(extra="forbid")

    case_id: str = Field(min_length=1)
    tier: EvalTier = "expert"
    category: str = ""
    query: str = Field(min_length=1)
    concepts: list[ConceptId] = Field(default_factory=list)
    session_ids: list[SessionId] | None = None
    tracks: list[TrackId] | None = None
    widen_tracks: list[TrackId] | None = None
    widen_concepts: list[ConceptId] | None = None
    max_difficulty: int | None = Field(default=None, ge=1, le=5)
    source_kinds: list[SourceKind] | None = None
    preview_only: bool = False
    out_of_corpus: bool = False
    expect_exhibit: bool = False
    is_class_1: bool = False
    k: int = Field(default=5, ge=1, le=20)
    expected_chunk_ids: list[ChunkId] = Field(default_factory=list)
    notes: str = ""

    @field_validator("tier", mode="before")
    @classmethod
    def _normalize_legacy_tier(cls, value: object) -> object:
        return "beginner_regression" if value == "beginner" else value

    @model_validator(mode="after")
    def _validate_expected(self) -> EvalCase:
        if not self.out_of_corpus and not self.expected_chunk_ids:
            raise ValueError(f"EvalCase {self.case_id} must set expected_chunk_ids unless out_of_corpus=True")
        return self


class EvalCaseResult(BaseModel):
    """Per-query benchmark result including cascade tier, scores, filter precision, and leak checks."""

    model_config = ConfigDict(extra="forbid")

    case_id: str
    tier: EvalTier = "expert"
    category: str = ""
    query: str
    out_of_corpus: bool = False
    preview_only: bool = False
    expect_exhibit: bool = False
    is_class_1: bool = False
    hit_expected: bool
    reciprocal_rank: float
    returned_chunk_ids: list[ChunkId]
    returned_scores: list[float] = Field(default_factory=list)
    top_score: float | None
    top_rerank_score: float | None = None
    lesson_top_score: float | None = None
    cascade_tier: str = "direct"
    llm_rewrite_used: bool = False
    llm_rewrite_ms: int = 0
    concept_filter_precision: float
    difficulty_compliant: bool
    postclass_leak: bool = False
    lab_guide_leak: bool = False
    lab_library_leak: bool = False
    exhibit_top3_hit: bool = False


class EvalReport(BaseModel):
    """Aggregate benchmark report emitted by `uv run python -m retrieval.cli eval`."""

    model_config = ConfigDict(extra="forbid")

    total_cases: int
    in_corpus_cases: int = 0
    negative_cases: int = 0
    recall_at_k: float
    expert_cases: int = 0
    expert_recall_at_k: float = 0.0
    expert_mrr: float = 0.0
    beginner_regression_cases: int = 0
    beginner_regression_recall_at_k: float = 0.0
    beginner_regression_mrr: float = 0.0
    beginner_unseen_cases: int = 0
    beginner_unseen_recall_at_k: float = 0.0
    beginner_unseen_mrr: float = 0.0
    class1_unseen_cases: int = 0
    class1_unseen_recall_at_k: float = 0.0
    beginner_cases: int = 0
    beginner_recall_at_k: float = 0.0
    mrr: float
    concept_filter_precision: float
    difficulty_compliance: float
    negative_rejection_rate: float = 1.0
    zero_hit_rate: float = 0.0
    postclass_leaks: int = 0
    lab_guide_leaks: int = 0
    lab_library_leaks: int = 0
    exhibit_cases: int = 0
    exhibit_top3_hit_rate: float = 1.0
    routine_llm_rewrite_rate: float = 0.0
    tangent_llm_rewrite_rate: float = 0.0
    llm_rewrite_p95_ms: float = 0.0
    cases: list[EvalCaseResult]
