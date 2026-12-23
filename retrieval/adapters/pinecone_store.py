"""Pinecone hybrid vector store and SDK client — ONLY module allowed to import `pinecone`."""

from __future__ import annotations

import os
from collections.abc import Sequence
from functools import lru_cache
from typing import TYPE_CHECKING, Any

from core.domain import ChunkId, ConceptId, SessionId, SourceKind, TrackId
from retrieval.adapters.pinecone_codec import (
    build_pinecone_filter,
    build_upsert_vector,
    hybrid_score_norm,
    parse_listed_ids,
    parse_query_matches,
    parse_stored_vector,
)
from retrieval.adapters.pinecone_codec import (
    chunk_to_metadata as _chunk_to_metadata,
)
from retrieval.adapters.pinecone_codec import (
    metadata_to_chunk as _metadata_to_chunk,
)
from retrieval.adapters.pinecone_connection import Lazy, PineconeAccess
from retrieval.adapters.pinecone_inference import PineconeEmbeddings, PineconeReranker, PineconeSparseEmbeddings
from retrieval.ports import RetrievalBackendError, ScoredRecord, SparseVector, StoredPassage, VectorRecord

if TYPE_CHECKING:
    from pinecone import Pinecone

__all__ = [
    "PineconeEmbeddings",
    "PineconeReranker",
    "PineconeSparseEmbeddings",
    "PineconeVectorStore",
    "_chunk_to_metadata",
    "_metadata_to_chunk",
    "build_pinecone_filter",
]


@lru_cache(maxsize=4)
def shared_client(access: PineconeAccess) -> Pinecone:
    """Create one SDK client per setting, so embedding, query, and rerank share warm connections."""
    from pinecone import Pinecone, RetryConfig

    return Pinecone(
        api_key=access.api_key,
        timeout=access.timeout_s,
        retry_config=RetryConfig(max_retries=access.max_retries),
    )


class PineconeVectorStore:
    """VectorStorePort backed by Pinecone serverless indexes (dense or native hybrid dotproduct)."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        index_name: str | None = None,
        namespace: str = "diversified",
        batch_size: int = 40,
        index: Any | None = None,
        ingest: bool = False,
    ) -> None:
        self._namespace = namespace
        self._batch_size = batch_size
        self._index_name: str = (
            index_name or os.getenv("PINECONE_INDEX") or os.getenv("PINECONE_INDEX_NAME") or "diversified"
        )
        access = (
            None if index is not None else PineconeAccess.resolve(api_key, label="PineconeVectorStore", ingest=ingest)
        )
        self._connection = Lazy(lambda: self._connect(access), ready=index)

    def _connect(self, access: PineconeAccess | None) -> Any:
        """Open the index. With PINECONE_INDEX_HOST set, this skips the lookup call to api.pinecone.io."""
        assert access is not None
        host = os.getenv("PINECONE_INDEX_HOST", "").strip()
        client = shared_client(access)
        return client.index(host=host) if host else client.index(name=self._index_name)

    @property
    def _index(self) -> Any:
        return self._connection.get()

    @property
    def store_id(self) -> str:
        return f"pinecone:{self._index_name}:{self._namespace}"

    def upsert(self, records: Sequence[VectorRecord]) -> int:
        return self._upsert([build_upsert_vector(record) for record in records])

    def upsert_fingerprinted(self, records: Sequence[tuple[VectorRecord, str]]) -> int:
        """Write passages together with the fingerprint of the text and models behind their vectors."""
        return self._upsert([build_upsert_vector(record, fingerprint) for record, fingerprint in records])

    def _upsert(self, vectors: list[dict[str, Any]]) -> int:
        for start in range(0, len(vectors), self._batch_size):
            self._index.upsert(vectors=vectors[start : start + self._batch_size], namespace=self._namespace)
        return len(vectors)

    def list_ids(self) -> list[ChunkId]:
        """List every stored passage id; reads no vectors and spends no embedding tokens."""
        return [cid for page in self._index.list(namespace=self._namespace) for cid in parse_listed_ids(page)]

    def fetch(self, ids: Sequence[ChunkId]) -> dict[ChunkId, StoredPassage]:
        """Read stored passages with their vectors and fingerprints."""
        response = self._index.fetch(ids=list(ids), namespace=self._namespace)
        vectors = response.get("vectors", {}) if isinstance(response, dict) else response.vectors
        return {cid: parse_stored_vector(vector) for cid, vector in vectors.items()}

    def delete_ids(self, ids: Sequence[ChunkId]) -> None:
        if ids:
            self._index.delete(ids=list(ids), namespace=self._namespace)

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
    ) -> list[ScoredRecord]:
        pc_filter = build_pinecone_filter(
            concepts=concepts,
            session_ids=session_ids,
            tracks=tracks,
            max_difficulty=max_difficulty,
            source_kinds=source_kinds,
            exclude_source_kinds=exclude_source_kinds,
            preview_only=preview_only,
        )
        scaled_dense, scaled_sparse = hybrid_score_norm(vector, sparse_vector, alpha=alpha)
        kwargs: dict[str, Any] = {
            "vector": scaled_dense,
            "top_k": top_k,
            "namespace": self._namespace,
            "include_metadata": True,
        }
        if scaled_sparse is not None:
            kwargs["sparse_vector"] = scaled_sparse
        if pc_filter is not None:
            kwargs["filter"] = pc_filter
        response = self._index.query(**kwargs)
        return parse_query_matches(response)

    def count(self) -> int:
        try:
            stats = self._index.describe_index_stats()
        except Exception as exc:
            raise RetrievalBackendError(
                "Course reference search is temporarily unavailable. Please try again."
            ) from exc
        namespaces = stats.get("namespaces", {}) if isinstance(stats, dict) else getattr(stats, "namespaces", {})
        ns_info = namespaces.get(self._namespace, {}) if isinstance(namespaces, dict) else {}
        if isinstance(ns_info, dict):
            return int(ns_info.get("vector_count", 0))
        return int(getattr(ns_info, "vector_count", 0))

    def clear(self) -> None:
        if self.count() == 0:
            return
        from pinecone.exceptions import NotFoundException

        try:
            self._index.delete(delete_all=True, namespace=self._namespace)
        except NotFoundException:
            return
