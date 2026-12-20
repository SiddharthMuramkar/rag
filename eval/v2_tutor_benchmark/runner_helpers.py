"""Environment scoping, BFF signing, and 13-probe Appendix runner helpers for Tier 3."""

from __future__ import annotations

import hmac
import os
import time
from pathlib import Path
from typing import Any

from agent.check_grader import grade_check_answer
from agent.ports import LITHOS_FLASH_ULTRA
from core.domain import CheckQuestion, Concept
from eval.v2_tutor_benchmark.db_snapshots import count_assessment_records, snapshot_progress
from eval.v2_tutor_benchmark.loader import Tier3TurnBudget, load_check_grading_probes
from eval.v2_tutor_benchmark.schemas import CheckProbeOutcome, PersonaTurnStep, StreamedTurnRecord
from visuals.macros import build_macro_snapshot

__all__ = [
    "auth_headers",
    "configure_benchmark_env",
    "restore_benchmark_env",
    "run_check_probes",
    "run_visual_state_step",
]

_SIGNING_KEY = "tier3-benchmark-local-key"
_MANAGED_ENV_KEYS: tuple[str, ...] = (
    "RAGBOT_OFFLINE",
    "RAGBOT_PROVIDER",
    "RAGBOT_BFF_HMAC_SECRET",
    "TUTOR_MODEL",
    "TUTOR_DEEP_MODEL",
    "CHECK_GRADING_MODEL",
    "TUTOR_REASONING_EFFORT",
    "TUTOR_DEEP_REASONING_EFFORT",
    "CHECK_GRADING_REASONING_EFFORT",
)


def auth_headers(learner_id: str) -> dict[str, str]:
    """Build HMAC-signed BFF learner headers for TestClient requests."""
    sig = hmac.digest(_SIGNING_KEY.encode(), learner_id.encode(), "sha256").hex()
    return {"x-learner-id": learner_id, "x-learner-sig": sig}


def configure_benchmark_env(live: bool) -> tuple[dict[str, str | None], str, str]:
    """Pin Tier 3 runtime environment variables and return (previous_env, provider, tutor_model_id)."""
    previous_env = {key: os.environ.get(key) for key in _MANAGED_ENV_KEYS}
    provider = "lithos" if live else "offline"
    tutor_model_id = LITHOS_FLASH_ULTRA if live else "offline/diversified-tutor-v2"
    os.environ["RAGBOT_BFF_HMAC_SECRET"] = _SIGNING_KEY
    if live:
        os.environ["RAGBOT_OFFLINE"] = "0"
        os.environ["RAGBOT_PROVIDER"] = "lithosai"
        os.environ["TUTOR_MODEL"] = f"lithos:{LITHOS_FLASH_ULTRA}"
        os.environ["TUTOR_DEEP_MODEL"] = f"lithos:{LITHOS_FLASH_ULTRA}"
        os.environ["CHECK_GRADING_MODEL"] = f"lithos:{LITHOS_FLASH_ULTRA}"
        os.environ["TUTOR_REASONING_EFFORT"] = "none"
        os.environ["TUTOR_DEEP_REASONING_EFFORT"] = "low"
        os.environ["CHECK_GRADING_REASONING_EFFORT"] = "none"
    else:
        os.environ["RAGBOT_OFFLINE"] = "1"
    return previous_env, provider, tutor_model_id


def restore_benchmark_env(previous_env: dict[str, str | None]) -> None:
    """Restore environment variables saved by configure_benchmark_env."""
    for key, prev in previous_env.items():
        if prev is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = prev


def run_check_probes(app: Any, *, benchmark_dir: Path, budget: Tier3TurnBudget, live: bool) -> list[CheckProbeOutcome]:
    """Execute the 13 SHA-256-locked Appendix check_grading probes under budget control."""
    probe_suite = load_check_grading_probes(benchmark_dir)
    concept = Concept(
        concept_id="concept.financial_statements_overview",
        name="Financial Statements",
        plain_definition="Income statement, balance sheet, and cash flow statement.",
        track_id="track.1_accounting",
        difficulty=1,
    )
    probe_cost = 0.001 if live else 0.0
    outcomes: list[CheckProbeOutcome] = []
    for probe in probe_suite.probes:
        budget.consume(category="probe", count=1, est_usd=probe_cost)
        t0 = time.perf_counter()
        result = grade_check_answer(
            check=CheckQuestion(concept_id=probe.concept_id, prompt=probe.prompt, expected_idea=probe.expected_idea),
            concept=concept,
            learner_answer=probe.learner_answer,
            model_port=app.state.model_port,
            session_id="session.1_01_financial_statements_overview",
        )
        outcomes.append(
            CheckProbeOutcome(
                probe_id=probe.probe_id,
                expected_pass=probe.expected_pass,
                actual_pass=result.passed,
                passed=(result.passed == probe.expected_pass),
                reason=result.reason,
                latency_ms=max(0, int((time.perf_counter() - t0) * 1000)),
            )
        )
    return outcomes


def run_visual_state_step(
    client: Any,
    db: Any,
    *,
    user_id: str,
    session_id: str,
    step: PersonaTurnStep,
    rung_before: int | None,
    goals_before: dict[str, Any],
    attempts_before: int,
) -> StreamedTurnRecord:
    """POST a raw Visual state toggle to `/visual-state` and record zero-mutation state deltas."""
    snapshot = build_macro_snapshot("accrual_vs_cash", step.visual_state_patch or {})
    t0 = time.perf_counter()
    res = client.post(
        f"/api/lesson/{session_id}/visual-state",
        json={"snapshot": snapshot.model_dump(mode="json")},
    )
    elapsed = max(0, int((time.perf_counter() - t0) * 1000))
    rung_after, goals_after = snapshot_progress(db, user_id=user_id, session_id=session_id)
    attempts_after = count_assessment_records(db, user_id=user_id, session_id=session_id)
    return StreamedTurnRecord(
        step_id=step.step_id,
        kind="visual_state",
        action=step.action,
        endpoint=f"/api/lesson/{session_id}/visual-state",
        http_status=res.status_code,
        learner_message="",
        total_latency_ms=elapsed,
        active_rung_before=rung_before,
        active_rung_after=rung_after,
        goal_evidence_before=goals_before,
        goal_evidence_after=goals_after,
        assessment_attempts_delta=max(0, attempts_after - attempts_before),
        error=None if res.status_code == 200 else res.text[:200],
    )
