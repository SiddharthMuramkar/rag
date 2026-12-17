"""Live pedagogy benchmark suite over Vercel AI Gateway ONLY (NEVER LithosAI).

Marked ``live`` so offline CI and ``pytest -m "not live"`` never execute it.
When run explicitly with ``pytest -v -m live tests/test_live_pedagogy_eval.py``:
  - Reads ``AI_GATEWAY_API_KEY`` from ``os.environ`` > ``.env.local`` (skips cleanly if absent).
  - Hard-blocks all socket, DNS, httpx, and httpx2 egress to ``api.lithosai.cloud``.
  - Reads ``PEDAGOGY_EVAL_MODEL`` (default ``"deepseek/deepseek-v4.1-flash"``).
  - Runs all 10 curated ``BENCHMARK_CASES`` once against ``LocalCorpusRetriever`` (zero Pinecone spend)
    and verifies every deterministic invariant, zero hallucinations, and Section 6 DoD targets.
"""

from __future__ import annotations

import os
from typing import Any, Literal, cast

import pytest

from ragbot.config import VERCEL_DEFAULT_MODEL
from ragbot.eval_pedagogy import (
    BENCHMARK_CASES,
    DEFAULT_JUDGE_MODEL,
    LITHOSAI_HOST,
    LithosAIGuardError,
    _load_gateway_key,
    block_lithosai,
    build_gateway_settings,
    resolve_judge_model,
    run_pedagogy_benchmark,
)

pytestmark = pytest.mark.live


def _live_candidate_model() -> str:
    return (os.environ.get("PEDAGOGY_EVAL_MODEL") or "").strip() or VERCEL_DEFAULT_MODEL


def _live_judge_model(candidate: str) -> str:
    requested = (os.environ.get("PEDAGOGY_EVAL_JUDGE_MODEL") or "").strip() or DEFAULT_JUDGE_MODEL
    return resolve_judge_model(candidate, requested)


def _live_retriever_mode() -> Literal["local", "pinecone"]:
    raw = (os.environ.get("PEDAGOGY_EVAL_RETRIEVER") or "local").strip().lower()
    if raw not in ("local", "pinecone"):
        pytest.fail(f"PEDAGOGY_EVAL_RETRIEVER must be 'local' or 'pinecone', got {raw!r}")
    return cast(Literal["local", "pinecone"], raw)


@pytest.fixture(scope="module")
def live_pedagogy_report() -> dict[str, Any]:
    gateway_key = _load_gateway_key()
    if not gateway_key:
        pytest.skip("live pedagogy eval needs AI_GATEWAY_API_KEY in env or .env.local")

    candidate = _live_candidate_model()
    judge = _live_judge_model(candidate)
    retriever_mode = _live_retriever_mode()

    # Pre-verify Vercel-only settings and LithosAI hard isolation before making any live call.
    settings = build_gateway_settings(candidate, api_key=gateway_key, judge_model=judge)
    assert settings.offline is False
    assert settings.provider == "vercel"
    assert settings.lithosai_api_key is None

    with block_lithosai():
        import socket

        with pytest.raises(LithosAIGuardError):
            socket.getaddrinfo(LITHOSAI_HOST, 443)

        report = run_pedagogy_benchmark(
            models=(candidate,),
            judge_model=judge,
            cases=BENCHMARK_CASES,
            retriever_mode=retriever_mode,
            api_key=gateway_key,
        )
    return report


@pytest.mark.parametrize("case", BENCHMARK_CASES, ids=[case.id for case in BENCHMARK_CASES])
def test_live_pedagogy_case_passes_invariants(case: Any, live_pedagogy_report: dict[str, Any]) -> None:
    model_summary = live_pedagogy_report["models"][0]
    cases_by_id = {row["case_id"]: row for row in model_summary["cases"]}
    row = cases_by_id[case.id]

    assert row["error"] is None, f"{case.id} errored: {row['error']}"
    det = row["deterministic"]
    assert det["banned_chrome_hits"] == [], (case.id, det["banned_chrome_hits"])
    assert det["jargon_leaks"] == [], (case.id, det["jargon_leaks"])
    assert det["duplicate_experiment_note"] is False, case.id
    assert det["strict_validation_ok"] is True, (case.id, det["strict_validation_error"])
    assert det["max_paragraph_ok"] is True, (case.id, det["max_paragraph_words"])

    if case.kind == "lesson_turn":
        assert det["word_budget_ok"] is True, (case.id, det["word_count"], det["word_budget"])
        assert det["widget_fallback_used"] is False, case.id
        if case.expect_adaptive_swap:
            assert det["adaptive_swap_ok"] is True, (case.id, row["adaptive_widget"])
    elif case.kind == "free_form_refusal":
        assert det["refusal_exact_ok"] is True, (case.id, row["answer_markdown"])
    elif case.kind == "lesson_assessment":
        assert det["assessment_valid_ok"] is True, (case.id, det["assessment_errors"])

    verdict = row["judge_verdict"]
    assert isinstance(verdict, dict), f"{case.id}: missing judge verdict"
    assert verdict["hallucinated_claims"] == [], (case.id, verdict["hallucinated_claims"])


def test_live_pedagogy_aggregate_meets_dod_targets(live_pedagogy_report: dict[str, Any]) -> None:
    assert live_pedagogy_report["provider"] == "vercel"
    model_summary = live_pedagogy_report["models"][0]
    assert model_summary["errors"] == 0, model_summary
    assert model_summary["strict_failures"] == [], (
        f"Model {model_summary['model']} missed DoD targets: {model_summary['strict_failures']}"
    )
    assert model_summary["strict_passed"] is True
