"""Retrieval, citation, and observability call-log domain models."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from core.domain.ids import ChunkId, ConceptId, ModuleId, SessionId, SlugId, TrackId

SourceKind = Literal["lecture", "slide", "sheet", "post"]


class SourceRef(BaseModel):
    """A human-resolvable citation to a slide, lecture timestamp, sheet range, or post, written by retrieval."""

    model_config = ConfigDict(extra="forbid")

    chunk_id: ChunkId
    source_id: SlugId
    source_kind: SourceKind
    locator: str = Field(min_length=1)
    title: str = Field(min_length=1)


class Chunk(BaseModel):
    """An indexed teaching excerpt with concept tags and difficulty metadata, written by the ingestion pipeline."""

    model_config = ConfigDict(extra="forbid")

    chunk_id: ChunkId
    source_id: SlugId
    source_kind: SourceKind
    track_id: TrackId
    module_id: ModuleId
    session_id: SessionId | None = None
    concept_ids: list[ConceptId] = Field(min_length=1)
    locator: str = Field(min_length=1)
    prerequisites: list[ConceptId] = Field(default_factory=list)
    difficulty: Annotated[int, Field(ge=1, le=5)]
    text: str = Field(min_length=1)
    text_for_embedding: str = Field(min_length=1)


class Query(BaseModel):
    """A concept- or session-filtered retrieval request bounded by learner difficulty, written by the tutor or generator."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1)
    concepts: list[ConceptId] = Field(default_factory=list)
    session_ids: list[SessionId] | None = None
    tracks: list[TrackId] | None = None
    max_difficulty: Annotated[int, Field(ge=1, le=5)] | None = None
    k: Annotated[int, Field(ge=1, le=50)] = 5
    source_kinds: list[SourceKind] | None = None

    @field_validator("text")
    @classmethod
    def validate_text_non_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Query text must contain at least one non-whitespace character")
        return stripped

    @model_validator(mode="after")
    def validate_filter_present(self) -> "Query":
        if not self.concepts and not self.session_ids and not self.tracks:
            raise ValueError("Query must specify at least one of concepts, session_ids, or tracks")
        return self


class Hit(BaseModel):
    """A scored chunk returned from either recall or rerank retrieval stages, written by the retrieval service."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk
    score: float
    stage: Literal["recall", "rerank"]


class ModelCallRecord(BaseModel):
    """A logged LLM invocation capturing prompt version, tokens, latency, and validation health, written by model adapters."""

    model_config = ConfigDict(extra="forbid")

    call_id: SlugId
    call_site: str = Field(min_length=1)
    model_id: str = Field(min_length=1)
    prompt_version: str = Field(min_length=1)
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    latency_ms: int = Field(ge=0)
    first_attempt_valid: bool
    error: str | None = None
    session_id: SessionId | None = None
    created_at: datetime


class RetrievalCallRecord(BaseModel):
    """A logged retrieval query showing filters, candidate count, and final hits, written by the retrieval service."""

    model_config = ConfigDict(extra="forbid")

    call_id: SlugId
    query_text: str = Field(min_length=1)
    concept_filters: list[ConceptId] = Field(default_factory=list)
    track_filters: list[TrackId] = Field(default_factory=list)
    max_difficulty: Annotated[int, Field(ge=1, le=5)] | None = None
    candidate_count: int = Field(ge=0)
    hit_chunk_ids: list[ChunkId] = Field(default_factory=list)
    top_score: float | None = None
    latency_ms: int = Field(ge=0)
    session_id: SessionId | None = None
    created_at: datetime
