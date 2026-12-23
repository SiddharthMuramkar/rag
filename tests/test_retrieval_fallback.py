"""Regression: an exhausted Pinecone quota (429) must degrade search, never block a lesson or a reply."""

from __future__ import annotations

import json
from collections.abc import Sequence
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Query
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, RetrievalAdapters, build_adapters
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.fallback import ResilientRetrievalService, build_local_retrieval
from retrieval.ports import RetrievalBackendError

QUESTION = Query(text="what is accrual accounting", tracks=["track.1_accounting"], k=3)


class QuotaExhaustedEmbeddings:
    """Mimics Pinecone's monthly embedding-limit rejection."""

    dimension = 1024
    model_id = "pinecone:llama-text-embed-v2:1024"

    def __init__(self) -> None:
        self.calls = 0

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        raise RuntimeError("[429 RESOURCE_EXHAUSTED] embedding token limit")

    def embed_query(self, text: str) -> list[float]:
        self.calls += 1
        raise RuntimeError("[429 RESOURCE_EXHAUSTED] embedding token limit")


def _broken_adapters() -> RetrievalAdapters:
    return RetrievalAdapters(
        embeddings=QuotaExhaustedEmbeddings(),
        store=build_adapters().store,
        reranker=LexicalHybridReranker(),
        vector_store_kind="pinecone",
        embeddings_kind="pinecone",
        reranker_kind="pinecone",
    )


def test_quota_error_serves_local_hits_then_retries_after_cooldown() -> None:
    now = [0.0]
    adapters = _broken_adapters()
    svc = ResilientRetrievalService(
        adapters=adapters,
        local_factory=lambda: build_local_retrieval(DEFAULT_INDEX_PATH),
        cooldown_s=60.0,
        clock=lambda: now[0],
    )
    assert svc.search(QUESTION)
    assert svc.search(QUESTION)
    assert adapters.embeddings.calls == 1  # second search skipped the dead backend
    now[0] = 61.0
    assert svc.search(QUESTION)
    assert adapters.embeddings.calls == 2


def test_without_a_bundled_index_the_error_still_surfaces(tmp_path: Path) -> None:
    assert build_local_retrieval(tmp_path / "missing.jsonl") is None
    svc = ResilientRetrievalService(adapters=_broken_adapters(), local_factory=lambda: None)
    with pytest.raises(RetrievalBackendError):
        svc.search(QUESTION)


@pytest.mark.parametrize("snapshot_present", [True, False])
def test_a_lesson_opens_and_answers_when_pinecone_quota_is_exhausted(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, snapshot_present: bool
) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setattr("api.app.build_adapters", lambda index_path=None: _broken_adapters())
    app = create_app(":memory:", index_path=None if snapshot_present else tmp_path / "missing.jsonl")
    lesson, question = "/api/classroom/session.1_00_preview", {"step": 1, "message": QUESTION.text}
    with TestClient(app) as client:
        opened = client.get(lesson)
        asked = client.post(f"{lesson}/ask", json={**question, "client_turn_id": "t1"})
    app.state.db.close()
    assert (opened.status_code, asked.status_code) == (200, 200)
    assert "event: final" in asked.text and "event: error" not in asked.text


def test_build_index_ships_a_snapshot_even_when_pinecone_is_primary(monkeypatch: pytest.MonkeyPatch) -> None:
    from retrieval.cli import main

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("DIVERSIFIED_VECTOR_STORE", "pinecone")
    seen: list[str] = []
    monkeypatch.setattr("retrieval.cli._cmd_ingest", lambda _a: seen.append("ingest") or 0)
    monkeypatch.setattr("retrieval.cli._cmd_eval", lambda _a: seen.append("eval") or 0)
    assert main(["build-index"]) == 0
    assert seen == ["ingest", "eval"]
    assert InMemoryVectorStore.load_from_file(DEFAULT_INDEX_PATH).count() > 0


def test_search_reads_no_word_list_that_stays_behind() -> None:
    """`eval/` is stripped from Vercel uploads, so the query rewriter must read its glossary from `content/`."""
    import retrieval.lexicon_index as lexicon_index

    assert '"eval"' not in Path(lexicon_index.__file__).read_text(encoding="utf-8")
    assert json.loads(Path("content/beginner_glossary.json").read_text(encoding="utf-8"))["terms"]
