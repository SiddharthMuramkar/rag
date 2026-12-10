"""Optional persistence of learner progress (SPEC 4.4; v2 SPEC 6.2): one ``ProgressStore`` protocol, two backends.

``open_state_store`` picks the backend from the settings:
  1. ``DATABASE_URL`` set and not offline: ``PostgresStateStore`` (psycopg 3, plain SQL, no ORM).
  2. Else ``RAGBOT_STATE_DB`` naming a file: ``SQLiteStateStore`` (stdlib ``sqlite3``).
  3. Else None: the course API stays stateless (the client keeps its progress and posts it back).

Both keep one row per learner::

    learner_state(learner_id TEXT PRIMARY KEY, state_json NOT NULL, updated_at NOT NULL)

``state_json`` is ``LearnerCourseState.model_dump_json()`` (SQLite TEXT, Postgres JSONB); ``updated_at`` is the save
time in UTC (SQLite ISO-8601 TEXT, Postgres TIMESTAMPTZ).

- Every operation opens its own connection (safe from any FastAPI worker thread) and makes the table when it is
  missing (an idempotent ``CREATE TABLE IF NOT EXISTS``); a save is one atomic upsert
  (``INSERT ... ON CONFLICT (learner_id) DO UPDATE``). Nothing is created before the first operation.
- ``load`` never fails on what a row holds: a missing row is a fresh default state, and a row that is not valid
  JSON (text that is not even valid UTF-8 included) or not a valid state is a fresh default state plus a Logfire
  warning.
- The learner id is the row key, stripped; it must be 1-128 characters (ValueError otherwise). A loaded or saved
  state always carries the learner id of its row.

SQLiteStateStore
  Connections wait out each other's locks (a busy timeout), and each makes the parent directory when it is
  missing, so a store keeps working when its file is removed while it runs. A database that cannot be opened or
  written (a corrupt file, a directory that cannot be created, a read-only location) raises ``sqlite3.Error``,
  always (the caller decides how to report it). The path must name a file: ``":memory:"`` is rejected
  (ValueError), since every connection would get its own empty in-memory database.

PostgresStateStore
  A connection comes from ``connect_fn(dsn)``: by default ``psycopg.connect`` with a CONNECT_TIMEOUT_SECONDS
  connect timeout; tests pass a fake, so no test needs a server. An operation is one transaction: committed when
  it succeeds, rolled back when it fails, and the connection is always closed. A database that cannot be reached,
  read or written raises ``ProgressStoreUnavailable``, the driver's error chained. The DSN holds credentials: it is
  never part of a repr or a message.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Callable, Iterator
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from os import PathLike
from pathlib import Path
from typing import Any, Literal, Protocol, runtime_checkable

import logfire
from pydantic import ValidationError

from ragbot.config import Settings
from ragbot.course.models import DEFAULT_LEARNER_ID, MAX_LEARNER_ID_LENGTH, LearnerCourseState

BUSY_TIMEOUT_SECONDS = 5.0
CONNECT_TIMEOUT_SECONDS = 5  # psycopg's connect_timeout: an unreachable Postgres fails fast instead of hanging
TABLE = "learner_state"

_CREATE_TABLE = f"""
CREATE TABLE IF NOT EXISTS {TABLE} (
    learner_id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
)
"""
_IN_MEMORY = ":memory:"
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
PG_UPSERT = f"""
INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (%s, %s::jsonb, %s)
ON CONFLICT (learner_id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = EXCLUDED.updated_at
"""

StoreBackend = Literal["sqlite", "postgres"]
ConnectFn = Callable[[str], Any]  # a DSN to an open psycopg-style connection (a context manager with ``cursor()``)


@runtime_checkable
class ProgressStore(Protocol):
    """Where a learner's course state is kept between requests (module docstring)."""

    @property
    def backend_name(self) -> StoreBackend: ...

    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState: ...

    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState: ...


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

    @property
    def backend_name(self) -> Literal["sqlite"]:
        return "sqlite"

    @property
    def path(self) -> Path:
        return self._path

    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)
        with closing(self._connect()) as connection:
            # Read the text as bytes and let pydantic decode it: text that is not valid UTF-8 (a bit flipped on disk;
            # SQLite keeps no checksums) is then an unreadable row, not a sqlite3 decoding error on every load.
            connection.text_factory = bytes
            row = connection.execute(_SELECT, (key,)).fetchone()
        if row is None:
            return LearnerCourseState(learner_id=key)
        return _stored_state(row[0], key)

    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState:
        """Save the learner's state in one atomic upsert and return what was stored (carrying ``learner_id``)."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        updated_at = datetime.now(UTC).isoformat()
        with closing(self._connect()) as connection, connection:
            connection.execute(_UPSERT, (key, stored.model_dump_json(), updated_at))
        return stored

    def _connect(self) -> sqlite3.Connection:
        """A new connection to the database, its directory and table made first when missing."""
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as error:  # the documented contract is sqlite3.Error for any unusable location
            raise sqlite3.OperationalError(f"cannot create the directory of {self._path}: {error}") from error
        # ``timeout`` is SQLite's busy timeout: a writer waits this long for another one's lock.
        connection = sqlite3.connect(self._path, timeout=self._timeout)
        try:
            connection.execute(_CREATE_TABLE)  # a no-op read of the schema once the table exists
        except BaseException:
            connection.close()
            raise
        return connection


class PostgresStateStore:
    """Learner progress in one Postgres table, through psycopg 3 (module docstring)."""

    def __init__(self, dsn: str, *, connect_fn: ConnectFn | None = None) -> None:
        """A store on the database at ``dsn`` (``DATABASE_URL``). ``connect_fn(dsn)`` opens a connection (default:
        ``psycopg.connect`` with a connect timeout). Raises ValueError for a blank DSN. Connects on first use only."""
        if not isinstance(dsn, str) or not dsn.strip():
            raise ValueError("the Postgres progress store needs a DATABASE_URL")
        self._dsn = dsn.strip()
        self._connect_fn: ConnectFn = connect_fn or _psycopg_connect

    def __repr__(self) -> str:
        return "PostgresStateStore(dsn='***')"  # the DSN holds the database password

    @property
    def backend_name(self) -> Literal["postgres"]:
        return "postgres"

    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)
        with self._transaction() as cursor:
            cursor.execute(PG_SELECT, (key,))
            row = cursor.fetchone()
        if row is None:
            return LearnerCourseState(learner_id=key)
        return _stored_state(row[0], key)

    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState:
        """Save the learner's state in one atomic upsert and return what was stored (carrying ``learner_id``)."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        with self._transaction() as cursor:
            cursor.execute(PG_UPSERT, (key, stored.model_dump_json(), datetime.now(UTC)))
        return stored

    @contextmanager
    def _transaction(self) -> Iterator[Any]:
        """A cursor in one transaction on a new connection, the table made first. psycopg's connection context
        commits on success, rolls back on an error and closes; any driver error is ProgressStoreUnavailable."""
        import psycopg  # its error classes; loaded on first use, so a server without Postgres never imports it

        try:
            with self._connect_fn(self._dsn) as connection, connection.cursor() as cursor:
                cursor.execute(PG_CREATE_TABLE)
                yield cursor
        except psycopg.Error as error:
            raise ProgressStoreUnavailable(f"Postgres progress store: {type(error).__name__}") from error


def open_state_store(settings: Settings) -> ProgressStore | None:
    """The progress store the settings name (module docstring): Postgres at ``settings.database_url`` when live,
    else SQLite at ``settings.state_db_path``, else None (stateless mode). Offline never connects to Postgres.
    Raises ValueError when the SQLite path is ``":memory:"``."""
    if settings.database_url and not settings.offline:
        return PostgresStateStore(settings.database_url)
    path = settings.state_db_path
    return None if path is None else SQLiteStateStore(path)


def learner_key(learner_id: str) -> str:
    """The row key of a learner id: stripped, 1-128 characters. Raises ValueError otherwise."""
    key = learner_id.strip() if isinstance(learner_id, str) else ""
    if not key or len(key) > MAX_LEARNER_ID_LENGTH:
        raise ValueError(f"learner id must be 1-{MAX_LEARNER_ID_LENGTH} characters, got {learner_id!r}")
    return key


def _psycopg_connect(dsn: str) -> Any:
    import psycopg

    return psycopg.connect(dsn, connect_timeout=CONNECT_TIMEOUT_SECONDS)


def _stored_state(raw: object, key: str) -> LearnerCourseState:
    """The state a row holds (JSON text or bytes; Postgres JSONB arrives already decoded), owned by ``key``; a
    fresh state plus a warning when it is unreadable."""
    try:
        if isinstance(raw, str | bytes | bytearray):
            state = LearnerCourseState.model_validate_json(raw)
        else:
            state = LearnerCourseState.model_validate(raw)
    except (ValidationError, ValueError, TypeError) as error:
        logfire.warn(
            "Unreadable course progress for learner {learner_id}; starting fresh: {reason}",
            learner_id=key,
            reason=_reason(error),
        )
        return LearnerCourseState(learner_id=key)
    return _owned_by(state, key)


def _reason(error: Exception) -> str:
    first_line = next(iter(str(error).splitlines()), "")
    return f"{type(error).__name__}: {first_line}" if first_line else type(error).__name__


def _owned_by(state: LearnerCourseState, key: str) -> LearnerCourseState:
    return state if state.learner_id == key else state.model_copy(update={"learner_id": key})


__all__ = [
    "BUSY_TIMEOUT_SECONDS",
    "CONNECT_TIMEOUT_SECONDS",
    "TABLE",
    "PostgresStateStore",
    "ProgressStore",
    "ProgressStoreUnavailable",
    "SQLiteStateStore",
    "StoreBackend",
    "learner_key",
    "open_state_store",
]
