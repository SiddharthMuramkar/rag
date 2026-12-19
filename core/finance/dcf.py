"""Deterministic FCFF valuation, terminal value, and equity bridge math."""

import math
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class TerminalValueResult:
    terminal_value: float | None
    pv_terminal_value: float | None


@dataclass(frozen=True)
class OperatingToEquityBridgeResult:
    operating_value: float
    excess_cash: float
    debt: float
    cross_holdings: float
    minority_interests: float
    equity_value: float
    value_per_share: float | None


@dataclass(frozen=True)
class FcffYearProjection:
    year: int
    revenue: float
    ebit: float
    ebit_after_tax: float
    reinvestment: float
    fcff: float
    pv_fcff: float


@dataclass(frozen=True)
class SimpleFcffValuationResult:
    years: tuple[FcffYearProjection, ...]
    pv_explicit_fcff: float
    terminal_value: float | None
    pv_terminal_value: float | None
    operating_value: float | None
    equity_value: float | None
    value_per_share: float | None
    terminal_share_pct: float | None


def compute_terminal_value(
    *,
    final_year_fcff: float,
    wacc_pct: float,
    terminal_growth_pct: float,
    years_to_terminal: float,
) -> TerminalValueResult:
    """Gordon growth terminal value and PV; returns None pair when WACC <= terminal growth."""
    rate = wacc_pct / 100.0
    growth = terminal_growth_pct / 100.0
    if not (
        math.isfinite(final_year_fcff)
        and math.isfinite(years_to_terminal)
        and math.isfinite(rate)
        and math.isfinite(growth)
        and rate > growth
        and rate > -1.0
    ):
        return TerminalValueResult(terminal_value=None, pv_terminal_value=None)
    tv = (final_year_fcff * (1.0 + growth)) / (rate - growth)
    if not math.isfinite(tv):
        return TerminalValueResult(terminal_value=None, pv_terminal_value=None)
    try:
        denom = (1.0 + rate) ** years_to_terminal
    except OverflowError:
        pv_tv = 0.0
    else:
        if math.isinf(denom):
            pv_tv = 0.0
        elif denom == 0.0:
            return TerminalValueResult(terminal_value=None, pv_terminal_value=None)
        else:
            pv_tv = tv / denom
    if not math.isfinite(pv_tv):
        return TerminalValueResult(terminal_value=None, pv_terminal_value=None)
    return TerminalValueResult(
        terminal_value=round(tv, 2),
        pv_terminal_value=round(pv_tv, 2),
    )


def compute_operating_to_equity_bridge(
    operating_value: float,
    *,
    excess_cash: float = 0.0,
    debt: float = 0.0,
    cross_holdings: float = 0.0,
    minority_interests: float = 0.0,
    shares_outstanding: float | None = None,
) -> OperatingToEquityBridgeResult:
    """Bridge operating-asset value to common equity value and value per share."""
    equity_value = operating_value + excess_cash + cross_holdings - debt - minority_interests
    per_share: float | None = None
    if shares_outstanding is not None and math.isfinite(shares_outstanding) and shares_outstanding > 0:
        per_share = round(equity_value / shares_outstanding, 2)
    return OperatingToEquityBridgeResult(
        operating_value=round(operating_value, 2),
        excess_cash=round(excess_cash, 2),
        debt=round(debt, 2),
        cross_holdings=round(cross_holdings, 2),
        minority_interests=round(minority_interests, 2),
        equity_value=round(equity_value, 2),
        value_per_share=per_share,
    )


def stable_reinvestment_ratio(terminal_growth_pct: float, terminal_roic_pct: float) -> float:
    """Required reinvestment as a fraction of NOPAT, based on stable growth and ROIC."""
    return terminal_growth_pct / terminal_roic_pct if terminal_roic_pct > 1e-4 else 0.0


def compute_simple_fcff_valuation(
    *,
    base_revenue: float,
    annual_growth_rates_pct: Sequence[float],
    annual_operating_margins_pct: Sequence[float],
    tax_rate_pct: float,
    sales_to_capital_ratio: float,
    wacc_pct: float,
    terminal_growth_pct: float,
    terminal_roic_pct: float | None = None,
    excess_cash: float = 0.0,
    debt: float = 0.0,
    shares_outstanding: float | None = None,
) -> SimpleFcffValuationResult:
    """Project explicit-period FCFF, Gordon terminal value, and equity value per share."""
    if len(annual_growth_rates_pct) != len(annual_operating_margins_pct) or not annual_growth_rates_pct:
        raise ValueError("annual_growth_rates_pct and annual_operating_margins_pct must have equal non-zero length")
    if sales_to_capital_ratio <= 0 or not math.isfinite(sales_to_capital_ratio):
        raise ValueError("sales_to_capital_ratio must be positive")
    rate = wacc_pct / 100.0
    if not math.isfinite(rate) or rate <= -1.0:
        raise ValueError("wacc_pct must be greater than -100")
    tax = tax_rate_pct / 100.0
    prev_rev = base_revenue
    projections: list[FcffYearProjection] = []
    pv_sum = 0.0
    for yr, (g_pct, m_pct) in enumerate(
        zip(annual_growth_rates_pct, annual_operating_margins_pct, strict=True), start=1
    ):
        rev = prev_rev * (1.0 + g_pct / 100.0)
        ebit = rev * (m_pct / 100.0)
        ebit_after_tax = ebit * (1.0 - tax) if ebit > 0 else ebit
        reinvestment = max(0.0, rev - prev_rev) / sales_to_capital_ratio
        fcff = ebit_after_tax - reinvestment
        try:
            denom = (1.0 + rate) ** yr
        except OverflowError:
            pv_fcff = 0.0
        else:
            if math.isinf(denom):
                pv_fcff = 0.0
            elif denom == 0.0:
                raise ValueError("wacc_pct discount factor underflowed")
            else:
                pv_fcff = fcff / denom
        if not (math.isfinite(rev) and math.isfinite(fcff) and math.isfinite(pv_fcff)):
            raise ValueError("FCFF projection overflowed to non-finite value")
        pv_sum += pv_fcff
        projections.append(
            FcffYearProjection(
                year=yr,
                revenue=round(rev, 2),
                ebit=round(ebit, 2),
                ebit_after_tax=round(ebit_after_tax, 2),
                reinvestment=round(reinvestment, 2),
                fcff=round(fcff, 2),
                pv_fcff=round(pv_fcff, 2),
            )
        )
        prev_rev = rev

    term_g = terminal_growth_pct / 100.0
    stable_roic_pct = terminal_roic_pct if terminal_roic_pct is not None else wacc_pct
    reinvest_rate = stable_reinvestment_ratio(terminal_growth_pct, stable_roic_pct)
    next_ebit_at = projections[-1].ebit_after_tax * (1.0 + term_g)
    terminal_fcff = next_ebit_at * (1.0 - reinvest_rate)
    if rate <= term_g:
        return SimpleFcffValuationResult(
            years=tuple(projections),
            pv_explicit_fcff=round(pv_sum, 2),
            terminal_value=None,
            pv_terminal_value=None,
            operating_value=None,
            equity_value=None,
            value_per_share=None,
            terminal_share_pct=None,
        )
    tv = terminal_fcff / (rate - term_g)
    try:
        term_denom = (1.0 + rate) ** len(projections)
    except OverflowError:
        pv_tv = 0.0
    else:
        if math.isinf(term_denom):
            pv_tv = 0.0
        elif term_denom == 0.0:
            raise ValueError("terminal discount factor underflowed")
        else:
            pv_tv = tv / term_denom
    if not (math.isfinite(tv) and math.isfinite(pv_tv)):
        raise ValueError("terminal value overflowed to non-finite value")
    op_val = pv_sum + pv_tv
    bridge = compute_operating_to_equity_bridge(
        op_val,
        excess_cash=excess_cash,
        debt=debt,
        shares_outstanding=shares_outstanding,
    )
    term_share = round((pv_tv / op_val) * 100.0, 2) if op_val > 0 else None
    return SimpleFcffValuationResult(
        years=tuple(projections),
        pv_explicit_fcff=round(pv_sum, 2),
        terminal_value=round(tv, 2),
        pv_terminal_value=round(pv_tv, 2),
        operating_value=round(op_val, 2),
        equity_value=bridge.equity_value,
        value_per_share=bridge.value_per_share,
        terminal_share_pct=term_share,
    )
