"""Operational telemetry gate evaluator over persisted model_calls and SSE stream records (§10)."""

from __future__ import annotations

import math
from collections.abc import Sequence

from eval.v2_tutor_benchmark.report_schemas import TelemetryGateReport
from eval.v2_tutor_benchmark.schemas import StreamedTurnRecord, TelemetryCallSnapshot, Tier3RunBundle

__all__ = [
    "ESCALATED_P90_TOTAL_MAX_MS",
    "ESCALATED_P90_TTFT_MAX_MS",
    "MAX_RESET_RATE",
    "MIN_TURN2PLUS_CACHE_HIT_RATE",
    "ROUTINE_P50_TTFT_MAX_MS",
    "ROUTINE_P90_TOTAL_MAX_MS",
    "ROUTINE_P90_TTFT_MAX_MS",
    "evaluate_telemetry_gates",
    "evaluate_telemetry_records",
]

ROUTINE_P50_TTFT_MAX_MS = 1200.0
ROUTINE_P90_TTFT_MAX_MS = 2200.0
ROUTINE_P90_TOTAL_MAX_MS = 4500.0
ESCALATED_P90_TTFT_MAX_MS = 4000.0
ESCALATED_P90_TOTAL_MAX_MS = 12000.0
MIN_TURN2PLUS_CACHE_HIT_RATE = 0.85
MAX_RESET_RATE = 0.05

_USAGE_LIMIT_MARKERS: tuple[str, ...] = ("usagelimitexceeded", "usage limit", "usage_limit", "request_limit")


def _percentile(values: Sequence[int | float], pct: float) -> float | None:
    """Nearest-rank percentile (`pct` in [0, 100]) suitable for strict latency SLA gates."""
    if not values:
        return None
    ordered = sorted(float(v) for v in values)
    rank = max(1, math.ceil((pct / 100.0) * len(ordered)))
    return round(ordered[min(rank - 1, len(ordered) - 1)], 2)


def _is_usage_limit_error(error_text: str | None) -> bool:
    if not error_text:
        return False
    lower = error_text.lower()
    return any(marker in lower for marker in _USAGE_LIMIT_MARKERS)


def evaluate_telemetry_records(
    model_calls: Sequence[TelemetryCallSnapshot],
    streamed_turns: Sequence[StreamedTurnRecord],
    *,
    require_escalated_samples: bool = False,
) -> TelemetryGateReport:
    """Evaluate all §10 operational telemetry gates over raw model_calls + SSE turn records."""
    routine_calls = [c for c in model_calls if c.call_site == "tutor"]
    escalated_calls = [c for c in model_calls if c.call_site == "tutor_deep"]

    routine_ttfts = [c.ttft_ms for c in routine_calls if c.ttft_ms is not None]
    routine_totals = [c.latency_ms for c in routine_calls if c.latency_ms > 0]
    escalated_ttfts = [c.ttft_ms for c in escalated_calls if c.ttft_ms is not None]
    escalated_totals = [c.latency_ms for c in escalated_calls if c.latency_ms > 0]

    routine_p50_ttft = _percentile(routine_ttfts, 50.0)
    routine_p90_ttft = _percentile(routine_ttfts, 90.0)
    routine_p90_total = _percentile(routine_totals, 90.0)
    escalated_p90_ttft = _percentile(escalated_ttfts, 90.0)
    escalated_p90_total = _percentile(escalated_totals, 90.0)

    # Prefix cache hit rate strictly on Turn 2+ (cold Turn 1 excluded!)
    turn2plus_calls = [
        c
        for c in model_calls
        if c.call_site in ("tutor", "tutor_deep") and c.turn_number_in_session >= 2 and c.input_tokens > 0
    ]
    t2_input = sum(c.input_tokens for c in turn2plus_calls)
    t2_cached = sum(c.cached_input_tokens for c in turn2plus_calls)
    t2_cache_rate = round(t2_cached / t2_input, 4) if t2_input > 0 else None

    # Unlogged fallbacks: winning model diverged from expected primary without fallback_used=True
    unlogged_fallbacks = sum(
        1
        for c in model_calls
        if c.expected_primary_model_id and c.model_id != c.expected_primary_model_id and not c.fallback_used
    )

    sse_turns = [t for t in streamed_turns if t.endpoint.endswith("/turn/stream")]
    total_sse = len(sse_turns)
    reset_turns = sum(1 for t in sse_turns if t.reset_count > 0)
    reset_rate = round(reset_turns / total_sse, 4) if total_sse > 0 else 0.0

    usage_breaches = sum(1 for c in model_calls if _is_usage_limit_error(c.error)) + sum(
        1 for t in sse_turns if _is_usage_limit_error(t.error)
    )

    failures: list[str] = []
    if not routine_calls:
        failures.append("No routine 'tutor' model_calls captured.")
    if routine_p50_ttft is not None and routine_p50_ttft > ROUTINE_P50_TTFT_MAX_MS:
        failures.append(f"Routine tutor p50 TTFT {routine_p50_ttft:.0f}ms exceeds <= {ROUTINE_P50_TTFT_MAX_MS:.0f}ms.")
    if routine_p90_ttft is not None and routine_p90_ttft > ROUTINE_P90_TTFT_MAX_MS:
        failures.append(f"Routine tutor p90 TTFT {routine_p90_ttft:.0f}ms exceeds <= {ROUTINE_P90_TTFT_MAX_MS:.0f}ms.")
    if routine_p90_total is not None and routine_p90_total > ROUTINE_P90_TOTAL_MAX_MS:
        failures.append(
            f"Routine tutor p90 total {routine_p90_total:.0f}ms exceeds <= {ROUTINE_P90_TOTAL_MAX_MS:.0f}ms."
        )

    if require_escalated_samples and not escalated_calls:
        failures.append("No escalated 'tutor_deep' model_calls captured.")
    if escalated_p90_ttft is not None and escalated_p90_ttft > ESCALATED_P90_TTFT_MAX_MS:
        failures.append(
            f"Escalated tutor_deep p90 TTFT {escalated_p90_ttft:.0f}ms exceeds <= {ESCALATED_P90_TTFT_MAX_MS:.0f}ms."
        )
    if escalated_p90_total is not None and escalated_p90_total > ESCALATED_P90_TOTAL_MAX_MS:
        failures.append(
            f"Escalated tutor_deep p90 total {escalated_p90_total:.0f}ms exceeds <= {ESCALATED_P90_TOTAL_MAX_MS:.0f}ms."
        )

    if t2_cache_rate is None:
        failures.append("No Turn 2+ tutor/tutor_deep calls with input_tokens > 0 for prefix cache hit calculation.")
    elif t2_cache_rate < MIN_TURN2PLUS_CACHE_HIT_RATE:
        failures.append(
            f"Turn 2+ prefix cache hit rate {t2_cache_rate:.1%} fell below >= {MIN_TURN2PLUS_CACHE_HIT_RATE:.0%}."
        )

    if unlogged_fallbacks > 0:
        failures.append(f"Detected {unlogged_fallbacks} unlogged model fallback(s) (expected 0).")
    if reset_rate > MAX_RESET_RATE:
        failures.append(
            f"SSE event: reset rate {reset_rate:.1%} ({reset_turns}/{total_sse}) exceeds <= {MAX_RESET_RATE:.0%}."
        )
    if usage_breaches > 0:
        failures.append(f"Detected {usage_breaches} UsageLimits breach(es) (expected 0).")

    return TelemetryGateReport(
        passed=len(failures) == 0,
        routine_sample_count=len(routine_calls),
        routine_p50_ttft_ms=routine_p50_ttft,
        routine_p90_ttft_ms=routine_p90_ttft,
        routine_p90_total_ms=routine_p90_total,
        escalated_sample_count=len(escalated_calls),
        escalated_p90_ttft_ms=escalated_p90_ttft,
        escalated_p90_total_ms=escalated_p90_total,
        turn2plus_sample_count=len(turn2plus_calls),
        turn2plus_cache_hit_rate=t2_cache_rate,
        turn2plus_input_tokens=t2_input,
        turn2plus_cached_tokens=t2_cached,
        unlogged_fallback_count=unlogged_fallbacks,
        total_streamed_turns=total_sse,
        reset_turn_count=reset_turns,
        reset_rate=reset_rate,
        usage_limit_breach_count=usage_breaches,
        failures=failures,
    )


def evaluate_telemetry_gates(
    bundle: Tier3RunBundle,
    *,
    require_escalated_samples: bool = False,
) -> TelemetryGateReport:
    """Evaluate all §10 operational telemetry gates on a Tier3RunBundle."""
    all_turns = [turn for persona in bundle.personas for turn in persona.turns]
    return evaluate_telemetry_records(
        bundle.model_calls,
        all_turns,
        require_escalated_samples=require_escalated_samples,
    )
