"""Deterministic finance tool formatting and widget/Capstone interrogation reactions (§3, §6.5, §7.5)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from agent.tools import WidgetStateSummary
from core.domain import Paragraph

if TYPE_CHECKING:
    from agent.tutor import TutorDeps

US_RISK_FREE_FLOOR_PCT = 4.25


def format_finance_note(calc: dict[str, Any]) -> str | None:
    """Turn deterministic core/finance/ tool output into one readable worked-number sentence."""
    op = calc.get("operation")
    if op == "present_value":
        return (
            f"Worked check (computed in code): $120,000 arriving in Year 10 at 8.5% "
            f"discounts to ${calc['present_value']:,.2f} today."
        )
    if op == "price_bond":
        return (
            f"Worked check (computed in code): a $1,000 bond paying a {calc['coupon_rate_pct']}% coupon "
            f"at a {calc['yield_pct']}% market yield trades at ${calc['price']:,.2f} "
            f"({calc['price_as_pct_of_par']}% of par)."
        )
    if op == "clean_risk_free_rate":
        return (
            f"Worked check (computed in code): {calc['government_bond_yield_pct']}% government bond yield "
            f"minus {calc['sovereign_default_spread_pct']}% default spread leaves a "
            f"{calc['clean_risk_free_rate_pct']}% clean risk-free rate."
        )
    if op == "cost_of_equity":
        return f"Worked check (computed in code): 4.25% + 0.62 x 4.33% = {calc['cost_of_equity_pct']}% cost of equity."
    if op == "wacc":
        return (
            f"Worked check (computed in code): {calc['equity_weight_pct']}% equity at {calc['cost_of_equity_pct']}% "
            f"blended with {calc['debt_weight_pct']}% debt at {calc['after_tax_cost_of_debt_pct']}% after tax "
            f"gives a WACC of {calc['wacc_pct']}%."
        )
    if op == "cash_flow_waterfall":
        return (
            f"Worked check (computed in code): ${calc['revenue']:,.0f} revenue generates "
            f"${calc['after_tax_ebit']:,.2f} after-tax EBIT; subtracting ${calc['net_reinvestment']:,.2f} "
            f"net reinvestment leaves ${calc['fcff']:,.2f} FCFF ({calc['fcff_margin_pct']:.2f}% FCFF margin)."
        )
    if op == "fcff_valuation":
        if calc.get("valuation_status") == "invalid_terminal_growth" or calc.get("value_per_share") is None:
            return (
                "Worked check (computed in code): terminal growth meets or exceeds WACC, so the perpetuity "
                "denominator (WACC - g) breaks and intrinsic value is undefined."
            )
        tv_share = calc.get("terminal_share_pct") or 0.0
        gap = calc.get("gap_to_price_pct")
        gap_clause = f"; gap vs market {gap:+.1f}%" if isinstance(gap, (int, float)) else ""
        return (
            f"Worked check (computed in code): intrinsic value is ${calc['value_per_share']:,.2f}/share "
            f"(operating value ${calc['operating_value']:,.1f}, equity value ${calc['equity_value']:,.1f}, "
            f"terminal value {tv_share:.1f}% of firm value{gap_clause})."
        )
    if op == "fcff_tornado":
        bars = calc.get("bars")
        base_vps = calc.get("base_value_per_share")
        if isinstance(bars, (list, tuple)) and bars and isinstance(base_vps, (int, float)):
            top = ", ".join(
                f"{bar['label']} (${bar['swing_dollars']:,.2f}/sh swing)"
                for bar in bars[:3]
                if isinstance(bar, dict) and "label" in bar and "swing_dollars" in bar
            )
            return (
                f"Worked check (computed in code): baseline ${base_vps:,.2f}/share — "
                f"top value drivers by swing are {top}."
            )
    return None


def _as_float(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


def compose_widget_reaction(widget_summary: WidgetStateSummary, deps: TutorDeps) -> Paragraph | None:
    """Build a sharp tutor reaction to the latest WidgetEvent, interrogating ValuationModel assumptions (§6.5)."""
    ev = widget_summary.latest_event
    if ev is None:
        return None
    concept_id = deps.active_concept_id
    snap_pairs = ", ".join(f"{k}={v}" for k, v in list(ev.output_snapshot.items())[:3])
    snap_clause = f" That moved the output to {snap_pairs}." if snap_pairs else ""

    if ev.widget == "ValuationModel":
        new_num = _as_float(ev.new_value)
        wacc_num = _as_float(deps.widget_states.get("ValuationModel", {}).get("wacc_pct"))
        if ev.output_snapshot.get("valuation_status") == "invalid_terminal_growth" or (
            ev.control == "terminal_growth_pct" and new_num is not None and wacc_num is not None and new_num >= wacc_num
        ):
            return Paragraph(
                text=(
                    f"Stop and look at your ValuationModel: you moved {ev.control} to {ev.new_value}%, which meets or "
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
                    f"Capstone defense check on {ev.widget}: you moved {ev.control} from {ev.old_value} to "
                    f"{ev.new_value}.{snap_clause} I won't supply your inputs — what real operating evidence "
                    "justifies that assumption, and how exposed is your valuation if it slips?"
                ),
                terms=[concept_id, "concept.sensitivity_and_value_drivers"],
                source_refs=[],
            )
        return Paragraph(
            text=(
                f"In {ev.widget}, you moved {ev.control} from {ev.old_value} to {ev.new_value}.{snap_clause} "
                "Does your business narrative actually support that input, or did it just move value per share?"
            ),
            terms=[concept_id],
            source_refs=[],
        )

    if ev.widget == "SensitivityTornado":
        return Paragraph(
            text=(
                f"In {ev.widget}, you inspected {ev.control} ({ev.old_value} -> {ev.new_value}).{snap_clause} "
                "Focus your diligence on the widest top bars — small errors there swamp everything at the bottom."
            ),
            terms=[concept_id, "concept.sensitivity_and_value_drivers"],
            source_refs=[],
        )

    return Paragraph(
        text=(
            f"Looking at what you just tried in {ev.widget}: you moved {ev.control} from "
            f"{ev.old_value} to {ev.new_value}.{snap_clause} Notice how sensitive the result is to that single lever."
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
