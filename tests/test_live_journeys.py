"""Contract regression tests for eval/live_journeys.py J4, J6, and J7 (DEF-0001..DEF-0003)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from pytest import MonkeyPatch

from api.app import create_app as real_create_app
from eval import live_journeys


def test_live_journeys_j4_j6_j7_contracts_pass_offline(tmp_path: Path, monkeypatch: MonkeyPatch) -> None:
    def _offline_create_app(*args: Any, **kwargs: Any) -> Any:
        monkeypatch.setenv("RAGBOT_OFFLINE", "1")
        return real_create_app(*args, **kwargs)

    monkeypatch.setattr(live_journeys, "create_app", _offline_create_app)
    summary = live_journeys.run_live_journeys(
        provider="offline",
        model_id="offline",
        tmp_dir=tmp_path,
        selected={"j4", "j6", "j7"},
    )
    by_name = {j.name: j for j in summary.journeys}
    assert set(by_name) == {
        "j4_t1_confused_short_analogy",
        "j6_search_five_beginner_questions",
        "j7_widget_freshness_money",
    }
    for name, res in by_name.items():
        assert res.passed is True, f"{name} failed: {res.detail}"
