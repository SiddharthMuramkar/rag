"""Pinecone hosted models: dense and sparse embeddings, and the reranker (no direct SDK import)."""

from __future__ import annotations

import os
from collections.abc import Sequence
from typing import Any

from core.domain import Hit
from retrieval.adapters.pinecone_codec import format_rerank_document, parse_rerank_rows, parse_sparse_embedding
from retrieval.adapters.pinecone_connection import Lazy, PineconeAccess
from retrieval.ports import SparseVector


def _client_connection(client: Any | None, api_key: str | None, *, label: str, ingest: bool = False) -> Lazy:
    if client is not None:
        return Lazy(lambda: client, ready=client)
    access = PineconeAccess.resolve(api_key, label=label, ingest=ingest)

    def connect() -> Any:
        from retrieval.adapters.pinecone_store import shared_client

        return shared_client(access)

    return Lazy(connect)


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
        self._connection = _client_connection(client, api_key, label="PineconeReranker")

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
            result = self._connection.get().inference.rerank(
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
        ingest: bool = False,
    ) -> None:
        self._model = (model or os.getenv("PINECONE_EMBED_MODEL") or "llama-text-embed-v2").strip()
        raw_dim = dimension if dimension is not None else int(os.getenv("PINECONE_EMBED_DIM") or "1024")
        self._dimension = raw_dim
        self._batch_size = max(1, min(batch_size, 96))
        self._connection = _client_connection(client, api_key, label="PineconeEmbeddings", ingest=ingest)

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
            response = self._connection.get().inference.embed(model=self._model, inputs=batch, parameters=params)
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
        ingest: bool = False,
    ) -> None:
        self._model = (model or os.getenv("PINECONE_SPARSE_MODEL") or "pinecone-sparse-english-v0").strip()
        self._batch_size = max(1, min(batch_size, 96))
        self._connection = _client_connection(client, api_key, label="PineconeSparseEmbeddings", ingest=ingest)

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
            response = self._connection.get().inference.embed(model=self._model, inputs=batch, parameters=params)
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
