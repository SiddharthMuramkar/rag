"""Pinecone embeddings, vector store, & reranker — ONLY module allowed to import `pinecone` (§7.4)."""

import json
import os
from collections.abc import Sequence
from typing import Any

from pinecone import Pinecone
from pinecone.exceptions import NotFoundException

from core.domain import Chunk, ConceptId, Hit, SessionId, SourceKind, TrackId
from retrieval.ports import RetrievalBackendError, ScoredRecord, VectorRecord


def build_pinecone_filter(
    *,
    concepts: Sequence[ConceptId] = (),
    session_ids: Sequence[SessionId] | None = None,
    tracks: Sequence[TrackId] | None = None,
    max_difficulty: int | None = None,
    source_kinds: Sequence[SourceKind] | None = None,
) -> dict[str, Any]:
    """Translate structured Query constraints into a Pinecone metadata filter dictionary."""
    if not concepts and not session_ids and not tracks:
        raise ValueError("Retrieval requires at least one concept, session, or track filter (§7.3, §15).")
    clauses: list[dict[str, Any]] = []
    if concepts:
        clauses.append({"concept_ids": {"$in": list(concepts)}})
    if session_ids:
        clauses.append({"session_ids": {"$in": list(session_ids)}})
    if tracks:
        clauses.append({"track_id": {"$in": list(tracks)}})
    if max_difficulty is not None:
        clauses.append({"difficulty": {"$lte": int(max_difficulty)}})
    if source_kinds:
        clauses.append({"source_kind": {"$in": list(source_kinds)}})
    if len(clauses) == 1:
        return clauses[0]
    return {"$and": clauses}


def _chunk_to_metadata(chunk: Chunk) -> dict[str, Any]:
    payload = chunk.model_dump(mode="json")
    text = str(payload["text"])
    tfe = str(payload["text_for_embedding"])
    if tfe.endswith(text):
        payload["embed_prefix"] = tfe[: len(tfe) - len(text)]
        del payload["text_for_embedding"]
    return {
        "source_id": chunk.source_id,
        "source_kind": chunk.source_kind,
        "track_id": chunk.track_id,
        "module_id": chunk.module_id,
        "session_id": chunk.session_id or "",
        "session_ids": list(chunk.session_ids),
        "concept_ids": list(chunk.concept_ids),
        "difficulty": int(chunk.difficulty),
        "pedagogical_rung": chunk.pedagogical_rung,
        "locator": chunk.locator,
        "chunk_json": json.dumps(payload, separators=(",", ":")),
    }


def _metadata_to_chunk(metadata: dict[str, Any]) -> Chunk:
    raw = metadata.get("chunk_json")
    if not isinstance(raw, str) or not raw:
        raise RetrievalBackendError("Pinecone vector metadata missing serialized chunk_json")
    try:
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise RetrievalBackendError("Pinecone vector metadata chunk_json is not a JSON object")
        if "text_for_embedding" not in data and "embed_prefix" in data:
            prefix = str(data.pop("embed_prefix"))
            data["text_for_embedding"] = f"{prefix}{data['text']}"
        return Chunk.model_validate(data)
    except RetrievalBackendError:
        raise
    except Exception as exc:
        raise RetrievalBackendError("Pinecone vector metadata contains invalid chunk_json") from exc


class PineconeVectorStore:
    """VectorStorePort backed by Pinecone serverless indexes."""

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
        self._index_name: str = index_name or os.getenv("PINECONE_INDEX_NAME") or "diversified"
        if index is not None:
            self._index = index
        else:
            key = (os.getenv("PINECONE_API_KEY", "") if api_key is None else api_key).strip()
            if not key:
                raise RuntimeError("PINECONE_API_KEY is required for PineconeVectorStore")
            client = Pinecone(api_key=key)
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
            vectors = [
                {
                    "id": rec.chunk.chunk_id,
                    "values": list(rec.vector),
                    "metadata": _chunk_to_metadata(rec.chunk),
                }
                for rec in batch
            ]
            self._index.upsert(vectors=vectors, namespace=self._namespace)
            written += len(batch)
        return written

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
    ) -> list[ScoredRecord]:
        pc_filter = build_pinecone_filter(
            concepts=concepts,
            session_ids=session_ids,
            tracks=tracks,
            max_difficulty=max_difficulty,
            source_kinds=source_kinds,
        )
        response = self._index.query(
            vector=list(vector),
            top_k=top_k,
            namespace=self._namespace,
            filter=pc_filter,
            include_metadata=True,
        )
        matches = response.get("matches", []) if isinstance(response, dict) else getattr(response, "matches", [])
        results: list[ScoredRecord] = []
        for match in matches:
            metadata = match.get("metadata", {}) if isinstance(match, dict) else getattr(match, "metadata", {})
            score = match.get("score", 0.0) if isinstance(match, dict) else getattr(match, "score", 0.0)
            chunk = _metadata_to_chunk(dict(metadata or {}))
            results.append(ScoredRecord(chunk=chunk, score=round(float(score), 6)))
        results.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return results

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
    """RerankerPort backed by Pinecone hosted inference rerank models."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str = "bge-reranker-v2-m3",
        client: Any | None = None,
    ) -> None:
        self._model = model
        if client is not None:
            self._client = client
        else:
            key = (os.getenv("PINECONE_API_KEY", "") if api_key is None else api_key).strip()
            if not key:
                raise RuntimeError("PINECONE_API_KEY is required for PineconeReranker")
            self._client = Pinecone(api_key=key)

    @property
    def model_id(self) -> str:
        return f"pinecone:{self._model}"

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        if not candidates or top_k <= 0 or not query.strip():
            return []
        docs = [{"id": hit.chunk.chunk_id, "text": hit.chunk.text} for hit in candidates]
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
            rows = result.get("data", []) if isinstance(result, dict) else getattr(result, "data", [])
            for row in rows:
                idx = row.get("index") if isinstance(row, dict) else getattr(row, "index", None)
                score = row.get("score", 0.0) if isinstance(row, dict) else getattr(row, "score", 0.0)
                if idx is None or not (0 <= int(idx) < len(batch)):
                    continue
                chunk = by_id[batch[int(idx)]["id"]]
                reranked.append(Hit(chunk=chunk, score=round(float(score), 6), stage="rerank"))
        reranked.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return reranked[:top_k]


class PineconeEmbeddings:
    """EmbeddingPort backed by Pinecone hosted inference models (e.g. llama-text-embed-v2)."""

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
        if client is not None:
            self._client = client
        else:
            key = (os.getenv("PINECONE_API_KEY", "") if api_key is None else api_key).strip()
            if not key:
                raise RuntimeError("PINECONE_API_KEY is required for PineconeEmbeddings")
            self._client = Pinecone(api_key=key)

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
            response = self._client.inference.embed(
                model=self._model,
                inputs=batch,
                parameters=params,
            )
            rows = response.get("data", []) if isinstance(response, dict) else getattr(response, "data", [])
            for row in rows:
                vals = row.get("values", []) if isinstance(row, dict) else getattr(row, "values", [])
                vectors.append([float(v) for v in vals])
        return vectors

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return self._embed(texts, input_type="passage")

    def embed_query(self, text: str) -> list[float]:
        return self._embed([text], input_type="query")[0]
