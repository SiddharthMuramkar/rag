"""Thin SQLite + PostgreSQL database adapter with normalized placeholder binding."""

import sqlite3
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Literal

Dialect = Literal["sqlite", "postgres"]


def _detect_dialect(dsn: str) -> Dialect:
    lowered = dsn.strip().lower()
    if lowered.startswith(("postgres://", "postgresql://")):
        return "postgres"
    return "sqlite"


def _sqlite_path(dsn: str) -> str:
    if dsn == ":memory:":
        return ":memory:"
    if dsn.startswith("sqlite:///"):
        return dsn.removeprefix("sqlite:///")
    if dsn.startswith("sqlite://"):
        return dsn.removeprefix("sqlite://")
    return dsn


class Connection:
    """Dialect-normalized query executor returned inside Database.transaction()."""

    def __init__(self, raw: Any, dialect: Dialect) -> None:
        self._raw = raw
        self.dialect = dialect

    def _adapt_sql(self, sql: str) -> str:
        if self.dialect == "postgres":
            return sql.replace("?", "%s")
        return sql

    def execute(self, sql: str, params: Sequence[Any] = ()) -> Any:
        cursor = self._raw.cursor()
        cursor.execute(self._adapt_sql(sql), tuple(params))
        return cursor

    def fetch_one(self, sql: str, params: Sequence[Any] = ()) -> dict[str, Any] | None:
        cursor = self.execute(sql, params)
        row = cursor.fetchone()
        if row is None:
            return None
        columns = [desc[0] for desc in cursor.description]
        return dict(zip(columns, row, strict=True))

    def fetch_all(self, sql: str, params: Sequence[Any] = ()) -> list[dict[str, Any]]:
        cursor = self.execute(sql, params)
        rows = cursor.fetchall()
        columns = [desc[0] for desc in cursor.description]
        return [dict(zip(columns, row, strict=True)) for row in rows]


class Database:
    """Manages connections and transactions for SQLite (local/CI) or Postgres/Neon (production)."""

    def __init__(self, dsn: str = "sqlite:///data/diversified.db") -> None:
        self.dsn = dsn
        self.dialect = _detect_dialect(dsn)
        self._memory_conn: sqlite3.Connection | None = None
        self._memory_lock = threading.RLock()
        self._memory_tx_depth = 0
        if self.dialect == "sqlite":
            path = _sqlite_path(dsn)
            if path == ":memory:":
                self._memory_conn = self._open_sqlite(":memory:")
            else:
                Path(path).parent.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _open_sqlite(path: str) -> sqlite3.Connection:
        conn = sqlite3.connect(path, check_same_thread=False, timeout=15.0)
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 15000")
        if path != ":memory:":
            conn.execute("PRAGMA journal_mode = WAL")
        return conn

    def _connect(self) -> tuple[Any, bool]:
        if self.dialect == "sqlite":
            if self._memory_conn is not None:
                return self._memory_conn, False
            return self._open_sqlite(_sqlite_path(self.dsn)), True
        import psycopg

        return psycopg.connect(self.dsn), True

    @contextmanager
    def transaction(self) -> Iterator[Connection]:
        if self._memory_conn is not None:
            with self._memory_lock:
                self._memory_tx_depth += 1
                conn = Connection(self._memory_conn, self.dialect)
                try:
                    yield conn
                    if self._memory_tx_depth == 1 and self._memory_conn.in_transaction:
                        self._memory_conn.commit()
                except Exception:
                    if self._memory_tx_depth == 1 and self._memory_conn.in_transaction:
                        self._memory_conn.rollback()
                    raise
                finally:
                    self._memory_tx_depth -= 1
            return
        raw, should_close = self._connect()
        conn = Connection(raw, self.dialect)
        try:
            yield conn
            raw.commit()
        except Exception:
            raw.rollback()
            raise
        finally:
            if should_close:
                raw.close()

    def close(self) -> None:
        if self._memory_conn is not None:
            self._memory_conn.close()
            self._memory_conn = None
