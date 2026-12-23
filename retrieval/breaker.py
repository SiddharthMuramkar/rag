"""Circuit breaker for hosted search: one failure pauses it, one probe after the pause decides whether it is back."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable


class CircuitBreaker:
    """Decides which requests may use the hosted backend. Every method is safe to call from any thread.

    Closed: everyone may. Open: nobody may until the pause is over. Then exactly one caller gets to probe
    while the others keep using the local index, so a recovering backend is not hit by all of them at once.
    """

    def __init__(self, cooldown_s: float, clock: Callable[[], float] = time.monotonic) -> None:
        self._cooldown_s = cooldown_s
        self._clock = clock
        self._lock = threading.Lock()
        self._retry_at: float | None = None
        self._probing = False
        self._failures_in_a_row = 0

    @property
    def cooldown_s(self) -> float:
        return self._cooldown_s

    @property
    def is_open(self) -> bool:
        with self._lock:
            return self._retry_at is not None

    def allow(self) -> bool:
        """Return True when the caller may use the backend; it must then report `succeeded` or `failed`."""
        with self._lock:
            if self._retry_at is None:
                return True
            if self._probing or self._clock() < self._retry_at:
                return False
            self._probing = True
            return True

    def succeeded(self) -> bool:
        """Close the breaker. Returns True when this success ended an outage."""
        with self._lock:
            recovered = self._retry_at is not None
            self._retry_at = None
            self._probing = False
            self._failures_in_a_row = 0
            return recovered

    def failed(self) -> bool:
        """Open the breaker for one pause. Returns True only for the failure that starts the pause."""
        with self._lock:
            if self._retry_at is not None and not self._probing:
                return False  # another request already reported this outage
            self._retry_at = self._clock() + self._cooldown_s
            self._probing = False
            self._failures_in_a_row += 1
            return True

    def answered_late(self) -> None:
        """An abandoned call did finish. After a first slow answer (a cold connection), let the next caller probe now."""
        with self._lock:
            if self._retry_at is not None and self._failures_in_a_row == 1:
                self._retry_at = min(self._retry_at, self._clock())
