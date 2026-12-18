"""Relational persistence for learner entitlements, payment event ledger, and checkout sessions."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager, nullcontext
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4
from weakref import WeakValueDictionary

from pydantic import BaseModel, ConfigDict, Field

from core.domain import LearnerEntitlement, OfferPlan, PaymentWebhookEvent, UserId, apply_payment_event
from persistence.db import Connection, Database
from persistence.seed import ensure_user

CheckoutSessionStatus = Literal["created", "completed", "expired", "canceled"]

_ENTITLEMENT_COLS = (
    "user_id, status, offer_id, provider, provider_customer_id, provider_reference, "
    "grandfathered, granted_at, updated_at, last_event_id"
)
_CHECKOUT_COLS = (
    "checkout_id, user_id, offer_id, provider, provider_session_id, status, "
    "amount_cents, currency, created_at, updated_at"
)
_EVENT_OWNER_SQL = "SELECT user_id FROM payment_events WHERE provider = ? AND provider_event_id = ?"
_LEGACY_PROGRESS_SOURCES: tuple[tuple[str, str], ...] = (
    ("lesson_progress", "updated_at"),
    ("enrollments", "updated_at"),
    ("attempts", "started_at"),
    ("session_completions", "completed_at"),
    ("lesson_turns", "created_at"),
    ("mastery_evidence", "recorded_at"),
    ("widget_events", "recorded_at"),
)


class _LearnerLock:
    __slots__ = ("lock", "__weakref__")

    def __init__(self) -> None:
        self.lock = threading.Lock()


_SQLITE_LOCKS_GUARD = threading.Lock()
_SQLITE_USER_LOCKS: WeakValueDictionary[tuple[str, str], _LearnerLock] = WeakValueDictionary()


@contextmanager
def _sqlite_learner_lock(dsn: str, user_id: str) -> Iterator[None]:
    key = (dsn, user_id)
    with _SQLITE_LOCKS_GUARD:
        holder = _SQLITE_USER_LOCKS.get(key)
        if holder is None:
            holder = _LearnerLock()
            _SQLITE_USER_LOCKS[key] = holder
    with holder.lock:
        yield


class CheckoutSessionRecord(BaseModel):
    """Persisted checkout session strictly scoped to the owning learner."""

    model_config = ConfigDict(extra="forbid")

    checkout_id: str = Field(min_length=1, max_length=128)
    user_id: UserId
    offer_id: str = Field(min_length=1, max_length=128)
    provider: str = Field(min_length=1, max_length=64)
    provider_session_id: str | None = None
    status: CheckoutSessionStatus = "created"
    amount_cents: int = Field(ge=0)
    currency: str = Field(min_length=3, max_length=3)
    created_at: datetime
    updated_at: datetime


def _to_utc(stamp: datetime | None) -> datetime:
    if stamp is None:
        return datetime.now(UTC)
    return stamp.replace(tzinfo=UTC) if stamp.tzinfo is None else stamp.astimezone(UTC)


def _opt_str(value: Any) -> str | None:
    return str(value) if value is not None else None


def _parse_dt(raw: Any) -> datetime:
    return _to_utc(raw if isinstance(raw, datetime) else datetime.fromisoformat(str(raw)))


def _row_to_entitlement(row: dict[str, Any]) -> LearnerEntitlement:
    return LearnerEntitlement(
        user_id=str(row["user_id"]),
        status=row["status"],
        offer_id=_opt_str(row["offer_id"]),
        provider=_opt_str(row["provider"]),
        provider_customer_id=_opt_str(row["provider_customer_id"]),
        provider_reference=_opt_str(row["provider_reference"]),
        grandfathered=bool(int(row["grandfathered"])),
        granted_at=_parse_dt(row["granted_at"]) if row["granted_at"] is not None else None,
        updated_at=_parse_dt(row["updated_at"]) if row["updated_at"] is not None else None,
        last_event_id=_opt_str(row["last_event_id"]),
    )


def _row_to_checkout(row: dict[str, Any]) -> CheckoutSessionRecord:
    return CheckoutSessionRecord(
        checkout_id=str(row["checkout_id"]),
        user_id=str(row["user_id"]),
        offer_id=str(row["offer_id"]),
        provider=str(row["provider"]),
        provider_session_id=_opt_str(row["provider_session_id"]),
        status=row["status"],
        amount_cents=int(row["amount_cents"]),
        currency=str(row["currency"]),
        created_at=_parse_dt(row["created_at"]),
        updated_at=_parse_dt(row["updated_at"]),
    )


class EntitlementRepository:
    """Persists learner entitlements, idempotent payment events, and learner-isolated checkout sessions."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def _fetch_entitlement(self, conn: Connection, user_id: UserId) -> LearnerEntitlement | None:
        row = conn.fetch_one(f"SELECT {_ENTITLEMENT_COLS} FROM learner_entitlements WHERE user_id = ?", (user_id,))
        return _row_to_entitlement(row) if row is not None else None

    def get_entitlement(self, user_id: UserId) -> LearnerEntitlement | None:
        """Fetch one learner's stored entitlement, or None if no entitlement row exists."""
        with self._db.transaction() as conn:
            return self._fetch_entitlement(conn, user_id)

    def _write_entitlement(self, conn: Connection, entitlement: LearnerEntitlement) -> LearnerEntitlement:
        updated_at = _to_utc(entitlement.updated_at)
        saved = entitlement.model_copy(update={"updated_at": updated_at})
        conn.execute(
            """
            INSERT INTO learner_entitlements (
                user_id, status, offer_id, provider, provider_customer_id,
                provider_reference, grandfathered, granted_at, updated_at, last_event_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (user_id) DO UPDATE SET
                status = excluded.status, offer_id = excluded.offer_id, provider = excluded.provider,
                provider_customer_id = excluded.provider_customer_id, provider_reference = excluded.provider_reference,
                grandfathered = excluded.grandfathered, granted_at = excluded.granted_at,
                updated_at = excluded.updated_at, last_event_id = excluded.last_event_id
            """,
            (
                saved.user_id,
                saved.status,
                saved.offer_id,
                saved.provider,
                saved.provider_customer_id,
                saved.provider_reference,
                1 if saved.grandfathered else 0,
                _to_utc(saved.granted_at).isoformat() if saved.granted_at is not None else None,
                updated_at.isoformat(),
                saved.last_event_id,
            ),
        )
        return saved

    def upsert_entitlement(
        self, entitlement: LearnerEntitlement, *, connection: Connection | None = None
    ) -> LearnerEntitlement:
        """Create or update a learner's entitlement row atomically."""
        if connection is None:
            ensure_user(self._db, entitlement.user_id)
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            return self._write_entitlement(conn, entitlement)

    def record_and_apply_event(
        self,
        event: PaymentWebhookEvent,
        *,
        expected_offer: OfferPlan | None = None,
        now: datetime | None = None,
    ) -> tuple[LearnerEntitlement, bool]:
        """Atomically record a unique payment event and apply its entitlement transition."""
        lock_ctx: AbstractContextManager[None] = (
            _sqlite_learner_lock(self._db.dsn, event.user_id) if self._db.dialect == "sqlite" else nullcontext()
        )
        with lock_ctx:
            ensure_user(self._db, event.user_id)
            now_utc = _to_utc(now)
            with self._db.transaction() as conn:
                if conn.dialect == "postgres":
                    conn.fetch_one("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", (event.user_id,))
                else:
                    conn.execute("UPDATE users SET updated_at = updated_at WHERE user_id = ?", (event.user_id,))
                existing = conn.fetch_one(_EVENT_OWNER_SQL, (event.provider, event.provider_event_id))
                current = self._fetch_entitlement(conn, event.user_id)
                if existing is not None:
                    if str(existing["user_id"]) != event.user_id:
                        raise ValueError("Payment event was already recorded for a different learner.")
                    return apply_payment_event(
                        current,
                        event,
                        expected_offer=expected_offer,
                        seen_event_ids=frozenset({event.provider_event_id}),
                        now=now_utc,
                    )

                updated, applied = apply_payment_event(
                    current, event, expected_offer=expected_offer, seen_event_ids=frozenset(), now=now_utc
                )
                cursor = conn.execute(
                    """
                    INSERT INTO payment_events (
                        event_row_id, provider, provider_event_id, event_type, user_id, offer_id,
                        amount_cents, currency, provider_reference, occurred_at, applied, recorded_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (provider, provider_event_id) DO NOTHING
                    """,
                    (
                        f"pevt.{uuid4().hex[:16]}",
                        event.provider,
                        event.provider_event_id,
                        event.event_type,
                        event.user_id,
                        event.offer_id,
                        event.amount_cents,
                        event.currency,
                        event.provider_reference,
                        _to_utc(event.occurred_at).isoformat(),
                        1 if applied else 0,
                        now_utc.isoformat(),
                    ),
                )
                if cursor.rowcount == 0:
                    conflict = conn.fetch_one(_EVENT_OWNER_SQL, (event.provider, event.provider_event_id))
                    if conflict is not None and str(conflict["user_id"]) != event.user_id:
                        raise ValueError("Payment event was already recorded for a different learner.")
                    latest = self._fetch_entitlement(conn, event.user_id) or current
                    return latest or LearnerEntitlement(user_id=event.user_id, status="none", updated_at=now_utc), False
                if applied:
                    updated = self._write_entitlement(conn, updated)
                return updated, applied

    def earliest_legacy_progress_at(self, user_id: UserId) -> datetime | None:
        """Return the earliest UTC timestamp across mutable and append-only learner progress tables."""
        earliest: datetime | None = None
        with self._db.transaction() as conn:
            for table, column in _LEGACY_PROGRESS_SOURCES:
                for row in conn.fetch_all(f"SELECT {column} AS ts FROM {table} WHERE user_id = ?", (user_id,)):
                    if row["ts"] is None:
                        continue
                    stamp = _parse_dt(row["ts"])
                    if earliest is None or stamp < earliest:
                        earliest = stamp
        return earliest

    def has_legacy_progress(self, user_id: UserId, *, before: datetime | None = None) -> bool:
        """Return True only when the learner has recorded progress strictly before the cutover timestamp."""
        if before is None:
            return False
        earliest = self.earliest_legacy_progress_at(user_id)
        return earliest is not None and earliest < _to_utc(before)

    def create_checkout_session(
        self,
        *,
        user_id: UserId,
        offer: OfferPlan,
        provider: str,
        provider_session_id: str | None = None,
        checkout_id: str | None = None,
        now: datetime | None = None,
    ) -> CheckoutSessionRecord:
        """Persist a new server-validated checkout session owned strictly by user_id."""
        if not offer.active:
            raise ValueError(f"Offer {offer.offer_id!r} is not active.")
        ensure_user(self._db, user_id)
        now_utc = _to_utc(now)
        rec = CheckoutSessionRecord(
            checkout_id=checkout_id or f"chk.{uuid4().hex[:16]}",
            user_id=user_id,
            offer_id=offer.offer_id,
            provider=provider,
            provider_session_id=provider_session_id,
            status="created",
            amount_cents=offer.amount_cents,
            currency=offer.currency,
            created_at=now_utc,
            updated_at=now_utc,
        )
        with self._db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO checkout_sessions (
                    checkout_id, user_id, offer_id, provider, provider_session_id,
                    status, amount_cents, currency, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec.checkout_id,
                    rec.user_id,
                    rec.offer_id,
                    rec.provider,
                    rec.provider_session_id,
                    rec.status,
                    rec.amount_cents,
                    rec.currency,
                    rec.created_at.isoformat(),
                    rec.updated_at.isoformat(),
                ),
            )
        return rec

    def get_checkout_session(self, checkout_id: str, user_id: UserId) -> CheckoutSessionRecord | None:
        """Fetch one checkout session only if it belongs to user_id."""
        with self._db.transaction() as conn:
            row = conn.fetch_one(
                f"SELECT {_CHECKOUT_COLS} FROM checkout_sessions WHERE checkout_id = ? AND user_id = ?",
                (checkout_id, user_id),
            )
        return _row_to_checkout(row) if row is not None else None
