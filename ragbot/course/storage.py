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
``record_grade`` marks a test graded and saves the learner's graded state in one transaction, once: the first
digest wins, as in the in-memory cache.

- Every operation opens its own connection (safe from any FastAPI worker thread). The tables are made once per
  store object, by its first operation (idempotent ``CREATE TABLE IF NOT EXISTS``, behind a lock), and made again
  when an operation finds one missing (the database was replaced while the server ran): the operation is then
  tried once more. A save is one atomic upsert (``INSERT ... ON CONFLICT (learner_id) DO UPDATE``). Nothing is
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
from typing import Any, Literal, Protocol, runtime_checkable

import logfire
from pydantic import ValidationError

from ragbot.config import Settings
from ragbot.course.models import DEFAULT_LEARNER_ID, MAX_LEARNER_ID_LENGTH, LearnerCourseState

BUSY_TIMEOUT_SECONDS = 5.0
CONNECT_TIMEOUT_SECONDS = 5  # psycopg's connect_timeout: an unreachable Postgres fails fast instead of hanging
TABLE = "learner_state"
LEARNER_ID_ECHO_CHARS = 40  # of a refused learner id, in the error message
ASSESSMENTS_TABLE = "course_assessments"
ASSESSMENT_TTL_SECONDS = 24 * 3600  # a generated mastery test can be graded for a day
ASSESSMENTS_PER_LEARNER_MAX = 20  # the newest tests kept per learner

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
_SCHEMA = (_CREATE_TABLE, _CREATE_ASSESSMENTS, _CREATE_ASSESSMENTS_INDEX)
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
SELECT assessment_json, graded_digest FROM {ASSESSMENTS_TABLE}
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
PG_SCHEMA = (PG_CREATE_TABLE, PG_CREATE_ASSESSMENTS, PG_CREATE_ASSESSMENTS_INDEX)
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
SELECT assessment_json, graded_digest FROM {ASSESSMENTS_TABLE}
WHERE assessment_id = %s AND learner_id = %s AND created_at >= %s
"""
PG_LOCK_ASSESSMENT = f"{PG_SELECT_ASSESSMENT.rstrip()} FOR UPDATE\n"  # a concurrent grade of the test waits here
PG_MARK_GRADED = f"""
UPDATE {ASSESSMENTS_TABLE} SET graded_digest = %s
WHERE assessment_id = %s AND learner_id = %s AND graded_digest IS NULL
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

    def save_assessment(self, learner_id: str, assessment_id: str, lesson_id: str, assessment_json: str) -> None:
        """Keep a generated mastery test (its JSON, answer key included) for ``learner_id``, and drop the expired
        tests and this learner's tests beyond the newest ASSESSMENTS_PER_LEARNER_MAX."""
        ...

    def load_assessment(self, learner_id: str, assessment_id: str) -> tuple[str, str | None] | None:
        """The test's JSON and the digest it was graded with (None while ungraded); None when ``learner_id`` has no
        such test (unknown, expired, or another learner's)."""
        ...

    def record_grade(
        self, learner_id: str, assessment_id: str, digest: str, state: LearnerCourseState
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Mark the learner's test graded with ``digest`` and save ``state`` (the graded state), in one
        transaction, unless it was graded already. Returns the digest the test is graded with (None when the
        learner has no such test) and the state stored by this call (None when nothing was written: no such test,
        or one graded before, with this digest or another)."""
        ...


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
        self._ready_lock = threading.Lock()

    @property
    def backend_name(self) -> Literal["sqlite"]:
        return "sqlite"

    @property
    def path(self) -> Path:
        return self._path

    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)

        def read(connection: sqlite3.Connection) -> Any:
            # Read the text as bytes and let pydantic decode it: text that is not valid UTF-8 (a bit flipped on disk;
            # SQLite keeps no checksums) is then an unreadable row, not a sqlite3 decoding error on every load.
            connection.text_factory = bytes
            return connection.execute(_SELECT, (key,)).fetchone()

        row = self._run(read)
        if row is None:
            return LearnerCourseState(learner_id=key)
        return _stored_state(row[0], key)

    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState:
        """Save the learner's state in one atomic upsert and return what was stored (carrying ``learner_id``)."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        updated_at = datetime.now(UTC).isoformat()

        def write(connection: sqlite3.Connection) -> None:
            with connection:
                connection.execute(_UPSERT, (key, stored.model_dump_json(), updated_at))

        self._run(write)
        return stored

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
        self, learner_id: str, assessment_id: str, digest: str, state: LearnerCourseState
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Mark the learner's test graded with ``digest`` and save the graded ``state``, in one transaction (the
        write lock is taken first, so two grades of one test never both win); see ``ProgressStore.record_grade``."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        now = _now()

        def write(connection: sqlite3.Connection) -> tuple[str | None, LearnerCourseState | None]:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                row = connection.execute(_SELECT_ASSESSMENT, (assessment_id, key, _stamp(_expiry(now)))).fetchone()
                if row is None or row[1] is not None:
                    return (None if row is None else row[1]), None
                connection.execute(_MARK_GRADED, (digest, assessment_id, key))
                connection.execute(_UPSERT, (key, stored.model_dump_json(), now.isoformat()))
                return digest, stored

        return self._run(write)

    def _run[T](self, work: Callable[[sqlite3.Connection], T]) -> T:
        """``work`` on a connection of its own, always closed. When a table has gone missing since this store made
        it (the file was removed or replaced while the server ran), the tables are made again and ``work`` is tried
        once more."""
        try:
            with closing(self._connect()) as connection:
                return work(connection)
        except sqlite3.OperationalError as error:
            if _MISSING_TABLE not in str(error):
                raise
        self._ready = False
        with closing(self._connect()) as connection:
            return work(connection)

    def _connect(self) -> sqlite3.Connection:
        """A new connection to the database, its directory made first when missing; the store's first connection
        also sets up the file (``_prepare``)."""
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as error:  # the documented contract is sqlite3.Error for any unusable location
            raise sqlite3.OperationalError(f"cannot create the directory of {self._path}: {error}") from error
        # ``timeout`` is SQLite's busy timeout: a writer waits this long for another one's lock.
        connection = sqlite3.connect(self._path, timeout=self._timeout)
        try:
            self._prepare(connection)
        except BaseException:
            connection.close()
            raise
        return connection

    def _prepare(self, connection: sqlite3.Connection) -> None:
        """Once per store (and again after ``_run`` found a table missing): write-ahead logging and the tables.
        On every connection: ``synchronous=NORMAL``, safe with WAL and one fsync fewer per commit."""
        if not self._ready:
            with self._ready_lock:
                if not self._ready:
                    try:
                        connection.execute("PRAGMA journal_mode=WAL").fetchone()
                    except sqlite3.Error:
                        pass  # WAL is unavailable here (a read-only or network filesystem): the journal it has
                    for statement in _SCHEMA:
                        connection.execute(statement)  # raises what really is wrong with the database
                    self._ready = True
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

    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState:
        """The learner's saved state; a fresh default state when there is none or the saved one is unreadable."""
        key = learner_key(learner_id)

        def read(cursor: Any) -> Any:
            cursor.execute(PG_SELECT, (key,))
            return cursor.fetchone()

        row = self._run(read)
        if row is None:
            return LearnerCourseState(learner_id=key)
        return _stored_state(row[0], key)

    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState:
        """Save the learner's state in one atomic upsert and return what was stored (carrying ``learner_id``)."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        self._run(lambda cursor: cursor.execute(PG_UPSERT, (key, stored.model_dump_json(), datetime.now(UTC))))
        return stored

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
        self, learner_id: str, assessment_id: str, digest: str, state: LearnerCourseState
    ) -> tuple[str | None, LearnerCourseState | None]:
        """Mark the learner's test graded with ``digest`` and save the graded ``state``, in one transaction (the
        test's row is locked first, so two grades of one test never both win); see ``ProgressStore.record_grade``."""
        key = learner_key(learner_id)
        stored = _owned_by(state, key)
        now = _now()

        def write(cursor: Any) -> tuple[str | None, LearnerCourseState | None]:
            cursor.execute(PG_LOCK_ASSESSMENT, (assessment_id, key, _expiry(now)))
            row = cursor.fetchone()
            if row is None or row[1] is not None:
                return (None if row is None else row[1]), None
            cursor.execute(PG_MARK_GRADED, (digest, assessment_id, key))
            cursor.execute(PG_UPSERT, (key, stored.model_dump_json(), now))
            return digest, stored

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
    "ASSESSMENTS_PER_LEARNER_MAX",
    "ASSESSMENTS_TABLE",
    "ASSESSMENT_TTL_SECONDS",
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
