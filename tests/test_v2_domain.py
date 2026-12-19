"""TDD contract tests for Diversified v2 pure domain models (issue #87)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError
from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer

from core.domain import (
    AnchorCompanySelection,
    AnnotationBinding,
    Assessment,
    AssessmentItem,
    Callout,
    ChartSeries,
    Chunk,
    ComparisonTable,
    ComputedBinding,
    ConceptSorter,
    ControlGroup,
    CreateSurface,
    DataBinding,
    DataModelEntry,
    DecisionBrief,
    DecisionPrompt,
    DeleteSurface,
    EquationBar,
    EvidencePill,
    FlowDiagram,
    GoalEvidenceUpdate,
    InputBinding,
    ItemGrade,
    LabClientView,
    LabDefinition,
    LabSessionState,
    LabVerdict,
    LadderRung,
    LearningGoal,
    Lesson,
    LessonProgress,
    Mastery,
    MetricStrip,
    MisconceptionEntry,
    ModelCallRecord,
    NumericItem,
    Paragraph,
    PracticeQuestion,
    Query,
    TrapCard,
    TrapOutcome,
    TutorReply,
    UpdateComponents,
    UpdateDataModel,
    VisualAction,
    VisualEnvelope,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.ids import (
    BriefId,
    ComponentId,
    GoalId,
    LabId,
    MisconceptionId,
    SurfaceId,
    TickerSymbol,
    TrapCardId,
)
from core.domain.visuals import (
    ChartPointSpec,
    EquationTerm,
    FlowEdgeSpec,
    FlowNodeSpec,
    MetricItem,
    SorterCardSpec,
    TableRowSpec,
    VisualControl,
)

NOW = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)


def _assert_no_stripped_empty_objects(schema: dict[str, Any], path: str = "$") -> None:
    """Fail if OpenAI strict schema transformation stripped any dict field into an empty object."""
    if isinstance(schema, dict):
        if schema.get("type") == "object" and "properties" in schema:
            assert schema["properties"], f"Stripped empty object at {path}: {schema}"
        for key, value in schema.items():
            if isinstance(value, dict):
                _assert_no_stripped_empty_objects(value, f"{path}.{key}")
            elif isinstance(value, list):
                for idx, entry in enumerate(value):
                    if isinstance(entry, dict):
                        _assert_no_stripped_empty_objects(entry, f"{path}.{key}[{idx}]")


def test_v2_typed_identifiers_accept_valid_and_reject_invalid() -> None:
    valid_cases: list[tuple[Any, str]] = [
        (LabId, "lab.1_1"),
        (BriefId, "brief.cost_lab_1_1"),
        (GoalId, "goal.1_02_accrual"),
        (SurfaceId, "surf.clinic_01"),
        (ComponentId, "stage_root"),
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
        (GoalId, "goal."),
        (SurfaceId, "surf bad"),
        (ComponentId, "StageRoot"),
        (TrapCardId, "trap_missing_dot"),
        (MisconceptionId, "m.bad"),
        (TickerSymbol, "cost"),
        (TickerSymbol, "TOOLONGTICKER"),
    ]
    for typ, value in invalid_cases:
        with pytest.raises(ValidationError):
            TypeAdapter(typ).validate_python(value)


def test_dual_mode_lesson_supports_v2_ladder_and_preserves_v1_beats() -> None:
    rungs = [
        LadderRung(
            rung=1,
            title="Everyday question",
            guiding_question="When does the clinic earn a prepaid fee?",
            summary="Plain-English clinic story before accounting labels.",
            concept_ids=["concept.accrual_vs_cash"],
        ),
        LadderRung(
            rung=2,
            title="Interactive visual",
            guiding_question="Watch cash vs. profit move when service dates shift.",
            summary="Manipulate service date and cash collection controls.",
            concept_ids=["concept.accrual_vs_cash"],
            starter_macro="accrual_vs_cash",
        ),
        LadderRung(
            rung=3,
            title="Damodaran framework",
            guiding_question="Trace the same split in Coca-Cola's FY2019 income statement.",
            summary="Connect everyday intuition to formal accrual revenue recognition.",
            concept_ids=["concept.accrual_vs_cash", "concept.income_statement"],
        ),
    ]
    goals = [
        LearningGoal(
            goal_id="goal.1_02_timing",
            objective_id="obj.1_02_accrual",
            concept_id="concept.accrual_vs_cash",
            statement="Explain why cash received upfront is not yet earned revenue.",
            evidence_hint="Distinguishes cash collection timing from service delivery.",
        )
    ]
    practice = [
        PracticeQuestion(
            practice_id="prac.1_02_prepaid",
            concept_id="concept.accrual_vs_cash",
            prompt="A garage collects $1,200 today for a 12-month maintenance plan. Month-1 revenue is?",
            expected_idea="$100",
            choices=["$100", "$1,200"],
        )
    ]
    lesson = Lesson(
        lesson_id="lesson.1_02",
        session_id="session.1_02",
        pedagogy_version="v2_ladder",
        rungs=rungs,
        learning_goals=goals,
        optional_practice=practice,
    )
    assert lesson.pedagogy_version == "v2_ladder"
    assert lesson.beats == []
    assert lesson.optional_practice[0].correct_choice == "$100"

    # v1_beats still requires >= 1 beat.
    with pytest.raises(ValidationError, match="beats"):
        Lesson(lesson_id="lesson.2_01", session_id="session.2_01")

    # v2_ladder rejects incomplete rungs or missing learning_goals.
    with pytest.raises(ValidationError, match="rungs"):
        Lesson(
            lesson_id="lesson.1_02",
            session_id="session.1_02",
            pedagogy_version="v2_ladder",
            rungs=rungs[:2],
            learning_goals=goals,
        )
    with pytest.raises(ValidationError, match="learning_goals"):
        Lesson(
            lesson_id="lesson.1_02",
            session_id="session.1_02",
            pedagogy_version="v2_ladder",
            rungs=rungs,
            learning_goals=[],
        )


def test_tutor_reply_is_lean_and_openai_strict_schema_safe() -> None:
    reply = TutorReply(
        say=[Paragraph(text="Cash moves when money changes hands; profit moves when you earn it.")],
        cited_chunk_ids=["chunk.1_02_01"],
        goal_evidence_updates=[
            GoalEvidenceUpdate(
                goal_id="goal.1_02_timing",
                status="observed",
                evidence_note="Learner separated upfront cash collection from monthly service delivery.",
            )
        ],
        advance_suggestion=True,
    )
    assert reply.advance_suggestion is True
    assert not hasattr(reply, "mount")
    assert not hasattr(reply, "check")

    strict_schema = OpenAIJsonSchemaTransformer(TutorReply.model_json_schema(), strict=True).walk()
    _assert_no_stripped_empty_objects(strict_schema)
    assert set(strict_schema["properties"]) == {
        "say",
        "cited_chunk_ids",
        "goal_evidence_updates",
        "advance_suggestion",
    }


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


def test_assessment_v2_provenance_form_group_and_item_roles() -> None:
    item_a = NumericItem(
        item_id="item.1_02_a1",
        objective_id="obj.1_02_accrual",
        concept_ids=["concept.accrual_vs_cash"],
        prompt="Compute recognized revenue for Q1.",
        expected_value=300.0,
        tolerance=1.0,
        unit="$",
        remediation_concept_id="concept.accrual_vs_cash",
        provenance="diversified_authored",
        form_group="B",
        exhibit_ready=True,
    )
    item_review = NumericItem(
        item_id="item.1_01_rev",
        objective_id="obj.1_01_overview",
        concept_ids=["concept.balance_sheet"],
        prompt="Compute book equity from assets and liabilities.",
        expected_value=450.0,
        tolerance=1.0,
        unit="$",
        remediation_concept_id="concept.balance_sheet",
    )
    assert item_review.provenance == "damodaran"
    assert item_review.form_group == "shared"
    assert item_review.exhibit_ready is True

    wrapped = AssessmentItem(item=item_review, role="interleaved_review")
    assert wrapped.role == "interleaved_review"

    asmt = Assessment(
        assessment_id="asmt.1_02_01",
        user_id="user.alice",
        session_id="session.1_02",
        items=[item_a, item_review],
        item_roles={"item.1_01_rev": "interleaved_review"},
        created_at=NOW,
    )
    assert asmt.role_for("item.1_02_a1") == "current_lesson"
    assert asmt.role_for("item.1_01_rev") == "interleaved_review"
    assert [fi.role for fi in asmt.frozen_items()] == ["current_lesson", "interleaved_review"]

    with pytest.raises(ValidationError, match="item_roles"):
        Assessment(
            assessment_id="asmt.1_02_bad",
            user_id="user.alice",
            session_id="session.1_02",
            items=[item_a],
            item_roles={"item.unknown_99": "interleaved_review"},
            created_at=NOW,
        )

    grade = ItemGrade(
        item_id="item.1_01_rev",
        objective_id="obj.1_01_overview",
        concept_ids=["concept.balance_sheet"],
        correct=False,
        justification="Missed liabilities subtraction.",
        role="interleaved_review",
    )
    assert grade.role == "interleaved_review"


def test_mastery_review_stage_lesson_progress_v2_and_misconception_ledger() -> None:
    mastery = Mastery(user_id="user.alice", concept_id="concept.accrual_vs_cash", level="solid", review_stage=3)
    assert mastery.review_stage == 3
    with pytest.raises(ValidationError):
        Mastery(user_id="user.alice", concept_id="concept.accrual_vs_cash", review_stage=6)

    progress = LessonProgress(
        user_id="user.alice",
        session_id="session.1_02",
        current_beat_id="beat.1_02_01",
        active_rung=2,
        visual_state={"surface_id": "surf.accrual_01", "inputs": {"service_month": 2}},
        goal_evidence={"goal.1_02_timing": "observed"},
        updated_at=NOW,
    )
    assert progress.active_rung == 2
    assert progress.goal_evidence["goal.1_02_timing"] == "observed"

    entry = MisconceptionEntry(
        misconception_id="misc.1_02_01",
        user_id="user.alice",
        concept_id="concept.accrual_vs_cash",
        source_kind="assessment_item",
        source_id="item.1_02_a1",
        summary="Treated customer cash prepayment as immediate period revenue.",
        state="active",
        created_at=NOW,
        updated_at=NOW,
    )
    assert entry.state == "active"
    with pytest.raises(ValidationError):
        MisconceptionEntry(
            misconception_id="misc.1_02_02",
            user_id="user.alice",
            concept_id="concept.accrual_vs_cash",
            source_kind="assessment_item",
            source_id="item.1_02_a1",
            summary="Invalid state test.",
            state="closed",  # type: ignore[arg-type]
            created_at=NOW,
            updated_at=NOW,
        )


def test_lab_contracts_and_server_only_trap_card_stripping() -> None:
    anchor = AnchorCompanySelection(user_id="user.alice", ticker="COST", selected_at=NOW, updated_at=NOW)
    assert anchor.ticker == "COST"

    trap = TrapCard(
        trap_id="trap.cost_fcf_01",
        lab_id="lab.1_1",
        ticker="COST",
        peer_ticker="NVDA",
        concept_id="concept.cash_flow_statement",
        severity="concept_error",
        trigger_condition="Learner treats CapEx as operating cash outflow.",
        challenge_prompt="Check where warehouse spending appears on Costco's cash flow statement.",
        remediation_session_id="session.1_04",
    )
    lab = LabDefinition(
        lab_id="lab.1_1",
        track_id="track.1_accounting",
        class_number=1,
        after_session_id="session.1_04a",
        title="Follow the Cash: Is This Profit Real?",
        summary="Compare net income to operating and free cash flow on real filings.",
        is_class_gate=False,
        allowed_concept_ids=["concept.accrual_vs_cash", "concept.cash_flow_statement"],
        trap_cards=[trap],
    )
    client_view = lab.to_client_view()
    assert isinstance(client_view, LabClientView)
    assert "trap_cards" not in client_view.model_dump()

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


def test_a2ui_visual_contracts_bindings_primitives_and_openai_strict_schema() -> None:
    computed = ComputedBinding.model_validate({"@path": "/computed/net_income"})
    assert computed.model_dump(by_alias=True) == {"@path": "/computed/net_income"}

    inp = InputBinding.model_validate({"@path": "/inputs/service_month"})
    ann = AnnotationBinding.model_validate({"@path": "/annotations/highlight_row"})
    generic = DataBinding.model_validate({"@path": "/computed/cash_balance"})
    assert generic.path == "/computed/cash_balance"

    # Output binding rejects /inputs/ paths and empty segments.
    with pytest.raises(ValidationError):
        ComputedBinding.model_validate({"@path": "/inputs/revenue"})
    with pytest.raises(ValidationError):
        InputBinding.model_validate({"@path": "/computed/revenue"})

    components = [
        VisualStage(
            id="stage_root",
            title="Clinic Accrual vs. Cash",
            mode="lesson",
            children=["metrics_top", "eq_balance", "tbl_cmp", "controls_main"],
        ),
        MetricStrip(
            id="metrics_top",
            items=[MetricItem(label="Profit", value=computed, unit="$", tone="positive")],
        ),
        EquationBar(
            id="eq_balance",
            left_label="Assets",
            left_value=ComputedBinding(path="/computed/assets"),
            right_terms=[
                EquationTerm(label="Liabilities", value=ComputedBinding(path="/computed/liabilities")),
                EquationTerm(label="Equity", value=ComputedBinding(path="/computed/equity")),
            ],
        ),
        ComparisonTable(
            id="tbl_cmp",
            columns=["Metric", "Clinic"],
            rows=[TableRowSpec(row_id="row.profit", label="Profit", cells=[computed], highlight=ann)],
        ),
        ChartSeries(
            id="chart_cf",
            chart_mode="waterfall",
            points=[ChartPointSpec(label="Net Income", value=computed)],
        ),
        ConceptSorter(
            id="sorter_stmt",
            prompt="Sort each line onto its home statement.",
            buckets=["Income Statement", "Balance Sheet"],
            cards=[SorterCardSpec(card_id="card.ar", label="Accounts Receivable", binding=inp)],
        ),
        ControlGroup(
            id="controls_main",
            controls=[
                VisualControl(
                    control_id="ctrl.month",
                    control_kind="slider",
                    label="Service month",
                    binding=inp,
                    min_value=1,
                    max_value=12,
                    step=1,
                )
            ],
        ),
        Callout(id="note_1", tone="info", body="Profit tracks earned service, not cash timing."),
        FlowDiagram(
            id="flow_1",
            nodes=[
                FlowNodeSpec(node_id="node.bill", label="Invoice sent", value=computed),
                FlowNodeSpec(node_id="node.cash", label="Cash collected"),
            ],
            edges=[FlowEdgeSpec(from_node_id="node.bill", to_node_id="node.cash", label="30 days")],
        ),
        DecisionPrompt(
            id="decision_1",
            prompt="Is this profit cash-backed?",
            verdict_options=["Cash-Backed", "Mixed", "Cash Mirage"],
            verdict_binding=InputBinding(path="/inputs/verdict"),
            evidence_paths=[
                ComputedBinding(path="/computed/ocf"),
                ComputedBinding(path="/computed/fcf"),
            ],
            falsifier_binding=InputBinding(path="/inputs/falsifier"),
        ),
    ]

    envelopes: list[VisualEnvelope] = [
        CreateSurface(surface_id="surf.clinic_01", catalog_id="diversified.v2", title="Clinic View"),
        UpdateComponents(surface_id="surf.clinic_01", components=components),
        UpdateDataModel(
            surface_id="surf.clinic_01",
            entries=[
                DataModelEntry(path="/inputs/service_month", value=2),
                DataModelEntry(path="/computed/net_income", value=1200.0),
                DataModelEntry(path="/annotations/highlight_row", value="row.profit"),
            ],
        ),
        DeleteSurface(surface_id="surf.clinic_01"),
    ]

    adapter = TypeAdapter(list[VisualEnvelope])
    dumped = adapter.dump_json(envelopes, by_alias=True)
    assert '"@path":"/computed/net_income"' in dumped.decode("utf-8")
    restored = adapter.validate_json(dumped)
    assert [env.kind for env in restored] == [
        "createSurface",
        "updateComponents",
        "updateDataModel",
        "deleteSurface",
    ]

    action = VisualAction(
        surface_id="surf.clinic_01",
        component_id="decision_1",
        action_name="commit_decision",
        changed_inputs=[DataModelEntry(path="/inputs/verdict", value="Cash-Backed")],
        send_data_model=True,
    )
    snapshot = VisualSurfaceSnapshot(
        surface_id="surf.clinic_01",
        mode="lesson",
        title="Clinic View",
        components=components[:4],
        data_model=[DataModelEntry(path="/computed/net_income", value=1200.0)],
    )
    assert action.kind == "action"
    assert snapshot.surface_id == "surf.clinic_01"

    # Strict OpenAI JSON schema check across every A2UI wire model: zero stripped empty objects.
    for cls in (CreateSurface, UpdateComponents, UpdateDataModel, DeleteSurface, VisualAction, VisualSurfaceSnapshot):
        strict_schema = OpenAIJsonSchemaTransformer(cls.model_json_schema(), strict=True).walk()
        _assert_no_stripped_empty_objects(strict_schema)
