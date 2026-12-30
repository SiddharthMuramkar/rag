"""Shared cross-worker claim table for tutor turns, so two app servers count one turn once."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import uuid4

from core.domain import UserId
from persistence.db import Connection, Database
from persistence.learner_lock import lock_usage
from persistence.tutor_usage import AskedLately, record_question, refund_question, usage_for, usage_hour

ClaimStatus = Literal["inflight", "completed"]
CountedKind = Literal["normal", "careful", "extra"]


@dataclass(frozen=True)
class AdmissionPlan:
    """What the caller wants to do if this turn is new (not a replay or already in flight)."""

    admit: bool
    careful: bool = False
    extra: bool = False
    breakdown: bool = False
    count_usage: bool = True


@dataclass(frozen=True)
class ClaimRow:
    """One row from tutor_turn_claims."""

    owner_token: str
    status: ClaimStatus
    turn_json: str | None
    counted_hour: str | None
    counted_kind: CountedKind | None
    expires_at: datetime
    is_breakdown: bool = False


@dataclass(frozen=True)
class AcquireOutcome:
    """Result of trying to claim a client_turn_id inside one serialized transaction."""

    kind: Literal["replay", "inflight", "refused", "claimed"]
    asked: AskedLately
    turn_json: str | None = None
    owner_token: str | None = None
    reused_kind: CountedKind | None = None
    reused_breakdown: bool = False


def _parse_dt(raw: str) -> datetime:
    parsed = datetime.fromisoformat(raw)
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _row_from(raw: dict[str, object]) -> ClaimRow:
    return ClaimRow(
        owner_token=str(raw["owner_token"]),
        status=raw["status"],  # type: ignore[arg-type]
        turn_json=str(raw["turn_json"]) if raw["turn_json"] is not None else None,
        counted_hour=str(raw["counted_hour"]) if raw["counted_hour"] is not None else None,
        counted_kind=raw["counted_kind"],  # type: ignore[arg-type]
        expires_at=_parse_dt(str(raw["expires_at"])),
        is_breakdown=bool(raw.get("is_breakdown")),
    )


def _select_claim(conn: Connection, user_id: UserId, stream_scope: str, client_turn_id: str) -> ClaimRow | None:
    raw = conn.fetch_one(
        "SELECT owner_token, status, turn_json, counted_hour, counted_kind, is_breakdown, expires_at "
        "FROM tutor_turn_claims WHERE user_id = ? AND stream_scope = ? AND client_turn_id = ?",
        (user_id, stream_scope, client_turn_id),
    )
    return _row_from(raw) if raw is not None else None


def _upsert_claim(
    conn: Connection,
    *,
    user_id: UserId,
    stream_scope: str,
    client_turn_id: str,
    owner_token: str,
    counted_hour: str | None,
    counted_kind: CountedKind | None,
    is_breakdown: bool,
    now_iso: str,
    expires_iso: str,
) -> None:
    conn.execute(
        "INSERT INTO tutor_turn_claims "
        "(user_id, stream_scope, client_turn_id, owner_token, status, turn_json, "
        "counted_hour, counted_kind, is_breakdown, claimed_at, expires_at, updated_at) "
        "VALUES (?, ?, ?, ?, 'inflight', NULL, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT (user_id, stream_scope, client_turn_id) DO UPDATE SET "
        "owner_token = excluded.owner_token, status = 'inflight', turn_json = NULL, "
        "counted_hour = excluded.counted_hour, counted_kind = excluded.counted_kind, "
        "is_breakdown = excluded.is_breakdown, claimed_at = excluded.claimed_at, "
        "expires_at = excluded.expires_at, updated_at = excluded.updated_at",
        (
            user_id,
            stream_scope,
            client_turn_id,
            owner_token,
            counted_hour,
            counted_kind,
            1 if is_breakdown else 0,
            now_iso,
            expires_iso,
            now_iso,
        ),
    )


def acquire_turn_claim(
    db: Database,
    *,
    user_id: UserId,
    stream_scope: str,
    client_turn_id: str,
    now: datetime,
    ttl_seconds: float,
    plan_for: Callable[[AskedLately], AdmissionPlan],
    find_saved_turn: Callable[[Connection], str | None] | None = None,
) -> AcquireOutcome:
    """Atomically replay, join an active claim, take over a stale claim, refuse, or claim + count one new turn."""
    now_iso = now.isoformat()
    expires_iso = (now + timedelta(seconds=ttl_seconds)).isoformat()
    with db.transaction() as conn:
        lock_usage(conn, user_id=user_id, now_iso=now_iso)
        asked = usage_for(conn, user_id, now)
        if find_saved_turn is not None and (saved := find_saved_turn(conn)) is not None:
            return AcquireOutcome(kind="replay", asked=asked, turn_json=saved)
        existing = _select_claim(conn, user_id, stream_scope, client_turn_id)
        if existing is not None:
            if existing.status == "completed" and existing.turn_json is not None:
                return AcquireOutcome(kind="replay", asked=asked, turn_json=existing.turn_json)
            if existing.status == "inflight" and existing.expires_at > now:
                return AcquireOutcome(kind="inflight", asked=asked, owner_token=existing.owner_token)
            if existing.status == "inflight" and existing.counted_hour is not None:
                # Previous worker crashed after counting this turn: reuse its usage slot without double-counting.
                owner = uuid4().hex
                _upsert_claim(
                    conn,
                    user_id=user_id,
                    stream_scope=stream_scope,
                    client_turn_id=client_turn_id,
                    owner_token=owner,
                    counted_hour=existing.counted_hour,
                    counted_kind=existing.counted_kind,
                    is_breakdown=existing.is_breakdown,
                    now_iso=now_iso,
                    expires_iso=expires_iso,
                )
                return AcquireOutcome(
                    kind="claimed",
                    asked=asked,
                    owner_token=owner,
                    reused_kind=existing.counted_kind,
                    reused_breakdown=existing.is_breakdown,
                )
        plan = plan_for(asked)
        if not plan.admit:
            if existing is not None:
                conn.execute(
                    "DELETE FROM tutor_turn_claims WHERE user_id = ? AND stream_scope = ? AND client_turn_id = ?",
                    (user_id, stream_scope, client_turn_id),
                )
            return AcquireOutcome(kind="refused", asked=asked)
        counted_hour: str | None = None
        counted_kind: CountedKind | None = None
        is_breakdown = False
        if plan.count_usage:
            counted_hour = usage_hour(now)
            counted_kind = "extra" if plan.extra else ("careful" if plan.careful else "normal")
            is_breakdown = plan.breakdown and not plan.extra
            asked = record_question(conn, user_id, now, careful=plan.careful, extra=plan.extra, breakdown=is_breakdown)
        owner = uuid4().hex
        _upsert_claim(
            conn,
            user_id=user_id,
            stream_scope=stream_scope,
            client_turn_id=client_turn_id,
            owner_token=owner,
            counted_hour=counted_hour,
            counted_kind=counted_kind,
            is_breakdown=is_breakdown,
            now_iso=now_iso,
            expires_iso=expires_iso,
        )
        return AcquireOutcome(kind="claimed", asked=asked, owner_token=owner)


def read_turn_claim(db: Database, *, user_id: UserId, stream_scope: str, client_turn_id: str) -> ClaimRow | None:
    """Read the current state of one turn claim without locking usage."""
    with db.transaction() as conn:
        return _select_claim(conn, user_id, stream_scope, client_turn_id)


def complete_turn_claim(
    db: Database,
    *,
    user_id: UserId,
    stream_scope: str,
    client_turn_id: str,
    owner_token: str,
    turn_json: str,
    now: datetime,
) -> bool:
    """Mark an in-flight claim completed and store the serialized reply. Fenced by owner_token."""
    now_iso = now.isoformat()
    with db.transaction() as conn:
        lock_usage(conn, user_id=user_id, now_iso=now_iso)
        cursor = conn.execute(
            "UPDATE tutor_turn_claims SET status = 'completed', turn_json = ?, updated_at = ? "
            "WHERE user_id = ? AND stream_scope = ? AND client_turn_id = ? "
            "AND owner_token = ? AND status = 'inflight'",
            (turn_json, now_iso, user_id, stream_scope, client_turn_id, owner_token),
        )
        return bool(cursor.rowcount)


def release_turn_claim(
    db: Database,
    *,
    user_id: UserId,
    stream_scope: str,
    client_turn_id: str,
    owner_token: str,
    now: datetime,
) -> bool:
    """Release a failed in-flight claim and refund its exact counted usage bucket. Fenced by owner_token."""
    now_iso = now.isoformat()
    with db.transaction() as conn:
        lock_usage(conn, user_id=user_id, now_iso=now_iso)
        existing = _select_claim(conn, user_id, stream_scope, client_turn_id)
        if existing is None or existing.status != "inflight" or existing.owner_token != owner_token:
            return False
        conn.execute(
            "DELETE FROM tutor_turn_claims WHERE user_id = ? AND stream_scope = ? AND client_turn_id = ? "
            "AND owner_token = ? AND status = 'inflight'",
            (user_id, stream_scope, client_turn_id, owner_token),
        )
        if existing.counted_hour is not None and existing.counted_kind is not None:
            refund_question(
                conn, user_id, existing.counted_hour, existing.counted_kind, breakdown=existing.is_breakdown
            )
        return True
