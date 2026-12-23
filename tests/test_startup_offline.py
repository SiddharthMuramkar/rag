"""Starting the app and serving the first pages must not need Pinecone or any AI provider."""

from __future__ import annotations

import hmac
import logging
import socket
import sqlite3
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.loader import load_curriculum
from persistence.cli import compute_content_hash, sync_seed_if_needed
from persistence.db import Connection, Database
from persistence.startup import prepare_database
from retrieval.fallback import ResilientRetrievalService

_SIGNING_KEY = "startup-test-key"
_LEARNER = "user_startup"
_HEADERS = {
    "x-learner-id": _LEARNER,
    "x-learner-sig": hmac.digest(_SIGNING_KEY.encode(), _LEARNER.encode(), "sha256").hex(),
}


@pytest.fixture
def hosted_production(monkeypatch: pytest.MonkeyPatch) -> None:
    """The production settings: everything hosted, with keys that would fail if anyone used them."""
    for name, value in {
        "VERCEL_ENV": "production",
        "RAGBOT_OFFLINE": "0",
        "DIVERSIFIED_VECTOR_STORE": "pinecone",
        "DIVERSIFIED_EMBEDDINGS": "pinecone",
        "DIVERSIFIED_RERANKER": "pinecone",
        "DIVERSIFIED_SPARSE_EMBEDDINGS": "none",
        "PINECONE_INDEX_NAME": "diversified",
        "PINECONE_API_KEY": "not-a-real-key",
        "RAGBOT_PROVIDER": "lithosai",
        "LITHOSAI_API_KEY": "not-a-real-key",
        "RAGBOT_BFF_HMAC_SECRET": _SIGNING_KEY,
    }.items():
        monkeypatch.setenv(name, value)
    for name in ("LOGFIRE_TOKEN", "LOGFIRE_API_KEY", "DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr("api.app._ensure_production_database", lambda _db: None)


@pytest.fixture
def no_network(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    """Make every outbound connection fail, and remember who tried."""
    attempts: list[str] = []

    def refuse(*args: Any, **_kwargs: Any) -> Any:
        attempts.append(repr(args[-1] if args else "?"))
        raise OSError("network access is blocked in this test")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket.socket, "connect_ex", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    yield attempts


def test_app_starts_and_serves_first_pages_without_any_outbound_connection(
    hosted_production: None, no_network: list[str], tmp_path: Path
) -> None:
    app = create_app(f"sqlite:///{tmp_path / 'startup.db'}")
    try:
        assert isinstance(app.state.retrieval, ResilientRetrievalService)
        with TestClient(app) as client:
            assert client.get("/health").status_code == 200
            curriculum = client.get("/api/curriculum", headers=_HEADERS)
            assert curriculum.status_code == 200
            assert len(curriculum.json()["tracks"]) == 7
            assert client.get("/api/classroom/session.1_00_preview", headers=_HEADERS).status_code == 200
            assert client.get("/api/mastery", headers=_HEADERS).status_code in {200, 404}
        assert no_network == []
    finally:
        app.state.db.close()


def test_a_search_with_the_network_down_still_finds_passages(
    hosted_production: None, no_network: list[str], tmp_path: Path
) -> None:
    from core.domain import Query

    app = create_app(f"sqlite:///{tmp_path / 'startup.db'}")
    try:
        trace = app.state.retrieval.search_with_trace(
            Query(text="what is accrual accounting", tracks=["track.1_accounting"])
        )
        assert trace.hits
        assert trace.served_by == "local_fallback"
        assert no_network  # it did try the hosted service first
    finally:
        app.state.db.close()


def test_a_deployment_without_the_fallback_index_says_so_at_once(
    hosted_production: None, caplog: pytest.LogCaptureFixture, tmp_path: Path
) -> None:
    """Otherwise a packaging mistake would stay hidden until the day hosted search is down."""
    for index_path, reported in ((tmp_path / "05_index.jsonl", True), (None, False)):
        caplog.clear()
        create_app(f"sqlite:///{tmp_path / 'startup.db'}", index_path=index_path)
        assert ("LOCAL_INDEX_MISSING" in caplog.text) is reported


def _run_fresh(script: str, tmp_path: Path, **settings: str) -> str:
    """Run a script in a new interpreter, where nothing is imported yet, and return all it prints and logs."""
    result = subprocess.run(
        [sys.executable, "-c", script],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        check=True,
        env={"PATH": "/usr/bin:/bin", "DATABASE_URL": f"sqlite:///{tmp_path / 'entry.db'}", **settings},
    )
    return result.stdout.strip()


def test_a_short_test_loads_no_ai_library(tmp_path: Path) -> None:
    """Making and grading one needs no model, so on a cold server nobody waits for those imports."""
    script = """
import sys
from fastapi.testclient import TestClient
from app import app
http = TestClient(app, headers={"x-learner-id": "somebody"})
http.put("/api/curriculum/preferences", json={"unlock_all": True})
test = http.post("/api/assessment/create", json={"session_id": "session.1_00_preview"}).json()
result = http.post(f"/api/assessment/{test['assessment_id']}/submit").json()
print(len(result["questions"]), [m for m in ("openai", "pydantic_ai") if m in sys.modules])
"""
    assert _run_fresh(script, tmp_path, RAGBOT_OFFLINE="1") == "5 []"


def test_importing_the_entrypoint_loads_no_provider_sdk(tmp_path: Path) -> None:
    """Provider SDKs are the slowest imports; the first page needs none of them."""
    script = "import sys; import app; print([m for m in ('pinecone', 'openai', 'pydantic_ai') if m in sys.modules])"
    hosted = {
        "DIVERSIFIED_VECTOR_STORE": "pinecone",
        "DIVERSIFIED_EMBEDDINGS": "pinecone",
        "DIVERSIFIED_RERANKER": "pinecone",
        "DIVERSIFIED_SPARSE_EMBEDDINGS": "none",
        "PINECONE_API_KEY": "not-a-real-key",
    }
    assert _run_fresh(script, tmp_path, **hosted) == "[]"


def test_a_question_can_arrive_while_the_ai_libraries_load(tmp_path: Path) -> None:
    """Two threads that import Pydantic AI through different parts deadlock, and Python fails one of them."""
    script = """
import sys, time
import app
from fastapi.testclient import TestClient

client = TestClient(app.app)
lesson = "/api/classroom/session.1_00_preview"
opened = client.get(lesson)  # starts loading them in the background
while "pydantic_ai" not in sys.modules:
    time.sleep(0.0005)
asked = client.post(lesson + "/ask", json={"step": 1, "message": "hi", "client_turn_id": "t"})
print(opened.status_code, asked.status_code)
"""
    assert _run_fresh(script, tmp_path, RAGBOT_OFFLINE="1") == "200 200"


class _Statements:
    """Counts connections and statements that reach the database."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.sql: list[str] = []
        execute = Connection.execute

        def recorded(conn: Connection, sql: str, params: Any = ()) -> Any:
            self.sql.append(" ".join(sql.split()))
            return execute(conn, sql, params)

        monkeypatch.setattr(Connection, "execute", recorded)


def test_an_up_to_date_database_costs_one_query_at_startup(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'ready.db'}")
    catalog = load_curriculum()
    assert prepare_database(db, catalog) == "updated"

    statements = _Statements(monkeypatch)
    assert prepare_database(db, catalog) == "current"
    assert len(statements.sql) == 1
    assert statements.sql[0].startswith("SELECT")


def test_changed_content_is_seeded_at_startup(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'stale.db'}")
    catalog = load_curriculum()
    prepare_database(db, catalog)
    with db.transaction() as conn:
        conn.execute("UPDATE seed_metadata SET value = 'older' WHERE key = 'curriculum_hash'")
    assert prepare_database(db, catalog) == "updated"
    assert prepare_database(db, catalog) == "current"


def test_an_unreachable_database_does_not_stop_the_app(caplog: pytest.LogCaptureFixture) -> None:
    # Port 1 on this machine refuses connections at once, like a database that is down.
    db = Database("postgresql://nobody:nothing@127.0.0.1:1/nowhere")
    with caplog.at_level(logging.ERROR, logger="persistence.startup"):
        assert prepare_database(db, load_curriculum()) == "unreachable"
    assert "DATABASE_UNREACHABLE" in caplog.text
    assert "nothing" not in caplog.text  # never log credentials


def test_a_failed_update_stops_a_developer_but_not_the_site(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, tmp_path: Path
) -> None:
    broken = tmp_path / "migrations"
    broken.mkdir()
    (broken / "001_broken.sql").write_text("CREATE TABEL oops (id INTEGER);", encoding="utf-8")
    db = Database(f"sqlite:///{tmp_path / 'broken.db'}")
    catalog = load_curriculum()

    monkeypatch.delenv("VERCEL_ENV", raising=False)
    with pytest.raises(sqlite3.OperationalError):
        prepare_database(db, catalog, migrations_dir=broken)

    monkeypatch.setenv("VERCEL_ENV", "production")
    with caplog.at_level(logging.ERROR, logger="persistence.startup"):
        assert prepare_database(db, catalog, migrations_dir=broken) == "failed"
    assert "DATABASE_UPDATE_FAILED" in caplog.text


class _SharedServer:
    """Plays a Postgres server that is already seeded, and records what each connection does, in order."""

    def __init__(self) -> None:
        self.events: list[tuple[int, str]] = []
        self.connections = 0
        self.seeded = [("curriculum_hash", compute_content_hash())]

    def connect(self) -> tuple[Any, bool]:
        self.connections += 1
        number, events, seeded = self.connections, self.events, self.seeded

        class Raw:
            description = (("key",), ("value",))

            def cursor(self) -> Raw:
                return self

            def execute(self, sql: str, _params: Any) -> None:
                events.append((number, sql))

            def fetchall(self) -> list[tuple[str, str]]:
                return seeded

            def commit(self) -> None:
                events.append((number, "COMMIT"))

            def rollback(self) -> None:
                events.append((number, "ROLLBACK"))

            def close(self) -> None:
                pass

        return Raw(), True


def test_instances_that_start_together_seed_one_after_the_other(monkeypatch: pytest.MonkeyPatch) -> None:
    """Without the lock, two first starts insert the same rows and one of them crashes."""
    server = _SharedServer()
    db = Database("postgresql://nobody@db.invalid/shared")
    monkeypatch.setattr(db, "_connect", server.connect)

    result = sync_seed_if_needed(db, load_curriculum())

    assert not result.curriculum_seeded
    lock = next(i for i, (_, sql) in enumerate(server.events) if "pg_advisory_xact_lock" in sql)
    read = next(i for i, (_, sql) in enumerate(server.events) if "FROM seed_metadata" in sql)
    released = server.events.index((server.events[lock][0], "COMMIT"))
    assert lock < read < released
    assert any("lock_timeout" in sql for _, sql in server.events[:lock])  # nobody waits forever
