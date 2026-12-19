"""Trivial local in-memory vector store and hybrid lexical reranker for zero-service dev/CI (§7.4)."""

import json
import math
from collections.abc import Sequence
from pathlib import Path

from core.domain import Chunk, ChunkId, ConceptId, Hit, SessionId, SourceKind, TrackId
from retrieval.adapters.local_embeddings import normalize_finance_text, tokenize_finance_text
from retrieval.ports import ScoredRecord, VectorRecord


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class InMemoryVectorStore:
    """In-memory VectorStorePort with exact concept/track/difficulty filtering and JSONL snapshot I/O."""

    def __init__(self, records: Sequence[VectorRecord] = ()) -> None:
        self._records: dict[ChunkId, VectorRecord] = {}
        if records:
            self.upsert(records)

    @property
    def store_id(self) -> str:
        return "in-memory"

    def upsert(self, records: Sequence[VectorRecord]) -> int:
        for record in records:
            self._records[record.chunk.chunk_id] = record
        return len(records)

    def count(self) -> int:
        return len(self._records)

    def clear(self) -> None:
        self._records.clear()

    def all_chunks(self) -> list[Chunk]:
        return [self._records[cid].chunk for cid in sorted(self._records)]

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
        if not concepts and not session_ids and not tracks:
            raise ValueError("Retrieval requires at least one concept, session, or track filter (§7.3, §15).")
        concept_set = set(concepts) if concepts else None
        session_set = set(session_ids) if session_ids else None
        track_set = set(tracks) if tracks else None
        kind_set = set(source_kinds) if source_kinds else None

        scored: list[ScoredRecord] = []
        for chunk_id in sorted(self._records):
            record = self._records[chunk_id]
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

            sim = _cosine_similarity(vector, record.vector)
            scored.append(ScoredRecord(chunk=chunk, score=round(max(0.0, sim), 6)))

        scored.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return scored[:top_k]

    def save_to_file(self, path: Path) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        ordered = [self._records[cid] for cid in sorted(self._records)]
        lines = [record.model_dump_json() for record in ordered]
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
        return len(ordered)

    @classmethod
    def load_from_file(cls, path: Path) -> "InMemoryVectorStore":
        if not path.is_file():
            return cls()
        records: list[VectorRecord] = []
        for line in path.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            records.append(VectorRecord.model_validate(json.loads(stripped)))
        return cls(records)


class LexicalHybridReranker:
    """Deterministic Stage 2 reranker combining vector recall with finance token and phrase coverage."""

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

        reranked: list[Hit] = []
        for hit in candidates:
            body_norm = normalize_finance_text(f"{hit.chunk.locator} {hit.chunk.text}")
            body_tokens = set(tokenize_finance_text(body_norm))

            if q_unique:
                token_hits = sum(1 for tok in q_unique if tok in body_tokens)
                token_coverage = token_hits / len(q_unique)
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

            blended = min(
                1.0,
                0.50 * max(0.0, hit.score)
                + 0.30 * token_coverage
                + 0.12 * bigram_coverage
                + phrase_bonus
                + locator_bonus,
            )
            reranked.append(Hit(chunk=hit.chunk, score=round(blended, 6), stage="rerank"))

        reranked.sort(key=lambda item: (-item.score, item.chunk.chunk_id))
        return reranked[:top_k]
