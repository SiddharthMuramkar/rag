"""Consistent compact dollar formatting for widget snapshots, finance tools, and excerpts (S12)."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from functools import lru_cache
from typing import Any, Literal

from core.domain import WidgetMount
from widgets.registry import REGISTRY

_MONEY_KEY_TOKENS = tuple(
    "revenue income profit cash ebit ebitda fcff fcfe nopat capex debt equity_value "
    "enterprise_value operating_value terminal_value present_value future_value pv_ "
    "value_per_share price amount assets liabilities equity expense cost reinvestment "
    "tax_paid taxes depreciation working_capital receivable payable invoice bill "
    "timing_gap swing_dollars".split()
)
_UNSCALED_MONEY_KEY_TOKENS = ("per_share", "price", "swing_dollars", "face_value", "annual_coupon")
_NON_MONEY_KEY_TOKENS = tuple(
    "pct percent rate margin ratio beta year period count score index share_count "
    "shares multiple weight yield spread growth roic wacc total_items correct placed".split()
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


def is_money_key(key: str) -> bool:
    """Return True when a widget control or snapshot key represents a dollar figure."""
    low = key.lower()
    if any(tok in low for tok in _NON_MONEY_KEY_TOKENS):
        return False
    return any(tok in low for tok in _MONEY_KEY_TOKENS)


def is_unscaled_money_key(key: str) -> bool:
    """Return True when a money key is already in plain dollars (e.g., per-share price or swing)."""
    low = key.lower()
    return any(tok in low for tok in _UNSCALED_MONEY_KEY_TOKENS)


def format_money_field(key: str, amount: float, *, unit_scale: str = "dollars") -> str:
    """Format a money field compactly, keeping per-share/bond dollar fields unscaled."""
    effective_scale = "dollars" if is_unscaled_money_key(key) else unit_scale
    return format_money_compact(amount, unit_scale=effective_scale)


def format_control_value(key: str, value: Any, *, unit_scale: str = "dollars") -> Any:
    """Format a numeric monetary control value compactly while preserving non-money values."""
    if isinstance(value, (int, float)) and not isinstance(value, bool) and is_money_key(key):
        return format_money_field(key, float(value), unit_scale=unit_scale)
    return value


def _extract_unit_scale(mapping: Mapping[str, Any] | None) -> str | None:
    if not isinstance(mapping, Mapping):
        return None
    for scale_key in ("unit_label", "unit_scale", "units"):
        raw = mapping.get(scale_key)
        if isinstance(raw, str) and raw.strip():
            return raw.strip()
    return None


def _extract_explicit_preset_id(mapping: Mapping[str, Any] | None) -> str | None:
    if not isinstance(mapping, Mapping):
        return None
    raw = mapping.get("preset_id")
    return raw.strip() if isinstance(raw, str) and raw.strip() else None


def _extract_default_preset_id(mapping: Mapping[str, Any] | None) -> str | None:
    if not isinstance(mapping, Mapping):
        return None
    raw = mapping.get("active_preset_id")
    return raw.strip() if isinstance(raw, str) and raw.strip() else None


def _preset_unit_from_props(props: Mapping[str, Any], preset_id: str) -> str | None:
    presets = props.get("presets")
    if not isinstance(presets, Sequence) or isinstance(presets, (str, bytes)):
        return None
    for preset in presets:
        if isinstance(preset, Mapping) and preset.get("preset_id") == preset_id:
            if (scale := _extract_unit_scale(preset)) is not None:
                return scale
    return None


@lru_cache(maxsize=64)
def _fixture_unit_metadata(widget: str) -> tuple[str | None, dict[str, str]]:
    spec = REGISTRY.get(widget)
    if spec is None:
        return None, {}
    props = spec.build_fixture().model_dump(mode="json")
    presets = props.get("presets")
    preset_scales = {
        pid: scale
        for preset in (presets if isinstance(presets, list) else [])
        if isinstance(preset, Mapping)
        and isinstance((pid := preset.get("preset_id")), str)
        and pid
        and (scale := _extract_unit_scale(preset)) is not None
    }
    return _extract_unit_scale(props), preset_scales


def _resolve_preset_scale(widget: str, preset_id: str, matching_mounts: Sequence[WidgetMount]) -> str | None:
    for mount in matching_mounts:
        if (preset_scale := _preset_unit_from_props(mount.props, preset_id)) is not None:
            return preset_scale
    _, fixture_presets = _fixture_unit_metadata(widget)
    return fixture_presets.get(preset_id)


def resolve_widget_unit_scale(
    widget: str,
    *,
    payload: Mapping[str, Any] | None = None,
    widget_state: Mapping[str, Any] | None = None,
    preset_id: str | None = None,
    mounts: Sequence[WidgetMount] = (),
) -> str:
    """Resolve the active monetary unit scale for a widget snapshot, preset, or mount."""
    if (direct := _extract_unit_scale(payload) or _extract_unit_scale(widget_state)) is not None:
        return direct
    matching_mounts = [m for m in mounts if m.widget == widget]
    explicit_preset = preset_id or _extract_explicit_preset_id(payload) or _extract_explicit_preset_id(widget_state)
    if explicit_preset:
        if (preset_scale := _resolve_preset_scale(widget, explicit_preset, matching_mounts)) is not None:
            return preset_scale
    for mount in matching_mounts:
        if (mount_scale := _extract_unit_scale(mount.props)) is not None:
            return mount_scale
    default_preset = _extract_default_preset_id(payload) or _extract_default_preset_id(widget_state)
    if default_preset:
        if (preset_scale := _resolve_preset_scale(widget, default_preset, matching_mounts)) is not None:
            return preset_scale
    fixture_default, _ = _fixture_unit_metadata(widget)
    return fixture_default or "dollars"


def normalize_snapshot_money(
    payload: Mapping[str, Any],
    *,
    default_unit_scale: str = "dollars",
) -> dict[str, Any]:
    """Convert raw numeric money fields in a widget snapshot or tool output to compact dollar strings."""
    unit_scale = _extract_unit_scale(payload) or default_unit_scale

    normalized: dict[str, Any] = {}
    for key, val in payload.items():
        if isinstance(val, Mapping):
            normalized[key] = normalize_snapshot_money(val, default_unit_scale=unit_scale)
        elif isinstance(val, list):
            normalized[key] = [
                normalize_snapshot_money(item, default_unit_scale=unit_scale) if isinstance(item, Mapping) else item
                for item in val
            ]
        elif isinstance(val, (int, float)) and not isinstance(val, bool) and is_money_key(key):
            normalized[key] = format_money_field(key, float(val), unit_scale=unit_scale)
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
