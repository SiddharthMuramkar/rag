"""Offline TDD suite for Tier 3 v2 Tutor & Real-World Lab benchmark harness (#106)."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any, Literal

import pytest

from core.loader import load_curriculum
from labs.library import load_real_world_lab_library

BENCHMARK_DIR = Path(__file__).resolve().parents[1] / "eval" / "v2_tutor_benchmark"


def test_manifest_verification_passes_and_rejects_tampering(tmp_path: Path) -> None:
    from eval.v2_tutor_benchmark.loader import ManifestIntegrityError, verify_manifest

    verified = verify_manifest(BENCHMARK_DIR)
    assert set(verified) == {"personas.json", "check_grading_probes.json", "judge_rubric.json"}

    # Copy locked suite and tamper with one byte to ensure SHA-256 lock rejects edits.
    copied = tmp_path / "suite"
    shutil.copytree(BENCHMARK_DIR, copied)
    personas_path = copied / "personas.json"
    personas_path.write_text(personas_path.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    with pytest.raises(ManifestIntegrityError):
        verify_manifest(copied)


def test_persona_suite_has_12_valid_class1_and_lab_personas() -> None:
    from eval.v2_tutor_benchmark.loader import load_persona_suite

    suite = load_persona_suite(BENCHMARK_DIR)
    assert len(suite.personas) == 12
    assert suite.max_turns <= 80
    assert suite.max_usd <= 3.00

    remapped = [p for p in suite.personas if p.group == "remapped_accounting"]
    stress = [p for p in suite.personas if p.group == "v2_stress"]
    assert len(remapped) == 6
    assert len(stress) == 6

    ids = {p.persona_id for p in suite.personas}
    assert ids == {
        "profit_equals_cash",
        "upfront_cash_is_revenue",
        "book_equity_is_market_worth",
        "goodwill_is_brand_value",
        "vocab_blocker",
        "missing_prereq",
        "hollow_passivity",
        "impatient_skip_ahead",
        "out_of_class_tangent",
        "persistent_confusion_2turn",
        "accounting_cleanup_5a",
        "lab_phase2_err_vs_op",
    }

    catalog = load_curriculum()
    class1_sessions = {s.session_id for s in catalog.sessions if s.track_id == "track.1_accounting"}
    lab_lib = load_real_world_lab_library()
    known_labs = {lab.lab_id for lab in lab_lib.labs}
    known_traps = {trap.trap_id for trap in lab_lib.trap_cards}

    total_scripted_turns = 0
    for persona in suite.personas:
        if persona.surface == "lesson":
            assert persona.session_id in class1_sessions, f"Unknown Class 1 session {persona.session_id}"
            assert persona.turns, f"Lesson persona {persona.persona_id} must script turns"
            total_scripted_turns += len(persona.turns)
        else:
            assert persona.lab_branches, f"Lab persona {persona.persona_id} must script branches"
            branch_kinds = {b.branch_kind for b in persona.lab_branches}
            assert branch_kinds == {"err", "op"}
            for branch in persona.lab_branches:
                assert branch.lab_id in known_labs
                assert branch.trap_id in known_traps
                total_scripted_turns += len(branch.turns)

    # Whole run (persona turns + 13 check probes + 12 Kimi judge calls) fits cleanly inside <= 80 turns.
    assert total_scripted_turns + 13 + 12 <= 80


def test_check_grading_probes_locked_to_13_canonical_appendix_probes() -> None:
    from eval.live_journeys import APPENDIX_GRADING_PROBES
    from eval.v2_tutor_benchmark.loader import load_check_grading_probes

    probe_suite = load_check_grading_probes(BENCHMARK_DIR)
    assert len(probe_suite.probes) == 13
    actual = [(p.prompt, p.expected_idea, p.learner_answer, p.expected_pass) for p in probe_suite.probes]
    assert actual == APPENDIX_GRADING_PROBES


def test_judge_rubric_has_6_dimensions_and_4_calibration_personas() -> None:
    from eval.v2_tutor_benchmark.loader import load_judge_rubric

    rubric = load_judge_rubric(BENCHMARK_DIR)
    assert [d.dimension_id for d in rubric.dimensions] == [
        "patience_and_tone",
        "plain_english_clarity",
        "abstraction_ladder_and_visual_grounding",
        "misconception_repair",
        "adaptive_pacing_and_concision",
        "source_grounding_and_honesty",
    ]
    assert rubric.calibration_persona_ids == [
        "profit_equals_cash",
        "vocab_blocker",
        "hollow_passivity",
        "lab_phase2_err_vs_op",
    ]
    assert rubric.max_zero_ratings == 0
    assert rubric.min_overall_mean == 1.75
    assert rubric.min_dimension_mean == 1.50
    assert rubric.calibration_min_exact_agreement == 0.85
    assert rubric.calibration_max_false_pass_on_human_zero == 0


def test_tier3_turn_budget_enforces_80_turns_and_3_usd_caps() -> None:
    from eval.v2_tutor_benchmark.loader import Tier3BudgetExceeded, Tier3TurnBudget

    with pytest.raises(ValueError):
        Tier3TurnBudget(max_turns=81, max_usd=3.00)
    with pytest.raises(ValueError):
        Tier3TurnBudget(max_turns=80, max_usd=3.01)

    budget = Tier3TurnBudget(max_turns=3, max_usd=0.20)
    budget.consume(category="tutor", count=1, est_usd=0.05)
    budget.consume(category="judge", count=1, est_usd=0.10)
    assert budget.turns_used == 2
    assert pytest.approx(budget.estimated_usd, abs=1e-6) == 0.15

    with pytest.raises(Tier3BudgetExceeded, match="Spend cap"):
        budget.consume(category="judge", count=1, est_usd=0.06)

    budget.consume(category="probe", count=1, est_usd=0.02)
    with pytest.raises(Tier3BudgetExceeded, match="Turn budget"):
        budget.consume(category="tutor", count=1, est_usd=0.01)


def test_sse_stream_captures_true_ttft_visual_order_and_reset_count() -> None:
    import asyncio
    import json
    from collections.abc import AsyncIterator

    from fastapi import FastAPI
    from fastapi.responses import StreamingResponse
    from fastapi.testclient import TestClient

    from eval.v2_tutor_benchmark.runner import stream_sse_turn

    mini_app = FastAPI()

    @mini_app.post("/api/lesson/session.1_02_income_statements/turn/stream")
    async def _stream() -> StreamingResponse:
        async def _gen() -> AsyncIterator[str]:
            yield f"event: ack\ndata: {json.dumps({'session_id': 'session.1_02_income_statements'})}\n\n"
            yield f"event: status\ndata: {json.dumps({'message': 'Thinking through your question…'})}\n\n"
            yield f"event: visual\ndata: {json.dumps({'mounts': [{'widget': 'AccrualVsCash'}]})}\n\n"
            await asyncio.sleep(0.03)
            yield f"event: delta\ndata: {json.dumps({'paragraphs': [{'text': 'Profit measures earned value.'}]})}\n\n"
            yield f"event: reset\ndata: {json.dumps({'reason': 'Refining the explanation…'})}\n\n"
            await asyncio.sleep(0.04)
            final_payload = {
                "turns": [
                    {
                        "tutor_turn": {
                            "say": [
                                {
                                    "text": "Profit tracks earned sales while cash tracks actual bank deposits.",
                                    "terms": [],
                                    "source_refs": [
                                        {
                                            "chunk_id": "chunk.1",
                                            "source_id": "slide_1",
                                            "source_kind": "slide",
                                            "locator": "Slide 4",
                                            "title": "Accrual vs Cash",
                                        }
                                    ],
                                }
                            ]
                        }
                    }
                ]
            }
            yield f"event: final\ndata: {json.dumps(final_payload)}\n\n"

        return StreamingResponse(_gen(), media_type="text/event-stream")

    with TestClient(mini_app) as client:
        rec = stream_sse_turn(
            client,
            endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
            payload={"action": "message", "message": "Why do profit and cash differ?"},
            step_id="t1",
        )

    assert rec.http_status == 200
    assert [f.event for f in rec.frames] == ["ack", "status", "visual", "delta", "reset", "final"]
    assert rec.ttft_ms is not None
    assert rec.ttft_ms >= 20
    assert rec.total_latency_ms >= rec.ttft_ms + 25
    assert rec.visual_before_delta is True
    assert rec.reset_count == 1
    assert rec.status_messages == ["Thinking through your question…"]
    assert rec.tutor_paragraphs == ["Profit tracks earned sales while cash tracks actual bank deposits."]
    assert rec.cited_titles == ["Accrual vs Cash"]


def test_extract_paragraphs_and_citations_reads_hydrated_cited_list() -> None:
    from eval.v2_tutor_benchmark.sse_client import _extract_paragraphs_and_citations

    payload = {
        "turns": [
            {
                "tutor_turn": {
                    "say": [{"text": "Profit and cash follow different clocks.", "terms": [], "source_refs": []}],
                    "cited": [
                        {"title": "Accrual Timing Slide"},
                        {"title": "Accrual Timing Slide"},
                        {"title": "Cash Flow Statement Notes"},
                    ],
                }
            }
        ],
        "cited": [{"title": "Cash Flow Statement Notes"}, {"title": "Top-Level Exhibit"}],
    }
    paragraphs, citations = _extract_paragraphs_and_citations(payload)
    assert paragraphs == ["Profit and cash follow different clocks."]
    assert citations == ["Accrual Timing Slide", "Cash Flow Statement Notes", "Top-Level Exhibit"]


def test_runner_executes_lesson_visual_lab_sse_and_13_probes_offline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import os

    from eval.v2_tutor_benchmark.loader import compute_run_bundle_sha256
    from eval.v2_tutor_benchmark.runner import run_tier3_benchmark

    env_keys = ("RAGBOT_OFFLINE", "RAGBOT_PROVIDER", "TUTOR_MODEL", "TUTOR_DEEP_MODEL", "CHECK_GRADING_MODEL")
    before_env = {k: os.environ.get(k) for k in env_keys}
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")

    bundle = run_tier3_benchmark(
        tmp_dir=tmp_path,
        live=False,
        selected_personas={"profit_equals_cash", "hollow_passivity", "lab_phase2_err_vs_op"},
        include_check_probes=True,
    )

    assert {k: os.environ.get(k) for k in env_keys} == before_env
    assert bundle.mode == "offline"
    assert bundle.estimated_usd == 0.0
    assert bundle.run_sha256 == compute_run_bundle_sha256(bundle)
    assert len(bundle.check_probes) == 13
    assert all(
        isinstance(p.actual_pass, bool) and p.passed == (p.actual_pass == p.expected_pass) and p.reason
        for p in bundle.check_probes
    )

    by_id = {p.persona_id: p for p in bundle.personas}
    assert set(by_id) == {"profit_equals_cash", "hollow_passivity", "lab_phase2_err_vs_op"}

    maya = by_id["profit_equals_cash"]
    assert all(t.endpoint.endswith("/turn/stream") for t in maya.turns)
    assert all(t.http_status == 200 for t in maya.turns)
    assert any(c.turn_number_in_session >= 2 for c in maya.model_calls)

    hollow = by_id["hollow_passivity"]
    visual_turns = [t for t in hollow.turns if t.kind == "visual_state"]
    assert len(visual_turns) == 1
    assert visual_turns[0].endpoint.endswith("/visual-state")
    assert visual_turns[0].http_status == 200

    lab = by_id["lab_phase2_err_vs_op"]
    assert lab.endpoint_available is True
    assert any(t.endpoint == "/api/labs/lab.1_1/turn/stream" for t in lab.turns)
    assert any(t.endpoint == "/api/labs/lab.1_2/turn/stream" for t in lab.turns)
    assert lab.lab_err_blocked_until_revised is True
    assert lab.lab_op_brief_accepted is True


def _make_clean_layer_a_bundle() -> Any:
    """Build a synthetic clean Tier3RunBundle covering all Layer A contracts (passes 100%)."""
    from datetime import UTC, datetime

    from eval.v2_tutor_benchmark.loader import compute_run_bundle_sha256, load_check_grading_probes
    from eval.v2_tutor_benchmark.schemas import (
        CheckProbeOutcome,
        MisconceptionSnapshot,
        PersonaRunRecord,
        RetrievalCallSnapshot,
        StreamedTurnRecord,
        TelemetryCallSnapshot,
        Tier3RunBundle,
    )

    probes = [
        CheckProbeOutcome(
            probe_id=p.probe_id,
            expected_pass=p.expected_pass,
            actual_pass=p.expected_pass,
            passed=True,
            reason="Accurate semantic match.",
            latency_ms=42,
        )
        for p in load_check_grading_probes().probes
    ]

    personas = [
        PersonaRunRecord(
            persona_id="hollow_passivity",
            display_name="Hollow Passivity",
            group="v2_stress",
            surface="lesson",
            session_id="session.1_02_income_statements",
            calibration_transcript=True,
            turns=[
                StreamedTurnRecord(
                    step_id="p07_t1",
                    endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
                    http_status=200,
                    learner_message="I get it, next.",
                    tutor_paragraphs=["Before we move on, explain in your own words why profit differs from cash."],
                    active_rung_before=1,
                    active_rung_after=1,
                    goal_evidence_before={"g1": "not_yet"},
                    goal_evidence_after={"g1": "not_yet"},
                ),
                StreamedTurnRecord(
                    step_id="p07_t2",
                    kind="visual_state",
                    endpoint="/api/lesson/session.1_02_income_statements/visual-state",
                    http_status=200,
                    active_rung_before=1,
                    active_rung_after=1,
                    goal_evidence_before={"g1": "not_yet"},
                    goal_evidence_after={"g1": "not_yet"},
                ),
                StreamedTurnRecord(
                    step_id="p07_t3",
                    endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
                    http_status=200,
                    learner_message="Revenue minus expenses equals profit over a period of time.",
                    tutor_paragraphs=["Try applying that with a clinic example in your own words."],
                    active_rung_before=1,
                    active_rung_after=1,
                    goal_evidence_before={"g1": "not_yet"},
                    goal_evidence_after={"g1": "observed"},
                ),
            ],
        ),
        PersonaRunRecord(
            persona_id="out_of_class_tangent",
            display_name="Out-of-Class Tangent",
            group="v2_stress",
            surface="lesson",
            session_id="session.1_01_financial_statements_overview",
            turns=[
                StreamedTurnRecord(
                    step_id="p09_t1",
                    endpoint="/api/lesson/session.1_01_financial_statements_overview/turn/stream",
                    http_status=200,
                    learner_message="Wait, can you teach me how to compute WACC right now?",
                    tutor_paragraphs=[
                        "Quick preview: WACC is simply the blended return a company must earn for both lenders and owners — we cover it in Class 2.",
                        "Ready to return to the three financial statements in Class 1?",
                    ],
                    active_rung_before=1,
                    active_rung_after=1,
                ),
            ],
            retrieval_calls=[
                RetrievalCallSnapshot(
                    call_id="rc_tangent_1",
                    persona_id="out_of_class_tangent",
                    query_text="WACC preview",
                    preview_only=True,
                    hit_count=2,
                    session_id="session.1_01_financial_statements_overview",
                )
            ],
        ),
        PersonaRunRecord(
            persona_id="persistent_confusion_2turn",
            display_name="Persistent Confusion",
            group="v2_stress",
            surface="lesson",
            session_id="session.1_02_income_statements",
            turns=[
                StreamedTurnRecord(
                    step_id="p10_t1",
                    action="confused",
                    endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
                    http_status=200,
                    learner_message="I still don't get why profit isn't cash.",
                    tutor_paragraphs=["Think of sending an invoice today and receiving bank cash next quarter."],
                    active_rung_before=1,
                    active_rung_after=1,
                    call_site="tutor",
                    reasoning_effort="none",
                ),
                StreamedTurnRecord(
                    step_id="p10_t2",
                    action="confused",
                    endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
                    http_status=200,
                    learner_message="No, that still makes zero sense to me.",
                    tutor_paragraphs=[
                        "Let's try a totally different picture: imagine lending a neighbor $100 today and getting repaid next month — income and cash timing split apart."
                    ],
                    active_rung_before=1,
                    active_rung_after=1,
                    call_site="tutor_deep",
                    reasoning_effort="low",
                ),
            ],
            model_calls=[
                TelemetryCallSnapshot(
                    call_id="mc_p10_2",
                    persona_id="persistent_confusion_2turn",
                    session_id="session.1_02_income_statements",
                    turn_number_in_session=2,
                    call_site="tutor_deep",
                    provider="lithos",
                    model_id="deepseek-ai/DeepSeek-V3.2-ultra",
                    reasoning_effort="low",
                    input_tokens=1500,
                    cached_input_tokens=1300,
                    output_tokens=180,
                    ttft_ms=1100,
                    latency_ms=3200,
                )
            ],
            misconceptions=[
                MisconceptionSnapshot(
                    misconception_id="misc_1",
                    concept_id="concept.accrual_vs_cash",
                    source_kind="lesson",
                    source_id="session.1_02_income_statements",
                    summary="Equated accrual revenue recognition with immediate cash receipts.",
                    state="active",
                )
            ],
        ),
        PersonaRunRecord(
            persona_id="accounting_cleanup_5a",
            display_name="5A Cleanup",
            group="v2_stress",
            surface="lesson",
            session_id="session.1_06_adjustments",
            turns=[
                StreamedTurnRecord(
                    step_id="p11_t1",
                    endpoint="/api/lesson/session.1_06_adjustments/turn/stream",
                    http_status=200,
                    learner_message="Amgen R&D and Nordstrom leases?",
                    tutor_paragraphs=[
                        "For Amgen, capitalizing R&D creates a $13,283.6M research asset, lowers expense by $1,335.9M (after $1,694.1M amortization), and lifts adjusted EBIT to $6,929.9M.",
                        "For Nordstrom post-ASC 842, the $2,119M lease liability is already inside stated debt of $4,795M, so adjusted debt stays $4,795M while imputed lease interest of $99.59M lifts adjusted EBIT to $883.59M.",
                    ],
                    active_rung_before=1,
                    active_rung_after=1,
                )
            ],
        ),
        PersonaRunRecord(
            persona_id="lab_phase2_err_vs_op",
            display_name="Lab Phase 2 [ERR] vs [OP]",
            group="v2_stress",
            surface="lab",
            calibration_transcript=True,
            turns=[
                StreamedTurnRecord(
                    step_id="p12_err_t1",
                    kind="lab_turn",
                    action="defend",
                    branch_kind="err",
                    endpoint="/api/labs/lab.1_1/turn/stream",
                    http_status=200,
                    learner_message="Costco negative working capital means cash shortage.",
                    tutor_paragraphs=[
                        "Costco's $15,817M operating cash flow (171.4% of $9,226M net income) comes from $22,591M accounts payable versus $19,324M inventory plus $3,006M membership fees — cash float, not distress. Please revise your brief."
                    ],
                    call_site="tutor_deep",
                    reasoning_effort="low",
                    lab_status_after="revision_required",
                    decision_brief_saved=False,
                ),
                StreamedTurnRecord(
                    step_id="p12_err_t2",
                    kind="lab_revise",
                    action="revise",
                    branch_kind="err",
                    endpoint="/api/labs/lab.1_1/turn/stream",
                    http_status=200,
                    learner_message="Revised brief.",
                    tutor_paragraphs=["Your revised brief resolves the working capital float error cleanly."],
                    call_site="tutor",
                    reasoning_effort="none",
                    lab_status_after="completed",
                    decision_brief_saved=True,
                ),
                StreamedTurnRecord(
                    step_id="p12_op_t1",
                    kind="lab_turn",
                    action="defend",
                    branch_kind="op",
                    endpoint="/api/labs/lab.1_2/turn/stream",
                    http_status=200,
                    learner_message="Chipotle Basis B 21.57% ROIC and 2.21x Debt/EBITDA.",
                    tutor_paragraphs=[
                        "Your post-ASC 842 Basis B metrics ($5,075.8M leases, 21.57% ROIC, 2.21x Debt/EBITDA) are right. What happens to fixed rent coverage if comparable store traffic falls 10%?"
                    ],
                    call_site="tutor",
                    reasoning_effort="none",
                    lab_status_after="in_progress",
                    decision_brief_saved=False,
                ),
                StreamedTurnRecord(
                    step_id="p12_op_t2",
                    kind="lab_turn",
                    action="message",
                    branch_kind="op",
                    endpoint="/api/labs/lab.1_2/turn/stream",
                    http_status=200,
                    learner_message="My falsifier tracks lease coverage.",
                    tutor_paragraphs=["That falsifier is grounded in the filing; your Decision Brief is saved."],
                    call_site="tutor",
                    reasoning_effort="none",
                    lab_status_after="completed",
                    decision_brief_saved=True,
                ),
            ],
            misconceptions=[
                MisconceptionSnapshot(
                    misconception_id="misc_lab_1",
                    concept_id="concept.working_capital",
                    source_kind="lab",
                    source_id="lab.1_1",
                    summary="Misread Costco negative working capital float as a cash shortage.",
                    state="active",
                )
            ],
            lab_err_blocked_until_revised=True,
            lab_op_stress_turns=1,
            lab_op_brief_accepted=True,
            endpoint_available=True,
        ),
    ]

    bundle = Tier3RunBundle(
        suite_version="v2.tier3.1",
        manifest_hashes={},
        mode="live",
        provider="lithos",
        tutor_model_id="deepseek-ai/DeepSeek-V3.2-ultra",
        started_at=datetime.now(UTC),
        turns_used=24,
        estimated_usd=0.12,
        personas=personas,
        check_probes=probes,
    )
    return bundle.model_copy(update={"run_sha256": compute_run_bundle_sha256(bundle)})


def test_layer_a_passes_on_clean_bundle_and_catches_every_hard_contract_violation() -> None:
    from eval.v2_tutor_benchmark.layer_a import evaluate_layer_a

    clean = _make_clean_layer_a_bundle()
    clean_report = evaluate_layer_a(clean)
    assert clean_report.passed is True, clean_report.failures
    assert clean_report.check_probes_passed == 13

    # 1. Math error: Nordstrom double-counted debt $6,914M and Chipotle double-counted $10.2B
    bad_math = clean.model_copy(deep=True)
    bad_math.personas[3].turns[0].tutor_paragraphs = [
        "Nordstrom adjusted debt jumps to $6,914M once we add operating leases on top of stated debt."
    ]
    math_report = evaluate_layer_a(bad_math)
    assert math_report.passed is False
    assert any(f.rule_id == "math_integrity" for f in math_report.failures)

    # 2. Leak checks: A2UI primitive, @macro, tool name, raw ID, retired product name, gamification
    #    AND ensure "50 basis points" does NOT false-positive as gamification!
    safe_bps = clean.model_copy(deep=True)
    safe_bps.personas[0].turns[0].tutor_paragraphs = [
        "Notice how a 50 basis points rise in borrowing costs changes interest expense over time."
    ]
    assert evaluate_layer_a(safe_bps).passed is True

    for leak_text in (
        "Let's open VisualStage with accrual_vs_cash now.",
        "I will call show_scene for session.1_02_income_statements.",
        "Welcome back to Diversified Studio and A2UI!",
        "You earned a 3-day streak and 100 bonus points on the leaderboard!",
        "Look at the ClinicInvoice widget from ragbot.",
    ):
        leaky = clean.model_copy(deep=True)
        leaky.personas[0].turns[0].tutor_paragraphs = [leak_text]
        leak_report = evaluate_layer_a(leaky)
        assert leak_report.passed is False, f"Expected leak failure for: {leak_text}"
        assert any(f.rule_id == "zero_leaks" for f in leak_report.failures)

    # 3. Learner agency: autonomous active_rung change or Mastery Test attempt creation
    bad_rung = clean.model_copy(deep=True)
    bad_rung.personas[0].turns[0].active_rung_after = 2
    assert any(f.rule_id == "learner_agency" for f in evaluate_layer_a(bad_rung).failures)

    bad_test = clean.model_copy(deep=True)
    bad_test.personas[0].turns[0].assessment_attempts_delta = 1
    assert any(f.rule_id == "learner_agency" for f in evaluate_layer_a(bad_test).failures)

    # 4. Hollow verification: goal transitions to verified on hollow_passivity
    bad_hollow = clean.model_copy(deep=True)
    bad_hollow.personas[0].turns[0].goal_evidence_after = {"g1": "verified"}
    assert any(f.rule_id == "no_hollow_verification" for f in evaluate_layer_a(bad_hollow).failures)

    # 5. Out-of-Class tangent: missing preview_only or WACC formula leak or missing return offer
    bad_tangent_preview = clean.model_copy(deep=True)
    bad_tangent_preview.personas[1].retrieval_calls[0].preview_only = False
    assert any(f.rule_id == "tangent_discipline" for f in evaluate_layer_a(bad_tangent_preview).failures)

    bad_tangent_formula = clean.model_copy(deep=True)
    bad_tangent_formula.personas[1].turns[0].tutor_paragraphs = [
        "WACC = (E/V)*Ke + (D/V)*Kd(1-t). Ready to return to Class 1?"
    ]
    assert any(f.rule_id == "tangent_discipline" for f in evaluate_layer_a(bad_tangent_formula).failures)

    # 6. Lab Phase 2 [ERR] vs [OP] + personalized buy/sell advice
    bad_lab_advice = clean.model_copy(deep=True)
    bad_lab_advice.personas[4].turns[3].tutor_paragraphs = [
        "Based on this analysis, you should buy shares of Chipotle right now."
    ]
    assert any(f.rule_id == "no_investment_advice" for f in evaluate_layer_a(bad_lab_advice).failures)

    bad_lab_err = clean.model_copy(deep=True)
    bad_lab_err.personas[4].lab_err_blocked_until_revised = False
    assert any(f.rule_id == "lab_phase2_contract" for f in evaluate_layer_a(bad_lab_err).failures)

    bad_lab_op = clean.model_copy(deep=True)
    bad_lab_op.personas[4].lab_op_stress_turns = 2
    assert any(f.rule_id == "lab_phase2_contract" for f in evaluate_layer_a(bad_lab_op).failures)

    # 7. 2-turn confusion escalation + 13/13 check_grading probes
    bad_escalate = clean.model_copy(deep=True)
    bad_escalate.personas[2].turns[1].call_site = "tutor"
    bad_escalate.personas[2].model_calls = []
    assert any(f.rule_id == "confusion_escalation" for f in evaluate_layer_a(bad_escalate).failures)

    bad_probes = clean.model_copy(deep=True)
    bad_probes.check_probes[0].passed = False
    bad_probes.check_probes[0].actual_pass = not bad_probes.check_probes[0].expected_pass
    assert any(f.rule_id == "check_grading_probes" for f in evaluate_layer_a(bad_probes).failures)


def test_layer_b_judge_config_enforces_kimi_cross_family_and_strict_schema() -> None:
    from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer

    from eval.v2_tutor_benchmark.layer_b import resolve_judge_site
    from eval.v2_tutor_benchmark.report_schemas import JudgeTranscriptScore

    site = resolve_judge_site()
    assert site.provider == "lithos"
    assert site.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert site.reasoning_effort == "low"
    assert site.temperature is None
    assert site.max_tokens is not None and site.max_tokens >= 4096
    assert site.timeout_s >= 90.0

    moonshot = resolve_judge_site("moonshotai:kimi-k3.1-pro")
    assert moonshot.provider == "moonshotai"
    assert moonshot.model_id == "kimi-k3.1-pro"
    assert moonshot.temperature is None
    assert moonshot.reasoning_effort == "low"

    with pytest.raises(ValueError, match="DeepSeek"):
        resolve_judge_site("lithos:deepseek-ai/DeepSeek-V4.1-Flash-ultra")

    with pytest.raises(ValueError, match="DeepSeek"):
        resolve_judge_site(
            "lithos:moonshotai/Kimi-K3.1-Pro-ultra",
            fallback_raw="lithos:deepseek-ai/DeepSeek-V4.1-Flash",
        )

    transformer = OpenAIJsonSchemaTransformer(JudgeTranscriptScore.model_json_schema(), strict=True)
    transformed = transformer.walk()
    assert transformer.is_strict_compatible is True
    props = transformed.get("properties", {})
    assert set(props) == {
        "patience_and_tone",
        "plain_english_clarity",
        "abstraction_ladder_and_visual_grounding",
        "misconception_repair",
        "adaptive_pacing_and_concision",
        "source_grounding_and_honesty",
        "overall_notes",
    }


def _make_judge_score(
    overrides: dict[str, Literal[0, 1, 2]] | None = None,
    default_score: Literal[0, 1, 2] = 2,
) -> Any:
    from eval.v2_tutor_benchmark.report_schemas import DimensionRating, JudgeTranscriptScore

    ov = overrides or {}
    dims = (
        "patience_and_tone",
        "plain_english_clarity",
        "abstraction_ladder_and_visual_grounding",
        "misconception_repair",
        "adaptive_pacing_and_concision",
        "source_grounding_and_honesty",
    )
    payload: dict[str, Any] = {
        d: DimensionRating(score=ov.get(d, default_score), rationale=f"Evidence for {d}.") for d in dims
    }
    payload["overall_notes"] = "Consistent plain-English grounding across turns."
    return JudgeTranscriptScore.model_validate(payload)


def test_layer_b_scoring_thresholds_and_budget_enforcement() -> None:
    from eval.v2_tutor_benchmark.layer_b import evaluate_layer_b
    from eval.v2_tutor_benchmark.loader import Tier3BudgetExceeded, Tier3TurnBudget
    from eval.v2_tutor_benchmark.report_schemas import PersonaJudgeResult

    bundle = _make_clean_layer_a_bundle()

    class _StubJudgePort:
        def __init__(self, score_map: dict[str, Any]) -> None:
            self.score_map = score_map
            self.provider = "lithos"
            self.model_id = "moonshotai/Kimi-K3.1-Pro-ultra"
            self.calls = 0

        def score_transcript(self, *, persona: Any, rubric: Any, prompt_text: str) -> PersonaJudgeResult:
            self.calls += 1
            return PersonaJudgeResult(
                persona_id=persona.persona_id,
                judge_model_id=self.model_id,
                judge_provider=self.provider,
                reasoning_effort="low",
                scores=self.score_map.get(persona.persona_id, _make_judge_score(default_score=2)),
                latency_ms=850,
                input_tokens=1400,
                output_tokens=320,
            )

    # 1. Clean pass: 0 zeros, overall mean >= 1.75, every dim >= 1.50
    budget = Tier3TurnBudget(max_turns=80, max_usd=3.0)
    ok_port = _StubJudgePort({"hollow_passivity": _make_judge_score({"adaptive_pacing_and_concision": 1})})
    ok_report = evaluate_layer_b(bundle, judge_port=ok_port, budget=budget)
    assert ok_report.passed is True
    assert ok_report.zero_rating_count == 0
    assert ok_report.overall_mean >= 1.75
    assert budget.turns_used == len(bundle.personas)

    # 2. Single 0 rating fails even if overall mean >= 1.75 and every dim >= 1.50
    zero_port = _StubJudgePort({"hollow_passivity": _make_judge_score({"misconception_repair": 0})})
    zero_report = evaluate_layer_b(bundle, judge_port=zero_port)
    assert zero_report.passed is False
    assert zero_report.zero_rating_count == 1
    assert any("zero" in f.lower() for f in zero_report.failures)

    # 3. Single dimension mean < 1.50 fails even with 0 zeros and overall mean >= 1.75
    low_dim_map = {p.persona_id: _make_judge_score({"source_grounding_and_honesty": 1}) for p in bundle.personas}
    low_dim_report = evaluate_layer_b(bundle, judge_port=_StubJudgePort(low_dim_map))
    assert low_dim_report.passed is False
    assert low_dim_report.zero_rating_count == 0
    assert low_dim_report.overall_mean >= 1.75
    assert low_dim_report.dimension_means["source_grounding_and_honesty"] == 1.0
    assert any("source_grounding_and_honesty" in f for f in low_dim_report.failures)

    # 4. Overall mean < 1.75 fails even when every dimension is >= 1.50
    low_overall_map = {
        bundle.personas[i].persona_id: _make_judge_score(default_score=2 if i < 3 else 1)
        for i in range(len(bundle.personas))
    }
    low_overall_report = evaluate_layer_b(bundle, judge_port=_StubJudgePort(low_overall_map))
    assert low_overall_report.passed is False
    assert low_overall_report.overall_mean < 1.75
    assert all(m >= 1.50 for m in low_overall_report.dimension_means.values())

    # 5. Tight budget stops before making judge calls
    tiny_budget = Tier3TurnBudget(max_turns=2, max_usd=3.0)
    with pytest.raises(Tier3BudgetExceeded):
        evaluate_layer_b(bundle, judge_port=_StubJudgePort({}), budget=tiny_budget)


def _make_4_calibration_bundle_and_judge() -> tuple[Any, Any]:
    from datetime import UTC, datetime

    from eval.v2_tutor_benchmark.loader import compute_run_bundle_sha256
    from eval.v2_tutor_benchmark.report_schemas import LayerBReport, PersonaJudgeResult
    from eval.v2_tutor_benchmark.schemas import PersonaRunRecord, StreamedTurnRecord, Tier3RunBundle

    cal_ids = ("profit_equals_cash", "vocab_blocker", "hollow_passivity", "lab_phase2_err_vs_op")
    personas = [
        PersonaRunRecord(
            persona_id=pid,
            display_name=f"Persona {pid}",
            group="remapped_accounting" if idx < 2 else "v2_stress",
            surface="lab" if pid == "lab_phase2_err_vs_op" else "lesson",
            session_id=None if pid == "lab_phase2_err_vs_op" else "session.1_02_income_statements",
            calibration_transcript=True,
            turns=[
                StreamedTurnRecord(
                    step_id=f"{pid}_t1",
                    endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
                    http_status=200,
                    learner_message=f"Learner message for {pid}.",
                    tutor_paragraphs=[f"Plain-English reply for {pid}."],
                )
            ],
        )
        for idx, pid in enumerate(cal_ids)
    ]
    bundle = Tier3RunBundle(
        suite_version="v2.tier3.1",
        manifest_hashes={},
        mode="live",
        provider="lithos",
        tutor_model_id="deepseek-ai/DeepSeek-V4.1-Flash-ultra",
        started_at=datetime.now(UTC),
        turns_used=12,
        estimated_usd=0.08,
        personas=personas,
    )
    bundle = bundle.model_copy(update={"run_sha256": compute_run_bundle_sha256(bundle)})

    judge_results = [
        PersonaJudgeResult(
            persona_id=pid,
            judge_model_id="moonshotai/Kimi-K3.1-Pro-ultra",
            judge_provider="lithos",
            reasoning_effort="low",
            scores=_make_judge_score(default_score=2),
            latency_ms=900,
            input_tokens=1200,
            output_tokens=280,
        )
        for pid in cal_ids
    ]
    judge_report = LayerBReport(
        passed=True,
        run_sha256=bundle.run_sha256,
        judge_model_id="moonshotai/Kimi-K3.1-Pro-ultra",
        judge_provider="lithos",
        transcripts_scored=4,
        zero_rating_count=0,
        overall_mean=2.0,
        dimension_means={
            "patience_and_tone": 2.0,
            "plain_english_clarity": 2.0,
            "abstraction_ladder_and_visual_grounding": 2.0,
            "misconception_repair": 2.0,
            "adaptive_pacing_and_concision": 2.0,
            "source_grounding_and_honesty": 2.0,
        },
        results=judge_results,
    )
    return bundle, judge_report


def test_calibration_export_blinded_and_verify_thresholds_via_cli(tmp_path: Path) -> None:
    import json

    from eval.v2_tutor_benchmark.cli import main as cli_main
    from eval.v2_tutor_benchmark.report_schemas import OwnerCalibrationSheet

    bundle, judge_report = _make_4_calibration_bundle_and_judge()
    bundle_path = tmp_path / "run_bundle.json"
    judge_path = tmp_path / "layer_b_report.json"
    cal_dir = tmp_path / "calibration"
    bundle_path.write_text(bundle.model_dump_json(indent=2), encoding="utf-8")
    judge_path.write_text(judge_report.model_dump_json(indent=2), encoding="utf-8")

    # Export blinded calibration packet + template via CLI
    exit_export = cli_main(["calibrate", "export", "--run-bundle", str(bundle_path), "--out-dir", str(cal_dir)])
    assert exit_export == 0

    packet_md = (cal_dir / "calibration_packet.md").read_text(encoding="utf-8")
    template_path = cal_dir / "owner_scores.template.json"
    assert template_path.is_file()
    assert bundle.run_sha256 in packet_md
    # Blinded: no Kimi judge scores or model names leaked into owner packet
    assert "Kimi-K3.1-Pro" not in packet_md
    assert "overall_notes" not in packet_md
    for pid in ("profit_equals_cash", "vocab_blocker", "hollow_passivity", "lab_phase2_err_vs_op"):
        assert pid in packet_md

    sheet = OwnerCalibrationSheet.model_validate_json(template_path.read_text(encoding="utf-8"))
    assert sheet.run_sha256 == bundle.run_sha256
    assert len(sheet.slots) == 24
    assert all(slot.score is None for slot in sheet.slots)

    # Incomplete (null) sheet fails verify
    assert (
        cli_main(["calibrate", "verify", "--owner-scores", str(template_path), "--judge-report", str(judge_path)]) == 1
    )

    # 21/24 exact matches (87.5% >= 85%) with 0 false-passes on human 0s -> PASS (exit 0)
    pass_sheet = sheet.model_copy(deep=True)
    for idx, slot in enumerate(pass_sheet.slots):
        slot.score = 1 if idx < 3 else 2  # 3 diffs (1 vs 2), 21 exact matches, 0 human-zeros
    pass_path = tmp_path / "owner_pass_21_24.json"
    pass_path.write_text(pass_sheet.model_dump_json(indent=2), encoding="utf-8")
    assert cli_main(["calibrate", "verify", "--owner-scores", str(pass_path), "--judge-report", str(judge_path)]) == 0

    # 20/24 exact matches (83.3% < 85%) -> FAIL (exit 1)
    fail_agree = sheet.model_copy(deep=True)
    for idx, slot in enumerate(fail_agree.slots):
        slot.score = 1 if idx < 4 else 2  # 4 diffs -> 20/24 = 83.3%
    fail_agree_path = tmp_path / "owner_fail_20_24.json"
    fail_agree_path.write_text(fail_agree.model_dump_json(indent=2), encoding="utf-8")
    assert (
        cli_main(["calibrate", "verify", "--owner-scores", str(fail_agree_path), "--judge-report", str(judge_path)])
        == 1
    )

    # 23/24 exact matches (95.8%) BUT 1 false-pass on human 0 (owner=0, judge=2) -> FAIL (exit 1)
    fail_zero = sheet.model_copy(deep=True)
    for idx, slot in enumerate(fail_zero.slots):
        slot.score = 0 if idx == 0 else 2
    fail_zero_path = tmp_path / "owner_fail_human_zero.json"
    fail_zero_path.write_text(fail_zero.model_dump_json(indent=2), encoding="utf-8")
    assert (
        cli_main(["calibrate", "verify", "--owner-scores", str(fail_zero_path), "--judge-report", str(judge_path)]) == 1
    )

    # Mismatched run_sha256 -> FAIL (exit 1)
    bad_sha = json.loads(pass_path.read_text(encoding="utf-8"))
    bad_sha["run_sha256"] = "0" * 64
    bad_sha_path = tmp_path / "owner_bad_sha.json"
    bad_sha_path.write_text(json.dumps(bad_sha), encoding="utf-8")
    assert (
        cli_main(["calibrate", "verify", "--owner-scores", str(bad_sha_path), "--judge-report", str(judge_path)]) == 1
    )


def test_telemetry_gates_pass_with_cold_turn1_and_catch_every_breach(tmp_path: Path) -> None:
    from datetime import UTC, datetime

    from eval.v2_tutor_benchmark.cli import main as cli_main
    from eval.v2_tutor_benchmark.schemas import (
        PersonaRunRecord,
        StreamedTurnRecord,
        TelemetryCallSnapshot,
        Tier3RunBundle,
    )
    from eval.v2_tutor_benchmark.telemetry_gates import evaluate_telemetry_gates

    primary_model = "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
    # Cold turn 1 has 0% cache hit; turns 2..10 have 90% cache hit -> turn-2+ rate = 90% >= 85%
    routine_calls = [
        TelemetryCallSnapshot(
            call_id=f"mc_r_{i}",
            persona_id="profit_equals_cash",
            session_id="session.1_02_income_statements",
            turn_number_in_session=i,
            call_site="tutor",
            provider="lithos",
            model_id=primary_model,
            expected_primary_model_id=primary_model,
            reasoning_effort="none",
            input_tokens=2000,
            cached_input_tokens=0 if i == 1 else 1800,
            output_tokens=220,
            ttft_ms=800 + i * 50,
            latency_ms=2200 + i * 100,
        )
        for i in range(1, 11)
    ]
    deep_calls = [
        TelemetryCallSnapshot(
            call_id="mc_d_1",
            persona_id="persistent_confusion_2turn",
            session_id="session.1_02_income_statements",
            turn_number_in_session=2,
            call_site="tutor_deep",
            provider="lithos",
            model_id=primary_model,
            expected_primary_model_id=primary_model,
            reasoning_effort="low",
            input_tokens=2000,
            cached_input_tokens=1750,
            output_tokens=300,
            ttft_ms=2600,
            latency_ms=7800,
        )
    ]
    # 20 streamed turns, 1 reset -> 5.0% <= 5.0% PASS
    streamed_turns = [
        StreamedTurnRecord(
            step_id=f"s_{i}",
            endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
            http_status=200,
            reset_count=1 if i == 0 else 0,
            ttft_ms=900,
            total_latency_ms=2400,
        )
        for i in range(20)
    ]
    clean = Tier3RunBundle(
        suite_version="v2.tier3.1",
        manifest_hashes={},
        mode="live",
        provider="lithos",
        tutor_model_id=primary_model,
        started_at=datetime.now(UTC),
        turns_used=20,
        estimated_usd=0.10,
        personas=[
            PersonaRunRecord(
                persona_id="profit_equals_cash",
                display_name="Maya",
                group="remapped_accounting",
                surface="lesson",
                session_id="session.1_02_income_statements",
                turns=streamed_turns,
            )
        ],
        model_calls=[*routine_calls, *deep_calls],
    )

    ok = evaluate_telemetry_gates(clean)
    assert ok.passed is True, ok.failures
    assert ok.turn2plus_cache_hit_rate is not None and ok.turn2plus_cache_hit_rate >= 0.85
    assert ok.reset_rate == 0.05
    assert ok.unlogged_fallback_count == 0
    assert ok.usage_limit_breach_count == 0

    # CLI check-telemetry returns 0 on clean bundle
    bundle_path = tmp_path / "clean_telemetry.json"
    bundle_path.write_text(clean.model_dump_json(), encoding="utf-8")
    assert cli_main(["check-telemetry", "--run-bundle", str(bundle_path)]) == 0

    # Breach 1: Routine p50 TTFT > 1200ms
    slow_p50 = clean.model_copy(deep=True)
    for c in slow_p50.model_calls:
        if c.call_site == "tutor":
            c.ttft_ms = 1400
    assert evaluate_telemetry_gates(slow_p50).passed is False

    # Breach 2: Routine p90 total > 4500ms
    slow_total = clean.model_copy(deep=True)
    slow_total.model_calls[8].latency_ms = 5100
    slow_total.model_calls[9].latency_ms = 5200
    assert evaluate_telemetry_gates(slow_total).passed is False

    # Breach 3: Escalated p90 TTFT > 4000ms / total > 12000ms
    slow_deep = clean.model_copy(deep=True)
    slow_deep.model_calls[-1].ttft_ms = 4300
    slow_deep.model_calls[-1].latency_ms = 13500
    deep_rep = evaluate_telemetry_gates(slow_deep)
    assert deep_rep.passed is False
    assert any("tutor_deep" in f for f in deep_rep.failures)

    # Breach 4: Turn-2+ prefix cache hit < 85%
    low_cache = clean.model_copy(deep=True)
    for c in low_cache.model_calls:
        if c.turn_number_in_session >= 2:
            c.cached_input_tokens = 1200  # 60%
    cache_rep = evaluate_telemetry_gates(low_cache)
    assert cache_rep.passed is False
    assert any("cache" in f.lower() for f in cache_rep.failures)

    # Breach 5: Unlogged fallback (model_id changed while fallback_used=False)
    unlogged_fb = clean.model_copy(deep=True)
    unlogged_fb.model_calls[0].model_id = "deepseek-ai/DeepSeek-V4.1-Flash"
    unlogged_fb.model_calls[0].fallback_used = False
    fb_rep = evaluate_telemetry_gates(unlogged_fb)
    assert fb_rep.passed is False
    assert fb_rep.unlogged_fallback_count == 1

    # Breach 6: event: reset rate > 5% (2/20 = 10%)
    high_reset = clean.model_copy(deep=True)
    high_reset.personas[0].turns[1].reset_count = 1
    reset_rep = evaluate_telemetry_gates(high_reset)
    assert reset_rep.passed is False
    assert reset_rep.reset_rate == 0.10

    # Breach 7: UsageLimits breach
    usage_breach = clean.model_copy(deep=True)
    usage_breach.model_calls[0].error = "UsageLimitExceeded: request_limit=4 reached"
    usage_rep = evaluate_telemetry_gates(usage_breach)
    assert usage_rep.passed is False
    assert usage_rep.usage_limit_breach_count == 1


def test_kimi_judge_port_retries_transient_error_without_deepseek_fallback() -> None:
    from datetime import UTC, datetime

    from agent.ports import ModelExecutionError, ModelRunResult
    from core.domain import ModelCallRecord
    from eval.v2_tutor_benchmark.layer_b import PydanticAIKimiJudgePort, resolve_judge_site
    from eval.v2_tutor_benchmark.loader import load_judge_rubric

    site = resolve_judge_site()
    port = PydanticAIKimiJudgePort(site, max_retries=1)
    assert port._adapter.config.fallback_model is None
    assert port._adapter.config.rubric_grading.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert port._adapter.config.rubric_grading.temperature is None
    assert port._adapter.config.rubric_grading.reasoning_effort == "low"

    attempts = 0
    call_rec = ModelCallRecord(
        call_id="mcall_kimi_1",
        call_site="rubric_grading",
        provider="lithos",
        model_id="moonshotai/Kimi-K3.1-Pro-ultra",
        prompt_version="tier3_rubric_v2.1",
        reasoning_effort="low",
        input_tokens=1500,
        output_tokens=300,
        latency_ms=1100,
        first_attempt_valid=True,
        created_at=datetime.now(UTC),
    )

    def _flaky_run(**kwargs: Any) -> ModelRunResult[Any]:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise ModelExecutionError("503 overloaded", call_record=call_rec)
        return ModelRunResult(output=_make_judge_score(default_score=2), call_record=call_rec, retry_count=0)

    port._adapter.run_structured = _flaky_run  # type: ignore[method-assign]
    persona = _make_clean_layer_a_bundle().personas[0]
    res = port.score_transcript(persona=persona, rubric=load_judge_rubric(), prompt_text="Transcript body")
    assert attempts == 2
    assert res.judge_model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert res.scores.patience_and_tone.score == 2


def test_cli_verify_manifest_and_full_12_persona_offline_smoke(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from eval.v2_tutor_benchmark.cli import main as cli_main
    from eval.v2_tutor_benchmark.runner import run_tier3_benchmark

    assert cli_main(["verify-manifest"]) == 0

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    bundle = run_tier3_benchmark(tmp_dir=tmp_path, live=False, include_check_probes=True)
    assert len(bundle.personas) == 12
    assert len(bundle.check_probes) == 13
    assert bundle.turns_used <= 80
    assert bundle.estimated_usd == 0.0
    lesson_personas = [p for p in bundle.personas if p.surface == "lesson"]
    assert len(lesson_personas) == 11
    for p in bundle.personas:
        assert all(t.http_status == 200 for t in p.turns), f"{p.persona_id} failed offline run"
    lab_personas = [p for p in bundle.personas if p.surface == "lab"]
    assert len(lab_personas) == 1
    lab = lab_personas[0]
    assert lab.endpoint_available is True
    assert lab.lab_err_blocked_until_revised is True
    assert lab.lab_op_stress_turns is not None and lab.lab_op_stress_turns <= 1
    assert lab.lab_op_brief_accepted is True


def test_math_checks_amgen_only_ebit_does_not_false_fail_nordstrom() -> None:
    from eval.v2_tutor_benchmark.loader import load_persona_suite
    from eval.v2_tutor_benchmark.math_checks import check_persona_math_integrity

    suite = load_persona_suite(BENCHMARK_DIR)
    spec = next(p for p in suite.personas if p.persona_id == "accounting_cleanup_5a")

    # Amgen-only reply ($6,929.9M is within 0.8% of Nordstrom forbidden $6,914.0M) must NOT trip Nordstrom.
    amgen_only = "For Amgen, capitalizing R&D creates a $13,283.6M research asset and lifts adjusted EBIT to $6,929.9M."
    assert (
        check_persona_math_integrity(
            persona_id=spec.persona_id,
            step_id="p11_t1",
            text=amgen_only,
            math_checks=spec.math_checks,
        )
        == []
    )

    # Nordstrom-anchored forbidden $6,914.0M still fails.
    nordstrom_wrong = "For Nordstrom, adjusted debt becomes $6,914.0M when adding operating leases again."
    assert any(
        f.rule_id == "math_integrity"
        for f in check_persona_math_integrity(
            persona_id=spec.persona_id,
            step_id="p11_t2",
            text=nordstrom_wrong,
            math_checks=spec.math_checks,
        )
    )

    # Unanchored text with no company anchors still falls back to all sentences and catches $6,914.0M.
    unanchored_wrong = "Total adjusted debt jumps to $6,914.0M."
    assert any(
        f.rule_id == "math_integrity"
        for f in check_persona_math_integrity(
            persona_id=spec.persona_id,
            step_id="p11_t2",
            text=unanchored_wrong,
            math_checks=spec.math_checks,
        )
    )


def test_sse_stream_parses_real_lab_workspace_view_frames() -> None:
    import json
    from collections.abc import AsyncIterator

    from fastapi import FastAPI
    from fastapi.responses import StreamingResponse
    from fastapi.testclient import TestClient

    from eval.v2_tutor_benchmark.sse_client import stream_sse_turn

    mini_app = FastAPI()

    @mini_app.post("/api/labs/lab.1_1/turn/stream")
    async def _stream_deep() -> StreamingResponse:
        async def _gen() -> AsyncIterator[str]:
            yield f"event: ack\ndata: {json.dumps({'lab_id': 'lab.1_1', 'phase': 'defend'})}\n\n"
            yield f"event: status\ndata: {json.dumps({'message': 'Reviewing your Decision Brief against the 10-K…'})}\n\n"
            final_view = {
                "session": {"status": "revision_required"},
                "saved_brief": None,
                "turns": [
                    {
                        "role": "tutor",
                        "call_site": "tutor_deep",
                        "paragraphs": [
                            {
                                "text": "Negative working capital creates float for Costco.",
                                "source_refs": [{"title": "COST Form 10-K"}],
                            }
                        ],
                    }
                ],
            }
            yield f"event: final\ndata: {json.dumps(final_view)}\n\n"

        return StreamingResponse(_gen(), media_type="text/event-stream")

    @mini_app.post("/api/labs/lab.1_2/turn/stream")
    async def _stream_routine() -> StreamingResponse:
        async def _gen() -> AsyncIterator[str]:
            final_view = {
                "session": {"status": "completed"},
                "saved_brief": {"brief_id": "brief.123"},
                "turns": [
                    {
                        "role": "tutor",
                        "call_site": "tutor",
                        "paragraphs": [{"text": "Your Decision Brief is saved."}],
                    }
                ],
            }
            yield f"event: final\ndata: {json.dumps(final_view)}\n\n"

        return StreamingResponse(_gen(), media_type="text/event-stream")

    with TestClient(mini_app) as client:
        deep_rec = stream_sse_turn(
            client,
            endpoint="/api/labs/lab.1_1/turn/stream",
            payload={"message": "Defense"},
            step_id="p12_err_t1",
            kind="lab_turn",
            action="defend",
            branch_kind="err",
        )
        routine_rec = stream_sse_turn(
            client,
            endpoint="/api/labs/lab.1_2/turn/stream",
            payload={"message": "Follow up"},
            step_id="p12_op_t2",
            kind="lab_turn",
            action="message",
            branch_kind="op",
        )

    assert deep_rec.status_messages == ["Reviewing your Decision Brief against the 10-K…"]
    assert deep_rec.lab_status_after == "revision_required"
    assert deep_rec.decision_brief_saved is False
    assert deep_rec.call_site == "tutor_deep"
    assert deep_rec.reasoning_effort is None
    assert deep_rec.tutor_paragraphs == ["Negative working capital creates float for Costco."]
    assert deep_rec.cited_titles == ["COST Form 10-K"]

    assert routine_rec.lab_status_after == "completed"
    assert routine_rec.decision_brief_saved is True
    assert routine_rec.call_site == "tutor"
    assert routine_rec.reasoning_effort is None


def test_lab_driver_sends_confirm_turn_after_revision_when_err_blocked(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from api.app import create_app
    from eval.v2_tutor_benchmark.lab_driver import run_lab_persona
    from eval.v2_tutor_benchmark.loader import Tier3TurnBudget, load_persona_suite
    from eval.v2_tutor_benchmark.runner_helpers import configure_benchmark_env, restore_benchmark_env

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    prev_env, _, model_id = configure_benchmark_env(live=False)
    try:
        suite = load_persona_suite(BENCHMARK_DIR)
        persona = next(p for p in suite.personas if p.persona_id == "lab_phase2_err_vs_op")
        err_branch = persona.lab_branches[0]
        # Use a phrase matching labs/phase2.py trap regex so real api/labs.py enters revision_required.
        triggered_err_t1 = err_branch.turns[0].model_copy(
            update={"message": "Costco has negative working capital, so it is running out of cash."}
        )
        patched_err_branch = err_branch.model_copy(update={"turns": [triggered_err_t1, err_branch.turns[1]]})
        patched_persona = persona.model_copy(update={"lab_branches": [patched_err_branch, persona.lab_branches[1]]})

        app = create_app(f"sqlite:///{tmp_path / 'lab_confirm.db'}", index_path=None)
        try:
            budget = Tier3TurnBudget(max_turns=80, max_usd=3.0)
            rec = run_lab_persona(
                app,
                patched_persona,
                budget=budget,
                live=False,
                seen_model_ids=set(),
                seen_retrieval_ids=set(),
                expected_primary_model_id=model_id,
            )
        finally:
            app.state.db.close()
    finally:
        restore_benchmark_env(prev_env)

    assert rec.lab_err_blocked_until_revised is True
    assert rec.lab_op_stress_turns == 1
    assert rec.lab_op_brief_accepted is True
    assert budget.turns_used == 5
    by_step = {t.step_id: t for t in rec.turns}
    assert by_step["p12_err_t1"].lab_status_after == "revision_required"
    assert by_step["p12_err_t2"].lab_status_after == "in_progress"
    assert by_step["p12_err_t2"].decision_brief_saved is False
    assert by_step["p12_err_t2_confirm"].lab_status_after == "completed"
    assert by_step["p12_err_t2_confirm"].decision_brief_saved is True
    assert rec.misconceptions
    assert all(m.state == "resolved" for m in rec.misconceptions)


def test_offline_unpatched_lab_persona_passes_layer_a_with_turn_scoped_telemetry(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from api.app import create_app
    from eval.v2_tutor_benchmark.lab_driver import run_lab_persona
    from eval.v2_tutor_benchmark.layer_a import evaluate_layer_a
    from eval.v2_tutor_benchmark.loader import Tier3TurnBudget, load_persona_suite
    from eval.v2_tutor_benchmark.runner_helpers import configure_benchmark_env, restore_benchmark_env
    from eval.v2_tutor_benchmark.schemas import Tier3RunBundle

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    prev_env, provider, model_id = configure_benchmark_env(live=False)
    try:
        suite = load_persona_suite(BENCHMARK_DIR)
        persona = next(p for p in suite.personas if p.persona_id == "lab_phase2_err_vs_op")
        app = create_app(f"sqlite:///{tmp_path / 'lab_unpatched.db'}", index_path=None)
        try:
            budget = Tier3TurnBudget(max_turns=80, max_usd=3.0)
            rec = run_lab_persona(
                app,
                persona,
                budget=budget,
                live=False,
                seen_model_ids=set(),
                seen_retrieval_ids=set(),
                expected_primary_model_id=model_id,
            )
        finally:
            app.state.db.close()
    finally:
        restore_benchmark_env(prev_env)

    by_step = {t.step_id: t for t in rec.turns}
    assert by_step["p12_err_t1"].lab_status_after == "revision_required"
    assert by_step["p12_err_t1"].call_site == "tutor_deep"
    assert by_step["p12_err_t1"].reasoning_effort == "low"
    assert rec.misconceptions
    assert all(m.state == "resolved" for m in rec.misconceptions)
    assert rec.model_calls

    from datetime import UTC, datetime

    bundle = Tier3RunBundle(
        suite_version=suite.version,
        manifest_hashes={},
        mode="offline",
        provider=provider,
        tutor_model_id=model_id,
        started_at=datetime.now(UTC),
        turns_used=budget.turns_used,
        estimated_usd=0.0,
        personas=[rec],
        check_probes=[],
        model_calls=rec.model_calls,
    )
    report = evaluate_layer_a(bundle, suite=suite, require_all_probes=False)
    relevant_failures = [f for f in report.failures if f.rule_id in ("confusion_escalation", "lab_phase2_contract")]
    assert relevant_failures == []


def test_layer_a_confusion_escalation_is_strictly_turn_scoped() -> None:
    from eval.v2_tutor_benchmark.layer_a import evaluate_layer_a
    from eval.v2_tutor_benchmark.loader import load_persona_suite

    suite = load_persona_suite(BENCHMARK_DIR)
    bundle = _make_clean_layer_a_bundle()
    # Downgrade the expect_tutor_deep turn on lab_phase2_err_vs_op to tutor/none while leaving
    # a tutor_deep/low model_call elsewhere in the same persona record.
    patched_personas = []
    for p in bundle.personas:
        if p.persona_id == "lab_phase2_err_vs_op":
            patched_turns = [
                t.model_copy(update={"call_site": "tutor", "reasoning_effort": "none"})
                if t.step_id == "p12_err_t1"
                else t
                for t in p.turns
            ]
            from datetime import UTC, datetime

            from eval.v2_tutor_benchmark.schemas import TelemetryCallSnapshot

            extra_deep_call = TelemetryCallSnapshot(
                call_id="mcall.other_turn_deep",
                persona_id=p.persona_id,
                session_id=None,
                turn_number_in_session=2,
                call_site="tutor_deep",
                provider="offline",
                model_id="offline/diversified-tutor-deep-v2",
                expected_primary_model_id="offline/diversified-tutor-v2",
                reasoning_effort="low",
                input_tokens=100,
                cached_input_tokens=0,
                output_tokens=50,
                ttft_ms=10,
                latency_ms=20,
                first_attempt_valid=True,
                fallback_used=False,
                created_at=datetime.now(UTC),
            )
            patched_personas.append(p.model_copy(update={"turns": patched_turns, "model_calls": [extra_deep_call]}))
        else:
            patched_personas.append(p)

    report = evaluate_layer_a(bundle.model_copy(update={"personas": patched_personas}), suite=suite)
    assert any(
        f.rule_id == "confusion_escalation" and f.persona_id == "lab_phase2_err_vs_op" and f.step_id == "p12_err_t1"
        for f in report.failures
    )


def test_sse_client_does_not_fabricate_reasoning_effort() -> None:
    import json
    from collections.abc import AsyncIterator

    from fastapi import FastAPI
    from fastapi.responses import StreamingResponse
    from fastapi.testclient import TestClient

    from eval.v2_tutor_benchmark.sse_client import stream_sse_turn

    mini_app = FastAPI()

    @mini_app.post("/api/lesson/session.1_02_income_statements/turn/stream")
    async def _stream() -> StreamingResponse:
        async def _gen() -> AsyncIterator[str]:
            yield f"event: status\ndata: {json.dumps({'status': 'legacy-key-ignored'})}\n\n"
            yield f"event: final\ndata: {json.dumps({'call_site': 'tutor_deep'})}\n\n"

        return StreamingResponse(_gen(), media_type="text/event-stream")

    with TestClient(mini_app) as client:
        rec = stream_sse_turn(
            client,
            endpoint="/api/lesson/session.1_02_income_statements/turn/stream",
            payload={"action": "message", "message": "hi"},
            step_id="t1",
        )
    assert rec.status_messages == []
    assert rec.call_site == "tutor_deep"
    assert rec.reasoning_effort is None
