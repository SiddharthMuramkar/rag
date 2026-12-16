"""Deterministic time value of money, bond pricing, and clean risk-free rate math."""

from collections.abc import Sequence
from dataclasses import dataclass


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


def present_value(future_cash_flow: float, discount_rate_pct: float, years: float) -> float:
    """Discount a single future cash flow back to today (rate in whole percentage points)."""
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    return _r(future_cash_flow / ((1.0 + rate) ** years), 2)


def future_value(present_cash_flow: float, annual_rate_pct: float, years: float) -> float:
    """Compound a present cash flow forward (rate in whole percentage points)."""
    rate = annual_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("annual_rate_pct must be greater than -100")
    return _r(present_cash_flow * ((1.0 + rate) ** years), 2)


def discount_cash_flows(
    cash_flows: Sequence[float],
    discount_rate_pct: float,
) -> tuple[float, tuple[CashFlowDiscountRow, ...]]:
    """Discount an annual cash flow series (Year 1..N) and return total PV plus per-year rows."""
    rate = discount_rate_pct / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    rows: list[CashFlowDiscountRow] = []
    total_pv = 0.0
    for year, cf in enumerate(cash_flows, start=1):
        df = 1.0 / ((1.0 + rate) ** year)
        pv = float(cf) * df
        total_pv += pv
        rows.append(
            CashFlowDiscountRow(
                year=year,
                cash_flow=round(float(cf), 2),
                discount_factor=_r(df, 6),
                present_value=round(pv, 2),
            )
        )
    return round(total_pv, 2), tuple(rows)


def price_bond(
    *,
    face_value: float,
    coupon_rate_pct: float,
    maturity_years: int,
    yield_pct: float,
) -> BondValuationResult:
    """Price an annual-coupon plain vanilla bond and produce its cash flow schedule."""
    if face_value <= 0:
        raise ValueError("face_value must be positive")
    if maturity_years <= 0:
        raise ValueError("maturity_years must be at least 1")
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
    clean = government_bond_yield_pct - sovereign_default_spread_pct
    return RiskFreeRateResult(
        government_bond_yield_pct=round(government_bond_yield_pct, 4),
        sovereign_default_spread_pct=round(sovereign_default_spread_pct, 4),
        clean_risk_free_rate_pct=round(clean, 4),
    )
