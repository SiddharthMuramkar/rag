"""Deterministic model_task recomputation and isolated interpretation rubric grading (§4.2, §7.5, §8.3)."""

from __future__ import annotations

import math
from typing import Any

from assessment.ports import RubricGraderPort
from assessment.remediation import meets_pass_threshold
from core.domain import (
    CriterionScore,
    InterpretationItem,
    ItemGrade,
    ModelTaskItem,
    RemediationTarget,
    Response,
    SessionId,
)
from core.finance.sensitivity import FcffModelInputs, compute_cash_flow_waterfall, compute_fcff_model
from core.finance.tvm_bonds import price_bond
from core.finance.wacc import compute_cost_of_equity, compute_wacc


def append_explanation(justification: str, explanation: str | None) -> str:
    """Append Damodaran's official worked solution explanation to a post-submit ItemGrade justification."""
    if explanation and explanation.strip():
        return f"{justification}\n\nOfficial solution: {explanation.strip()}"
    return justification


def _metric_text(metric: str, value: float | None) -> str:
    """Plain words for one recomputed number, e.g. 'wacc_pct' 7.5 -> 'WACC 7.5%'."""
    label = metric.removesuffix("_pct").replace("_", " ").replace("wacc", "WACC")
    if value is None or not math.isfinite(value):
        return f"{label} could not be worked out"
    return f"{label} {value:g}{'%' if metric.endswith('_pct') else ''}"


def recompute_model_metrics(widget_name: str, merged: dict[str, Any]) -> dict[str, float]:
    """Deterministically compute finance model outputs via core/finance/ so spoofed values fail (§7.5, §8.1)."""
    if widget_name == "WaccAssembler":
        rf = float(merged["risk_free_rate_pct"])
        beta = float(merged["beta"])
        erp = float(merged["equity_risk_premium_pct"])
        kd = float(merged["pre_tax_cost_of_debt_pct"])
        tax = float(merged["tax_rate_pct"])
        wd = float(merged["debt_weight_pct"])
        res = compute_wacc(
            risk_free_rate_pct=rf,
            beta=beta,
            equity_risk_premium_pct=erp,
            pre_tax_cost_of_debt_pct=kd,
            tax_rate_pct=tax,
            debt_weight_pct=wd,
        )
        return {
            "risk_free_rate_pct": rf,
            "beta": beta,
            "equity_risk_premium_pct": erp,
            "pre_tax_cost_of_debt_pct": res.pre_tax_cost_of_debt_pct,
            "tax_rate_pct": tax,
            "debt_weight_pct": res.debt_weight_pct,
            "equity_weight_pct": res.equity_weight_pct,
            "cost_of_equity_pct": res.cost_of_equity_pct,
            "after_tax_cost_of_debt_pct": res.after_tax_cost_of_debt_pct,
            "wacc_pct": res.wacc_pct,
        }
    if widget_name == "BondBuilder":
        face = float(merged["face_value"])
        coupon = float(merged["coupon_rate_pct"])
        maturity = int(round(float(merged["maturity_years"])))
        yld = float(merged["yield_pct"])
        bond = price_bond(
            face_value=face,
            coupon_rate_pct=coupon,
            maturity_years=maturity,
            yield_pct=yld,
        )
        return {
            "face_value": bond.face_value,
            "coupon_rate_pct": bond.coupon_rate_pct,
            "maturity_years": float(bond.maturity_years),
            "yield_pct": bond.yield_pct,
            "annual_coupon": bond.annual_coupon,
            "price": bond.price,
            "price_as_pct_of_par": bond.price_as_pct_of_par,
        }
    if widget_name == "CostOfEquityBuilder":
        rf = float(merged["risk_free_rate_pct"])
        beta = float(merged["beta"])
        erp = float(merged["equity_risk_premium_pct"])
        ke = compute_cost_of_equity(
            risk_free_rate_pct=rf,
            beta=beta,
            equity_risk_premium_pct=erp,
        )
        return {
            "risk_free_rate_pct": rf,
            "beta": beta,
            "equity_risk_premium_pct": erp,
            "risk_premium_component_pct": round(beta * erp, 4),
            "cost_of_equity_pct": ke,
        }
    if widget_name == "CashFlowWaterfall":
        wf = compute_cash_flow_waterfall(
            revenue=float(merged["revenue"]),
            operating_margin_pct=float(merged["operating_margin_pct"]),
            tax_rate_pct=float(merged["tax_rate_pct"]),
            da_pct_of_revenue=float(merged["da_pct_of_revenue"]),
            capex_pct_of_revenue=float(merged["capex_pct_of_revenue"]),
            wc_change_pct_of_revenue=float(merged["wc_change_pct_of_revenue"]),
        )
        return {
            "revenue": wf.revenue,
            "ebit": wf.ebit,
            "after_tax_ebit": wf.after_tax_ebit,
            "net_reinvestment": wf.net_reinvestment,
            "fcff": wf.fcff,
            "fcff_margin_pct": wf.fcff_margin_pct,
        }
    if widget_name == "ValuationModel":
        val = compute_fcff_model(
            FcffModelInputs(
                base_revenue=float(merged["base_revenue"]),
                revenue_growth_yr1_5_pct=float(merged["revenue_growth_yr1_5_pct"]),
                target_operating_margin_pct=float(merged["target_operating_margin_pct"]),
                tax_rate_pct=float(merged["tax_rate_pct"]),
                sales_to_capital_ratio=float(merged["sales_to_capital_ratio"]),
                wacc_pct=float(merged["wacc_pct"]),
                terminal_growth_pct=float(merged["terminal_growth_pct"]),
                terminal_roic_pct=float(merged.get("terminal_roic_pct", merged["wacc_pct"])),
                excess_cash=float(merged["excess_cash"]),
                debt=float(merged["debt"]),
                shares_outstanding=float(merged["shares_outstanding"]),
                current_market_price=float(merged.get("current_market_price", 0.0)),
            )
        )
        out: dict[str, float] = {
            "revenue_growth_yr1_5_pct": float(merged["revenue_growth_yr1_5_pct"]),
            "target_operating_margin_pct": float(merged["target_operating_margin_pct"]),
            "tax_rate_pct": float(merged["tax_rate_pct"]),
            "sales_to_capital_ratio": float(merged["sales_to_capital_ratio"]),
            "wacc_pct": float(merged["wacc_pct"]),
            "terminal_growth_pct": float(merged["terminal_growth_pct"]),
            "pv_explicit_fcff": val.pv_explicit_fcff,
            "terminal_fcff": val.terminal_fcff,
        }
        if val.terminal_value is not None:
            out["terminal_value"] = val.terminal_value
        if val.pv_terminal_value is not None:
            out["pv_terminal_value"] = val.pv_terminal_value
        if val.operating_value is not None:
            out["operating_value"] = val.operating_value
        if val.equity_value is not None:
            out["equity_value"] = val.equity_value
        if val.value_per_share is not None:
            out["value_per_share"] = val.value_per_share
        if val.terminal_share_pct is not None:
            out["terminal_share_pct"] = val.terminal_share_pct
        if val.gap_to_price_pct is not None:
            out["gap_to_price_pct"] = val.gap_to_price_pct
        return out
    raise ValueError(f"Unsupported model_task widget {widget_name!r}")


def grade_model_task(item: ModelTaskItem, response: Response | None) -> ItemGrade:
    """Recompute finance outputs from submitted widget controls and verify expected_assertions within tolerance."""
    if response is None or not response.answer:
        reason = "No numbers were entered for this question."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    widget_name = str(item.initial_props.get("widget", ""))
    raw_inputs = response.answer.get("inputs")
    submitted: dict[str, Any] = raw_inputs if isinstance(raw_inputs, dict) else response.answer
    merged: dict[str, Any] = {**item.initial_props, **submitted}
    try:
        computed = recompute_model_metrics(widget_name, merged)
    except (KeyError, TypeError, ValueError):
        reason = "Some of the numbers entered could not be used, so this answer could not be checked."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    failures: list[str] = []
    for metric, expected in item.expected_assertions.items():
        actual = computed.get(metric)
        if actual is None or not math.isfinite(actual) or abs(actual - expected) > item.tolerance:
            expected_text = _metric_text(metric, expected)
            margin = f"{item.tolerance:g}{'%' if metric.endswith('_pct') else ''}"
            failures.append(f"{_metric_text(metric, actual)} (it should be {expected_text}, give or take {margin})")

    if not failures:
        summary = ", ".join(_metric_text(k, computed[k]) for k in item.expected_assertions)
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=True,
            justification=append_explanation(f"Your numbers check out: {summary}.", item.explanation),
        )

    reason = "; ".join(failures)
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=False,
        justification=append_explanation(f"Your numbers don't match yet: {reason}.", item.explanation),
        remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
    )


def grade_interpretation(
    item: InterpretationItem,
    response: Response | None,
    *,
    rubric_grader: RubricGraderPort,
    session_id: SessionId | None,
) -> ItemGrade:
    """Grade an open-ended filing interpretation strictly via RubricGraderPort (Item + Rubric + Response only)."""
    text = str(response.answer.get("text", "")).strip() if response else ""
    if not text:
        zero_scores = [
            CriterionScore(
                criterion_id=c.criterion_id,
                points_awarded=0,
                max_points=c.max_points,
                justification="No written answer was given for this part.",
            )
            for c in item.rubric
        ]
        reason = "No written answer was given."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            criterion_scores=zero_scores,
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    graded = rubric_grader.grade_interpretation(item=item, response_text=text, session_id=session_id)
    scores_by_id = {cs.criterion_id: cs for cs in graded.criterion_scores}
    normalized_scores: list[CriterionScore] = []
    awarded = 0
    total_max = 0
    for crit in item.rubric:
        found = scores_by_id.get(crit.criterion_id)
        pts = min(max(found.points_awarded, 0), crit.max_points) if found else 0
        just = found.justification if found else "This part wasn't covered in your answer."
        normalized_scores.append(
            CriterionScore(
                criterion_id=crit.criterion_id,
                points_awarded=pts,
                max_points=crit.max_points,
                justification=just,
            )
        )
        awarded += pts
        total_max += crit.max_points

    passed = meets_pass_threshold(awarded, total_max)
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=passed,
        justification=append_explanation(graded.justification, item.explanation),
        criterion_scores=normalized_scores,
        remediation=(
            None if passed else RemediationTarget(concept_id=item.remediation_concept_id, reason=graded.justification)
        ),
    )
