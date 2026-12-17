"""Deterministic relative valuation multiples and fundamental implied-multiple checks."""

from dataclasses import dataclass


@dataclass(frozen=True)
class MultiplesSummary:
    enterprise_value: float
    pe_ratio: float | None
    ev_to_ebitda: float | None
    ev_to_sales: float | None
    price_to_book: float | None


def _safe_ratio(num: float, den: float) -> float | None:
    if den <= 1e-9:
        return None
    return round(num / den, 2)


def compute_multiples(
    *,
    market_cap: float,
    total_debt: float,
    cash: float,
    net_income: float,
    ebitda: float,
    revenue: float,
    book_equity: float,
    minority_interest: float = 0.0,
) -> MultiplesSummary:
    """Compute Enterprise Value and core pricing multiples (P/E, EV/EBITDA, EV/Sales, P/B)."""
    ev = market_cap + total_debt + minority_interest - cash
    return MultiplesSummary(
        enterprise_value=round(ev, 2),
        pe_ratio=_safe_ratio(market_cap, net_income),
        ev_to_ebitda=_safe_ratio(ev, ebitda),
        ev_to_sales=_safe_ratio(ev, revenue),
        price_to_book=_safe_ratio(market_cap, book_equity),
    )


def implied_stable_pe(
    *,
    payout_ratio_pct: float,
    cost_of_equity_pct: float,
    stable_growth_pct: float,
) -> float | None:
    """Fundamental P/E = Payout / (Ke - g) for a stable-growth company."""
    ke = cost_of_equity_pct / 100.0
    g = stable_growth_pct / 100.0
    if ke <= g:
        return None
    return round((payout_ratio_pct / 100.0) / (ke - g), 2)


def implied_stable_ev_to_ebitda(
    *,
    tax_rate_pct: float,
    reinvestment_rate_pct: float,
    depreciation_to_ebitda_pct: float,
    wacc_pct: float,
    stable_growth_pct: float,
) -> float | None:
    """Fundamental EV/EBITDA linking taxes, reinvestment, WACC, and growth."""
    wacc = wacc_pct / 100.0
    g = stable_growth_pct / 100.0
    if wacc <= g:
        return None
    t = tax_rate_pct / 100.0
    reinv = reinvestment_rate_pct / 100.0
    da_share = depreciation_to_ebitda_pct / 100.0
    ebit_share = 1.0 - da_share
    fcff_to_ebitda = ebit_share * (1.0 - t) * (1.0 - reinv)
    return round(fcff_to_ebitda / (wacc - g), 2)
