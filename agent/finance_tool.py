"""Deterministic finance computation tool so the LLM never invents arithmetic (§7.5)."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any, Literal

from core.finance import (
    FcffModelInputs,
    compute_cash_flow_waterfall,
    compute_clean_risk_free_rate,
    compute_cost_of_equity,
    compute_fcff_model,
    compute_fcff_tornado,
    compute_wacc,
    future_value,
    present_value,
    price_bond,
)

FinanceOperation = Literal[
    "present_value",
    "future_value",
    "price_bond",
    "clean_risk_free_rate",
    "cost_of_equity",
    "wacc",
    "cash_flow_waterfall",
    "fcff_valuation",
    "fcff_tornado",
]


def _with_unit_meta(result: dict[str, Any], params: dict[str, Any]) -> dict[str, Any]:
    scale = params.get("unit_scale") or params.get("unit_label")
    if isinstance(scale, str) and scale.strip():
        result["unit_scale"] = scale.strip()
    share_unit = params.get("share_unit_label")
    if isinstance(share_unit, str) and share_unit.strip():
        result["share_unit_label"] = share_unit.strip()
    return result


def tool_compute_finance(operation: FinanceOperation, params: dict[str, Any]) -> dict[str, Any]:
    """Execute deterministic finance math in Python so the LLM never invents arithmetic (§7.5)."""
    if operation == "present_value":
        val = present_value(
            float(params["future_cash_flow"]),
            float(params["discount_rate_pct"]),
            float(params["years"]),
        )
        return _with_unit_meta({"operation": operation, "present_value": val}, params)
    if operation == "future_value":
        val = future_value(
            float(params["present_cash_flow"]),
            float(params["annual_rate_pct"]),
            float(params["years"]),
        )
        return _with_unit_meta({"operation": operation, "future_value": val}, params)
    if operation == "price_bond":
        res = price_bond(
            face_value=float(params["face_value"]),
            coupon_rate_pct=float(params["coupon_rate_pct"]),
            maturity_years=int(params["maturity_years"]),
            yield_pct=float(params["yield_pct"]),
        )
        return _with_unit_meta({"operation": operation, **asdict(res)}, params)
    if operation == "clean_risk_free_rate":
        res_rf = compute_clean_risk_free_rate(
            government_bond_yield_pct=float(params["government_bond_yield_pct"]),
            sovereign_default_spread_pct=float(params["sovereign_default_spread_pct"]),
        )
        return _with_unit_meta({"operation": operation, **asdict(res_rf)}, params)
    if operation == "cost_of_equity":
        ke = compute_cost_of_equity(
            risk_free_rate_pct=float(params["risk_free_rate_pct"]),
            beta=float(params["beta"]),
            equity_risk_premium_pct=float(params["equity_risk_premium_pct"]),
        )
        return _with_unit_meta({"operation": operation, "cost_of_equity_pct": ke}, params)
    if operation == "wacc":
        res_wacc = compute_wacc(
            risk_free_rate_pct=float(params["risk_free_rate_pct"]),
            beta=float(params["beta"]),
            equity_risk_premium_pct=float(params["equity_risk_premium_pct"]),
            pre_tax_cost_of_debt_pct=float(params["pre_tax_cost_of_debt_pct"]),
            tax_rate_pct=float(params["tax_rate_pct"]),
            debt_weight_pct=float(params["debt_weight_pct"]),
        )
        return _with_unit_meta({"operation": operation, **asdict(res_wacc)}, params)
    if operation == "cash_flow_waterfall":
        res_wf = compute_cash_flow_waterfall(
            revenue=float(params["revenue"]),
            operating_margin_pct=float(params["operating_margin_pct"]),
            tax_rate_pct=float(params["tax_rate_pct"]),
            da_pct_of_revenue=float(params["da_pct_of_revenue"]),
            capex_pct_of_revenue=float(params["capex_pct_of_revenue"]),
            wc_change_pct_of_revenue=float(params["wc_change_pct_of_revenue"]),
        )
        return _with_unit_meta({"operation": operation, **asdict(res_wf)}, params)
    if operation in ("fcff_valuation", "fcff_tornado"):
        fcff_in = FcffModelInputs(
            base_revenue=float(params["base_revenue"]),
            revenue_growth_yr1_5_pct=float(params["revenue_growth_yr1_5_pct"]),
            target_operating_margin_pct=float(params["target_operating_margin_pct"]),
            tax_rate_pct=float(params["tax_rate_pct"]),
            sales_to_capital_ratio=float(params["sales_to_capital_ratio"]),
            wacc_pct=float(params["wacc_pct"]),
            terminal_growth_pct=float(params["terminal_growth_pct"]),
            terminal_roic_pct=float(params.get("terminal_roic_pct", params["wacc_pct"])),
            excess_cash=float(params.get("excess_cash", 0.0)),
            debt=float(params.get("debt", 0.0)),
            shares_outstanding=float(params["shares_outstanding"]),
            current_market_price=float(params.get("current_market_price", 0.0)),
        )
        if operation == "fcff_valuation":
            return _with_unit_meta({"operation": operation, **asdict(compute_fcff_model(fcff_in))}, params)
        return _with_unit_meta({"operation": operation, **asdict(compute_fcff_tornado(fcff_in))}, params)
    raise ValueError(f"Unsupported finance operation: {operation!r}")
