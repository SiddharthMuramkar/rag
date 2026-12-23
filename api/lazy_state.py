"""App state whose heavy services are built by the first request that needs them."""

from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any

from starlette.datastructures import State


class _Pending:
    """Marks a service that has not been built yet."""

    def __init__(self, build: Callable[[], Any]) -> None:
        self.build = build


class LazyState(State):
    """Starlette's `app.state`, plus `provide(name, build)` for values that are built on first use."""

    def __init__(self) -> None:
        super().__init__()
        # Reentrant: building one service may read another that is pending too.
        super(State, self).__setattr__("_build_lock", threading.RLock())

    def provide(self, name: str, build: Callable[[], Any]) -> None:
        """Register how to build `app.state.<name>`; assigning a value later replaces it as usual."""
        setattr(self, name, _Pending(build))

    def __getattr__(self, key: Any) -> Any:
        value = super().__getattr__(key)
        if not isinstance(value, _Pending):
            return value
        with self._build_lock:
            current = super().__getattr__(key)
            if isinstance(current, _Pending):
                current = current.build()
                setattr(self, key, current)
            return current
