"""End-to-end Phase 3 tutor, adaptive decomposition, exact resume, widget feedback, and trace tests."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from agent.checks import find_expected_choice
from agent.ports import ModelExecutionError
from api.app import create_app
from core.domain import Chunk, ModelCallRecord
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import VectorRecord
from retrieval.service import RetrievalService


def _seed_test_retrieval(app: Any) -> None:
    """Populate in-memory vector store with real Damodaran-style chunks for Track 1 & Track 3 concepts."""
    store = InMemoryVectorStore()
    embeddings = LocalHashEmbeddings()
    reranker = LexicalHybridReranker()
    chunks = [
        Chunk(
            chunk_id="chunk.t1_inc",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_statements_and_ratios",
            concept_ids=[
                "concept.income_statement",
                "concept.accrual_vs_cash",
                "concept.revenue_recognition",
                "concept.three_statement_links",
            ],
            locator="Accounting 101 · Slide 6",
            difficulty=1,
            text="The income statement measures revenues earned and expenses incurred over a period under accrual accounting, distinct from when cash moves.",
            text_for_embedding="income statement revenue recognition accrual vs cash expenses net income period",
        ),
        Chunk(
            chunk_id="chunk.t1_bs",
            source_id="src.accounting_101",
            source_kind="slide",
            track_id="track.1_accounting",
            module_id="module.1_1_statements_and_ratios",
            concept_ids=["concept.accounting_identity", "concept.balance_sheet", "concept.three_statement_links"],
            locator="Accounting 101 · Slide 12",
            difficulty=1,
            text="The balance sheet is a snapshot of assets funded by liabilities and shareholders' equity at a point in time, obeying the accounting identity Assets = Liabilities + Equity.",
            text_for_embedding="accounting identity balance sheet snapshot assets liabilities equity",
        ),
        Chunk(
            chunk_id="chunk.t1_cf",
            source_id="src.accounting_101",
            source_kind="lecture",
            track_id="track.1_accounting",
            module_id="module.1_1_statements_and_ratios",
            concept_ids=[
                "concept.cash_flow_statement",
                "concept.cash_flows_vs_earnings",
                "concept.three_statement_links",
                "concept.accrual_vs_cash",
            ],
            locator="Accounting Lecture 2 · 14:20",
            difficulty=1,
            text="The cash flow statement reconciles accounting net income to real cash inflows and outflows across operating, investing, and financing activities.",
            text_for_embedding="cash flow statement cash flows vs earnings operating investing financing net income",
        ),
        Chunk(
            chunk_id="chunk.t3_cf",
            source_id="src.corp_fin_cf",
            source_kind="slide",
            track_id="track.3_foundations",
            module_id="module.3_1_tvm_and_rates",
            session_id="session.3_03_cash_flows",
            concept_ids=[
                "concept.cash_flows_vs_earnings",
                "concept.accrual_vs_cash",
                "concept.cash_flow_statement",
            ],
            locator="Foundations Deck · Cash Flows Slide 3",
            difficulty=1,
            text="Cash flows measure actual money arriving and leaving the business, whereas accounting earnings spread capital outlays over time through depreciation and accruals.",
            text_for_embedding="cash flows vs accounting earnings profit and cash tell different stories accrual cash flow statement",
        ),
        Chunk(
            chunk_id="chunk.t3_tvm",
            source_id="src.corp_fin_tvm",
            source_kind="slide",
            track_id="track.3_foundations",
            module_id="module.3_1_tvm_and_rates",
            concept_ids=["concept.time_value_of_money", "concept.discounting", "concept.present_value"],
            locator="Foundations Deck · Slide 4",
            difficulty=1,
            text="A dollar today is worth more than a dollar tomorrow because of opportunity cost, inflation, and risk; discounting divides future cash by (1+r)^t.",
            text_for_embedding="time value of money discounting present value rate horizon",
        ),
        Chunk(
            chunk_id="chunk.t3_bond_rf",
            source_id="src.valuation_rf",
            source_kind="slide",
            track_id="track.3_foundations",
            module_id="module.3_1_tvm_and_rates",
            concept_ids=["concept.bond_basics", "concept.risk_free_rate"],
            locator="Risk-Free Rate Deck · Slide 9",
            difficulty=2,
            text="A bond promises fixed coupons and face value at maturity. A clean risk-free rate subtracts sovereign default spread from the government bond yield in that currency.",
            text_for_embedding="bond coupon maturity yield clean risk-free rate sovereign default spread",
        ),
        Chunk(
            chunk_id="chunk.t3_wacc",
            source_id="src.valuation_wacc",
            source_kind="slide",
            track_id="track.4_corporate_finance",
            module_id="module.4_2_hurdle_rates",
            session_id="session.4_13_hurdle_rates_weights_and_wacc",
            concept_ids=[
                "concept.wacc",
                "concept.cost_of_equity",
                "concept.after_tax_cost_of_debt",
                "concept.capital_structure_weights",
            ],
            locator="Cost of Capital Deck · Slide 22",
            difficulty=2,
            text="WACC weights cost of equity and after-tax cost of debt by market-value capital structure weights because interest is tax deductible.",
            text_for_embedding="wacc cost of equity after-tax cost of debt market value weights",
        ),
    ]
    vectors = embeddings.embed_texts([c.text_for_embedding for c in chunks])
    store.upsert([VectorRecord(chunk=c, vector=v) for c, v in zip(chunks, vectors, strict=True)])
    svc = RetrievalService(embeddings=embeddings, store=store, reranker=reranker, db=app.state.db)
    app.state.retrieval = svc
    app.state.lesson_service._retrieval = svc


def _answer_for_check(check_payload: dict[str, Any]) -> str:
    from core.domain import CheckQuestion

    cq = CheckQuestion.model_validate(check_payload)
    choice = find_expected_choice(cq)
    return choice if choice is not None else cq.expected_idea


def test_curriculum_overview_unlock_gate_and_concept_drawer() -> None:
    app = create_app(":memory:")
    _seed_test_retrieval(app)
    client = TestClient(app)

    overview = client.get("/api/curriculum")
    assert overview.status_code == 200
    body = overview.json()
    assert len(body["tracks"]) == 7

    sessions_by_id = {
        s["session"]["session_id"]: s for t in body["tracks"] for m in t["modules"] for s in m["sessions"]
    }
    assert len(sessions_by_id) == 163
    assert sessions_by_id["session.1_00_preview"]["unlocked"] is True
    assert sessions_by_id["session.1_01_financial_statements_overview"]["unlocked"] is False
    assert sessions_by_id["session.1_01_financial_statements_overview"]["locked_reason"] is not None
    assert sessions_by_id["session.4_13_hurdle_rates_weights_and_wacc"]["unlocked"] is False

    # Locked session returns 403 with human-readable linear locked_reason.
    locked = client.post("/api/lesson/session.4_13_hurdle_rates_weights_and_wacc/start")
    assert locked.status_code == 403
    assert locked.json()["detail"]["locked_reason"]

    # Unknown session returns 404.
    assert client.post("/api/lesson/session.does_not_exist/start").status_code == 404

    # Concept Drawer card returns plain definition, prerequisites, dependents, and origin session title.
    card = client.get("/api/curriculum/concepts/concept.wacc")
    assert card.status_code == 200
    card_body = card.json()
    assert card_body["concept"]["concept_id"] == "concept.wacc"
    assert card_body["mastery"]["level"] == "unseen"
    assert card_body["introduced_in_session_title"] is not None
    assert len(card_body["prerequisites"]) >= 3

    assert client.get("/api/curriculum/concepts/concept.unknown_xyz").status_code == 404
    app.state.db.close()


def test_full_session_flow_with_midway_decomposition_reassembly_and_exact_resume(tmp_path: Path) -> None:
    """Proves §14 Phase 3 Verify: take real Session, confuse mid-way, walk frontier->target with reassembly, close & resume."""
    db_url = f"sqlite:///{tmp_path / 'phase3.db'}"
    app = create_app(db_url)
    _seed_test_retrieval(app)
    client = TestClient(app)
    headers = {"x-learner-id": "learner.dr_patel"}

    # Unlock Track 3 v1_beats lesson (session.3_03_cash_flows) via unlock_all; restore lock check at step 7.
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200

    session_id = "session.3_03_cash_flows"
    # 1. Start Session 3.03 (Beat 1: Framing / Cash Flows vs Earnings).
    s1 = client.post(f"/api/lesson/{session_id}/start", headers=headers)
    assert s1.status_code == 200
    state = s1.json()
    assert state["progress"]["current_beat_id"] == "beat.3_03_cash_flows_01_framing"
    assert len(state["turns"]) == 1
    first_turn = state["turns"][0]["tutor_turn"]
    assert first_turn["say"]
    assert first_turn["check"] is not None
    assert first_turn["cited"]  # Grounded citations populated from retrieval

    # 2. Pass Beat 1 via free-text (exercises model grader) and Beat 2 via authored choice (deterministic MCQ).
    for step_idx, expected_next in enumerate(
        (
            "beat.3_03_cash_flows_02_mechanics",
            "beat.3_03_cash_flows_03_synthesis",
        )
    ):
        cur_check = state["turns"][-1]["tutor_turn"]["check"]
        ans = _answer_for_check(cur_check)
        payload = (
            {"action": "answer_check", "message": cur_check["expected_idea"]}
            if step_idx == 0
            else {"action": "answer_check", "selected_choice": ans, "message": ans}
        )
        r_check = client.post(
            f"/api/lesson/{session_id}/turn",
            json=payload,
            headers=headers,
        )
        assert r_check.status_code == 200
        state = r_check.json()
        assert state["turns"][-1]["tutor_turn"]["advance"] is True
        r_next = client.post(
            f"/api/lesson/{session_id}/turn",
            json={"action": "continue"},
            headers=headers,
        )
        assert r_next.status_code == 200
        state = r_next.json()
        assert state["progress"]["current_beat_id"] == expected_next

    # 3. Simulate learner dragging a widget control + saving progress mid-way on Beat 3.
    ev_resp = client.post(
        "/api/widgets/events",
        json={
            "session_id": session_id,
            "beat_id": "beat.3_03_cash_flows_03_synthesis",
            "widget": "StatementExplorer",
            "control": "statement_tab",
            "old_value": "income_statement",
            "new_value": "cash_flow",
            "output_snapshot": {
                "company_id": "coca_cola",
                "statement_id": "cash_flow",
                "selected_row_key": "net_income",
                "linked_targets": [],
            },
        },
        headers=headers,
    )
    assert ev_resp.status_code == 201

    # 4. Learner clicks "I don't get this" on Beat 3 (concept.accrual_vs_cash -> walks unmastered prereqs).
    confused = client.post(
        f"/api/lesson/{session_id}/turn",
        json={"action": "confused", "message": "I don't get how accrual revenue differs from cash"},
        headers=headers,
    )
    assert confused.status_code == 200
    state = confused.json()
    rem = state["active_remediation"]
    assert rem is not None
    assert rem["target_concept_id"] == "concept.accrual_vs_cash"
    assert rem["reassembled"] is False
    assert len(rem["steps"]) >= 2
    turns_before_close = len(state["turns"])

    # 5. Simulate closing the tab & reopening a brand-new server instance against the same DB!
    app.state.db.close()
    app2 = create_app(db_url)
    _seed_test_retrieval(app2)
    client2 = TestClient(app2)

    resumed = client2.post(f"/api/lesson/{session_id}/start", headers=headers)
    assert resumed.status_code == 200
    r_state = resumed.json()
    assert r_state["progress"]["current_beat_id"] == "beat.3_03_cash_flows_03_synthesis"
    assert r_state["progress"]["completed_beat_ids"] == [
        "beat.3_03_cash_flows_01_framing",
        "beat.3_03_cash_flows_02_mechanics",
    ]
    assert len(r_state["turns"]) == turns_before_close  # Exact resume without duplicating turns
    assert r_state["active_remediation"]["path_id"] == rem["path_id"]
    assert r_state["progress"]["widget_states"]["StatementExplorer"]["statement_tab"] == "cash_flow"

    # 6. Walk upward through every remediation step until explicit reassembly finishes!
    cur_state = r_state
    while cur_state["active_remediation"] is not None:
        step_check = cur_state["turns"][-1]["tutor_turn"]["check"]
        assert step_check is not None
        step_ans = _answer_for_check(step_check)
        resp = client2.post(
            f"/api/lesson/{session_id}/turn",
            json={"action": "answer_check", "selected_choice": step_ans, "message": step_ans},
            headers=headers,
        )
        assert resp.status_code == 200
        cur_state = resp.json()

    final_turn = cur_state["turns"][-1]["tutor_turn"]
    final_text = " ".join(p["text"] for p in final_turn["say"]).lower()
    assert "reassembling" in final_text or "putting it back together" in final_text
    assert cur_state["remediation_history"][0]["reassembled"] is True
    assert cur_state["ready_for_assessment"] is True

    # 7. Verify mastery reached 'working' (never 'solid' in lessons); next session stays locked until post-class test is passed!
    assert cur_state["mastery"]["concept.accrual_vs_cash"]["level"] == "working"
    assert all(m["level"] != "solid" for m in cur_state["mastery"].values())

    assert client2.put("/api/curriculum/preferences", json={"unlock_all": False}, headers=headers).status_code == 200
    ov2 = client2.get("/api/curriculum", headers=headers).json()
    s_next = [
        s
        for t in ov2["tracks"]
        for m in t["modules"]
        for s in m["sessions"]
        if s["session"]["session_id"] == "session.3_04_what_is_risk"
    ][0]
    assert s_next["unlocked"] is False

    # 8. Verify /api/dev/calls and /api/dev/sessions/{id}/trace show complete end-to-end chronology (§12).
    calls = client2.get(
        f"/api/dev/calls?session_id={session_id}&limit=30",
        headers=headers,
    ).json()
    tutor_calls = [mc for mc in calls["model_calls"] if mc["call_site"] == "tutor"]
    grading_calls = [mc for mc in calls["model_calls"] if mc["call_site"] == "check_grading"]
    assert len(tutor_calls) == len(cur_state["turns"])
    assert len(grading_calls) >= 1
    assert all(mc["first_attempt_valid"] is True for mc in calls["model_calls"])
    assert len(calls["retrieval_calls"]) >= len(cur_state["turns"])

    trace = client2.get(
        f"/api/dev/sessions/{session_id}/trace",
        headers=headers,
    ).json()
    kinds = {entry["kind"] for entry in trace["timeline"]}
    assert {
        "lesson_turn",
        "model_call",
        "retrieval_call",
        "widget_event",
        "remediation_path",
        "mastery_evidence",
    }.issubset(kinds)
    app2.state.db.close()


def test_widget_events_flow_to_tutor_and_relevance_miss_is_honest() -> None:
    app = create_app(":memory:")
    _seed_test_retrieval(app)
    client = TestClient(app)
    headers = {"x-learner-id": "learner.wacc"}

    # Enable persisted unlock_all mode so learner can jump directly to Track 4 WACC session.
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200

    wacc_sid = "session.4_13_hurdle_rates_weights_and_wacc"
    started = client.post(f"/api/lesson/{wacc_sid}/start", headers=headers)
    assert started.status_code == 200

    # Drag debt_weight_pct inside WaccAssembler and send a follow-up question.
    ev = client.post(
        "/api/widgets/events",
        json={
            "session_id": wacc_sid,
            "beat_id": "beat.4_13_hurdle_rates_weights_and_wacc_02_mechanics",
            "widget": "WaccAssembler",
            "control": "debt_weight_pct",
            "old_value": 18.0,
            "new_value": 40.0,
            "output_snapshot": {
                "cost_of_equity_pct": 6.9995,
                "pre_tax_cost_of_debt_pct": 5.1,
                "after_tax_cost_of_debt_pct": 3.825,
                "equity_weight_pct": 60.0,
                "debt_weight_pct": 40.0,
                "wacc_pct": 5.7297,
                "tax_shield_benefit_pct": 1.275,
            },
        },
        headers=headers,
    )
    assert ev.status_code == 201

    msg = client.post(
        f"/api/lesson/{wacc_sid}/turn",
        json={"action": "message", "message": "Why did WACC drop when I moved debt weight?"},
        headers=headers,
    )
    assert msg.status_code == 200
    say_text = " ".join(p["text"] for p in msg.json()["turns"][-1]["tutor_turn"]["say"])
    assert "WACC Assembler" in say_text
    assert "debt weight" in say_text
    assert "40%" in say_text
    assert "WaccAssembler" not in say_text
    assert "debt_weight_pct" not in say_text

    # Test jump_beat + explicit progress save endpoint.
    saved = client.post(
        f"/api/lesson/{wacc_sid}/progress",
        json={
            "current_beat_id": "beat.4_13_hurdle_rates_weights_and_wacc_02_mechanics",
            "widget_states": {"WaccAssembler": {"debt_weight_pct": 35.0}},
        },
        headers=headers,
    )
    assert saved.status_code == 200
    assert saved.json()["progress"]["current_beat_id"] == "beat.4_13_hurdle_rates_weights_and_wacc_02_mechanics"

    jumped = client.post(
        f"/api/lesson/{wacc_sid}/turn",
        json={"action": "jump_beat", "beat_id": "beat.4_13_hurdle_rates_weights_and_wacc_01_framing"},
        headers=headers,
    )
    assert jumped.status_code == 200
    assert jumped.json()["progress"]["current_beat_id"] == "beat.4_13_hurdle_rates_weights_and_wacc_01_framing"

    # Swap retrieval to an empty index -> tutor honestly states curriculum doesn't cover it (§7.5).
    empty_svc = RetrievalService(
        embeddings=LocalHashEmbeddings(),
        store=InMemoryVectorStore(),
        reranker=LexicalHybridReranker(),
        db=app.state.db,
    )
    app.state.retrieval = empty_svc
    app.state.lesson_service._retrieval = empty_svc
    miss_resp = client.post(
        f"/api/lesson/{wacc_sid}/turn",
        json={"action": "message", "message": "How do you price exotic weather derivatives?"},
        headers=headers,
    )
    assert miss_resp.status_code == 200
    miss_turn = miss_resp.json()["turns"][-1]["tutor_turn"]
    assert miss_turn["cited"] == []
    miss_text = " ".join(p["text"] for p in miss_turn["say"]).lower()
    assert "doesn't cover that question" in miss_text
    app.state.db.close()


def test_model_failure_surfaces_http_502_with_call_id() -> None:
    """Provider failure must never fail silently — returns HTTP 502 naming call_id (§5.4, §15)."""

    class _FailingModelPort:
        def run_structured(self, **kwargs: Any) -> Any:
            rec = ModelCallRecord(
                call_id="mcall.fail_visible_1",
                call_site="tutor",
                model_id="openai/gpt-4o-mini",
                prompt_version="tutor_v1",
                input_tokens=0,
                output_tokens=0,
                latency_ms=12,
                first_attempt_valid=False,
                error="RuntimeError: upstream 503",
                session_id=kwargs.get("session_id"),
                created_at=datetime.now(UTC),
            )
            raise ModelExecutionError("upstream 503", call_record=rec)

    app = create_app(":memory:")
    app.state.lesson_service._model_port = _FailingModelPort()
    client = TestClient(app)

    resp = client.post("/api/lesson/session.1_00_preview/start")
    assert resp.status_code == 502
    assert resp.json()["detail"]["call_id"] == "mcall.fail_visible_1"
    app.state.db.close()


def test_model_failure_on_continue_does_not_skip_beat() -> None:
    """A 502 from run_tutor_turn must not advance lesson_progress.current_beat_id or skip a beat."""

    class _FailingAfterStartPort:
        def run_structured(self, **kwargs: Any) -> Any:
            rec = ModelCallRecord(
                call_id="mcall.fail_continue_1",
                call_site="tutor",
                model_id="openai/gpt-4o-mini",
                prompt_version="tutor_v1",
                input_tokens=0,
                output_tokens=0,
                latency_ms=8,
                first_attempt_valid=False,
                error="RuntimeError: transient 503",
                session_id=kwargs.get("session_id"),
                created_at=datetime.now(UTC),
            )
            raise ModelExecutionError("transient 503", call_record=rec)

    app = create_app(":memory:")
    client = TestClient(app)
    headers = {"x-learner-id": "learner_no_skip"}
    sid = "session.1_00_preview"

    started = client.post(f"/api/lesson/{sid}/start", headers=headers)
    assert started.status_code == 200
    beat_before = started.json()["progress"]["current_beat_id"]

    original_port = app.state.lesson_service._model_port
    app.state.lesson_service._model_port = _FailingAfterStartPort()
    failed = client.post(f"/api/lesson/{sid}/turn", json={"action": "continue"}, headers=headers)
    assert failed.status_code == 502

    # Progress must remain at the pre-failure beat so retrying delivers the next beat cleanly.
    resumed = client.post(f"/api/lesson/{sid}/start", headers=headers)
    assert resumed.status_code == 200
    assert resumed.json()["progress"]["current_beat_id"] == beat_before

    app.state.lesson_service._model_port = original_port
    retried = client.post(f"/api/lesson/{sid}/turn", json={"action": "continue"}, headers=headers)
    assert retried.status_code == 200
    assert retried.json()["progress"]["current_beat_id"] != beat_before
    app.state.db.close()


def test_validate_tutor_turn_pins_active_check_verbatim() -> None:
    """Live models cannot substitute a different check question than the one turn_planner grades."""
    from agent.tutor import TutorDeps
    from agent.tutor_validation import validate_tutor_turn
    from core.domain import CheckQuestion, Paragraph, TutorTurn
    from persistence.db import Database
    from persistence.mastery_repo import MasteryRepository
    from persistence.migrator import apply_migrations

    app = create_app(":memory:")
    catalog = app.state.catalog
    session = catalog.get_session("session.2_00_preview")
    beat = catalog.get_lesson("session.2_00_preview").beats[0]
    planned_check = CheckQuestion(
        prompt="Planned check question?",
        concept_id=beat.concept_id,
        expected_idea="Planned A",
        choices=["Planned A", "Planned B"],
    )
    invented_check = CheckQuestion(
        prompt="Invented LLM question?",
        concept_id=beat.concept_id,
        expected_idea="Wrong X",
        choices=["Wrong X", "Wrong Y"],
    )

    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        deps = TutorDeps(
            user_id="learner_check_pin",
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            mastery={},
            mastery_store=MasteryRepository(db),
            retrieval=app.state.retrieval,
            callbacks=[],
            active_concept_id=beat.concept_id,
            active_check=planned_check,
            user_action="continue",
        )
        raw = TutorTurn(
            say=[Paragraph(text="Plain language explanation.")],
            check=invented_check,
        )
        validated = validate_tutor_turn(deps, raw)
        assert validated.check == planned_check

        deps_no_check = TutorDeps(
            user_id="learner_check_pin",
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            mastery={},
            mastery_store=MasteryRepository(db),
            retrieval=app.state.retrieval,
            callbacks=[],
            active_concept_id=beat.concept_id,
            active_check=None,
            user_action="continue",
        )
        validated_none = validate_tutor_turn(deps_no_check, raw)
        assert validated_none.check is None
    finally:
        db.close()
        app.state.db.close()


def test_output_validator_retries_then_swaps_on_last_attempt() -> None:
    """Tutor output validator scrubs internal terms inline (zero retry) and retries hard pacing errors until final attempt."""
    from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
    from pydantic_ai.models.function import AgentInfo, FunctionModel

    from agent.tutor import TutorDeps, tutor_agent
    from core.domain import Paragraph, TutorReply
    from persistence.db import Database
    from persistence.mastery_repo import MasteryRepository
    from persistence.migrator import apply_migrations

    app = create_app(":memory:")
    catalog = app.state.catalog
    session = catalog.get_session("session.2_00_preview")
    beat = catalog.get_lesson("session.2_00_preview").beats[0]
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        deps = TutorDeps(
            user_id="learner_last_attempt",
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            mastery={},
            mastery_store=MasteryRepository(db),
            retrieval=app.state.retrieval,
            callbacks=[],
            active_concept_id=beat.concept_id,
            active_check=None,
            user_action="continue",
        )

        # Case 1: Internal-term leak scrubs inline on attempt 1 with zero retries.
        inline_calls = 0

        def _always_leaky(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            nonlocal inline_calls
            inline_calls += 1
            payload = TutorReply(say=[Paragraph(text="Drag the widget to explore the corpus.")]).model_dump_json()
            return ModelResponse(parts=[TextPart(content=payload)])

        res = tutor_agent.run_sync("Start", deps=deps, model=FunctionModel(_always_leaky))
        assert inline_calls == 1
        assert res.output.say[0].text == "Drag the picture to explore the course."

        # Case 2: Hard semantic pacing violation retries on attempt 1 and succeeds on attempt 2.
        retry_then_clean_calls = 0
        too_long = " ".join(["revenue"] * 180)

        def _retry_then_clean(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            nonlocal retry_then_clean_calls
            retry_then_clean_calls += 1
            text = too_long if retry_then_clean_calls == 1 else "Try a number in the picture beside the chat."
            payload = TutorReply(say=[Paragraph(text=text)]).model_dump_json()
            return ModelResponse(parts=[TextPart(content=payload)])

        res2 = tutor_agent.run_sync("Start", deps=deps, model=FunctionModel(_retry_then_clean))
        assert retry_then_clean_calls == 2
        assert res2.output.say[0].text == "Try a number in the picture beside the chat."
    finally:
        db.close()
        app.state.db.close()


def test_b1_can_continue_persists_after_followup_and_completed_check_not_reshown() -> None:
    """B1: Passing step 1's check keeps can_continue=True across follow-up turns and never re-shows step 1's check."""
    from persistence.progression import set_unlock_all

    app = create_app(":memory:")
    client = TestClient(app)
    headers = {"x-learner-id": "learner_b1_regression"}
    sid = "session.2_00_preview"
    set_unlock_all(app.state.db, user_id="learner_b1_regression", unlock_all=True)
    try:
        started = client.post(f"/api/lesson/{sid}/start", headers=headers)
        assert started.status_code == 200
        start_body = started.json()
        beat1_id = start_body["progress"]["current_beat_id"]
        beat1_check = start_body["turns"][-1]["tutor_turn"]["check"]
        assert beat1_check is not None
        assert start_body["can_continue"] is False

        # Pass step 1's check
        answer = beat1_check["expected_idea"]
        answered = client.post(
            f"/api/lesson/{sid}/turn",
            json={"action": "answer_check", "message": answer},
            headers=headers,
        )
        assert answered.status_code == 200
        ans_body = answered.json()
        assert beat1_id in ans_body["progress"]["completed_beat_ids"]
        assert ans_body["can_continue"] is True
        assert ans_body["turns"][-1]["tutor_turn"]["check"] is None

        # Tap follow-up message on the same completed beat — can_continue stays True and check stays None
        followup = client.post(
            f"/api/lesson/{sid}/turn",
            json={"action": "message", "message": "Give me an everyday analogy"},
            headers=headers,
        )
        assert followup.status_code == 200
        fu_body = followup.json()
        assert fu_body["progress"]["current_beat_id"] == beat1_id
        assert fu_body["can_continue"] is True
        assert fu_body["turns"][-1]["tutor_turn"]["check"] is None

        # Continue advances cleanly to beat 2
        continued = client.post(
            f"/api/lesson/{sid}/turn",
            json={"action": "continue"},
            headers=headers,
        )
        assert continued.status_code == 200
        cont_body = continued.json()
        assert cont_body["progress"]["current_beat_id"] != beat1_id
    finally:
        app.state.db.close()
