"""Optional SQLite persistence of learner progress (SPEC 4.4): stdlib ``sqlite3`` only.

Active only when ``RAGBOT_STATE_DB`` names a file (``Settings.state_db_path``); otherwise ``open_state_store``
returns None and the course API stays stateless (the client keeps its progress and posts it back).

One table, one row per learner::

    learner_state(learner_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at TEXT NOT NULL)

``state_json`` is ``LearnerCourseState.model_dump_json()``; ``updated_at`` is the save time, ISO-8601 in UTC.

- Every operation opens its own connection (safe from any FastAPI worker thread) with a busy timeout, so
  concurrent writers wait for each other instead of failing; a save is one atomic upsert. Each connection makes
  the parent directory and the table when they are missing (an idempotent ``CREATE TABLE IF NOT EXISTS``), so a
  store keeps working when its file is removed while it runs. Nothing is created before the first operation.
- ``load`` never fails on what a row holds: a missing row is a fresh default state, and a row that is not valid
  JSON (text that is not even valid UTF-8 included) or not a valid state is a fresh default state plus a Logfire
  warning. A database that cannot be opened or written (a corrupt file, a directory that cannot be created, a
  read-only location) raises ``sqlite3.Error``, always (the caller decides how to report it).
- The path must name a file: ``":memory:"`` is rejected (ValueError), since every connection would get its own
  empty in-memory database.
- The learner id is the row key, stripped; it must be 1-128 characters (ValueError otherwise). A loaded or saved
  state always carries the learner id of its row.
"""

from __future__ import annotations

import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from os import PathLike
from pathlib import Path

import logfire
from pydantic import ValidationError

from ragbot.config import Settings
from ragbot.course.models import DEFAULT_LEARNER_ID, MAX_LEARNER_ID_LENGTH, LearnerCourseState

BUSY_TIMEOUT_SECONDS = 5.0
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


class SQLiteStateStore:
    """Learner progress in one SQLite file."""

    def __init__(self, path: str | PathLike[str], *, timeout: float = BUSY_TIMEOUT_SECONDS) -> None:
        """A store at ``path``, a file (created on first use). Raises ValueError for ``":memory:"``."""
        self._path = Path(path)
        if str(self._path) == _IN_MEMORY:
            raise ValueError("the progress store needs a database file, not ':memory:' (one connection per operation)")
        self._timeout = timeout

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
        try:
            state = LearnerCourseState.model_validate_json(row[0])
        except (ValidationError, ValueError, TypeError) as error:
            logfire.warn(
                "Unreadable course progress for learner {learner_id}; starting fresh: {reason}",
                learner_id=key,
                reason=_reason(error),
            )
            return LearnerCourseState(learner_id=key)
        return _owned_by(state, key)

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


def open_state_store(settings: Settings) -> SQLiteStateStore | None:
    """The store at ``settings.state_db_path``, or None when it is unset (stateless mode). Raises ValueError when
    the path is ``":memory:"``."""
    path = settings.state_db_path
    return None if path is None else SQLiteStateStore(path)


def learner_key(learner_id: str) -> str:
    """The row key of a learner id: stripped, 1-128 characters. Raises ValueError otherwise."""
    key = learner_id.strip() if isinstance(learner_id, str) else ""
    if not key or len(key) > MAX_LEARNER_ID_LENGTH:
        raise ValueError(f"learner id must be 1-{MAX_LEARNER_ID_LENGTH} characters, got {learner_id!r}")
    return key


def _reason(error: Exception) -> str:
    first_line = next(iter(str(error).splitlines()), "")
    return f"{type(error).__name__}: {first_line}" if first_line else type(error).__name__


def _owned_by(state: LearnerCourseState, key: str) -> LearnerCourseState:
    return state if state.learner_id == key else state.model_copy(update={"learner_id": key})


__all__ = ["BUSY_TIMEOUT_SECONDS", "TABLE", "SQLiteStateStore", "learner_key", "open_state_store"]
