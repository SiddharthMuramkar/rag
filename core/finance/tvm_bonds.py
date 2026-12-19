"""Deterministic time value of money, bond pricing, and clean risk-free rate math."""

import math
from collections.abc import Sequence
from dataclasses import dataclass

MAX_TVM_YEARS = 200.0
MAX_MATURITY_YEARS = 100
_MAX_BOND_MATURITY_YEARS = MAX_MATURITY_YEARS
MAX_CASH_FLOWS = 100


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


def _finite(value: float, name: str) -> float:
    f = float(value)
    if not math.isfinite(f):
        raise ValueError(f"{name} must be finite")
    return f


def _r(value: float, digits: int = 4) -> float:
    f = float(value)
    if not math.isfinite(f):
        raise OverflowError("financial calculation overflowed finite range")
    return round(f, digits)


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
    future_cash_flow = _finite(future_cash_flow, "future_cash_flow")
    discount_rate_pct = _finite(discount_rate_pct, "discount_rate_pct")
    years = _finite(years, "years")
    if years < 0.0 or years > MAX_TVM_YEARS:
        raise ValueError(f"years must be between 0 and {int(MAX_TVM_YEARS)}")
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    if future_cash_flow == 0.0:
        return 0.0
    pv = future_cash_flow * _discount_factor(rate, years)
    return _r(pv, 2)


def future_value(present_cash_flow: float, annual_rate_pct: float, years: float) -> float:
    """Compound a present cash flow forward (rate in whole percentage points)."""
    present_cash_flow = _finite(present_cash_flow, "present_cash_flow")
    annual_rate_pct = _finite(annual_rate_pct, "annual_rate_pct")
    years = _finite(years, "years")
    if years < 0.0 or years > MAX_TVM_YEARS:
        raise ValueError(f"years must be between 0 and {int(MAX_TVM_YEARS)}")
    rate = annual_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("annual_rate_pct must be greater than -100")
    if present_cash_flow == 0.0:
        return 0.0
    try:
        factor = (1.0 + rate) ** years
    except OverflowError as exc:
        raise OverflowError("compounding factor overflowed finite range") from exc
    if not math.isfinite(factor):
        raise OverflowError("compounding factor overflowed finite range")
    return _r(present_cash_flow * factor, 2)


def discount_cash_flows(
    cash_flows: Sequence[float],
    discount_rate_pct: float,
) -> tuple[float, tuple[CashFlowDiscountRow, ...]]:
    """Discount an annual cash flow series (Year 1..N) and return total PV plus per-year rows."""
    if len(cash_flows) > MAX_CASH_FLOWS:
        raise ValueError(f"cash_flows cannot exceed {MAX_CASH_FLOWS} periods")
    discount_rate_pct = _finite(discount_rate_pct, "discount_rate_pct")
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    rows: list[CashFlowDiscountRow] = []
    total_pv = 0.0
    for year, raw_cf in enumerate(cash_flows, start=1):
        cf = _finite(raw_cf, "cash_flows")
        df = _discount_factor(rate, year)
        pv = cf * df
        total_pv += pv
        rows.append(
            CashFlowDiscountRow(
                year=year,
                cash_flow=_r(cf, 2),
                discount_factor=_r(df, 6),
                present_value=_r(pv, 2),
            )
        )
    return _r(total_pv, 2), tuple(rows)


def price_bond(
    *,
    face_value: float,
    coupon_rate_pct: float,
    maturity_years: int,
    yield_pct: float,
) -> BondValuationResult:
    """Price an annual-coupon plain vanilla bond and produce its cash flow schedule."""
    face_value = _finite(face_value, "face_value")
    coupon_rate_pct = _finite(coupon_rate_pct, "coupon_rate_pct")
    yield_pct = _finite(yield_pct, "yield_pct")
    if face_value <= 0:
        raise ValueError("face_value must be positive")
    if maturity_years <= 0 or maturity_years > MAX_MATURITY_YEARS:
        raise ValueError(f"maturity_years must be between 1 and {MAX_MATURITY_YEARS}")
    annual_coupon = face_value * (coupon_rate_pct / 100.0)
    cash_flows = [annual_coupon + (face_value if yr == maturity_years else 0.0) for yr in range(1, maturity_years + 1)]
    price, schedule = discount_cash_flows(cash_flows, yield_pct)
    return BondValuationResult(
        face_value=_r(face_value, 2),
        coupon_rate_pct=_r(coupon_rate_pct, 4),
        maturity_years=maturity_years,
        yield_pct=_r(yield_pct, 4),
        annual_coupon=_r(annual_coupon, 2),
        price=price,
        price_as_pct_of_par=_r((price / face_value) * 100.0, 2),
        schedule=schedule,
    )


def compute_clean_risk_free_rate(
    *,
    government_bond_yield_pct: float,
    sovereign_default_spread_pct: float,
) -> RiskFreeRateResult:
    """Subtract sovereign default spread from a local government bond yield (Damodaran method)."""
    government_bond_yield_pct = _finite(government_bond_yield_pct, "government_bond_yield_pct")
    sovereign_default_spread_pct = _finite(sovereign_default_spread_pct, "sovereign_default_spread_pct")
    clean = government_bond_yield_pct - sovereign_default_spread_pct
    return RiskFreeRateResult(
        government_bond_yield_pct=_r(government_bond_yield_pct, 4),
        sovereign_default_spread_pct=_r(sovereign_default_spread_pct, 4),
        clean_risk_free_rate_pct=_r(clean, 4),
    )
