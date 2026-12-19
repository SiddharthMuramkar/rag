"""Unit tests for deterministic check grading, adaptive DAG decomposition, tools, and model routing (§5)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter, _construct_provider_model
from agent.check_grader import grade_check_answer
from agent.checks import evaluate_choice_answer, find_expected_choice, is_confusion_signal
from agent.decomposition import (
    advance_decomposition,
    build_decomposition_check,
    build_reassembly_statement,
    select_widget_for_concept,
)
from agent.ports import ModelExecutionError, ModelRoutingConfig, ModelSiteConfig
from agent.tools import (
    tool_compute_finance,
    tool_get_mastery,
    tool_mount_widget,
    tool_read_widget_state,
    tool_record_evidence,
    tool_retrieve_source,
)
from agent.tutor import tutor_agent
from core.domain import (
    CheckQuestion,
    Chunk,
    Hit,
    Mastery,
    Query,
    WidgetEvent,
)
from core.loader import load_concept_graph, load_curriculum
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.model_calls import list_model_calls
from persistence.seed import seed_baseline_rows


class _StubRetrieval:
    def __init__(self, hits: list[Hit]) -> None:
        self._hits = hits
        self.queries: list[Query] = []

    def search(self, q: Query) -> list[Hit]:
        self.queries.append(q)
        return self._hits


def test_check_grading_handles_exact_choice_free_text_and_wrong_distractors() -> None:
    catalog = load_curriculum()
    port = PydanticAIModelAdapter(config=ModelRoutingConfig.offline_defaults())
    correct = "Depreciation lowers net income and is added back on the cash flow statement because it is non-cash."
    check = CheckQuestion(
        prompt="Why does depreciation appear on both statements?",
        concept_id="concept.three_statement_links",
        expected_idea="Depreciation lowers net income on the income statement and is added back on the cash flow statement because it is a non-cash expense.",
        choices=[
            correct,
            "Depreciation is a cash outflow paid every December.",
            "Depreciation only changes the balance sheet without touching net income.",
        ],
        correct_choice=correct,
    )
    assert find_expected_choice(check) == check.choices[0]
    assert evaluate_choice_answer(check, check.choices[0]) is True
    assert evaluate_choice_answer(check, check.choices[1]) is False
    assert evaluate_choice_answer(check, "") is False

    # Short free-text answer routes through check_grader_agent (not word overlap).
    concept = catalog.concept_graph.get("concept.three_statement_links")
    assert (
        grade_check_answer(
            check=check,
            concept=concept,
            learner_answer="Depreciation lowers net income and gets added back on the cash flow statement as non-cash.",
            model_port=port,
        ).passed
        is True
    )
    assert (
        grade_check_answer(
            check=check,
            concept=concept,
            learner_answer="random guess",
            model_port=port,
        ).passed
        is False
    )

    # Check without choices returns None from evaluate_choice_answer and grades via model port.
    open_check = CheckQuestion(
        prompt="What is WACC?",
        concept_id="concept.wacc",
        expected_idea="Weighted blend of cost of equity and after-tax cost of debt.",
        choices=[],
    )
    assert find_expected_choice(open_check) is None
    assert evaluate_choice_answer(open_check, "It blends cost of equity and after-tax cost of debt.") is None
    wacc_concept = catalog.concept_graph.get("concept.wacc")
    assert (
        grade_check_answer(
            check=open_check,
            concept=wacc_concept,
            learner_answer="It blends cost of equity and after-tax cost of debt.",
            model_port=port,
        ).passed
        is True
    )
    assert (
        grade_check_answer(
            check=open_check,
            concept=wacc_concept,
            learner_answer="just dividends",
            model_port=port,
        ).passed
        is False
    )


def test_confusion_signal_triggers_only_on_button_or_failed_check() -> None:
    """T4: Refresher detours trigger ONLY from the explicit button or a failed check, never free-text substrings."""
    assert is_confusion_signal(user_action="confused", user_message="", check_passed=None, recent_widget_events=[]) == (
        True,
        "explicit_confused_action",
    )
    assert is_confusion_signal(
        user_action="answer_check", user_message="wrong", check_passed=False, recent_widget_events=[]
    ) == (True, "failed_check_question")
    # Ordinary questions containing "don't get" or "confused" must NOT hijack the learner into a refresher.
    assert is_confusion_signal(
        user_action="message",
        user_message="Wait, I don't get why the bond price dropped — can you show an example?",
        check_passed=None,
        recent_widget_events=[],
    ) == (False, "none")
    bad_event = WidgetEvent(
        event_id="wevt.bad1",
        user_id="user.test",
        session_id="session.3_3_wacc",
        beat_id="beat.3_3_01_wacc_blend",
        widget="WaccAssembler",
        control="debt_weight_pct",
        old_value=18.0,
        new_value=95.0,
        output_snapshot={"wrong_mental_model": True},
        recorded_at=datetime.now(UTC),
    )
    assert is_confusion_signal(
        user_action="message",
        user_message="I pushed debt weight up",
        check_passed=None,
        recent_widget_events=[bad_event],
    ) == (False, "none")
    assert is_confusion_signal(
        user_action="message",
        user_message="That makes sense now",
        check_passed=True,
        recent_widget_events=[],
    ) == (False, "none")


def test_unbounded_dag_decomposition_walks_to_frontier_and_reassembles() -> None:
    graph = load_concept_graph()

    # Learner with zero mastery struggling on WACC bottoms out deep in the DAG (not fixed at 3 levels).
    decision = advance_decomposition(
        graph=graph,
        user_id="user.zero",
        session_id="session.3_3_wacc",
        target_concept_id="concept.wacc",
        mastery={},
        active_path=None,
        step_demonstrated=False,
        beat_id="beat.3_3_01_wacc_blend",
    )
    path = decision.path
    assert len(path.steps) >= 4
    assert path.target_concept_id == "concept.wacc"
    assert path.frontier_concept_id == path.steps[0].concept_id
    assert decision.active_concept_id == path.frontier_concept_id
    assert decision.recommended_widget is not None
    assert decision.check_question is not None
    assert decision.reassembly_completed is False

    # Walk upward one step at a time until reassembly completes.
    steps_seen: list[str] = [decision.active_concept_id]
    current = decision
    while not current.reassembly_completed:
        current = advance_decomposition(
            graph=graph,
            user_id="user.zero",
            session_id="session.3_3_wacc",
            target_concept_id="concept.wacc",
            mastery={},
            active_path=current.path,
            step_demonstrated=True,
            beat_id="beat.3_3_01_wacc_blend",
        )
        steps_seen.append(current.active_concept_id)

    assert current.path.reassembled is True
    assert all(step.demonstrated for step in current.path.steps)
    assert current.check_question is None
    assert graph.get(path.frontier_concept_id).name in current.reassembly_statement
    assert graph.get("concept.wacc").name in current.reassembly_statement
    assert steps_seen[-1] == "concept.wacc"


def test_decomposition_respects_partial_mastery_and_weakest_prereq_fallback() -> None:
    graph = load_concept_graph()

    # If everything below cost_of_equity is working except risk_free_rate, frontier stops at bond_basics/rf.
    working_mastery = {
        cid: Mastery(user_id="user.partial", concept_id=cid, level="working", confidence=0.8)
        for cid in graph.prerequisites_of("concept.wacc", recursive=True)
        if cid not in {"concept.risk_free_rate", "concept.cost_of_equity"}
    }
    decision = advance_decomposition(
        graph=graph,
        user_id="user.partial",
        session_id="session.3_3_wacc",
        target_concept_id="concept.wacc",
        mastery=working_mastery,
        active_path=None,
        step_demonstrated=False,
    )
    assert decision.path.frontier_concept_id == "concept.risk_free_rate"
    assert [s.concept_id for s in decision.path.steps] == [
        "concept.risk_free_rate",
        "concept.cost_of_equity",
        "concept.wacc",
    ]

    # When ALL prerequisites are already working, fall back to weakest direct prerequisite so confusion still decomposes.
    all_working = {
        cid: Mastery(user_id="user.strong", concept_id=cid, level="working", confidence=0.9)
        for cid in graph.prerequisites_of("concept.wacc", recursive=True)
    }
    all_working["concept.capital_structure_weights"] = Mastery(
        user_id="user.strong",
        concept_id="concept.capital_structure_weights",
        level="working",
        confidence=0.45,
    )
    fallback = advance_decomposition(
        graph=graph,
        user_id="user.strong",
        session_id="session.3_3_wacc",
        target_concept_id="concept.wacc",
        mastery=all_working,
        active_path=None,
        step_demonstrated=False,
    )
    assert [s.concept_id for s in fallback.path.steps] == [
        "concept.capital_structure_weights",
        "concept.wacc",
    ]

    # Root concept with zero prerequisites creates a single-step remediation path and valid reassembly text.
    root_decision = advance_decomposition(
        graph=graph,
        user_id="user.root",
        session_id="session.1_1_three_statements",
        target_concept_id="concept.income_statement",
        mastery={},
        active_path=None,
        step_demonstrated=False,
    )
    assert len(root_decision.path.steps) == 1
    assert "Putting it back together" in build_reassembly_statement(graph, root_decision.path)
    assert select_widget_for_concept(graph, "concept.wacc") == "WaccAssembler"
    assert select_widget_for_concept(graph, "concept.income_statement") == "StatementExplorer"
    check = build_decomposition_check(graph, "concept.bond_basics")
    assert check.concept_id == "concept.bond_basics"
    assert len(check.choices) == 3
    assert check.correct_choice == check.choices[0]
    assert all("footnote" not in choice.lower() for choice in check.choices)

    # Track 1 concepts use their authored misconceptions cleanly (T1).
    t1_concept = graph.get("concept.income_statement")
    assert len(t1_concept.misconceptions) >= 2
    t1_check = build_decomposition_check(graph, "concept.income_statement")
    assert t1_check.correct_choice == t1_concept.plain_definition
    assert t1_check.choices[1] == t1_concept.misconceptions[0]
    assert t1_check.choices[2] == t1_concept.misconceptions[1]


def test_agent_tools_are_thin_typed_and_independently_testable(tmp_path: Path) -> None:
    # 1. retrieve_source: grounded hit, empty relevance-floor miss, and empty concept filter rejection.
    chunk = Chunk(
        chunk_id="chunk.rf_01",
        source_id="src.damodaran_rf",
        source_kind="slide",
        track_id="track.3_foundations",
        module_id="module.3_1_tvm_and_rates",
        concept_ids=["concept.risk_free_rate"],
        locator="Valuation Deck · Slide 14",
        difficulty=2,
        text="A risk-free rate requires zero default risk and zero reinvestment risk.",
        text_for_embedding="risk-free rate zero default risk",
    )
    stub_ok = _StubRetrieval([Hit(chunk=chunk, score=0.91, stage="rerank")])
    res = tool_retrieve_source(
        stub_ok,
        text="what is a risk free rate",
        concepts=["concept.risk_free_rate"],
        max_difficulty=2,
    )
    assert res.found is True
    assert len(res.source_refs) == 1
    assert res.source_refs[0].locator == "Valuation Deck · Slide 14"

    stub_empty = _StubRetrieval([])
    miss = tool_retrieve_source(
        stub_empty,
        text="what about crypto options",
        concepts=["concept.risk_free_rate"],
        closest_fallback_concept="concept.bond_basics",
    )
    assert miss.found is False
    assert miss.closest_covered_concept == "concept.bond_basics"
    assert "does not cover" in miss.guidance

    with pytest.raises(ValueError, match="at least one concept_id"):
        tool_retrieve_source(stub_empty, text="anything", concepts=[])

    # 2. mount_widget & read_widget_state
    mount = tool_mount_widget("WaccAssembler", overrides={"debt_weight_pct": 25.0})
    assert mount.widget == "WaccAssembler"
    assert mount.props["debt_weight_pct"] == 25.0

    event = WidgetEvent(
        event_id="wevt.tool1",
        user_id="user.tool",
        session_id="session.3_3_wacc",
        beat_id="beat.3_3_01_wacc_blend",
        widget="WaccAssembler",
        control="debt_weight_pct",
        old_value=18.0,
        new_value=25.0,
        output_snapshot={"wacc_pct": 6.18},
        recorded_at=datetime.now(UTC),
    )
    state = tool_read_widget_state(
        {"WaccAssembler": {"debt_weight_pct": 25.0}, "BondBuilder": {"yield_pct": 6.0}},
        [event],
        widget="WaccAssembler",
    )
    assert state.latest_event is not None
    assert state.latest_event.control == "debt_weight_pct"
    assert list(state.widget_states.keys()) == ["WaccAssembler"]

    # 3. get_mastery & record_evidence (strictly capped at working, never solid)
    db = Database(f"sqlite:///{tmp_path / 'tools.db'}")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    repo = MasteryRepository(db)
    m0 = tool_get_mastery(repo, user_id="user.tool", concept_ids=["concept.wacc"])
    assert m0["concept.wacc"].level == "unseen"

    m1 = tool_record_evidence(
        repo,
        user_id="user.tool",
        concept_id="concept.wacc",
        kind="beat_check",
        target_level="working",
        source_id="beat.3_3_01_wacc_blend",
        summary="Passed beat check on WACC",
    )
    assert m1.level == "working"
    assert m1.evidence_count == 1
    with pytest.raises(ValueError, match="cannot set mastery level 'solid'"):
        repo.record_lesson_evidence(
            user_id="user.tool",
            concept_id="concept.wacc",
            kind="beat_check",
            target_level="solid",  # type: ignore[arg-type]
            source_id="illegal",
            summary="Should fail",
        )
    db.close()

    # 4. compute_finance deterministic math for all 6 operations
    pv = tool_compute_finance("present_value", {"future_cash_flow": 1000, "discount_rate_pct": 10, "years": 2})
    assert pv["present_value"] == pytest.approx(826.4463, rel=1e-3)
    fv = tool_compute_finance("future_value", {"present_cash_flow": 1000, "annual_rate_pct": 10, "years": 2})
    assert fv["future_value"] == pytest.approx(1210.0, rel=1e-3)
    bond = tool_compute_finance(
        "price_bond",
        {"face_value": 1000, "coupon_rate_pct": 5, "maturity_years": 5, "yield_pct": 5},
    )
    assert bond["price"] == pytest.approx(1000.0, rel=1e-3)
    rf = tool_compute_finance(
        "clean_risk_free_rate",
        {"government_bond_yield_pct": 11.5, "sovereign_default_spread_pct": 2.4},
    )
    assert rf["clean_risk_free_rate_pct"] == pytest.approx(9.1)
    ke = tool_compute_finance(
        "cost_of_equity",
        {"risk_free_rate_pct": 4.25, "beta": 0.65, "equity_risk_premium_pct": 4.23},
    )
    assert ke["cost_of_equity_pct"] == pytest.approx(6.9995, rel=1e-4)
    wacc = tool_compute_finance(
        "wacc",
        {
            "risk_free_rate_pct": 4.25,
            "beta": 0.65,
            "equity_risk_premium_pct": 4.23,
            "pre_tax_cost_of_debt_pct": 5.1,
            "tax_rate_pct": 25.0,
            "debt_weight_pct": 18.0,
        },
    )
    assert wacc["wacc_pct"] == pytest.approx(6.4281, rel=1e-3)
    with pytest.raises(ValueError, match="Unsupported finance operation"):
        tool_compute_finance("unknown_op", {})  # type: ignore[arg-type]


def test_model_routing_config_and_adapter_error_visibility(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    # Offline mode takes precedence.
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-ignored")
    cfg_off = ModelRoutingConfig.from_env()
    assert cfg_off.for_site("tutor").provider == "offline"
    assert cfg_off.for_site("tutor_deep").provider == "offline"
    assert cfg_off.for_site("check_grading").provider == "offline"
    assert cfg_off.for_site("rubric_grading").provider == "offline"
    assert cfg_off.for_site("item_generation").provider == "offline"

    # Per-call-site provider overrides via env vars without code changes (§5.4, §6.1).
    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-123")
    monkeypatch.setenv("VERCEL_AI_GATEWAY_API_KEY", "vg-test-123")
    monkeypatch.setenv("LITHOS_API_KEY", "lith-test-123")
    monkeypatch.setenv("TUTOR_MODEL", "openai:gpt-4o-mini")
    monkeypatch.setenv("ITEM_GEN_MODEL", "vercel_gateway:anthropic/claude-sonnet-4")
    monkeypatch.setenv("CHECK_GRADING_MODEL", "lithos:gemini-2.5-pro")
    monkeypatch.setenv("RUBRIC_GRADING_MODEL", "lithos:gemini-2.5-pro")
    cfg = ModelRoutingConfig.from_env()
    assert cfg.tutor.provider == "openai"
    assert cfg.tutor.model_id == "gpt-4o-mini"
    assert cfg.item_generation.provider == "vercel_gateway"
    assert cfg.check_grading.provider == "lithos"
    assert cfg.rubric_grading.provider == "lithos"

    # Provider model construction stays strictly inside agent/adapters/ and constructs OpenAIChatModel.
    assert _construct_provider_model(cfg.tutor, call_site="tutor", deps=None) is not None
    assert _construct_provider_model(cfg.rubric_grading, call_site="rubric_grading", deps=None) is not None

    # Missing API key logs a visible failure to SQL model_calls and raises ModelExecutionError (§5.4).
    monkeypatch.delenv("MISSING_KEY", raising=False)
    db = Database(f"sqlite:///{tmp_path / 'calls.db'}")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    bad_cfg = ModelRoutingConfig(
        tutor=ModelSiteConfig(provider="openai", model_id="gpt-4o-mini", api_key_env="MISSING_KEY"),
        tutor_deep=ModelSiteConfig(provider="offline", model_id="offline/tutor-deep"),
        check_grading=ModelSiteConfig(provider="offline", model_id="offline/check-grader"),
        rubric_grading=ModelSiteConfig(provider="offline", model_id="offline/rubric-grader"),
        item_generation=ModelSiteConfig(provider="offline", model_id="offline/item-gen"),
    )
    adapter = PydanticAIModelAdapter(config=bad_cfg, db=db)
    dummy_deps: Any = None
    with pytest.raises(ModelExecutionError) as exc_info:
        adapter.run_structured(
            agent=tutor_agent,
            user_prompt="hello",
            deps=dummy_deps,
            call_site="tutor",
            prompt_version="tutor_v1",
            session_id="session.1_02_income_statements",
        )
    assert exc_info.value.call_record.first_attempt_valid is False
    assert exc_info.value.call_record.error is not None
    logged = list_model_calls(db, session_id="session.1_02_income_statements")
    assert len(logged) == 1
    assert logged[0].call_id == exc_info.value.call_record.call_id
    assert logged[0].error is not None
    db.close()
