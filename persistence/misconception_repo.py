"""Relational repository for the deterministic three-state misconception_ledger (active -> reviewed -> resolved)."""

from __future__ import annotations

from collections.abc import Sequence
from contextlib import nullcontext
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from core.domain import (
    ConceptId,
    MisconceptionEntry,
    MisconceptionId,
    MisconceptionSourceKind,
    MisconceptionState,
    UserId,
)
from persistence.db import Connection, Database
from persistence.seed import ensure_user

_COLS = (
    "misconception_id, user_id, concept_id, source_kind, source_id, summary, state, created_at, updated_at, resolved_at"
)

_ALLOWED_TRANSITIONS: dict[MisconceptionState, frozenset[MisconceptionState]] = {
    "active": frozenset({"active", "reviewed", "resolved"}),
    "reviewed": frozenset({"reviewed", "resolved"}),
    "resolved": frozenset({"resolved"}),
}


def _utc(ts: datetime | None) -> datetime:
    if ts is None:
        return datetime.now(UTC)
    return ts.astimezone(UTC) if ts.tzinfo is not None else ts.replace(tzinfo=UTC)


def _row_to_entry(row: dict[str, Any]) -> MisconceptionEntry:
    return MisconceptionEntry(
        misconception_id=str(row["misconception_id"]),
        user_id=str(row["user_id"]),
        concept_id=str(row["concept_id"]),
        source_kind=row["source_kind"],
        source_id=str(row["source_id"]),
        summary=str(row["summary"]),
        state=row["state"],
        created_at=datetime.fromisoformat(str(row["created_at"])),
        updated_at=datetime.fromisoformat(str(row["updated_at"])),
        resolved_at=datetime.fromisoformat(str(row["resolved_at"])) if row["resolved_at"] else None,
    )


class MisconceptionRepository:
    """SQLite/Postgres repository owning deterministic misconception_ledger writes and transitions."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def record_misconception(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        source_kind: MisconceptionSourceKind,
        source_id: str,
        summary: str,
        recorded_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> MisconceptionEntry:
        """Insert a new active misconception or reactivate a matching open entry for the same source."""
        cleaned_summary = " ".join(summary.split()).strip()
        if not cleaned_summary:
            raise ValueError("Misconception summary must be non-empty.")
        if connection is None:
            ensure_user(self._db, user_id)
        now = _utc(recorded_at)
        now_iso = now.isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            if conn.dialect == "postgres":
                conn.execute(
                    "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))",
                    (f"misc:{user_id}:{concept_id}:{source_kind}:{source_id}",),
                )
            elif connection is None:
                # Acquire SQLite RESERVED write lock before SELECT to serialize concurrent writers.
                conn.execute(
                    "INSERT INTO users (user_id, email, display_name, created_at, updated_at) "
                    "VALUES (?, NULL, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
                    (user_id, user_id, now_iso, now_iso),
                )
            existing = conn.fetch_one(
                f"SELECT {_COLS} FROM misconception_ledger "
                "WHERE user_id = ? AND concept_id = ? AND source_kind = ? AND source_id = ? "
                "AND state IN ('active', 'reviewed') ORDER BY updated_at DESC LIMIT 1",
                (user_id, concept_id, source_kind, source_id),
            )
            if existing is not None:
                entry = _row_to_entry(existing)
                conn.execute(
                    "UPDATE misconception_ledger SET summary = ?, state = 'active', updated_at = ?, "
                    "resolved_at = NULL WHERE misconception_id = ? AND user_id = ?",
                    (cleaned_summary, now_iso, entry.misconception_id, user_id),
                )
                return entry.model_copy(
                    update={"summary": cleaned_summary, "state": "active", "updated_at": now, "resolved_at": None}
                )

            misconception_id = f"misc.{uuid4().hex[:16]}"
            conn.execute(
                f"INSERT INTO misconception_ledger ({_COLS}) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, NULL)",
                (misconception_id, user_id, concept_id, source_kind, source_id, cleaned_summary, now_iso, now_iso),
            )
        return MisconceptionEntry(
            misconception_id=misconception_id,
            user_id=user_id,
            concept_id=concept_id,
            source_kind=source_kind,
            source_id=source_id,
            summary=cleaned_summary,
            state="active",
            created_at=now,
            updated_at=now,
            resolved_at=None,
        )

    def get_misconception(
        self,
        misconception_id: MisconceptionId,
        *,
        user_id: UserId,
        connection: Connection | None = None,
    ) -> MisconceptionEntry | None:
        """Load one MisconceptionEntry by ID scoped strictly to user_id, or None if missing."""
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one(
                f"SELECT {_COLS} FROM misconception_ledger WHERE misconception_id = ? AND user_id = ?",
                (misconception_id, user_id),
            )
        return _row_to_entry(row) if row is not None else None

    def transition_state(
        self,
        misconception_id: MisconceptionId,
        *,
        user_id: UserId,
        to_state: MisconceptionState,
        at: datetime | None = None,
        connection: Connection | None = None,
    ) -> MisconceptionEntry:
        """Enforce deterministic active -> reviewed -> resolved transitions scoped to user_id."""
        now = _utc(at)
        now_iso = now.isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            lock_clause = " FOR UPDATE" if conn.dialect == "postgres" else ""
            row = conn.fetch_one(
                f"SELECT {_COLS} FROM misconception_ledger WHERE misconception_id = ? AND user_id = ?{lock_clause}",
                (misconception_id, user_id),
            )
            if row is None:
                raise KeyError(f"Unknown misconception_id: {misconception_id!r}")
            entry = _row_to_entry(row)
            if to_state not in _ALLOWED_TRANSITIONS[entry.state]:
                raise ValueError(
                    f"Cannot transition misconception {misconception_id!r} from {entry.state!r} to {to_state!r}."
                )
            if entry.state == to_state:
                return entry
            resolved_at = now if to_state == "resolved" else None
            conn.execute(
                "UPDATE misconception_ledger SET state = ?, updated_at = ?, resolved_at = ? "
                "WHERE misconception_id = ? AND user_id = ?",
                (
                    to_state,
                    now_iso,
                    resolved_at.isoformat() if resolved_at is not None else None,
                    misconception_id,
                    user_id,
                ),
            )
        return entry.model_copy(update={"state": to_state, "updated_at": now, "resolved_at": resolved_at})

    def mark_reviewed(
        self,
        misconception_id: MisconceptionId,
        *,
        user_id: UserId,
        updated_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> MisconceptionEntry:
        """Advance an active misconception to reviewed (rejects resolved -> reviewed)."""
        return self.transition_state(
            misconception_id, user_id=user_id, to_state="reviewed", at=updated_at, connection=connection
        )

    def mark_resolved(
        self,
        misconception_id: MisconceptionId,
        *,
        user_id: UserId,
        resolved_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> MisconceptionEntry:
        """Resolve an active or reviewed misconception and record resolved_at."""
        return self.transition_state(
            misconception_id, user_id=user_id, to_state="resolved", at=resolved_at, connection=connection
        )

    def mark_concept_reviewed(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        updated_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> int:
        """Advance all active misconceptions for (user_id, concept_id) to reviewed."""
        now_iso = _utc(updated_at).isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            cursor = conn.execute(
                "UPDATE misconception_ledger SET state = 'reviewed', updated_at = ? "
                "WHERE user_id = ? AND concept_id = ? AND state = 'active'",
                (now_iso, user_id, concept_id),
            )
            return int(cursor.rowcount or 0)

    def resolve_for_concept(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        resolved_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> int:
        """Resolve all active or reviewed misconceptions for (user_id, concept_id) after re-verification."""
        now_iso = _utc(resolved_at).isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            cursor = conn.execute(
                "UPDATE misconception_ledger SET state = 'resolved', updated_at = ?, resolved_at = ? "
                "WHERE user_id = ? AND concept_id = ? AND state IN ('active', 'reviewed')",
                (now_iso, now_iso, user_id, concept_id),
            )
            return int(cursor.rowcount or 0)

    def list_misconceptions(
        self,
        *,
        user_id: UserId,
        states: Sequence[MisconceptionState] | None = None,
        concept_ids: Sequence[ConceptId] | None = None,
        limit: int = 50,
        connection: Connection | None = None,
    ) -> list[MisconceptionEntry]:
        """List learner misconceptions filtered by optional states and concept_ids, most recent first."""
        bounded = max(1, min(limit, 200))
        clauses = ["user_id = ?"]
        params: list[Any] = [user_id]
        if states is not None:
            unique_states = list(dict.fromkeys(states))
            if not unique_states:
                return []
            placeholders = ", ".join("?" for _ in unique_states)
            clauses.append(f"state IN ({placeholders})")
            params.extend(unique_states)
        if concept_ids is not None:
            unique_concepts = list(dict.fromkeys(concept_ids))
            if not unique_concepts:
                return []
            placeholders = ", ".join("?" for _ in unique_concepts)
            clauses.append(f"concept_id IN ({placeholders})")
            params.extend(unique_concepts)
        params.append(bounded)
        sql = (
            f"SELECT {_COLS} FROM misconception_ledger WHERE {' AND '.join(clauses)} "
            "ORDER BY updated_at DESC, created_at DESC, misconception_id DESC LIMIT ?"
        )
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            rows = conn.fetch_all(sql, params)
        return [_row_to_entry(row) for row in rows]
