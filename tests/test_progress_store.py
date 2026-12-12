"""V2-M3 (v2 SPEC 6): the ProgressStore protocol and its SQLite and Postgres backends, the HMAC-signed learner
identity the Next.js BFF forwards, and the sequential Course 1 -> N / Lesson 1 -> N unlocking with Unlock All.

Postgres runs on FakePostgres, a psycopg-shaped fake driver: no test needs a server or the network.
"""

from __future__ import annotations

import copy
import json
from datetime import datetime
from typing import Any

import psycopg
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from starlette.requests import Request

from ragbot.config import REPO_ROOT, Settings
from ragbot.course import storage
from ragbot.course.catalog import COURSES
from ragbot.course.models import (
    DEFAULT_LEARNER_ID,
    CourseJourneySummary,
    CourseSpec,
    LearnerCourseState,
    LessonProgress,
    LessonSpec,
)
from ragbot.course.state import course_journey, is_lesson_unlocked, lesson_requirements, set_unlock_all_mode
from ragbot.course.storage import (
    CONNECT_TIMEOUT_SECONDS,
    PG_CREATE_TABLE,
    PG_DELETE_EXCESS,
    PG_DELETE_EXPIRED,
    PG_INSERT_ASSESSMENT,
    PG_LOCK_ASSESSMENT,
    PG_MARK_GRADED,
    PG_SCHEMA,
    PG_SELECT,
    PG_SELECT_ASSESSMENT,
    PG_UPSERT,
    PostgresStateStore,
    ProgressStore,
    ProgressStoreUnavailable,
    SQLiteStateStore,
    open_state_store,
)
from ragbot.server import INVALID_LEARNER_SIGNATURE, create_app, learner_signature, resolve_request_learner_id
from tests.test_answer import settings as live_settings

DSN = "postgresql://tutor:s3cret-password@db.internal:5432/ragbot"
PASSWORD = "s3cret-password"
PROGRESS = "/api/course/progress"
SECRET = "bff-test-secret"
# HMAC-SHA256(SECRET, SIGNED_USER), hex. web/src/app/api/rag/[...path]/route.test.ts pins the same vector for the
# BFF's node:crypto signer, so the BFF and FastAPI are held to one signature.
SIGNED_USER = "user_01HBFFTEST"
SIGNED_USER_SIG = "5fd5b1ca0e3c6cbb97f2ed396f9866a5c86e1566121dee94c54897b1682aaf81"
STORE_DOWN = "The progress store (DATABASE_URL) cannot be read or written. Check the server log."


# ---------------------------------------------------------------------------------------------------------------
# A fake psycopg driver: in-memory learner_state and course_assessments tables, transactions, the store's statements
# ---------------------------------------------------------------------------------------------------------------


class FakePostgres:
    """``connect(dsn)`` gives a FakeConnection on the shared tables. JSONB values are kept decoded, as psycopg
    returns them. ``fail_on`` makes any statement containing it raise psycopg.OperationalError; ``dropped`` makes
    every statement but the DDL raise psycopg's UndefinedTable until the DDL has run again."""

    def __init__(self) -> None:
        self.rows: dict[str, tuple[Any, datetime]] = {}
        self.tests: dict[str, dict[str, Any]] = {}  # course_assessments, by assessment_id
        self.profiles: dict[str, tuple[Any, ...]] = {}
        self.attempts: dict[str, tuple[Any, ...]] = {}
        self.dropped = False
        self.statements: list[str] = []
        self.connections: list[FakeConnection] = []
        self.dsns: list[str] = []
        self.fail_on: str | None = None

    def connect(self, dsn: str) -> FakeConnection:
        self.dsns.append(dsn)
        connection = FakeConnection(self)
        self.connections.append(connection)
        return connection


class FakeConnection:
    """psycopg 3's connection context: commit when the block succeeds, roll back when it raises; then close."""

    def __init__(self, database: FakePostgres) -> None:
        self.database = database
        self.pending: dict[str, tuple[Any, datetime]] = {}
        self.tests = copy.deepcopy(database.tests)  # this transaction's view of course_assessments
        self.profiles = database.profiles.copy()
        self.attempts = database.attempts.copy()
        self.recreated = False
        self.committed = self.rolled_back = self.closed = False

    def __enter__(self) -> FakeConnection:
        return self

    def __exit__(self, exc_type: object, exc: object, traceback: object) -> None:
        if exc_type is None:
            self.database.rows.update(self.pending)
            self.database.tests = self.tests
            self.database.profiles = self.profiles
            self.database.attempts = self.attempts
            self.database.dropped = self.database.dropped and not self.recreated
            self.committed = True
        else:
            self.rolled_back = True
        self.closed = True

    def cursor(self) -> FakeCursor:
        return FakeCursor(self)


class FakeCursor:
    def __init__(self, connection: FakeConnection) -> None:
        self.connection = connection
        self.row: tuple[Any, ...] | None = None
        self.rows: list[tuple[Any, ...]] = []

    def __enter__(self) -> FakeCursor:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        database = self.connection.database
        database.statements.append(sql)
        if database.fail_on is not None and database.fail_on in sql:
            raise psycopg.OperationalError("server closed the connection unexpectedly")
        if sql == storage.PG_SCHEMA_LOCK:
            return
        if sql in PG_SCHEMA:
            self.connection.recreated = True
            return
        if database.dropped and not self.connection.recreated:
            raise psycopg.errors.UndefinedTable('relation "learner_state" does not exist')
        if sql in (PG_SELECT, storage.PG_LOCK_STATE):
            (key,) = params
            found = self.connection.pending.get(key) or database.rows.get(key)
            self.row = None if found is None else (found[0],)
            return
        if sql == storage.PG_SEED_STATE:
            key, updated_at = params
            if key not in database.rows:
                self.connection.pending.setdefault(key, ({}, updated_at))
            return
        if sql == storage.PG_UPSERT_PROFILE:
            key, *_profile = params
            self.connection.profiles[key] = params
            return
        if sql == storage.PG_INSERT_ATTEMPT:
            key, _, assessment_id, *_attempt = params
            assert key in self.connection.profiles  # the profile foreign key
            self.connection.attempts.setdefault(assessment_id, params)
            return
        if sql == storage.PG_SELECT_ATTEMPTS:
            key, limit, offset = params
            owned = sorted(
                (attempt for attempt in self.connection.attempts.values() if attempt[0] == key),
                key=lambda attempt: (attempt[7], attempt[2]),
                reverse=True,
            )
            self.rows = [(*attempt[1:6], attempt[7]) for attempt in owned[offset : offset + limit]]
            return
        if sql != PG_UPSERT:
            return self._assessments(sql, params)
        key, state_json, updated_at = params
        assert isinstance(state_json, str)
        assert isinstance(updated_at, datetime) and updated_at.tzinfo is not None  # TIMESTAMPTZ
        self.connection.pending[key] = (json.loads(state_json), updated_at)

    def _assessments(self, sql: str, params: tuple[Any, ...]) -> None:
        """The store's statements on course_assessments."""
        tests = self.connection.tests
        if sql == PG_INSERT_ASSESSMENT:
            assessment_id, learner, lesson, assessment_json, created_at = params
            assert isinstance(created_at, datetime) and created_at.tzinfo is not None  # TIMESTAMPTZ
            assert assessment_id not in tests, "assessment_id is the primary key"
            tests[assessment_id] = {
                "learner_id": learner,
                "lesson_id": lesson,
                "assessment_json": json.loads(assessment_json),
                "graded_digest": None,
                "created_at": created_at,
            }
        elif sql == PG_DELETE_EXPIRED:
            (cutoff,) = params
            for assessment_id in [key for key, row in tests.items() if row["created_at"] < cutoff]:
                del tests[assessment_id]
        elif sql == PG_DELETE_EXCESS:
            learner, same_learner, limit = params
            assert learner == same_learner
            own = sorted(
                (key for key, row in tests.items() if row["learner_id"] == learner),
                key=lambda key: (tests[key]["created_at"], key),
                reverse=True,
            )
            for assessment_id in own[limit:]:
                del tests[assessment_id]
        elif sql in (PG_SELECT_ASSESSMENT, PG_LOCK_ASSESSMENT):
            assessment_id, learner, cutoff = params
            row = tests.get(assessment_id)
            found = row is not None and row["learner_id"] == learner and row["created_at"] >= cutoff
            self.row = (
                (row["assessment_json"], row["graded_digest"], row["created_at"]) if row is not None and found else None
            )
        else:
            assert sql == PG_MARK_GRADED, sql
            digest, assessment_id, learner = params
            row = tests[assessment_id]
            assert row["learner_id"] == learner and row["graded_digest"] is None  # the store locked and checked it
            row["graded_digest"] = digest

    def fetchone(self) -> tuple[Any, ...] | None:
        return self.row

    def fetchall(self) -> list[tuple[Any, ...]]:
        return self.rows


@pytest.fixture
def postgres() -> FakePostgres:
    return FakePostgres()


def pg_store(database: FakePostgres) -> PostgresStateStore:
    return PostgresStateStore(DSN, connect_fn=database.connect)


def progressed(learner_id: str = "ada", *, unlock_all: bool = False) -> LearnerCourseState:
    lesson = _ordered(COURSES[0])[0]
    return LearnerCourseState(
        learner_id=learner_id,
        lessons={lesson.id: LessonProgress(lesson_id=lesson.id, status="passed", mastered=True, best_score=0.8)},
        last_lesson_id=lesson.id,
        unlock_all_mode=unlock_all,
    )


def warnings_logged(capfire) -> list[dict[str, Any]]:
    return [
        span
        for span in capfire.exporter.exported_spans_as_dict()
        if span["name"].startswith("Unreadable course progress")
    ]


# ---------------------------------------------------------------------------------------------------------------
# The ProgressStore protocol
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("backend", ["sqlite", "postgres"])
def test_each_backend_is_a_progress_store_that_keeps_progress_and_unlock_all(backend, tmp_path, postgres):
    store: ProgressStore = SQLiteStateStore(tmp_path / "progress.db") if backend == "sqlite" else pg_store(postgres)
    assert isinstance(store, ProgressStore)
    assert store.backend_name == backend

    assert store.load("ada") == LearnerCourseState(learner_id="ada")  # nothing saved yet
    saved = store.save("ada", progressed("someone-else", unlock_all=True))
    assert saved == progressed("ada", unlock_all=True)  # the row's learner owns what is stored
    assert store.load("ada") == saved
    assert store.load("ada").unlock_all_mode is True
    store.save("ada", saved, unlock_all_mode=False)
    assert store.load("ada") == progressed("ada")  # the last save wins; the progress is kept
    assert store.load(DEFAULT_LEARNER_ID) == LearnerCourseState()  # learners never share a row


def test_a_learner_state_without_unlock_all_mode_reads_as_sequential():
    stored_before_v2 = {"schema_version": 1, "learner_id": "ada", "lessons": {}, "last_lesson_id": None}
    assert LearnerCourseState.model_validate(stored_before_v2).unlock_all_mode is False


# ---------------------------------------------------------------------------------------------------------------
# PostgresStateStore on the fake driver
# ---------------------------------------------------------------------------------------------------------------


def test_postgres_makes_its_table_then_reads_in_one_committed_transaction(postgres):
    assert pg_store(postgres).load("ada") == LearnerCourseState(learner_id="ada")
    assert postgres.statements == [storage.PG_SCHEMA_LOCK, *PG_SCHEMA, PG_SELECT]
    assert postgres.dsns == [DSN]
    (connection,) = postgres.connections
    assert connection.committed and connection.closed and not connection.rolled_back


def test_postgres_statements_are_the_specified_idempotent_ddl_and_atomic_upsert():
    assert "CREATE TABLE IF NOT EXISTS learner_state" in PG_CREATE_TABLE
    for column in ("learner_id TEXT PRIMARY KEY", "state_json JSONB NOT NULL", "updated_at TIMESTAMPTZ NOT NULL"):
        assert column in PG_CREATE_TABLE
    assert "VALUES (%s, %s::jsonb, %s)" in PG_UPSERT
    assert "ON CONFLICT (learner_id) DO UPDATE SET state_json = EXCLUDED.state_json" in PG_UPSERT
    assert "updated_at = EXCLUDED.updated_at" in PG_UPSERT
    assert PG_SELECT.strip() == "SELECT state_json FROM learner_state WHERE learner_id = %s"


def test_postgres_save_upserts_one_row_per_learner(postgres):
    store = pg_store(postgres)
    store.save("  ada  ", progressed("ada"))
    first_saved_at = postgres.rows["ada"][1]
    store.save("ada", progressed("ada"), unlock_all_mode=True)

    assert list(postgres.rows) == ["ada"]  # the stripped id is the key; the second save replaced the first
    state_json, saved_at = postgres.rows["ada"]
    assert state_json == progressed("ada", unlock_all=True).model_dump(mode="json")
    assert saved_at >= first_saved_at
    assert postgres.statements.count(PG_UPSERT) == 2
    assert all(connection.committed and connection.closed for connection in postgres.connections)


def test_postgres_reads_jsonb_decoded_or_as_text(postgres):
    store = pg_store(postgres)
    state = progressed("ada", unlock_all=True)
    postgres.rows["ada"] = (state.model_dump(mode="json"), datetime.now().astimezone())
    assert store.load("ada") == state
    postgres.rows["ada"] = (state.model_dump_json(), datetime.now().astimezone())  # a driver without a JSONB loader
    assert store.load("ada") == state
    postgres.rows["ada"] = ({**state.model_dump(mode="json"), "learner_id": "copied"}, datetime.now().astimezone())
    assert store.load("ada").learner_id == "ada"  # the row's learner owns the state


@pytest.mark.parametrize(
    "payload",
    [
        {"lessons": 3},  # JSONB that is not a learner state
        [1, 2, 3],
        "not json at all",
        b"\xff\xfe not utf-8",
        {"schema_version": 0},
    ],
    ids=["wrong-shape", "array", "not-json-text", "not-utf8-bytes", "bad-version"],
)
def test_postgres_unreadable_row_is_a_fresh_state_and_a_warning(postgres, payload, capfire):
    postgres.rows["ada"] = (payload, datetime.now().astimezone())
    assert pg_store(postgres).load("ada") == LearnerCourseState(learner_id="ada")
    (warning,) = warnings_logged(capfire)
    assert warning["attributes"]["logfire.level_num"] == 13  # warn
    assert warning["attributes"]["learner_id"] == "ada"
    pg_store(postgres).save("ada", progressed("ada"))  # a good save replaces the bad row
    assert pg_store(postgres).load("ada") == progressed("ada")


def test_postgres_cannot_connect_is_progress_store_unavailable_without_the_dsn(postgres):
    def refuse(dsn: str) -> Any:
        raise psycopg.OperationalError(f"connection to {dsn.split('@')[-1]} refused")

    store = PostgresStateStore(DSN, connect_fn=refuse)
    for operation in (lambda: store.load("ada"), lambda: store.save("ada", progressed())):
        with pytest.raises(ProgressStoreUnavailable) as caught:
            operation()
        assert isinstance(caught.value.__cause__, psycopg.OperationalError)
        assert PASSWORD not in str(caught.value) and "db.internal" not in str(caught.value)


def test_postgres_failed_write_rolls_back_and_keeps_the_saved_row(postgres):
    store = pg_store(postgres)
    store.save("ada", progressed("ada"))
    postgres.fail_on = "ON CONFLICT"
    with pytest.raises(ProgressStoreUnavailable):
        store.save("ada", progressed("ada", unlock_all=True))
    failed = postgres.connections[-1]
    assert failed.rolled_back and failed.closed and not failed.committed

    postgres.fail_on = None
    assert store.load("ada") == progressed("ada")  # the failed upsert left the row as it was


def test_postgres_learner_ids_are_checked_before_any_connection(postgres):
    store = pg_store(postgres)
    for bad in ("", "   ", "x" * 129):
        with pytest.raises(ValueError, match="learner id"):
            store.load(bad)
        with pytest.raises(ValueError, match="learner id"):
            store.save(bad, progressed())
    assert postgres.connections == []


def test_postgres_needs_a_dsn_and_never_shows_it():
    for blank in ("", "   "):
        with pytest.raises(ValueError, match="DATABASE_URL"):
            PostgresStateStore(blank)
    assert PASSWORD not in repr(PostgresStateStore(DSN))
    assert repr(PostgresStateStore(DSN)) == "PostgresStateStore(dsn='***')"


def test_the_default_driver_is_psycopg_with_a_connect_timeout(monkeypatch):
    calls: list[tuple[str, dict[str, Any]]] = []

    def connect(dsn: str, **kwargs: Any) -> Any:
        calls.append((dsn, kwargs))
        raise psycopg.OperationalError("connection refused")

    monkeypatch.setattr(psycopg, "connect", connect)
    store = PostgresStateStore(f"  {DSN}  ")
    assert calls == []  # a store connects on first use only
    with pytest.raises(ProgressStoreUnavailable):
        store.load("ada")
    assert calls == [(DSN, {"connect_timeout": CONNECT_TIMEOUT_SECONDS})]


# ---------------------------------------------------------------------------------------------------------------
# open_state_store and the settings
# ---------------------------------------------------------------------------------------------------------------


def test_open_state_store_is_postgres_live_sqlite_with_a_file_and_never_postgres_offline(tmp_path, monkeypatch):
    def no_network(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("opening a store must not connect")

    monkeypatch.setattr(psycopg, "connect", no_network)
    db = tmp_path / "progress.db"

    assert isinstance(open_state_store(live_settings(database_url=DSN)), PostgresStateStore)
    assert isinstance(open_state_store(live_settings(database_url=DSN, state_db_path=db)), PostgresStateStore)
    offline = open_state_store(Settings(offline=True, database_url=DSN, state_db_path=db))
    assert isinstance(offline, SQLiteStateStore) and offline.path == db
    assert open_state_store(Settings(offline=True, database_url=DSN)) is None
    live_sqlite = open_state_store(live_settings(state_db_path=db))
    assert isinstance(live_sqlite, SQLiteStateStore)
    assert open_state_store(live_settings()) is None


def test_settings_read_the_database_url_and_hmac_secret_and_never_show_them():
    settings = Settings.from_env({"DATABASE_URL": f"  {DSN} ", "RAGBOT_BFF_HMAC_SECRET": f" {SECRET} "})
    assert (settings.database_url, settings.bff_hmac_secret) == (DSN, SECRET)
    assert PASSWORD not in repr(settings) and SECRET not in repr(settings)
    blank = Settings.from_env({"DATABASE_URL": "  ", "RAGBOT_BFF_HMAC_SECRET": ""})
    assert (blank.database_url, blank.bff_hmac_secret) == (None, None)
    assert (Settings().database_url, Settings().bff_hmac_secret) == (None, None)


# ---------------------------------------------------------------------------------------------------------------
# The course API on a Postgres store (fake driver) and its failures
# ---------------------------------------------------------------------------------------------------------------


def test_the_progress_routes_persist_to_postgres_live(monkeypatch, postgres):
    monkeypatch.setattr(storage, "_psycopg_connect", postgres.connect)
    client = TestClient(create_app(live_settings(database_url=DSN), REPO_ROOT))
    state = progressed("ada", unlock_all=True).model_dump(mode="json")

    saved = client.post(PROGRESS, json={"learner_id": "ada", "state": state})
    loaded = client.get(PROGRESS, params={"learner_id": "ada"})

    journey = course_journey(LearnerCourseState.model_validate(state), COURSES).model_dump(mode="json")
    assert journey["unlock_all_mode"] is True
    assert saved.status_code == 200 and saved.json() == {"persisted": True, "state": state, "journey": journey}
    assert loaded.status_code == 200
    assert loaded.json() == {"persisted": True, "state": state, "journey": journey, "storage_backend": "postgres"}
    assert postgres.rows["ada"][0] == state


def test_an_unreachable_postgres_is_a_503_that_shows_no_credentials(monkeypatch):
    def refuse(dsn: str, **kwargs: Any) -> Any:
        raise psycopg.OperationalError(f"connection to server at db.internal failed: password for {dsn} rejected")

    monkeypatch.setattr(psycopg, "connect", refuse)
    client = TestClient(create_app(live_settings(database_url=DSN), REPO_ROOT))
    responses = [client.get(PROGRESS), client.post(PROGRESS, json={"state": progressed().model_dump(mode="json")})]
    for response in responses:
        assert response.status_code == 503
        assert response.json() == {"detail": STORE_DOWN}
        assert PASSWORD not in response.text


# ---------------------------------------------------------------------------------------------------------------
# The HMAC-signed learner identity (v2 SPEC 6.1)
# ---------------------------------------------------------------------------------------------------------------


def request_with(headers: dict[str, str]) -> Request:
    raw = [(name.lower().encode("latin-1"), value.encode("latin-1")) for name, value in headers.items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "query_string": b""})


def signed(user: str = SIGNED_USER) -> dict[str, str]:
    return {"x-learner-id": user, "x-learner-sig": learner_signature(user, SECRET)}


def test_fastapi_signs_a_learner_id_as_the_bff_does():
    assert learner_signature(SIGNED_USER, SECRET) == SIGNED_USER_SIG


def test_live_with_a_secret_only_a_signed_learner_id_counts():
    live = live_settings(bff_hmac_secret=SECRET)
    assert resolve_request_learner_id(request_with(signed()), live, "fallback") == SIGNED_USER

    forged = [
        {},  # no identity
        {"x-learner-id": SIGNED_USER},  # unsigned
        {"x-learner-sig": SIGNED_USER_SIG},  # a signature without the id
        {"x-learner-id": SIGNED_USER, "x-learner-sig": "0" * 64},
        {"x-learner-id": "user_other", "x-learner-sig": SIGNED_USER_SIG},  # another user's signature
        {"x-learner-id": SIGNED_USER, "x-learner-sig": SIGNED_USER_SIG.upper()},
        {"x-learner-id": SIGNED_USER, "x-learner-sig": learner_signature(SIGNED_USER, "another-secret")},
        {"x-learner-id": SIGNED_USER, "x-learner-sig": "é" * 64},  # latin-1 text is refused, not a 500
    ]
    for headers in forged:
        with pytest.raises(HTTPException) as caught:
            resolve_request_learner_id(request_with(headers), live, "fallback")
        assert caught.value.status_code == 401
        assert caught.value.detail == INVALID_LEARNER_SIGNATURE


@pytest.mark.parametrize(
    "settings",
    [Settings(offline=True, bff_hmac_secret=SECRET), Settings(offline=True), live_settings()],
    ids=["offline-with-secret", "offline", "live-without-secret"],
)
def test_without_signature_enforcement_the_header_wins_then_the_fallback_then_default(settings):
    assert resolve_request_learner_id(request_with({"x-learner-id": " offline-learner "}), settings) == (
        "offline-learner"
    )
    assert resolve_request_learner_id(request_with({"x-learner-id": "offline-learner"}), settings, "ada") == (
        "offline-learner"
    )
    for not_an_id in ("   ", "x" * 129):
        assert resolve_request_learner_id(request_with({"x-learner-id": not_an_id}), settings, "ada") == "ada"
    assert resolve_request_learner_id(request_with({}), settings, "ada") == "ada"
    assert resolve_request_learner_id(request_with({}), settings) == DEFAULT_LEARNER_ID


def test_the_progress_routes_act_for_the_signed_learner_only(tmp_path):
    settings = live_settings(bff_hmac_secret=SECRET, state_db_path=tmp_path / "progress.db")
    client = TestClient(create_app(settings, REPO_ROOT))
    state = progressed("ada").model_dump(mode="json")

    saved = client.post(
        PROGRESS, params={"learner_id": "eve"}, json={"learner_id": "eve", "state": state}, headers=signed()
    )
    assert saved.status_code == 200
    assert saved.json()["state"]["learner_id"] == SIGNED_USER  # neither the body nor the query picks the learner
    loaded = client.get(PROGRESS, params={"learner_id": "eve"}, headers=signed()).json()
    assert (loaded["persisted"], loaded["state"], loaded["storage_backend"]) == (
        True,
        {**state, "learner_id": SIGNED_USER},
        "sqlite",
    )
    assert loaded["journey"]["learner_id"] == SIGNED_USER

    store = SQLiteStateStore(tmp_path / "progress.db")
    refused = [
        client.get(PROGRESS, params={"learner_id": SIGNED_USER}),
        client.get(PROGRESS, headers={"x-learner-id": SIGNED_USER, "x-learner-sig": "f" * 64}),
        client.post(PROGRESS, json={"learner_id": "eve", "state": state}, headers={"x-learner-id": "eve"}),
        client.post(PROGRESS, json={"state": state}, headers={**signed(), "x-learner-id": "eve"}),
    ]
    for response in refused:
        assert response.status_code == 401
        assert response.json() == {"detail": INVALID_LEARNER_SIGNATURE}
    assert store.load("eve") == LearnerCourseState(learner_id="eve")  # nothing was saved for a forged identity


def test_offline_the_bff_learner_header_overrides_the_query_and_body(tmp_path):
    settings = Settings(offline=True, state_db_path=tmp_path / "progress.db")
    client = TestClient(create_app(settings, REPO_ROOT))
    state = progressed("ada").model_dump(mode="json")
    header = {"x-learner-id": "offline-learner"}

    saved = client.post(PROGRESS, json={"learner_id": "default", "state": state}, headers=header)
    assert saved.json()["state"]["learner_id"] == "offline-learner"
    assert client.get(PROGRESS, params={"learner_id": "default"}, headers=header).json()["state"] == {
        **state,
        "learner_id": "offline-learner",
    }
    # Without the header (FastAPI called directly), the request's own learner id is used, as before.
    assert client.get(PROGRESS, params={"learner_id": "default"}).json()["state"]["lessons"] == {}
    direct = client.post(PROGRESS, json={"state": state})
    assert direct.json()["state"]["learner_id"] == "ada"


# ---------------------------------------------------------------------------------------------------------------
# The journey: Course 1 -> N, Lesson 1 -> N, and Unlock All (v2 SPEC 6.3)
# ---------------------------------------------------------------------------------------------------------------


def _ordered(course: CourseSpec) -> list[LessonSpec]:
    return sorted(course.lessons, key=lambda lesson: lesson.order)


def mastered(*lessons: LessonSpec, **updates: Any) -> LearnerCourseState:
    progress = {lesson.id: LessonProgress(lesson_id=lesson.id, status="passed", mastered=True) for lesson in lessons}
    return LearnerCourseState(lessons=progress, **updates)


def unlocked_ids(journey: CourseJourneySummary) -> list[str]:
    return [lesson.lesson_id for course in journey.courses for lesson in course.lessons if lesson.unlocked]


def lock_reason(lesson: LessonSpec) -> str:
    return f"Pass '{lesson.title}' (>= 75%) or enable Unlock All to start this lesson."


ALL_LESSONS = [lesson for course in COURSES for lesson in _ordered(course)]
FIRST, SECOND = COURSES[0], COURSES[1]


def test_a_new_learner_can_start_only_the_first_lesson_of_the_first_course():
    journey = course_journey(LearnerCourseState(learner_id="ada"), COURSES)

    assert unlocked_ids(journey) == [_ordered(FIRST)[0].id]
    assert journey.recommended_lesson_id == _ordered(FIRST)[0].id
    assert (journey.learner_id, journey.unlock_all_mode) == ("ada", False)
    assert (journey.mastered_lessons, journey.total_lessons) == (0, len(ALL_LESSONS))
    assert (journey.completed_courses, journey.total_courses) == (0, len(COURSES))
    assert journey.all_courses_completed is False

    assert [course.order for course in journey.courses] == list(range(1, len(COURSES) + 1))
    assert [course.slug for course in journey.courses] == [course.slug for course in COURSES]
    first, *later = journey.courses
    assert first.unlocked and first.lock_reason is None and first.next_lesson_id == _ordered(FIRST)[0].id
    for index, course in enumerate(later, start=1):
        assert not course.unlocked and course.next_lesson_id is None
        assert course.lock_reason == f"Complete '{COURSES[index - 1].title}' or enable Unlock All to start this course."
    second_lesson = first.lessons[1]
    assert second_lesson.lock_reason == lock_reason(_ordered(FIRST)[0])
    assert (second_lesson.status, second_lesson.mastered, second_lesson.order) == ("not_started", False, 2)


def test_passing_a_lesson_unlocks_the_next_lesson_of_its_course_only():
    lessons = _ordered(FIRST)
    state = mastered(lessons[0], last_lesson_id=lessons[0].id)

    assert is_lesson_unlocked(state, lessons[0], COURSES) == (True, None)
    assert is_lesson_unlocked(state, lessons[1], COURSES) == (True, None)
    assert is_lesson_unlocked(state, lessons[2], COURSES) == (False, lock_reason(lessons[1]))
    journey = course_journey(state, COURSES)
    assert unlocked_ids(journey) == [lessons[0].id, lessons[1].id]
    assert journey.recommended_lesson_id == lessons[1].id  # the last lesson opened is mastered: on to the next
    assert journey.courses[0].mastered_lessons == 1 and not journey.courses[0].completed


def test_a_course_opens_once_every_lesson_of_the_course_before_it_is_mastered():
    *before_last, last = _ordered(FIRST)
    opener = _ordered(SECOND)[0]

    almost = mastered(*before_last)
    assert is_lesson_unlocked(almost, opener, COURSES) == (False, lock_reason(last))
    assert not course_journey(almost, COURSES).courses[1].unlocked

    done = mastered(*_ordered(FIRST))
    assert is_lesson_unlocked(done, opener, COURSES) == (True, None)
    journey = course_journey(done, COURSES)
    first, second = journey.courses[:2]
    assert first.completed and first.next_lesson_id is None
    assert second.unlocked and second.lock_reason is None and second.next_lesson_id == opener.id
    assert journey.completed_courses == 1
    assert journey.recommended_lesson_id == opener.id
    assert unlocked_ids(journey) == [*(lesson.id for lesson in _ordered(FIRST)), opener.id]


def test_each_lesson_requires_the_one_before_it_and_a_course_opener_the_whole_course_before():
    first_course, second_course = _ordered(FIRST), _ordered(SECOND)
    assert lesson_requirements(first_course[0], COURSES) == ()
    for previous, lesson in zip(first_course, first_course[1:], strict=False):
        assert lesson_requirements(lesson, COURSES)[0] == previous.id
    assert lesson_requirements(second_course[0], COURSES)[: len(first_course)] == tuple(
        lesson.id for lesson in first_course
    )
    for lesson in ALL_LESSONS:  # a lesson's own prerequisites always count, once each
        requirements = lesson_requirements(lesson, COURSES)
        assert set(lesson.prerequisites) <= set(requirements)
        assert len(requirements) == len(set(requirements))
    outside = _ordered(FIRST)[1]
    assert lesson_requirements(outside, [SECOND]) == tuple(outside.prerequisites)  # not in the courses given


def test_a_lesson_already_started_or_mastered_stays_open():
    late = _ordered(COURSES[-1])[-1]
    started = LearnerCourseState(lessons={late.id: LessonProgress(lesson_id=late.id, status="in_progress")})
    assert is_lesson_unlocked(started, late, COURSES) == (True, None)
    passed_before = mastered(late)  # e.g. mastered while Unlock All was on, which is now off
    assert is_lesson_unlocked(passed_before, late, COURSES) == (True, None)
    journey = course_journey(passed_before, COURSES)
    assert journey.courses[-1].unlocked and journey.courses[-1].mastered_lessons == 1
    assert journey.recommended_lesson_id == _ordered(FIRST)[0].id  # the sequence still starts at Course 1


def test_unlock_all_opens_every_lesson_and_course_and_keeps_the_progress():
    state = mastered(_ordered(FIRST)[0])
    assert set_unlock_all_mode(state, False) is state  # unchanged: the same state

    jumped = set_unlock_all_mode(state, True)
    assert jumped.unlock_all_mode and jumped.lessons == state.lessons
    journey = course_journey(jumped, COURSES)
    assert journey.unlock_all_mode is True
    assert unlocked_ids(journey) == [lesson.id for lesson in ALL_LESSONS]
    assert all(course.unlocked and course.lock_reason is None for course in journey.courses)
    assert all(lesson.lock_reason is None for course in journey.courses for lesson in course.lessons)
    last = _ordered(COURSES[-1])[0]
    assert is_lesson_unlocked(jumped, last, COURSES) == (True, None)

    back = set_unlock_all_mode(jumped, False)
    assert back == state
    assert is_lesson_unlocked(back, last, COURSES)[0] is False


def test_the_recommended_lesson_resumes_the_last_open_lesson_else_the_first_open_one():
    lessons = _ordered(FIRST)
    jumped = LearnerCourseState(unlock_all_mode=True, last_lesson_id=_ordered(SECOND)[0].id)
    assert course_journey(jumped, COURSES).recommended_lesson_id == _ordered(SECOND)[0].id
    locked_last = LearnerCourseState(last_lesson_id=_ordered(SECOND)[0].id)
    assert course_journey(locked_last, COURSES).recommended_lesson_id == lessons[0].id


def test_a_finished_journey_has_no_next_lesson():
    journey = course_journey(mastered(*ALL_LESSONS), COURSES)
    assert journey.all_courses_completed is True
    assert journey.recommended_lesson_id is None
    assert journey.completed_courses == journey.total_courses == len(COURSES)
    assert journey.mastered_lessons == journey.total_lessons == len(ALL_LESSONS)
    assert all(course.completed and course.next_lesson_id is None for course in journey.courses)


def test_the_journey_is_deterministic_frozen_and_json_safe():
    state = mastered(*_ordered(FIRST)[:2], last_lesson_id=_ordered(FIRST)[1].id)
    journey = course_journey(state, COURSES)
    assert course_journey(state, COURSES) == journey
    assert CourseJourneySummary.model_validate(json.loads(journey.model_dump_json())) == journey
    with pytest.raises(ValueError):
        journey.courses[0].lessons[0].unlocked = False
    assert course_journey(LearnerCourseState(), []) == CourseJourneySummary(
        learner_id=DEFAULT_LEARNER_ID,
        unlock_all_mode=False,
        mastered_lessons=0,
        total_lessons=0,
        completed_courses=0,
        total_courses=0,
        recommended_lesson_id=None,
        all_courses_completed=False,
        courses=(),
    )


def test_the_first_course_opener_needs_nothing_even_with_a_course_list_reordered():
    reordered = [SECOND, FIRST, *COURSES[2:]]
    assert is_lesson_unlocked(LearnerCourseState(), _ordered(SECOND)[0], reordered) == (True, None)
    assert is_lesson_unlocked(LearnerCourseState(), _ordered(FIRST)[0], reordered)[0] is False


# ---------------------------------------------------------------------------------------------------------------
# V2-A1: the Postgres tables are made once per store
# ---------------------------------------------------------------------------------------------------------------


def test_postgres_makes_its_tables_once_per_store_and_again_when_they_are_gone(postgres):
    store = pg_store(postgres)
    store.load("ada")
    store.save("ada", progressed("ada"))
    assert store.load("ada") == progressed("ada")
    assert all(postgres.statements.count(ddl) == 1 for ddl in PG_SCHEMA)  # in the first transaction only

    postgres.dropped = True  # the tables are dropped under the running server
    assert store.load("ada") == progressed("ada")  # made again, and the read tried once more
    assert all(postgres.statements.count(ddl) == 2 for ddl in PG_SCHEMA)
    assert postgres.statements[-len(PG_SCHEMA) - 2 :] == [storage.PG_SCHEMA_LOCK, *PG_SCHEMA, PG_SELECT]
    failed, retried = postgres.connections[-2:]
    assert failed.rolled_back and failed.closed and retried.committed and retried.closed
    store.load("ada")
    assert postgres.statements.count(PG_CREATE_TABLE) == 2


def test_postgres_that_fails_in_its_first_transaction_makes_its_tables_in_the_next(postgres):
    store = pg_store(postgres)
    postgres.fail_on = PG_SELECT
    with pytest.raises(ProgressStoreUnavailable):
        store.load("ada")
    postgres.fail_on = None
    assert store.load("ada") == LearnerCourseState(learner_id="ada")
    assert postgres.statements.count(PG_CREATE_TABLE) == 2  # the failed transaction made nothing
