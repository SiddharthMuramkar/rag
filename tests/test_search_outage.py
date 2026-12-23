"""Hosted search may be slow, over quota, empty, or down: learners still get passages, quickly and without a stampede."""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Hit, Query
from persistence.db import Database
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, RetrievalAdapters
from retrieval.adapters.memory_store import LexicalHybridReranker
from retrieval.adapters.pinecone_store import _metadata_to_chunk
from retrieval.budget import Deadline
from retrieval.fallback import ResilientRetrievalService, build_local_retrieval
from retrieval.floors import default_floors
from retrieval.local import open_local_index
from retrieval.local.index import bit_positions
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError, ScoredRecord
from retrieval.service import RetrievalService

QUESTION = Query(text="what is accrual accounting", tracks=["track.1_accounting"], k=3)
QUOTA_ERROR = "[429 RESOURCE_EXHAUSTED] embedding token limit for llama-text-embed-v2"


class HostedStub:
    """Plays embeddings, store, and reranker of a hosted backend; `behave` decides what one search does."""

    store_id = "pinecone:test:test"
    model_id = "pinecone:test"
    dimension = 2

    def __init__(self, behave: Callable[[], object] = lambda: None, *, passages: int = 3, matches: bool = True) -> None:
        self.behave = behave
        self.passages = passages
        self.matches = matches
        self.searches = 0
        self.counts = 0
        self._lock = threading.Lock()

    def embed_query(self, _text: str) -> list[float]:
        with self._lock:
            self.searches += 1
        self.behave()
        return [1.0, 0.0]

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return [[1.0, 0.0] for _ in texts]

    def query(self, _vector: Sequence[float], **_filters: Any) -> list[ScoredRecord]:
        index = open_local_index(DEFAULT_INDEX_PATH)
        assert index is not None
        if not self.matches or not self.passages:
            return []
        numbers = bit_positions(index.allowed(tracks=["track.1_accounting"], exclude_source_kinds=["lab_guide"]))[
            : self.passages
        ]
        return [ScoredRecord(chunk=index.chunk(n), score=0.9) for n in numbers]

    def rerank(self, _query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        return [Hit(chunk=h.chunk, score=0.9, stage="rerank") for h in candidates[:top_k]]

    def count(self) -> int:
        self.counts += 1
        return self.passages


def _service(hosted: HostedStub, **options: Any) -> ResilientRetrievalService:
    options.setdefault("budget_s", 10)  # tests about time set their own; the others must not depend on it
    adapters = RetrievalAdapters(
        embeddings=hosted,
        store=hosted,  # type: ignore[arg-type]
        reranker=hosted,
        vector_store_kind="pinecone",
        embeddings_kind="pinecone",
        reranker_kind="pinecone",
    )
    options.setdefault("local_factory", lambda: build_local_retrieval(DEFAULT_INDEX_PATH))
    return ResilientRetrievalService(adapters=adapters, **options)


def _raise_quota() -> None:
    raise RuntimeError(QUOTA_ERROR)


def test_hosted_answers_are_used_while_hosted_search_works() -> None:
    hosted = HostedStub()
    trace = _service(hosted).search_with_trace(QUESTION)
    assert trace.served_by == "primary"
    assert len(trace.hits) == 3
    assert hosted.counts == 0  # finding passages proves the index is not empty


def test_lessons_open_while_hosted_search_is_over_quota(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """22 Dec 2026: the embedding quota ran out, and until it was raised every lesson answered 503."""
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "offline-learner")
    app = create_app(":memory:", retrieval_service=_service(HostedStub(_raise_quota)))
    lesson = "/api/classroom/session.1_00_preview"
    try:
        with TestClient(app) as client, caplog.at_level(logging.WARNING, logger="retrieval.fallback"):
            assert client.get(lesson).status_code == 200
            question = {"step": 1, "message": "what is profit?", "client_turn_id": "turn-1"}
            reply = client.post(f"{lesson}/ask", json=question)
            assert reply.status_code == 200
            assert "event: final" in reply.text and "event: error" not in reply.text
            found = client.post(
                "/api/dev/retrieval/search", json={"text": "what is profit", "tracks": ["track.1_accounting"]}
            )
            assert found.status_code == 200
            assert found.json()["hits"]
    finally:
        app.state.db.close()
    assert caplog.text.count("RETRIEVAL_DEGRADED") == 1


class _OneBrokenPart(HostedStub):
    """Search without the bundled index behind it, where the named part fails."""

    def __init__(self, broken: str) -> None:
        super().__init__()
        self.broken = broken

    def _maybe_fail(self, part: str) -> None:
        if part == self.broken:
            raise ConnectionError(f"{part} at 10.0.0.7 is down")

    def embed_query(self, text: str) -> list[float]:
        self._maybe_fail("embeddings")
        return super().embed_query(text)

    def query(self, vector: Sequence[float], **filters: Any) -> list[ScoredRecord]:
        self._maybe_fail("store")
        return super().query(vector, **filters)

    def rerank(self, query: str, candidates: Sequence[Hit], top_k: int) -> list[Hit]:
        self._maybe_fail("reranker")
        return super().rerank(query, candidates, top_k)


@pytest.mark.parametrize("broken", ["embeddings", "store", "reranker"])
def test_with_nothing_left_to_search_the_answer_is_a_plain_503(monkeypatch: pytest.MonkeyPatch, broken: str) -> None:
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "offline-learner")
    parts = _OneBrokenPart(broken)
    alone = RetrievalService(embeddings=parts, store=parts, reranker=parts)  # type: ignore[arg-type]
    app = create_app(":memory:", retrieval_service=alone)
    try:
        with TestClient(app) as client:
            answer = client.post("/api/dev/retrieval/search", json={"text": "wacc", "concepts": ["concept.wacc"]})
    finally:
        app.state.db.close()
    assert answer.status_code == 503
    assert answer.json()["detail"] == {"error": "retrieval_unavailable", "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE}
    assert "10.0.0.7" not in answer.text


@pytest.mark.parametrize(
    "stored", [{}, {"chunk_json": "{not-json"}, {"chunk_json": '{"bad": 1}'}, {"chunk_json": "[]"}]
)
def test_a_damaged_row_in_the_hosted_index_counts_as_an_outage(stored: dict[str, str]) -> None:
    with pytest.raises(RetrievalBackendError):
        _metadata_to_chunk(stored)


def test_a_slow_backend_costs_at_most_the_budget() -> None:
    release = threading.Event()
    svc = _service(HostedStub(lambda: release.wait(5)), budget_s=0.2, cooldown_s=60)
    svc.local()  # the bundled index is opened once per process; time the search, not that
    started = time.perf_counter()
    trace = svc.search_with_trace(QUESTION)
    waited = time.perf_counter() - started
    release.set()
    assert trace.hits
    assert trace.served_by == "local_fallback"
    assert waited < 1.0


def test_one_warning_per_outage_even_under_a_crowd(caplog: pytest.LogCaptureFixture) -> None:
    now = [0.0]
    everyone = threading.Barrier(16, timeout=10)

    def crowded_out() -> None:
        everyone.wait()
        _raise_quota()

    hosted = HostedStub(crowded_out)
    svc = _service(hosted, cooldown_s=60, budget_s=10, clock=lambda: now[0])
    with caplog.at_level(logging.WARNING), ThreadPoolExecutor(16) as crowd:
        first = list(crowd.map(lambda _: svc.search_with_trace(QUESTION), range(16)))
        later = list(crowd.map(lambda _: svc.search_with_trace(QUESTION), range(16)))
    assert all(t.hits and t.served_by == "local_fallback" for t in [*first, *later])
    assert hosted.searches == 16  # nobody tried again during the pause
    warnings = [r for r in caplog.records if "RETRIEVAL_DEGRADED" in r.getMessage()]
    assert len(warnings) == 1
    assert "RESOURCE_EXHAUSTED" in warnings[0].getMessage()
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]


def test_after_the_pause_one_probe_goes_out_while_the_others_stay_local(caplog: pytest.LogCaptureFixture) -> None:
    now = [0.0]
    hosted = HostedStub(_raise_quota)
    svc = _service(hosted, cooldown_s=60, budget_s=10, clock=lambda: now[0])
    svc.search(QUESTION)
    assert hosted.searches == 1

    probing, finish = threading.Event(), threading.Event()

    def slow_but_fine() -> None:
        probing.set()
        finish.wait(10)

    hosted.behave = slow_but_fine
    now[0] = 61.0
    with caplog.at_level(logging.WARNING), ThreadPoolExecutor(9) as crowd:
        probe = crowd.submit(svc.search_with_trace, QUESTION)
        assert probing.wait(10)
        others = list(crowd.map(lambda _: svc.search_with_trace(QUESTION), range(8)))
        assert {t.served_by for t in others} == {"local_fallback"}
        assert hosted.searches == 2
        finish.set()
        assert probe.result(timeout=10).served_by == "primary"
    assert svc.search_with_trace(QUESTION).served_by == "primary"
    assert not svc.degraded
    assert len([r for r in caplog.records if "RETRIEVAL_RECOVERED" in r.getMessage()]) == 1


def test_a_failed_probe_starts_a_new_pause_with_its_own_warning(caplog: pytest.LogCaptureFixture) -> None:
    now = [0.0]
    hosted = HostedStub(_raise_quota)
    svc = _service(hosted, cooldown_s=60, clock=lambda: now[0])
    with caplog.at_level(logging.WARNING):
        for moment in (0.0, 30.0, 61.0, 90.0, 122.0):
            now[0] = moment
            assert svc.search(QUESTION)
    assert hosted.searches == 3
    assert len([r for r in caplog.records if "RETRIEVAL_DEGRADED" in r.getMessage()]) == 3


def test_a_cold_connection_that_answers_late_is_tried_again_at_once() -> None:
    release = threading.Event()
    hosted = HostedStub(lambda: release.wait(10))
    svc = _service(hosted, budget_s=0.1, cooldown_s=3600)
    assert svc.search_with_trace(QUESTION).served_by == "local_fallback"
    hosted.behave = lambda: None
    release.set()
    deadline = time.monotonic() + 5
    while svc.search_with_trace(QUESTION).served_by != "primary" and time.monotonic() < deadline:
        time.sleep(0.02)
    assert hosted.searches == 2
    assert not svc.degraded


def test_an_index_that_is_or_becomes_empty_counts_as_an_outage(caplog: pytest.LogCaptureFixture) -> None:
    hosted = HostedStub()
    svc = _service(hosted)
    assert svc.search_with_trace(QUESTION).served_by == "primary"
    hosted.passages = 0  # someone clears the index while this server is running
    with caplog.at_level(logging.WARNING):
        trace = svc.search_with_trace(QUESTION)
    assert trace.hits
    assert trace.served_by == "local_fallback"
    assert "hosted index is empty" in caplog.text


def test_nothing_matching_in_a_filled_index_is_an_honest_answer() -> None:
    svc = _service(HostedStub(matches=False))
    trace = svc.search_with_trace(QUESTION)
    assert trace.served_by == "primary"
    assert trace.hits == []
    assert not svc.degraded


@pytest.mark.parametrize("error", [ValueError("bad payload"), KeyError("data"), OSError("connection reset")])
def test_any_kind_of_backend_error_falls_back(error: Exception) -> None:
    def fail() -> None:
        raise error

    assert _service(HostedStub(fail)).search(QUESTION)


def test_local_search_uses_its_own_floor_not_the_hosted_one() -> None:
    svc = _service(HostedStub(_raise_quota))
    trace = svc.search_with_trace(QUESTION, min_score=0.99)
    assert trace.hits
    assert trace.relevance_floor == default_floors("local:everyday-words")[0]


def test_a_failing_search_log_never_costs_the_answer(caplog: pytest.LogCaptureFixture) -> None:
    db = Database(":memory:")  # no migrations: writing the log row fails
    with caplog.at_level(logging.WARNING):
        assert _service(HostedStub(), db=db).search(QUESTION)
        assert _service(HostedStub(_raise_quota), db=db).search(QUESTION)
    assert caplog.text.count("Could not log retrieval call") == 2


def test_async_callers_do_not_block_the_event_loop() -> None:
    svc = _service(HostedStub(lambda: time.sleep(5)), budget_s=0.3)

    async def run() -> tuple[int, list[Hit]]:
        ticks = 0
        search = asyncio.create_task(svc.asearch(QUESTION))
        while not search.done():
            await asyncio.sleep(0.01)
            ticks += 1
        return ticks, search.result()

    ticks, hits = asyncio.run(run())
    assert hits
    assert ticks >= 5


@pytest.mark.parametrize(("budget_s", "stages"), [(3.0, 2), (1.5, 1)])
def test_optional_steps_are_skipped_when_they_would_break_the_budget(budget_s: float, stages: int) -> None:
    """A weak first stage normally widens; with too little time left its hits are kept instead of timing out."""
    now = [0.0]
    hosted = HostedStub(lambda: now.__setitem__(0, now[0] + 1.0))
    hosted.model_id = "lexical-hybrid-v1"
    svc = _service(hosted, relevance_floor=0.1, cascade_widen_floor=0.95)
    trace = svc._answer(QUESTION, widen_tracks=["track.3_foundations"], deadline=Deadline(budget_s, lambda: now[0]))
    assert hosted.searches == stages
    assert trace.hits


def test_stub_matches_the_ports_it_replaces() -> None:
    from retrieval.ports import EmbeddingPort, RerankerPort

    assert isinstance(HostedStub(), EmbeddingPort)
    assert isinstance(HostedStub(), RerankerPort)
    assert isinstance(LexicalHybridReranker(), RerankerPort)
