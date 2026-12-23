"""Keep lessons running when hosted search is slow, over quota, or down: answer from the bundled local index."""

from __future__ import annotations

import contextvars
import logging
import queue
import threading
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from core.domain import ConceptId, Query, SessionId, TrackId
from persistence.db import Database
from retrieval.adapters.factory import RetrievalAdapters
from retrieval.breaker import CircuitBreaker
from retrieval.budget import Deadline, search_budget_s, search_cooldown_s
from retrieval.cascade import SearchTrace, log_retrieval_call
from retrieval.local import LocalSearchService, open_local_index
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError
from retrieval.service import RetrievalService

_LOGGER = logging.getLogger(__name__)
_REASON_LENGTH = 240


class SearchTimeout(RetrievalBackendError):
    """Hosted search did not answer within its time budget."""


class EmptyIndex(RetrievalBackendError):
    """The hosted index answers but holds no passages, for example after a failed re-index."""


def build_local_retrieval(snapshot: Path, db: Database | None = None, **options: Any) -> LocalSearchService | None:
    """Build the zero-network search service from the bundled index, or None when none was shipped."""
    index = open_local_index(snapshot)
    return None if index is None else LocalSearchService(index, db=db, **options)


def _reason(exc: BaseException) -> str:
    """Describe the root cause on one short line."""
    root = exc.__cause__ or exc
    return f"{root.__class__.__name__}: {' '.join(str(root).split())}"[:_REASON_LENGTH]


class ResilientRetrievalService(RetrievalService):
    """Hosted search with a hard time budget and a circuit breaker in front of the local index."""

    def __init__(
        self,
        *,
        adapters: RetrievalAdapters,
        local_factory: Callable[[], RetrievalService | None],
        db: Database | None = None,
        llm_rewriter: Callable[[str], str | None] | None = None,
        budget_s: float | None = None,
        cooldown_s: float | None = None,
        clock: Callable[[], float] = time.monotonic,
        **kwargs: Any,
    ) -> None:
        super().__init__(
            embeddings=adapters.embeddings,
            sparse_embeddings=adapters.sparse_embeddings,
            store=adapters.store,
            reranker=adapters.reranker,
            db=db,
            llm_rewriter=llm_rewriter,
            **kwargs,
        )
        self._budget_s = search_budget_s() if budget_s is None else budget_s
        self._breaker = CircuitBreaker(search_cooldown_s() if cooldown_s is None else cooldown_s, clock)
        self._local_factory = local_factory
        self._local: RetrievalService | None = None
        self._local_loaded = False
        self._local_lock = threading.Lock()

    @property
    def degraded(self) -> bool:
        """True while questions are answered from the local index."""
        return self._breaker.is_open

    def local(self) -> RetrievalService | None:
        """Return the local service, opening the bundled index the first time it is needed."""
        if not self._local_loaded:
            with self._local_lock:
                if not self._local_loaded:
                    try:
                        self._local = self._local_factory()
                    except Exception:
                        _LOGGER.exception("LOCAL_INDEX_UNREADABLE")
                    self._local_loaded = True
        return self._local

    def _backend_error(self, what: str, exc: Exception) -> RetrievalBackendError:
        """Wrap without logging: the outage is reported once by `_report_outage`, not once per request."""
        return RetrievalBackendError(f"Hosted search failed during {what}.")

    def _within_budget(self, call: Callable[[Deadline], SearchTrace]) -> SearchTrace:
        """Run a hosted search in its own thread and stop waiting for it when the budget is used up."""
        answer: queue.SimpleQueue[SearchTrace | Exception] = queue.SimpleQueue()
        abandoned = threading.Event()
        deadline = Deadline(self._budget_s)

        def work() -> None:
            try:
                result: SearchTrace | Exception = call(deadline)
            except Exception as exc:
                result = exc
            answer.put(result)
            if abandoned.is_set() and not isinstance(result, Exception):
                self._breaker.answered_late()

        context = contextvars.copy_context()
        threading.Thread(target=context.run, args=(work,), name="hosted-search", daemon=True).start()
        try:
            outcome = answer.get(timeout=self._budget_s)
        except queue.Empty:
            abandoned.set()
            raise SearchTimeout(f"no answer within {self._budget_s:g}s") from None
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def _hosted_answer(self, q: Query, deadline: Deadline, **options: Any) -> SearchTrace:
        trace = self._answer(q, deadline=deadline, **options)
        # Finding no candidates at all is rare: either nothing matches the filters, or the index lost its passages.
        # That can happen at any time, so it is checked whenever it would leave a learner without an answer.
        if not trace.candidate_count and self.store.count() == 0:
            raise EmptyIndex("the hosted index is empty")
        return trace

    def search_with_trace(
        self,
        q: Query,
        *,
        session_id: SessionId | None = None,
        min_score: float | None = None,
        widen_tracks: Sequence[TrackId] | None = None,
        widen_concepts: Sequence[ConceptId] | None = None,
    ) -> SearchTrace:
        """Search the hosted backend within its budget; on any failure, or during the pause, search locally."""
        scope = {"session_id": session_id, "widen_tracks": widen_tracks, "widen_concepts": widen_concepts}
        trace: SearchTrace | None = None
        if self._breaker.allow():
            try:
                trace = self._within_budget(
                    lambda deadline: self._hosted_answer(q, deadline, min_score=min_score, **scope)
                )
            except Exception as exc:
                self._report_outage(exc)
                if self.local() is None:
                    raise RetrievalBackendError(PUBLIC_RETRIEVAL_ERROR_MESSAGE) from exc
            else:
                if self._breaker.succeeded():
                    _LOGGER.warning("RETRIEVAL_RECOVERED: hosted search answers again")
        if trace is None:
            trace = self._search_locally(q, **scope)
        log_retrieval_call(self._db, trace.call_record)
        return trace

    def _report_outage(self, exc: Exception) -> None:
        """Pause hosted search and say so once; without a local index there is nothing to pause for."""
        if self.local() is None:
            self._breaker.succeeded()
            _LOGGER.error("RETRIEVAL_UNAVAILABLE: %s, and no local index was bundled", _reason(exc))
        elif self._breaker.failed():
            _LOGGER.warning(
                "RETRIEVAL_DEGRADED: hosted search failed (%s); answering from the bundled local index, "
                "next hosted attempt in %.0fs",
                _reason(exc),
                self._breaker.cooldown_s,
            )

    def _search_locally(self, q: Query, **scope: Any) -> SearchTrace:
        local = self.local()
        if local is None:
            raise RetrievalBackendError(PUBLIC_RETRIEVAL_ERROR_MESSAGE)
        try:
            # min_score belongs to the hosted reranker's scale; the local service applies its own floor.
            trace = local._answer(q, **scope)
        except Exception as exc:
            _LOGGER.exception("LOCAL_SEARCH_FAILED")
            raise RetrievalBackendError(PUBLIC_RETRIEVAL_ERROR_MESSAGE) from exc
        return trace.model_copy(update={"served_by": "local_fallback"})

    def count_chunks(self) -> int:
        """Return the hosted passage count, or the local one while hosted search cannot answer."""
        try:
            return super().count_chunks()
        except RetrievalBackendError:
            local = self.local()
            if local is None:
                raise
            return local.count_chunks()
