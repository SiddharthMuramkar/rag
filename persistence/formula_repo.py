"""Relational repository for Formula Vault spaced-recall state and immutable attempt logs."""

from __future__ import annotations

from collections.abc import Sequence
from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from core.domain import (
    ConceptId,
    FormulaId,
    FormulaRecallAttempt,
    FormulaRecallStage,
    FormulaRecallState,
    SessionId,
    TickerSymbol,
    UserId,
)
from persistence.db import Connection, Database
from persistence.learner_lock import keep_learner

_STATE_COLS = (
    "user_id, formula_id, concept_id, session_id, unlocked_at, pinned, review_stage, "
    "recall_cycle, last_recalled_at, next_due_at, recall_count, miss_count"
)
_ATTEMPT_COLS = (
    "attempt_id, client_attempt_id, user_id, formula_id, recall_cycle, stage, prompt_id, "
    "passed, revealed_first, misconception_tag, ticker, submitted_at"
)


class CycleAlreadyCompletedError(Exception):
    """Raised when a recall submission targets a stale recall_cycle (e.g. second-tab race)."""


def _utc(ts: datetime | None) -> datetime:
    if ts is None:
        return datetime.now(UTC)
    return ts.astimezone(UTC) if ts.tzinfo is not None else ts.replace(tzinfo=UTC)


def _iso(raw: Any) -> datetime:
    parsed = datetime.fromisoformat(str(raw))
    return parsed.astimezone(UTC) if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _to_state(r: dict[str, Any]) -> FormulaRecallState:
    return FormulaRecallState(
        user_id=str(r["user_id"]), formula_id=str(r["formula_id"]), concept_id=str(r["concept_id"]),
        session_id=str(r["session_id"]), unlocked_at=_iso(r["unlocked_at"]), pinned=bool(int(r["pinned"])),
        review_stage=int(r["review_stage"]), recall_cycle=int(r["recall_cycle"]),
        last_recalled_at=_iso(r["last_recalled_at"]) if r["last_recalled_at"] else None,
        next_due_at=_iso(r["next_due_at"]), recall_count=int(r["recall_count"]), miss_count=int(r["miss_count"]),
    )  # fmt: skip


def _to_attempt(r: dict[str, Any]) -> FormulaRecallAttempt:
    return FormulaRecallAttempt(
        attempt_id=str(r["attempt_id"]), client_attempt_id=str(r["client_attempt_id"]),
        user_id=str(r["user_id"]), formula_id=str(r["formula_id"]), recall_cycle=int(r["recall_cycle"]),
        stage=r["stage"], prompt_id=str(r["prompt_id"]), passed=bool(int(r["passed"])),
        revealed_first=bool(int(r["revealed_first"])),
        misconception_tag=str(r["misconception_tag"]) if r["misconception_tag"] else None,
        ticker=str(r["ticker"]) if r["ticker"] else None, submitted_at=_iso(r["submitted_at"]),
    )  # fmt: skip


def _lock_scope(conn: Connection, *, user_id: UserId, key: str, now_iso: str) -> None:
    keep_learner(conn, user_id, now_iso)
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (key,))


class FormulaRepository:
    """SQLite/Postgres repository for formula_recall_state and formula_recall_attempts."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def list_states(self, user_id: UserId, *, connection: Connection | None = None) -> list[FormulaRecallState]:
        """Return all unlocked FormulaRecallState rows for one learner."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            rows = conn.fetch_all(
                f"SELECT {_STATE_COLS} FROM formula_recall_state WHERE user_id = ? ORDER BY next_due_at ASC, formula_id ASC",
                (user_id,),
            )
        return [_to_state(r) for r in rows]

    def get_state(self, user_id: UserId, formula_id: FormulaId, *, connection: Connection | None = None) -> FormulaRecallState | None:  # fmt: skip
        """Return one learner's FormulaRecallState for formula_id, or None if not unlocked."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one(
                f"SELECT {_STATE_COLS} FROM formula_recall_state WHERE user_id = ? AND formula_id = ?",
                (user_id, formula_id),
            )
        return _to_state(row) if row is not None else None

    def unlock_formula(
        self, *, user_id: UserId, formula_id: FormulaId, concept_id: ConceptId, session_id: SessionId,
        unlocked_at: datetime, next_due_at: datetime, connection: Connection | None = None,
    ) -> bool:  # fmt: skip
        """Idempotently add an earned formula to formula_recall_state (ON CONFLICT DO NOTHING)."""
        unlocked_iso, due_iso = _utc(unlocked_at).isoformat(), _utc(next_due_at).isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            if connection is None:
                keep_learner(conn, user_id, unlocked_iso)
            cur = conn.execute(
                f"INSERT INTO formula_recall_state ({_STATE_COLS}) VALUES (?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, 0, 0) "
                "ON CONFLICT (user_id, formula_id) DO NOTHING",
                (user_id, formula_id, concept_id, session_id, unlocked_iso, due_iso),
            )
            return bool(cur.rowcount)

    def set_pinned(self, *, user_id: UserId, formula_id: FormulaId, pinned: bool, connection: Connection | None = None) -> FormulaRecallState | None:  # fmt: skip
        """Toggle pinned flag on one unlocked formula; returns None if not unlocked."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            cur = conn.execute(
                "UPDATE formula_recall_state SET pinned = ? WHERE user_id = ? AND formula_id = ?",
                (int(pinned), user_id, formula_id),
            )
            return self.get_state(user_id, formula_id, connection=conn) if cur.rowcount else None

    def get_attempt_by_client_id(self, *, user_id: UserId, client_attempt_id: str, connection: Connection | None = None) -> FormulaRecallAttempt | None:  # fmt: skip
        """Look up a committed recall attempt by client_attempt_id scoped to user_id."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one(
                f"SELECT {_ATTEMPT_COLS} FROM formula_recall_attempts WHERE user_id = ? AND client_attempt_id = ?",
                (user_id, client_attempt_id),
            )
        return _to_attempt(row) if row is not None else None

    def record_attempt_in_tx(
        self, conn: Connection, *, user_id: UserId, formula_id: FormulaId, expected_cycle: int,
        client_attempt_id: str, stage: FormulaRecallStage, prompt_id: str, passed: bool, revealed_first: bool,
        misconception_tag: str | None, ticker: TickerSymbol | None, next_review_stage: int,
        next_due_at: datetime, submitted_at: datetime,
    ) -> tuple[FormulaRecallState, FormulaRecallAttempt, bool]:  # fmt: skip
        """Atomically CAS-advance recall_cycle and log an attempt inside an open transaction."""
        now_utc = _utc(submitted_at)
        now_iso, due_iso = now_utc.isoformat(), _utc(next_due_at).isoformat()
        _lock_scope(conn, user_id=user_id, key=f"formula:{user_id}:{formula_id}", now_iso=now_iso)
        existing = self.get_attempt_by_client_id(user_id=user_id, client_attempt_id=client_attempt_id, connection=conn)
        if existing is not None:
            state = self.get_state(user_id, formula_id, connection=conn)
            assert state is not None
            return state, existing, True
        cur = conn.execute(
            "UPDATE formula_recall_state SET review_stage = ?, recall_cycle = recall_cycle + 1, "
            "last_recalled_at = ?, next_due_at = ?, recall_count = recall_count + 1, miss_count = miss_count + ? "
            "WHERE user_id = ? AND formula_id = ? AND recall_cycle = ?",
            (next_review_stage, now_iso, due_iso, 0 if passed else 1, user_id, formula_id, expected_cycle),
        )
        if not cur.rowcount:
            raise CycleAlreadyCompletedError(f"Formula {formula_id!r} recall_cycle {expected_cycle} already completed.")
        aid = f"fra.{uuid4().hex[:16]}"
        conn.execute(
            f"INSERT INTO formula_recall_attempts ({_ATTEMPT_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                aid,
                client_attempt_id,
                user_id,
                formula_id,
                expected_cycle,
                stage,
                prompt_id,
                int(passed),
                int(revealed_first),
                misconception_tag,
                ticker,
                now_iso,
            ),  # fmt: skip
        )
        updated = self.get_state(user_id, formula_id, connection=conn)
        assert updated is not None
        attempt = FormulaRecallAttempt(
            attempt_id=aid, client_attempt_id=client_attempt_id, user_id=user_id, formula_id=formula_id,
            recall_cycle=expected_cycle, stage=stage, prompt_id=prompt_id, passed=passed,
            revealed_first=revealed_first, misconception_tag=misconception_tag, ticker=ticker, submitted_at=now_utc,
        )  # fmt: skip
        return updated, attempt, False

    def get_anchor_ticker(self, user_id: UserId, *, connection: Connection | None = None) -> TickerSymbol | None:
        """Return the learner's selected anchor company ticker if present."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one("SELECT ticker FROM anchor_companies WHERE user_id = ?", (user_id,))
        return str(row["ticker"]) if row and row["ticker"] else None

    def load_backfill_sources(
        self, user_id: UserId, *, connection: Connection | None = None
    ) -> tuple[dict[SessionId, datetime], dict[SessionId, tuple[int, datetime]]]:
        """Load session_completions and classroom_progress timestamps for idempotent lazy backfill."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            comp = conn.fetch_all("SELECT session_id, completed_at FROM session_completions WHERE user_id = ?", (user_id,))  # fmt: skip
            prog = conn.fetch_all("SELECT session_id, step, updated_at FROM classroom_progress WHERE user_id = ?", (user_id,))  # fmt: skip
        return (
            {str(r["session_id"]): _iso(r["completed_at"]) for r in comp},
            {str(r["session_id"]): (int(r["step"]), _iso(r["updated_at"])) for r in prog},
        )

    def backfill_formulas(
        self, *, user_id: UserId, candidates: Sequence[tuple[FormulaId, ConceptId, SessionId, datetime]],
        now: datetime, max_immediately_due: int = 3, stagger_days: int = 3,
    ) -> int:  # fmt: skip
        """Atomically backfill missing earned formulas, capping immediately-due rows and staggering the rest."""
        if not candidates:
            return 0
        now_utc, inserted, slot = _utc(now), 0, 0
        with self._db.transaction() as conn:
            _lock_scope(conn, user_id=user_id, key=f"formula_backfill:{user_id}", now_iso=now_utc.isoformat())
            existing = self.list_states(user_id, connection=conn)
            seen, due_now = {s.formula_id for s in existing}, sum(1 for s in existing if s.next_due_at <= now_utc)
            for fid, cid, sid, unlocked_at in candidates:
                if fid in seen:
                    continue
                if due_now < max_immediately_due:
                    due_at, due_now = now_utc, due_now + 1
                else:
                    slot += 1
                    due_at = now_utc + timedelta(days=stagger_days * slot)
                if self.unlock_formula(user_id=user_id, formula_id=fid, concept_id=cid, session_id=sid, unlocked_at=unlocked_at, next_due_at=due_at, connection=conn):  # fmt: skip
                    inserted += 1
                    seen.add(fid)
        return inserted
