"""Protocol contracts for embeddings, vector storage, reranking, and retrieval (§7.4)."""

from collections.abc import Sequence
from typing import Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field

from core.domain import Chunk, ConceptId, Hit, Query, SessionId, SourceKind, TrackId

PUBLIC_RETRIEVAL_ERROR_MESSAGE = "Course reference search is temporarily unavailable. Please try again."


class RetrievalBackendError(RuntimeError):
    """Raised when the configured embedding, vector store, or reranker backend fails at runtime."""


class VectorRecord(BaseModel):
    """A domain chunk paired with its dense embedding vector for vector store upsert."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk
    vector: list[float] = Field(min_length=1)


class ScoredRecord(BaseModel):
    """A candidate chunk and similarity score returned from Stage 1 vector recall."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk
    score: float


@runtime_checkable
class EmbeddingPort(Protocol):
    """Produces dense normalized embedding vectors for corpus chunks and user queries."""

    @property
    def dimension(self) -> int: ...

    @property
    def model_id(self) -> str: ...

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


@runtime_checkable
class VectorStorePort(Protocol):
    """Stores and queries chunk vectors with mandatory concept and difficulty metadata filters."""

    @property
    def store_id(self) -> str: ...

    def upsert(self, records: Sequence[VectorRecord]) -> int: ...

    def query(
        self,
        vector: Sequence[float],
        *,
        concepts: Sequence[ConceptId] = (),
        session_ids: Sequence[SessionId] | None = None,
        tracks: Sequence[TrackId] | None = None,
        max_difficulty: int | None = None,
        source_kinds: Sequence[SourceKind] | None = None,
        top_k: int = 20,
    ) -> list[ScoredRecord]: ...

    def count(self) -> int: ...

    def clear(self) -> None: ...


@runtime_checkable
class RerankerPort(Protocol):
    """Re-scores Stage 1 vector recall hits to produce final Stage 2 ranked hits."""

    @property
    def model_id(self) -> str: ...

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]: ...


@runtime_checkable
class RetrievalPort(Protocol):
    """High-level concept-filtered retrieval interface consumed by the tutor and item generator (§7.4)."""

    def search(self, q: Query) -> list[Hit]: ...
