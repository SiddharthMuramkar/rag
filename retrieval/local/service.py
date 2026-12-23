"""Search service over the compact local index: used offline and whenever hosted search cannot answer."""

from __future__ import annotations

from collections.abc import Callable, Sequence

from core.domain import Chunk, ConceptId, Hit, Query, SessionId, SourceKind, TrackId
from persistence.db import Database
from retrieval.floors import LOCAL_MODEL_ID
from retrieval.local.index import LocalIndex
from retrieval.local.rank import Question, Weights, rank, understand
from retrieval.ports import ScoredRecord, SparseVector, VectorRecord
from retrieval.query_rewrite import QueryRewriteResult
from retrieval.service import RetrievalService

_REMEMBERED_QUESTIONS = 64


class _LocalEngine:
    """Presents the index through the store, embedding, and reranker ports that callers read ids and counts from."""

    store_id = "local-index"
    model_id = LOCAL_MODEL_ID
    dimension = 0

    def __init__(self, index: LocalIndex) -> None:
        self.index = index

    def count(self) -> int:
        return self.index.size

    def all_chunks(self) -> list[Chunk]:
        return [self.index.chunk(i) for i in range(self.index.size)]

    def _read_only(self) -> NotImplementedError:
        return NotImplementedError(
            "The local index is built by `retrieval.cli build-index` and never changed in place."
        )

    def upsert(self, records: Sequence[VectorRecord]) -> int:
        raise self._read_only()

    def clear(self) -> None:
        raise self._read_only()

    def query(self, vector: Sequence[float], **_: object) -> list[ScoredRecord]:
        raise self._read_only()

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        raise self._read_only()

    def embed_query(self, text: str) -> list[float]:
        raise self._read_only()

    def embed_sparse_texts(self, texts: Sequence[str]) -> list[SparseVector]:
        raise self._read_only()

    def embed_sparse_query(self, text: str) -> SparseVector:
        raise self._read_only()

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        raise self._read_only()


class LocalSearchService(RetrievalService):
    """RetrievalService whose recall and ranking both come from the compact local index."""

    def __init__(
        self,
        index: LocalIndex,
        *,
        db: Database | None = None,
        llm_rewriter: Callable[[str], str | None] | None = None,
        relevance_floor: float | None = None,
        cascade_widen_floor: float | None = None,
        weights: Weights | None = None,
    ) -> None:
        engine = _LocalEngine(index)
        super().__init__(
            embeddings=engine,
            store=engine,
            reranker=engine,
            db=db,
            llm_rewriter=llm_rewriter,
            relevance_floor=relevance_floor,
            cascade_widen_floor=cascade_widen_floor,
        )
        self._index = index
        self._weights = weights or Weights()
        self._understood: dict[str, Question] = {}

    @property
    def index(self) -> LocalIndex:
        return self._index

    def _rewrite(self, q: Query) -> QueryRewriteResult:
        """Keep the learner's own words: the engine folds everyday language itself."""
        return QueryRewriteResult(raw_query=q.text, rewritten_query=q.text)

    def _understand(self, text: str) -> Question:
        question = self._understood.get(text)
        if question is None:
            question = understand(self._index, text, self._weights)
            if len(self._understood) >= _REMEMBERED_QUESTIONS:
                self._understood.clear()
            self._understood[text] = question
        return question

    def _run_stage(
        self,
        query_text: str,
        *,
        concepts: Sequence[ConceptId] = (),
        session_ids: Sequence[SessionId] | None = None,
        tracks: Sequence[TrackId] | None = None,
        max_difficulty: int | None = None,
        source_kinds: Sequence[SourceKind] | None = None,
        exclude_source_kinds: Sequence[SourceKind] | None = None,
        preview_only: bool = False,
        k: int = 5,
    ) -> tuple[list[Hit], list[Hit]]:
        allowed = self._index.allowed(
            concepts=concepts,
            session_ids=session_ids,
            tracks=tracks,
            max_difficulty=max_difficulty,
            source_kinds=source_kinds,
            exclude_source_kinds=exclude_source_kinds,
        )
        ranked = rank(self._index, self._understand(query_text), allowed, k, self._weights)
        hits = [Hit(chunk=self._index.chunk(number), score=score, stage="rerank") for number, score in ranked]
        return hits, hits
