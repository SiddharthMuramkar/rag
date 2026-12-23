"""Wave-1 security & audit hardening regression tests (B3, H1, H2, H6)."""

from __future__ import annotations

import asyncio
import sqlite3
from datetime import UTC, datetime
from typing import Any

import pytest

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.adapters.redaction import redact_provider_error
from agent.ports import ModelExecutionError, ModelRoutingConfig, ModelSiteConfig
from core.domain import DecisionBrief, EvidencePill, LabVerdict
from core.finance import compute_lease_capitalization, compute_rd_capitalization, discount_cash_flows, price_bond
from core.loader import load_curriculum
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.model_calls import list_model_calls
from persistence.seed import ensure_user, seed_baseline_rows


def _seeded_db() -> Database:
    db = Database(":memory:")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    return db


def _sample_brief(brief_id: str, user_id: str, *, falsifier: str = "OCF falls below NI") -> DecisionBrief:
    now = datetime.now(UTC)
    return DecisionBrief(
        brief_id=brief_id,
        user_id=user_id,
        lab_id="lab.1_1",
        class_number=1,
        ticker="COST",
        peer_ticker="CMG",
        verdict=LabVerdict(primary_call="cash_backed_durable"),
        evidence_pills=[
            EvidencePill(
                label="FCF / NI",
                computed_path="/computed/fcf_to_ni_pct",
                formatted_value="101.7%",
            ),
            EvidencePill(
                label="All-In Coverage",
                computed_path="/computed/all_in_coverage",
                formatted_value="51.53x",
            ),
        ],
        falsifier=falsifier,
        trap_outcomes=[],
        revision_count=0,
        created_at=now,
        updated_at=now,
    )


# ---------------------------------------------------------------------------
# B3: No finance sum can be made to run on and on, or to end in infinity
# ---------------------------------------------------------------------------


def test_b3_core_finance_rejects_non_finite_and_extreme_bounds() -> None:
    with pytest.raises(ValueError, match="finite"):
        discount_cash_flows([float("nan")], 8.0)
    with pytest.raises(ValueError, match="finite"):
        discount_cash_flows([100.0], float("inf"))
    with pytest.raises(OverflowError):
        discount_cash_flows([1e300], -99.9999999)
    with pytest.raises(ValueError, match="100"):
        price_bond(face_value=1000.0, coupon_rate_pct=5.0, yield_pct=5.0, maturity_years=101)
    with pytest.raises(ValueError, match="50"):
        compute_lease_capitalization([0.0001], pre_tax_cost_of_debt_pct=5.0, thereafter_commitment=1e9)
    with pytest.raises(ValueError, match="50"):
        compute_rd_capitalization(100.0, [50.0], amort_life=51)
    with pytest.raises(ValueError, match="100"):
        compute_rd_capitalization(100.0, [10.0] * 105, amort_life=5)


# ---------------------------------------------------------------------------
# H1: Cross-user IDOR protection in LabRepository
# ---------------------------------------------------------------------------


def test_h1_lab_repo_blocks_cross_user_brief_overwrite_and_completion() -> None:
    db = _seeded_db()
    try:
        repo = LabRepository(db)
        ensure_user(db, "alice")
        ensure_user(db, "bob")

        alice_brief = _sample_brief("brief.shared_idor", "alice", falsifier="Alice original falsifier")
        repo.save_decision_brief(alice_brief)

        # Bob trying to overwrite Alice's brief_id MUST raise PermissionError and leave Alice's brief untouched.
        bob_forged = _sample_brief("brief.shared_idor", "bob", falsifier="Bob hijack")
        with pytest.raises(PermissionError):
            repo.save_decision_brief(bob_forged)

        alice_briefs = repo.list_decision_briefs(user_id="alice")
        assert len(alice_briefs) == 1
        assert alice_briefs[0].falsifier == "Alice original falsifier"
        assert repo.list_decision_briefs(user_id="bob") == []

        # Bob trying to record lab completion citing Alice's brief_id MUST raise PermissionError.
        with pytest.raises(PermissionError):
            repo.record_lab_completion(user_id="bob", lab_id="lab.1_1", brief_id="brief.shared_idor")
        assert repo.list_completed_lab_ids(user_id="bob") == set()

        # Unknown brief_id MUST also raise PermissionError.
        with pytest.raises(PermissionError):
            repo.record_lab_completion(user_id="alice", lab_id="lab.1_1", brief_id="brief.does_not_exist")

        # Alice updating her own brief and completing with her own brief works cleanly.
        repo.save_decision_brief(alice_brief.model_copy(update={"falsifier": "Alice revised", "revision_count": 1}))
        repo.record_lab_completion(user_id="alice", lab_id="lab.1_1", brief_id="brief.shared_idor")
        assert repo.list_completed_lab_ids(user_id="alice") == {"lab.1_1"}
    finally:
        db.close()


# ---------------------------------------------------------------------------
# H2: Scoped MisconceptionRepository single-ID methods + dedup unique index
# ---------------------------------------------------------------------------


def test_h2_misconception_repo_user_scoping_and_active_dedup_uniqueness() -> None:
    db = _seeded_db()
    try:
        repo = MisconceptionRepository(db)
        ensure_user(db, "alice")
        ensure_user(db, "bob")

        now = datetime.now(UTC)
        saved = repo.record_misconception(
            user_id="alice",
            concept_id="concept.cash_flows_vs_earnings",
            source_kind="lesson_check",
            source_id="chk.accrual_1",
            summary="Confused accrual revenue with cash collected",
            recorded_at=now,
        )

        # Cross-user read / review / resolve / transition must be denied and leave Alice's record active.
        assert repo.get_misconception(saved.misconception_id, user_id="bob") is None
        with pytest.raises(KeyError):
            repo.mark_reviewed(saved.misconception_id, user_id="bob")
        with pytest.raises(KeyError):
            repo.mark_resolved(saved.misconception_id, user_id="bob")
        with pytest.raises(KeyError):
            repo.transition_state(saved.misconception_id, user_id="bob", to_state="reviewed")

        still_active = repo.get_misconception(saved.misconception_id, user_id="alice")
        assert still_active is not None and still_active.state == "active"

        # Repeated active recording deduplicates idempotently to 1 active row.
        dup = repo.record_misconception(
            user_id="alice",
            concept_id="concept.cash_flows_vs_earnings",
            source_kind="lesson_check",
            source_id="chk.accrual_1",
            summary="Updated summary",
            recorded_at=now,
        )
        assert dup.misconception_id == saved.misconception_id
        assert len(repo.list_misconceptions(user_id="alice", states=("active",))) == 1

        # Partial unique index prevents raw duplicate open rows at the SQL layer too.
        with pytest.raises(sqlite3.IntegrityError), db.transaction() as conn:
            conn.execute(
                "INSERT INTO misconception_ledger ("
                "misconception_id, user_id, concept_id, source_kind, source_id, "
                "summary, state, created_at, updated_at, resolved_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "misc.alice_raw_dup",
                    "alice",
                    "concept.cash_flows_vs_earnings",
                    "lesson_check",
                    "chk.accrual_1",
                    "Raw duplicate",
                    "active",
                    now.isoformat(),
                    now.isoformat(),
                    None,
                ),
            )
    finally:
        db.close()


# ---------------------------------------------------------------------------
# H6: Async SSE DB telemetry offload & redacted provider errors
# ---------------------------------------------------------------------------


def test_h6_redact_provider_error_scrubs_secrets_and_bounds_length() -> None:
    raw = (
        "HTTPStatusError: Authorization: Bearer eyJsecret.jwt.token "
        "sk-live-secret123456 sk-ant-api03-abcdef1234 "
        "api_key=super_secret_key x-api-key: another-secret "
        "postgres://admin:topsecret@db.internal/prod " + ("A" * 1500)
    )
    redacted = redact_provider_error(raw, max_chars=400)
    assert len(redacted) == 400
    assert redacted.endswith("...")
    for leaked in (
        "eyJsecret.jwt.token",
        "sk-live-secret123456",
        "sk-ant-api03-abcdef1234",
        "super_secret_key",
        "another-secret",
        "topsecret",
    ):
        assert leaked not in redacted
    assert "[REDACTED]" in redacted


@pytest.mark.anyio
async def test_h6_streaming_adapter_offloads_db_writes_and_redacts_provider_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from pydantic_ai import Agent

    import agent.adapters.pydantic_ai_adapter as adapter_mod

    db = _seeded_db()
    to_thread_calls: list[str] = []
    real_to_thread = asyncio.to_thread

    async def spy_to_thread(func: Any, /, *args: Any, **kwargs: Any) -> Any:
        to_thread_calls.append(getattr(func, "__name__", str(func)))
        return await real_to_thread(func, *args, **kwargs)

    async def failing_stream(**_kwargs: Any) -> Any:
        if False:
            yield  # pragma: no cover
        raise RuntimeError("Upstream 401 Authorization: Bearer secret_bearer_999 key=sk-ant-secret999")

    monkeypatch.setattr(adapter_mod.asyncio, "to_thread", spy_to_thread)
    monkeypatch.setattr(adapter_mod, "stream_agent_events", failing_stream)
    monkeypatch.setattr(adapter_mod, "_construct_provider_model", lambda *_a, **_kw: "test-model")

    try:
        offline = ModelSiteConfig(provider="offline", model_id="offline/tutor")
        adapter = PydanticAIModelAdapter(
            config=ModelRoutingConfig(tutor=offline, tutor_deep=offline),
            db=db,
        )
        dummy_agent: Agent[None, str] = Agent(None, output_type=str)
        with pytest.raises(ModelExecutionError) as exc_info:
            async for _ in adapter.run_structured_stream(
                agent=dummy_agent,
                user_prompt="hi",
                deps=None,
                call_site="tutor",
                prompt_version="classroom_tutor",
                session_id="session.1_00_preview",
            ):
                pass

        assert "_persist_record" in to_thread_calls
        assert "secret_bearer_999" not in str(exc_info.value)
        assert "sk-ant-secret999" not in str(exc_info.value)
        assert exc_info.value.call_record.error is not None
        assert "secret_bearer_999" not in exc_info.value.call_record.error
        assert "sk-ant-secret999" not in exc_info.value.call_record.error
        assert "[REDACTED]" in exc_info.value.call_record.error

        stored = list_model_calls(db, session_id="session.1_00_preview")
        assert len(stored) == 1
        assert stored[0].error is not None
        assert "secret_bearer_999" not in stored[0].error
        assert "sk-ant-secret999" not in stored[0].error
    finally:
        db.close()
