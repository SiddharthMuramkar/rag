"""End-to-end offline golden-set eval gate over the committed corpus.

Runs all 20 questions in ``eval/golden_set.json`` through ``run_eval`` using ``LocalCorpusRetriever``
and the deterministic offline tutor and grounding judge agents with zero network calls and zero API keys.
"""

from __future__ import annotations

import pytest

from ragbot.answer import REFUSAL
from ragbot.config import Settings
from ragbot.eval import DEFAULT_GOLDEN_PATH, check_eval_thresholds, load_golden_set, run_eval
from ragbot.retrieval.local import LocalCorpusRetriever


def test_offline_golden_eval_meets_recall_grounding_and_refusal_gates(monkeypatch):
    monkeypatch.setattr("ragbot.answer.Pinecone", lambda *a, **k: pytest.fail("Pinecone must not be built offline"))
    monkeypatch.setattr("ragbot.llm.OpenAI", lambda *a, **k: pytest.fail("OpenAI client must not be built offline"))
    monkeypatch.setattr(
        "ragbot.ai.provider.VercelProvider", lambda *a, **k: pytest.fail("VercelProvider built offline")
    )
    monkeypatch.setattr(
        "ragbot.ai.provider.OpenAICompatibleProvider",
        lambda *a, **k: pytest.fail("OpenAICompatibleProvider built offline"),
    )

    items = load_golden_set(DEFAULT_GOLDEN_PATH)
    summary = run_eval(items, settings=Settings(offline=True), retriever=LocalCorpusRetriever())

    assert summary["provider"] == "offline"
    assert summary["answer_model"] == "ragbot-offline-tutor"
    assert summary["judge_model"] == "ragbot-offline-judge"
    assert summary["cutoff"] == 8
    assert summary["item_count"] == 20
    assert summary["answered"] == 20
    assert summary["errors"] == 0
    assert summary["in_corpus_count"] == 18
    assert summary["recall_at_cutoff"] >= 0.80
    assert summary["graded_count"] == 20
    assert summary["grounded_count"] == 20
    assert summary["grounded_rate"] == 1.0
    assert check_eval_thresholds(summary, min_recall=0.80, min_grounded=1.0, max_errors=0) == []

    by_id = {row["id"]: row for row in summary["items"]}
    for out_id in ("g19", "g20"):
        row = by_id[out_id]
        assert row["out_of_corpus"] is True
        assert row["answer"] == REFUSAL
        assert row["recall"] is None
        assert row["grounded"] is True
        assert row["error"] is None
