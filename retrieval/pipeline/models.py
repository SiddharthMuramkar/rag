"""Typed intermediate artifact contracts for the 5-stage ingestion pipeline (§7.2)."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ChunkId, ConceptId, ModuleId, PedagogicalRung, SessionId, SlugId, SourceKind, TrackId


class PipelineDropError(RuntimeError):
    """Raised when a pipeline stage silently drops input material without explicit accounting."""


class SkippedItem(BaseModel):
    """An explicitly accounted source or segment excluded for a documented reason."""

    model_config = ConfigDict(extra="forbid")

    item_ref: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class AcquiredDocument(BaseModel):
    """Stage 1 output: normalized raw document retaining slide/timestamp/sheet structure."""

    model_config = ConfigDict(extra="forbid")

    source_id: SlugId
    source_path: str = Field(min_length=1)
    source_kind: SourceKind
    track_id: TrackId
    module_id: ModuleId
    session_id: SessionId | None = None
    session_ids: list[SessionId] = Field(default_factory=list)
    default_concept_ids: list[ConceptId] = Field(default_factory=list)
    pedagogical_rung: PedagogicalRung = "mechanics"
    guide_format: Literal["webcast", "pdf"] | None = None
    title: str = Field(min_length=1)
    raw_text: str = Field(min_length=1)
    duration_seconds: int | None = None
    video_id: str | None = None
    sheet_entries: list[dict[str, Any]] | None = None


class RawSegment(BaseModel):
    """Stage 2 output: semantically coherent unit bounded by slide, topic, or sheet range."""

    model_config = ConfigDict(extra="forbid")

    chunk_id: ChunkId
    source_id: SlugId
    source_kind: SourceKind
    track_id: TrackId
    module_id: ModuleId
    session_id: SessionId | None = None
    session_ids: list[SessionId] = Field(default_factory=list)
    default_concept_ids: list[ConceptId] = Field(default_factory=list)
    pedagogical_rung: PedagogicalRung = "mechanics"
    title: str = Field(min_length=1)
    locator: str = Field(min_length=1)
    text: str = Field(min_length=1)


class StageReport(BaseModel):
    """Per-stage count accounting logged and persisted alongside every pipeline artifact."""

    model_config = ConfigDict(extra="forbid")

    stage: str = Field(min_length=1)
    in_count: int = Field(ge=0)
    out_count: int = Field(ge=0)
    skipped_count: int = Field(ge=0)
    skipped: list[SkippedItem] = Field(default_factory=list)
    artifact_path: str = Field(min_length=1)


class PipelineResult(BaseModel):
    """Summary returned after running all 5 idempotent ingestion stages."""

    model_config = ConfigDict(extra="forbid")

    stages: list[StageReport]
    concept_tags_path: str = Field(min_length=1)
    total_chunks: int = Field(ge=0)
    unique_concepts_covered: int = Field(ge=0)
