"""Deterministic time value of money, bond pricing, and clean risk-free rate math."""

import math
from collections.abc import Sequence
from dataclasses import dataclass

_MAX_BOND_MATURITY_YEARS = 200


@dataclass(frozen=True)
class CashFlowDiscountRow:
    year: int
    cash_flow: float
    discount_factor: float
    present_value: float


@dataclass(frozen=True)
class BondValuationResult:
    face_value: float
    coupon_rate_pct: float
    maturity_years: int
    yield_pct: float
    annual_coupon: float
    price: float
    price_as_pct_of_par: float
    schedule: tuple[CashFlowDiscountRow, ...]


@dataclass(frozen=True)
class RiskFreeRateResult:
    government_bond_yield_pct: float
    sovereign_default_spread_pct: float
    clean_risk_free_rate_pct: float


def _r(value: float, digits: int = 4) -> float:
    return round(float(value), digits)


def _discount_factor(rate: float, years: float) -> float:
    """Compute 1 / (1 + rate)^years safely, returning 0.0 on denominator overflow."""
    if not (math.isfinite(rate) and math.isfinite(years)) or rate <= -1.0:
        raise ValueError("discount_rate_pct must be finite and greater than -100")
    try:
        denom = (1.0 + rate) ** years
    except OverflowError:
        return 0.0
    if math.isinf(denom):
        return 0.0
    if denom == 0.0:
        raise ValueError("discount factor overflowed (rate too negative for horizon)")
    df = 1.0 / denom
    if not math.isfinite(df):
        raise ValueError("discount factor is not finite")
    return df


def present_value(future_cash_flow: float, discount_rate_pct: float, years: float) -> float:
    """Discount a single future cash flow back to today (rate in whole percentage points)."""
    if not (math.isfinite(future_cash_flow) and math.isfinite(discount_rate_pct) and math.isfinite(years)):
        raise ValueError("present_value inputs must be finite")
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    if future_cash_flow == 0.0:
        return 0.0
    pv = future_cash_flow * _discount_factor(rate, years)
    if not math.isfinite(pv):
        raise ValueError("present_value result overflowed")
    return _r(pv, 2)


def future_value(present_cash_flow: float, annual_rate_pct: float, years: float) -> float:
    """Compound a present cash flow forward (rate in whole percentage points)."""
    if not (math.isfinite(present_cash_flow) and math.isfinite(annual_rate_pct) and math.isfinite(years)):
        raise ValueError("future_value inputs must be finite")
    rate = annual_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("annual_rate_pct must be greater than -100")
    if present_cash_flow == 0.0:
        return 0.0
    try:
        factor = (1.0 + rate) ** years
    except OverflowError as exc:
        raise ValueError("future_value result overflowed") from exc
    fv = present_cash_flow * factor
    if not math.isfinite(fv):
        raise ValueError("future_value result overflowed")
    return _r(fv, 2)


def discount_cash_flows(
    cash_flows: Sequence[float],
    discount_rate_pct: float,
) -> tuple[float, tuple[CashFlowDiscountRow, ...]]:
    """Discount an annual cash flow series (Year 1..N) and return total PV plus per-year rows."""
    if not math.isfinite(discount_rate_pct):
        raise ValueError("discount_rate_pct must be finite")
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    rows: list[CashFlowDiscountRow] = []
    total_pv = 0.0
    for year, cf in enumerate(cash_flows, start=1):
        cf_val = float(cf)
        if not math.isfinite(cf_val):
            raise ValueError("cash_flows must be finite")
        df = _discount_factor(rate, year)
        pv = cf_val * df
        if not math.isfinite(pv):
            raise ValueError("discounted cash flow overflowed")
        total_pv += pv
        rows.append(
            CashFlowDiscountRow(
                year=year,
                cash_flow=round(cf_val, 2),
                discount_factor=_r(df, 6),
                present_value=round(pv, 2),
            )
        )
    if not math.isfinite(total_pv):
        raise ValueError("total present value overflowed")
    return round(total_pv, 2), tuple(rows)


def price_bond(
    *,
    face_value: float,
    coupon_rate_pct: float,
    maturity_years: int,
    yield_pct: float,
) -> BondValuationResult:
    """Price an annual-coupon plain vanilla bond and produce its cash flow schedule."""
    if not (math.isfinite(face_value) and math.isfinite(coupon_rate_pct) and math.isfinite(yield_pct)):
        raise ValueError("bond inputs must be finite")
    if face_value <= 0:
        raise ValueError("face_value must be positive")
    if maturity_years <= 0 or maturity_years > _MAX_BOND_MATURITY_YEARS:
        raise ValueError(f"maturity_years must be between 1 and {_MAX_BOND_MATURITY_YEARS}")
    annual_coupon = face_value * (coupon_rate_pct / 100.0)
    cash_flows = [annual_coupon + (face_value if yr == maturity_years else 0.0) for yr in range(1, maturity_years + 1)]
    price, schedule = discount_cash_flows(cash_flows, yield_pct)
    return BondValuationResult(
        face_value=round(face_value, 2),
        coupon_rate_pct=round(coupon_rate_pct, 4),
        maturity_years=maturity_years,
        yield_pct=round(yield_pct, 4),
        annual_coupon=round(annual_coupon, 2),
        price=price,
        price_as_pct_of_par=round((price / face_value) * 100.0, 2),
        schedule=schedule,
    )


def compute_clean_risk_free_rate(
    *,
    government_bond_yield_pct: float,
    sovereign_default_spread_pct: float,
) -> RiskFreeRateResult:
    """Subtract sovereign default spread from a local government bond yield (Damodaran method)."""
    if not (math.isfinite(government_bond_yield_pct) and math.isfinite(sovereign_default_spread_pct)):
        raise ValueError("risk-free rate inputs must be finite")
    clean = government_bond_yield_pct - sovereign_default_spread_pct
    return RiskFreeRateResult(
        government_bond_yield_pct=round(government_bond_yield_pct, 4),
        sovereign_default_spread_pct=round(sovereign_default_spread_pct, 4),
        clean_risk_free_rate_pct=round(clean, 4),
    )
