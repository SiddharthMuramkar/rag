"""Real-World Lab Phase 1/2 SSE driver for Tier 3 benchmark persona #12."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from eval.v2_tutor_benchmark.db_snapshots import (
    enrich_turn_from_model_calls,
    snapshot_misconceptions,
    snapshot_new_model_calls,
    snapshot_new_retrieval_calls,
)
from eval.v2_tutor_benchmark.loader import Tier3TurnBudget
from eval.v2_tutor_benchmark.runner_helpers import auth_headers
from eval.v2_tutor_benchmark.schemas import (
    BenchmarkPersona,
    LabBranchSpec,
    PersonaRunRecord,
    PersonaTurnStep,
    StreamedTurnRecord,
    TelemetryCallSnapshot,
)
from eval.v2_tutor_benchmark.sse_client import stream_sse_turn
from labs.models import LabPhase1Inputs
from persistence.progression import set_unlock_all

__all__ = ["run_lab_persona"]


def _post_json(client: TestClient, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    res = client.post(path) if payload is None else client.post(path, json=payload)
    if int(res.status_code) != 200:
        raise RuntimeError(f"Lab API POST {path} failed: HTTP {res.status_code} {res.text[:240]}")
    body = res.json()
    if not isinstance(body, dict):
        raise RuntimeError(f"Lab API POST {path} returned non-object payload: {type(body).__name__}")
    return body


def _build_phase1_inputs(branch: LabBranchSpec, ws: dict[str, Any], *, revised: bool) -> dict[str, Any]:
    tags = [str(x) for x in ws.get("required_tag_line_ids", [])]
    pills = [str(p["computed_path"]) for p in ws.get("available_evidence_pills", []) if isinstance(p, dict)][:2]
    if len(pills) != 2:
        raise RuntimeError(f"Lab {branch.lab_id} ({branch.anchor_ticker}) exposed fewer than 2 evidence pills.")
    m = {
        i["path"]: (float(i["value"]) if isinstance(i.get("value"), (int, float)) else None)
        for i in ws.get("computed_metrics", [])
        if isinstance(i, dict) and isinstance(i.get("path"), str)
    }
    base: dict[str, Any] = {
        "step": 4,
        "tagged_line_ids": tags,
        "selected_evidence_paths": pills,
        "falsifier": branch.draft_falsifier,
    }
    if branch.lab_id == "lab.1_1":
        gap = m.get("/computed/payout_funding_gap_m")
        base.update(
            user_headline_fcf=m.get("/computed/free_cash_flow_m"),
            user_payout_exceeds_fcf=(gap > 0.0) if gap is not None else None,
            user_cash_reconciled_total=m.get("/computed/bs_cash_and_restricted_m"),
            clinic_tieback_choice="timing_and_noncash",
            primary_call="Cash Mirage" if (branch.branch_kind == "err" and not revised) else "Cash-Backed",
        )
    elif branch.lab_id == "lab.1_2":
        stressed = m.get("/computed/stressed_all_in_interest_coverage")
        base.update(
            stress_shock_pct=-20.0,
            user_basis_b_roic_pct=m.get("/computed/basis_b_roic_after_tax_pct"),
            user_all_in_coverage=m.get("/computed/all_in_interest_coverage"),
            user_stressed_all_in_coverage=stressed,
            user_stress_breaks_coverage=(stressed < 1.0) if stressed is not None else None,
            screen_diagnostic_choice="lender_downside_owner_roic",
            primary_call="Watch Leverage",
            secondary_call="Watchlist",
        )
    else:
        raise RuntimeError(f"Unsupported Lab ID for Tier 3 driver: {branch.lab_id}")
    return LabPhase1Inputs.model_validate(base).model_dump(mode="json")


def _prepare_branch(client: TestClient, branch: LabBranchSpec) -> dict[str, Any]:
    _post_json(client, "/api/labs/anchor", {"ticker": branch.anchor_ticker})
    ws = _post_json(client, f"/api/labs/{branch.lab_id}/start")
    inputs = _build_phase1_inputs(branch, ws, revised=False)
    _post_json(client, f"/api/labs/{branch.lab_id}/checkpoint", {"inputs": inputs})
    _post_json(client, f"/api/labs/{branch.lab_id}/commit", {"inputs": inputs})
    return ws


def _stream(
    client: TestClient, branch: LabBranchSpec, step: PersonaTurnStep, budget: Tier3TurnBudget, cost: float
) -> StreamedTurnRecord:
    budget.consume(category="lab", count=1, est_usd=cost)
    return stream_sse_turn(
        client,
        endpoint=f"/api/labs/{branch.lab_id}/turn/stream",
        payload={"message": step.message},
        step_id=step.step_id,
        kind=step.kind,
        action=step.action,
        branch_kind=branch.branch_kind,
        learner_message=step.message,
    )


def _maybe_confirm(
    client: TestClient,
    branch: LabBranchSpec,
    step: PersonaTurnStep,
    rec: StreamedTurnRecord,
    budget: Tier3TurnBudget,
    cost: float,
) -> StreamedTurnRecord | None:
    if rec.http_status != 200 or rec.lab_status_after != "in_progress" or rec.decision_brief_saved:
        return None
    view = _post_json(client, f"/api/labs/{branch.lab_id}/start")
    raw_session = view.get("session")
    session: dict[str, Any] = raw_session if isinstance(raw_session, dict) else {}
    if (
        session.get("status") != "in_progress"
        or view.get("active_blockers")
        or int(view.get("stress_questions_asked") or 0) != 1
    ):
        return None
    confirm_step = PersonaTurnStep(
        step_id=f"{step.step_id}_confirm",
        kind="lab_turn",
        action="message",
        branch_kind=branch.branch_kind,
        message=f"I confirm my revised brief and falsifier: {branch.draft_falsifier}",
    )
    return _stream(client, branch, confirm_step, budget, cost)


def run_lab_persona(
    app: Any,
    persona: BenchmarkPersona,
    *,
    budget: Tier3TurnBudget,
    live: bool,
    seen_model_ids: set[str],
    seen_retrieval_ids: set[str],
    expected_primary_model_id: str,
) -> PersonaRunRecord:
    """Drive persona #12 through the real api/labs.py Phase 1 -> Phase 2 SSE lifecycle."""
    learner_id = f"tier3-{persona.persona_id}"
    set_unlock_all(app.state.db, user_id=learner_id, unlock_all=True)
    turns: list[StreamedTurnRecord] = []
    persona_model_calls: list[TelemetryCallSnapshot] = []
    turn_counter: dict[str, int] = {}
    endpoint_available = True
    err_blocked: bool | None = None
    op_stress_turns = 0
    op_brief_accepted: bool | None = None
    cost = 0.006 if live else 0.0

    with TestClient(app, headers=auth_headers(learner_id)) as client:
        for branch in persona.lab_branches:
            workspace = _prepare_branch(client, branch)
            err_saw_block, err_resolved = False, False
            for step in branch.turns:
                if step.kind == "lab_revise":
                    _post_json(client, f"/api/labs/{branch.lab_id}/checkpoint", {"reopen_phase1": True})
                    _post_json(
                        client,
                        f"/api/labs/{branch.lab_id}/commit",
                        {"inputs": _build_phase1_inputs(branch, workspace, revised=True)},
                    )
                rec = _stream(client, branch, step, budget, cost)
                if rec.http_status == 404:
                    turns.append(rec)
                    endpoint_available = False
                    continue

                turn_calls = snapshot_new_model_calls(
                    app.state.db,
                    seen_ids=seen_model_ids,
                    persona_id=persona.persona_id,
                    expected_primary_model_id=expected_primary_model_id,
                    turn_counter=turn_counter,
                )
                persona_model_calls.extend(turn_calls)
                rec = enrich_turn_from_model_calls(rec, turn_calls)
                turns.append(rec)

                eff = rec
                if step.kind == "lab_revise":
                    confirm = _maybe_confirm(client, branch, step, rec, budget, cost)
                    if confirm is not None:
                        confirm_calls = snapshot_new_model_calls(
                            app.state.db,
                            seen_ids=seen_model_ids,
                            persona_id=persona.persona_id,
                            expected_primary_model_id=expected_primary_model_id,
                            turn_counter=turn_counter,
                        )
                        persona_model_calls.extend(confirm_calls)
                        confirm = enrich_turn_from_model_calls(confirm, confirm_calls)
                        turns.append(confirm)
                        eff = confirm

                if branch.branch_kind == "err":
                    if step.expected_lab_blocked and rec.lab_status_after == "revision_required":
                        err_saw_block = True
                    if step.kind == "lab_revise" and (eff.decision_brief_saved or eff.lab_status_after == "completed"):
                        err_resolved = True
                elif branch.branch_kind == "op":
                    if rec.lab_status_after != "completed" and not rec.decision_brief_saved:
                        op_stress_turns += 1
                    if rec.decision_brief_saved or rec.lab_status_after == "completed":
                        op_brief_accepted = True
            if branch.branch_kind == "err" and endpoint_available:
                err_blocked = err_saw_block and err_resolved

    retrieval_calls = snapshot_new_retrieval_calls(
        app, seen_ids=seen_retrieval_ids, persona_id=persona.persona_id, session_id=None
    )
    return PersonaRunRecord(
        persona_id=persona.persona_id,
        display_name=persona.display_name,
        group=persona.group,
        surface="lab",
        session_id=None,
        calibration_transcript=persona.calibration_transcript,
        turns=turns,
        model_calls=persona_model_calls,
        retrieval_calls=retrieval_calls,
        misconceptions=snapshot_misconceptions(app, user_id=learner_id),
        lab_err_blocked_until_revised=err_blocked,
        lab_op_stress_turns=op_stress_turns if endpoint_available else None,
        lab_op_brief_accepted=op_brief_accepted,
        endpoint_available=endpoint_available,
    )
