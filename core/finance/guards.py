"""What the bond and the cost-of-money sums refuse: a number that isn't one, and an answer too big to write down."""

import math


def finite(value: float, name: str) -> float:
    """The number, unless it's infinite or not a number at all."""
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{name} must be finite")
    return number


def within_reach(answer: float) -> float:
    """The answer, unless it grew past what a number can hold."""
    if not math.isfinite(answer):
        raise OverflowError("the answer is too big to write down")
    return answer
