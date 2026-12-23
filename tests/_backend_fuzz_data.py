"""Deterministic fuzz tables and boundary fixtures for test_backend_invariants_fuzz.py."""

from __future__ import annotations

from typing import Any

POSTGRES_SQL_CASES: tuple[tuple[str, tuple[Any, ...], int], ...] = (
    ("SELECT * FROM t WHERE a = ? AND b = '?' AND c = 'it''s?'", ("x",), 1),
    ('SELECT * FROM t WHERE payload = \'{"q":"why?","p":"50%"}\' AND id = ?', ("1",), 1),
    ("SELECT * FROM t WHERE name LIKE '%foo%' AND id = ?", ("1",), 1),
    ("SELECT 100 % 7, '50%' FROM t -- ? 100% comment\nWHERE x = ?", (1,), 1),
    ('SELECT /* nested /* ? % */ ? */ "col?" FROM t WHERE k = ?', (1,), 1),
    ("SELECT $$?%$$, $tag$what? 100%$tag$ FROM t WHERE a = ? AND b = ?", (1, 2), 2),
    ("SELECT E'don\\'t touch ? or %' FROM t WHERE id = ?", (1,), 1),
    ('INSERT INTO t (id, v) VALUES (?, \'{"k":"?"}\') ON CONFLICT (id) DO UPDATE SET v = excluded.v', (1,), 1),
    ("SELECT 'INSERT OR REPLACE' WHERE id = ?", (1,), 1),
    ("SELECT 1 WHERE 'a' = 'a' -- 100%", (), 0),
)

SQLITE_ONLY_SQL_CASES: tuple[str, ...] = (
    "INSERT OR REPLACE INTO t VALUES (?)",
    "insert   or   ignore into t values (?)",
    "/* comment */ INSERT OR ABORT INTO t VALUES (1)",
    "INSERT OR FAIL INTO t (id) VALUES (?)",
    "INSERT OR ROLLBACK INTO t (id) VALUES (?)",
)

# The tutor's three finance names with sensible numbers, and what may turn up in place of any one of them.
CALCULATOR_SUMS: dict[str, tuple[str, ...]] = {
    "bond": ("1000", "5%", "10", "6%"),
    "cost_of_equity": ("4%", "1.2", "5%"),
    "cost_of_capital": ("10%", "6%", "25%", "40%"),
}
ODD_NUMBERS: tuple[str, ...] = (
    "0",
    "-1",
    "-100%",
    "0.0001",
    "2.5",
    "101",
    "1e-300",
    "1e300",
    "1e999",
    "-1e999",
    "(1e999-1e999)",
    "[1, 2]",
    '"5"',
    "",
)

DEV_ROUTES: tuple[tuple[str, str, dict[str, Any] | None], ...] = (
    ("GET", "/api/dev/calls", None),
    ("GET", "/api/dev/retrieval/logs", None),
    ("GET", "/api/dev/retrieval/meta", None),
    ("POST", "/api/dev/retrieval/search", {"text": "cash", "concepts": [], "k": 2}),
    ("GET", "/api/dev/sessions/session.1_00_preview/trace", None),
)

MALFORMED_WRITE_ROUTES: tuple[tuple[str, str], ...] = (
    ("POST", "/api/assessment/create"),
    ("PUT", "/api/curriculum/preferences"),
    ("POST", "/api/classroom/session.1_00_preview/ask"),
)

UNKNOWN_ID_ROUTES: tuple[tuple[str, str, dict[str, Any] | None], ...] = (
    ("GET", "/api/classroom/session.unknown", None),
    ("PUT", "/api/classroom/session.unknown/progress", {"step": 2}),
    ("POST", "/api/classroom/session.unknown/ask", {"step": 1, "message": "Why?", "client_turn_id": "turn-1"}),
    ("GET", "/api/assessment/asmt.0123456789abcdef", None),
    ("POST", "/api/assessment/create", {"session_id": "session.unknown"}),
)
