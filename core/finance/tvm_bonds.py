"""What money in the future is worth today, and so what a bond is worth. Rates are in whole percent: 4.5 means 4.5%."""

import math
from collections.abc import Sequence

from core.finance.guards import finite, within_reach

MAX_MATURITY_YEARS = 100


def _discount_factor(rate: float, years: int) -> float:
    """1 / (1 + rate)^years, or 0 when the wait makes it too small to matter."""
    try:
        growth = (1.0 + rate) ** years
    except OverflowError:
        return 0.0
    factor = 1.0 / growth if growth else math.inf
    if not math.isfinite(factor):
        raise ValueError("the rate is too negative for this many years")
    return factor


def discount_cash_flows(cash_flows: Sequence[float], discount_rate_pct: float) -> float:
    """What a yearly row of payments is worth today, the first one a year from now."""
    if len(cash_flows) > MAX_MATURITY_YEARS:
        raise ValueError(f"cash_flows cannot exceed {MAX_MATURITY_YEARS} years")
    rate = finite(discount_rate_pct, "discount_rate_pct") / 100.0
    if rate <= -1.0:
        raise ValueError("discount_rate_pct must be greater than -100")
    today = 0.0
    for year, cash_flow in enumerate(cash_flows, start=1):
        today += within_reach(finite(cash_flow, "cash_flows") * _discount_factor(rate, year))
    return round(within_reach(today), 2)


def price_bond(*, face_value: float, coupon_rate_pct: float, maturity_years: int, yield_pct: float) -> float:
    """What a plain bond is worth: its coupon every year, and its face value with the last one."""
    face_value = finite(face_value, "face_value")
    coupon_rate_pct = finite(coupon_rate_pct, "coupon_rate_pct")
    if face_value <= 0:
        raise ValueError("face_value must be positive")
    if coupon_rate_pct < 0:
        raise ValueError("coupon_rate_pct cannot be negative")
    if not 1 <= maturity_years <= MAX_MATURITY_YEARS:
        raise ValueError(f"maturity_years must be between 1 and {MAX_MATURITY_YEARS}")
    coupon = face_value * (coupon_rate_pct / 100.0)
    price = discount_cash_flows([*[coupon] * (maturity_years - 1), coupon + face_value], yield_pct)
    within_reach(price / face_value * 100.0)  # refuses an absurd coupon on next to nothing
    return price
