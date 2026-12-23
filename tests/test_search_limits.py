"""The small parts behind outage-proof search: time budget, pause, circuit breaker, and per-backend floors."""

from __future__ import annotations

import pytest

from retrieval.breaker import CircuitBreaker
from retrieval.budget import Deadline, search_budget_s, search_cooldown_s
from retrieval.floors import default_floors


def test_each_backend_has_its_own_floors() -> None:
    floors = {
        default_floors(model) for model in ("lexical-hybrid-v1", "pinecone:bge-reranker-v2-m3", "local:everyday-words")
    }
    assert len(floors) == 3
    assert all(0 < relevance < widen < 1 for relevance, widen in floors)


def test_budget_and_pause_come_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("DIVERSIFIED_SEARCH_BUDGET_S", "DIVERSIFIED_SEARCH_COOLDOWN_S"):
        monkeypatch.delenv(name, raising=False)
    assert (search_budget_s(), search_cooldown_s()) == (1.2, 60.0)
    monkeypatch.setenv("DIVERSIFIED_SEARCH_BUDGET_S", "0.8")
    monkeypatch.setenv("DIVERSIFIED_SEARCH_COOLDOWN_S", "15")
    assert (search_budget_s(), search_cooldown_s()) == (0.8, 15.0)
    for nonsense in ("soon", "-1", "0", "nan", "inf"):
        monkeypatch.setenv("DIVERSIFIED_SEARCH_BUDGET_S", nonsense)
        assert search_budget_s() == 1.2


def test_breaker_state_machine() -> None:
    now = [0.0]
    breaker = CircuitBreaker(10, lambda: now[0])
    assert breaker.allow() and breaker.allow()
    assert breaker.failed() is True
    assert breaker.failed() is False  # a second request reporting the same outage
    assert breaker.allow() is False
    now[0] = 10.0
    assert breaker.allow() is True
    assert breaker.allow() is False  # only one probe at a time
    assert breaker.failed() is True
    breaker.answered_late()  # the second failure in a row: no shortcut any more
    assert breaker.allow() is False
    now[0] = 20.0
    assert breaker.allow() is True
    assert breaker.succeeded() is True
    assert breaker.succeeded() is False
    assert breaker.allow() and not breaker.is_open


def test_deadline_counts_down() -> None:
    now = [5.0]
    deadline = Deadline(1.0, lambda: now[0])
    now[0] = 5.4
    assert deadline.used() == pytest.approx(0.4)
    assert deadline.left() == pytest.approx(0.6)
    assert Deadline().left() == float("inf")
