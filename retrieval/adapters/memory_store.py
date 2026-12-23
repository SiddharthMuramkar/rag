"""Trivial local in-memory vector store and hybrid lexical reranker for zero-service dev/CI."""

import json
import math
from collections.abc import Sequence
from functools import lru_cache
from pathlib import Path

from core.domain import Chunk, ChunkId, ConceptId, Hit, SessionId, SourceKind, TrackId
from retrieval.adapters.local_embeddings import normalize_finance_text, tokenize_finance_text
from retrieval.ports import ScoredRecord, SparseVector, VectorRecord


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _sparse_dot(query_weights: dict[int, float], doc_sparse: SparseVector | None) -> float:
    if not query_weights or doc_sparse is None or not doc_sparse.indices:
        return 0.0
    total = 0.0
    for idx, val in zip(doc_sparse.indices, doc_sparse.values, strict=True):
        q_val = query_weights.get(idx)
        if q_val is not None:
            total += q_val * val
    return max(0.0, total)


@lru_cache(maxsize=4)
def _load_snapshot_records(resolved: Path, mtime_ns: int, size: int) -> tuple[VectorRecord, ...]:
    _ = (mtime_ns, size)
    records: list[VectorRecord] = []
    with resolved.open(encoding="utf-8") as fh:
        for line in fh:
            stripped = line.strip()
            if not stripped:
                continue
            records.append(VectorRecord.model_validate(json.loads(stripped)))
    return tuple(records)


class InMemoryVectorStore:
    """In-memory VectorStorePort with exact concept/track/difficulty filtering and JSONL snapshot I/O."""

    def __init__(self, records: Sequence[VectorRecord] = (), *, snapshot: Path | None = None) -> None:
        self._records: dict[ChunkId, VectorRecord] = {}
        self._snapshot = snapshot
        if records:
            self.upsert(records)

    def _loaded(self) -> dict[ChunkId, VectorRecord]:
        """Return the records, reading a deferred snapshot the first time they are needed."""
        snapshot = self._snapshot
        if snapshot is not None:
            # Publish the records before dropping the marker, so a second thread never sees an empty store.
            self._records = InMemoryVectorStore.load_from_file(snapshot)._records
            self._snapshot = None
        return self._records

    @property
    def store_id(self) -> str:
        return "in-memory"

    def upsert(self, records: Sequence[VectorRecord]) -> int:
        loaded = self._loaded()
        for record in records:
            loaded[record.chunk.chunk_id] = record
        return len(records)

    def count(self) -> int:
        return len(self._loaded())

    def clear(self) -> None:
        self._snapshot = None
        self._records = {}

    def all_chunks(self) -> list[Chunk]:
        loaded = self._loaded()
        return [loaded[cid].chunk for cid in sorted(loaded)]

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
        if not preview_only and not concepts and not session_ids and not tracks:
            raise ValueError("Retrieval requires at least one concept, session, or track filter.")
        concept_set = set(concepts) if concepts else None
        session_set = set(session_ids) if session_ids else None
        track_set = set(tracks) if tracks else None
        kind_set = set(source_kinds) if source_kinds else None
        excl_kind_set = set(exclude_source_kinds) if exclude_source_kinds else None
        q_sparse_map = (
            dict(zip(sparse_vector.indices, sparse_vector.values, strict=True))
            if sparse_vector is not None and sparse_vector.indices
            else None
        )

        scored: list[ScoredRecord] = []
        loaded = self._loaded()
        for chunk_id in sorted(loaded):
            record = loaded[chunk_id]
            chunk = record.chunk
            if concept_set is not None and not concept_set.intersection(chunk.concept_ids):
                continue
            if session_set is not None and not session_set.intersection(chunk.session_ids):
                continue
            if track_set is not None and chunk.track_id not in track_set:
                continue
            if max_difficulty is not None and chunk.difficulty > max_difficulty:
                continue
            if kind_set is not None and chunk.source_kind not in kind_set:
                continue
            if excl_kind_set is not None and chunk.source_kind in excl_kind_set:
                continue

            dense_sim = max(0.0, _cosine_similarity(vector, record.vector))
            if q_sparse_map is not None and record.sparse_vector is not None and record.sparse_vector.indices:
                sparse_sim = _sparse_dot(q_sparse_map, record.sparse_vector)
                sim = alpha * dense_sim + (1.0 - alpha) * sparse_sim
            else:
                sim = dense_sim
            scored.append(ScoredRecord(chunk=chunk, score=round(max(0.0, sim), 6)))

        scored.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return scored[:top_k]

    def save_to_file(self, path: Path) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        loaded = self._loaded()
        ordered = [loaded[cid] for cid in sorted(loaded)]
        lines = [record.model_dump_json() for record in ordered]
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
        _load_snapshot_records.cache_clear()
        return len(ordered)

    @classmethod
    def open_later(cls, path: Path) -> "InMemoryVectorStore":
        """Return a store that parses its snapshot on first use: 63 MB of JSON is not needed to start the app."""
        return cls(snapshot=path)

    @classmethod
    def load_from_file(cls, path: Path) -> "InMemoryVectorStore":
        if not path.is_file():
            return cls()
        resolved = path.resolve()
        stat = resolved.stat()
        return cls(_load_snapshot_records(resolved, stat.st_mtime_ns, stat.st_size))


class LexicalHybridReranker:
    """Deterministic Stage 2 reranker combining hybrid recall with IDF-weighted finance token and phrase coverage."""

    @property
    def model_id(self) -> str:
        return "lexical-hybrid-v1"

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        if not candidates:
            return []
        q_norm = normalize_finance_text(query)
        q_tokens = tokenize_finance_text(query)
        q_unique = list(dict.fromkeys(q_tokens))
        q_bigrams = [f"{a} {b}" for a, b in zip(q_tokens, q_tokens[1:], strict=False)]

        prepared: list[tuple[Hit, str, set[str]]] = []
        df: dict[str, int] = {}
        for hit in candidates:
            body_norm = normalize_finance_text(f"{hit.chunk.locator} {hit.chunk.text}")
            body_tokens = set(tokenize_finance_text(body_norm))
            prepared.append((hit, body_norm, body_tokens))
            for tok in q_unique:
                if tok in body_tokens:
                    df[tok] = df.get(tok, 0) + 1

        n_docs = len(prepared)
        weights = {tok: 1.0 + math.log((n_docs + 1.0) / (df.get(tok, 0) + 1.0)) for tok in q_unique}
        total_weight = sum(weights.values()) or 1.0

        reranked: list[Hit] = []
        for hit, body_norm, body_tokens in prepared:
            matched_tokens = [tok for tok in q_unique if tok in body_tokens]
            if q_unique:
                matched_weight = sum(weights[tok] for tok in matched_tokens)
                token_coverage = matched_weight / total_weight
            else:
                token_coverage = 0.0

            if q_bigrams:
                bigram_hits = sum(1 for bg in q_bigrams if bg in body_norm)
                bigram_coverage = bigram_hits / len(q_bigrams)
            else:
                bigram_coverage = 0.0

            phrase_bonus = 0.12 if len(q_norm) >= 8 and q_norm in body_norm else 0.0
            locator_norm = normalize_finance_text(hit.chunk.locator)
            locator_hits = sum(1 for tok in q_unique if tok in locator_norm)
            locator_bonus = 0.08 * (locator_hits / len(q_unique)) if q_unique else 0.0

            if len(matched_tokens) == 0:
                recall_scale = 0.25
            elif len(matched_tokens) == 1 and len(q_unique) >= 4:
                recall_scale = 0.35
                token_coverage *= 0.70
            else:
                recall_scale = 1.0

            blended = min(
                1.0,
                0.50 * max(0.0, hit.score) * recall_scale
                + 0.30 * token_coverage
                + 0.12 * bigram_coverage
                + phrase_bonus
                + locator_bonus,
            )
            reranked.append(Hit(chunk=hit.chunk, score=round(blended, 6), stage="rerank"))

        reranked.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return reranked[:top_k]
