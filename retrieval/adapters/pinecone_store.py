"""Pinecone embeddings, hybrid vector store, & reranker — ONLY module allowed to import `pinecone` (§7.4)."""

import os
from collections.abc import Sequence
from typing import Any

from pinecone import Pinecone
from pinecone.exceptions import NotFoundException

from core.domain import ConceptId, Hit, SessionId, SourceKind, TrackId
from retrieval.adapters.pinecone_codec import (
    build_pinecone_filter,
    build_upsert_vector,
    format_rerank_document,
    hybrid_score_norm,
    parse_query_matches,
    parse_rerank_rows,
    parse_sparse_embedding,
)
from retrieval.adapters.pinecone_codec import (
    chunk_to_metadata as _chunk_to_metadata,
)
from retrieval.adapters.pinecone_codec import (
    metadata_to_chunk as _metadata_to_chunk,
)
from retrieval.ports import RetrievalBackendError, ScoredRecord, SparseVector, VectorRecord

__all__ = [
    "PineconeEmbeddings",
    "PineconeReranker",
    "PineconeSparseEmbeddings",
    "PineconeVectorStore",
    "_chunk_to_metadata",
    "_metadata_to_chunk",
    "build_pinecone_filter",
]


def _build_client(api_key: str | None, *, label: str) -> Pinecone:
    key = (os.getenv("PINECONE_API_KEY", "") if api_key is None else api_key).strip()
    if not key:
        raise RuntimeError(f"PINECONE_API_KEY is required for {label}")
    return Pinecone(api_key=key)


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
    ) -> None:
        self._namespace = namespace
        self._batch_size = batch_size
        self._index_name: str = (
            index_name
            or os.getenv("PINECONE_INDEX")
            or os.getenv("PINECONE_INDEX_NAME")
            or "diversified"
        )
        if index is not None:
            self._index = index
        else:
            client = _build_client(api_key, label="PineconeVectorStore")
            self._index = client.Index(self._index_name)

    @property
    def store_id(self) -> str:
        return f"pinecone:{self._index_name}:{self._namespace}"

    def upsert(self, records: Sequence[VectorRecord]) -> int:
        if not records:
            return 0
        written = 0
        for start in range(0, len(records), self._batch_size):
            batch = records[start : start + self._batch_size]
            vectors = [build_upsert_vector(rec) for rec in batch]
            self._index.upsert(vectors=vectors, namespace=self._namespace)
            written += len(batch)
        return written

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
        try:
            self._index.delete(delete_all=True, namespace=self._namespace)
        except NotFoundException:
            return


_MAX_RERANK_DOCUMENTS = 100


class PineconeReranker:
    """RerankerPort backed by Pinecone hosted inference rerank models with context-enriched docs."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str = "bge-reranker-v2-m3",
        client: Any | None = None,
    ) -> None:
        self._model = model
        self._client = client if client is not None else _build_client(api_key, label="PineconeReranker")

    @property
    def model_id(self) -> str:
        return f"pinecone:{self._model}"

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        if not candidates or top_k <= 0 or not query.strip():
            return []
        docs = [{"id": hit.chunk.chunk_id, "text": format_rerank_document(hit.chunk)} for hit in candidates]
        by_id = {hit.chunk.chunk_id: hit.chunk for hit in candidates}
        reranked: list[Hit] = []
        for start in range(0, len(docs), _MAX_RERANK_DOCUMENTS):
            batch = docs[start : start + _MAX_RERANK_DOCUMENTS]
            result = self._client.inference.rerank(
                model=self._model,
                query=query,
                documents=batch,
                top_n=min(top_k, len(batch)),
                return_documents=False,
                parameters={"truncate": "END"},
            )
            reranked.extend(parse_rerank_rows(result, batch, by_id))
        reranked.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return reranked[:top_k]


class PineconeEmbeddings:
    """EmbeddingPort backed by Pinecone hosted dense inference models (e.g. llama-text-embed-v2)."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        dimension: int | None = None,
        batch_size: int = 96,
        client: Any | None = None,
    ) -> None:
        self._model = (model or os.getenv("PINECONE_EMBED_MODEL") or "llama-text-embed-v2").strip()
        raw_dim = dimension if dimension is not None else int(os.getenv("PINECONE_EMBED_DIM") or "1024")
        self._dimension = raw_dim
        self._batch_size = max(1, min(batch_size, 96))
        self._client = client if client is not None else _build_client(api_key, label="PineconeEmbeddings")

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_id(self) -> str:
        return f"pinecone:{self._model}:{self._dimension}"

    def _embed(self, texts: Sequence[str], *, input_type: str) -> list[list[float]]:
        if not texts:
            return []
        params: dict[str, Any] = {"input_type": input_type, "truncate": "END"}
        if self._model == "llama-text-embed-v2":
            params["dimension"] = self._dimension
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            batch = list(texts[start : start + self._batch_size])
            response = self._client.inference.embed(model=self._model, inputs=batch, parameters=params)
            rows = response.get("data", []) if isinstance(response, dict) else getattr(response, "data", [])
            for row in rows:
                vals = row.get("values", []) if isinstance(row, dict) else getattr(row, "values", [])
                vectors.append([float(v) for v in vals])
        return vectors

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return self._embed(texts, input_type="passage")

    def embed_query(self, text: str) -> list[float]:
        return self._embed([text], input_type="query")[0]


class PineconeSparseEmbeddings:
    """SparseEmbeddingPort backed by Pinecone hosted sparse inference (pinecone-sparse-english-v0)."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        batch_size: int = 96,
        client: Any | None = None,
    ) -> None:
        self._model = (model or os.getenv("PINECONE_SPARSE_MODEL") or "pinecone-sparse-english-v0").strip()
        self._batch_size = max(1, min(batch_size, 96))
        self._client = client if client is not None else _build_client(api_key, label="PineconeSparseEmbeddings")

    @property
    def model_id(self) -> str:
        return f"pinecone:{self._model}"

    def _embed(self, texts: Sequence[str], *, input_type: str) -> list[SparseVector]:
        if not texts:
            return []
        params: dict[str, Any] = {"input_type": input_type, "truncate": "END"}
        vectors: list[SparseVector] = []
        for start in range(0, len(texts), self._batch_size):
            batch = list(texts[start : start + self._batch_size])
            response = self._client.inference.embed(model=self._model, inputs=batch, parameters=params)
            rows = response.get("data", []) if isinstance(response, dict) else getattr(response, "data", [])
            for row in rows:
                vectors.append(parse_sparse_embedding(row))
        return vectors

    def embed_sparse_texts(self, texts: Sequence[str]) -> list[SparseVector]:
        return self._embed(texts, input_type="passage")

    def embed_sparse_query(self, text: str) -> SparseVector:
        if not text.strip():
            return SparseVector()
        return self._embed([text], input_type="query")[0]
