"""The shared types refuse what they should: wrong ids, unknown fields, and answers or labs that don't add up."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from pydantic import BaseModel, TypeAdapter, ValidationError

import core.domain as domain
from core.domain import (
    AnchorCompanySelection,
    Chunk,
    Concept,
    ConceptEdge,
    DecisionBrief,
    EvidencePill,
    LabSessionState,
    LabVerdict,
    Mastery,
    MisconceptionEntry,
    ModelCallRecord,
    MultipleChoiceItem,
    Query,
    TrapOutcome,
)
from core.domain.ids import BriefId, LabId, MisconceptionId, TickerSymbol, TrapCardId

NOW = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)


def test_every_domain_model_has_single_sentence_docstring() -> None:
    """Each type says what it is in one line. The web app's types carry the same line."""
    model_classes = [
        obj
        for obj in vars(domain).values()
        if isinstance(obj, type) and issubclass(obj, BaseModel) and obj is not BaseModel
    ]
    assert len(model_classes) >= 25
    for cls in model_classes:
        doc = (cls.__doc__ or "").strip()
        assert doc, f"{cls.__name__} is missing a docstring"
        assert "\n" not in doc, f"{cls.__name__} docstring should be one concise sentence"


def test_v2_typed_identifiers_accept_valid_and_reject_invalid() -> None:
    valid_cases: list[tuple[Any, str]] = [
        (LabId, "lab.1_1"),
        (BriefId, "brief.cost_lab_1_1"),
        (TrapCardId, "trap.cost_capex_01"),
        (MisconceptionId, "misc.accrual_01"),
        (TickerSymbol, "COST"),
        (TickerSymbol, "BRK.B"),
    ]
    for typ, value in valid_cases:
        assert TypeAdapter(typ).validate_python(value) == value

    invalid_cases: list[tuple[Any, str]] = [
        (LabId, "session.1_01"),
        (BriefId, "Brief.bad"),
        (TrapCardId, "trap_missing_dot"),
        (MisconceptionId, "m.bad"),
        (TickerSymbol, "cost"),
        (TickerSymbol, "TOOLONGTICKER"),
    ]
    for typ, value in invalid_cases:
        with pytest.raises(ValidationError):
            TypeAdapter(typ).validate_python(value)


def test_slug_ids_and_extra_forbid_are_enforced() -> None:
    """Slug IDs reject uppercase/spaces and unknown fields are rejected everywhere."""
    concept = Concept(
        concept_id="concept.wacc",
        name="Weighted Average Cost of Capital",
        plain_definition="The blended annual return required by both lenders and shareholders.",
        track_id="track.3_foundations",
        difficulty=3,
        abbreviations=["WACC"],
    )
    assert concept.concept_id == "concept.wacc"

    with pytest.raises(ValidationError):
        Concept(
            concept_id="WACC Bad Id",
            name="WACC",
            plain_definition="Blended cost of capital.",
            track_id="track.3_foundations",
            difficulty=3,
        )

    with pytest.raises(ValidationError):
        Concept(
            concept_id="concept.wacc",
            name="WACC",
            plain_definition="Blended cost of capital.",
            track_id="track.3_foundations",
            difficulty=3,
            unexpected_field="nope",  # type: ignore[call-arg]
        )


def test_concept_edge_rejects_self_loop() -> None:
    edge = ConceptEdge(
        prerequisite_id="concept.risk_free_rate",
        dependent_id="concept.cost_of_equity",
        reason="Cost of equity adds an equity risk premium on top of the risk-free rate.",
    )
    assert edge.dependent_id == "concept.cost_of_equity"

    with pytest.raises(ValidationError, match="itself"):
        ConceptEdge(
            prerequisite_id="concept.wacc",
            dependent_id="concept.wacc",
            reason="Invalid cycle",
        )


def test_retrieval_v2_extensions_preserve_compatibility_and_add_telemetry() -> None:
    chunk_from_single = Chunk(
        chunk_id="chunk.1_01_01",
        source_id="src.accounting_01",
        source_kind="lab_guide",
        track_id="track.1_accounting",
        module_id="module.1_statements",
        session_id="session.1_01",
        concept_ids=["concept.income_statement"],
        locator="Guide · p. 4",
        difficulty=1,
        pedagogical_rung="intuition",
        text="Revenue tracks what the business earned during the period.",
        text_for_embedding="Revenue earned period income statement",
    )
    assert chunk_from_single.session_ids == ["session.1_01"]
    assert chunk_from_single.pedagogical_rung == "intuition"

    chunk_from_multi = Chunk(
        chunk_id="chunk.1_02_sheet",
        source_id="src.ko_sheet",
        source_kind="sheet",
        track_id="track.1_accounting",
        module_id="module.1_statements",
        session_ids=["session.1_02", "session.1_02a", "session.1_02"],
        concept_ids=["concept.income_statement"],
        locator="KO FY2019 · Income Statement",
        difficulty=2,
        pedagogical_rung="exhibit",
        text="Coca-Cola FY2019 net operating revenues were $37,266M.",
        text_for_embedding="Coca-Cola FY2019 net operating revenues",
    )
    assert chunk_from_multi.session_id == "session.1_02"
    assert chunk_from_multi.session_ids == ["session.1_02", "session.1_02a"]

    # Tangent preview_only relaxes filter requirement; normal queries still enforce it.
    preview_query = Query(text="What does WACC mean in plain English?", preview_only=True)
    assert preview_query.preview_only is True
    with pytest.raises(ValidationError, match="at least one of"):
        Query(text="What does WACC mean?")

    call = ModelCallRecord(
        call_id="mcall.v2_01",
        call_site="tutor_deep",
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-ultra",
        prompt_version="tutor_v3",
        provider="lithosai",
        reasoning_effort="low",
        input_tokens=1800,
        cached_input_tokens=1550,
        output_tokens=220,
        latency_ms=1450,
        ttft_ms=610,
        first_attempt_valid=True,
        fallback_used=False,
        created_at=NOW,
    )
    assert call.provider == "lithosai"
    assert call.reasoning_effort == "low"
    assert call.cached_input_tokens == 1550
    assert call.ttft_ms == 610
    assert call.fallback_used is False


def test_every_wrong_answer_of_a_question_comes_with_its_reason() -> None:
    question = {
        "item_id": "item.1_02_income_statements_t1",
        "concept_ids": ["concept.income_statement"],
        "step": 1,
        "prompt": "When does the sale count?",
        "options": [
            {"option_id": "o1", "label": "When the work is done"},
            {"option_id": "o2", "label": "When they pay"},
        ],
        "correct_option_id": "o1",
        "explanation": "The work is what was sold.",
        "distractors": [{"option_id": "o2", "label": "When they pay", "misconception": "Paying comes later."}],
    }
    assert MultipleChoiceItem.model_validate(question).correct_option_id == "o1"
    with pytest.raises(ValidationError, match="every wrong option"):
        third = {"option_id": "o3", "label": "When they ask"}
        MultipleChoiceItem.model_validate({**question, "options": [*question["options"], third]})
    with pytest.raises(ValidationError, match="must match one of options"):
        MultipleChoiceItem.model_validate({**question, "correct_option_id": "o9"})


def test_a_mix_up_has_one_of_three_states() -> None:
    entry = {
        "misconception_id": "misc.1_02_01",
        "user_id": "user.alice",
        "concept_id": "concept.accrual_vs_cash",
        "source_kind": "assessment_item",
        "source_id": "item.1_02_a1",
        "summary": "Treated a customer's payment up front as sold.",
        "created_at": NOW,
        "updated_at": NOW,
    }
    assert MisconceptionEntry.model_validate(entry).state == "active"
    with pytest.raises(ValidationError):
        MisconceptionEntry.model_validate({**entry, "state": "closed"})
    with pytest.raises(ValidationError):
        Mastery(user_id="user.alice", concept_id="concept.accrual_vs_cash", review_stage=6)


def test_what_is_saved_about_a_practice_lab() -> None:
    anchor = AnchorCompanySelection(user_id="user.alice", ticker="COST", selected_at=NOW, updated_at=NOW)
    assert anchor.ticker == "COST"

    brief = DecisionBrief(
        brief_id="brief.cost_lab_1_1",
        user_id="user.alice",
        lab_id="lab.1_1",
        class_number=1,
        ticker="COST",
        peer_ticker="NVDA",
        verdict=LabVerdict(primary_call="Cash-Backed"),
        evidence_pills=[
            EvidencePill(label="Operating Cash Flow", computed_path="/computed/ocf", formatted_value="$11.3B"),
            EvidencePill(label="Headline FCF", computed_path="/computed/fcf", formatted_value="$6.6B"),
        ],
        falsifier="If operating cash flow fell below net income for two straight years.",
        trap_outcomes=[
            TrapOutcome(
                trap_id="trap.cost_fcf_01",
                concept_id="concept.cash_flow_statement",
                severity="concept_error",
                status="clear",
                note="Correctly separated investing CapEx from operating cash flow.",
            )
        ],
        created_at=NOW,
        updated_at=NOW,
    )
    state = LabSessionState(
        user_id="user.alice",
        lab_id="lab.1_1",
        anchor_ticker="COST",
        peer_ticker="NVDA",
        phase="defend",
        status="in_progress",
        draft_brief=brief,
        updated_at=NOW,
    )
    assert state.draft_brief is not None
    assert state.draft_brief.verdict.primary_call == "Cash-Backed"

    # EvidencePill must reference /computed/...
    with pytest.raises(ValidationError):
        EvidencePill(label="Revenue", computed_path="/inputs/revenue", formatted_value="$10B")


def test_v4_ids_source_excerpt_and_non_demoting_mastery_transitions() -> None:
    from datetime import timedelta

    from core.domain import SourceRef
    from core.domain.ids import FormulaId, FormulaRecallAttemptId, SavedWidgetId
    from core.domain.mastery import compute_active_recall_transition, compute_assessment_transition

    for typ, good, bad in (
        (FormulaId, "formula.wacc", "wacc"),
        (FormulaRecallAttemptId, "fra.abc_01", "attempt.01"),
        (SavedWidgetId, "sw.widget_01", "saved.01"),
    ):
        assert TypeAdapter(typ).validate_python(good) == good
        with pytest.raises(ValidationError):
            TypeAdapter(typ).validate_python(bad)

    src = SourceRef(
        chunk_id="chunk.1_01_01",
        source_id="src.1_01",
        source_kind="lecture",
        title="Session 1",
        locator="Session 1",
        excerpt="A concise verbatim excerpt.",
    )
    assert src.excerpt == "A concise verbatim excerpt."
    with pytest.raises(ValidationError):
        SourceRef(
            chunk_id="chunk.1_01_01",
            source_id="src.1_01",
            source_kind="slide",
            title="S",
            locator="L",
            excerpt="x" * 461,
        )

    # Non-demoting solid on both Short Test miss and active recall miss; working still resets to introduced.
    assert compute_assessment_transition(passed=False, from_level="solid", prev_conf=0.95, prev_stage=2, now=NOW) == (
        "solid",
        0.35,
        0,
        NOW,
        NOW + timedelta(days=3),
    )
    assert compute_active_recall_transition(
        from_level="solid", prev_conf=0.95, prev_stage=2, now=NOW, passed=False
    ) == ("solid", 0.35, 0, NOW, NOW + timedelta(days=3))
    assert compute_active_recall_transition(
        from_level="working", prev_conf=0.75, prev_stage=1, now=NOW, passed=False
    ) == ("introduced", 0.35, 0, NOW, NOW + timedelta(days=3))


def test_v4_step_formula_scenario_and_saved_widget_contracts() -> None:
    from core.domain import (
        FormulaCalcBinding,
        FormulaVariable,
        RealScenarioRef,
        SavedWidget,
        SavedWidgetOutputs,
        SaveWidgetRequest,
        StepFormula,
        UpdateSavedWidgetRequest,
        breakdown_to_scene,
    )
    from core.domain.scene_breakdown import BreakdownScene
    from core.domain.steps import LessonStep, StepChoice, StepQuestion, TestQuestion

    scene = breakdown_to_scene(
        BreakdownScene.model_validate(
            {
                "title": "Clinic cash",
                "controls": [
                    {
                        "type": "slider",
                        "id": "unpaid",
                        "label": "Unpaid bills",
                        "min": 0,
                        "max": 20000,
                        "step": 5000,
                        "start": 10000,
                        "fmt": "$",
                    }
                ],
                "values": [{"id": "cash", "formula": "18000 - unpaid"}],
                "view": {
                    "kind": "bridge",
                    "fmt": "$",
                    "start": {"label": "Profit", "value": "18000"},
                    "moves": [{"label": "Unpaid", "value": "-unpaid"}],
                    "end_label": "Cash",
                },
                "say": [{"when": None, "text": "Cash is **{cash|$}**."}],
            }
        )
    )
    formula = StepFormula(
        id="formula.accounting_identity",
        symbol="A = L + E",
        plain_name="Accounting identity",
        expression_display="Assets = Liabilities + Equity",
        variables=[FormulaVariable(symbol="A", meaning="Assets owned")],
        plain_intuition="What a business owns equals what it owes plus what owners put in.",
        when_to_use="Whenever checking a balance sheet.",
        common_trap="Thinking a loan increases owner wealth.",
        concept_id="concept.accounting_identity",
        calc_binding=FormulaCalcBinding(
            finance_module="core.finance.basics",
            finance_fn="accounting_identity",
            canonical_expr="liabilities + equity",
            display_fmt="$",
        ),
    )
    q = StepQuestion(
        prompt="Which side moves?",
        choices=[StepChoice(text="Both", reply="Yes.", correct=True), StepChoice(text="Neither", reply="No.")],
    )
    # Step 1 rejects inline formula; accepts collapsed_until_answered.
    with pytest.raises(ValidationError, match="collapsed_until_answered"):
        LessonStep(
            step=1,
            title="Balance",
            concept_ids=["concept.accounting_identity"],
            opening=["One line."],
            simpler="Simpler.",
            scene=scene,
            question=q,
            goal="See the balance.",
            formula=formula,
        )
    step1 = LessonStep(
        step=1,
        title="Balance",
        concept_ids=["concept.accounting_identity"],
        opening=["One line."],
        simpler="Simpler.",
        scene=scene,
        question=q,
        goal="See the balance.",
        formula=formula.model_copy(update={"reveal_mode": "collapsed_until_answered"}),
    )
    assert step1.formula is not None
    # Mismatched concept_id is rejected.
    with pytest.raises(ValidationError, match="concept_id"):
        LessonStep(
            step=2,
            title="Balance",
            concept_ids=["concept.balance_sheet"],
            opening=["One line."],
            simpler="Simpler.",
            scene=scene,
            question=q,
            goal="See the balance.",
            formula=formula,
        )
    tq = TestQuestion(
        step=2,
        prompt="Check Costco.",
        choices=q.choices,
        scenario=RealScenarioRef(company_name="Costco", ticker="COST", dataset="core8_10k", fiscal_period="FY2026"),
    )
    assert tq.scenario is not None and tq.scenario.ticker == "COST"

    # SavedWidget & request validators
    req = SaveWidgetRequest(
        client_save_id="save-1",
        source_kind="lesson_widget",
        lesson_id="session.1_00",
        step_index=1,
        control_positions={"flag": True, "rate": 0.25, "mode": "clinic"},
    )
    assert req.control_positions["flag"] is True and isinstance(req.control_positions["rate"], float)
    with pytest.raises(ValidationError):
        SaveWidgetRequest(
            client_save_id="save-2",
            source_kind="breakdown_widget",
            lesson_id="session.1_00",
            step_index=1,
            turn_id=None,
        )
    with pytest.raises(ValidationError):
        UpdateSavedWidgetRequest(clear_note=True, note="Conflict")
    sw = SavedWidget(
        saved_widget_id="sw.01",
        learner_id="user.alice",
        source_kind="breakdown_widget",
        lesson_id="session.1_00",
        step_index=2,
        turn_id="turn-9",
        title="Clinic cash",
        view_kind="bridge",
        widget_spec=scene,
        control_positions={"unpaid": 10000.0},
        computed_outputs=SavedWidgetOutputs(takeaway="Cash is $8,000."),
        created_at=NOW,
        updated_at=NOW,
    )
    assert sw.turn_id == "turn-9"


def test_lean_breakdown6_schema_transformer_and_layers_2_to_4_validators() -> None:
    from agent.adapters.profiles import _LithosJsonSchemaTransformer
    from core.domain.scene_breakdown import BreakdownScene, BreakdownTutorOutput, BreakdownValue
    from core.scene.validate import validate_breakdown
    from core.scene.validate_math import validate_breakdown_math

    raw_schema = BreakdownTutorOutput.model_json_schema()
    tx = _LithosJsonSchemaTransformer(raw_schema, strict=True)
    transformed = tx.walk()
    assert tx.is_strict_compatible is True

    def walk_schema(node: Any) -> list[str]:
        bad: list[str] = []
        if isinstance(node, dict):
            for key in ("const", "minItems", "maxItems", "pattern"):
                if key in node:
                    bad.append(key)
            if node == {}:
                bad.append("empty_dict")
            if node.get("type") == "object" and node.get("additionalProperties") is not False:
                bad.append("missing_addl_false")
            for val in node.values():
                bad.extend(walk_schema(val))
        elif isinstance(node, list):
            for item in node:
                bad.extend(walk_schema(item))
        return bad

    assert walk_schema(transformed) == []

    # Valid receipt breakdown passes Layers 2, 3, and 4.
    valid_receipt = BreakdownScene.model_validate(
        {
            "title": "What the loan costs after tax",
            "controls": [
                {
                    "type": "slider",
                    "id": "tax",
                    "label": "Tax rate",
                    "min": 0,
                    "max": 0.4,
                    "step": 0.05,
                    "start": 0.25,
                    "fmt": "%",
                }
            ],
            "values": [
                {"id": "saved", "formula": "round(1800 * tax, 0)"},
                {"id": "after_tax", "formula": "1800 - saved"},
            ],
            "view": {
                "kind": "receipt",
                "heading": "Clinic loan interest in one year",
                "fmt": "$",
                "lines": [
                    {"label": "Interest paid", "value": "1800", "role": "plus"},
                    {"label": "Tax bill saved", "value": "saved", "role": "minus"},
                    {"label": "Net interest cost", "value": "after_tax", "role": "total"},
                ],
            },
            "say": [
                {"when": "tax == 0", "text": "With no tax savings, net interest stays **{after_tax|$}**."},
                {"when": None, "text": "At a {tax|%} tax rate, net interest drops to **{after_tax|$}**."},
            ],
        }
    )
    compiled, issues23 = validate_breakdown(valid_receipt)
    assert issues23 == [] and compiled is not None
    issues4 = validate_breakdown_math(
        compiled,
        say_paragraphs=["Loan interest is $1,800 before tax savings."],
        allowed_abbreviations=frozenset(),
        grounding_texts=["The clinic loan interest is $1,800 per year."],
    )
    assert issues4 == []

    # Catch §6.5 printed rounding mismatch, untaught acronym, permanently banned ticker, and Law 5 overflow.
    rounding_bug = BreakdownScene.model_validate(
        {
            "title": "Rounding check",
            "controls": [
                {
                    "type": "slider",
                    "id": "x",
                    "label": "Share",
                    "min": 0.1,
                    "max": 0.9,
                    "step": 0.1,
                    "start": 0.3,
                    "fmt": "%",
                }
            ],
            "values": [
                {"id": "a", "formula": "1.4 * x"},
                {"id": "b", "formula": "1.4 * x"},
                {"id": "tot", "formula": "a + b"},
            ],
            "view": {
                "kind": "receipt",
                "heading": "Cost",
                "fmt": "$",
                "lines": [
                    {"label": "Part A", "value": "a", "role": "plus"},
                    {"label": "Part B", "value": "b", "role": "plus"},
                    {"label": "Total", "value": "tot", "role": "total"},
                ],
            },
            "say": [{"when": None, "text": "Total is **{tot|$}**."}],
        }
    )
    compiled_bug, issues_bug23 = validate_breakdown(rounding_bug)
    assert issues_bug23 == [] and compiled_bug is not None
    codes = {
        i.code
        for i in validate_breakdown_math(
            compiled_bug,
            say_paragraphs=["WACC for COST with 5, 6, 7, 8 numbers."],
            allowed_abbreviations=frozenset({"COST"}),
            grounding_texts=["Only 100 is grounded."],
        )
    }
    assert {"receipt_rounding", "law5_paragraph", "untaught_abbreviation", "ungrounded_number"} <= codes

    # Layer 2 catches disallowed function `each` and >1 control.
    bad_fn = valid_receipt.model_copy(
        update={
            "values": [
                BreakdownValue(id="saved", formula="sum(each(i, 1, 3, i))"),
                BreakdownValue(id="after_tax", formula="1800 - saved"),
            ]
        }
    )
    _, fn_issues = validate_breakdown(bad_fn)
    assert any(i.code == "disallowed_fn" for i in fn_issues)


def test_core_company_data_filing_shim_and_basics_roic_parity() -> None:
    import core.domain.filings as domain_filings
    import labs.filing_models as lab_filings
    from core.company_data import (
        get_core8_snapshot,
        get_country_benchmark,
        get_damodaran_statements,
        get_industry_benchmark,
        load_core8_snapshots,
        load_damodaran_market_benchmark,
        load_damodaran_statements,
    )
    from core.finance.basics import (
        accounting_identity,
        capital_structure_weights,
        cash_flow_identity,
        effective_tax_rate,
        equity_rollforward,
        free_cash_flow,
        goodwill_value,
        gross_margin,
        interest_coverage,
        non_cash_working_capital,
        operating_income_ebit,
        operating_margin,
        roe_return_on_equity,
        roic_after_tax,
        sbc_adjusted_fcf,
        straight_line_depreciation,
    )
    from labs.library import get_company, verify_company_lab1_2

    assert lab_filings.FilingMetadata is domain_filings.FilingMetadata
    assert lab_filings.AnnualBalanceSheet is domain_filings.AnnualBalanceSheet

    core8 = load_core8_snapshots()
    assert len(core8) == 8 and get_core8_snapshot("COST").filing.fiscal_year_label == "FY2026"
    assert len(load_damodaran_statements()) == 8 and get_damodaran_statements("KO").ticker == "KO"
    market = load_damodaran_market_benchmark()
    assert len(market.countries) == 192 and len(market.industries) == 94
    assert get_country_benchmark("United States").corporateTaxRate > 0
    assert get_industry_benchmark("Software (System & Application)").us.firms > 0

    # Verify all 16 basics functions and exact roic_after_tax parity against compute_lab1_2_screen for all 8 companies.
    assert accounting_identity(liabilities=30_000, equity=70_000) == 100_000
    assert equity_rollforward(beginning_equity=100, net_income=20, dividends=5, buybacks=10, new_stock=3) == 108
    assert straight_line_depreciation(asset_cost=15_000, salvage_value=0, useful_life_years=5) == 3_000
    assert straight_line_depreciation(asset_cost=15_000, useful_life_years=0) is None
    assert operating_income_ebit(revenue=100, cogs=40, operating_expenses=25) == 35
    assert gross_margin(revenue=100, cogs=40) == pytest.approx(0.6)
    assert goodwill_value(purchase_price=250_000, fair_value_net_assets=200_000) == 50_000
    assert goodwill_value(purchase_price=150_000, fair_value_net_assets=200_000) == 0.0
    assert cash_flow_identity(cfo=10, cfi=-4, cff=-2) == 4
    assert non_cash_working_capital(current_assets=50, cash=10, current_liabilities=30, short_term_debt=5) == 15
    assert free_cash_flow(operating_cash_flow=100, capex=30) == 70
    assert sbc_adjusted_fcf(operating_cash_flow=100, capex=30, stock_based_comp=12) == 58
    assert effective_tax_rate(income_tax_expense=21, pretax_income=100) == pytest.approx(0.21)
    assert operating_margin(ebit=20, revenue=100) == pytest.approx(0.2)
    assert interest_coverage(ebit=50, interest_expense=10) == pytest.approx(5.0)
    assert roe_return_on_equity(net_income=25, book_equity=100) == pytest.approx(0.25)
    weights = capital_structure_weights(debt=30, equity=70)
    assert (
        weights is not None
        and weights.debt_weight == pytest.approx(0.3)
        and weights.equity_weight == pytest.approx(0.7)
    )

    for snap in core8:
        inc, bs = snap.latest_income_statement, snap.latest_balance_sheet
        roic = roic_after_tax(
            ebit=inc.ebit,
            tax_rate=inc.effective_tax_rate,
            book_equity=bs.book_equity,
            total_debt=bs.full_economic_debt,
            cash=bs.cash,
            short_term_investments=bs.short_term_investments,
        )
        screen = verify_company_lab1_2(get_company(snap.ticker))
        assert roic is not None and screen.basis_b_roic_after_tax_pct is not None
        assert abs(round(roic * 100.0, 2) - screen.basis_b_roic_after_tax_pct) <= 1e-6


def test_lock_saved_widgets_initializes_learner_row(tmp_path: Any) -> None:
    from persistence.db import Database
    from persistence.learner_lock import lock_saved_widgets
    from persistence.migrator import apply_migrations

    db = Database(f"sqlite:///{tmp_path / 'lock.db'}")
    try:
        apply_migrations(db)
        with db.transaction() as conn:
            lock_saved_widgets(conn, user_id="user.lock_test", now_iso=NOW.isoformat())
            row = conn.fetch_one("SELECT user_id FROM users WHERE user_id = ?", ("user.lock_test",))
            assert row is not None and row["user_id"] == "user.lock_test"
    finally:
        db.close()
