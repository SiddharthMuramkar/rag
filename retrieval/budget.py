"""Time limits for hosted search: one hard budget per question and a pause after a failure."""

from __future__ import annotations

import math
import os
import time
from collections.abc import Callable
from dataclasses import dataclass, field

DEFAULT_SEARCH_BUDGET_S = 1.2
DEFAULT_SEARCH_COOLDOWN_S = 60.0


def _positive_env(name: str, default: float) -> float:
    """Read a positive number from the environment; anything else means the default, never a crash."""
    try:
        value = float(os.getenv(name, "") or default)
    except ValueError:
        return default
    return value if math.isfinite(value) and value > 0 else default


def search_budget_s() -> float:
    """Return the total time a hosted search may take (DIVERSIFIED_SEARCH_BUDGET_S, default 1.2 s)."""
    return _positive_env("DIVERSIFIED_SEARCH_BUDGET_S", DEFAULT_SEARCH_BUDGET_S)


def search_cooldown_s() -> float:
    """Return how long hosted search is left alone after a failure (DIVERSIFIED_SEARCH_COOLDOWN_S, default 60 s)."""
    return _positive_env("DIVERSIFIED_SEARCH_COOLDOWN_S", DEFAULT_SEARCH_COOLDOWN_S)


@dataclass
class Deadline:
    """Counts down one search so that optional extra steps are skipped when there is no time for them."""

    budget_s: float = math.inf
    clock: Callable[[], float] = time.monotonic
    started: float = field(init=False)

    def __post_init__(self) -> None:
        self.started = self.clock()

    def used(self) -> float:
        return self.clock() - self.started

    def left(self) -> float:
        return self.budget_s - self.used()
