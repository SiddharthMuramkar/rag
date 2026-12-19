"""Deterministic core/finance/ recomputation for legacy widget model_task items (Classes 2-7, §7.5, §8.1)."""

from __future__ import annotations

from typing import Any

from core.finance.sensitivity import FcffModelInputs, compute_cash_flow_waterfall, compute_fcff_model
from core.finance.tvm_bonds import price_bond
from core.finance.wacc import compute_cost_of_equity, compute_wacc


def _legacy_wacc(merged: dict[str, Any]) -> dict[str, float]:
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


def _legacy_valuation(merged: dict[str, Any]) -> dict[str, float]:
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
    for key in (
        "terminal_value",
        "pv_terminal_value",
        "operating_value",
        "equity_value",
        "value_per_share",
        "terminal_share_pct",
        "gap_to_price_pct",
    ):
        attr = getattr(val, key)
        if attr is not None:
            out[key] = attr
    return out


def recompute_model_metrics(widget_name: str, merged: dict[str, Any]) -> dict[str, float]:
    """Deterministically compute legacy widget model outputs via core/finance/ so spoofed values fail (§7.5, §8.1)."""
    if widget_name == "WaccAssembler":
        return _legacy_wacc(merged)
    if widget_name == "BondBuilder":
        bond = price_bond(
            face_value=float(merged["face_value"]),
            coupon_rate_pct=float(merged["coupon_rate_pct"]),
            maturity_years=int(round(float(merged["maturity_years"]))),
            yield_pct=float(merged["yield_pct"]),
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
        return {
            "risk_free_rate_pct": rf,
            "beta": beta,
            "equity_risk_premium_pct": erp,
            "risk_premium_component_pct": round(beta * erp, 4),
            "cost_of_equity_pct": compute_cost_of_equity(
                risk_free_rate_pct=rf,
                beta=beta,
                equity_risk_premium_pct=erp,
            ),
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
        return _legacy_valuation(merged)
    raise ValueError(f"Unsupported model_task widget {widget_name!r}")
