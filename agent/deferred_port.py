"""A model port that loads the AI libraries with the first question, not with the app."""

from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any


class DeferredModelPort:
    """Stands in for the real adapter until something needs it, then passes every call through.

    Importing Pydantic AI and the provider SDK takes longer than everything else at startup, and most
    first requests (the map, a lesson page, a health check) never talk to a model.
    """

    def __init__(self, build: Callable[[], Any]) -> None:
        self._build = build
        self._port: Any = None
        self._lock = threading.Lock()

    def resolve(self) -> Any:
        """Return the real adapter, building it once."""
        if self._port is None:
            with self._lock:
                if self._port is None:
                    self._port = self._build()
        return self._port

    # Spelled out because runtime protocol checks look for real methods, not for __getattr__.
    def run_structured(self, **call: Any) -> Any:
        return self.resolve().run_structured(**call)

    def run_structured_stream(self, **call: Any) -> Any:
        return self.resolve().run_structured_stream(**call)

    def __getattr__(self, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        return getattr(self.resolve(), name)


def loaded_port(port: Any) -> Any:
    """Return the real adapter behind a deferred port; any other port comes back unchanged."""
    return port.resolve() if isinstance(port, DeferredModelPort) else port
