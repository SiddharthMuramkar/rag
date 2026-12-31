"""Pure operational telemetry-gate aggregation over persisted model_calls."""

from __future__ import annotations

from collections.abc import Mapping, Sequence

from pydantic import BaseModel, ConfigDict, Field

from api.dev_telemetry_gates import (
    CORE_GATES,
    BreakdownTelemetry,
    OverallGatesStatus,
    TelemetryGateCheck,
    TelemetryGateStatus,
    build_routine_gate_checks,
    is_breakdown_call,
    pct,
    summarize_breakdown_calls,
)
from core.domain import ModelCallRecord

_CALL_SITE_ORDER = ("tutor", "tutor_deep")
_STREAM_SITES = frozenset(_CALL_SITE_ORDER)
_USAGE_MARKERS = ("usagelimitexceeded", "usage limit", "usage_limit", "request_limit")

__all__ = [
    "BreakdownTelemetry",
    "CallSiteTelemetry",
    "DevTracesSummary",
    "OverallGatesStatus",
    "TelemetryGateCheck",
    "TelemetryGateStatus",
    "summarize_model_calls",
]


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
    breakdown: BreakdownTelemetry | None = Field(default=None)


def _is_usage_limit(error_text: str | None) -> bool:
    return bool(error_text and any(m in error_text.lower() for m in _USAGE_MARKERS))


def _unlogged_fallbacks(calls: Sequence[ModelCallRecord], expected: Mapping[str, str] | None) -> int:
    if not expected:
        return 0
    return sum(
        1
        for c in calls
        if not c.fallback_used and c.provider != "offline" and (exp := expected.get(c.call_site)) and c.model_id != exp
    )


def _summarize_site(call_site: str, calls: Sequence[ModelCallRecord]) -> CallSiteTelemetry:
    ttfts = [c.ttft_ms for c in calls if c.ttft_ms is not None]
    lats = [c.latency_ms for c in calls if c.latency_ms > 0]
    t_in, t_c = sum(c.input_tokens for c in calls), sum(c.cached_input_tokens for c in calls)
    return CallSiteTelemetry(
        call_site=call_site,
        total_calls=len(calls),
        error_count=sum(1 for c in calls if c.error is not None),
        fallback_count=sum(1 for c in calls if c.fallback_used),
        reset_count=sum(1 for c in calls if not c.first_attempt_valid),
        usage_limit_breach_count=sum(1 for c in calls if _is_usage_limit(c.error)),
        avg_ttft_ms=round(sum(ttfts) / len(ttfts)) if ttfts else None,
        p50_ttft_ms=pct(ttfts, 50.0),
        p90_ttft_ms=pct(ttfts, 90.0),
        p90_latency_ms=pct(lats, 90.0),
        total_input_tokens=t_in,
        total_cached_input_tokens=t_c,
        cache_hit_rate=round(min(1.0, t_c / t_in), 4) if t_in else 0.0,
    )


def _turn2plus_cache_stats(calls: Sequence[ModelCallRecord]) -> tuple[int, int, int, float | None]:
    groups: dict[tuple[str, str], list[ModelCallRecord]] = {}
    for c in calls:
        if c.call_site in _STREAM_SITES and c.session_id:
            groups.setdefault((c.session_id, c.prompt_version), []).append(c)
    t2 = [
        c for g in groups.values() for c in sorted(g, key=lambda x: (x.created_at, x.call_id))[1:] if c.input_tokens > 0
    ]
    t2_in, t2_c = sum(c.input_tokens for c in t2), sum(c.cached_input_tokens for c in t2)
    return len(t2), t2_in, t2_c, (round(min(1.0, t2_c / t2_in), 4) if t2_in else None)


def summarize_model_calls(
    calls: Sequence[ModelCallRecord], expected_primary_by_site: Mapping[str, str] | None = None
) -> DevTracesSummary:
    """Compute aggregate and per-call_site operational telemetry gates over model_calls."""
    total, ttfts = len(calls), [c.ttft_ms for c in calls if c.ttft_ms is not None]
    lats = [c.latency_ms for c in calls if c.latency_ms > 0]
    t_in, t_c = sum(c.input_tokens for c in calls), sum(c.cached_input_tokens for c in calls)
    fallbacks = sum(1 for c in calls if c.fallback_used)
    breaches = sum(1 for c in calls if _is_usage_limit(c.error))
    unlogged = _unlogged_fallbacks(calls, expected_primary_by_site)
    grouped: dict[str, list[ModelCallRecord]] = {}
    routine: dict[str, list[ModelCallRecord]] = {}
    for c in calls:
        grouped.setdefault(c.call_site, []).append(c)
        if not is_breakdown_call(c):
            routine.setdefault(c.call_site, []).append(c)
    sites = [s for s in _CALL_SITE_ORDER if s in grouped] + sorted(s for s in grouped if s not in _CALL_SITE_ORDER)
    by_site = [_summarize_site(s, grouped[s]) for s in sites]
    r_map = {s: _summarize_site(s, cs) for s, cs in routine.items()}
    streams = [c for c in calls if c.call_site in _STREAM_SITES and not is_breakdown_call(c)]
    resets = sum(1 for c in streams if not c.first_attempt_valid)
    reset_rate, t2 = (round(resets / len(streams), 4) if streams else 0.0), _turn2plus_cache_stats(calls)
    checks = build_routine_gate_checks(r_map, (total, len(streams), resets, breaches, unlogged), reset_rate, t2)
    status: OverallGatesStatus = (
        "fail"
        if any(c.status == "fail" for c in checks)
        else ("pass" if all(c.status == "pass" for c in checks if c.gate_id in CORE_GATES) else "pending")
    )
    return DevTracesSummary(
        total_calls=total,
        error_count=sum(1 for c in calls if c.error is not None),
        fallback_count=fallbacks,
        fallback_rate=round(fallbacks / total, 4) if total else 0.0,
        avg_ttft_ms=round(sum(ttfts) / len(ttfts)) if ttfts else None,
        p50_ttft_ms=pct(ttfts, 50.0),
        p90_ttft_ms=pct(ttfts, 90.0),
        p90_latency_ms=pct(lats, 90.0),
        total_input_tokens=t_in,
        total_cached_input_tokens=t_c,
        cache_hit_rate=round(min(1.0, t_c / t_in), 4) if t_in else 0.0,
        turn2plus_sample_count=t2[0],
        turn2plus_input_tokens=t2[1],
        turn2plus_cached_input_tokens=t2[2],
        turn2plus_cache_hit_rate=t2[3],
        reset_count=resets,
        reset_rate=reset_rate,
        usage_limit_breach_count=breaches,
        unlogged_fallback_count=unlogged,
        by_call_site=by_site,
        gates_status=status,
        gates_passed=(status == "pass"),
        gate_checks=checks,
        breakdown=summarize_breakdown_calls(calls),
    )
