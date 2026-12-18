"""Deterministic unit, persistence, migration, and API tests for server-side purchase entitlements."""

from __future__ import annotations

import hmac
import json
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.entitlements import is_billing_enabled, reconcile_payment_event
from core.domain import (
    LearnerEntitlement,
    OfferPlan,
    PaymentEventType,
    PaymentWebhookEvent,
    apply_payment_event,
    evaluate_course_access,
)
from persistence.db import Database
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

    legacy_decision = evaluate_course_access(
        None, billing_enabled=True, has_legacy_progress=True, unlock_all_preference=False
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
            ("pevt.1", "stripe", "evt_dup", "payment_succeeded", "user_alice", "offer.1", 1000, "USD", T0.isoformat(), T0.isoformat()),
        )
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO payment_events (event_row_id, provider, provider_event_id, event_type, user_id, "
                "offer_id, amount_cents, currency, occurred_at, applied, recorded_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
                ("pevt.2", "stripe", "evt_dup", "payment_succeeded", "user_alice", "offer.1", 1000, "USD", T0.isoformat(), T0.isoformat()),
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

    # Legacy progress grandfathering is strictly per-learner across enrollments, lesson_progress, and attempts.
    assert repo.has_legacy_progress("user_alice") is False
    assert repo.has_legacy_progress("user_bob") is False
    assert repo.has_legacy_progress("user_carol") is False
    ensure_user(db, "user_bob")
    ensure_user(db, "user_carol")
    ensure_user(db, "user_dave")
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
    assert repo.has_legacy_progress("user_bob") is True
    assert repo.has_legacy_progress("user_carol") is True
    assert repo.has_legacy_progress("user_dave") is True
    assert repo.has_legacy_progress("user_alice") is False


# --- FastAPI endpoint tests ---


def test_api_entitlements_default_flag_off_keeps_access_open_and_checkout_closed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("DIVERSIFIED_BILLING_ENABLED", raising=False)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    assert is_billing_enabled() is False

    app = create_app(":memory:")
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

        # Existing learner with prior enrollment is grandfathered even without purchase.
        ensure_user(app.state.db, "user_legacy")
        with app.state.db.transaction() as conn:
            conn.execute(
                "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
                ("user_legacy", "track.1_accounting", T0.isoformat()),
            )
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
