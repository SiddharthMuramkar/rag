"""Pure Pinecone payload/filter/hybrid codec — zero `pinecone` SDK imports."""

import json
from collections.abc import Sequence
from typing import Any

from core.domain import Chunk, ConceptId, Hit, SessionId, SourceKind, TrackId
from retrieval.ports import RetrievalBackendError, ScoredRecord, SparseVector, StoredPassage, VectorRecord


def build_pinecone_filter(
    *,
    concepts: Sequence[ConceptId] = (),
    session_ids: Sequence[SessionId] | None = None,
    tracks: Sequence[TrackId] | None = None,
    max_difficulty: int | None = None,
    source_kinds: Sequence[SourceKind] | None = None,
    exclude_source_kinds: Sequence[SourceKind] | None = None,
    preview_only: bool = False,
) -> dict[str, Any] | None:
    """Translate structured Query constraints into a Pinecone metadata filter dictionary."""
    if not preview_only and not concepts and not session_ids and not tracks:
        raise ValueError("Retrieval requires at least one concept, session, or track filter.")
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
    if exclude_source_kinds:
        excluded = list(dict.fromkeys(exclude_source_kinds))
        if len(excluded) == 1:
            clauses.append({"source_kind": {"$ne": excluded[0]}})
        else:
            clauses.append({"source_kind": {"$nin": excluded}})
    if not clauses:
        return None
    if len(clauses) == 1:
        return clauses[0]
    return {"$and": clauses}


FINGERPRINT_KEY = "embed_fingerprint"


def chunk_to_metadata(chunk: Chunk) -> dict[str, Any]:
    """Serialize a domain Chunk into filterable Pinecone metadata + compact chunk_json."""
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


def metadata_to_chunk(metadata: dict[str, Any]) -> Chunk:
    """Deserialize Pinecone metadata back into a validated domain Chunk."""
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


def format_rerank_document(chunk: Chunk) -> str:
    """Build context-enriched reranker document text (Concepts / Title / Locator + chunk text)."""
    enriched = chunk.text_for_embedding.strip()
    if enriched and ("Concepts:" in enriched or "Locator:" in enriched):
        return enriched
    concepts = ", ".join(chunk.concept_ids)
    return f"Concepts: {concepts}\nLocator: {chunk.locator}\n\n{chunk.text}"


def hybrid_score_norm(
    dense: Sequence[float],
    sparse: SparseVector | None,
    *,
    alpha: float = 0.7,
) -> tuple[list[float], dict[str, Any] | None]:
    """Convex-scale dense and sparse query vectors for Pinecone dotproduct hybrid search."""
    if not 0.0 <= alpha <= 1.0:
        raise ValueError(f"alpha must be in [0.0, 1.0], got {alpha!r}")
    if sparse is None or not sparse.indices:
        return [float(v) for v in dense], None
    scaled_dense = [float(v) * alpha for v in dense]
    scaled_sparse = {
        "indices": [int(i) for i in sparse.indices],
        "values": [float(v) * (1.0 - alpha) for v in sparse.values],
    }
    return scaled_dense, scaled_sparse


def parse_sparse_embedding(row: Any) -> SparseVector:
    """Extract a SparseVector from a Pinecone inference.embed sparse row (dict or SDK model)."""
    if isinstance(row, dict):
        raw_indices = row.get("sparse_indices") if "sparse_indices" in row else row.get("indices", [])
        raw_values = row.get("sparse_values") if "sparse_values" in row else row.get("values", [])
    else:
        raw_indices = getattr(row, "sparse_indices", None)
        if raw_indices is None:
            raw_indices = getattr(row, "indices", [])
        raw_values = getattr(row, "sparse_values", None)
        if raw_values is None:
            raw_values = getattr(row, "values", [])
    return SparseVector(
        indices=[int(i) for i in (raw_indices or [])],
        values=[float(v) for v in (raw_values or [])],
    )


def build_upsert_vector(record: VectorRecord, fingerprint: str | None = None) -> dict[str, Any]:
    """Format a VectorRecord as a Pinecone upsert dictionary (with sparse_values when present)."""
    metadata = chunk_to_metadata(record.chunk)
    if fingerprint is not None:
        metadata[FINGERPRINT_KEY] = fingerprint
    item: dict[str, Any] = {
        "id": record.chunk.chunk_id,
        "values": list(record.vector),
        "metadata": metadata,
    }
    if record.sparse_vector is not None and record.sparse_vector.indices:
        item["sparse_values"] = {
            "indices": list(record.sparse_vector.indices),
            "values": list(record.sparse_vector.values),
        }
    return item


def parse_query_matches(response: Any) -> list[ScoredRecord]:
    """Parse Pinecone query matches into deterministically sorted ScoredRecords."""
    matches = response.get("matches", []) if isinstance(response, dict) else getattr(response, "matches", [])
    results: list[ScoredRecord] = []
    for match in matches:
        metadata = match.get("metadata", {}) if isinstance(match, dict) else getattr(match, "metadata", {})
        score = match.get("score", 0.0) if isinstance(match, dict) else getattr(match, "score", 0.0)
        chunk = metadata_to_chunk(dict(metadata or {}))
        results.append(ScoredRecord(chunk=chunk, score=round(float(score), 6)))
    results.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
    return results


def parse_rerank_rows(
    result: Any,
    batch: Sequence[dict[str, str]],
    by_id: dict[str, Chunk],
) -> list[Hit]:
    """Parse Pinecone inference.rerank response rows into Stage 2 Hit objects."""
    rows = result.get("data", []) if isinstance(result, dict) else getattr(result, "data", [])
    hits: list[Hit] = []
    for row in rows:
        idx = row.get("index") if isinstance(row, dict) else getattr(row, "index", None)
        score = row.get("score", 0.0) if isinstance(row, dict) else getattr(row, "score", 0.0)
        if idx is None or not (0 <= int(idx) < len(batch)):
            continue
        chunk = by_id[batch[int(idx)]["id"]]
        hits.append(Hit(chunk=chunk, score=round(float(score), 6), stage="rerank"))
    return hits


def _field(source: Any, name: str, default: Any = None) -> Any:
    """Read a field from an SDK object or a plain dictionary."""
    value = source.get(name, default) if isinstance(source, dict) else getattr(source, name, default)
    return default if value is None else value


def parse_listed_ids(page: Any) -> list[str]:
    """Read the ids from one page of `index.list` (SDK objects, dictionaries, or bare strings)."""
    items = page if isinstance(page, list) else _field(page, "vectors", [])
    return [item if isinstance(item, str) else str(_field(item, "id", "")) for item in items]


def parse_stored_vector(vector: Any) -> StoredPassage:
    """Read chunk, fingerprint, and vectors from one fetched record; an unreadable chunk becomes None."""
    metadata = dict(_field(vector, "metadata", {}))
    try:
        chunk: Chunk | None = metadata_to_chunk(metadata)
    except RetrievalBackendError:
        chunk = None
    sparse = _field(vector, "sparse_values")
    fingerprint = metadata.get(FINGERPRINT_KEY)
    return StoredPassage(
        chunk=chunk,
        fingerprint=fingerprint if isinstance(fingerprint, str) else None,
        vector=[float(v) for v in _field(vector, "values", [])],
        sparse_vector=None if sparse is None else parse_sparse_embedding(sparse),
    )
