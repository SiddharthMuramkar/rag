"""Operational SLA gate definitions and isolated breakdown telemetry aggregation."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ModelCallRecord

MIN_TURN2PLUS_CACHE_HIT_RATE, MAX_RESET_RATE = 0.85, 0.05
BREAKDOWN_FIRST_ATTEMPT_VALID_MIN, BREAKDOWN_FALLBACK_RATE_MAX = 0.90, 0.15
BREAKDOWN_P50_TTFT_MAX_MS, BREAKDOWN_FLASH_P90_MAX_MS = 1500, 4500
TelemetryGateStatus = Literal["pass", "fail", "insufficient_data"]
OverallGatesStatus = Literal["pass", "fail", "pending"]
Counts = tuple[int, int, int, int, int]
T2Stats = tuple[int, int, int, float | None]
_MS_GATES = (
    ("routine_p50_ttft", "Routine tutor p50 TTFT", "tutor", "p50_ttft_ms", 1200),
    ("routine_p90_ttft", "Routine tutor p90 TTFT", "tutor", "p90_ttft_ms", 2200),
    ("routine_p90_latency", "Routine tutor p90 total", "tutor", "p90_latency_ms", 4500),
    ("escalated_p90_ttft", "Escalated tutor_deep p90 TTFT", "tutor_deep", "p90_ttft_ms", 10000),
    ("escalated_p90_latency", "Escalated tutor_deep p90 total", "tutor_deep", "p90_latency_ms", 20000),
)
_EXTRA = ("turn2plus_cache_hit", "reset_rate", "usage_limit_breaches", "unlogged_fallbacks")
CORE_GATES = frozenset({*(g[0] for g in _MS_GATES), *_EXTRA})
_PRICES = {"deepseek-v4.1-flash": (0.35, 0.07, 1.4), "kimi-k3.1": (6.0, 0.3, 30.0), "glm-5.3-flash": (0.3, 0.06, 1.0)}
_BD_VALID = ("breakdown_first_attempt_valid", "Breakdown first-attempt valid", ">= 90%")
_BD_FALLBACK = ("breakdown_fallback_rate", "Breakdown fallback rate", "<= 15%")
_Z_GATES = (("usage_limit_breaches", "UsageLimits breaches"), ("unlogged_fallbacks", "Unlogged fallbacks"))


class TelemetryGateCheck(BaseModel):
    """One operational SLA gate evaluation for maintainer /dev/traces reporting."""

    model_config = ConfigDict(extra="forbid")
    gate_id: str
    label: str
    target: str
    actual_display: str
    status: TelemetryGateStatus
    detail: str


class BreakdownTelemetry(BaseModel):
    """Isolated telemetry metrics and SLA gates for breakdown_tutor model calls."""

    model_config = ConfigDict(extra="forbid")
    sample_count: int = Field(default=0, ge=0)
    first_attempt_valid_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    retry_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    fallback_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    p50_ttft_ms: int | None = Field(default=None, ge=0)
    p90_latency_ms: int | None = Field(default=None, ge=0)
    cost_per_breakdown_usd: float | None = Field(default=None, ge=0.0)
    gates: list[TelemetryGateCheck] = Field(default_factory=list)


def is_breakdown_call(call: ModelCallRecord) -> bool:
    return call.prompt_version.startswith("breakdown_")


def pct(values: Sequence[int], percentile: float) -> int | None:
    o = sorted(values)
    return o[min(len(o) - 1, max(0, math.ceil((percentile / 100.0) * len(o)) - 1))] if o else None


def _chk(gid: str, lbl: str, tgt: str, act: str, ok: bool | None, txt: str) -> TelemetryGateCheck:
    st: TelemetryGateStatus = "insufficient_data" if ok is None else ("pass" if ok else "fail")
    return TelemetryGateCheck(gate_id=gid, label=lbl, target=tgt, actual_display=act, status=st, detail=txt)


def _ms(gid: str, lbl: str, actual: int | None, lim: int, n: int) -> TelemetryGateCheck:
    act, ok = ("—", None) if actual is None else (f"{actual}ms", actual <= lim)
    return _chk(gid, lbl, f"<= {lim}ms", act, ok, "No samples yet." if actual is None else f"Across {n} call(s).")


def build_routine_gate_checks(s: Mapping[str, Any], counts: Counts, rr: float, t2: T2Stats) -> list[TelemetryGateCheck]:
    """Evaluate the 9 routine tutor operational SLA gates (isolated from breakdown calls)."""
    total, stream_n, resets, breaches, unlogged = counts
    t2_n, t2_in, t2_c, t2_r = t2
    t2_ok, t2_v = (None, "—") if t2_r is None else (t2_r >= MIN_TURN2PLUS_CACHE_HIT_RATE, f"{t2_r * 100:.1f}%")
    t2_txt = "Requires >= 2 tutor turns." if t2_r is None else f"{t2_c:,}/{t2_in:,} ({t2_n} Turn-2+)."
    rs_ok, rv = (None, "—") if not stream_n else (rr <= MAX_RESET_RATE, f"{rr * 100:.1f}%")
    rows = [
        _ms(gid, lbl, getattr(st, attr) if (st := s.get(k)) else None, lim, st.total_calls if st else 0)
        for gid, lbl, k, attr, lim in _MS_GATES
    ]
    z_msg = "No calls yet." if not total else ""
    z_rows = [
        _chk(g, lb, "0", str(n) if total else "—", (n == 0) if total else None, z_msg or f"{n} issue(s).")
        for (g, lb), n in zip(_Z_GATES, (breaches, unlogged), strict=True)
    ]
    return [
        *rows,
        _chk("turn2plus_cache_hit", "Turn-2+ prefix cache hit", ">= 85%", t2_v, t2_ok, t2_txt),
        _chk("reset_rate", "SSE event: reset rate", "<= 5%", rv, rs_ok, f"{resets}/{stream_n} streamed calls reset."),
        *z_rows,
    ]


def _cost_usd(c: ModelCallRecord) -> float:
    if c.provider == "offline":
        return 0.0
    m, d = c.model_id.lower(), (6.0, 0.3, 30.0) if c.call_site == "tutor_deep" else (0.35, 0.07, 1.4)
    r = next((p for k, p in _PRICES.items() if k in m), (1.4, 0.26, 4.4) if "glm-5.3" in m else d)
    u = max(0, c.input_tokens - c.cached_input_tokens)
    return (u * r[0] + c.cached_input_tokens * r[1] + c.output_tokens * r[2]) / 1e6


def summarize_breakdown_calls(calls: Sequence[ModelCallRecord]) -> BreakdownTelemetry | None:
    """Aggregate isolated breakdown metrics and evaluate the 4 breakdown SLA gates."""
    bd = [c for c in calls if is_breakdown_call(c)]
    if not bd:
        return None
    n, valid, fb = len(bd), sum(1 for c in bd if c.first_attempt_valid), sum(1 for c in bd if c.fallback_used)
    vr, rr, fr = round(valid / n, 4), round((n - valid) / n, 4), round(fb / n, 4)
    ttfts = [c.ttft_ms for c in bd if c.ttft_ms is not None]
    lats = [c.latency_ms for c in bd if c.latency_ms > 0]
    flash = [c.latency_ms for c in bd if c.call_site == "tutor" and c.latency_ms > 0]
    p50, p90, fp90 = pct(ttfts, 50.0), pct(lats, 90.0), pct(flash, 90.0)
    gates = [
        _chk(*_BD_VALID, f"{vr * 100:.1f}%", vr >= BREAKDOWN_FIRST_ATTEMPT_VALID_MIN, f"{valid}/{n} valid."),
        _chk(*_BD_FALLBACK, f"{fr * 100:.1f}%", fr <= BREAKDOWN_FALLBACK_RATE_MAX, f"{fb}/{n} fallback."),
        _ms("breakdown_p50_ttft_ms", "Breakdown p50 TTFT", p50, BREAKDOWN_P50_TTFT_MAX_MS, len(ttfts)),
        _ms("breakdown_flash_p90_ms", "Breakdown Flash p90 total", fp90, BREAKDOWN_FLASH_P90_MAX_MS, len(flash)),
    ]
    return BreakdownTelemetry(
        sample_count=n,
        first_attempt_valid_rate=vr,
        retry_rate=rr,
        fallback_rate=fr,
        p50_ttft_ms=p50,
        p90_latency_ms=p90,
        cost_per_breakdown_usd=round(sum(_cost_usd(c) for c in bd) / n, 6),
        gates=gates,
    )
