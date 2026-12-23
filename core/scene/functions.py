"""Maths available inside picture formulas. Mirrored 1:1 in web/src/lib/scene/functions.ts."""

from __future__ import annotations

import math
from collections.abc import Callable

from core.scene.expr import Value


def round_half_up(x: float, digits: float = 0) -> float:
    """Round the way people expect (0.5 goes up), identically in Python and the browser."""
    p = 10.0 ** int(digits)
    return math.copysign(math.floor(abs(x) * p + 0.5 + 1e-9) / p, x) if x else 0.0


def pv(amount: float, rate: float, years: float) -> float:
    """What a single future amount is worth today."""
    return amount / (1 + rate) ** years


def annuity(amount: float, rate: float, years: float) -> float:
    """What the same amount every year for some years is worth today."""
    return amount * years if rate == 0 else amount * (1 - (1 + rate) ** -years) / rate


def growing(amount: float, growth: float, rate: float, years: float) -> float:
    """What a yearly amount that grows is worth today; `amount` is the first payment, one year away."""
    if abs(rate - growth) < 1e-9:
        return amount * years / (1 + rate)
    return amount * (1 - ((1 + growth) / (1 + rate)) ** years) / (rate - growth)


def perp(amount: float, rate: float, growth: float = 0.0) -> float:
    """What a payment that never stops is worth today; 0 when growth outruns the rate."""
    return amount / (rate - growth) if rate > growth else 0.0


def npv(rate: float, flows: list[float]) -> float:
    """Value today of a list of cash flows, the first one happening now."""
    return sum(cf / (1 + rate) ** t for t, cf in enumerate(flows))


def irr(flows: list[float]) -> float:
    """The yearly return that makes a list of cash flows worth exactly zero today."""
    lo, hi = -0.99, 10.0
    if npv(lo, flows) * npv(hi, flows) > 0:
        return 0.0
    rising = npv(lo, flows) < 0
    for _ in range(100):
        mid = (lo + hi) / 2
        if (npv(mid, flows) < 0) == rising:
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
    return sum(xs) / len(xs) if xs else 0.0


def sd(xs: list[float]) -> float:
    """Sample standard deviation: the typical distance from the average."""
    m = avg(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1)) if len(xs) > 1 else 0.0


def median(xs: list[float]) -> float:
    """The middle value once sorted."""
    s, n = sorted(xs), len(xs)
    return 0.0 if n == 0 else (s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2)


def at(xs: list[float], i: float) -> float:
    """Item i of a list, counting from 0 and never running off the end."""
    return xs[min(max(int(i), 0), len(xs) - 1)] if xs else 0.0


FUNCTIONS: dict[str, Callable[..., Value]] = {
    "abs": lambda x: abs(x),
    "min": lambda *xs: min(xs[0]) if isinstance(xs[0], list) else min(xs),
    "max": lambda *xs: max(xs[0]) if isinstance(xs[0], list) else max(xs),
    "round": round_half_up,
    "floor": lambda x: float(math.floor(x)),
    "ceil": lambda x: float(math.ceil(x)),
    "sqrt": lambda x: math.sqrt(x) if x > 0 else 0.0,
    "exp": lambda x: math.exp(min(x, 700.0)),
    "ln": lambda x: math.log(x) if x > 0 else 0.0,
    "clamp": lambda x, lo, hi: min(max(x, lo), hi),
    "pv": pv,
    "fv": lambda amount, rate, years: amount * (1 + rate) ** years,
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
    "sum": lambda xs: float(sum(xs)),
    "avg": avg,
    "sd": sd,
    "median": median,
    "at": at,
    "len": lambda xs: float(len(xs)),
}
