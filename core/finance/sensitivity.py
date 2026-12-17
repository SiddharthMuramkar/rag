"""Deterministic FCFF valuation snapshots, sensitivity tornado ranking, and cash-flow waterfall math."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any

from core.finance.dcf import (
    FcffYearProjection,
    compute_simple_fcff_valuation,
    stable_reinvestment_ratio,
)


@dataclass(frozen=True)
class FcffModelInputs:
    """Explicit inputs for a transparent 5-year FCFF valuation and operating-to-equity bridge."""

    base_revenue: float
    revenue_growth_yr1_5_pct: float
    target_operating_margin_pct: float
    tax_rate_pct: float
    sales_to_capital_ratio: float
    wacc_pct: float
    terminal_growth_pct: float
    terminal_roic_pct: float
    excess_cash: float
    debt: float
    shares_outstanding: float
    current_market_price: float
    projection_years: int = 5


@dataclass(frozen=True)
class FcffValuationDetail:
    """Full deterministic FCFF schedule, Gordon terminal value, equity bridge, and price gap."""

    years: tuple[FcffYearProjection, ...]
    pv_explicit_fcff: float
    terminal_fcff: float
    terminal_reinvestment_rate_pct: float
    terminal_value: float | None
    pv_terminal_value: float | None
    operating_value: float | None
    equity_value: float | None
    value_per_share: float | None
    terminal_share_pct: float | None
    gap_to_price_pct: float | None
    valuation_status: str


@dataclass(frozen=True)
class TornadoDriverBar:
    """One sensitivity driver's low/high intrinsic value per share swing around the base case."""

    driver_key: str
    label: str
    unit: str
    base_input: float
    shock_delta: float
    low_input: float
    high_input: float
    low_value_per_share: float | None
    high_value_per_share: float | None
    min_value_per_share: float | None
    max_value_per_share: float | None
    swing_dollars: float
    swing_pct_of_base: float


@dataclass(frozen=True)
class TornadoAnalysisResult:
    """Sensitivity tornado ranking valuation drivers from largest to smallest impact."""

    base_value_per_share: float | None
    bars: tuple[TornadoDriverBar, ...]
    top_driver_key: str
    top_driver_label: str


@dataclass(frozen=True)
class CashFlowWaterfallResult:
    """Step-by-step Revenue to Free Cash Flow to the Firm (FCFF) bridge."""

    revenue: float
    ebit: float
    taxes_on_ebit: float
    after_tax_ebit: float
    da_addback: float
    capex_outflow: float
    wc_change_outflow: float
    net_reinvestment: float
    fcff: float
    fcff_margin_pct: float
    reinvestment_rate_pct: float


DEFAULT_TORNADO_DRIVERS: tuple[tuple[str, str, str, float], ...] = (
    ("wacc_pct", "Discount Rate (WACC)", "%", 1.0),
    ("target_operating_margin_pct", "Target Operating Margin", "%", 2.0),
    ("revenue_growth_yr1_5_pct", "Year 1-5 Revenue Growth", "%", 2.0),
    ("terminal_growth_pct", "Terminal Growth Rate", "%", 0.5),
    ("sales_to_capital_ratio", "Sales-to-Capital Ratio", "x", 0.5),
    ("tax_rate_pct", "Effective Tax Rate", "%", 3.0),
)


def compute_fcff_model(inputs: FcffModelInputs) -> FcffValuationDetail:
    """Run deterministic 5-year FCFF valuation, terminal value, and equity value per share."""
    n_years = max(1, min(inputs.projection_years, 10))
    growths = [inputs.revenue_growth_yr1_5_pct] * n_years
    margins = [inputs.target_operating_margin_pct] * n_years
    raw = compute_simple_fcff_valuation(
        base_revenue=inputs.base_revenue,
        annual_growth_rates_pct=growths,
        annual_operating_margins_pct=margins,
        tax_rate_pct=inputs.tax_rate_pct,
        sales_to_capital_ratio=inputs.sales_to_capital_ratio,
        wacc_pct=inputs.wacc_pct,
        terminal_growth_pct=inputs.terminal_growth_pct,
        terminal_roic_pct=inputs.terminal_roic_pct,
        excess_cash=inputs.excess_cash,
        debt=inputs.debt,
        shares_outstanding=inputs.shares_outstanding,
    )
    term_g = inputs.terminal_growth_pct / 100.0
    reinv_ratio = stable_reinvestment_ratio(inputs.terminal_growth_pct, inputs.terminal_roic_pct)
    terminal_fcff = round(raw.years[-1].ebit_after_tax * (1.0 + term_g) * (1.0 - reinv_ratio), 2)

    gap_pct: float | None = None
    status = "invalid_terminal_growth"
    if raw.value_per_share is not None:
        if inputs.current_market_price > 0:
            gap_pct = round(
                ((raw.value_per_share - inputs.current_market_price) / inputs.current_market_price) * 100.0,
                2,
            )
            if gap_pct > 5.0:
                status = "undervalued"
            elif gap_pct < -5.0:
                status = "overvalued"
            else:
                status = "fairly_valued"
        else:
            status = "fairly_valued"

    return FcffValuationDetail(
        years=raw.years,
        pv_explicit_fcff=raw.pv_explicit_fcff,
        terminal_fcff=terminal_fcff,
        terminal_reinvestment_rate_pct=round(reinv_ratio * 100.0, 2),
        terminal_value=raw.terminal_value,
        pv_terminal_value=raw.pv_terminal_value,
        operating_value=raw.operating_value,
        equity_value=raw.equity_value,
        value_per_share=raw.value_per_share,
        terminal_share_pct=raw.terminal_share_pct,
        gap_to_price_pct=gap_pct,
        valuation_status=status,
    )


def _clamp_driver(driver_key: str, value: float, inputs: FcffModelInputs) -> float:
    if driver_key == "wacc_pct":
        minimum = min(inputs.wacc_pct, max(2.0, inputs.terminal_growth_pct + 0.5))
        return round(max(minimum, min(25.0, value)), 2)
    if driver_key == "terminal_growth_pct":
        maximum = min(15.0, max(inputs.terminal_growth_pct, inputs.wacc_pct - 0.5))
        return round(max(-2.0, min(maximum, value)), 2)
    if driver_key == "sales_to_capital_ratio":
        return round(max(0.3, min(10.0, value)), 2)
    if driver_key == "tax_rate_pct":
        return round(max(0.0, min(50.0, value)), 2)
    if driver_key == "target_operating_margin_pct":
        return round(max(-10.0, min(60.0, value)), 2)
    return round(max(-10.0, min(50.0, value)), 2)


def compute_fcff_tornado(
    inputs: FcffModelInputs,
    *,
    shock_overrides: dict[str, float] | None = None,
) -> TornadoAnalysisResult:
    """Vary each valuation driver symmetrically and rank by dollar swing in value per share."""
    base = compute_fcff_model(inputs)
    base_vps = base.value_per_share
    overrides = shock_overrides or {}
    bars: list[TornadoDriverBar] = []

    for key, label, unit, default_delta in DEFAULT_TORNADO_DRIVERS:
        delta = abs(float(overrides.get(key, default_delta)))
        base_val = float(getattr(inputs, key))
        low_in = _clamp_driver(key, base_val - delta, inputs)
        high_in = _clamp_driver(key, base_val + delta, inputs)
        low_change: dict[str, Any] = {key: low_in}
        high_change: dict[str, Any] = {key: high_in}
        low_res = compute_fcff_model(replace(inputs, **low_change))
        high_res = compute_fcff_model(replace(inputs, **high_change))
        low_vps = low_res.value_per_share
        high_vps = high_res.value_per_share

        if low_vps is not None and high_vps is not None:
            min_vps = round(min(low_vps, high_vps), 2)
            max_vps = round(max(low_vps, high_vps), 2)
            swing = round(max_vps - min_vps, 2)
            swing_pct = round((swing / base_vps) * 100.0, 2) if base_vps and base_vps > 0 else 0.0
        else:
            min_vps = None
            max_vps = None
            swing = 0.0
            swing_pct = 0.0

        bars.append(
            TornadoDriverBar(
                driver_key=key,
                label=label,
                unit=unit,
                base_input=round(base_val, 2),
                shock_delta=round(delta, 2),
                low_input=low_in,
                high_input=high_in,
                low_value_per_share=low_vps,
                high_value_per_share=high_vps,
                min_value_per_share=min_vps,
                max_value_per_share=max_vps,
                swing_dollars=swing,
                swing_pct_of_base=swing_pct,
            )
        )

    ranked = tuple(sorted(bars, key=lambda b: (-b.swing_dollars, b.driver_key)))
    top = ranked[0]
    return TornadoAnalysisResult(
        base_value_per_share=base_vps,
        bars=ranked,
        top_driver_key=top.driver_key,
        top_driver_label=top.label,
    )


def compute_cash_flow_waterfall(
    *,
    revenue: float,
    operating_margin_pct: float,
    tax_rate_pct: float,
    da_pct_of_revenue: float,
    capex_pct_of_revenue: float,
    wc_change_pct_of_revenue: float,
) -> CashFlowWaterfallResult:
    """Step deterministically from Revenue down to Free Cash Flow to the Firm (FCFF)."""
    if revenue <= 0:
        raise ValueError("revenue must be positive")
    ebit = revenue * (operating_margin_pct / 100.0)
    taxes = ebit * (tax_rate_pct / 100.0) if ebit > 0 else 0.0
    after_tax_ebit = ebit - taxes
    da = revenue * (da_pct_of_revenue / 100.0)
    capex = revenue * (capex_pct_of_revenue / 100.0)
    wc_change = revenue * (wc_change_pct_of_revenue / 100.0)
    net_reinvestment = (capex - da) + wc_change
    fcff = after_tax_ebit - net_reinvestment
    fcff_margin = (fcff / revenue) * 100.0
    reinv_rate = (net_reinvestment / after_tax_ebit) * 100.0 if after_tax_ebit > 1e-6 else 0.0
    return CashFlowWaterfallResult(
        revenue=round(revenue, 2),
        ebit=round(ebit, 2),
        taxes_on_ebit=round(taxes, 2),
        after_tax_ebit=round(after_tax_ebit, 2),
        da_addback=round(da, 2),
        capex_outflow=round(capex, 2),
        wc_change_outflow=round(wc_change, 2),
        net_reinvestment=round(net_reinvestment, 2),
        fcff=round(fcff, 2),
        fcff_margin_pct=round(fcff_margin, 2),
        reinvestment_rate_pct=round(reinv_rate, 2),
    )
