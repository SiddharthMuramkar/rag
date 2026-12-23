"""Thin SQLite + PostgreSQL database adapter with normalized placeholder binding."""

import re
import sqlite3
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Literal

from persistence.target import refuse_production_from_preview

Dialect = Literal["sqlite", "postgres"]

_SQLITE_INSERT_OR_RE = re.compile(
    r"\bINSERT\s+OR\s+(?:REPLACE|IGNORE|ABORT|FAIL|ROLLBACK)\b",
    re.IGNORECASE,
)
_CONNECT_TIMEOUT_S = 10
_LOCK_TIMEOUT_S = 30
_DOLLAR_TAG_RE = re.compile(r"\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$")


def _escape_percent(segment: str) -> str:
    return segment.replace("%", "%%")


def _adapt_postgres_sql(sql: str) -> str:
    """Translate '?' placeholders to Postgres '%s' outside quotes/comments and escape literal '%'."""
    out: list[str] = []
    code_only: list[str] = []
    n = len(sql)
    i = 0
    while i < n:
        ch = sql[i]
        if ch == "'" or (
            ch in ("E", "e")
            and i + 1 < n
            and sql[i + 1] == "'"
            and (i == 0 or not (sql[i - 1].isalnum() or sql[i - 1] in ("_", "$")))
        ):
            backslash_escapes = ch != "'"
            start = i
            i = i + 2 if backslash_escapes else i + 1
            while i < n:
                if backslash_escapes and sql[i] == "\\" and i + 1 < n:
                    i += 2
                    continue
                if sql[i] == "'":
                    if i + 1 < n and sql[i + 1] == "'":
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            out.append(_escape_percent(sql[start:i]))
            code_only.append(" ")
            continue
        if ch == '"':
            start = i
            i += 1
            while i < n:
                if sql[i] == '"':
                    if i + 1 < n and sql[i + 1] == '"':
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            out.append(_escape_percent(sql[start:i]))
            code_only.append(" ")
            continue
        if ch == "-" and i + 1 < n and sql[i + 1] == "-":
            end = sql.find("\n", i + 2)
            end = n if end == -1 else end + 1
            out.append(_escape_percent(sql[i:end]))
            code_only.append(" ")
            i = end
            continue
        if ch == "/" and i + 1 < n and sql[i + 1] == "*":
            start = i
            depth = 1
            i += 2
            while i < n and depth > 0:
                if sql[i : i + 2] == "/*":
                    depth += 1
                    i += 2
                elif sql[i : i + 2] == "*/":
                    depth -= 1
                    i += 2
                else:
                    i += 1
            out.append(_escape_percent(sql[start:i]))
            code_only.append(" ")
            continue
        if ch == "$":
            tag_match = _DOLLAR_TAG_RE.match(sql, i)
            if tag_match:
                tag = tag_match.group(0)
                close = sql.find(tag, tag_match.end())
                end = n if close == -1 else close + len(tag)
                out.append(_escape_percent(sql[i:end]))
                code_only.append(" ")
                i = end
                continue
        if ch == "?":
            out.append("%s")
            code_only.append("?")
        elif ch == "%":
            out.append("%%")
            code_only.append("%")
        else:
            out.append(ch)
            code_only.append(ch)
        i += 1

    if _SQLITE_INSERT_OR_RE.search("".join(code_only)):
        raise ValueError(
            "SQLite 'INSERT OR ...' syntax is not portable to PostgreSQL; use 'INSERT ... ON CONFLICT ...' instead."
        )
    return "".join(out)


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
            return _adapt_postgres_sql(sql)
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
        refuse_production_from_preview(dsn)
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

        if "connect_timeout" in self.dsn:
            return psycopg.connect(self.dsn), True
        # Without a limit, a database that does not answer would hold a request until the platform kills it.
        return psycopg.connect(self.dsn, connect_timeout=_CONNECT_TIMEOUT_S), True

    def is_unreachable(self, exc: BaseException) -> bool:
        """Return True when an error means the server could not be reached, not that a query was wrong."""
        if self.dialect != "postgres":
            return False
        import psycopg

        return isinstance(exc, psycopg.OperationalError)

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

    @contextmanager
    def one_at_a_time(self, task: str) -> Iterator[None]:
        """Let one process at a time run a task on a shared server; the others wait here, up to a limit.

        A SQLite file belongs to one local process, so it needs no lock.
        """
        if self.dialect != "postgres":
            yield
            return
        with self.transaction() as conn:
            conn.execute(f"SET LOCAL lock_timeout = '{_LOCK_TIMEOUT_S}s'")
            conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (f"diversified.{task}",))
            yield

    def close(self) -> None:
        if self._memory_conn is not None:
            self._memory_conn.close()
            self._memory_conn = None
