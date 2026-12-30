"""TDD tests for /dev/traces operational telemetry gate aggregation (§10, §12)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.dev_telemetry import summarize_model_calls
from core.domain import ModelCallRecord
from persistence.model_calls import record_model_call


def _call(
    call_id: str,
    *,
    call_site: str = "tutor",
    prompt_version: str = "tutor_v4",
    model_id: str = "DeepSeek-V4.1-Flash-ultra",
    session_id: str | None = "session.1_00_preview",
    ttft_ms: int | None = 500,
    latency_ms: int = 1200,
    input_tokens: int = 1000,
    cached_input_tokens: int = 900,
    output_tokens: int = 120,
    first_attempt_valid: bool = True,
    fallback_used: bool = False,
    error: str | None = None,
    offset_s: int = 0,
) -> ModelCallRecord:
    base = datetime(2026, 12, 19, 10, 0, 0, tzinfo=UTC)
    return ModelCallRecord(
        call_id=call_id,
        call_site=call_site,
        provider="lithosai",
        model_id=model_id,
        prompt_version=prompt_version,
        reasoning_effort="low" if call_site == "tutor_deep" else "none",
        input_tokens=input_tokens,
        cached_input_tokens=cached_input_tokens,
        output_tokens=output_tokens,
        ttft_ms=ttft_ms,
        latency_ms=latency_ms,
        first_attempt_valid=first_attempt_valid,
        fallback_used=fallback_used,
        error=error,
        session_id=session_id,
        created_at=base + timedelta(seconds=offset_s),
    )


def test_summarize_per_call_site_p50_p90_and_turn2plus_cache_hit() -> None:
    """Computes per-call_site p50/p90 TTFT, p90 total, and Turn-2+ cache hit rate excluding Turn 1."""
    # Pass out of chronological order (newest-first like list_model_calls) to prove chronological sorting.
    sid = "session.1_00_preview"
    calls = [
        _call(
            "m.s1_t3",
            call_site="tutor",
            session_id=sid,
            ttft_ms=1100,
            latency_ms=2600,
            cached_input_tokens=900,
            offset_s=20,
        ),
        _call(
            "m.s1_t2",
            call_site="tutor",
            session_id=sid,
            ttft_ms=800,
            latency_ms=2100,
            cached_input_tokens=860,
            offset_s=10,
        ),
        # Turn 1 has 0% cached tokens — MUST be excluded from Turn-2+ cache hit!
        _call(
            "m.s1_t1",
            call_site="tutor",
            session_id=sid,
            ttft_ms=600,
            latency_ms=1800,
            cached_input_tokens=0,
            offset_s=0,
        ),
        # Escalated call on s1 (Turn 4) — passes <=10000ms TTFT, <=20000ms total, 90% cached.
        _call(
            "m.s1_t4_deep",
            call_site="tutor_deep",
            session_id=sid,
            ttft_ms=2400,
            latency_ms=6200,
            cached_input_tokens=900,
            offset_s=30,
        ),
        # Non-tutor call_site should appear in by_call_site without skewing Turn-2+ tutor prefix cache.
        _call(
            "m.grade_1",
            call_site="check_grading",
            session_id=sid,
            ttft_ms=350,
            latency_ms=700,
            input_tokens=400,
            cached_input_tokens=0,
            offset_s=35,
        ),
    ]

    summary = summarize_model_calls(calls)

    assert summary.total_calls == 5
    assert summary.turn2plus_sample_count == 3  # s1_t2, s1_t3, s1_t4_deep (s1_t1 excluded)
    assert summary.turn2plus_input_tokens == 3000
    assert summary.turn2plus_cached_input_tokens == 2660
    assert summary.turn2plus_cache_hit_rate == pytest.approx(2660 / 3000, abs=0.001)
    assert summary.reset_count == 0
    assert summary.reset_rate == 0.0
    assert summary.usage_limit_breach_count == 0
    assert summary.unlogged_fallback_count == 0
    assert summary.gates_status == "pass"
    assert summary.gates_passed is True

    by_site = {item.call_site: item for item in summary.by_call_site}
    assert set(by_site) == {"tutor", "tutor_deep", "check_grading"}
    assert by_site["tutor"].total_calls == 3
    assert by_site["tutor"].p50_ttft_ms == 800
    assert by_site["tutor"].p90_ttft_ms == 1100
    assert by_site["tutor"].p90_latency_ms == 2600
    assert by_site["tutor_deep"].p90_ttft_ms == 2400
    assert by_site["tutor_deep"].p90_latency_ms == 6200
    assert by_site["check_grading"].total_calls == 1

    checks = {c.gate_id: c for c in summary.gate_checks}
    assert len(checks) == 9
    assert checks["routine_p50_ttft"].status == "pass"
    assert checks["routine_p90_ttft"].status == "pass"
    assert checks["routine_p90_latency"].status == "pass"
    assert checks["escalated_p90_ttft"].status == "pass"
    assert checks["escalated_p90_latency"].status == "pass"
    assert checks["turn2plus_cache_hit"].status == "pass"
    assert checks["reset_rate"].status == "pass"
    assert checks["usage_limit_breaches"].status == "pass"
    assert checks["unlogged_fallbacks"].status == "pass"


def test_summarize_detects_sla_breaches_reset_rate_and_usage_limits() -> None:
    """Flags every §10 SLA breach cleanly as status='fail' and gates_passed=False."""
    sid = "session.1_02_income_statements"
    calls = [
        _call(
            "m.1", call_site="tutor", session_id=sid, ttft_ms=1300, latency_ms=2000, cached_input_tokens=0, offset_s=0
        ),
        _call(
            "m.2",
            call_site="tutor",
            session_id=sid,
            ttft_ms=2500,
            latency_ms=5100,
            cached_input_tokens=600,
            first_attempt_valid=False,
            fallback_used=True,
            offset_s=10,
        ),
        _call(
            "m.3",
            call_site="tutor_deep",
            session_id=sid,
            ttft_ms=10300,
            latency_ms=21500,
            cached_input_tokens=500,
            error="UsageLimitExceeded: request_limit of 6 reached",
            offset_s=20,
        ),
    ]

    summary = summarize_model_calls(calls)

    assert summary.gates_status == "fail"
    assert summary.gates_passed is False
    assert summary.fallback_count == 1
    assert summary.reset_count == 1
    assert summary.reset_rate == pytest.approx(1 / 3, abs=0.001)
    assert summary.usage_limit_breach_count == 1
    assert summary.turn2plus_cache_hit_rate == pytest.approx(1100 / 2000, abs=0.001)

    checks = {c.gate_id: c for c in summary.gate_checks}
    assert checks["routine_p50_ttft"].status == "fail"
    assert checks["routine_p90_ttft"].status == "fail"
    assert checks["routine_p90_latency"].status == "fail"
    assert checks["escalated_p90_ttft"].status == "fail"
    assert checks["escalated_p90_latency"].status == "fail"
    assert checks["turn2plus_cache_hit"].status == "fail"
    assert checks["reset_rate"].status == "fail"
    assert checks["usage_limit_breaches"].status == "fail"


def test_summarize_empty_calls_returns_pending_not_false_pass() -> None:
    """Empty model_calls returns pending status rather than falsely marking operational gates passed."""
    summary = summarize_model_calls([])

    assert summary.total_calls == 0
    assert summary.gates_status == "pending"
    assert summary.gates_passed is False
    assert summary.turn2plus_cache_hit_rate is None
    assert summary.by_call_site == []
    assert all(c.status == "insufficient_data" for c in summary.gate_checks)


def test_summarize_without_tutor_deep_stays_pending() -> None:
    """Passing routine gates alone remain pending until escalated tutor_deep samples exist."""
    sid = "session.1_00_preview"
    calls = [
        _call(
            "m.r1", call_site="tutor", session_id=sid, ttft_ms=500, latency_ms=1400, cached_input_tokens=0, offset_s=0
        ),
        _call(
            "m.r2", call_site="tutor", session_id=sid, ttft_ms=700, latency_ms=1800, cached_input_tokens=920, offset_s=5
        ),
    ]

    summary = summarize_model_calls(calls)

    assert summary.gates_status == "pending"
    assert summary.gates_passed is False
    checks = {c.gate_id: c for c in summary.gate_checks}
    assert checks["routine_p50_ttft"].status == "pass"
    assert checks["turn2plus_cache_hit"].status == "pass"
    assert checks["escalated_p90_ttft"].status == "insufficient_data"
    assert checks["escalated_p90_latency"].status == "insufficient_data"
    assert checks["unlogged_fallbacks"].status == "pass"


def test_summarize_detects_unlogged_fallback_excluding_offline_and_logged() -> None:
    """Flags non-offline model_id mismatches with fallback_used=False as unlogged fallbacks."""
    sid = "session.1_00_preview"
    expected = {"tutor": "DeepSeek-V4.1-Flash-ultra", "tutor_deep": "DeepSeek-V4.1-Flash-ultra"}
    calls = [
        _call("m.ok1", session_id=sid, ttft_ms=500, latency_ms=1400, cached_input_tokens=0, offset_s=0),
        # Unlogged fallback: non-offline provider, fallback_used=False, wrong model_id
        _call(
            "m.unlogged",
            session_id=sid,
            ttft_ms=700,
            latency_ms=1800,
            cached_input_tokens=900,
            fallback_used=False,
            offset_s=5,
        ).model_copy(update={"model_id": "gpt-4o-mini"}),
        # Logged fallback must NOT count as unlogged
        _call(
            "m.logged",
            call_site="tutor_deep",
            session_id=sid,
            ttft_ms=2000,
            latency_ms=5000,
            cached_input_tokens=900,
            fallback_used=True,
            offset_s=10,
        ).model_copy(update={"model_id": "gpt-4o-mini"}),
        # Offline provider must NOT count as unlogged
        _call(
            "m.offline",
            session_id=sid,
            ttft_ms=10,
            latency_ms=20,
            cached_input_tokens=900,
            fallback_used=False,
            offset_s=15,
        ).model_copy(update={"provider": "offline", "model_id": "offline/diversified-tutor-v2"}),
    ]

    summary = summarize_model_calls(calls, expected_primary_by_site=expected)

    assert summary.unlogged_fallback_count == 1
    assert summary.fallback_count == 1
    assert summary.gates_status == "fail"
    assert summary.gates_passed is False
    checks = {c.gate_id: c for c in summary.gate_checks}
    assert checks["unlogged_fallbacks"].status == "fail"
    assert checks["unlogged_fallbacks"].actual_display == "1"


def test_dev_calls_and_session_trace_api_expose_operational_gates() -> None:
    """GET /api/dev/calls returns the operational telemetry gates, and a lesson's trace lists the same calls."""
    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        record_model_call(
            app.state.db,
            _call("m.api1", session_id=sid, ttft_ms=500, latency_ms=1400, cached_input_tokens=0, offset_s=0),
        )
        record_model_call(
            app.state.db,
            _call("m.api2", session_id=sid, ttft_ms=700, latency_ms=1900, cached_input_tokens=910, offset_s=5),
        )
        record_model_call(
            app.state.db,
            _call(
                "m.api3",
                call_site="tutor_deep",
                session_id=sid,
                ttft_ms=1900,
                latency_ms=5100,
                cached_input_tokens=900,
                offset_s=10,
            ),
        )

        with TestClient(app) as client:
            calls_res = client.get(f"/api/dev/calls?session_id={sid}&limit=200")
            assert calls_res.status_code == 200
            calls_summary = calls_res.json()["summary"]

            trace_res = client.get(f"/api/dev/sessions/{sid}/trace")
            assert trace_res.status_code == 200
            traced = [event["ref_id"] for event in trace_res.json()["timeline"] if event["kind"] == "model_call"]

            assert traced == ["m.api1", "m.api2", "m.api3"]
            assert calls_summary["gates_status"] == "pass"
            assert calls_summary["gates_passed"] is True
            assert calls_summary["turn2plus_sample_count"] == 2
            assert calls_summary["turn2plus_cache_hit_rate"] == pytest.approx(0.905, abs=0.001)
            assert len(calls_summary["by_call_site"]) == 2
            assert len(calls_summary["gate_checks"]) == 9
            assert calls_summary["unlogged_fallback_count"] == 0
    finally:
        app.state.db.close()


def test_dev_calls_wires_expected_primary_models_from_config() -> None:
    """GET /api/dev/calls compares non-offline rows against configured ModelRoutingConfig primary IDs."""
    from types import SimpleNamespace

    from agent.routing import ModelRoutingConfig, ModelSiteConfig

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        app.state.model_port = SimpleNamespace(
            config=ModelRoutingConfig(
                tutor=ModelSiteConfig(provider="lithos", model_id="DeepSeek-V4.1-Flash-ultra"),
                tutor_deep=ModelSiteConfig(provider="lithos", model_id="DeepSeek-V4.1-Flash-ultra"),
            )
        )
        record_model_call(
            app.state.db,
            _call(
                "m.mismatch", session_id=sid, ttft_ms=500, latency_ms=1400, cached_input_tokens=0, offset_s=0
            ).model_copy(update={"model_id": "unexpected-model"}),
        )
        with TestClient(app) as client:
            res = client.get(f"/api/dev/calls?session_id={sid}&limit=200")
            assert res.status_code == 200
            summary = res.json()["summary"]
            assert summary["unlogged_fallback_count"] == 1
            assert summary["gates_status"] == "fail"
            checks = {c["gate_id"]: c for c in summary["gate_checks"]}
            assert checks["unlogged_fallbacks"]["status"] == "fail"
    finally:
        app.state.db.close()


def test_turn2plus_cache_groups_by_session_and_prompt_version() -> None:
    """Turn 1 of breakdown_v1 is excluded from Turn-2+ cache stats even after routine turns in the same session."""
    sid = "session.1_00_preview"
    calls = [
        _call("m.r1", prompt_version="tutor_v4", session_id=sid, cached_input_tokens=0, offset_s=0),
        _call("m.r2", prompt_version="tutor_v4", session_id=sid, cached_input_tokens=900, offset_s=10),
        # First breakdown_v1 call in this session has 0% cache hit -> MUST NOT penalize Turn-2+ cache stats!
        _call("m.b1", prompt_version="breakdown_v1", session_id=sid, cached_input_tokens=0, offset_s=20),
        _call("m.b2", prompt_version="breakdown_v1", session_id=sid, cached_input_tokens=920, offset_s=30),
    ]
    summary = summarize_model_calls(calls)
    assert summary.turn2plus_sample_count == 2  # m.r2 and m.b2 only
    assert summary.turn2plus_cached_input_tokens == 1820
    assert summary.turn2plus_cache_hit_rate == pytest.approx(0.91, abs=0.001)


def test_summarize_breakdown_metrics_and_isolated_gates() -> None:
    """Breakdown metrics and 4 SLA gates stay isolated from routine gate_checks."""
    sid = "session.1_00_preview"
    routine_only = [
        _call(
            "m.r1",
            prompt_version="tutor_v4",
            session_id=sid,
            ttft_ms=500,
            latency_ms=1200,
            cached_input_tokens=0,
            offset_s=0,
        ),
        _call(
            "m.r2",
            prompt_version="tutor_v4",
            session_id=sid,
            ttft_ms=600,
            latency_ms=1400,
            cached_input_tokens=900,
            offset_s=10,
        ),
        _call(
            "m.rd",
            call_site="tutor_deep",
            prompt_version="tutor_v4",
            session_id=sid,
            ttft_ms=2000,
            latency_ms=5000,
            cached_input_tokens=900,
            offset_s=20,
        ),
    ]
    assert summarize_model_calls(routine_only).breakdown is None

    # Passing breakdown calls (Flash + Kimi) must not pollute routine p50/p90 TTFT or reset rate.
    bd_pass = [
        _call(
            "m.b1",
            call_site="tutor",
            prompt_version="breakdown_v1",
            session_id=sid,
            ttft_ms=1300,
            latency_ms=3200,
            input_tokens=2000,
            cached_input_tokens=0,
            output_tokens=500,
            offset_s=30,
        ),
        _call(
            "m.b2",
            call_site="tutor",
            prompt_version="breakdown_v1",
            session_id=sid,
            ttft_ms=1100,
            latency_ms=3600,
            input_tokens=2000,
            cached_input_tokens=1800,
            output_tokens=500,
            offset_s=40,
        ),
        _call(
            "m.b3",
            call_site="tutor_deep",
            prompt_version="breakdown_v1",
            model_id="Kimi-K3.1-Pro-ultra",
            session_id=sid,
            ttft_ms=1400,
            latency_ms=9500,
            input_tokens=2000,
            cached_input_tokens=1800,
            output_tokens=800,
            offset_s=50,
        ),
    ]
    summary = summarize_model_calls([*routine_only, *bd_pass])
    assert summary.gates_status == "pass"  # routine gates unaffected by 1300ms breakdown TTFT
    bd = summary.breakdown
    assert bd is not None
    assert bd.sample_count == 3
    assert bd.first_attempt_valid_rate == 1.0
    assert bd.retry_rate == 0.0
    assert bd.fallback_rate == 0.0
    assert bd.p50_ttft_ms == 1300
    assert bd.p90_latency_ms == 9500
    assert bd.cost_per_breakdown_usd is not None and bd.cost_per_breakdown_usd > 0
    bd_gates = {g.gate_id: g for g in bd.gates}
    assert set(bd_gates) == {
        "breakdown_first_attempt_valid",
        "breakdown_fallback_rate",
        "breakdown_p50_ttft_ms",
        "breakdown_flash_p90_ms",
    }
    assert all(g.status == "pass" for g in bd_gates.values())

    # Failing breakdown calls fail all 4 breakdown gates while routine gates remain pass.
    bd_fail = [
        _call(
            "m.bf1",
            call_site="tutor",
            prompt_version="breakdown_v1",
            session_id=sid,
            ttft_ms=1900,
            latency_ms=5200,
            first_attempt_valid=False,
            fallback_used=True,
            offset_s=60,
        )
    ]
    fail_summary = summarize_model_calls([*routine_only, *bd_fail])
    assert fail_summary.gates_status == "pass"
    assert fail_summary.breakdown is not None
    assert all(g.status == "fail" for g in fail_summary.breakdown.gates)


def test_dev_calls_api_exposes_breakdown_telemetry() -> None:
    """GET /api/dev/calls returns summary.breakdown when breakdown_v1 calls exist."""
    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        record_model_call(
            app.state.db,
            _call(
                "m.bd_api",
                call_site="tutor",
                prompt_version="breakdown_v1",
                session_id=sid,
                ttft_ms=900,
                latency_ms=2800,
            ),
        )
        with TestClient(app) as client:
            res = client.get(f"/api/dev/calls?session_id={sid}&limit=200")
            assert res.status_code == 200
            bd = res.json()["summary"]["breakdown"]
            assert bd is not None
            assert bd["sample_count"] == 1
            assert bd["first_attempt_valid_rate"] == 1.0
            assert len(bd["gates"]) == 4
    finally:
        app.state.db.close()
