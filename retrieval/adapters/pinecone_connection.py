"""Settings and lazy connection holder for the Pinecone adapters — zero `pinecone` SDK imports."""

from __future__ import annotations

import os
import threading
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from retrieval.budget import search_budget_s

INGEST_TIMEOUT_S = 60.0
INGEST_RETRIES = 5
# A search is abandoned at the budget; its request may run a little longer so the connection is warm next time.
_SERVING_TIMEOUT_BUDGETS = 3.0


@dataclass(frozen=True)
class PineconeAccess:
    """How to reach Pinecone. Serving fails fast (search has a local fallback); ingestion waits and retries."""

    api_key: str
    timeout_s: float
    max_retries: int

    @classmethod
    def resolve(cls, api_key: str | None, *, label: str, ingest: bool = False) -> PineconeAccess:
        """Read the key once at construction, so a missing key is reported at startup and not by a learner."""
        key = (os.getenv("PINECONE_API_KEY", "") if api_key is None else api_key).strip()
        if not key:
            raise RuntimeError(f"PINECONE_API_KEY is required for {label}")
        if ingest:
            return cls(key, INGEST_TIMEOUT_S, INGEST_RETRIES)
        return cls(key, search_budget_s() * _SERVING_TIMEOUT_BUDGETS, 0)


class Lazy:
    """Creates one SDK object on first use. Building the app must import no SDK and open no connection."""

    def __init__(self, create: Callable[[], Any], ready: Any | None = None) -> None:
        self._create = create
        self._value = ready
        self._lock = threading.Lock()

    def get(self) -> Any:
        if self._value is None:
            with self._lock:
                if self._value is None:
                    self._value = self._create()
        return self._value
