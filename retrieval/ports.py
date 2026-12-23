"""Protocol contracts for embeddings, vector storage, reranking, and retrieval."""

from collections.abc import Sequence
from typing import Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain import Chunk, ChunkId, ConceptId, Hit, Query, SessionId, SourceKind, TrackId

PUBLIC_RETRIEVAL_ERROR_MESSAGE = "Course reference search is temporarily unavailable. Please try again."


class RetrievalBackendError(RuntimeError):
    """Raised when the configured embedding, vector store, or reranker backend fails at runtime."""


class SparseVector(BaseModel):
    """Sparse lexical term-weight vector for native dense+sparse hybrid vector search."""

    model_config = ConfigDict(extra="forbid")

    indices: list[int] = Field(default_factory=list)
    values: list[float] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_same_length(self) -> "SparseVector":
        if len(self.indices) != len(self.values):
            raise ValueError(
                f"SparseVector indices and values must have equal length ({len(self.indices)} != {len(self.values)})."
            )
        return self


class VectorRecord(BaseModel):
    """A domain chunk paired with its dense (and optional sparse) embedding vector for vector store upsert."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk
    vector: list[float] = Field(min_length=1)
    sparse_vector: SparseVector | None = None


class ScoredRecord(BaseModel):
    """A candidate chunk and similarity score returned from Stage 1 vector recall."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk
    score: float


class StoredPassage(BaseModel):
    """What a hosted index holds for one passage. `chunk` is None when its metadata cannot be read."""

    model_config = ConfigDict(extra="forbid")

    chunk: Chunk | None
    fingerprint: str | None = None
    vector: list[float] = Field(default_factory=list)
    sparse_vector: SparseVector | None = None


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
class SparseEmbeddingPort(Protocol):
    """Produces sparse lexical embedding vectors for hybrid dense+sparse retrieval."""

    @property
    def model_id(self) -> str: ...

    def embed_sparse_texts(self, texts: Sequence[str]) -> list[SparseVector]: ...

    def embed_sparse_query(self, text: str) -> SparseVector: ...


@runtime_checkable
class VectorStorePort(Protocol):
    """Stores and queries chunk vectors with mandatory concept/session/track and difficulty metadata filters."""

    @property
    def store_id(self) -> str: ...

    def upsert(self, records: Sequence[VectorRecord]) -> int: ...

    def query(
        self,
        vector: Sequence[float],
        *,
        sparse_vector: SparseVector | None = None,
        concepts: Sequence[ConceptId] = (),
        session_ids: Sequence[SessionId] | None = None,
        tracks: Sequence[TrackId] | None = None,
        max_difficulty: int | None = None,
        source_kinds: Sequence[SourceKind] | None = None,
        exclude_source_kinds: Sequence[SourceKind] | None = None,
        preview_only: bool = False,
        alpha: float = 0.7,
        top_k: int = 20,
    ) -> list[ScoredRecord]: ...

    def count(self) -> int: ...

    def clear(self) -> None: ...


@runtime_checkable
class SyncStorePort(Protocol):
    """A vector store that can be updated passage by passage instead of being cleared and refilled."""

    def list_ids(self) -> list[ChunkId]: ...

    def fetch(self, ids: Sequence[ChunkId]) -> dict[ChunkId, StoredPassage]: ...

    def upsert_fingerprinted(self, records: Sequence[tuple[VectorRecord, str]]) -> int: ...

    def delete_ids(self, ids: Sequence[ChunkId]) -> None: ...


@runtime_checkable
class RerankerPort(Protocol):
    """Re-scores Stage 1 vector recall hits to produce final Stage 2 ranked hits."""

    @property
    def model_id(self) -> str: ...

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]: ...


@runtime_checkable
class RetrievalPort(Protocol):
    """High-level concept-filtered retrieval interface, and the only one the tutor and the labs know."""

    def search(self, q: Query) -> list[Hit]: ...
