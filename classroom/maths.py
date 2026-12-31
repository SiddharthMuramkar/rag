"""The tutor's calculator, so that no number in a reply is ever worked out by the model itself.

It reads one sum in the same small formula language the pictures use. The finance names a picture does not
have (a bond, the cost of equity, the cost of capital) are worked out by `core/finance/`, which thinks in whole percent.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable

from core.finance import compute_cost_of_equity, compute_wacc, price_bond
from core.scene.expr import FormulaError, Node, Value, evaluate, parse_formula
from core.scene.functions import FUNCTIONS
from core.scene.text import format_value

MAX_SUM_CHARS = 200
CALCULATOR_HELP = (
    "Work out one sum exactly. Use it whenever a reply needs a number that is not already in the picture. "
    "Write plain maths with numbers, 8%, + - * / ^ and brackets, for example `30000 * 8%`. You may also use: "
    "pv(amount, rate, years), fv(amount, rate, years), annuity(amount, rate, years), perp(amount, rate, growth), "
    "npv(rate, [cash flows]), irr([cash flows]), round(x, digits), bond(face, coupon_rate, years, market_rate), "
    "cost_of_equity(safe_rate, beta, premium), cost_of_capital(cost_of_equity, loan_rate, tax_rate, debt_share)."
)
_CANNOT_READ = "That sum could not be read. Use numbers, + - * / ^ and the listed functions, or leave the number out."
_NO_ANSWER = "That sum has no sensible answer. Leave the number out."
_DOLLARS = re.compile(r"\$\s*(\d{1,3}(?:,\d{3})+)")
_THOUSANDS = re.compile(r"(?<=\d),(?=\d{3}\b)")


class _ImpossibleAnswer(FormulaError):
    """Raised by calculator finance wrappers when the exact answer overflows or is non-finite."""


def _guard(fn: Callable[..., float]) -> Callable[..., float]:
    def _wrapped(*args: float) -> float:
        try:
            out = fn(*args)
        except ArithmeticError as exc:
            raise _ImpossibleAnswer(str(exc)) from exc
        if not math.isfinite(out):
            raise _ImpossibleAnswer("non-finite")
        return out

    return _wrapped


def _bond(face: float, coupon: float, years: float, market_rate: float) -> float:
    return price_bond(
        face_value=face,
        coupon_rate_pct=coupon * 100,
        maturity_years=int(years),
        yield_pct=market_rate * 100,
    )


def _cost_of_equity(safe_rate: float, beta: float, premium: float) -> float:
    percent = compute_cost_of_equity(
        risk_free_rate_pct=safe_rate * 100, beta=beta, equity_risk_premium_pct=premium * 100
    )
    return percent / 100


def _cost_of_capital(cost_of_equity: float, loan_rate: float, tax_rate: float, debt_share: float) -> float:
    mixed = compute_wacc(
        risk_free_rate_pct=cost_of_equity * 100,
        beta=0.0,
        equity_risk_premium_pct=0.0,
        pre_tax_cost_of_debt_pct=loan_rate * 100,
        tax_rate_pct=tax_rate * 100,
        debt_weight_pct=debt_share * 100,
    )
    return mixed.wacc_pct / 100


_CALCULATOR: dict[str, Callable[..., Value]] = {
    **FUNCTIONS,
    "bond": _guard(_bond),
    "cost_of_equity": _guard(_cost_of_equity),
    "cost_of_capital": _guard(_cost_of_capital),
}


def _written(value: float) -> str:
    """Show a result to at most two decimals, and small rates as a percentage too."""
    if value and abs(value) < 1:
        return f"{value:.4g} (that is {format_value(value, '%2')})"
    return format_value(value, "n" if value == int(value) else "n2")


def _is_impossible(node: Node) -> bool:
    """Spot dividing by zero and runaway powers. A picture quietly shows 0 for those; a calculator must refuse."""
    children = [part for part in node[1:] if isinstance(part, tuple)]
    children += [arg for part in node[1:] if isinstance(part, list) for arg in part]
    if any(_is_impossible(child) for child in children):
        return True
    if node[0] not in ("/", "^"):
        return False
    left, right = (float(evaluate(part, {}, _CALCULATOR)) for part in node[1:3])  # type: ignore[arg-type]
    if node[0] == "/":
        return right == 0
    try:
        return not math.isfinite(math.pow(left, right))
    except (OverflowError, ValueError):
        return True


def _as_formula(text: str) -> str:
    """Accept money the way people write it: "$20,000" and "20,000 - 12,000"."""
    text = _DOLLARS.sub(lambda m: m[1].replace(",", ""), text).replace("$", "").replace("×", "*").replace("−", "-")
    return text if "(" in text or "[" in text else _THOUSANDS.sub("", text)


def work_out_sum(text: str) -> str:
    """Work out one sum and say it back with its result. A sum it cannot do gets an explanation, not an error."""
    if len(text) > MAX_SUM_CHARS or "each" in text:
        return _CANNOT_READ
    try:
        sum_ = parse_formula(_as_formula(text))
        if _is_impossible(sum_):
            return _NO_ANSWER
        result = evaluate(sum_, {}, _CALCULATOR)
        answer = ", ".join(map(_written, result)) if isinstance(result, list) else _written(float(result))
    except (_ImpossibleAnswer, ArithmeticError):
        return _NO_ANSWER
    except (LookupError, RecursionError, TypeError, ValueError):
        return _CANNOT_READ
    return f"{text.strip()} = {answer}"
