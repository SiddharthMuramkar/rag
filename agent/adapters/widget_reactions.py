"""Deterministic finance tool formatting and interactive-picture reactions (§3, §6.5, §7.5)."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from agent.formatting import format_money_compact, format_money_field, is_money_key, resolve_widget_unit_scale
from agent.tools import WidgetStateSummary
from core.domain import Paragraph
from widgets.registry import REGISTRY

if TYPE_CHECKING:
    from agent.tutor import TutorDeps

US_RISK_FREE_FLOOR_PCT = 4.25
_CAMEL_BOUNDARY = re.compile(r"(?<!^)(?=[A-Z])")
_ACRONYMS = {
    "wacc": "WACC",
    "fcff": "FCFF",
    "roic": "ROIC",
    "ebit": "EBIT",
    "ebitda": "EBITDA",
    "erp": "ERP",
    "pv": "PV",
    "npv": "NPV",
    "ev": "EV",
    "pe": "P/E",
    "pbv": "P/BV",
    "roe": "ROE",
    "capm": "CAPM",
}
_SKIP_SNAPSHOT_KEYS = frozenset({"valuation_status", "linked_targets"})


def format_finance_note(calc: dict[str, Any]) -> str | None:
    """Turn deterministic core/finance/ tool output into one readable worked-number sentence."""
    op = calc.get("operation")
    if op == "present_value":
        return (
            f"Worked check (done by the calculator): $120,000 arriving in Year 10 at 8.5% "
            f"discounts to ${calc['present_value']:,.2f} today."
        )
    if op == "price_bond":
        return (
            f"Worked check (done by the calculator): a $1,000 bond paying a {calc['coupon_rate_pct']}% coupon "
            f"at a {calc['yield_pct']}% market yield trades at ${calc['price']:,.2f} "
            f"({calc['price_as_pct_of_par']}% of par)."
        )
    if op == "clean_risk_free_rate":
        return (
            f"Worked check (done by the calculator): {calc['government_bond_yield_pct']}% government bond yield "
            f"minus {calc['sovereign_default_spread_pct']}% default spread leaves a "
            f"{calc['clean_risk_free_rate_pct']}% clean risk-free rate."
        )
    if op == "cost_of_equity":
        return (
            f"Worked check (done by the calculator): 4.25% + 0.62 x 4.33% = {calc['cost_of_equity_pct']}% "
            "cost of equity."
        )
    if op == "wacc":
        return (
            f"Worked check (done by the calculator): {calc['equity_weight_pct']}% equity at "
            f"{calc['cost_of_equity_pct']}% blended with {calc['debt_weight_pct']}% debt at "
            f"{calc['after_tax_cost_of_debt_pct']}% after tax gives a WACC of {calc['wacc_pct']}%."
        )
    if op == "cash_flow_waterfall":
        scale = str(calc.get("unit_scale") or calc.get("unit_label") or "dollars")
        rev = format_money_compact(float(calc["revenue"]), scale)
        after_tax = format_money_compact(float(calc["after_tax_ebit"]), scale)
        reinv = format_money_compact(float(calc["net_reinvestment"]), scale)
        fcff = format_money_compact(float(calc["fcff"]), scale)
        return (
            f"Worked check (done by the calculator): {rev} revenue generates "
            f"{after_tax} after-tax EBIT; subtracting {reinv} "
            f"net reinvestment leaves {fcff} FCFF ({calc['fcff_margin_pct']:.2f}% FCFF margin)."
        )
    if op == "fcff_valuation":
        if calc.get("valuation_status") == "invalid_terminal_growth" or calc.get("value_per_share") is None:
            return (
                "Worked check (done by the calculator): terminal growth meets or exceeds WACC, so the perpetuity "
                "denominator (WACC - g) breaks and intrinsic value is undefined."
            )
        scale = str(calc.get("unit_scale") or calc.get("unit_label") or "dollars")
        share_unit = str(calc.get("share_unit_label") or "per share").strip()
        unit_suffix = "/share" if "share" in share_unit.lower() else f" {share_unit}"
        op_val = format_money_compact(float(calc["operating_value"]), scale)
        eq_val = format_money_compact(float(calc["equity_value"]), scale)
        tv_share = calc.get("terminal_share_pct") or 0.0
        gap = calc.get("gap_to_price_pct")
        gap_clause = f"; gap vs market {gap:+.1f}%" if isinstance(gap, (int, float)) else ""
        return (
            f"Worked check (done by the calculator): intrinsic value is ${calc['value_per_share']:,.2f}{unit_suffix} "
            f"(operating value {op_val}, equity value {eq_val}, "
            f"terminal value {tv_share:.1f}% of firm value{gap_clause})."
        )
    if op == "fcff_tornado":
        bars = calc.get("bars")
        base_vps = calc.get("base_value_per_share")
        if isinstance(bars, (list, tuple)) and bars and isinstance(base_vps, (int, float)):
            share_unit = str(calc.get("share_unit_label") or "per share").strip()
            unit_suffix = "/share" if "share" in share_unit.lower() else f" {share_unit}"
            swing_suffix = "/sh" if "share" in share_unit.lower() else f" {share_unit}"
            top = ", ".join(
                f"{bar['label']} (${bar['swing_dollars']:,.2f}{swing_suffix} swing)"
                for bar in bars[:3]
                if isinstance(bar, dict) and "label" in bar and "swing_dollars" in bar
            )
            return (
                f"Worked check (done by the calculator): baseline ${base_vps:,.2f}{unit_suffix} — "
                f"top value drivers by swing are {top}."
            )
    return None


def _as_float(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


def _widget_title(name: str) -> str:
    spec = REGISTRY.get(name)
    if spec is not None:
        return spec.title
    return _CAMEL_BOUNDARY.sub(" ", name)


def _humanize_key(key: str) -> tuple[str, bool]:
    is_pct = key.endswith("_pct")
    base = key[:-4] if is_pct else key
    for suffix in ("_id", "_key"):
        if base.endswith(suffix):
            base = base[: -len(suffix)]
    words = [_ACRONYMS.get(part.lower(), part.lower()) for part in base.split("_") if part]
    return (" ".join(words) if words else key), is_pct


def _format_value(
    value: Any,
    *,
    is_pct: bool = False,
    key: str | None = None,
    unit_scale: str = "dollars",
) -> str:
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, (int, float)):
        if not is_pct and key and is_money_key(key):
            return format_money_field(key, float(value), unit_scale=unit_scale)
        num = f"{float(value):,.2f}"
        if "." in num:
            num = num.rstrip("0").rstrip(".")
        return f"{num}%" if is_pct else num
    if isinstance(value, str):
        cleaned = value.replace("_", " ").strip()
        return cleaned or "blank"
    return str(value)


def _format_snapshot(snapshot: dict[str, Any], *, unit_scale: str = "dollars") -> str:
    parts: list[str] = []
    for key, val in snapshot.items():
        if key in _SKIP_SNAPSHOT_KEYS or val is None or isinstance(val, (list, dict)):
            continue
        label, is_pct = _humanize_key(key)
        parts.append(f"{label} {_format_value(val, is_pct=is_pct, key=key, unit_scale=unit_scale)}")
        if len(parts) == 3:
            break
    return ", ".join(parts)


def compose_widget_reaction(widget_summary: WidgetStateSummary, deps: TutorDeps) -> Paragraph | None:
    """Build a plain-English reaction to the latest interaction, interrogating valuation assumptions (§6.5)."""
    ev = widget_summary.latest_event
    if ev is None:
        return None
    concept_id = deps.active_concept_id
    title = _widget_title(ev.widget)
    preset_override = ev.new_value if ev.control == "preset_id" and isinstance(ev.new_value, str) else None
    unit_scale = resolve_widget_unit_scale(
        ev.widget,
        payload=ev.output_snapshot,
        widget_state=deps.widget_states.get(ev.widget),
        preset_id=preset_override,
        mounts=(*deps.beat.widgets, *deps.previous_step_mounts),
    )
    control_label, is_pct = _humanize_key(ev.control)
    old_str = _format_value(ev.old_value, is_pct=is_pct, key=ev.control, unit_scale=unit_scale)
    new_str = _format_value(ev.new_value, is_pct=is_pct, key=ev.control, unit_scale=unit_scale)
    snap_text = _format_snapshot(ev.output_snapshot, unit_scale=unit_scale)
    snap_clause = f" That moved the result to {snap_text}." if snap_text else ""

    if ev.widget == "ValuationModel":
        new_num = _as_float(ev.new_value)
        wacc_num = _as_float(deps.widget_states.get("ValuationModel", {}).get("wacc_pct"))
        if ev.output_snapshot.get("valuation_status") == "invalid_terminal_growth" or (
            ev.control == "terminal_growth_pct" and new_num is not None and wacc_num is not None and new_num >= wacc_num
        ):
            return Paragraph(
                text=(
                    f"Stop and look at the {title}: you moved {control_label} to {new_str}, which meets or "
                    "exceeds WACC so the perpetuity denominator (WACC - g) breaks. Bring terminal growth below WACC "
                    f"and below the {US_RISK_FREE_FLOOR_PCT}% risk-free rate, then state why that ceiling holds."
                ),
                terms=[concept_id, "concept.terminal_value_gordon", "concept.risk_free_rate"],
                source_refs=[],
            )
        if ev.control == "terminal_growth_pct" and new_num is not None and new_num > US_RISK_FREE_FLOOR_PCT:
            return Paragraph(
                text=(
                    f"You set terminal growth to {new_num:.2f}%, above the {US_RISK_FREE_FLOOR_PCT}% risk-free rate — "
                    f"do you see why that can't hold forever?{snap_clause} No single company can outgrow the economy "
                    "in perpetuity; defend your cap or lower terminal growth to at most the risk-free rate."
                ),
                terms=[concept_id, "concept.terminal_value_gordon", "concept.risk_free_rate"],
                source_refs=[],
            )
        if deps.session.is_capstone:
            return Paragraph(
                text=(
                    f"Capstone defense check on the {title}: you moved {control_label} from {old_str} to "
                    f"{new_str}.{snap_clause} I won't supply your inputs — what real operating evidence "
                    "justifies that assumption, and how exposed is your valuation if it slips?"
                ),
                terms=[concept_id, "concept.sensitivity_and_value_drivers"],
                source_refs=[],
            )
        return Paragraph(
            text=(
                f"In the {title}, you moved {control_label} from {old_str} to {new_str}.{snap_clause} "
                "Does your business narrative actually support that input, or did it just move value per share?"
            ),
            terms=[concept_id],
            source_refs=[],
        )

    if ev.widget == "SensitivityTornado":
        return Paragraph(
            text=(
                f"In the {title}, you looked at {control_label} (from {old_str} to {new_str}).{snap_clause} "
                "Focus your diligence on the widest top bars — small errors there swamp everything at the bottom."
            ),
            terms=[concept_id, "concept.sensitivity_and_value_drivers"],
            source_refs=[],
        )

    return Paragraph(
        text=(
            f"Looking at what you just tried in the {title}: you moved {control_label} from "
            f"{old_str} to {new_str}.{snap_clause} Notice how sensitive the result is to that single lever."
        ),
        terms=[concept_id],
        source_refs=[],
    )


def capstone_interrogation_paragraph(deps: TutorDeps) -> Paragraph | None:
    """In Capstone mode, prompt the learner to defend their three load-bearing assumptions (§3, §1.3 #7)."""
    if not deps.session.is_capstone:
        return None
    return Paragraph(
        text=(
            "Capstone rule: you own the model and I interrogate it rather than filling in numbers for you. "
            "State the three assumptions your valuation depends on most (typically WACC, operating margin, and "
            "reinvestment or terminal growth) and explain what real evidence would force you to revise each one."
        ),
        terms=[
            "concept.capstone_business_valuation",
            "concept.sensitivity_and_value_drivers",
            "concept.narrative_and_numbers",
        ],
        source_refs=[],
    )
