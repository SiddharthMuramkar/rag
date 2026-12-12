"""Optional persistence of learner progress (SPEC 4.4; v2 SPEC 6.2): one ``ProgressStore`` protocol, two backends.

``open_state_store`` picks the backend from the settings:
  1. ``DATABASE_URL`` set and not offline: ``PostgresStateStore`` (psycopg 3, plain SQL, no ORM).
  2. Else ``RAGBOT_STATE_DB`` naming a file: ``SQLiteStateStore`` (stdlib ``sqlite3``).
  3. Else None: the course API stays stateless (the client keeps its progress and posts it back).

Both keep one row per learner::

    learner_state(learner_id TEXT PRIMARY KEY, state_json NOT NULL, updated_at NOT NULL)

``state_json`` is ``LearnerCourseState.model_dump_json()`` (SQLite TEXT, Postgres JSONB); ``updated_at`` is the save
time in UTC (SQLite ISO-8601 TEXT, Postgres TIMESTAMPTZ).

And one row per generated mastery test, so a test written by one server instance can be graded by another (a
serverless cold start, a second worker)::

    course_assessments(assessment_id TEXT PRIMARY KEY, learner_id NOT NULL, lesson_id NOT NULL,
                       assessment_json NOT NULL, graded_digest, created_at NOT NULL)

``assessment_json`` is the whole test, answer key included, as JSON text (the store imports nothing of the AI
layer); ``graded_digest`` is the digest of the submission it was graded with (NULL until then). A test belongs to
the learner it was written for: another learner's assessment id reads exactly as an unknown one. Cleanup is bounded
and needs no background work: each insert also deletes the tests older than ASSESSMENT_TTL_SECONDS and this
learner's tests beyond the newest ASSESSMENTS_PER_LEARNER_MAX; an expired test is never read either.
``record_grade`` marks a test graded, saves progress, and inserts a permanent attempt in one transaction. The
first digest wins. A profile holds the signed-in user's WorkOS details and last seen date.

- Every operation opens its own connection (safe from any FastAPI worker thread). The tables are made once per
  store object, by its first operation (idempotent ``CREATE TABLE IF NOT EXISTS``, behind a lock), and made again
  when an operation finds one missing (the database was replaced while the server ran): the operation is then
  tried once more. A save merges the stored row under a lock and upserts the result. Nothing is
  created before the first operation.
- ``load`` never fails on what a row holds: a missing row is a fresh default state, and a row that is not valid
  JSON (text that is not even valid UTF-8 included) or not a valid state is a fresh default state plus a Logfire
  warning.
- The learner id is the row key, stripped; it must be 1-128 characters (ValueError otherwise). A loaded or saved
  state always carries the learner id of its row.

SQLiteStateStore
  Connections wait out each other's locks (a busy timeout), and each makes the parent directory when it is
  missing, so a store keeps working when its file is removed while it runs. The first operation switches the file
  to write-ahead logging (``PRAGMA journal_mode=WAL``: readers no longer wait for a writer; kept by the file) and
  carries on silently where WAL is unavailable (a read-only or network filesystem); every connection runs
  ``PRAGMA synchronous=NORMAL``, which is a connection's setting, not the file's. A database that cannot be opened or
  written (a corrupt file, a directory that cannot be created, a read-only location) raises ``sqlite3.Error``,
  always (the caller decides how to report it). The path must name a file: ``":memory:"`` is rejected
  (ValueError), since every connection would get its own empty in-memory database.

PostgresStateStore
  A connection comes from ``connect_fn(dsn)``: by default ``psycopg.connect`` with a CONNECT_TIMEOUT_SECONDS
  connect timeout; tests pass a fake, so no test needs a server. An operation is one transaction: committed when
  it succeeds, rolled back when it fails, and the connection is always closed. The first one makes the tables in
  that same transaction. A database that cannot be reached,
  read or written raises ``ProgressStoreUnavailable``, the driver's error chained. The DSN holds credentials: it is
  never part of a repr or a message.
"""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime, timedelta
from os import PathLike
from pathlib import Path
from typing import Any, Literal, Protocol, TypedDict, runtime_checkable
from uuid import uuid4

import logfire
from pydantic import ValidationError

from ragbot.config import Settings
from ragbot.course.models import (
    DEFAULT_LEARNER_ID,
    MAX_LEARNER_ID_LENGTH,
    AssessmentResult,
    LearnerCourseState,
    LearnerProfile,
    LessonSpec,
)
from ragbot.course.state import apply_assessment_result, merge_progress

BUSY_TIMEOUT_SECONDS = 5.0
CONNECT_TIMEOUT_SECONDS = 5  # psycopg's connect_timeout: an unreachable Postgres fails fast instead of hanging
TABLE = "learner_state"
LEARNER_ID_ECHO_CHARS = 40  # of a refused learner id, in the error message
ASSESSMENTS_TABLE = "course_assessments"
ASSESSMENT_TTL_SECONDS = 24 * 3600  # a generated mastery test can be graded for a day
ASSESSMENTS_PER_LEARNER_MAX = 20  # the newest tests kept per learner
PUSH_TOKENS_TABLE = "learner_push_tokens"
PUSH_TOKENS_PER_LEARNER_MAX = 10  # LRU cap per learner
TURN_CHECKPOINTS_TABLE = "turn_checkpoints"
TURN_CHECKPOINT_TTL_SECONDS = 3600  # 1 hour replay window for backgrounded SSE turns
TURN_CHECKPOINTS_PER_LEARNER_MAX = 10  # the newest turn checkpoints kept per learner
OAUTH_TOKENS_TABLE = "learner_oauth_tokens"

_CREATE_TABLE = f"""
CREATE TABLE IF NOT EXISTS {TABLE} (
    learner_id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
)
"""
_CREATE_ASSESSMENTS = f"""
CREATE TABLE IF NOT EXISTS {ASSESSMENTS_TABLE} (
    assessment_id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    assessment_json TEXT NOT NULL,
    graded_digest TEXT,
    created_at TEXT NOT NULL
)
"""
_CREATE_ASSESSMENTS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {ASSESSMENTS_TABLE}_learner ON {ASSESSMENTS_TABLE} (learner_id, created_at)"
)
_SQLITE_HISTORY_SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS user_profiles (
        workos_user_id TEXT PRIMARY KEY,
        email TEXT,
        first_name TEXT,
        last_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS test_attempts (
        id TEXT PRIMARY KEY,
        workos_user_id TEXT NOT NULL REFERENCES user_profiles(workos_user_id),
        lesson_id TEXT NOT NULL,
        assessment_id TEXT NOT NULL UNIQUE,
        score NUMERIC,
        max_score NUMERIC,
        passed BOOLEAN,
        started_at TEXT,
        submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        details TEXT
    )
    """,
    "CREATE INDEX IF NOT EXISTS test_attempts_user_submitted ON test_attempts (workos_user_id, submitted_at DESC)",
)
_CORE_SCHEMA = (_CREATE_TABLE, _CREATE_ASSESSMENTS, _CREATE_ASSESSMENTS_INDEX, *_SQLITE_HISTORY_SCHEMA)
_CREATE_PUSH_TOKENS = f"""
CREATE TABLE IF NOT EXISTS {PUSH_TOKENS_TABLE} (
    token TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    activity_id TEXT,
    bundle_id TEXT NOT NULL,
    environment TEXT NOT NULL,
    updated_at TEXT NOT NULL
)
"""
_CREATE_PUSH_TOKENS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {PUSH_TOKENS_TABLE}_learner ON {PUSH_TOKENS_TABLE} (learner_id, updated_at)"
)
_CREATE_TURN_CHECKPOINTS = f"""
CREATE TABLE IF NOT EXISTS {TURN_CHECKPOINTS_TABLE} (
    turn_id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    step_id TEXT,
    status TEXT NOT NULL,
    last_seq INTEGER NOT NULL,
    events_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
)
"""
_CREATE_TURN_CHECKPOINTS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {TURN_CHECKPOINTS_TABLE}_learner ON {TURN_CHECKPOINTS_TABLE} (learner_id, updated_at)"
)
_CREATE_OAUTH_TOKENS = f"""
CREATE TABLE IF NOT EXISTS {OAUTH_TOKENS_TABLE} (
    learner_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    encrypted_refresh_token TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (learner_id, provider)
)
"""
_MOBILE_SCHEMA = (
    _CREATE_PUSH_TOKENS,
    _CREATE_PUSH_TOKENS_INDEX,
    _CREATE_TURN_CHECKPOINTS,
    _CREATE_TURN_CHECKPOINTS_INDEX,
    _CREATE_OAUTH_TOKENS,
)
_SCHEMA = (*_CORE_SCHEMA, *_MOBILE_SCHEMA)
_INSERT_ASSESSMENT = f"""
INSERT INTO {ASSESSMENTS_TABLE} (assessment_id, learner_id, lesson_id, assessment_json, graded_digest, created_at)
VALUES (?, ?, ?, ?, NULL, ?)
"""
_DELETE_EXPIRED = f"DELETE FROM {ASSESSMENTS_TABLE} WHERE created_at < ?"
_DELETE_EXCESS = f"""
DELETE FROM {ASSESSMENTS_TABLE} WHERE learner_id = ? AND assessment_id NOT IN (
    SELECT assessment_id FROM {ASSESSMENTS_TABLE} WHERE learner_id = ?
    ORDER BY created_at DESC, assessment_id DESC LIMIT ?
)
"""
_SELECT_ASSESSMENT = f"""
SELECT assessment_json, graded_digest, created_at FROM {ASSESSMENTS_TABLE}
WHERE assessment_id = ? AND learner_id = ? AND created_at >= ?
"""
_MARK_GRADED = f"""
UPDATE {ASSESSMENTS_TABLE} SET graded_digest = ?
WHERE assessment_id = ? AND learner_id = ? AND graded_digest IS NULL
"""
_IN_MEMORY = ":memory:"
_MISSING_TABLE = "no such table"
_SELECT = f"SELECT state_json FROM {TABLE} WHERE learner_id = ?"
_UPSERT = f"""
INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (?, ?, ?)
ON CONFLICT(learner_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at
"""

PG_CREATE_TABLE = f"""
CREATE TABLE IF NOT EXISTS {TABLE} (
    learner_id TEXT PRIMARY KEY,
    state_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
)
"""
PG_SELECT = f"SELECT state_json FROM {TABLE} WHERE learner_id = %s"
PG_LOCK_STATE = f"{PG_SELECT} FOR UPDATE"
PG_SEED_STATE = f"""
INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (%s, '{{}}'::jsonb, %s)
ON CONFLICT (learner_id) DO NOTHING
"""
PG_UPSERT = f"""
INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (%s, %s::jsonb, %s)
ON CONFLICT (learner_id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = EXCLUDED.updated_at
"""

PG_CREATE_ASSESSMENTS = f"""
CREATE TABLE IF NOT EXISTS {ASSESSMENTS_TABLE} (
    assessment_id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    assessment_json JSONB NOT NULL,
    graded_digest TEXT,
    created_at TIMESTAMPTZ NOT NULL
)
"""
PG_CREATE_ASSESSMENTS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {ASSESSMENTS_TABLE}_learner ON {ASSESSMENTS_TABLE} (learner_id, created_at)"
)
PG_HISTORY_SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS user_profiles (
        workos_user_id TEXT PRIMARY KEY,
        email TEXT,
        first_name TEXT,
        last_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS test_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workos_user_id TEXT NOT NULL REFERENCES user_profiles(workos_user_id),
        lesson_id TEXT NOT NULL,
        assessment_id TEXT NOT NULL UNIQUE,
        score NUMERIC,
        max_score NUMERIC,
        passed BOOLEAN,
        started_at TIMESTAMPTZ,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        details JSONB
    )
    """,
    "CREATE INDEX IF NOT EXISTS test_attempts_user_submitted ON test_attempts (workos_user_id, submitted_at DESC)",
)
PG_CREATE_PUSH_TOKENS = f"""
CREATE TABLE IF NOT EXISTS {PUSH_TOKENS_TABLE} (
    token TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    activity_id TEXT,
    bundle_id TEXT NOT NULL,
    environment TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
)
"""
PG_CREATE_PUSH_TOKENS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {PUSH_TOKENS_TABLE}_learner ON {PUSH_TOKENS_TABLE} (learner_id, updated_at)"
)
PG_CREATE_TURN_CHECKPOINTS = f"""
CREATE TABLE IF NOT EXISTS {TURN_CHECKPOINTS_TABLE} (
    turn_id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    step_id TEXT,
    status TEXT NOT NULL,
    last_seq INTEGER NOT NULL,
    events_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
)
"""
PG_CREATE_TURN_CHECKPOINTS_INDEX = (
    f"CREATE INDEX IF NOT EXISTS {TURN_CHECKPOINTS_TABLE}_learner ON {TURN_CHECKPOINTS_TABLE} (learner_id, updated_at)"
)
PG_CREATE_OAUTH_TOKENS = f"""
CREATE TABLE IF NOT EXISTS {OAUTH_TOKENS_TABLE} (
    learner_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    encrypted_refresh_token TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (learner_id, provider)
)
"""
PG_MOBILE_SCHEMA = (
    PG_CREATE_PUSH_TOKENS,
    PG_CREATE_PUSH_TOKENS_INDEX,
    PG_CREATE_TURN_CHECKPOINTS,
    PG_CREATE_TURN_CHECKPOINTS_INDEX,
    PG_CREATE_OAUTH_TOKENS,
)
PG_SCHEMA = (
    PG_CREATE_TABLE,
    PG_CREATE_ASSESSMENTS,
    PG_CREATE_ASSESSMENTS_INDEX,
    *PG_HISTORY_SCHEMA,
    *PG_MOBILE_SCHEMA,
)
PG_SCHEMA_LOCK = "SELECT pg_advisory_xact_lock(hashtextextended('ragbot.course.storage.schema', 0))"
PG_INSERT_ASSESSMENT = f"""
INSERT INTO {ASSESSMENTS_TABLE} (assessment_id, learner_id, lesson_id, assessment_json, graded_digest, created_at)
VALUES (%s, %s, %s, %s::jsonb, NULL, %s)
"""
PG_DELETE_EXPIRED = f"DELETE FROM {ASSESSMENTS_TABLE} WHERE created_at < %s"
PG_DELETE_EXCESS = f"""
DELETE FROM {ASSESSMENTS_TABLE} WHERE learner_id = %s AND assessment_id NOT IN (
    SELECT assessment_id FROM {ASSESSMENTS_TABLE} WHERE learner_id = %s
    ORDER BY created_at DESC, assessment_id DESC LIMIT %s
)
"""
PG_SELECT_ASSESSMENT = f"""
SELECT assessment_json, graded_digest, created_at FROM {ASSESSMENTS_TABLE}
WHERE assessment_id = %s AND learner_id = %s AND created_at >= %s
"""
PG_LOCK_ASSESSMENT = f"{PG_SELECT_ASSESSMENT.rstrip()} FOR UPDATE\n"  # a concurrent grade of the test waits here
PG_MARK_GRADED = f"""
UPDATE {ASSESSMENTS_TABLE} SET graded_digest = %s
WHERE assessment_id = %s AND learner_id = %s AND graded_digest IS NULL
"""

_UPSERT_PROFILE = """
INSERT INTO user_profiles (workos_user_id, email, first_name, last_name, created_at, last_seen_at)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (workos_user_id) DO UPDATE SET
    email = COALESCE(excluded.email, user_profiles.email),
    first_name = CASE WHEN excluded.email IS NULL THEN user_profiles.first_name ELSE excluded.first_name END,
    last_name = CASE WHEN excluded.email IS NULL THEN user_profiles.last_name ELSE excluded.last_name END,
    last_seen_at = CASE WHEN excluded.last_seen_at > user_profiles.last_seen_at
        THEN excluded.last_seen_at ELSE user_profiles.last_seen_at END
"""
PG_UPSERT_PROFILE = _UPSERT_PROFILE.replace("?", "%s")
_INSERT_ATTEMPT = """
INSERT INTO test_attempts
    (id, workos_user_id, lesson_id, assessment_id, score, max_score, passed, started_at, submitted_at, details)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (assessment_id) DO NOTHING
"""
PG_INSERT_ATTEMPT = """
INSERT INTO test_attempts
    (workos_user_id, lesson_id, assessment_id, score, max_score, passed, started_at, submitted_at, details)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)
ON CONFLICT (assessment_id) DO NOTHING
"""
_SELECT_ATTEMPTS = """
SELECT lesson_id, assessment_id, score, max_score, passed, submitted_at FROM test_attempts
WHERE workos_user_id = ? ORDER BY submitted_at DESC, assessment_id DESC LIMIT ? OFFSET ?
"""
PG_SELECT_ATTEMPTS = _SELECT_ATTEMPTS.replace("?", "%s")

# Push tokens
_UPSERT_PUSH_TOKEN = f"""
INSERT INTO {PUSH_TOKENS_TABLE} (token, learner_id, kind, activity_id, bundle_id, environment, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (token) DO UPDATE SET
    learner_id = excluded.learner_id,
    kind = excluded.kind,
    activity_id = excluded.activity_id,
    bundle_id = excluded.bundle_id,
    environment = excluded.environment,
    updated_at = excluded.updated_at
"""
PG_UPSERT_PUSH_TOKEN = _UPSERT_PUSH_TOKEN.replace("?", "%s")
_DELETE_EXCESS_PUSH_TOKENS = f"""
DELETE FROM {PUSH_TOKENS_TABLE} WHERE learner_id = ? AND token NOT IN (
    SELECT token FROM {PUSH_TOKENS_TABLE} WHERE learner_id = ?
    ORDER BY updated_at DESC, token DESC LIMIT ?
)
"""
PG_DELETE_EXCESS_PUSH_TOKENS = _DELETE_EXCESS_PUSH_TOKENS.replace("?", "%s")
_SELECT_PUSH_TOKENS = f"""
SELECT token, learner_id, kind, activity_id, bundle_id, environment, updated_at FROM {PUSH_TOKENS_TABLE}
WHERE learner_id = ?
ORDER BY updated_at DESC, token DESC
"""
PG_SELECT_PUSH_TOKENS = _SELECT_PUSH_TOKENS.replace("?", "%s")
_DELETE_PUSH_TOKEN = f"DELETE FROM {PUSH_TOKENS_TABLE} WHERE token = ? AND learner_id = ?"
PG_DELETE_PUSH_TOKEN = _DELETE_PUSH_TOKEN.replace("?", "%s")
_PRUNE_PUSH_TOKEN_BY_VALUE = f"DELETE FROM {PUSH_TOKENS_TABLE} WHERE token = ?"
PG_PRUNE_PUSH_TOKEN_BY_VALUE = _PRUNE_PUSH_TOKEN_BY_VALUE.replace("?", "%s")

# Turn checkpoints
_UPSERT_TURN_CHECKPOINT = f"""
INSERT INTO {TURN_CHECKPOINTS_TABLE} (turn_id, learner_id, lesson_id, step_id, status, last_seq, events_json, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (turn_id) DO UPDATE SET
    lesson_id = excluded.lesson_id,
    step_id = excluded.step_id,
    status = excluded.status,
    last_seq = excluded.last_seq,
    events_json = excluded.events_json,
    updated_at = excluded.updated_at
WHERE {TURN_CHECKPOINTS_TABLE}.learner_id = excluded.learner_id
"""
PG_UPSERT_TURN_CHECKPOINT = f"""
INSERT INTO {TURN_CHECKPOINTS_TABLE} (turn_id, learner_id, lesson_id, step_id, status, last_seq, events_json, updated_at)
VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s)
ON CONFLICT (turn_id) DO UPDATE SET
    lesson_id = EXCLUDED.lesson_id,
    step_id = EXCLUDED.step_id,
    status = EXCLUDED.status,
    last_seq = EXCLUDED.last_seq,
    events_json = EXCLUDED.events_json,
    updated_at = EXCLUDED.updated_at
WHERE {TURN_CHECKPOINTS_TABLE}.learner_id = EXCLUDED.learner_id
"""
_DELETE_EXPIRED_CHECKPOINTS = f"DELETE FROM {TURN_CHECKPOINTS_TABLE} WHERE updated_at < ?"
PG_DELETE_EXPIRED_CHECKPOINTS = _DELETE_EXPIRED_CHECKPOINTS.replace("?", "%s")
_DELETE_EXCESS_CHECKPOINTS = f"""
DELETE FROM {TURN_CHECKPOINTS_TABLE} WHERE learner_id = ? AND turn_id NOT IN (
    SELECT turn_id FROM {TURN_CHECKPOINTS_TABLE} WHERE learner_id = ?
    ORDER BY updated_at DESC, turn_id DESC LIMIT ?
)
"""
PG_DELETE_EXCESS_CHECKPOINTS = _DELETE_EXCESS_CHECKPOINTS.replace("?", "%s")
_SELECT_TURN_CHECKPOINT = f"""
SELECT turn_id, learner_id, lesson_id, step_id, status, last_seq, events_json, updated_at
FROM {TURN_CHECKPOINTS_TABLE}
WHERE turn_id = ? AND learner_id = ? AND updated_at >= ?
"""
PG_SELECT_TURN_CHECKPOINT = _SELECT_TURN_CHECKPOINT.replace("?", "%s")

# OAuth refresh tokens (encrypted at rest)
_UPSERT_OAUTH_TOKEN = f"""
INSERT INTO {OAUTH_TOKENS_TABLE} (learner_id, provider, encrypted_refresh_token, updated_at)
VALUES (?, ?, ?, ?)
ON CONFLICT (learner_id, provider) DO UPDATE SET
    encrypted_refresh_token = excluded.encrypted_refresh_token,
    updated_at = excluded.updated_at
"""
PG_UPSERT_OAUTH_TOKEN = _UPSERT_OAUTH_TOKEN.replace("?", "%s")
_SELECT_OAUTH_TOKEN = f"""
SELECT encrypted_refresh_token FROM {OAUTH_TOKENS_TABLE}
WHERE learner_id = ? AND provider = ?
"""
PG_SELECT_OAUTH_TOKEN = _SELECT_OAUTH_TOKEN.replace("?", "%s")
_DELETE_OAUTH_TOKEN = f"DELETE FROM {OAUTH_TOKENS_TABLE} WHERE learner_id = ? AND provider = ?"
PG_DELETE_OAUTH_TOKEN = _DELETE_OAUTH_TOKEN.replace("?", "%s")

# Atomic learner cascade delete (test_attempts MUST precede user_profiles due to FK constraint)
_DELETE_LEARNER_TABLES: tuple[tuple[str, str], ...] = (
    (TABLE, f"DELETE FROM {TABLE} WHERE learner_id = ?"),
    (ASSESSMENTS_TABLE, f"DELETE FROM {ASSESSMENTS_TABLE} WHERE learner_id = ?"),
    ("test_attempts", "DELETE FROM test_attempts WHERE workos_user_id = ?"),
    ("user_profiles", "DELETE FROM user_profiles WHERE workos_user_id = ?"),
    (PUSH_TOKENS_TABLE, f"DELETE FROM {PUSH_TOKENS_TABLE} WHERE learner_id = ?"),
    (TURN_CHECKPOINTS_TABLE, f"DELETE FROM {TURN_CHECKPOINTS_TABLE} WHERE learner_id = ?"),
    (OAUTH_TOKENS_TABLE, f"DELETE FROM {OAUTH_TOKENS_TABLE} WHERE learner_id = ?"),
)
PG_DELETE_LEARNER_TABLES: tuple[tuple[str, str], ...] = tuple(
    (name, sql.replace("?", "%s")) for name, sql in _DELETE_LEARNER_TABLES
)


PushTokenKind = Literal["apns_alert", "live_activity_start", "live_activity_update"]
PushEnvironment = Literal["sandbox", "production"]
TurnCheckpointStatus = Literal["running", "done", "error"]


class PushTokenRecord(TypedDict):
    token: str
    learner_id: str
    kind: str
    activity_id: str | None
    bundle_id: str
    environment: str
    updated_at: str


class TurnCheckpointRecord(TypedDict):
    turn_id: str
    learner_id: str
    lesson_id: str
    step_id: str | None
    status: str
    last_seq: int
    events: list[dict[str, Any]]
    updated_at: str


class TestAttempt(TypedDict):
    lesson_id: str
    assessment_id: str
    score: float | None
    max_score: float | None
    passed: bool | None
    submitted_at: str


StoreBackend = Literal["sqlite", "postgres"]
ConnectFn = Callable[[str], Any]  # a DSN to an open psycopg-style connection (a context manager with ``cursor()``)


@runtime_checkable
class ProgressStore(Protocol):
    """Where a learner's course state is kept between requests (module docstring)."""

    @property
    def backend_name(self) -> StoreBackend: ...

    def load(
        self, learner_id: str = DEFAULT_LEARNER_ID, profile: LearnerProfile | None = None
    ) -> LearnerCourseState: ...

    def save(
        self, learner_id: str, state: LearnerCourseState, unlock_all_mode: bool | None = None
    ) -> LearnerCourseState: ...

    def history(
        self, learner_id: str, limit: int, offset: int, profile: LearnerProfile | None = None
    ) -> tuple[LearnerCourseState, list[TestAttempt]]: ...

    def save_assessment(self, learner_id: str, assessment_id: str, lesson_id: str, assessment_json: str) -> None:
        """Keep a generated mastery test (its JSON, answer key included) for ``learner_id``, and drop the expired
        tests and this learner's tests beyond the newest ASSESSMENTS_PER_LEARNER_MAX."""
        ...

    def load_assessment(self, learner_id: str, assessment_id: str) -> tuple[str, str | None] | None:
        """The test's JSON and the digest it was graded with (None while ungraded); None when ``learner_id`` has no
        such test (unknown, expired, or another learner's)."""
        ...

    def record_grade(
        self,
        learner_id: str,
        assessment_id: str,
        digest: str,
        state: LearnerCourseState | None,
        lesson: LessonSpec,
        result: AssessmentResult,
        profile: LearnerProfile | None = None,
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Mark the test graded, apply the grade to the merged state and insert the attempt in one transaction.
        Returns the digest the test is graded with (None when the
        learner has no such test) and the state stored by this call (None when nothing was written: no such test,
        or one graded before, with this digest or another)."""
        ...

    def upsert_push_token(
        self,
        learner_id: str,
        *,
        token: str,
        kind: PushTokenKind,
        bundle_id: str,
        environment: PushEnvironment,
        activity_id: str | None = None,
    ) -> None: ...

    def list_push_tokens(
        self,
        learner_id: str,
        *,
        kind: PushTokenKind | None = None,
        activity_id: str | None = None,
    ) -> list[PushTokenRecord]: ...

    def delete_push_token(self, learner_id: str, token: str) -> bool: ...

    def prune_push_token_by_value(self, token: str) -> bool: ...

    def save_turn_checkpoint(
        self,
        learner_id: str,
        *,
        turn_id: str,
        lesson_id: str,
        step_id: str | None,
        status: TurnCheckpointStatus,
        last_seq: int,
        events: list[dict[str, Any]],
    ) -> None: ...

    def load_turn_checkpoint(self, learner_id: str, turn_id: str) -> TurnCheckpointRecord | None: ...

    def save_oauth_token(self, learner_id: str, provider: str, encrypted_refresh_token: str) -> None: ...

    def load_oauth_token(self, learner_id: str, provider: str) -> str | None: ...

    def delete_oauth_token(self, learner_id: str, provider: str) -> bool: ...

    def delete_learner(self, learner_id: str) -> dict[str, int]: ...


class ProgressStoreUnavailable(RuntimeError):
    """The Postgres progress store cannot be reached, read or written; the driver's error is the cause."""


class SQLiteStateStore:
    """Learner progress in one SQLite file."""

    def __init__(self, path: str | PathLike[str], *, timeout: float = BUSY_TIMEOUT_SECONDS) -> None:
        """A store at ``path``, a file (created on first use). Raises ValueError for ``":memory:"``."""
        self._path = Path(path)
        if str(self._path) == _IN_MEMORY:
            raise ValueError("the progress store needs a database file, not ':memory:' (one connection per operation)")
        self._timeout = timeout
        self._ready = False  # the tables are made (and WAL set) by the first operation, never here
        self._mobile_ready = False  # additive mobile tables are made lazily on first mobile/delete op
        self._ready_lock = threading.Lock()

    @property
    def backend_name(self) -> Literal["sqlite"]:
        return "sqlite"

    @property
    def path(self) -> Path:
        return self._path

    def load(self, learner_id: str = DEFAULT_LEARNER_ID, profile: LearnerProfile | None = None) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)

        def read(connection: sqlite3.Connection) -> LearnerCourseState:
            with connection:
                if profile is not None:
                    connection.execute(_UPSERT_PROFILE, _profile_fields(key, profile, _stamp(_now())))
                return _stored_state(_sqlite_state(connection, key), key)

        return self._run(read)

    def save(
        self, learner_id: str, state: LearnerCourseState, unlock_all_mode: bool | None = None
    ) -> LearnerCourseState:
        """Merge the state under a SQLite write lock and return what was stored."""
        key = learner_key(learner_id)

        def write(connection: sqlite3.Connection) -> LearnerCourseState:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                current, raw = _state_snapshot(_sqlite_state(connection, key), key)
                merged = _merged_state(current, raw, state, unlock_all_mode)
                connection.execute(_UPSERT, (key, _merged_json(raw, merged), _stamp(_now())))
                return merged

        return self._run(write)

    def history(
        self, learner_id: str, limit: int, offset: int, profile: LearnerProfile | None = None
    ) -> tuple[LearnerCourseState, list[TestAttempt]]:
        key = learner_key(learner_id)

        def read(connection: sqlite3.Connection) -> tuple[LearnerCourseState, list[TestAttempt]]:
            with connection:
                if profile is not None:
                    connection.execute(_UPSERT_PROFILE, _profile_fields(key, profile, _stamp(_now())))
                state = _stored_state(_sqlite_state(connection, key), key)
                attempts = connection.execute(_SELECT_ATTEMPTS, (key, limit, offset)).fetchall()
                return state, [_attempt_row(row) for row in attempts]

        return self._run(read)

    def save_assessment(self, learner_id: str, assessment_id: str, lesson_id: str, assessment_json: str) -> None:
        """Keep a generated mastery test for ``learner_id`` and apply the bounded cleanup, in one transaction."""
        key = learner_key(learner_id)
        now = _now()

        def write(connection: sqlite3.Connection) -> None:
            with connection:
                connection.execute(_INSERT_ASSESSMENT, (assessment_id, key, lesson_id, assessment_json, _stamp(now)))
                connection.execute(_DELETE_EXPIRED, (_stamp(_expiry(now)),))
                connection.execute(_DELETE_EXCESS, (key, key, ASSESSMENTS_PER_LEARNER_MAX))

        self._run(write)

    def load_assessment(self, learner_id: str, assessment_id: str) -> tuple[str, str | None] | None:
        """The learner's test (its JSON, the digest it was graded with), or None: unknown, expired or another's."""
        key = learner_key(learner_id)
        cutoff = _stamp(_expiry(_now()))
        row = self._run(
            lambda connection: connection.execute(_SELECT_ASSESSMENT, (assessment_id, key, cutoff)).fetchone()
        )
        return None if row is None else (_json_text(row[0]), row[1])

    def record_grade(
        self,
        learner_id: str,
        assessment_id: str,
        digest: str,
        state: LearnerCourseState | None,
        lesson: LessonSpec,
        result: AssessmentResult,
        profile: LearnerProfile | None = None,
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Save the grade and history with the SQLite write lock held."""
        key = learner_key(learner_id)

        def write(connection: sqlite3.Connection) -> tuple[str | None, LearnerCourseState | None]:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                now = _now()
                row = connection.execute(_SELECT_ASSESSMENT, (assessment_id, key, _stamp(_expiry(now)))).fetchone()
                if row is None or row[1] is not None:
                    return (None if row is None else row[1]), None
                current, raw = _state_snapshot(_sqlite_state(connection, key), key)
                graded = _graded_state(current, raw, state, lesson, result, now)
                timestamp = _stamp(now)
                connection.execute(_UPSERT_PROFILE, _profile_fields(key, profile, timestamp))
                connection.execute(_INSERT_ATTEMPT, (str(uuid4()), *_attempt_fields(key, result, row[2], timestamp)))
                connection.execute(_MARK_GRADED, (digest, assessment_id, key))
                connection.execute(_UPSERT, (key, _merged_json(raw, graded), timestamp))
                return digest, graded

        return self._run(write)

    def upsert_push_token(
        self,
        learner_id: str,
        *,
        token: str,
        kind: PushTokenKind,
        bundle_id: str,
        environment: PushEnvironment,
        activity_id: str | None = None,
    ) -> None:
        key = learner_key(learner_id)
        cleaned_token = _non_empty_field("token", token)
        cleaned_bundle = _non_empty_field("bundle_id", bundle_id)
        cleaned_activity = activity_id.strip() if isinstance(activity_id, str) and activity_id.strip() else None
        now = _stamp(_now())

        def write(connection: sqlite3.Connection) -> None:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                connection.execute(
                    _UPSERT_PUSH_TOKEN,
                    (cleaned_token, key, kind, cleaned_activity, cleaned_bundle, environment, now),
                )
                connection.execute(_DELETE_EXCESS_PUSH_TOKENS, (key, key, PUSH_TOKENS_PER_LEARNER_MAX))

        self._run(write, mobile=True)

    def list_push_tokens(
        self,
        learner_id: str,
        *,
        kind: PushTokenKind | None = None,
        activity_id: str | None = None,
    ) -> list[PushTokenRecord]:
        key = learner_key(learner_id)
        rows = self._run(
            lambda connection: connection.execute(_SELECT_PUSH_TOKENS, (key,)).fetchall(),
            mobile=True,
        )
        records = [_push_token_row(row) for row in rows]
        if kind is not None:
            records = [item for item in records if item["kind"] == kind]
        if activity_id is not None:
            records = [item for item in records if item["activity_id"] == activity_id]
        return records

    def delete_push_token(self, learner_id: str, token: str) -> bool:
        key = learner_key(learner_id)
        cleaned_token = _non_empty_field("token", token)

        def write(connection: sqlite3.Connection) -> bool:
            with connection:
                cursor = connection.execute(_DELETE_PUSH_TOKEN, (cleaned_token, key))
                return cursor.rowcount > 0

        return self._run(write, mobile=True)

    def prune_push_token_by_value(self, token: str) -> bool:
        cleaned_token = _non_empty_field("token", token)

        def write(connection: sqlite3.Connection) -> bool:
            with connection:
                cursor = connection.execute(_PRUNE_PUSH_TOKEN_BY_VALUE, (cleaned_token,))
                return cursor.rowcount > 0

        return self._run(write, mobile=True)

    def save_turn_checkpoint(
        self,
        learner_id: str,
        *,
        turn_id: str,
        lesson_id: str,
        step_id: str | None,
        status: TurnCheckpointStatus,
        last_seq: int,
        events: list[dict[str, Any]],
    ) -> None:
        key = learner_key(learner_id)
        cleaned_turn = _non_empty_field("turn_id", turn_id)
        cleaned_lesson = _non_empty_field("lesson_id", lesson_id)
        now = _now()
        events_json = json.dumps(events, ensure_ascii=False)

        def write(connection: sqlite3.Connection) -> None:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                connection.execute(
                    _UPSERT_TURN_CHECKPOINT,
                    (cleaned_turn, key, cleaned_lesson, step_id, status, int(last_seq), events_json, _stamp(now)),
                )
                connection.execute(_DELETE_EXPIRED_CHECKPOINTS, (_stamp(_checkpoint_expiry(now)),))
                connection.execute(_DELETE_EXCESS_CHECKPOINTS, (key, key, TURN_CHECKPOINTS_PER_LEARNER_MAX))

        self._run(write, mobile=True)

    def load_turn_checkpoint(self, learner_id: str, turn_id: str) -> TurnCheckpointRecord | None:
        key = learner_key(learner_id)
        cleaned_turn = _non_empty_field("turn_id", turn_id)
        cutoff = _stamp(_checkpoint_expiry(_now()))
        row = self._run(
            lambda connection: connection.execute(_SELECT_TURN_CHECKPOINT, (cleaned_turn, key, cutoff)).fetchone(),
            mobile=True,
        )
        return None if row is None else _checkpoint_row(row)

    def save_oauth_token(self, learner_id: str, provider: str, encrypted_refresh_token: str) -> None:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)
        cleaned_secret = _non_empty_field("encrypted_refresh_token", encrypted_refresh_token)
        now = _stamp(_now())

        def write(connection: sqlite3.Connection) -> None:
            with connection:
                connection.execute(_UPSERT_OAUTH_TOKEN, (key, cleaned_provider, cleaned_secret, now))

        self._run(write, mobile=True)

    def load_oauth_token(self, learner_id: str, provider: str) -> str | None:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)
        row = self._run(
            lambda connection: connection.execute(_SELECT_OAUTH_TOKEN, (key, cleaned_provider)).fetchone(),
            mobile=True,
        )
        return None if row is None else str(row[0])

    def delete_oauth_token(self, learner_id: str, provider: str) -> bool:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)

        def write(connection: sqlite3.Connection) -> bool:
            with connection:
                cursor = connection.execute(_DELETE_OAUTH_TOKEN, (key, cleaned_provider))
                return cursor.rowcount > 0

        return self._run(write, mobile=True)

    def delete_learner(self, learner_id: str) -> dict[str, int]:
        """Atomically delete all rows for ``learner_id`` across every learner table in one transaction."""
        key = learner_key(learner_id)

        def write(connection: sqlite3.Connection) -> dict[str, int]:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                counts: dict[str, int] = {}
                for table_name, sql in _DELETE_LEARNER_TABLES:
                    cursor = connection.execute(sql, (key,))
                    counts[table_name] = max(0, cursor.rowcount)
                return counts

        return self._run(write, mobile=True)

    def _run[T](self, work: Callable[[sqlite3.Connection], T], *, mobile: bool = False) -> T:
        """``work`` on a connection of its own, always closed. When a table has gone missing since this store made
        it (the file was removed or replaced while the server ran), the tables are made again and ``work`` is tried
        once more."""
        try:
            with closing(self._connect(mobile=mobile)) as connection:
                return work(connection)
        except sqlite3.OperationalError as error:
            if _MISSING_TABLE not in str(error):
                raise
        self._ready = False
        self._mobile_ready = False
        with closing(self._connect(mobile=mobile)) as connection:
            return work(connection)

    def _connect(self, *, mobile: bool = False) -> sqlite3.Connection:
        """A new connection to the database, its directory made first when missing; the store's first connection
        also sets up the file (``_prepare``)."""
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as error:  # the documented contract is sqlite3.Error for any unusable location
            raise sqlite3.OperationalError(f"cannot create the directory of {self._path}: {error}") from error
        # ``timeout`` is SQLite's busy timeout: a writer waits this long for another one's lock.
        connection = sqlite3.connect(self._path, timeout=self._timeout)
        try:
            connection.execute("PRAGMA foreign_keys=ON")
            self._prepare(connection, mobile=mobile)
        except BaseException:
            connection.close()
            raise
        return connection

    def _prepare(self, connection: sqlite3.Connection, *, mobile: bool = False) -> None:
        """Once per store (and again after ``_run`` found a table missing): write-ahead logging and the tables.
        On every connection: ``synchronous=NORMAL``, safe with WAL and one fsync fewer per commit."""
        if not self._ready or (mobile and not self._mobile_ready):
            with self._ready_lock:
                if not self._ready:
                    try:
                        connection.execute("PRAGMA journal_mode=WAL").fetchone()
                    except sqlite3.Error:
                        pass  # WAL is unavailable here (a read-only or network filesystem): the journal it has
                    for statement in _CORE_SCHEMA:
                        connection.execute(statement)  # raises what really is wrong with the database
                    self._ready = True
                if mobile and not self._mobile_ready:
                    for statement in _MOBILE_SCHEMA:
                        connection.execute(statement)
                    self._mobile_ready = True
        connection.execute("PRAGMA synchronous=NORMAL")


class PostgresStateStore:
    """Learner progress in one Postgres table, through psycopg 3 (module docstring)."""

    def __init__(self, dsn: str, *, connect_fn: ConnectFn | None = None) -> None:
        """A store on the database at ``dsn`` (``DATABASE_URL``). ``connect_fn(dsn)`` opens a connection (default:
        ``psycopg.connect`` with a connect timeout). Raises ValueError for a blank DSN. Connects on first use only."""
        if not isinstance(dsn, str) or not dsn.strip():
            raise ValueError("the Postgres progress store needs a DATABASE_URL")
        self._dsn = dsn.strip()
        self._connect_fn = connect_fn  # None: the default driver, looked up at each connection
        self._ready = False  # the tables are made in the first transaction, never here
        self._ready_lock = threading.Lock()

    def __repr__(self) -> str:
        return "PostgresStateStore(dsn='***')"  # the DSN holds the database password

    @property
    def backend_name(self) -> Literal["postgres"]:
        return "postgres"

    def load(self, learner_id: str = DEFAULT_LEARNER_ID, profile: LearnerProfile | None = None) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)

        def read(cursor: Any) -> LearnerCourseState:
            if profile is not None:
                cursor.execute(PG_UPSERT_PROFILE, _profile_fields(key, profile, _now()))
            cursor.execute(PG_SELECT, (key,))
            row = cursor.fetchone()
            return _stored_state(None if row is None else row[0], key)

        return self._run(read)

    def save(
        self, learner_id: str, state: LearnerCourseState, unlock_all_mode: bool | None = None
    ) -> LearnerCourseState:
        """Merge the state under its row lock and return what was stored."""
        key = learner_key(learner_id)

        def write(cursor: Any) -> LearnerCourseState:
            current, raw = _state_snapshot(_postgres_locked_state(cursor, key), key)
            merged = _merged_state(current, raw, state, unlock_all_mode)
            cursor.execute(PG_UPSERT, (key, _merged_json(raw, merged), _now()))
            return merged

        return self._run(write)

    def history(
        self, learner_id: str, limit: int, offset: int, profile: LearnerProfile | None = None
    ) -> tuple[LearnerCourseState, list[TestAttempt]]:
        key = learner_key(learner_id)

        def read(cursor: Any) -> tuple[LearnerCourseState, list[TestAttempt]]:
            if profile is not None:
                cursor.execute(PG_UPSERT_PROFILE, _profile_fields(key, profile, _now()))
            cursor.execute(PG_SELECT, (key,))
            row = cursor.fetchone()
            state = _stored_state(None if row is None else row[0], key)
            cursor.execute(PG_SELECT_ATTEMPTS, (key, limit, offset))
            return state, [_attempt_row(row) for row in cursor.fetchall()]

        return self._run(read)

    def save_assessment(self, learner_id: str, assessment_id: str, lesson_id: str, assessment_json: str) -> None:
        """Keep a generated mastery test for ``learner_id`` and apply the bounded cleanup, in one transaction."""
        key = learner_key(learner_id)
        now = _now()

        def write(cursor: Any) -> None:
            cursor.execute(PG_INSERT_ASSESSMENT, (assessment_id, key, lesson_id, assessment_json, now))
            cursor.execute(PG_DELETE_EXPIRED, (_expiry(now),))
            cursor.execute(PG_DELETE_EXCESS, (key, key, ASSESSMENTS_PER_LEARNER_MAX))

        self._run(write)

    def load_assessment(self, learner_id: str, assessment_id: str) -> tuple[str, str | None] | None:
        """The learner's test (its JSON, the digest it was graded with), or None: unknown, expired or another's."""
        key = learner_key(learner_id)
        cutoff = _expiry(_now())

        def read(cursor: Any) -> Any:
            cursor.execute(PG_SELECT_ASSESSMENT, (assessment_id, key, cutoff))
            return cursor.fetchone()

        row = self._run(read)
        return None if row is None else (_json_text(row[0]), row[1])

    def record_grade(
        self,
        learner_id: str,
        assessment_id: str,
        digest: str,
        state: LearnerCourseState | None,
        lesson: LessonSpec,
        result: AssessmentResult,
        profile: LearnerProfile | None = None,
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Save the grade and history while holding the assessment and learner row locks."""
        key = learner_key(learner_id)

        def write(cursor: Any) -> tuple[str | None, LearnerCourseState | None]:
            cursor.execute(PG_LOCK_ASSESSMENT, (assessment_id, key, _expiry(_now())))
            row = cursor.fetchone()
            if row is None or row[1] is not None:
                return (None if row is None else row[1]), None
            current, raw = _state_snapshot(_postgres_locked_state(cursor, key), key)
            now = _now()
            graded = _graded_state(current, raw, state, lesson, result, now)
            cursor.execute(PG_UPSERT_PROFILE, _profile_fields(key, profile, now))
            cursor.execute(PG_INSERT_ATTEMPT, _attempt_fields(key, result, row[2], now))
            cursor.execute(PG_MARK_GRADED, (digest, assessment_id, key))
            cursor.execute(PG_UPSERT, (key, _merged_json(raw, graded), now))
            return digest, graded

        return self._run(write)

    def upsert_push_token(
        self,
        learner_id: str,
        *,
        token: str,
        kind: PushTokenKind,
        bundle_id: str,
        environment: PushEnvironment,
        activity_id: str | None = None,
    ) -> None:
        key = learner_key(learner_id)
        cleaned_token = _non_empty_field("token", token)
        cleaned_bundle = _non_empty_field("bundle_id", bundle_id)
        cleaned_activity = activity_id.strip() if isinstance(activity_id, str) and activity_id.strip() else None
        now = _now()

        def write(cursor: Any) -> None:
            cursor.execute(
                PG_UPSERT_PUSH_TOKEN,
                (cleaned_token, key, kind, cleaned_activity, cleaned_bundle, environment, now),
            )
            cursor.execute(PG_DELETE_EXCESS_PUSH_TOKENS, (key, key, PUSH_TOKENS_PER_LEARNER_MAX))

        self._run(write)

    def list_push_tokens(
        self,
        learner_id: str,
        *,
        kind: PushTokenKind | None = None,
        activity_id: str | None = None,
    ) -> list[PushTokenRecord]:
        key = learner_key(learner_id)

        def read(cursor: Any) -> list[PushTokenRecord]:
            cursor.execute(PG_SELECT_PUSH_TOKENS, (key,))
            return [_push_token_row(row) for row in cursor.fetchall()]

        records = self._run(read)
        if kind is not None:
            records = [item for item in records if item["kind"] == kind]
        if activity_id is not None:
            records = [item for item in records if item["activity_id"] == activity_id]
        return records

    def delete_push_token(self, learner_id: str, token: str) -> bool:
        key = learner_key(learner_id)
        cleaned_token = _non_empty_field("token", token)

        def write(cursor: Any) -> bool:
            cursor.execute(PG_DELETE_PUSH_TOKEN, (cleaned_token, key))
            return _cursor_rowcount(cursor) > 0

        return self._run(write)

    def prune_push_token_by_value(self, token: str) -> bool:
        cleaned_token = _non_empty_field("token", token)

        def write(cursor: Any) -> bool:
            cursor.execute(PG_PRUNE_PUSH_TOKEN_BY_VALUE, (cleaned_token,))
            return _cursor_rowcount(cursor) > 0

        return self._run(write)

    def save_turn_checkpoint(
        self,
        learner_id: str,
        *,
        turn_id: str,
        lesson_id: str,
        step_id: str | None,
        status: TurnCheckpointStatus,
        last_seq: int,
        events: list[dict[str, Any]],
    ) -> None:
        key = learner_key(learner_id)
        cleaned_turn = _non_empty_field("turn_id", turn_id)
        cleaned_lesson = _non_empty_field("lesson_id", lesson_id)
        now = _now()
        events_json = json.dumps(events, ensure_ascii=False)

        def write(cursor: Any) -> None:
            cursor.execute(
                PG_UPSERT_TURN_CHECKPOINT,
                (cleaned_turn, key, cleaned_lesson, step_id, status, int(last_seq), events_json, now),
            )
            cursor.execute(PG_DELETE_EXPIRED_CHECKPOINTS, (_checkpoint_expiry(now),))
            cursor.execute(PG_DELETE_EXCESS_CHECKPOINTS, (key, key, TURN_CHECKPOINTS_PER_LEARNER_MAX))

        self._run(write)

    def load_turn_checkpoint(self, learner_id: str, turn_id: str) -> TurnCheckpointRecord | None:
        key = learner_key(learner_id)
        cleaned_turn = _non_empty_field("turn_id", turn_id)
        cutoff = _checkpoint_expiry(_now())

        def read(cursor: Any) -> Any:
            cursor.execute(PG_SELECT_TURN_CHECKPOINT, (cleaned_turn, key, cutoff))
            return cursor.fetchone()

        row = self._run(read)
        return None if row is None else _checkpoint_row(row)

    def save_oauth_token(self, learner_id: str, provider: str, encrypted_refresh_token: str) -> None:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)
        cleaned_secret = _non_empty_field("encrypted_refresh_token", encrypted_refresh_token)
        now = _now()

        def write(cursor: Any) -> None:
            cursor.execute(PG_UPSERT_OAUTH_TOKEN, (key, cleaned_provider, cleaned_secret, now))

        self._run(write)

    def load_oauth_token(self, learner_id: str, provider: str) -> str | None:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)

        def read(cursor: Any) -> Any:
            cursor.execute(PG_SELECT_OAUTH_TOKEN, (key, cleaned_provider))
            return cursor.fetchone()

        row = self._run(read)
        return None if row is None else str(row[0])

    def delete_oauth_token(self, learner_id: str, provider: str) -> bool:
        key = learner_key(learner_id)
        cleaned_provider = _non_empty_field("provider", provider)

        def write(cursor: Any) -> bool:
            cursor.execute(PG_DELETE_OAUTH_TOKEN, (key, cleaned_provider))
            return _cursor_rowcount(cursor) > 0

        return self._run(write)

    def delete_learner(self, learner_id: str) -> dict[str, int]:
        """Atomically delete all rows for ``learner_id`` across every learner table in one transaction."""
        key = learner_key(learner_id)

        def write(cursor: Any) -> dict[str, int]:
            counts: dict[str, int] = {}
            for table_name, sql in PG_DELETE_LEARNER_TABLES:
                cursor.execute(sql, (key,))
                counts[table_name] = _cursor_rowcount(cursor)
            return counts

        return self._run(write)

    def _run[T](self, work: Callable[[Any], T]) -> T:
        """``work(cursor)`` in one transaction on a new connection (``_transaction``). When a table has gone missing
        since this store made it, the tables are made again and ``work`` is tried once more. Any other driver error
        is ProgressStoreUnavailable."""
        import psycopg  # its error classes; loaded on first use, so a server without Postgres never imports it

        try:
            try:
                return self._transaction(work)
            except psycopg.errors.UndefinedTable:
                self._ready = False
                return self._transaction(work)
        except psycopg.Error as error:
            raise ProgressStoreUnavailable(f"Postgres progress store: {type(error).__name__}") from error

    def _transaction[T](self, work: Callable[[Any], T]) -> T:
        """One transaction: psycopg's connection context commits on success, rolls back on an error and closes.
        The store's first transaction makes the tables before ``work`` (once: the others wait for it)."""
        connect = self._connect_fn or _psycopg_connect
        with self._ready_lock:
            if not self._ready:
                with connect(self._dsn) as connection, connection.cursor() as cursor:
                    # The process-local lock cannot serialize schema creation across workers.
                    cursor.execute(PG_SCHEMA_LOCK)
                    for statement in PG_SCHEMA:
                        cursor.execute(statement)
                    result = work(cursor)
                self._ready = True  # only once the transaction that made the tables is committed
                return result
        with connect(self._dsn) as connection, connection.cursor() as cursor:
            return work(cursor)


def open_state_store(settings: Settings) -> ProgressStore | None:
    """The progress store the settings name (module docstring): Postgres at ``settings.database_url`` when live,
    else SQLite at ``settings.state_db_path``, else None (stateless mode). Offline never connects to Postgres.
    Raises ValueError when the SQLite path is ``":memory:"``."""
    if settings.database_url and not settings.offline:
        return PostgresStateStore(settings.database_url)
    path = settings.state_db_path
    return None if path is None else SQLiteStateStore(path)


def learner_key(learner_id: str) -> str:
    """The row key of a learner id: stripped, 1-128 characters. Raises ValueError otherwise (its message echoes at
    most LEARNER_ID_ECHO_CHARS characters of the id, so a huge one is never sent back whole)."""
    key = learner_id.strip() if isinstance(learner_id, str) else ""
    if not key or len(key) > MAX_LEARNER_ID_LENGTH:
        shown = repr(learner_id)
        shown = shown if len(shown) <= LEARNER_ID_ECHO_CHARS else f"{shown[:LEARNER_ID_ECHO_CHARS]}..."
        raise ValueError(f"learner id must be 1-{MAX_LEARNER_ID_LENGTH} characters, got {shown}")
    return key


def _now() -> datetime:
    return datetime.now(UTC)


def _expiry(now: datetime) -> datetime:
    """The creation time before which a mastery test has expired."""
    return now - timedelta(seconds=ASSESSMENT_TTL_SECONDS)


def _checkpoint_expiry(now: datetime) -> datetime:
    """The update time before which a turn checkpoint has expired."""
    return now - timedelta(seconds=TURN_CHECKPOINT_TTL_SECONDS)


def _non_empty_field(name: str, value: str) -> str:
    cleaned = value.strip() if isinstance(value, str) else ""
    if not cleaned:
        raise ValueError(f"{name} must be a non-empty string")
    return cleaned


def _cursor_rowcount(cursor: Any) -> int:
    raw = getattr(cursor, "rowcount", 0)
    return max(0, int(raw)) if isinstance(raw, int) else 0


def _iso_text(value: Any) -> str:
    return value.isoformat() if isinstance(value, datetime) else str(value)


def _push_token_row(row: tuple[Any, ...]) -> PushTokenRecord:
    token, learner_id, kind, activity_id, bundle_id, environment, updated_at = row
    return {
        "token": str(token),
        "learner_id": str(learner_id),
        "kind": str(kind),
        "activity_id": None if activity_id is None else str(activity_id),
        "bundle_id": str(bundle_id),
        "environment": str(environment),
        "updated_at": _iso_text(updated_at),
    }


def _checkpoint_row(row: tuple[Any, ...]) -> TurnCheckpointRecord | None:
    turn_id, learner_id, lesson_id, step_id, status, last_seq, raw_events, updated_at = row
    try:
        if isinstance(raw_events, bytes | bytearray):
            decoded: Any = json.loads(raw_events.decode("utf-8"))
        elif isinstance(raw_events, str):
            decoded = json.loads(raw_events)
        else:
            decoded = raw_events
        if not isinstance(decoded, list):
            raise ValueError("checkpoint events must be a JSON list")
        events: list[dict[str, Any]] = [item for item in decoded if isinstance(item, dict)]
    except (ValueError, TypeError) as error:
        logfire.warn(
            "Unreadable turn checkpoint {turn_id}: {reason}",
            turn_id=str(turn_id),
            reason=_reason(error),
        )
        return None
    return {
        "turn_id": str(turn_id),
        "learner_id": str(learner_id),
        "lesson_id": str(lesson_id),
        "step_id": None if step_id is None else str(step_id),
        "status": str(status),
        "last_seq": int(last_seq),
        "events": events,
        "updated_at": _iso_text(updated_at),
    }


def _stamp(moment: datetime) -> str:
    """SQLite's ``created_at``: ISO-8601 UTC text of one fixed width, so text order is time order."""
    return moment.astimezone(UTC).isoformat(timespec="microseconds")


def _json_text(raw: object) -> str:
    """A stored test's JSON as text (SQLite keeps the text; Postgres JSONB arrives already decoded)."""
    return raw if isinstance(raw, str) else json.dumps(raw)


def _psycopg_connect(dsn: str) -> Any:
    import psycopg

    return psycopg.connect(dsn, connect_timeout=CONNECT_TIMEOUT_SECONDS)


def _stored_state(raw: object, key: str) -> LearnerCourseState:
    return _state_snapshot(raw, key)[0]


def _state_snapshot(raw: object, key: str) -> tuple[LearnerCourseState, dict[str, Any] | None]:
    """The state a row holds (JSON text or bytes; Postgres JSONB arrives already decoded), owned by ``key``; a
    fresh state plus a warning when it is unreadable. The raw value is kept only for a valid row."""
    if raw is None:
        return LearnerCourseState(learner_id=key), None
    try:
        if isinstance(raw, bytes | bytearray):
            raw = raw.decode("utf-8")
        decoded = json.loads(raw) if isinstance(raw, str) else raw
        state = LearnerCourseState.model_validate(decoded)
    except (ValidationError, ValueError, TypeError) as error:
        logfire.warn(
            "Unreadable course progress for learner {learner_id}; starting fresh: {reason}",
            learner_id=key,
            reason=_reason(error),
        )
        return LearnerCourseState(learner_id=key), None
    return _owned_by(state, key), decoded if isinstance(decoded, dict) else None


def _sqlite_state(connection: sqlite3.Connection, key: str) -> object:
    # Let Pydantic report an unreadable row even when the stored text has invalid UTF-8.
    connection.text_factory = bytes
    try:
        row = connection.execute(_SELECT, (key,)).fetchone()
    finally:
        connection.text_factory = str
    return None if row is None else row[0]


def _postgres_locked_state(cursor: Any, key: str) -> object:
    cursor.execute(PG_LOCK_STATE, (key,))
    row = cursor.fetchone()
    if row is None:
        # A concurrent first save waits at the unique key, then reads the winner's row under the same lock.
        cursor.execute(PG_SEED_STATE, (key, _now()))
        cursor.execute(PG_LOCK_STATE, (key,))
        row = cursor.fetchone()
    return row[0]


def _merged_state(
    current: LearnerCourseState,
    raw: dict[str, Any] | None,
    incoming: LearnerCourseState,
    unlock_all_mode: bool | None = None,
) -> LearnerCourseState:
    merged = merge_progress(current, incoming, trust_attempt_times=False)
    preference = current.unlock_all_mode if raw else incoming.unlock_all_mode
    return merged.model_copy(
        update={
            "learner_id": current.learner_id,
            "unlock_all_mode": preference if unlock_all_mode is None else unlock_all_mode,
        }
    )


def _graded_state(
    current: LearnerCourseState,
    raw: dict[str, Any] | None,
    incoming: LearnerCourseState | None,
    lesson: LessonSpec,
    result: AssessmentResult,
    submitted_at: datetime,
) -> LearnerCourseState:
    state = current if incoming is None else _merged_state(current, raw, incoming)
    graded = apply_assessment_result(state, lesson, result)
    progress = graded.lessons[lesson.id].model_copy(update={"last_attempt_at": submitted_at})
    return graded.model_copy(update={"lessons": {**graded.lessons, lesson.id: progress}})


def _merged_json(previous: dict[str, Any] | None, state: LearnerCourseState) -> str:
    """Keep the extra keys in the stored JSON. Request models discard unknown user input."""
    serialized = state.model_dump(mode="json")
    if previous is not None:
        _keep_stored_fields(previous, serialized)
    return json.dumps(serialized)


def _keep_stored_fields(previous: dict[str, Any], updated: dict[str, Any]) -> None:
    for key, value in previous.items():
        if key not in updated:
            updated[key] = value
        elif isinstance(value, dict) and isinstance(updated[key], dict):
            _keep_stored_fields(value, updated[key])


def _profile_fields(key: str, profile: LearnerProfile | None, now: object) -> tuple[Any, ...]:
    details = profile if profile is not None else LearnerProfile()
    return key, details.email, details.first_name, details.last_name, now, now


def _attempt_fields(key: str, result: AssessmentResult, started_at: object, submitted_at: object) -> tuple[Any, ...]:
    return (
        key,
        result.lesson_id,
        result.assessment_id,
        result.correct_count,
        result.total_count,
        result.passed,
        started_at,
        submitted_at,
        json.dumps([question.model_dump(mode="json") for question in result.question_results]),
    )


def _attempt_row(row: tuple[Any, ...]) -> TestAttempt:
    lesson_id, assessment_id, score, max_score, passed, submitted_at = row
    return {
        "lesson_id": lesson_id,
        "assessment_id": assessment_id,
        "score": None if score is None else float(score),
        "max_score": None if max_score is None else float(max_score),
        "passed": None if passed is None else bool(passed),
        "submitted_at": submitted_at.isoformat() if isinstance(submitted_at, datetime) else submitted_at,
    }


def _reason(error: Exception) -> str:
    first_line = next(iter(str(error).splitlines()), "")
    return f"{type(error).__name__}: {first_line}" if first_line else type(error).__name__


def _owned_by(state: LearnerCourseState, key: str) -> LearnerCourseState:
    return state if state.learner_id == key else state.model_copy(update={"learner_id": key})


__all__ = [
    "ASSESSMENTS_PER_LEARNER_MAX",
    "ASSESSMENTS_TABLE",
    "ASSESSMENT_TTL_SECONDS",
    "BUSY_TIMEOUT_SECONDS",
    "CONNECT_TIMEOUT_SECONDS",
    "OAUTH_TOKENS_TABLE",
    "PUSH_TOKENS_PER_LEARNER_MAX",
    "PUSH_TOKENS_TABLE",
    "TABLE",
    "TURN_CHECKPOINTS_PER_LEARNER_MAX",
    "TURN_CHECKPOINTS_TABLE",
    "TURN_CHECKPOINT_TTL_SECONDS",
    "PostgresStateStore",
    "ProgressStore",
    "ProgressStoreUnavailable",
    "PushEnvironment",
    "PushTokenKind",
    "PushTokenRecord",
    "SQLiteStateStore",
    "StoreBackend",
    "TurnCheckpointRecord",
    "TurnCheckpointStatus",
    "learner_key",
    "open_state_store",
]
