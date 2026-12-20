"""Offline & live SSE Tier 3 benchmark runner over FastAPI TestClient / ASGI transport."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from api.app import create_app
from eval.v2_tutor_benchmark.db_snapshots import (
    count_assessment_records,
    enrich_turn_from_model_calls,
    snapshot_misconceptions,
    snapshot_new_model_calls,
    snapshot_new_retrieval_calls,
    snapshot_progress,
)
from eval.v2_tutor_benchmark.lab_driver import run_lab_persona as _run_lab_persona
from eval.v2_tutor_benchmark.loader import (
    BENCHMARK_DIR,
    MAX_TIER3_TURNS,
    MAX_TIER3_USD,
    Tier3TurnBudget,
    compute_run_bundle_sha256,
    load_persona_suite,
    verify_manifest,
)
from eval.v2_tutor_benchmark.runner_helpers import (
    auth_headers,
    configure_benchmark_env,
    restore_benchmark_env,
    run_check_probes,
    run_visual_state_step,
)
from eval.v2_tutor_benchmark.schemas import (
    BenchmarkPersona,
    PersonaRunRecord,
    StreamedTurnRecord,
    TelemetryCallSnapshot,
    Tier3RunBundle,
)
from eval.v2_tutor_benchmark.sse_client import stream_sse_turn
from persistence.progression import set_unlock_all

__all__ = ["run_tier3_benchmark", "stream_sse_turn"]


def _run_lesson_persona(
    app: Any,
    persona: BenchmarkPersona,
    *,
    budget: Tier3TurnBudget,
    live: bool,
    seen_model_ids: set[str],
    seen_retrieval_ids: set[str],
    expected_primary_model_id: str,
) -> PersonaRunRecord:
    assert persona.session_id is not None
    learner_id = f"tier3-{persona.persona_id}"
    set_unlock_all(app.state.db, user_id=learner_id, unlock_all=True)
    turns: list[StreamedTurnRecord] = []
    persona_model_calls: list[TelemetryCallSnapshot] = []
    turn_counter: dict[str, int] = {}
    turn_cost = 0.004 if live else 0.0

    with TestClient(app, headers=auth_headers(learner_id)) as client:
        start_res = client.post(f"/api/lesson/{persona.session_id}/start")
        if start_res.status_code != 200:
            raise RuntimeError(f"Start failed for {persona.persona_id}: {start_res.status_code} {start_res.text[:200]}")

        for step in persona.turns:
            rung_before, goals_before = snapshot_progress(
                app.state.db, user_id=learner_id, session_id=persona.session_id
            )
            attempts_before = count_assessment_records(app.state.db, user_id=learner_id, session_id=persona.session_id)

            if step.kind == "visual_state":
                turns.append(
                    run_visual_state_step(
                        client,
                        app.state.db,
                        user_id=learner_id,
                        session_id=persona.session_id,
                        step=step,
                        rung_before=rung_before,
                        goals_before=goals_before,
                        attempts_before=attempts_before,
                    )
                )
                continue

            budget.consume(category="tutor", count=1, est_usd=turn_cost)
            rec = stream_sse_turn(
                client,
                endpoint=f"/api/lesson/{persona.session_id}/turn/stream",
                payload={"action": step.action, "message": step.message},
                step_id=step.step_id,
                kind=step.kind,
                action=step.action,
                learner_message=step.message,
            )
            turn_calls = snapshot_new_model_calls(
                app.state.db,
                seen_ids=seen_model_ids,
                persona_id=persona.persona_id,
                expected_primary_model_id=expected_primary_model_id,
                turn_counter=turn_counter,
            )
            persona_model_calls.extend(turn_calls)
            rec = enrich_turn_from_model_calls(rec, turn_calls)
            rung_after, goals_after = snapshot_progress(app.state.db, user_id=learner_id, session_id=persona.session_id)
            attempts_after = count_assessment_records(app.state.db, user_id=learner_id, session_id=persona.session_id)
            turns.append(
                rec.model_copy(
                    update={
                        "active_rung_before": rung_before,
                        "active_rung_after": rung_after,
                        "goal_evidence_before": goals_before,
                        "goal_evidence_after": goals_after,
                        "assessment_attempts_delta": max(0, attempts_after - attempts_before),
                    }
                )
            )

    return PersonaRunRecord(
        persona_id=persona.persona_id,
        display_name=persona.display_name,
        group=persona.group,
        surface="lesson",
        session_id=persona.session_id,
        calibration_transcript=persona.calibration_transcript,
        turns=turns,
        model_calls=persona_model_calls,
        retrieval_calls=snapshot_new_retrieval_calls(
            app, seen_ids=seen_retrieval_ids, persona_id=persona.persona_id, session_id=persona.session_id
        ),
        misconceptions=snapshot_misconceptions(app, user_id=learner_id),
    )


def run_tier3_benchmark(
    *,
    tmp_dir: Path,
    live: bool = False,
    benchmark_dir: Path = BENCHMARK_DIR,
    selected_personas: set[str] | None = None,
    include_check_probes: bool = True,
    max_turns: int = MAX_TIER3_TURNS,
    max_usd: float = MAX_TIER3_USD,
    app_factory: Callable[..., Any] = create_app,
) -> Tier3RunBundle:
    """Execute the SHA-256-locked Tier 3 suite via SSE streaming, restoring env cleanly on exit."""
    manifest_hashes = verify_manifest(benchmark_dir)
    suite = load_persona_suite(benchmark_dir)
    budget = Tier3TurnBudget(max_turns=min(max_turns, suite.max_turns), max_usd=min(max_usd, suite.max_usd))
    previous_env, provider, tutor_model_id = configure_benchmark_env(live)

    try:
        db_dsn = f"sqlite:///{tmp_dir / 'tier3_benchmark.db'}"
        index_path = Path("data/pipeline/05_index.jsonl")
        app = app_factory(db_dsn, index_path=index_path if index_path.is_file() else None)
        seen_model_ids: set[str] = set()
        seen_retrieval_ids: set[str] = set()
        persona_records: list[PersonaRunRecord] = []
        all_model_calls: list[TelemetryCallSnapshot] = []
        try:
            for persona in suite.personas:
                if selected_personas is not None and persona.persona_id not in selected_personas:
                    continue
                runner_fn = _run_lesson_persona if persona.surface == "lesson" else _run_lab_persona
                rec = runner_fn(
                    app,
                    persona,
                    budget=budget,
                    live=live,
                    seen_model_ids=seen_model_ids,
                    seen_retrieval_ids=seen_retrieval_ids,
                    expected_primary_model_id=tutor_model_id,
                )
                persona_records.append(rec)
                all_model_calls.extend(rec.model_calls)

            probe_outcomes = (
                run_check_probes(app, benchmark_dir=benchmark_dir, budget=budget, live=live)
                if include_check_probes
                else []
            )
            all_model_calls.extend(
                snapshot_new_model_calls(
                    app.state.db,
                    seen_ids=seen_model_ids,
                    persona_id="check_probes",
                    expected_primary_model_id=tutor_model_id,
                )
            )
        finally:
            app.state.db.close()

        bundle = Tier3RunBundle(
            suite_version=suite.version,
            manifest_hashes=manifest_hashes,
            mode="live" if live else "offline",
            provider=provider,
            tutor_model_id=tutor_model_id,
            started_at=datetime.now(UTC),
            turns_used=budget.turns_used,
            estimated_usd=budget.estimated_usd,
            personas=persona_records,
            check_probes=probe_outcomes,
            model_calls=all_model_calls,
        )
        return bundle.model_copy(update={"run_sha256": compute_run_bundle_sha256(bundle)})
    finally:
        restore_benchmark_env(previous_env)
