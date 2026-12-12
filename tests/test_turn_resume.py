"""Tests for SSE event IDs, keepalive heartbeats, decoupled background turns, APNs trigger, and Last-Event-ID resume."""

from __future__ import annotations

import asyncio
import json
import sqlite3
import threading
import time
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from ragbot import server
from ragbot.config import REPO_ROOT, Settings
from ragbot.course import storage
from ragbot.course.apns import ApnsDispatcher, encode_p8_private_key
from ragbot.course.catalog import COURSES
from ragbot.course.storage import (
    PG_DELETE_EXCESS_CHECKPOINTS,
    PG_DELETE_EXPIRED_CHECKPOINTS,
    PG_SCHEMA,
    PG_SELECT_TURN_CHECKPOINT,
    PG_UPSERT_TURN_CHECKPOINT,
    TURN_CHECKPOINTS_PER_LEARNER_MAX,
    PostgresStateStore,
    SQLiteStateStore,
)
from ragbot.server import SSE_KEEPALIVE_FRAME, _frame, create_app
from tests.test_course_api import StubRetriever, stub_chunk
from tests.test_serverless_assessments import OFFLINE_MODELS

SAMPLE_P8 = encode_p8_private_key(0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721)
LESSON = COURSES[0].lessons[0]  # Course 1, Lesson 1: always unlocked for a fresh learner
LESSON_ID = LESSON.id
LESSON_TURN_URL = f"/api/course/lessons/{LESSON_ID}/turn"


def parse_sse(text: str) -> tuple[list[dict[str, Any]], int]:
    """Parse SSE blocks including optional ``id:`` lines and count ``: ping`` comment heartbeats."""
    frames: list[dict[str, Any]] = []
    pings = 0
    for block in text.split("\n\n"):
        if not block:
            continue
        if block.startswith(":"):
            pings += 1
            continue
        event_id: str | None = None
        event_name: str | None = None
        data_lines: list[str] = []
        for line in block.split("\n"):
            if line.startswith("id: "):
                event_id = line[4:]
            elif line.startswith("event: "):
                event_name = line[7:]
            elif line.startswith("data: "):
                data_lines.append(line[6:])
        assert event_name is not None, f"missing event in block {block!r}"
        frames.append({"id": event_id, "event": event_name, "data": json.loads("\n".join(data_lines))})
    return frames, pings


class _GateRetriever(StubRetriever):
    """Stub retriever that signals when search begins and blocks until ``release`` is set."""

    def __init__(self, entered: threading.Event, release: threading.Event) -> None:
        super().__init__(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)])
        self.entered = entered
        self.release = release

    def search(self, query: str, **kwargs: Any) -> Any:
        self.entered.set()
        self.release.wait(timeout=10.0)
        return super().search(query, **kwargs)


# ---------------------------------------------------------------------------------------------------------------
# _frame backwards compatibility & keepalive heartbeats
# ---------------------------------------------------------------------------------------------------------------


def test_frame_keeps_exact_two_line_format_without_event_id_and_adds_id_when_set() -> None:
    plain = _frame("phase", {"phase": "retrieving"})
    assert plain == 'event: phase\ndata: {"phase": "retrieving"}\n\n'
    with_id = _frame("phase", {"phase": "retrieving"}, event_id="turn-1:1")
    assert with_id == 'id: turn-1:1\nevent: phase\ndata: {"phase": "retrieving"}\n\n'


def test_sse_keepalive_heartbeats_emit_during_slow_turns(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(server, "SSE_KEEPALIVE_SECONDS", 0.02)
    entered = threading.Event()
    release = threading.Event()

    def unblocker() -> None:
        entered.wait(timeout=5.0)
        time.sleep(0.08)
        release.set()

    thread = threading.Thread(target=unblocker, daemon=True)
    thread.start()

    app = create_app(
        Settings(offline=True, state_db_path=tmp_path / "ping.db"),
        REPO_ROOT,
        course_retriever=_GateRetriever(entered, release),
    )
    client = TestClient(app)
    res = client.post(LESSON_TURN_URL, json={"action": "welcome_lesson"}, headers={"x-learner-id": "ada"})
    thread.join(timeout=5.0)

    assert res.status_code == 200
    assert SSE_KEEPALIVE_FRAME in res.text
    frames, pings = parse_sse(res.text)
    assert pings >= 1
    assert frames[-1]["event"] == "done"


# ---------------------------------------------------------------------------------------------------------------
# Turn checkpoints: SQLite & Postgres CRUD, 10-per-learner cap, 3600s TTL, cross-learner isolation
# ---------------------------------------------------------------------------------------------------------------


def test_sqlite_turn_checkpoints_cap_ttl_and_isolation(tmp_path: Path) -> None:
    db_path = tmp_path / "cp.db"
    store = SQLiteStateStore(db_path)

    for i in range(1, 13):
        store.save_turn_checkpoint(
            "ada",
            turn_id=f"turn-{i:02d}",
            lesson_id=LESSON_ID,
            step_id=LESSON.steps[0].id,
            status="done",
            last_seq=2,
            events=[
                {"seq": 1, "event": "phase", "data": {"phase": "retrieving"}},
                {"seq": 2, "event": "done", "data": {}},
            ],
        )

    # Cap 10 per learner: oldest 2 pruned.
    assert store.load_turn_checkpoint("ada", "turn-01") is None
    assert store.load_turn_checkpoint("ada", "turn-02") is None
    latest = store.load_turn_checkpoint("ada", "turn-12")
    assert latest is not None
    assert latest["turn_id"] == "turn-12" and latest["status"] == "done" and latest["last_seq"] == 2
    assert store.load_turn_checkpoint("eve", "turn-12") is None  # cross-learner isolated

    # Expired checkpoint (> 3600s) is unreadable.
    expired_stamp = (datetime.now(UTC) - timedelta(seconds=3605)).isoformat(timespec="microseconds")
    with closing(sqlite3.connect(db_path)) as conn, conn:
        conn.execute("UPDATE turn_checkpoints SET updated_at = ? WHERE turn_id = 'turn-12'", (expired_stamp,))
    assert store.load_turn_checkpoint("ada", "turn-12") is None


def test_postgres_turn_checkpoint_round_trip() -> None:
    rows: dict[str, dict[str, Any]] = {}

    class _Cur:
        def __init__(self) -> None:
            self.row: tuple[Any, ...] | None = None

        def __enter__(self) -> _Cur:
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

        def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
            if sql == storage.PG_SCHEMA_LOCK or sql in PG_SCHEMA:
                return
            if sql == PG_UPSERT_TURN_CHECKPOINT:
                tid, learner, lesson, step, status, last_seq, events_json, updated_at = params
                rows[tid] = {
                    "turn_id": tid,
                    "learner_id": learner,
                    "lesson_id": lesson,
                    "step_id": step,
                    "status": status,
                    "last_seq": last_seq,
                    "events_json": json.loads(events_json),  # Postgres JSONB returns decoded list
                    "updated_at": updated_at,
                }
            elif sql == PG_DELETE_EXPIRED_CHECKPOINTS:
                (cutoff,) = params
                for tid in [k for k, v in rows.items() if v["updated_at"] < cutoff]:
                    del rows[tid]
            elif sql == PG_DELETE_EXCESS_CHECKPOINTS:
                learner, _same, limit = params
                own = sorted(
                    (k for k, v in rows.items() if v["learner_id"] == learner),
                    key=lambda k: (rows[k]["updated_at"], k),
                    reverse=True,
                )
                for tid in own[limit:]:
                    del rows[tid]
            elif sql == PG_SELECT_TURN_CHECKPOINT:
                tid, learner, cutoff = params
                rec = rows.get(tid)
                if rec is not None and rec["learner_id"] == learner and rec["updated_at"] >= cutoff:
                    self.row = (
                        rec["turn_id"],
                        rec["learner_id"],
                        rec["lesson_id"],
                        rec["step_id"],
                        rec["status"],
                        rec["last_seq"],
                        rec["events_json"],
                        rec["updated_at"],
                    )
                else:
                    self.row = None
            else:
                raise AssertionError(f"Unexpected SQL: {sql}")

        def fetchone(self) -> tuple[Any, ...] | None:
            return self.row

    class _Conn:
        def __enter__(self) -> _Conn:
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

        def cursor(self) -> _Cur:
            return _Cur()

    store = PostgresStateStore("postgresql://u:p@host/db", connect_fn=lambda _dsn: _Conn())
    for i in range(1, TURN_CHECKPOINTS_PER_LEARNER_MAX + 3):
        store.save_turn_checkpoint(
            "ada",
            turn_id=f"pg-turn-{i:02d}",
            lesson_id=LESSON_ID,
            step_id=None,
            status="done",
            last_seq=1,
            events=[{"seq": 1, "event": "done", "data": {}}],
        )
    assert len(rows) == TURN_CHECKPOINTS_PER_LEARNER_MAX
    loaded = store.load_turn_checkpoint("ada", f"pg-turn-{TURN_CHECKPOINTS_PER_LEARNER_MAX + 2:02d}")
    assert loaded is not None and loaded["events"] == [{"seq": 1, "event": "done", "data": {}}]
    assert store.load_turn_checkpoint("eve", f"pg-turn-{TURN_CHECKPOINTS_PER_LEARNER_MAX + 2:02d}") is None


# ---------------------------------------------------------------------------------------------------------------
# Resumable turns: decoupled execution on disconnect, _saved_state(), APNs dispatch, & Last-Event-ID replay
# ---------------------------------------------------------------------------------------------------------------


def test_resumable_turn_disconnect_finishes_in_background_saves_state_and_dispatches_apns(tmp_path: Path) -> None:
    db_path = tmp_path / "resume.db"
    store = SQLiteStateStore(db_path)
    store.upsert_push_token(
        "ada",
        token="cd" * 32,
        kind="live_activity_update",
        bundle_id="com.diversified.app",
        environment="sandbox",
        activity_id=LESSON_ID,
    )

    apns_calls: list[httpx.Request] = []
    apns_done = asyncio.Event()

    def apns_handler(req: httpx.Request) -> httpx.Response:
        apns_calls.append(req)
        apns_done.set()
        return httpx.Response(200)

    settings = Settings(
        offline=False,
        pinecone_api_key="pc-test",
        lithosai_api_key="li-test",
        state_db_path=db_path,
        apns_key_id="KEY1234567",
        apns_team_id="TEAM123456",
        apns_private_key=SAMPLE_P8,
    )
    apns = ApnsDispatcher(settings, transport=httpx.MockTransport(apns_handler), clock=lambda: 1_765_500_000.0)
    entered = threading.Event()
    release = threading.Event()
    app = create_app(
        settings,
        REPO_ROOT,
        course_retriever=_GateRetriever(entered, release),
        course_models=OFFLINE_MODELS,
        apns_dispatcher=apns,
    )

    async def scenario() -> None:
        # 1. Invoke the real ASGI app directly so we can deliver an exact Starlette `http.disconnect`
        #    right after frame 1 (`id: turn-bg-001:1`), matching real uvicorn/iOS socket suspension.
        body_bytes = json.dumps({"action": "welcome_lesson"}).encode("utf-8")
        request_sent = False
        disconnect = asyncio.Event()
        status_code: int | None = None
        response_headers: dict[str, str] = {}
        received_chunks: list[str] = []

        async def receive() -> dict[str, Any]:
            nonlocal request_sent
            if not request_sent:
                request_sent = True
                return {"type": "http.request", "body": body_bytes, "more_body": False}
            await disconnect.wait()
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                for k, v in message.get("headers", ()):
                    response_headers[k.decode("latin-1").lower()] = v.decode("latin-1")
            elif message["type"] == "http.response.body":
                chunk = message.get("body", b"").decode("utf-8")
                if chunk:
                    received_chunks.append(chunk)
                    if "id: turn-bg-001:1\n" in "".join(received_chunks):
                        # Simulate iOS RunningBoard severing TCP right after first frame!
                        disconnect.set()

        scope: dict[str, Any] = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": LESSON_TURN_URL,
            "raw_path": LESSON_TURN_URL.encode("ascii"),
            "query_string": b"",
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body_bytes)).encode("ascii")),
                (b"x-learner-id", b"ada"),
                (b"x-turn-id", b"turn-bg-001"),
                (b"x-turn-resumable", b"1"),
                (b"x-client-platform", b"ios-native"),
            ],
            "client": ("127.0.0.1", 50000),
            "server": ("testserver", 80),
        }
        await app(scope, receive, send)

        assert status_code == 200
        assert response_headers.get("x-turn-id") == "turn-bg-001"
        assert "id: turn-bg-001:1\n" in "".join(received_chunks)

        run = app.state.turn_bus.get("turn-bg-001")
        assert run is not None and run.client_disconnected is True and not run.is_finished

        # 2. Release blocked retriever: detached worker finishes turn, saves learner state, writes checkpoint, sends APNs!
        release.set()
        await asyncio.wait_for(apns_done.wait(), timeout=5.0)
        assert run.is_finished and run.status == "done"

        # Verify progress was committed via _saved_state() despite disconnect.
        saved_state = SQLiteStateStore(db_path).load("ada")
        assert LESSON_ID in saved_state.lessons
        assert saved_state.lessons[LESSON_ID].status == "in_progress"

        # Verify APNs Live Activity update was sent once.
        assert len(apns_calls) == 1
        apns_body = json.loads(apns_calls[0].content.decode("utf-8"))
        assert apns_body["aps"]["event"] == "update"
        assert apns_body["aps"]["content-state"]["sessionStartedAtEpoch"] > 0

        # 3. Client wakes up and replays missed events with Last-Event-ID: turn-bg-001:1.
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            replayed = await client.get(
                "/api/course/turns/turn-bg-001/events",
                headers={"x-learner-id": "ada", "last-event-id": "turn-bg-001:1"},
            )
            assert replayed.status_code == 200
            frames, _ = parse_sse(replayed.text)
            assert all(int(frame["id"].split(":")[1]) > 1 for frame in frames)
            event_names = [frame["event"] for frame in frames]
            assert "lesson_state" in event_names and "answer" in event_names and event_names[-1] == "done"

            # 4. Cross-learner & unknown turn IDs return 404.
            stolen = await client.get(
                "/api/course/turns/turn-bg-001/events",
                headers={"x-learner-id": "eve"},
            )
            assert stolen.status_code == 404
            missing = await client.get(
                "/api/course/turns/no-such-turn/events",
                headers={"x-learner-id": "ada"},
            )
            assert missing.status_code == 404

    asyncio.run(scenario())


def test_foreground_ios_native_connected_turn_never_dispatches_apns_and_replays_from_cold_start(tmp_path: Path) -> None:
    db_path = tmp_path / "fg.db"
    store = SQLiteStateStore(db_path)
    store.upsert_push_token(
        "ada",
        token="ef" * 32,
        kind="live_activity_update",
        bundle_id="com.diversified.app",
        environment="production",
        activity_id=LESSON_ID,
    )
    apns_calls: list[httpx.Request] = []
    settings = Settings(
        offline=False,
        pinecone_api_key="pc-test",
        lithosai_api_key="li-test",
        state_db_path=db_path,
        apns_key_id="KEY1234567",
        apns_team_id="TEAM123456",
        apns_private_key=SAMPLE_P8,
    )
    apns = ApnsDispatcher(
        settings,
        transport=httpx.MockTransport(lambda req: (apns_calls.append(req), httpx.Response(200))[1]),
        clock=lambda: 1_765_500_000.0,
    )
    first_app = create_app(
        settings,
        REPO_ROOT,
        course_retriever=StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)]),
        course_models=OFFLINE_MODELS,
        apns_dispatcher=apns,
    )
    first_client = TestClient(first_app)
    res = first_client.post(
        LESSON_TURN_URL,
        json={"action": "welcome_lesson"},
        headers={
            "x-learner-id": "ada",
            "x-turn-id": "turn-fg-001",
            "x-turn-resumable": "1",
            "x-client-platform": "ios-native",
        },
    )
    assert res.status_code == 200
    frames, _ = parse_sse(res.text)
    assert frames[0]["id"] == "turn-fg-001:1"
    assert frames[-1]["event"] == "done"
    # Connected foreground ios-native client NEVER receives redundant APNs push.
    assert apns_calls == []

    # Cold-start second server instance (empty in-memory turn_bus) replays milestone frames from SQLite turn_checkpoints!
    second_app = create_app(
        settings,
        REPO_ROOT,
        course_retriever=StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)]),
        course_models=OFFLINE_MODELS,
    )
    second_client = TestClient(second_app)
    # Ask for everything after seq 1:
    replayed = second_client.get(
        "/api/course/turns/turn-fg-001/events",
        headers={"x-learner-id": "ada", "last-event-id": "turn-fg-001:1"},
    )
    assert replayed.status_code == 200
    cold_frames, _ = parse_sse(replayed.text)
    names = [frame["event"] for frame in cold_frames]
    assert "answer_delta" not in names  # only milestone events persisted in DB
    assert "lesson_state" in names and "answer" in names and "a2ui" in names and names[-1] == "done"
    # Cross-learner on cold start is also 404.
    assert second_client.get("/api/course/turns/turn-fg-001/events", headers={"x-learner-id": "eve"}).status_code == 404


def test_cold_start_polling_for_running_checkpoint_and_error_turn_resume(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(server, "TURN_POLL_INTERVAL_SECONDS", 0.02)
    monkeypatch.setattr(server, "TURN_POLL_MAX_SECONDS", 2.0)
    db_path = tmp_path / "poll.db"
    store = SQLiteStateStore(db_path)
    store.save_turn_checkpoint(
        "ada",
        turn_id="turn-poll-1",
        lesson_id=LESSON_ID,
        step_id=LESSON.steps[0].id,
        status="running",
        last_seq=1,
        events=[{"seq": 1, "event": "phase", "data": {"phase": "retrieving"}}],
    )

    def finish_later() -> None:
        time.sleep(0.05)
        store.save_turn_checkpoint(
            "ada",
            turn_id="turn-poll-1",
            lesson_id=LESSON_ID,
            step_id=LESSON.steps[0].id,
            status="done",
            last_seq=2,
            events=[
                {"seq": 1, "event": "phase", "data": {"phase": "retrieving"}},
                {"seq": 2, "event": "done", "data": {}},
            ],
        )

    worker = threading.Thread(target=finish_later, daemon=True)
    worker.start()

    client = TestClient(create_app(Settings(offline=True, state_db_path=db_path), REPO_ROOT))
    res = client.get(
        "/api/course/turns/turn-poll-1/events",
        headers={"x-learner-id": "ada", "last-event-id": "turn-poll-1:1"},
    )
    worker.join(timeout=5.0)
    assert res.status_code == 200
    frames, pings = parse_sse(res.text)
    assert pings >= 1
    assert [f["event"] for f in frames] == ["done"]
    assert frames[0]["id"] == "turn-poll-1:2"

    # Bad turn_id characters -> 404
    assert client.get("/api/course/turns/bad%20turn%20id/events", headers={"x-learner-id": "ada"}).status_code == 404


def test_chat_stream_emits_keepalive_pings_during_slow_pipeline(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(server, "SSE_KEEPALIVE_SECONDS", 0.02)
    from tests.test_server import FakeLLM, answer_trace

    def slow_pipeline(
        question: str, filters: Any = None, *, settings: Any = None, history: Any = (), on_phase: Any = None
    ) -> Any:
        on_phase("retrieving")
        time.sleep(0.06)
        on_phase("generating")
        return answer_trace()

    client = TestClient(
        create_app(
            Settings(offline=True),
            tmp_path,
            pipeline=slow_pipeline,
            llm_factory=lambda _s: FakeLLM(),
        )
    )
    res = client.post("/api/chat/stream", json={"question": "What is survivor bias?"})
    assert res.status_code == 200
    frames, pings = parse_sse(res.text)
    assert pings >= 1
    assert frames[-1]["event"] == "done"
