"""The real Pinecone SDK against a local stand-in server: what our settings do on the wire (no live provider)."""

from __future__ import annotations

import json
import logging
import threading
import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest

from core.domain import Query
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, build_adapters
from retrieval.adapters.pinecone_store import shared_client
from retrieval.fallback import ResilientRetrievalService, build_local_retrieval
from retrieval.pipeline.sync import IndexSync
from tests.test_index_sync import CORPUS

QUESTION = Query(text="what is accrual accounting", tracks=["track.1_accounting"], k=3)


class StandIn(ThreadingHTTPServer):
    """Answers the few Pinecone endpoints the app uses and records every request."""

    def __init__(self) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.requests: list[str] = []
        self.rows: dict[str, dict[str, Any]] = {}
        self.over_quota = False

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server_address[1]}"

    def answer(self, path: str, body: dict[str, Any], query: dict[str, list[str]]) -> tuple[int, dict[str, Any]]:
        if self.over_quota and path == "/embed":
            error = {"code": "RESOURCE_EXHAUSTED", "message": "embedding token limit for llama-text-embed-v2 reached"}
            return 429, {"status": 429, "error": error}
        if path == "/embed":
            data = [{"values": [float(len(row["text"]) % 13), 1.0, 0.5, 0.25]} for row in body["inputs"]]
            return 200, {"model": body["model"], "vector_type": "dense", "data": data, "usage": {"total_tokens": 1}}
        if path == "/query":
            matches = [{"id": cid, "score": 0.9, "metadata": row["metadata"]} for cid, row in self.rows.items()]
            return 200, {"matches": matches[: body["topK"]], "namespace": body["namespace"]}
        if path == "/rerank":
            ranked = [{"index": i, "score": 0.9 - i / 100} for i in range(min(body["top_n"], len(body["documents"])))]
            return 200, {"model": body["model"], "data": ranked, "usage": {"rerank_units": 1}}
        if path == "/vectors/upsert":
            for vector in body["vectors"]:
                self.rows[vector["id"]] = vector
            return 200, {"upsertedCount": len(body["vectors"])}
        if path == "/vectors/list":
            return 200, {"vectors": [{"id": cid} for cid in self.rows], "namespace": "diversified"}
        if path == "/vectors/fetch":
            return 200, {"vectors": {cid: self.rows[cid] for cid in query["ids"] if cid in self.rows}}
        if path == "/vectors/delete":
            for cid in body["ids"]:
                self.rows.pop(cid, None)
            return 200, {}
        if path == "/describe_index_stats":
            return 200, {"namespaces": {"diversified": {"vectorCount": len(self.rows)}}, "dimension": 4}
        return 404, {"error": {"code": "NOT_FOUND", "message": path}}


class _Handler(BaseHTTPRequestHandler):
    server: StandIn

    def _reply(self) -> None:
        target = urlsplit(self.path)
        self.server.requests.append(target.path)
        raw = self.rfile.read(int(self.headers.get("content-length") or 0))
        status, payload = self.server.answer(target.path, json.loads(raw) if raw else {}, parse_qs(target.query))
        encoded = json.dumps(payload).encode()
        self.send_response(status)
        if status == 429:
            self.send_header("retry-after", "60")
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    do_GET = do_POST = _reply

    def log_message(self, *_args: Any) -> None:
        """Keep test output quiet."""


@pytest.fixture
def pinecone(monkeypatch: pytest.MonkeyPatch) -> Iterator[StandIn]:
    server = StandIn()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    for name, value in {
        "RAGBOT_OFFLINE": "0",
        "PINECONE_API_KEY": "stand-in-key",
        "PINECONE_CONTROLLER_HOST": server.url,
        "PINECONE_INDEX_HOST": server.url,
        "PINECONE_EMBED_DIM": "4",
        "DIVERSIFIED_VECTOR_STORE": "pinecone",
        "DIVERSIFIED_EMBEDDINGS": "pinecone",
        "DIVERSIFIED_RERANKER": "pinecone",
        "DIVERSIFIED_SPARSE_EMBEDDINGS": "none",
        "DIVERSIFIED_SEARCH_BUDGET_S": "5",
        "NO_PROXY": "127.0.0.1",
        "no_proxy": "127.0.0.1",
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("PINECONE_EMBED_MODEL", raising=False)
    shared_client.cache_clear()
    yield server
    shared_client.cache_clear()
    server.shutdown()
    server.server_close()


def _service() -> ResilientRetrievalService:
    return ResilientRetrievalService(
        adapters=build_adapters(), local_factory=lambda: build_local_retrieval(DEFAULT_INDEX_PATH)
    )


def test_an_exhausted_quota_is_reported_after_one_request(pinecone: StandIn, caplog: pytest.LogCaptureFixture) -> None:
    """The SDK would retry four times and wait the 60 seconds the server asks for; we must not."""
    pinecone.over_quota = True
    svc = _service()
    started = time.perf_counter()
    with caplog.at_level(logging.WARNING, logger="retrieval.fallback"):
        trace = svc.search_with_trace(QUESTION)
        svc.search_with_trace(QUESTION)
    assert time.perf_counter() - started < 4
    assert trace.hits and trace.served_by == "local_fallback"
    assert pinecone.requests == ["/embed"]
    assert caplog.text.count("RETRIEVAL_DEGRADED") == 1
    assert "embedding token limit" in caplog.text


def test_sync_then_search_through_the_real_sdk(pinecone: StandIn) -> None:
    adapters = build_adapters(ingest=True)
    said: list[str] = []
    sync = IndexSync(adapters.store, adapters.embeddings, say=said.append)  # type: ignore[arg-type]
    sync.apply(sync.plan(CORPUS))
    assert sorted(pinecone.rows) == [c.chunk_id for c in CORPUS]

    pinecone.requests.clear()
    second = sync.plan(CORPUS[1:])
    assert (len(second.embed), second.unchanged, second.delete) == (0, 7, (CORPUS[0].chunk_id,))
    sync.apply(second)
    assert "/embed" not in pinecone.requests
    assert CORPUS[0].chunk_id not in pinecone.rows

    trace = _service().search_with_trace(QUESTION)
    assert trace.served_by == "primary"
    assert [h.chunk for h in trace.hits] == CORPUS[1:4]


def test_an_emptied_index_is_noticed(pinecone: StandIn, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING, logger="retrieval.fallback"):
        trace = _service().search_with_trace(QUESTION)
    assert trace.served_by == "local_fallback"
    assert "hosted index is empty" in caplog.text
