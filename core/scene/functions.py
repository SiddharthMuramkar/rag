"""Maths available inside picture formulas. Mirrored 1:1 in web/src/lib/scene/functions.ts."""

from __future__ import annotations

import math
from collections.abc import Callable

from core.scene.expr import FormulaError, Value


def _nums(xs: Value) -> list[float]:
    if not isinstance(xs, list):
        raise FormulaError("Expected a list of numbers")
    return xs


def _flatten_nums(xs: tuple[Value, ...]) -> list[float]:
    out: list[float] = []
    for item in xs:
        if isinstance(item, list):
            for v in item:
                if not isinstance(v, (int, float)) or isinstance(v, bool):
                    raise FormulaError("min/max requires numbers")
                out.append(float(v))
        elif isinstance(item, (int, float)) and not isinstance(item, bool):
            out.append(float(item))
        else:
            raise FormulaError("min/max requires numbers")
    if not out:
        raise FormulaError("min/max requires at least one number")
    return out


def round_half_up(x: float, digits: float = 0) -> float:
    """Round the way people expect (0.5 goes up), identically in Python and the browser."""
    if not math.isfinite(x) or not math.isfinite(digits):
        return 0.0
    d = min(max(int(digits), -6), 6)
    p = 10.0**d
    scaled = abs(x) * p
    if not math.isfinite(scaled):
        return 0.0
    r = math.floor(scaled + 0.5 + 1e-9) / p
    return math.copysign(r, x) if r else 0.0


def pv(amount: float, rate: float, years: float) -> float:
    """What a single future amount is worth today."""
    if 1 + rate <= 0:
        return 0.0
    return amount / (1 + rate) ** years


def fv(amount: float, rate: float, years: float) -> float:
    """What an amount today grows to in the future."""
    if 1 + rate <= 0:
        return 0.0
    return amount * (1 + rate) ** years


def annuity(amount: float, rate: float, years: float) -> float:
    """What the same amount every year for some years is worth today."""
    if 1 + rate <= 0:
        return 0.0
    return amount * years if rate == 0 else amount * (1 - (1 + rate) ** -years) / rate


def growing(amount: float, growth: float, rate: float, years: float) -> float:
    """What a yearly amount that grows is worth today; `amount` is the first payment, one year away."""
    if 1 + rate <= 0:
        return 0.0
    if abs(rate - growth) < 1e-9:
        return amount * years / (1 + rate)
    ratio = (1 + growth) / (1 + rate)
    if ratio <= 0:
        return 0.0
    return amount * (1 - ratio**years) / (rate - growth)


def perp(amount: float, rate: float, growth: float = 0.0) -> float:
    """What a payment that never stops is worth today; 0 when growth outruns the rate."""
    return amount / (rate - growth) if rate > growth else 0.0


def npv(rate: float, flows: list[float]) -> float:
    """Value today of a list of cash flows, the first one happening now."""
    items = _nums(flows)
    if 1 + rate <= 0:
        return 0.0
    return sum(cf / (1 + rate) ** t for t, cf in enumerate(items))


def irr(flows: list[float]) -> float:
    """The yearly return that makes a list of cash flows worth exactly zero today."""
    items = _nums(flows)
    if len(items) < 2 or not (any(cf > 0 for cf in items) and any(cf < 0 for cf in items)):
        return 0.0
    lo, hi = -0.99, 10.0
    if npv(lo, items) * npv(hi, items) > 0:
        return 0.0
    rising = npv(lo, items) < 0
    for _ in range(100):
        mid = (lo + hi) / 2
        if (npv(mid, items) < 0) == rising:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def npdf(x: float) -> float:
    """Height of the standard bell curve."""
    return math.exp(-x * x / 2) / math.sqrt(2 * math.pi)


def ncdf(x: float) -> float:
    """Share of the standard bell curve to the left of x (Abramowitz-Stegun, error below 1e-7)."""
    t = 1 / (1 + 0.2316419 * abs(x))
    tail = npdf(x) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
    return 1 - tail if x >= 0 else tail


_A = (
    -39.69683028665376,
    220.9460984245205,
    -275.9285104469687,
    138.357751867269,
    -30.66479806614716,
    2.506628277459239,
)
_B = (-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572)
_C = (
    -0.007784894002430293,
    -0.3223964580411365,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783,
)
_D = (0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416)


def nq(p: float) -> float:
    """Inverse of ncdf: how many standard deviations out a given share sits (Acklam)."""
    p = min(max(p, 1e-9), 1 - 1e-9)
    if p < 0.02425 or p > 0.97575:
        q = math.sqrt(-2 * math.log(min(p, 1 - p)))
        num = ((((_C[0] * q + _C[1]) * q + _C[2]) * q + _C[3]) * q + _C[4]) * q + _C[5]
        out = num / ((((_D[0] * q + _D[1]) * q + _D[2]) * q + _D[3]) * q + 1)
        return out if p < 0.5 else -out
    q = p - 0.5
    r = q * q
    num = (((((_A[0] * r + _A[1]) * r + _A[2]) * r + _A[3]) * r + _A[4]) * r + _A[5]) * q
    return num / (((((_B[0] * r + _B[1]) * r + _B[2]) * r + _B[3]) * r + _B[4]) * r + 1)


def rand(i: float) -> float:
    """Repeatable scatter between 0 and 1, so everyone sees the same picture."""
    s = math.sin(i * 12.9898 + 78.233) * 43758.5453
    return s - math.floor(s)


def call_value(s: float, k: float, t: float, r: float, v: float, q: float = 0.0) -> float:
    """Black-Scholes value of the right to buy at k within t years."""
    if t <= 0 or v <= 0 or s <= 0 or k <= 0:
        return max(s - k, 0.0)
    d1 = (math.log(s / k) + (r - q + v * v / 2) * t) / (v * math.sqrt(t))
    return s * math.exp(-q * t) * ncdf(d1) - k * math.exp(-r * t) * ncdf(d1 - v * math.sqrt(t))


def put_value(s: float, k: float, t: float, r: float, v: float) -> float:
    """Black-Scholes value of the right to sell at k within t years."""
    return call_value(s, k, t, r, v) - s + k * math.exp(-r * t) if t > 0 and v > 0 else max(k - s, 0.0)


def avg(xs: list[float]) -> float:
    """Simple average."""
    items = _nums(xs)
    return sum(items) / len(items) if items else 0.0


def sd(xs: list[float]) -> float:
    """Sample standard deviation: the typical distance from the average."""
    items = _nums(xs)
    m = avg(items)
    return math.sqrt(sum((x - m) ** 2 for x in items) / (len(items) - 1)) if len(items) > 1 else 0.0


def median(xs: list[float]) -> float:
    """The middle value once sorted."""
    items = _nums(xs)
    s, n = sorted(items), len(items)
    return 0.0 if n == 0 else (s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2)


def at(xs: list[float], i: float) -> float:
    """Item i of a list, counting from 0 and never running off the end."""
    items = _nums(xs)
    return items[min(max(int(i), 0), len(items) - 1)] if items else 0.0


FUNCTIONS: dict[str, Callable[..., Value]] = {
    "abs": lambda x: abs(x),
    "min": lambda *xs: min(_flatten_nums(xs)),
    "max": lambda *xs: max(_flatten_nums(xs)),
    "round": round_half_up,
    "floor": lambda x: float(math.floor(x)),
    "ceil": lambda x: float(math.ceil(x)),
    "sqrt": lambda x: math.sqrt(x) if x > 0 else 0.0,
    "exp": lambda x: math.exp(min(x, 700.0)),
    "ln": lambda x: math.log(x) if x > 0 else 0.0,
    "clamp": lambda x, lo, hi: min(max(x, lo), hi),
    "pv": pv,
    "fv": fv,
    "annuity": annuity,
    "growing": growing,
    "perp": perp,
    "npv": npv,
    "irr": irr,
    "npdf": npdf,
    "ncdf": ncdf,
    "nq": nq,
    "rand": rand,
    "gauss": lambda i: nq(rand(i)),
    "call": call_value,
    "put": put_value,
    "sum": lambda xs: float(sum(_nums(xs))),
    "avg": avg,
    "sd": sd,
    "median": median,
    "at": at,
    "len": lambda xs: float(len(_nums(xs))),
}
