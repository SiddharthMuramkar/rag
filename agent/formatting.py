"""Consistent compact dollar formatting for widget snapshots, finance tools, and excerpts (S12)."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any, Literal

from widgets.registry import REGISTRY

_MONEY_KEY_TOKENS = (
    "revenue",
    "income",
    "profit",
    "cash",
    "ebit",
    "ebitda",
    "fcff",
    "fcfe",
    "nopat",
    "capex",
    "debt",
    "equity_value",
    "enterprise_value",
    "operating_value",
    "terminal_value",
    "present_value",
    "future_value",
    "pv_",
    "value_per_share",
    "price",
    "amount",
    "assets",
    "liabilities",
    "equity",
    "expense",
    "cost",
    "reinvestment",
    "tax_paid",
    "taxes",
    "depreciation",
    "working_capital",
    "receivable",
    "payable",
    "invoice",
    "bill",
)

_NON_MONEY_KEY_TOKENS = (
    "pct",
    "percent",
    "rate",
    "margin",
    "ratio",
    "beta",
    "year",
    "period",
    "count",
    "score",
    "index",
    "share_count",
    "shares",
    "multiple",
    "weight",
    "yield",
    "spread",
    "growth",
    "roic",
    "wacc",
    "total_items",
    "correct",
    "placed",
)

_THOUSANDS_TEXT_RE = re.compile(
    r"(?P<sign>-?)\$\s*(?P<num>\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:\(in\s+)?thousands?\)?",
    re.IGNORECASE,
)


def _scale_multiplier(unit_scale: str) -> float:
    low = unit_scale.lower()
    if "billion" in low:
        return 1_000_000_000.0
    if "million" in low:
        return 1_000_000.0
    if "thousand" in low:
        return 1_000.0
    return 1.0


def format_money_compact(amount: float, unit_scale: str = "dollars") -> str:
    """Format a dollar value compactly ($924.7M, $33.98B, $4,500) matching picture display (S12)."""
    if not math.isfinite(amount):
        return "$0"
    dollars = float(amount) * _scale_multiplier(unit_scale)
    sign = "-" if dollars < 0 else ""
    abs_val = abs(dollars)
    if abs_val >= 1_000_000_000_000:
        return f"{sign}${abs_val / 1_000_000_000_000:.2f}T"
    if abs_val >= 1_000_000_000:
        return f"{sign}${abs_val / 1_000_000_000:.2f}B"
    if abs_val >= 1_000_000:
        return f"{sign}${abs_val / 1_000_000:.1f}M"
    if abs(abs_val - round(abs_val)) < 1e-6:
        return f"{sign}${abs_val:,.0f}"
    return f"{sign}${abs_val:,.2f}"


def _is_money_key(key: str) -> bool:
    low = key.lower()
    if any(tok in low for tok in _NON_MONEY_KEY_TOKENS):
        return False
    return any(tok in low for tok in _MONEY_KEY_TOKENS)


def normalize_snapshot_money(
    payload: Mapping[str, Any],
    *,
    default_unit_scale: str = "dollars",
) -> dict[str, Any]:
    """Convert raw numeric money fields in a widget snapshot or tool output to compact dollar strings."""
    unit_scale = default_unit_scale
    for scale_key in ("unit_label", "unit_scale", "units"):
        raw_scale = payload.get(scale_key)
        if isinstance(raw_scale, str) and raw_scale.strip():
            unit_scale = raw_scale.strip()
            break

    normalized: dict[str, Any] = {}
    for key, val in payload.items():
        if isinstance(val, Mapping):
            normalized[key] = normalize_snapshot_money(val, default_unit_scale=unit_scale)
        elif isinstance(val, list):
            normalized[key] = [
                normalize_snapshot_money(item, default_unit_scale=unit_scale) if isinstance(item, Mapping) else item
                for item in val
            ]
        elif isinstance(val, (int, float)) and not isinstance(val, bool) and _is_money_key(key):
            normalized[key] = format_money_compact(float(val), unit_scale=unit_scale)
        elif isinstance(val, str):
            normalized[key] = normalize_excerpt_money(val)
        else:
            normalized[key] = val
    return normalized


def normalize_excerpt_money(text: str) -> str:
    """Rewrite awkward '$924,745 thousand' strings into '$924.7M' before the model sees them (S12)."""

    def _replace(match: re.Match[str]) -> str:
        raw_num = match.group("num").replace(",", "")
        val = float(raw_num)
        if match.group("sign") == "-":
            val = -val
        return format_money_compact(val, unit_scale="thousands")

    return _THOUSANDS_TEXT_RE.sub(_replace, text)


def format_ui_layout_block(
    *,
    viewport: Literal["split", "stacked"],
    visible_widgets: Sequence[str],
    beat_order: int,
    total_beats: int,
    has_test: bool,
    active_remediation: bool,
) -> str:
    """Render exact UI location, picture interaction hints, and visible next-button reality (T5)."""
    location = (
        "Visual panel beside the chat (desktop split view)"
        if viewport == "split"
        else "Visual tab (stacked mobile/narrow view — NEVER say 'on the right' or 'beside the chat')"
    )
    lines = [
        "## Exact UI Layout & Visible Controls (T5 — follow strictly)",
        f"- Picture location: {location}.",
    ]
    specs = [REGISTRY[name] for name in dict.fromkeys(visible_widgets) if name in REGISTRY]
    if specs:
        for spec in specs:
            hint = spec.interaction_hint or "click the controls in the picture"
            lines.append(
                f"- Visible picture: {spec.title!r} — how learner interacts: {hint}. "
                f"(Never say 'drag' unless stated above; NEVER output the internal name {spec.name!r}.)"
            )
    else:
        lines.append("- Visible picture: none on this step (do NOT refer to a picture beside the chat).")

    if active_remediation:
        lines.append(
            "- Visible next button: none yet (learner is in a short prerequisite recap; do NOT mention Continue, Finish lesson, or Take the test)."
        )
    elif beat_order < total_beats:
        lines.append(
            f"- Step {beat_order} of {total_beats}: there is NO Finish lesson or Take the test button yet. "
            "NEVER tell the learner to mark this lesson complete; once they clear this step, Continue unlocks the next step."
        )
    elif has_test:
        lines.append(
            f"- Final step ({beat_order} of {total_beats}): once done, the Take the test button opens the short test."
        )
    else:
        lines.append(
            f"- Final step ({beat_order} of {total_beats}): this is an exercise-only lesson; once done, the Finish lesson button unlocks the next lesson."
        )
    return "\n".join(lines)
