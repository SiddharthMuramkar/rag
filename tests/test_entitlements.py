"""Deterministic unit, persistence, migration, and API tests for server-side purchase entitlements."""

from __future__ import annotations

import hmac
import json
import sqlite3
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

import persistence.entitlement_repo as entitlement_repo_module
from api.app import create_app
from api.entitlements import get_billing_cutover_at, is_billing_enabled, reconcile_payment_event
from core.domain import (
    EntitlementStatus,
    LearnerEntitlement,
    OfferPlan,
    PaymentEventType,
    PaymentWebhookEvent,
    apply_payment_event,
    evaluate_course_access,
)
from persistence.db import Connection, Database
from persistence.entitlement_repo import EntitlementRepository
from persistence.migrator import applied_versions, apply_migrations
from persistence.seed import ensure_user

T0 = datetime(2026, 12, 18, 10, 0, 0, tzinfo=UTC)
FIXTURE_OFFER = OfferPlan(
    offer_id="offer.test_fixture_plan",
    name="Fixture Full Course Access",
    currency="USD",
    amount_cents=1000,
    active=True,
)


def _make_event(
    *,
    event_id: str,
    event_type: PaymentEventType,
    user_id: str = "user_alice",
    offer_id: str = FIXTURE_OFFER.offer_id,
    amount_cents: int = FIXTURE_OFFER.amount_cents,
    currency: str = FIXTURE_OFFER.currency,
    occurred_at: datetime = T0,
    provider: str = "test_provider",
    provider_reference: str | None = "ref_test_001",
) -> PaymentWebhookEvent:
    return PaymentWebhookEvent(
        provider=provider,
        provider_event_id=event_id,
        event_type=event_type,
        user_id=user_id,
        offer_id=offer_id,
        amount_cents=amount_cents,
        currency=currency,
        occurred_at=occurred_at,
        provider_reference=provider_reference,
    )


def _bff_headers(user_id: str, secret: str) -> dict[str, str]:
    sig = hmac.digest(secret.encode(), user_id.encode(), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def _sign_webhook(raw_body: bytes, secret: str) -> str:
    return hmac.digest(secret.encode(), raw_body, "sha256").hex()


# --- Pure domain state machine tests ---


def test_pure_state_transitions_none_pending_active_refunded_and_revoked() -> None:
    checkout = _make_event(event_id="evt_1", event_type="checkout_created", occurred_at=T0)
    ent, applied = apply_payment_event(None, checkout, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0)
    assert applied is True
    assert ent.status == "pending"
    assert ent.granted_at is None

    paid = _make_event(event_id="evt_2", event_type="payment_succeeded", occurred_at=T0 + timedelta(seconds=30))
    ent, applied = apply_payment_event(
        ent, paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset({"evt_1"}), now=T0 + timedelta(seconds=31)
    )
    assert applied is True
    assert ent.status == "active"
    assert ent.granted_at == T0 + timedelta(seconds=30)

    refunded = _make_event(event_id="evt_3", event_type="payment_refunded", occurred_at=T0 + timedelta(minutes=5))
    refunded_ent, applied = apply_payment_event(
        ent,
        refunded,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_1", "evt_2"}),
        now=T0 + timedelta(minutes=5),
    )
    assert applied is True
    assert refunded_ent.status == "refunded"
    assert refunded_ent.granted_at == T0 + timedelta(seconds=30)

    revoked = _make_event(event_id="evt_4", event_type="access_revoked", occurred_at=T0 + timedelta(minutes=6))
    revoked_ent, applied = apply_payment_event(
        ent,
        revoked,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_1", "evt_2"}),
        now=T0 + timedelta(minutes=6),
    )
    assert applied is True
    assert revoked_ent.status == "revoked"

    canceled = _make_event(event_id="evt_5", event_type="subscription_canceled", occurred_at=T0 + timedelta(minutes=7))
    canceled_ent, applied = apply_payment_event(
        ent,
        canceled,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_1", "evt_2"}),
        now=T0 + timedelta(minutes=7),
    )
    assert applied is True
    assert canceled_ent.status == "revoked"


def test_pure_failed_payment_and_retry_to_active_preserves_grandfathered_flag() -> None:
    seed = LearnerEntitlement(user_id="user_alice", status="pending", grandfathered=True, updated_at=T0)
    failed = _make_event(event_id="evt_fail", event_type="payment_failed", occurred_at=T0 + timedelta(minutes=1))
    past_due, applied = apply_payment_event(
        seed, failed, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0 + timedelta(minutes=1)
    )
    assert applied is True
    assert past_due.status == "past_due"
    assert past_due.grandfathered is True

    retry_ok = _make_event(event_id="evt_retry", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=2))
    active, applied = apply_payment_event(
        past_due,
        retry_ok,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_fail"}),
        now=T0 + timedelta(minutes=2),
    )
    assert applied is True
    assert active.status == "active"
    assert active.grandfathered is True
    assert active.granted_at == T0 + timedelta(minutes=2)

    # Subsequent failure -> retry keeps original granted_at and grandfathered flag.
    fail2 = _make_event(event_id="evt_fail_2", event_type="payment_failed", occurred_at=T0 + timedelta(minutes=3))
    past_due2, applied = apply_payment_event(
        active,
        fail2,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_fail", "evt_retry"}),
        now=T0 + timedelta(minutes=3),
    )
    assert applied is True
    assert past_due2.status == "past_due"

    retry2 = _make_event(event_id="evt_retry_2", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=4))
    active2, applied = apply_payment_event(
        past_due2,
        retry2,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_fail", "evt_retry", "evt_fail_2"}),
        now=T0 + timedelta(minutes=4),
    )
    assert applied is True
    assert active2.status == "active"
    assert active2.granted_at == T0 + timedelta(minutes=2)
    assert active2.grandfathered is True


def test_duplicate_and_out_of_order_events_are_idempotent_and_never_regress() -> None:
    paid = _make_event(event_id="evt_paid", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=5))
    active, applied = apply_payment_event(
        None, paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0 + timedelta(minutes=5)
    )
    assert applied is True

    # Exact duplicate via seen_event_ids returns unchanged + applied=False.
    same, applied = apply_payment_event(
        active,
        paid,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid"}),
        now=T0 + timedelta(minutes=6),
    )
    assert applied is False
    assert same == active

    # Exact duplicate via last_event_id even if seen_event_ids is empty.
    same2, applied = apply_payment_event(
        active, paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0 + timedelta(minutes=6)
    )
    assert applied is False
    assert same2 == active

    # Older checkout_created arriving late must not regress active -> pending.
    old_checkout = _make_event(
        event_id="evt_old_chk", event_type="checkout_created", occurred_at=T0 + timedelta(minutes=1)
    )
    still_active, applied = apply_payment_event(
        active,
        old_checkout,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid"}),
        now=T0 + timedelta(minutes=7),
    )
    assert applied is False
    assert still_active.status == "active"

    # Newer checkout_created while already active must not downgrade active -> pending.
    new_checkout = _make_event(
        event_id="evt_new_chk", event_type="checkout_created", occurred_at=T0 + timedelta(minutes=8)
    )
    still_active2, applied = apply_payment_event(
        active,
        new_checkout,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid"}),
        now=T0 + timedelta(minutes=8),
    )
    assert applied is False
    assert still_active2.status == "active"

    # Refund, then delayed older payment_succeeded must not resurrect refunded -> active.
    refund = _make_event(event_id="evt_ref", event_type="payment_refunded", occurred_at=T0 + timedelta(minutes=10))
    refunded, applied = apply_payment_event(
        active,
        refund,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid"}),
        now=T0 + timedelta(minutes=10),
    )
    assert applied is True
    assert refunded.status == "refunded"

    delayed_paid = _make_event(
        event_id="evt_delayed_paid", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=6)
    )
    still_refunded, applied = apply_payment_event(
        refunded,
        delayed_paid,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid", "evt_ref"}),
        now=T0 + timedelta(minutes=11),
    )
    assert applied is False
    assert still_refunded.status == "refunded"


def test_past_due_ignores_checkout_created_and_blocks_stale_payment_succeeded() -> None:
    paid = _make_event(event_id="evt_paid_pd", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=2))
    active, applied = apply_payment_event(
        None, paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0 + timedelta(minutes=2)
    )
    assert applied is True
    assert active.status == "active"

    failed = _make_event(event_id="evt_fail_pd", event_type="payment_failed", occurred_at=T0 + timedelta(minutes=5))
    past_due, applied = apply_payment_event(
        active,
        failed,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid_pd"}),
        now=T0 + timedelta(minutes=5),
    )
    assert applied is True
    assert past_due.status == "past_due"
    assert past_due.updated_at == T0 + timedelta(minutes=5)

    # checkout_created while past_due must be ignored so updated_at watermark is preserved.
    retry_checkout = _make_event(
        event_id="evt_chk_pd", event_type="checkout_created", occurred_at=T0 + timedelta(minutes=6)
    )
    still_past_due, applied = apply_payment_event(
        past_due,
        retry_checkout,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid_pd", "evt_fail_pd"}),
        now=T0 + timedelta(minutes=6),
    )
    assert applied is False
    assert still_past_due.status == "past_due"
    assert still_past_due.updated_at == T0 + timedelta(minutes=5)

    # Delayed older payment_succeeded predating the failure must NOT restore active access.
    stale_paid = _make_event(
        event_id="evt_stale_paid_pd", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=3)
    )
    blocked, applied = apply_payment_event(
        still_past_due,
        stale_paid,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid_pd", "evt_fail_pd", "evt_chk_pd"}),
        now=T0 + timedelta(minutes=7),
    )
    assert applied is False
    assert blocked.status == "past_due"

    # A genuinely newer payment_succeeded still restores active access.
    fresh_paid = _make_event(
        event_id="evt_fresh_paid_pd", event_type="payment_succeeded", occurred_at=T0 + timedelta(minutes=8)
    )
    restored, applied = apply_payment_event(
        blocked,
        fresh_paid,
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset({"evt_paid_pd", "evt_fail_pd", "evt_chk_pd", "evt_stale_paid_pd"}),
        now=T0 + timedelta(minutes=8),
    )
    assert applied is True
    assert restored.status == "active"


def test_server_side_offer_amount_currency_and_user_validation_rejects_mismatches() -> None:
    with pytest.raises(ValueError, match="Offer mismatch"):
        apply_payment_event(
            None,
            _make_event(event_id="e1", event_type="payment_succeeded", offer_id="offer.wrong"),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )

    with pytest.raises(ValueError, match="Amount mismatch"):
        apply_payment_event(
            None,
            _make_event(event_id="e2", event_type="payment_succeeded", amount_cents=100),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )

    with pytest.raises(ValueError, match="Currency mismatch"):
        apply_payment_event(
            None,
            _make_event(event_id="e3", event_type="payment_succeeded", currency="EUR"),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )

    inactive_offer = FIXTURE_OFFER.model_copy(update={"active": False})
    with pytest.raises(ValueError, match="not active"):
        apply_payment_event(
            None,
            _make_event(event_id="e4", event_type="payment_succeeded"),
            expected_offer=inactive_offer,
            seen_event_ids=frozenset(),
            now=T0,
        )

    # User mismatch between existing entitlement and event is rejected.
    bob_ent = LearnerEntitlement(user_id="user_bob", status="pending", updated_at=T0)
    with pytest.raises(ValueError, match="Learner mismatch"):
        apply_payment_event(
            bob_ent,
            _make_event(event_id="e5", event_type="payment_succeeded", user_id="user_alice"),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )


def test_unlock_all_preference_never_bypasses_purchase_requirement() -> None:
    # Billing OFF -> always allowed regardless of unlock_all_preference.
    off_decision = evaluate_course_access(
        None, billing_enabled=False, has_legacy_progress=False, unlock_all_preference=False
    )
    assert off_decision.allowed is True
    assert off_decision.reason == "billing_disabled"
    assert off_decision.billing_enabled is False

    # Billing ON -> unlock_all_preference=True NEVER grants access for any unpaid status.
    for unpaid_status in ("none", "pending", "past_due", "refunded", "revoked"):
        ent = (
            None
            if unpaid_status == "none"
            else LearnerEntitlement(user_id="user_alice", status=unpaid_status, updated_at=T0)
        )
        decision = evaluate_course_access(
            ent,
            billing_enabled=True,
            has_legacy_progress=False,
            unlock_all_preference=True,
        )
        assert decision.allowed is False
        assert decision.billing_enabled is True
        assert decision.grandfathered is False

    # Active entitlement allows access when billing is enabled.
    active = LearnerEntitlement(user_id="user_alice", status="active", granted_at=T0, updated_at=T0)
    active_decision = evaluate_course_access(
        active, billing_enabled=True, has_legacy_progress=False, unlock_all_preference=False
    )
    assert active_decision.allowed is True
    assert active_decision.reason == "active_entitlement"

    # Grandfathered entitlement and legacy progress allow access when billing is enabled.
    gf = LearnerEntitlement(user_id="user_alice", status="none", grandfathered=True, updated_at=T0)
    gf_decision = evaluate_course_access(
        gf, billing_enabled=True, has_legacy_progress=False, unlock_all_preference=False
    )
    assert gf_decision.allowed is True
    assert gf_decision.reason == "grandfathered"
    assert gf_decision.grandfathered is True

    # Unverified has_legacy_progress=True without pre-cutover timestamp evidence NEVER grants access.
    unverified_legacy = evaluate_course_access(
        None, billing_enabled=True, has_legacy_progress=True, unlock_all_preference=False
    )
    assert unverified_legacy.allowed is False
    assert unverified_legacy.reason == "purchase_required"
    assert unverified_legacy.grandfathered is False

    # Verified pre-cutover legacy progress (strictly before billing_cutover_at) allows access.
    legacy_decision = evaluate_course_access(
        None,
        billing_enabled=True,
        has_legacy_progress=True,
        unlock_all_preference=False,
        legacy_progress_at=T0 - timedelta(minutes=1),
        billing_cutover_at=T0,
    )
    assert legacy_decision.allowed is True
    assert legacy_decision.reason == "legacy_progress"
    assert legacy_decision.grandfathered is True


# --- Migration 004 & Persistence Repository tests ---


def test_migration_004_applies_cleanly_alongside_001_to_003_and_enforces_constraints(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'entitlements.db'}")
    first = apply_migrations(db)
    second = apply_migrations(db)

    assert first == [
        "001_initial_schema.sql",
        "002_lesson_turns.sql",
        "003_linear_progression.sql",
        "004_entitlements.sql",
        "005_turn_idempotency.sql",
        "006_seed_metadata.sql",
        "007_v2_memory_and_telemetry.sql",
        "008_v2_labs_and_briefs.sql",
        "009_v2_retrieval_preview_only.sql",
        "010_classroom.sql",
        "011_tutor_usage.sql",
        "012_tutor_usage_extra.sql",
        "013_tutor_turn_claims.sql",
        "014_v4_ecosystem.sql",
    ]
    assert second == []
    assert applied_versions(db) == first

    with db.transaction() as conn:
        rows = conn.fetch_all("SELECT name FROM sqlite_master WHERE type = 'table'")
    tables = {str(r["name"]) for r in rows}
    # Existing tables remain untouched alongside the 3 new tables.
    assert {
        "users",
        "enrollments",
        "lesson_progress",
        "attempts",
        "user_preferences",
        "session_completions",
        "learner_entitlements",
        "payment_events",
        "checkout_sessions",
    }.issubset(tables)

    ensure_user(db, "user_alice")
    # Invalid status rejected by CHECK constraint.
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO learner_entitlements (user_id, status, updated_at) VALUES (?, ?, ?)",
                ("user_alice", "vip_forever", T0.isoformat()),
            )

    # Duplicate (provider, provider_event_id) blocked by UNIQUE constraint.
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO payment_events (event_row_id, provider, provider_event_id, event_type, user_id, "
            "offer_id, amount_cents, currency, occurred_at, applied, recorded_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
            (
                "pevt.1",
                "stripe",
                "evt_dup",
                "payment_succeeded",
                "user_alice",
                "offer.1",
                1000,
                "USD",
                T0.isoformat(),
                T0.isoformat(),
            ),
        )
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO payment_events (event_row_id, provider, provider_event_id, event_type, user_id, "
                "offer_id, amount_cents, currency, occurred_at, applied, recorded_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
                (
                    "pevt.2",
                    "stripe",
                    "evt_dup",
                    "payment_succeeded",
                    "user_alice",
                    "offer.1",
                    1000,
                    "USD",
                    T0.isoformat(),
                    T0.isoformat(),
                ),
            )


def test_repository_isolation_idempotency_rollback_and_legacy_grandfathering(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'repo.db'}")
    apply_migrations(db)
    repo = EntitlementRepository(db)

    # Learner A checkout session is strictly isolated from Learner B.
    session_a = repo.create_checkout_session(
        user_id="user_alice",
        offer=FIXTURE_OFFER,
        provider="test_provider",
        provider_session_id="cs_alice_1",
        now=T0,
    )
    assert repo.get_checkout_session(session_a.checkout_id, "user_alice") == session_a
    assert repo.get_checkout_session(session_a.checkout_id, "user_bob") is None

    # Failed offer validation rolls back completely (zero rows persisted).
    bad_event = _make_event(event_id="evt_bad_amt", event_type="payment_succeeded", amount_cents=99999)
    with pytest.raises(ValueError, match="Amount mismatch"):
        repo.record_and_apply_event(bad_event, expected_offer=FIXTURE_OFFER, now=T0)
    assert repo.get_entitlement("user_alice") is None

    # Valid payment event applies once, duplicate replay returns applied=False.
    ok_event = _make_event(event_id="evt_ok_1", event_type="payment_succeeded", user_id="user_alice", occurred_at=T0)
    ent_a, applied1 = repo.record_and_apply_event(ok_event, expected_offer=FIXTURE_OFFER, now=T0)
    assert applied1 is True
    assert ent_a.status == "active"

    ent_a_dup, applied2 = repo.record_and_apply_event(
        ok_event, expected_offer=FIXTURE_OFFER, now=T0 + timedelta(seconds=10)
    )
    assert applied2 is False
    assert ent_a_dup == ent_a

    # Replaying Alice's event ID for Bob raises ValueError and never touches Bob.
    cross_event = _make_event(event_id="evt_ok_1", event_type="payment_succeeded", user_id="user_bob", occurred_at=T0)
    with pytest.raises(ValueError, match="different learner"):
        repo.record_and_apply_event(cross_event, expected_offer=FIXTURE_OFFER, now=T0)
    assert repo.get_entitlement("user_bob") is None

    # Legacy progress grandfathering is strictly per-learner and requires a cutover timestamp.
    cutover = T0 + timedelta(seconds=1)
    assert repo.has_legacy_progress("user_alice", before=cutover) is False
    assert repo.has_legacy_progress("user_bob", before=cutover) is False
    assert repo.has_legacy_progress("user_carol", before=cutover) is False
    ensure_user(db, "user_bob")
    ensure_user(db, "user_carol")
    ensure_user(db, "user_dave")
    ensure_user(db, "user_erin")
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)",
            ("track.1_accounting", 1, "Accounting", "How businesses report."),
        )
        conn.execute(
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, 1, ?, ?)",
            ("module.1_1", "track.1_accounting", "Intro", "Intro"),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, 1, ?, ?, ?)",
            ("session.1_1", "module.1_1", "track.1_accounting", "S1", "Sum", "lesson.1_1"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, 1)",
            ("concept.cash", "Cash", "Cash in bank.", "track.1_accounting"),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, 1, ?, ?, '[]')",
            ("beat.1_1", "session.1_1", "concept.cash", "Beat 1"),
        )
        conn.execute(
            "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
            ("user_bob", "track.1_accounting", T0.isoformat()),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
            ("user_carol", "session.1_1", "beat.1_1", T0.isoformat()),
        )
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
            "VALUES (?, ?, ?, '[]', 1, ?)",
            ("asmt.dave_1", "user_dave", "session.1_1", T0.isoformat()),
        )
        conn.execute(
            "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at) "
            "VALUES (?, ?, ?, ?, 'in_progress', ?)",
            ("att.dave_1", "asmt.dave_1", "user_dave", "session.1_1", T0.isoformat()),
        )
        conn.execute(
            "INSERT INTO session_completions (user_id, session_id, completion_kind, completed_at) "
            "VALUES (?, ?, 'lesson_completed', ?)",
            ("user_erin", "session.1_1", T0.isoformat()),
        )
    for uid in ("user_bob", "user_carol", "user_dave", "user_erin"):
        assert repo.earliest_legacy_progress_at(uid) == T0
        assert repo.has_legacy_progress(uid) is False
        assert repo.has_legacy_progress(uid, before=T0) is False
        assert repo.has_legacy_progress(uid, before=cutover) is True
    assert repo.earliest_legacy_progress_at("user_alice") is None
    assert repo.has_legacy_progress("user_alice", before=cutover) is False


# --- FastAPI endpoint tests ---


def test_api_entitlements_default_flag_off_keeps_access_open_and_checkout_closed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("DIVERSIFIED_BILLING_ENABLED", raising=False)
    monkeypatch.delenv("DIVERSIFIED_BILLING_CUTOVER_AT", raising=False)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    assert is_billing_enabled() is False
    assert get_billing_cutover_at() is None

    app = create_app(":memory:")
    assert app.state.entitlement_offers == {}
    with TestClient(app) as client:
        # Store sensitive provider identifiers to verify learner response strips them.
        repo: EntitlementRepository = app.state.entitlement_repo
        repo.upsert_entitlement(
            LearnerEntitlement(
                user_id="offline-learner",
                status="none",
                provider="test_provider",
                provider_customer_id="cus_secret_123",
                provider_reference="pi_secret_456",
                last_event_id="evt_secret_789",
                updated_at=T0,
            )
        )

        me = client.get("/api/entitlements/me")
        assert me.status_code == 200
        assert me.headers["cache-control"] == "private, no-store"
        body = me.json()
        assert body["decision"] == {
            "allowed": True,
            "reason": "billing_disabled",
            "billing_enabled": False,
            "status": "none",
            "grandfathered": False,
        }
        assert body["entitlement"]["user_id"] == "offline-learner"
        assert body["entitlement"]["provider_customer_id"] is None
        assert body["entitlement"]["provider_reference"] is None
        assert body["entitlement"]["last_event_id"] is None

        checkout = client.post("/api/entitlements/checkout", json={"offer_id": FIXTURE_OFFER.offer_id})
        assert checkout.status_code == 503
        assert "not enabled" in checkout.json()["detail"].lower()

        reconcile = client.post("/api/entitlements/reconcile", json={})
        assert reconcile.status_code == 503
    app.state.db.close()


def test_api_entitlements_billing_enabled_isolation_signatures_unlock_all_and_grandfathering(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bff_secret = "test-bff-hmac-key"
    webhook_secret = "test-billing-webhook-key"
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", bff_secret)
    monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "1")
    monkeypatch.delenv("DIVERSIFIED_BILLING_CUTOVER_AT", raising=False)
    monkeypatch.delenv("DIVERSIFIED_BILLING_WEBHOOK_SECRET", raising=False)

    app = create_app(":memory:")
    app.state.entitlement_offers = {FIXTURE_OFFER.offer_id: FIXTURE_OFFER}
    alice_headers = _bff_headers("user_alice", bff_secret)
    bob_headers = _bff_headers("user_bob", bff_secret)
    legacy_headers = _bff_headers("user_legacy", bff_secret)

    with TestClient(app) as client:
        # Unauthenticated request rejected by resolve_user_id dependency.
        assert client.get("/api/entitlements/me").status_code == 401

        # Alice enables unlock_all navigation toggle — MUST NEVER grant paid access.
        pref = client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=alice_headers)
        assert pref.status_code == 200
        assert pref.json()["unlock_all"] is True

        alice_before = client.get("/api/entitlements/me", headers=alice_headers)
        assert alice_before.status_code == 200
        assert alice_before.json()["decision"]["allowed"] is False
        assert alice_before.json()["decision"]["reason"] == "purchase_required"

        # Checkout remains closed (503) without verified provider integration.
        assert client.post("/api/entitlements/checkout", headers=alice_headers).status_code == 503

        # Reconcile fails closed (503) when webhook secret is unset.
        paid_event = _make_event(event_id="evt_api_1", event_type="payment_succeeded", user_id="user_alice")
        raw_payload = paid_event.model_dump_json().encode()
        assert (
            client.post(
                "/api/entitlements/reconcile",
                content=raw_payload,
                headers={**alice_headers, "content-type": "application/json"},
            ).status_code
            == 503
        )

        # Configure webhook secret: bad signature -> 401; wrong learner -> 403; valid -> 200.
        monkeypatch.setenv("DIVERSIFIED_BILLING_WEBHOOK_SECRET", webhook_secret)
        assert (
            client.post(
                "/api/entitlements/reconcile",
                content=raw_payload,
                headers={**alice_headers, "content-type": "application/json", "x-billing-signature": "bad"},
            ).status_code
            == 401
        )

        valid_sig = _sign_webhook(raw_payload, webhook_secret)
        assert (
            client.post(
                "/api/entitlements/reconcile",
                content=raw_payload,
                headers={**bob_headers, "content-type": "application/json", "x-billing-signature": valid_sig},
            ).status_code
            == 403
        )

        rec1 = client.post(
            "/api/entitlements/reconcile",
            content=raw_payload,
            headers={**alice_headers, "content-type": "application/json", "x-billing-signature": valid_sig},
        )
        assert rec1.status_code == 200
        assert rec1.json()["applied"] is True
        assert rec1.json()["decision"]["allowed"] is True
        assert rec1.json()["entitlement"]["status"] == "active"

        # Duplicate signed webhook delivery is idempotent.
        rec2 = client.post(
            "/api/entitlements/reconcile",
            content=raw_payload,
            headers={**alice_headers, "content-type": "application/json", "x-billing-signature": valid_sig},
        )
        assert rec2.status_code == 200
        assert rec2.json()["applied"] is False

        # Tampered amount rejected with 400.
        tampered = _make_event(
            event_id="evt_tampered", event_type="payment_succeeded", user_id="user_bob", amount_cents=1
        )
        tampered_bytes = tampered.model_dump_json().encode()
        tampered_resp = client.post(
            "/api/entitlements/reconcile",
            content=tampered_bytes,
            headers={
                **bob_headers,
                "content-type": "application/json",
                "x-billing-signature": _sign_webhook(tampered_bytes, webhook_secret),
            },
        )
        assert tampered_resp.status_code == 400

        # Learner isolation: Alice is active, Bob is still denied.
        assert client.get("/api/entitlements/me", headers=alice_headers).json()["decision"]["allowed"] is True
        bob_me = client.get("/api/entitlements/me", headers=bob_headers)
        assert bob_me.status_code == 200
        assert bob_me.json()["decision"]["allowed"] is False

        # Existing learner with prior enrollment is denied when cutover is unset,
        # and grandfathered only when their enrollment precedes DIVERSIFIED_BILLING_CUTOVER_AT.
        ensure_user(app.state.db, "user_legacy")
        with app.state.db.transaction() as conn:
            conn.execute(
                "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
                ("user_legacy", "track.1_accounting", (T0 - timedelta(minutes=5)).isoformat()),
            )
        legacy_no_cutover = client.get("/api/entitlements/me", headers=legacy_headers)
        assert legacy_no_cutover.status_code == 200
        assert legacy_no_cutover.json()["decision"]["allowed"] is False
        assert legacy_no_cutover.json()["decision"]["reason"] == "purchase_required"

        monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", T0.isoformat())
        legacy_me = client.get("/api/entitlements/me", headers=legacy_headers)
        assert legacy_me.status_code == 200
        assert legacy_me.json()["decision"]["allowed"] is True
        assert legacy_me.json()["decision"]["reason"] == "legacy_progress"
        assert legacy_me.json()["decision"]["grandfathered"] is True

        # Service helper can reconcile refund cleanly.
        refund_event = _make_event(
            event_id="evt_refund_alice",
            event_type="payment_refunded",
            user_id="user_alice",
            occurred_at=T0 + timedelta(minutes=10),
        )
        refund_res = reconcile_payment_event(
            db=app.state.db,
            repo=app.state.entitlement_repo,
            event=refund_event,
            expected_offer=FIXTURE_OFFER,
            billing_enabled=True,
        )
        assert refund_res.applied is True
        assert refund_res.decision.allowed is False
        assert refund_res.decision.reason == "entitlement_refunded"
        assert json.loads(refund_res.model_dump_json())["entitlement"]["provider_reference"] is None

        # Unknown offer_id returns 400; empty configured offer catalog fails closed with 503.
        unknown_offer_evt = _make_event(
            event_id="evt_unknown_offer",
            event_type="payment_succeeded",
            user_id="user_bob",
            offer_id="offer.unknown",
        )
        unknown_bytes = unknown_offer_evt.model_dump_json().encode()
        assert (
            client.post(
                "/api/entitlements/reconcile",
                content=unknown_bytes,
                headers={
                    **bob_headers,
                    "content-type": "application/json",
                    "x-billing-signature": _sign_webhook(unknown_bytes, webhook_secret),
                },
            ).status_code
            == 400
        )

        app.state.entitlement_offers = {}
        assert (
            client.post(
                "/api/entitlements/reconcile",
                content=unknown_bytes,
                headers={
                    **bob_headers,
                    "content-type": "application/json",
                    "x-billing-signature": _sign_webhook(unknown_bytes, webhook_secret),
                },
            ).status_code
            == 503
        )
    app.state.db.close()


def test_currency_normalization_extra_forbid_and_inactive_checkout_rejection(tmp_path: Path) -> None:
    from pydantic import ValidationError

    plan = OfferPlan(offer_id="offer.norm", name="Normalized", currency="usd", amount_cents=500, active=True)
    assert plan.currency == "USD"

    with pytest.raises(ValidationError):
        OfferPlan(offer_id="offer.bad", name="Bad", currency="US", amount_cents=500, active=True)

    with pytest.raises(ValidationError):
        OfferPlan(
            offer_id="offer.extra",
            name="Extra",
            currency="USD",
            amount_cents=500,
            active=True,
            unexpected="nope",  # type: ignore[call-arg]
        )

    # Equal-timestamp non-terminal event after terminal refunded state does not regress.
    refunded = LearnerEntitlement(user_id="user_alice", status="refunded", updated_at=T0, last_event_id="evt_ref_0")
    same_ts_paid = _make_event(event_id="evt_paid_same_ts", event_type="payment_succeeded", occurred_at=T0)
    unchanged, applied = apply_payment_event(
        refunded, same_ts_paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=T0
    )
    assert applied is False
    assert unchanged.status == "refunded"

    db = Database(f"sqlite:///{tmp_path / 'inactive.db'}")
    apply_migrations(db)
    repo = EntitlementRepository(db)
    inactive = FIXTURE_OFFER.model_copy(update={"active": False})
    with pytest.raises(ValueError, match="not active"):
        repo.create_checkout_session(user_id="user_alice", offer=inactive, provider="test_provider", now=T0)


# --- Fix 1: Per-learner concurrency serialization regressions ---


class _RecordingPostgresCursor:
    def __init__(self, log: list[tuple[str, tuple[Any, ...]]], user_id: str) -> None:
        self._log = log
        self._user_id = user_id
        self.description: tuple[tuple[str], ...] = ()
        self._rows: list[tuple[Any, ...]] = []
        self.rowcount = 1

    def execute(self, sql: str, params: Sequence[Any]) -> None:
        normalized = " ".join(sql.split())
        self._log.append((normalized, tuple(params)))
        if normalized == "SELECT user_id FROM users WHERE user_id = %s FOR UPDATE":
            self.description = (("user_id",),)
            self._rows = [(self._user_id,)]
        elif normalized.startswith("SELECT "):
            self.description = (("user_id",),)
            self._rows = []
        else:
            self.description = ()
            self._rows = []
            self.rowcount = 1

    def fetchone(self) -> tuple[Any, ...] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _RecordingPostgresRawConnection:
    def __init__(self, log: list[tuple[str, tuple[Any, ...]]], user_id: str) -> None:
        self._log = log
        self._user_id = user_id
        self.committed = False
        self.rolled_back = False

    def cursor(self) -> _RecordingPostgresCursor:
        return _RecordingPostgresCursor(self._log, self._user_id)

    def commit(self) -> None:
        self.committed = True

    def rollback(self) -> None:
        self.rolled_back = True


class _RecordingPostgresDatabase:
    """Offline Postgres Database double using real persistence.db.Connection placeholder adaptation."""

    def __init__(self, user_id: str) -> None:
        self.dsn = "postgresql://offline-test/diversified"
        self.dialect = "postgres"
        self._user_id = user_id
        self.transactions: list[list[tuple[str, tuple[Any, ...]]]] = []

    @contextmanager
    def transaction(self) -> Iterator[Connection]:
        tx_log: list[tuple[str, tuple[Any, ...]]] = []
        self.transactions.append(tx_log)
        raw = _RecordingPostgresRawConnection(tx_log, self._user_id)
        conn = Connection(raw=raw, dialect="postgres")
        try:
            yield conn
            raw.commit()
        except Exception:
            raw.rollback()
            raise


def test_postgres_record_and_apply_event_acquires_for_update_lock_before_reads() -> None:
    pg_db = _RecordingPostgresDatabase("user_alice")
    repo = EntitlementRepository(pg_db)  # type: ignore[arg-type]
    event = _make_event(event_id="evt_pg_lock_1", event_type="payment_succeeded", user_id="user_alice", occurred_at=T0)

    updated, applied = repo.record_and_apply_event(event, expected_offer=FIXTURE_OFFER, now=T0)
    assert applied is True
    assert updated.status == "active"

    # Transaction 0 is ensure_user(); Transaction 1 is record_and_apply_event().
    assert len(pg_db.transactions) == 2
    apply_tx = pg_db.transactions[1]
    sqls = [sql for sql, _ in apply_tx]

    lock_sql = "SELECT user_id FROM users WHERE user_id = %s FOR UPDATE"
    assert apply_tx[0] == (lock_sql, ("user_alice",))

    lock_idx = sqls.index(lock_sql)
    payment_read_idx = next(i for i, sql in enumerate(sqls) if "FROM payment_events" in sql)
    entitlement_read_idx = next(i for i, sql in enumerate(sqls) if "FROM learner_entitlements" in sql)
    assert lock_idx < payment_read_idx
    assert lock_idx < entitlement_read_idx


def test_sqlite_record_and_apply_event_upgrades_write_lock_before_reads(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'sqlite_order.db'}")
    apply_migrations(db)
    recorded_txs: list[list[str]] = []
    orig_transaction = db.transaction

    @contextmanager
    def _recording_tx() -> Iterator[Connection]:
        tx_sqls: list[str] = []
        recorded_txs.append(tx_sqls)
        with orig_transaction() as conn:
            orig_execute = conn.execute

            def _tracked_execute(sql: str, params: Sequence[Any] = ()) -> Any:
                tx_sqls.append(" ".join(sql.split()))
                return orig_execute(sql, params)

            conn.execute = _tracked_execute  # type: ignore[method-assign]
            yield conn

    db.transaction = _recording_tx  # type: ignore[method-assign]
    repo = EntitlementRepository(db)
    event = _make_event(
        event_id="evt_sqlite_lock", event_type="payment_succeeded", user_id="user_alice", occurred_at=T0
    )

    updated, applied = repo.record_and_apply_event(event, expected_offer=FIXTURE_OFFER, now=T0)
    assert applied is True
    assert updated.status == "active"

    apply_tx = recorded_txs[-1]
    write_lock_sql = "UPDATE users SET updated_at = updated_at WHERE user_id = ?"
    assert apply_tx[0] == write_lock_sql
    payment_read_idx = next(i for i, sql in enumerate(apply_tx) if "FROM payment_events" in sql)
    entitlement_read_idx = next(i for i, sql in enumerate(apply_tx) if "FROM learner_entitlements" in sql)
    assert 0 < payment_read_idx
    assert 0 < entitlement_read_idx


def test_sqlite_concurrent_same_learner_events_never_overwrite_newer_state_and_deduplicate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dsn = f"sqlite:///{tmp_path / 'concurrent_entitlements.db'}"
    db = Database(dsn)
    apply_migrations(db)

    real_apply = entitlement_repo_module.apply_payment_event

    # Scenario 1: Older event enters critical section first and stalls while newer event races concurrently.
    # Per-learner serialization must block the newer thread until older commits, then newer advances state cleanly.
    older_entered = threading.Event()
    newer_entered = threading.Event()
    overlap_detected = False

    def _gated_apply_1(
        current: LearnerEntitlement | None,
        event: PaymentWebhookEvent,
        *,
        expected_offer: OfferPlan | None,
        seen_event_ids: frozenset[str],
        now: datetime,
    ) -> tuple[LearnerEntitlement, bool]:
        nonlocal overlap_detected
        if event.provider_event_id == "evt_race1_older":
            older_entered.set()
            if newer_entered.wait(timeout=0.15):
                overlap_detected = True
        elif event.provider_event_id == "evt_race1_newer":
            newer_entered.set()
        return real_apply(current, event, expected_offer=expected_offer, seen_event_ids=seen_event_ids, now=now)

    monkeypatch.setattr(entitlement_repo_module, "apply_payment_event", _gated_apply_1)

    older_evt_1 = _make_event(
        event_id="evt_race1_older", event_type="payment_succeeded", user_id="user_race_1", occurred_at=T0
    )
    newer_evt_1 = _make_event(
        event_id="evt_race1_newer",
        event_type="payment_refunded",
        user_id="user_race_1",
        occurred_at=T0 + timedelta(minutes=5),
    )
    errors_1: list[BaseException] = []
    results_1: dict[str, tuple[LearnerEntitlement, bool]] = {}

    def _run_older_1() -> None:
        try:
            results_1["older"] = EntitlementRepository(Database(dsn)).record_and_apply_event(
                older_evt_1, expected_offer=FIXTURE_OFFER, now=T0
            )
        except BaseException as exc:  # pragma: no cover - asserted empty
            errors_1.append(exc)

    def _run_newer_1() -> None:
        try:
            assert older_entered.wait(timeout=2.0)
            results_1["newer"] = EntitlementRepository(Database(dsn)).record_and_apply_event(
                newer_evt_1, expected_offer=FIXTURE_OFFER, now=T0 + timedelta(minutes=5)
            )
        except BaseException as exc:  # pragma: no cover - asserted empty
            errors_1.append(exc)

    t1 = threading.Thread(target=_run_older_1)
    t2 = threading.Thread(target=_run_newer_1)
    t1.start()
    t2.start()
    t1.join(timeout=5.0)
    t2.join(timeout=5.0)

    assert not errors_1
    assert overlap_detected is False
    assert results_1["older"][1] is True
    assert results_1["newer"][1] is True
    final_1 = EntitlementRepository(db).get_entitlement("user_race_1")
    assert final_1 is not None
    assert final_1.status == "refunded"
    assert final_1.last_event_id == "evt_race1_newer"

    # Scenario 2: Newer event arrives first and holds lock briefly while slower older event races right behind it.
    # Older event must never overwrite the newer refunded state.
    newer2_entered = threading.Event()
    release_older2 = threading.Barrier(2)

    def _gated_apply_2(
        current: LearnerEntitlement | None,
        event: PaymentWebhookEvent,
        *,
        expected_offer: OfferPlan | None,
        seen_event_ids: frozenset[str],
        now: datetime,
    ) -> tuple[LearnerEntitlement, bool]:
        if event.provider_event_id == "evt_race2_newer":
            newer2_entered.set()
            threading.Event().wait(timeout=0.05)
        return real_apply(current, event, expected_offer=expected_offer, seen_event_ids=seen_event_ids, now=now)

    monkeypatch.setattr(entitlement_repo_module, "apply_payment_event", _gated_apply_2)

    newer_evt_2 = _make_event(
        event_id="evt_race2_newer",
        event_type="payment_refunded",
        user_id="user_race_2",
        occurred_at=T0 + timedelta(minutes=10),
    )
    older_evt_2 = _make_event(
        event_id="evt_race2_older",
        event_type="payment_succeeded",
        user_id="user_race_2",
        occurred_at=T0 + timedelta(minutes=1),
    )
    errors_2: list[BaseException] = []
    results_2: dict[str, tuple[LearnerEntitlement, bool]] = {}

    def _run_newer_2() -> None:
        try:
            release_older2.wait(timeout=2.0)
            results_2["newer"] = EntitlementRepository(Database(dsn)).record_and_apply_event(
                newer_evt_2, expected_offer=FIXTURE_OFFER, now=T0 + timedelta(minutes=10)
            )
        except BaseException as exc:  # pragma: no cover - asserted empty
            errors_2.append(exc)

    def _run_older_2() -> None:
        try:
            release_older2.wait(timeout=2.0)
            assert newer2_entered.wait(timeout=2.0)
            results_2["older"] = EntitlementRepository(Database(dsn)).record_and_apply_event(
                older_evt_2, expected_offer=FIXTURE_OFFER, now=T0 + timedelta(minutes=11)
            )
        except BaseException as exc:  # pragma: no cover - asserted empty
            errors_2.append(exc)

    t3 = threading.Thread(target=_run_newer_2)
    t4 = threading.Thread(target=_run_older_2)
    t3.start()
    t4.start()
    t3.join(timeout=5.0)
    t4.join(timeout=5.0)

    assert not errors_2
    assert results_2["newer"][1] is True
    assert results_2["older"][1] is False
    assert results_2["older"][0].status == "refunded"
    final_2 = EntitlementRepository(db).get_entitlement("user_race_2")
    assert final_2 is not None
    assert final_2.status == "refunded"
    assert final_2.last_event_id == "evt_race2_newer"

    # Scenario 3: Concurrent duplicate delivery across 4 threads applies strictly once.
    monkeypatch.setattr(entitlement_repo_module, "apply_payment_event", real_apply)
    dup_barrier = threading.Barrier(4)
    dup_event = _make_event(
        event_id="evt_race_dup_1", event_type="payment_succeeded", user_id="user_race_dup", occurred_at=T0
    )
    dup_applied: list[bool] = []
    dup_errors: list[BaseException] = []
    dup_list_lock = threading.Lock()

    def _run_dup() -> None:
        try:
            dup_barrier.wait(timeout=2.0)
            _, applied = EntitlementRepository(Database(dsn)).record_and_apply_event(
                dup_event, expected_offer=FIXTURE_OFFER, now=T0
            )
            with dup_list_lock:
                dup_applied.append(applied)
        except BaseException as exc:  # pragma: no cover - asserted empty
            with dup_list_lock:
                dup_errors.append(exc)

    workers = [threading.Thread(target=_run_dup) for _ in range(4)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join(timeout=5.0)

    assert not dup_errors
    assert sorted(dup_applied) == [False, False, False, True]
    with db.transaction() as conn:
        count_row = conn.fetch_one(
            "SELECT COUNT(*) AS cnt FROM payment_events WHERE provider = ? AND provider_event_id = ?",
            (dup_event.provider, dup_event.provider_event_id),
        )
    assert count_row is not None and int(count_row["cnt"]) == 1
    dup_ent = EntitlementRepository(db).get_entitlement("user_race_dup")
    assert dup_ent is not None and dup_ent.status == "active"


# --- Fix 2: Cutover-gated legacy progress & refund/revocation enforcement regressions ---


def test_earliest_legacy_progress_at_spans_all_four_tables_and_cutover_env_parsing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("DIVERSIFIED_BILLING_CUTOVER_AT", raising=False)
    assert get_billing_cutover_at() is None
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", "   ")
    assert get_billing_cutover_at() is None
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", "2026-12-18T10:00:00Z")
    assert get_billing_cutover_at() == T0
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", "2026-12-18T05:00:00-05:00")
    assert get_billing_cutover_at() == T0

    db = Database(f"sqlite:///{tmp_path / 'earliest.db'}")
    apply_migrations(db)
    repo = EntitlementRepository(db)
    ensure_user(db, "user_mixed")
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)",
            ("track.1_accounting", 1, "Accounting", "How businesses report."),
        )
        conn.execute(
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, 1, ?, ?)",
            ("module.1_1", "track.1_accounting", "Intro", "Intro"),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, 1, ?, ?, ?)",
            ("session.1_1", "module.1_1", "track.1_accounting", "S1", "Sum", "lesson.1_1"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, 1)",
            ("concept.cash", "Cash", "Cash in bank.", "track.1_accounting"),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, 1, ?, ?, '[]')",
            ("beat.1_1", "session.1_1", "concept.cash", "Beat 1"),
        )
        # Non-UTC offset: 08:00-05:00 == 13:00 UTC (later than 10:00 UTC despite smaller local clock text).
        conn.execute(
            "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
            ("user_mixed", "track.1_accounting", "2026-12-18T08:00:00-05:00"),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
            ("user_mixed", "session.1_1", "beat.1_1", (T0 + timedelta(minutes=15)).isoformat()),
        )
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
            "VALUES (?, ?, ?, '[]', 1, ?)",
            ("asmt.mixed_1", "user_mixed", "session.1_1", (T0 + timedelta(minutes=20)).isoformat()),
        )
        conn.execute(
            "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at) "
            "VALUES (?, ?, ?, ?, 'submitted', ?)",
            ("att.mixed_1", "asmt.mixed_1", "user_mixed", "session.1_1", (T0 + timedelta(minutes=20)).isoformat()),
        )
        # session_completions.completed_at is the earliest UTC timestamp (T0 - 30m).
        conn.execute(
            "INSERT INTO session_completions (user_id, session_id, completion_kind, completed_at) "
            "VALUES (?, ?, 'test_passed', ?)",
            ("user_mixed", "session.1_1", (T0 - timedelta(minutes=30)).isoformat()),
        )

    assert repo.earliest_legacy_progress_at("user_mixed") == T0 - timedelta(minutes=30)
    assert repo.has_legacy_progress("user_mixed", before=T0) is True
    assert repo.has_legacy_progress("user_mixed", before=T0 - timedelta(minutes=30)) is False
    assert repo.has_legacy_progress("user_mixed", before=None) is False


def test_paid_progress_cannot_bypass_refund_or_revocation_and_cutover_gates_legacy_access(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cutover = T0
    before_cutover = cutover - timedelta(minutes=10)
    after_cutover = cutover + timedelta(minutes=5)

    # Pure domain checks: refunded/revoked ordinary learners NEVER bypass even with pre-cutover progress.
    terminal_cases: tuple[tuple[EntitlementStatus, str], ...] = (
        ("refunded", "entitlement_refunded"),
        ("revoked", "entitlement_revoked"),
    )
    for terminal_status, expected_reason in terminal_cases:
        terminal_ent = LearnerEntitlement(
            user_id="user_terminal", status=terminal_status, grandfathered=False, updated_at=after_cutover
        )
        decision = evaluate_course_access(
            terminal_ent,
            billing_enabled=True,
            has_legacy_progress=True,
            unlock_all_preference=True,
            legacy_progress_at=before_cutover,
            billing_cutover_at=cutover,
        )
        assert decision.allowed is False
        assert decision.reason == expected_reason
        assert decision.grandfathered is False

    # Post-cutover or equal-to-cutover or missing-cutover progress is denied for status="none".
    for progress_at, cutover_at in (
        (after_cutover, cutover),
        (cutover, cutover),
        (before_cutover, None),
        (None, cutover),
    ):
        denied = evaluate_course_access(
            None,
            billing_enabled=True,
            has_legacy_progress=True,
            unlock_all_preference=False,
            legacy_progress_at=progress_at,
            billing_cutover_at=cutover_at,
        )
        assert denied.allowed is False
        assert denied.reason == "purchase_required"
        assert denied.grandfathered is False

    # Pre-cutover progress with status="none" is allowed (even when has_legacy_progress defaults to False).
    allowed_legacy = evaluate_course_access(
        None,
        billing_enabled=True,
        legacy_progress_at=before_cutover,
        billing_cutover_at=cutover,
    )
    assert allowed_legacy.allowed is True
    assert allowed_legacy.reason == "legacy_progress"
    assert allowed_legacy.grandfathered is True

    # Explicitly grandfathered learner stays preserved regardless of cutover timestamps.
    explicit_gf = LearnerEntitlement(user_id="user_gf", status="none", grandfathered=True, updated_at=after_cutover)
    gf_decision = evaluate_course_access(
        explicit_gf,
        billing_enabled=True,
        has_legacy_progress=False,
        legacy_progress_at=None,
        billing_cutover_at=None,
    )
    assert gf_decision.allowed is True
    assert gf_decision.reason == "grandfathered"
    assert gf_decision.grandfathered is True

    # End-to-end API regressions with billing enabled and cutover set.
    bff_secret = "test-bff-cutover-secret"
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", bff_secret)
    monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "1")
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", cutover.isoformat())

    app = create_app(":memory:")
    assert app.state.entitlement_offers == {}
    repo: EntitlementRepository = app.state.entitlement_repo
    db: Database = app.state.db

    with db.transaction() as conn:
        beat_row = conn.fetch_one("SELECT beat_id, session_id FROM beats LIMIT 1")
        assert beat_row is not None
        beat_id = str(beat_row["beat_id"])
        session_id = str(beat_row["session_id"])

    def _record_learner_progress(user_id: str, stamp: datetime) -> None:
        ensure_user(db, user_id)
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
                (user_id, "track.1_accounting", stamp.isoformat()),
            )
            conn.execute(
                "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
                (user_id, session_id, beat_id, stamp.isoformat()),
            )
            conn.execute(
                "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
                "VALUES (?, ?, ?, '[]', 1, ?)",
                (f"asmt.{user_id}", user_id, session_id, stamp.isoformat()),
            )
            conn.execute(
                "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at) "
                "VALUES (?, ?, ?, ?, 'submitted', ?)",
                (f"att.{user_id}", f"asmt.{user_id}", user_id, session_id, stamp.isoformat()),
            )

    with TestClient(app) as client:
        # 1) Paid learner completes lessons after cutover, then gets refunded -> MUST be denied.
        refund_user = "user_paid_then_refunded"
        reconcile_payment_event(
            db=db,
            repo=repo,
            event=_make_event(
                event_id="evt_paid_ref_1",
                event_type="payment_succeeded",
                user_id=refund_user,
                occurred_at=cutover + timedelta(minutes=1),
            ),
            expected_offer=FIXTURE_OFFER,
            billing_enabled=True,
        )
        _record_learner_progress(refund_user, cutover + timedelta(minutes=2))
        refund_reconciled = reconcile_payment_event(
            db=db,
            repo=repo,
            event=_make_event(
                event_id="evt_paid_ref_2",
                event_type="payment_refunded",
                user_id=refund_user,
                occurred_at=cutover + timedelta(minutes=10),
            ),
            expected_offer=FIXTURE_OFFER,
            billing_enabled=True,
        )
        assert refund_reconciled.decision.allowed is False
        assert refund_reconciled.decision.reason == "entitlement_refunded"
        assert refund_reconciled.decision.grandfathered is False

        refund_me = client.get("/api/entitlements/me", headers=_bff_headers(refund_user, bff_secret))
        assert refund_me.status_code == 200
        assert refund_me.json()["decision"] == {
            "allowed": False,
            "reason": "entitlement_refunded",
            "billing_enabled": True,
            "status": "refunded",
            "grandfathered": False,
        }

        # 2) Paid learner completes lessons after cutover, then gets access_revoked -> MUST be denied.
        revoked_user = "user_paid_then_revoked"
        reconcile_payment_event(
            db=db,
            repo=repo,
            event=_make_event(
                event_id="evt_paid_rev_1",
                event_type="payment_succeeded",
                user_id=revoked_user,
                occurred_at=cutover + timedelta(minutes=1),
            ),
            expected_offer=FIXTURE_OFFER,
            billing_enabled=True,
        )
        _record_learner_progress(revoked_user, cutover + timedelta(minutes=2))
        revoked_reconciled = reconcile_payment_event(
            db=db,
            repo=repo,
            event=_make_event(
                event_id="evt_paid_rev_2",
                event_type="access_revoked",
                user_id=revoked_user,
                occurred_at=cutover + timedelta(minutes=10),
            ),
            expected_offer=FIXTURE_OFFER,
            billing_enabled=True,
        )
        assert revoked_reconciled.decision.allowed is False
        assert revoked_reconciled.decision.reason == "entitlement_revoked"
        assert revoked_reconciled.decision.grandfathered is False

        revoked_me = client.get("/api/entitlements/me", headers=_bff_headers(revoked_user, bff_secret))
        assert revoked_me.status_code == 200
        assert revoked_me.json()["decision"] == {
            "allowed": False,
            "reason": "entitlement_revoked",
            "billing_enabled": True,
            "status": "revoked",
            "grandfathered": False,
        }

        # 3) Pre-cutover legacy learner with status="none" -> allowed via legacy_progress.
        pre_user = "user_pre_cutover"
        ensure_user(db, pre_user)
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
                (pre_user, session_id, beat_id, before_cutover.isoformat()),
            )
        pre_me = client.get("/api/entitlements/me", headers=_bff_headers(pre_user, bff_secret))
        assert pre_me.status_code == 200
        assert pre_me.json()["decision"]["allowed"] is True
        assert pre_me.json()["decision"]["reason"] == "legacy_progress"
        assert pre_me.json()["decision"]["grandfathered"] is True

        # 4) Post-cutover progress with status="none" -> denied.
        post_user = "user_post_cutover"
        _record_learner_progress(post_user, after_cutover)
        post_me = client.get("/api/entitlements/me", headers=_bff_headers(post_user, bff_secret))
        assert post_me.status_code == 200
        assert post_me.json()["decision"]["allowed"] is False
        assert post_me.json()["decision"]["reason"] == "purchase_required"
        assert post_me.json()["decision"]["grandfathered"] is False

        # 5) Missing cutover env denies even pre-cutover dynamic progress, while explicit grandfathered stays allowed.
        gf_user = "user_explicit_gf"
        repo.upsert_entitlement(
            LearnerEntitlement(user_id=gf_user, status="none", grandfathered=True, updated_at=after_cutover)
        )
        monkeypatch.delenv("DIVERSIFIED_BILLING_CUTOVER_AT", raising=False)
        pre_no_cutover = client.get("/api/entitlements/me", headers=_bff_headers(pre_user, bff_secret))
        assert pre_no_cutover.json()["decision"]["allowed"] is False
        assert pre_no_cutover.json()["decision"]["reason"] == "purchase_required"

        gf_me = client.get("/api/entitlements/me", headers=_bff_headers(gf_user, bff_secret))
        assert gf_me.status_code == 200
        assert gf_me.json()["decision"]["allowed"] is True
        assert gf_me.json()["decision"]["reason"] == "grandfathered"
        assert gf_me.json()["decision"]["grandfathered"] is True

        # 6) Default disabled billing (DIVERSIFIED_BILLING_ENABLED=0) keeps access open and checkout closed (503).
        monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "0")
        disabled_me = client.get("/api/entitlements/me", headers=_bff_headers(refund_user, bff_secret))
        assert disabled_me.status_code == 200
        assert disabled_me.json()["decision"]["allowed"] is True
        assert disabled_me.json()["decision"]["reason"] == "billing_disabled"
        assert (
            client.post("/api/entitlements/checkout", headers=_bff_headers(refund_user, bff_secret)).status_code == 503
        )
    app.state.db.close()


# --- Review P1/P2 backend entitlement regressions ---


def test_terminal_status_ignores_checkout_created_and_repurchase_resets_granted_at(tmp_path: Path) -> None:
    cutover = T0
    before_cutover = cutover - timedelta(hours=1)
    t_paid = T0 + timedelta(minutes=1)
    t_term = T0 + timedelta(minutes=10)
    t_abandoned_chk = T0 + timedelta(minutes=20)
    t_repurchase = T0 + timedelta(minutes=30)

    terminal_events: tuple[tuple[PaymentEventType, EntitlementStatus], ...] = (
        ("payment_refunded", "refunded"),
        ("access_revoked", "revoked"),
    )
    for term_event_type, expected_status in terminal_events:
        paid = _make_event(event_id=f"evt_paid_{expected_status}", event_type="payment_succeeded", occurred_at=t_paid)
        active, applied = apply_payment_event(
            None, paid, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t_paid
        )
        assert applied is True
        assert active.granted_at == t_paid

        term_evt = _make_event(event_id=f"evt_term_{expected_status}", event_type=term_event_type, occurred_at=t_term)
        terminal, applied = apply_payment_event(
            active, term_evt, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t_term
        )
        assert applied is True
        assert terminal.status == expected_status
        assert terminal.granted_at == t_paid
        assert terminal.updated_at == t_term

        # Abandoned checkout_created after terminal status is ignored and never re-enables legacy_eligible.
        abandoned_chk = _make_event(
            event_id=f"evt_chk_{expected_status}", event_type="checkout_created", occurred_at=t_abandoned_chk
        )
        after_chk, applied = apply_payment_event(
            terminal, abandoned_chk, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t_abandoned_chk
        )
        assert applied is False
        assert after_chk == terminal
        assert after_chk.status == expected_status
        assert after_chk.updated_at == t_term
        assert after_chk.last_event_id == term_evt.provider_event_id

        denied = evaluate_course_access(
            after_chk,
            billing_enabled=True,
            legacy_progress_at=before_cutover,
            billing_cutover_at=cutover,
        )
        assert denied.allowed is False
        assert denied.grandfathered is False
        assert denied.status == expected_status

        # Subsequent genuine re-purchase resets granted_at cleanly to the new payment timestamp.
        repurchase = _make_event(
            event_id=f"evt_repurchase_{expected_status}", event_type="payment_succeeded", occurred_at=t_repurchase
        )
        reactivated, applied = apply_payment_event(
            after_chk, repurchase, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t_repurchase
        )
        assert applied is True
        assert reactivated.status == "active"
        assert reactivated.granted_at == t_repurchase
        assert reactivated.updated_at == t_repurchase

    # Verify full persisted lifecycle in SQLite as well.
    db = Database(f"sqlite:///{tmp_path / 'terminal_repurchase.db'}")
    apply_migrations(db)
    repo = EntitlementRepository(db)
    _, a1 = repo.record_and_apply_event(
        _make_event(event_id="db_paid_1", event_type="payment_succeeded", occurred_at=t_paid),
        expected_offer=FIXTURE_OFFER,
        now=t_paid,
    )
    _, a2 = repo.record_and_apply_event(
        _make_event(event_id="db_ref_1", event_type="payment_refunded", occurred_at=t_term),
        expected_offer=FIXTURE_OFFER,
        now=t_term,
    )
    after_db_chk, a3 = repo.record_and_apply_event(
        _make_event(event_id="db_chk_1", event_type="checkout_created", occurred_at=t_abandoned_chk),
        expected_offer=FIXTURE_OFFER,
        now=t_abandoned_chk,
    )
    assert (a1, a2, a3) == (True, True, False)
    assert after_db_chk.status == "refunded"
    assert after_db_chk.updated_at == t_term
    assert after_db_chk.last_event_id == "db_ref_1"

    repurchased_db, a4 = repo.record_and_apply_event(
        _make_event(event_id="db_paid_2", event_type="payment_succeeded", occurred_at=t_repurchase),
        expected_offer=FIXTURE_OFFER,
        now=t_repurchase,
    )
    assert a4 is True
    assert repurchased_db.status == "active"
    assert repurchased_db.granted_at == t_repurchase
    assert repurchased_db.updated_at == t_repurchase


def test_overlapping_checkout_created_never_drops_confirmed_payment_or_terminal_events(tmp_path: Path) -> None:
    t0 = T0
    t1 = T0 + timedelta(minutes=2)
    t2 = T0 + timedelta(minutes=5)

    # Case 1 (pure): checkout #1 at T0 -> overlapping checkout #2 at T2 (ignored) -> payment_succeeded at T1 (applied).
    chk1 = _make_event(event_id="evt_chk_1", event_type="checkout_created", occurred_at=t0)
    chk2 = _make_event(event_id="evt_chk_2", event_type="checkout_created", occurred_at=t2)
    paid1 = _make_event(event_id="evt_paid_1", event_type="payment_succeeded", occurred_at=t1)

    p1, applied = apply_payment_event(None, chk1, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t0)
    assert applied is True
    assert p1.status == "pending"
    assert p1.updated_at == t0

    p2, applied = apply_payment_event(p1, chk2, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2)
    assert applied is False
    assert p2 == p1
    assert p2.updated_at == t0

    active, applied = apply_payment_event(p2, paid1, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2)
    assert applied is True
    assert active.status == "active"
    assert active.granted_at == t1
    assert active.updated_at == t1

    # Case 2 (out-of-order): newer checkout_created at T2 arrives first, then payment_succeeded at T1 < T2 still applies.
    pending_t2, applied = apply_payment_event(
        None, chk2, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2
    )
    assert applied is True
    assert pending_t2.status == "pending"
    assert pending_t2.updated_at == t2

    active_ooo, applied = apply_payment_event(
        pending_t2, paid1, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2
    )
    assert applied is True
    assert active_ooo.status == "active"
    assert active_ooo.granted_at == t1
    assert active_ooo.updated_at == t1

    # Case 3 (terminal events from pending with T1 < T2 are never dropped either).
    for term_type, term_status in (
        ("payment_refunded", "refunded"),
        ("access_revoked", "revoked"),
        ("subscription_canceled", "revoked"),
    ):
        term_evt = _make_event(event_id=f"evt_{term_type}_t1", event_type=term_type, occurred_at=t1)
        term_ent, applied = apply_payment_event(
            pending_t2, term_evt, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2
        )
        assert applied is True
        assert term_ent.status == term_status
        assert term_ent.updated_at == t1

    # Stale payment_failed at T1 < T2 while pending at T2 remains ignored.
    stale_fail = _make_event(event_id="evt_stale_fail", event_type="payment_failed", occurred_at=t1)
    still_pending, applied = apply_payment_event(
        pending_t2, stale_fail, expected_offer=FIXTURE_OFFER, seen_event_ids=frozenset(), now=t2
    )
    assert applied is False
    assert still_pending == pending_t2

    # Case 4 (persisted SQLite): both sequential overlap and out-of-order overlap succeed in repository.
    db = Database(f"sqlite:///{tmp_path / 'overlap_checkout.db'}")
    apply_migrations(db)
    repo = EntitlementRepository(db)

    _, r1 = repo.record_and_apply_event(
        _make_event(event_id="repo_chk_a1", event_type="checkout_created", user_id="user_a", occurred_at=t0),
        expected_offer=FIXTURE_OFFER,
        now=t0,
    )
    mid_a, r2 = repo.record_and_apply_event(
        _make_event(event_id="repo_chk_a2", event_type="checkout_created", user_id="user_a", occurred_at=t2),
        expected_offer=FIXTURE_OFFER,
        now=t2,
    )
    final_a, r3 = repo.record_and_apply_event(
        _make_event(event_id="repo_paid_a1", event_type="payment_succeeded", user_id="user_a", occurred_at=t1),
        expected_offer=FIXTURE_OFFER,
        now=t2,
    )
    assert (r1, r2, r3) == (True, False, True)
    assert mid_a.updated_at == t0
    assert final_a.status == "active"
    assert final_a.granted_at == t1

    _, b1 = repo.record_and_apply_event(
        _make_event(event_id="repo_chk_b2", event_type="checkout_created", user_id="user_b", occurred_at=t2),
        expected_offer=FIXTURE_OFFER,
        now=t2,
    )
    final_b, b2 = repo.record_and_apply_event(
        _make_event(event_id="repo_paid_b1", event_type="payment_succeeded", user_id="user_b", occurred_at=t1),
        expected_offer=FIXTURE_OFFER,
        now=t2,
    )
    assert (b1, b2) == (True, True)
    assert final_b.status == "active"
    assert final_b.granted_at == t1
    assert final_b.updated_at == t1


def test_immutable_progress_tables_preserve_legacy_eligibility_after_post_cutover_resume(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bff_secret = "test-bff-immutable-legacy-secret"
    cutover = T0
    before_cutover = cutover - timedelta(minutes=25)
    after_cutover = cutover + timedelta(minutes=15)

    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", bff_secret)
    monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "1")
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", cutover.isoformat())

    app = create_app(":memory:")
    db: Database = app.state.db
    repo: EntitlementRepository = app.state.entitlement_repo

    with db.transaction() as conn:
        beat_row = conn.fetch_one("SELECT beat_id, session_id, concept_id FROM beats LIMIT 1")
        assert beat_row is not None
        beat_id = str(beat_row["beat_id"])
        session_id = str(beat_row["session_id"])
        concept_id = str(beat_row["concept_id"])

    # Three pre-cutover learners without any test attempts; each resumes post-cutover overwriting lesson_progress.
    legacy_users = ("user_turn_legacy", "user_mastery_legacy", "user_widget_legacy")
    for uid in (*legacy_users, "user_post_only"):
        ensure_user(db, uid)

    with db.transaction() as conn:
        for uid in (*legacy_users, "user_post_only"):
            conn.execute(
                "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
                (uid, "track.1_accounting", after_cutover.isoformat()),
            )
            conn.execute(
                "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
                (uid, session_id, beat_id, after_cutover.isoformat()),
            )

        # Immutable evidence #1: lesson_turns.created_at
        conn.execute(
            "INSERT INTO lesson_turns (turn_id, user_id, session_id, beat_id, turn_index, user_action, "
            "user_message, tutor_turn_json, created_at) VALUES (?, ?, ?, ?, 1, 'start', '', '{}', ?)",
            ("turn.legacy_1", "user_turn_legacy", session_id, beat_id, before_cutover.isoformat()),
        )
        # Immutable evidence #2: mastery_evidence.recorded_at
        conn.execute(
            "INSERT INTO mastery_evidence (evidence_id, user_id, concept_id, kind, from_level, to_level, "
            "source_id, summary, recorded_at) VALUES (?, ?, ?, 'lesson_ack', 'unseen', 'introduced', ?, 'ok', ?)",
            ("ev.legacy_1", "user_mastery_legacy", concept_id, beat_id, before_cutover.isoformat()),
        )
        # Immutable evidence #3: widget_events.recorded_at
        conn.execute(
            "INSERT INTO widget_events (event_id, user_id, session_id, beat_id, widget, control, "
            "output_snapshot_json, recorded_at) VALUES (?, ?, ?, ?, 'StatementExplorer', 'row', '{}', ?)",
            ("wev.legacy_1", "user_widget_legacy", session_id, beat_id, before_cutover.isoformat()),
        )
        # Post-cutover control turn.
        conn.execute(
            "INSERT INTO lesson_turns (turn_id, user_id, session_id, beat_id, turn_index, user_action, "
            "user_message, tutor_turn_json, created_at) VALUES (?, ?, ?, ?, 1, 'start', '', '{}', ?)",
            ("turn.post_1", "user_post_only", session_id, beat_id, after_cutover.isoformat()),
        )

    with TestClient(app) as client:
        for uid in legacy_users:
            assert repo.earliest_legacy_progress_at(uid) == before_cutover
            assert repo.has_legacy_progress(uid, before=cutover) is True
            resp = client.get("/api/entitlements/me", headers=_bff_headers(uid, bff_secret))
            assert resp.status_code == 200
            assert resp.json()["decision"] == {
                "allowed": True,
                "reason": "legacy_progress",
                "billing_enabled": True,
                "status": "none",
                "grandfathered": True,
            }

        post_resp = client.get("/api/entitlements/me", headers=_bff_headers("user_post_only", bff_secret))
        assert post_resp.status_code == 200
        assert post_resp.json()["decision"] == {
            "allowed": False,
            "reason": "purchase_required",
            "billing_enabled": True,
            "status": "none",
            "grandfathered": False,
        }
    app.state.db.close()


def test_reconcile_malformed_currency_returns_422_and_partial_refund_and_zero_revocation_succeed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bff_secret = "test-bff-currency-secret"
    webhook_secret = "test-webhook-currency-secret"
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", bff_secret)
    monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "1")
    monkeypatch.setenv("DIVERSIFIED_BILLING_WEBHOOK_SECRET", webhook_secret)
    monkeypatch.delenv("DIVERSIFIED_BILLING_CUTOVER_AT", raising=False)

    # Pure domain amount bounds: exact on checkout/payment, 0..expected on refund, >=0 on revoke/cancel.
    with pytest.raises(ValueError, match="Amount mismatch"):
        apply_payment_event(
            None,
            _make_event(event_id="evt_chk_bad_amt", event_type="checkout_created", amount_cents=500),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )
    with pytest.raises(ValueError, match="Amount mismatch"):
        apply_payment_event(
            None,
            _make_event(event_id="evt_ref_over", event_type="payment_refunded", amount_cents=1001),
            expected_offer=FIXTURE_OFFER,
            seen_event_ids=frozenset(),
            now=T0,
        )
    zero_ref, applied_zero_ref = apply_payment_event(
        LearnerEntitlement(user_id="user_alice", status="active", granted_at=T0, updated_at=T0),
        _make_event(
            event_id="evt_ref_zero",
            event_type="payment_refunded",
            amount_cents=0,
            occurred_at=T0 + timedelta(minutes=1),
        ),
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset(),
        now=T0 + timedelta(minutes=1),
    )
    assert applied_zero_ref is True
    assert zero_ref.status == "refunded"

    zero_cancel, applied_zero_cancel = apply_payment_event(
        LearnerEntitlement(user_id="user_alice", status="active", granted_at=T0, updated_at=T0),
        _make_event(
            event_id="evt_cancel_zero",
            event_type="subscription_canceled",
            amount_cents=0,
            occurred_at=T0 + timedelta(minutes=1),
        ),
        expected_offer=FIXTURE_OFFER,
        seen_event_ids=frozenset(),
        now=T0 + timedelta(minutes=1),
    )
    assert applied_zero_cancel is True
    assert zero_cancel.status == "revoked"

    app = create_app(":memory:")
    app.state.entitlement_offers = {FIXTURE_OFFER.offer_id: FIXTURE_OFFER}
    alice_headers = _bff_headers("user_alice", bff_secret)
    bob_headers = _bff_headers("user_bob", bff_secret)

    def _post_raw(client: TestClient, headers: dict[str, str], payload: dict[str, Any]) -> Any:
        raw = json.dumps(payload).encode()
        return client.post(
            "/api/entitlements/reconcile",
            content=raw,
            headers={
                **headers,
                "content-type": "application/json",
                "x-billing-signature": _sign_webhook(raw, webhook_secret),
            },
        )

    with TestClient(app) as client:
        # Malformed currency must return clean HTTP 422 JSON (never HTTP 500 from ValueError in ctx).
        bad_currency_resp = _post_raw(
            client,
            alice_headers,
            {
                "provider": "test_provider",
                "provider_event_id": "evt_bad_currency",
                "event_type": "payment_succeeded",
                "user_id": "user_alice",
                "offer_id": FIXTURE_OFFER.offer_id,
                "amount_cents": FIXTURE_OFFER.amount_cents,
                "currency": "US",
                "occurred_at": T0.isoformat(),
            },
        )
        assert bad_currency_resp.status_code == 422
        assert bad_currency_resp.headers["cache-control"] == "private, no-store"
        detail = bad_currency_resp.json()["detail"]
        assert isinstance(detail, list)
        assert any(err.get("loc") == ["currency"] for err in detail)
        assert all("ctx" not in err for err in detail)

        # Partial refund succeeds via reconcile endpoint.
        paid_alice = _make_event(event_id="evt_alice_paid", event_type="payment_succeeded", user_id="user_alice")
        assert _post_raw(client, alice_headers, json.loads(paid_alice.model_dump_json())).status_code == 200

        partial_refund = _make_event(
            event_id="evt_alice_partial_ref",
            event_type="payment_refunded",
            user_id="user_alice",
            amount_cents=250,
            occurred_at=T0 + timedelta(minutes=5),
        )
        partial_resp = _post_raw(client, alice_headers, json.loads(partial_refund.model_dump_json()))
        assert partial_resp.status_code == 200
        assert partial_resp.json()["applied"] is True
        assert partial_resp.json()["entitlement"]["status"] == "refunded"
        assert partial_resp.json()["decision"]["allowed"] is False
        assert partial_resp.json()["decision"]["reason"] == "entitlement_refunded"

        # Zero-amount revocation succeeds via reconcile endpoint.
        paid_bob = _make_event(event_id="evt_bob_paid", event_type="payment_succeeded", user_id="user_bob")
        assert _post_raw(client, bob_headers, json.loads(paid_bob.model_dump_json())).status_code == 200

        zero_revoke = _make_event(
            event_id="evt_bob_zero_revoke",
            event_type="access_revoked",
            user_id="user_bob",
            amount_cents=0,
            occurred_at=T0 + timedelta(minutes=5),
        )
        revoke_resp = _post_raw(client, bob_headers, json.loads(zero_revoke.model_dump_json()))
        assert revoke_resp.status_code == 200
        assert revoke_resp.json()["applied"] is True
        assert revoke_resp.json()["entitlement"]["status"] == "revoked"
        assert revoke_resp.json()["decision"]["allowed"] is False
        assert revoke_resp.json()["decision"]["reason"] == "entitlement_revoked"
    app.state.db.close()


def test_billing_disabled_short_circuits_malformed_cutover_and_skips_legacy_queries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DIVERSIFIED_BILLING_ENABLED", "0")
    monkeypatch.setenv("DIVERSIFIED_BILLING_CUTOVER_AT", "not-a-valid-iso-timestamp")
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.delenv("VERCEL_ENV", raising=False)

    app = create_app(":memory:")
    legacy_called = False

    def _forbid_legacy_query(user_id: str) -> datetime | None:
        nonlocal legacy_called
        legacy_called = True
        raise AssertionError(f"Unexpected legacy progress query for {user_id!r} while billing is disabled.")

    monkeypatch.setattr(app.state.entitlement_repo, "earliest_legacy_progress_at", _forbid_legacy_query)

    with TestClient(app) as client:
        resp = client.get("/api/entitlements/me")
        assert resp.status_code == 200
        assert resp.headers["cache-control"] == "private, no-store"
        assert resp.json()["decision"] == {
            "allowed": True,
            "reason": "billing_disabled",
            "billing_enabled": False,
            "status": "none",
            "grandfathered": False,
        }
    assert legacy_called is False
    app.state.db.close()


def test_concurrent_cross_learner_replay_on_insert_conflict_raises_value_error(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'conflict_replay.db'}")
    apply_migrations(db)
    ensure_user(db, "user_alice")
    ensure_user(db, "user_bob")
    ensure_user(db, "user_carol")

    # Simulate a concurrent cross-learner commit between initial SELECT and INSERT ... ON CONFLICT DO NOTHING.
    injected_for: set[str] = set()
    orig_transaction = db.transaction

    @contextmanager
    def _race_injecting_tx() -> Iterator[Connection]:
        with orig_transaction() as conn:
            orig_execute = conn.execute

            def _wrapped_execute(sql: str, params: Sequence[Any] = ()) -> Any:
                normalized = " ".join(sql.split())
                if normalized.startswith("INSERT INTO payment_events") and len(params) >= 5:
                    event_id = str(params[2])
                    if event_id == "evt_concurrent_cross" and event_id not in injected_for:
                        injected_for.add(event_id)
                        orig_execute(
                            "INSERT INTO payment_events ("
                            "event_row_id, provider, provider_event_id, event_type, user_id, offer_id, "
                            "amount_cents, currency, provider_reference, occurred_at, applied, recorded_at"
                            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
                            (
                                "pevt.alice_wins",
                                params[1],
                                event_id,
                                params[3],
                                "user_alice",
                                params[5],
                                params[6],
                                params[7],
                                params[8],
                                params[9],
                                params[11],
                            ),
                        )
                    elif event_id == "evt_concurrent_same" and event_id not in injected_for:
                        injected_for.add(event_id)
                        orig_execute(
                            "INSERT INTO payment_events ("
                            "event_row_id, provider, provider_event_id, event_type, user_id, offer_id, "
                            "amount_cents, currency, provider_reference, occurred_at, applied, recorded_at"
                            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
                            (
                                "pevt.carol_wins",
                                params[1],
                                event_id,
                                params[3],
                                "user_carol",
                                params[5],
                                params[6],
                                params[7],
                                params[8],
                                params[9],
                                params[11],
                            ),
                        )
                return orig_execute(sql, params)

            conn.execute = _wrapped_execute  # type: ignore[method-assign]
            yield conn

    db.transaction = _race_injecting_tx  # type: ignore[method-assign]
    repo = EntitlementRepository(db)

    bob_cross_event = _make_event(
        event_id="evt_concurrent_cross", event_type="payment_succeeded", user_id="user_bob", occurred_at=T0
    )
    with pytest.raises(ValueError, match="different learner"):
        repo.record_and_apply_event(bob_cross_event, expected_offer=FIXTURE_OFFER, now=T0)
    assert repo.get_entitlement("user_bob") is None

    # Same-learner INSERT conflict returns applied=False cleanly without raising.
    carol_same_event = _make_event(
        event_id="evt_concurrent_same", event_type="payment_succeeded", user_id="user_carol", occurred_at=T0
    )
    carol_ent, carol_applied = repo.record_and_apply_event(carol_same_event, expected_offer=FIXTURE_OFFER, now=T0)
    assert carol_applied is False
    assert carol_ent.user_id == "user_carol"
