"""Pure operational telemetry-gate aggregation over persisted model_calls."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ModelCallRecord

ROUTINE_P50_TTFT_MAX_MS = 1200
ROUTINE_P90_TTFT_MAX_MS = 2200
ROUTINE_P90_LATENCY_MAX_MS = 4500
# The deep tutor thinks before it answers: 5 to 10 s to its first words (SPEC 8.5). The total is an estimate.
ESCALATED_P90_TTFT_MAX_MS = 10000
ESCALATED_P90_LATENCY_MAX_MS = 20000
MIN_TURN2PLUS_CACHE_HIT_RATE = 0.85
MAX_RESET_RATE = 0.05

_CALL_SITE_ORDER = ("tutor", "tutor_deep")
_STREAM_SITES = frozenset({"tutor", "tutor_deep"})
_CORE_GATES = frozenset(
    {
        "routine_p50_ttft",
        "routine_p90_ttft",
        "routine_p90_latency",
        "escalated_p90_ttft",
        "escalated_p90_latency",
        "turn2plus_cache_hit",
        "reset_rate",
        "usage_limit_breaches",
        "unlogged_fallbacks",
    }
)
_USAGE_MARKERS = ("usagelimitexceeded", "usage limit", "usage_limit", "request_limit")

TelemetryGateStatus = Literal["pass", "fail", "insufficient_data"]
OverallGatesStatus = Literal["pass", "fail", "pending"]


class CallSiteTelemetry(BaseModel):
    """Per-call_site latency percentiles, cache hit rate, fallbacks, resets, and errors."""

    model_config = ConfigDict(extra="forbid")

    call_site: str
    total_calls: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    fallback_count: int = Field(default=0, ge=0)
    reset_count: int = Field(default=0, ge=0)
    usage_limit_breach_count: int = Field(default=0, ge=0)
    avg_ttft_ms: int | None = Field(default=None, ge=0)
    p50_ttft_ms: int | None = Field(default=None, ge=0)
    p90_ttft_ms: int | None = Field(default=None, ge=0)
    p90_latency_ms: int | None = Field(default=None, ge=0)
    total_input_tokens: int = Field(default=0, ge=0)
    total_cached_input_tokens: int = Field(default=0, ge=0)
    cache_hit_rate: float = Field(default=0.0, ge=0.0, le=1.0)


class TelemetryGateCheck(BaseModel):
    """One operational SLA gate evaluation for maintainer /dev/traces reporting."""

    model_config = ConfigDict(extra="forbid")

    gate_id: str
    label: str
    target: str
    actual_display: str
    status: TelemetryGateStatus
    detail: str


class DevTracesSummary(BaseModel):
    """Aggregate TTFT, prompt-cache hit rate, fallback health, and operational gate telemetry."""

    model_config = ConfigDict(extra="forbid")

    total_calls: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    fallback_count: int = Field(default=0, ge=0)
    fallback_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    avg_ttft_ms: int | None = Field(default=None, ge=0)
    p50_ttft_ms: int | None = Field(default=None, ge=0)
    p90_ttft_ms: int | None = Field(default=None, ge=0)
    p90_latency_ms: int | None = Field(default=None, ge=0)
    total_input_tokens: int = Field(default=0, ge=0)
    total_cached_input_tokens: int = Field(default=0, ge=0)
    cache_hit_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    turn2plus_sample_count: int = Field(default=0, ge=0)
    turn2plus_input_tokens: int = Field(default=0, ge=0)
    turn2plus_cached_input_tokens: int = Field(default=0, ge=0)
    turn2plus_cache_hit_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    reset_count: int = Field(default=0, ge=0)
    reset_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    usage_limit_breach_count: int = Field(default=0, ge=0)
    unlogged_fallback_count: int = Field(default=0, ge=0)
    by_call_site: list[CallSiteTelemetry] = Field(default_factory=list)
    gates_status: OverallGatesStatus = Field(default="pending")
    gates_passed: bool = Field(default=False)
    gate_checks: list[TelemetryGateCheck] = Field(default_factory=list)


def _pct(values: Sequence[int], pct: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, max(0, math.ceil((pct / 100.0) * len(ordered)) - 1))]


def _is_usage_limit(error_text: str | None) -> bool:
    return bool(error_text and any(m in error_text.lower() for m in _USAGE_MARKERS))


def _unlogged_fallbacks(calls: Sequence[ModelCallRecord], expected: Mapping[str, str] | None) -> int:
    if not expected:
        return 0
    return sum(
        1
        for c in calls
        if not c.fallback_used
        and c.provider != "offline"
        and (exp := expected.get(c.call_site)) is not None
        and c.model_id != exp
    )


def _summarize_site(call_site: str, calls: Sequence[ModelCallRecord]) -> CallSiteTelemetry:
    ttfts = [c.ttft_ms for c in calls if c.ttft_ms is not None]
    latencies = [c.latency_ms for c in calls if c.latency_ms > 0]
    total_in = sum(c.input_tokens for c in calls)
    total_cached = sum(c.cached_input_tokens for c in calls)
    return CallSiteTelemetry(
        call_site=call_site,
        total_calls=len(calls),
        error_count=sum(1 for c in calls if c.error is not None),
        fallback_count=sum(1 for c in calls if c.fallback_used),
        reset_count=sum(1 for c in calls if not c.first_attempt_valid),
        usage_limit_breach_count=sum(1 for c in calls if _is_usage_limit(c.error)),
        avg_ttft_ms=round(sum(ttfts) / len(ttfts)) if ttfts else None,
        p50_ttft_ms=_pct(ttfts, 50.0),
        p90_ttft_ms=_pct(ttfts, 90.0),
        p90_latency_ms=_pct(latencies, 90.0),
        total_input_tokens=total_in,
        total_cached_input_tokens=total_cached,
        cache_hit_rate=round(min(1.0, total_cached / total_in), 4) if total_in else 0.0,
    )


def _turn2plus_cache_stats(calls: Sequence[ModelCallRecord]) -> tuple[int, int, int, float | None]:
    by_session: dict[str, list[ModelCallRecord]] = {}
    for call in calls:
        if call.call_site in _STREAM_SITES and call.session_id:
            by_session.setdefault(call.session_id, []).append(call)
    t2_calls = [
        call
        for s_calls in by_session.values()
        for call in sorted(s_calls, key=lambda c: (c.created_at, c.call_id))[1:]
        if call.input_tokens > 0
    ]
    t2_in, t2_cached = sum(c.input_tokens for c in t2_calls), sum(c.cached_input_tokens for c in t2_calls)
    return len(t2_calls), t2_in, t2_cached, (round(min(1.0, t2_cached / t2_in), 4) if t2_in else None)


def _check(
    gid: str, label: str, target: str, actual: str, status: TelemetryGateStatus, detail: str
) -> TelemetryGateCheck:
    return TelemetryGateCheck(
        gate_id=gid, label=label, target=target, actual_display=actual, status=status, detail=detail
    )


def _ms_check(gid: str, label: str, site: CallSiteTelemetry | None, attr: str, limit_ms: int) -> TelemetryGateCheck:
    target, actual = f"<= {limit_ms}ms", (getattr(site, attr) if site else None)
    if actual is None:
        return _check(gid, label, target, "—", "insufficient_data", "No samples recorded yet.")
    n = site.total_calls if site else 0
    st: TelemetryGateStatus = "pass" if actual <= limit_ms else "fail"
    return _check(gid, label, target, f"{actual}ms", st, f"Across {n} {'call' if n == 1 else 'calls'}.")


def _zero_check(gid: str, label: str, n: int, total: int, detail: str) -> TelemetryGateCheck:
    st: TelemetryGateStatus = "insufficient_data" if not total else ("pass" if n == 0 else "fail")
    return _check(gid, label, "0", str(n) if total else "—", st, detail if total else "No model calls recorded yet.")


def _build_gate_checks(
    by_site: dict[str, CallSiteTelemetry],
    total: int,
    stream_n: int,
    resets: int,
    reset_rate: float,
    t2: tuple[int, int, int, float | None],
    breaches: int,
    unlogged: int,
) -> list[TelemetryGateCheck]:
    r, e = by_site.get("tutor"), by_site.get("tutor_deep")
    t2_n, t2_in, t2_c, t2_rate = t2
    if t2_rate is None:
        t2_st: TelemetryGateStatus = "insufficient_data"
        t2_v, t2_txt = "—", "Requires >= 2 tutor turns in a session (Turn 1 excluded)."
    else:
        t2_st = "pass" if t2_rate >= MIN_TURN2PLUS_CACHE_HIT_RATE else "fail"
        t2_v = f"{t2_rate * 100:.1f}%"
        t2_txt = f"{t2_c:,} / {t2_in:,} tokens across {t2_n} Turn-2+ calls (Turn 1 excluded)."
    rs: TelemetryGateStatus = (
        "insufficient_data" if not stream_n else ("pass" if reset_rate <= MAX_RESET_RATE else "fail")
    )
    rt = (
        f"{resets} / {stream_n} streamed tutor calls required retry/reset."
        if stream_n
        else "No streamed tutor calls recorded yet."
    )
    rv = f"{reset_rate * 100:.1f}%" if stream_n else "—"
    ms_rows = (
        ("routine_p50_ttft", "Routine tutor p50 TTFT", r, "p50_ttft_ms", ROUTINE_P50_TTFT_MAX_MS),
        ("routine_p90_ttft", "Routine tutor p90 TTFT", r, "p90_ttft_ms", ROUTINE_P90_TTFT_MAX_MS),
        ("routine_p90_latency", "Routine tutor p90 total", r, "p90_latency_ms", ROUTINE_P90_LATENCY_MAX_MS),
        ("escalated_p90_ttft", "Escalated tutor_deep p90 TTFT", e, "p90_ttft_ms", ESCALATED_P90_TTFT_MAX_MS),
        ("escalated_p90_latency", "Escalated tutor_deep p90 total", e, "p90_latency_ms", ESCALATED_P90_LATENCY_MAX_MS),
    )
    b_txt = f"{breaches} UsageLimits breach(es) across {total} model calls."
    u_txt = f"{unlogged} unlogged fallback(s) vs configured primary models."
    return [
        *(_ms_check(*row) for row in ms_rows),
        _check("turn2plus_cache_hit", "Turn-2+ prefix cache hit", ">= 85%", t2_v, t2_st, t2_txt),
        _check("reset_rate", "SSE event: reset rate", "<= 5%", rv, rs, rt),
        _zero_check("usage_limit_breaches", "UsageLimits breaches", breaches, total, b_txt),
        _zero_check("unlogged_fallbacks", "Unlogged fallbacks", unlogged, total, u_txt),
    ]


def summarize_model_calls(
    calls: Sequence[ModelCallRecord],
    expected_primary_by_site: Mapping[str, str] | None = None,
) -> DevTracesSummary:
    """Compute aggregate and per-call_site operational telemetry gates over model_calls."""
    total = len(calls)
    ttfts = [c.ttft_ms for c in calls if c.ttft_ms is not None]
    latencies = [c.latency_ms for c in calls if c.latency_ms > 0]
    total_in, total_cached = sum(c.input_tokens for c in calls), sum(c.cached_input_tokens for c in calls)
    fallbacks = sum(1 for c in calls if c.fallback_used)
    breaches = sum(1 for c in calls if _is_usage_limit(c.error))
    unlogged = _unlogged_fallbacks(calls, expected_primary_by_site)

    grouped: dict[str, list[ModelCallRecord]] = {}
    for call in calls:
        grouped.setdefault(call.call_site, []).append(call)
    sites = [s for s in _CALL_SITE_ORDER if s in grouped] + sorted(s for s in grouped if s not in _CALL_SITE_ORDER)
    by_call_site = [_summarize_site(s, grouped[s]) for s in sites]
    streams = [c for c in calls if c.call_site in _STREAM_SITES]
    resets = sum(1 for c in streams if not c.first_attempt_valid)
    reset_rate = round(resets / len(streams), 4) if streams else 0.0
    t2 = _turn2plus_cache_stats(calls)
    checks = _build_gate_checks(
        {x.call_site: x for x in by_call_site}, total, len(streams), resets, reset_rate, t2, breaches, unlogged
    )
    if any(c.status == "fail" for c in checks):
        gates_status: OverallGatesStatus = "fail"
    elif all(c.status == "pass" for c in checks if c.gate_id in _CORE_GATES):
        gates_status = "pass"
    else:
        gates_status = "pending"

    return DevTracesSummary(
        total_calls=total,
        error_count=sum(1 for c in calls if c.error is not None),
        fallback_count=fallbacks,
        fallback_rate=round(fallbacks / total, 4) if total else 0.0,
        avg_ttft_ms=round(sum(ttfts) / len(ttfts)) if ttfts else None,
        p50_ttft_ms=_pct(ttfts, 50.0),
        p90_ttft_ms=_pct(ttfts, 90.0),
        p90_latency_ms=_pct(latencies, 90.0),
        total_input_tokens=total_in,
        total_cached_input_tokens=total_cached,
        cache_hit_rate=round(min(1.0, total_cached / total_in), 4) if total_in else 0.0,
        turn2plus_sample_count=t2[0],
        turn2plus_input_tokens=t2[1],
        turn2plus_cached_input_tokens=t2[2],
        turn2plus_cache_hit_rate=t2[3],
        reset_count=resets,
        reset_rate=reset_rate,
        usage_limit_breach_count=breaches,
        unlogged_fallback_count=unlogged,
        by_call_site=by_call_site,
        gates_status=gates_status,
        gates_passed=(gates_status == "pass"),
        gate_checks=checks,
    )
