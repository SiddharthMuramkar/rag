"""Unit tests for the 16 normative §2 Pydantic domain contracts and validation invariants."""

from datetime import UTC, datetime

import pytest
from pydantic import BaseModel, TypeAdapter, ValidationError

import core.domain as domain
from core.domain import (
    Assessment,
    Attempt,
    Beat,
    CheckQuestion,
    ChoiceOption,
    Chunk,
    ClassificationItem,
    Concept,
    ConceptBreakdown,
    ConceptEdge,
    CriterionScore,
    Distractor,
    Enrollment,
    Hit,
    InterpretationItem,
    Item,
    ItemGrade,
    Lesson,
    LessonProgress,
    Mastery,
    MasteryEvidence,
    ModelCallRecord,
    ModelTaskItem,
    Module,
    MultipleChoiceItem,
    NumericItem,
    Objective,
    Paragraph,
    Query,
    RemediationPath,
    RemediationStep,
    RemediationTarget,
    Response,
    RetrievalCallRecord,
    RubricCriterion,
    Session,
    SourceRef,
    Track,
    TutorTurn,
    Widget,
    WidgetEvent,
    WidgetMount,
)

NOW = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)


def test_all_16_normative_domain_models_are_exported() -> None:
    """Every entity named in §2 exists in core.domain."""
    normative_names = [
        "Track",
        "Module",
        "Session",
        "Lesson",
        "Beat",
        "Concept",
        "ConceptEdge",
        "Objective",
        "Widget",
        "WidgetEvent",
        "Assessment",
        "Item",
        "Attempt",
        "Response",
        "Mastery",
        "Enrollment",
    ]
    for name in normative_names:
        assert hasattr(domain, name), f"Missing normative §2 symbol: {name}"


def test_every_domain_model_has_single_sentence_docstring() -> None:
    """Every BaseModel exported by core.domain carries a concise docstring (§2)."""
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


def test_multiple_choice_item_requires_named_distractor_per_wrong_option() -> None:
    valid_mcq = MultipleChoiceItem(
        item_id="item.wacc_mcq_01",
        objective_id="obj.wacc_weights",
        concept_ids=["concept.wacc"],
        prompt="Which weights belong in WACC?",
        options=[
            ChoiceOption(option_id="opt.market", label="Market values of debt and equity"),
            ChoiceOption(option_id="opt.book", label="Book values from the balance sheet"),
        ],
        correct_option_id="opt.market",
        distractors=[
            Distractor(
                option_id="opt.book",
                label="Book values from the balance sheet",
                misconception="Confuses historical accounting values with current capital costs.",
                remediation_concept_id="concept.market_vs_book_value",
            )
        ],
    )
    assert valid_mcq.item_type == "multiple_choice"

    with pytest.raises(ValidationError, match="named Distractor"):
        MultipleChoiceItem(
            item_id="item.wacc_mcq_02",
            objective_id="obj.wacc_weights",
            concept_ids=["concept.wacc"],
            prompt="Which weights belong in WACC?",
            options=[
                ChoiceOption(option_id="opt.market", label="Market values"),
                ChoiceOption(option_id="opt.book", label="Book values"),
                ChoiceOption(option_id="opt.equal", label="50/50 split"),
            ],
            correct_option_id="opt.market",
            distractors=[
                Distractor(
                    option_id="opt.book",
                    label="Book values",
                    misconception="Uses historical book weights.",
                    remediation_concept_id="concept.market_vs_book_value",
                )
            ],
        )


def test_classification_item_validates_categories() -> None:
    item = ClassificationItem(
        item_id="item.stmt_sort_01",
        objective_id="obj.three_statements",
        concept_ids=["concept.balance_sheet"],
        prompt="Classify each account onto its home statement.",
        prompt_items=["Accounts Receivable", "Cost of Goods Sold"],
        categories=["Income Statement", "Balance Sheet"],
        expected_mapping={
            "Accounts Receivable": "Balance Sheet",
            "Cost of Goods Sold": "Income Statement",
        },
        explanations={
            "Accounts Receivable": "Unpaid customer invoices owed at a point in time.",
            "Cost of Goods Sold": "Direct production cost matched to period revenue.",
        },
        remediation_concept_id="concept.balance_sheet",
    )
    assert item.item_type == "classification"

    with pytest.raises(ValidationError, match="not in categories"):
        ClassificationItem(
            item_id="item.stmt_sort_02",
            objective_id="obj.three_statements",
            concept_ids=["concept.balance_sheet"],
            prompt="Classify each account.",
            prompt_items=["Inventory"],
            categories=["Income Statement", "Balance Sheet"],
            expected_mapping={"Inventory": "Cash Flow Statement"},
            explanations={"Inventory": "Wrong category"},
            remediation_concept_id="concept.balance_sheet",
        )


def test_item_discriminated_union_and_frozen_assessment_round_trip() -> None:
    items: list[Item] = [
        NumericItem(
            item_id="item.rf_clean_01",
            objective_id="obj.clean_rf",
            concept_ids=["concept.risk_free_rate"],
            prompt="Compute clean risk-free rate given 7.2% bond yield and 1.8% sovereign spread.",
            expected_value=5.4,
            tolerance=0.05,
            unit="%",
            remediation_concept_id="concept.risk_free_rate",
        ),
        InterpretationItem(
            item_id="item.cf_interp_01",
            objective_id="obj.accrual_cash",
            concept_ids=["concept.accrual_vs_cash"],
            prompt="Why can a profitable firm run out of cash?",
            artifact_excerpt="Net Income: $42M; Change in Receivables: +$65M; CapEx: $20M.",
            rubric=[
                RubricCriterion(
                    criterion_id="crit.working_capital",
                    description="Identifies uncollected receivables tying up cash.",
                    max_points=2,
                )
            ],
            remediation_concept_id="concept.accrual_vs_cash",
        ),
        ModelTaskItem(
            item_id="item.dcf_task_01",
            objective_id="obj.fcff_model",
            concept_ids=["concept.wacc"],
            prompt="Set terminal growth strictly below the risk-free rate.",
            initial_props={"wacc_pct": 8.5, "terminal_growth_pct": 6.0},
            expected_assertions={"terminal_growth_pct": 3.0},
            tolerance=0.5,
            remediation_concept_id="concept.risk_free_rate",
        ),
    ]

    adapter = TypeAdapter(list[Item])
    dumped = adapter.dump_json(items)
    restored = adapter.validate_json(dumped)
    assert [i.item_type for i in restored] == ["numeric", "interpretation", "model_task"]

    assessment = Assessment(
        assessment_id="asmt.t3_s1_01",
        user_id="user.alice",
        session_id="session.t3_s1",
        items=items,
        created_at=NOW,
    )
    assert assessment.frozen is True

    with pytest.raises(ValidationError):
        Assessment(
            assessment_id="asmt.bad",
            user_id="user.alice",
            session_id="session.t3_s1",
            items=items,
            created_at=NOW,
            frozen=False,  # type: ignore[arg-type]
        )


def test_curriculum_tutor_widget_mastery_and_retrieval_models() -> None:
    source_ref = SourceRef(
        chunk_id="chunk.rf_01",
        source_id="src.damodaran_rf",
        source_kind="slide",
        locator="Deck 03 · Slide 14",
        title="Risk-Free Rates Across Currencies",
    )
    paragraph = Paragraph(
        text="A risk-free rate is the return you earn with zero default and reinvestment risk.",
        terms=["concept.risk_free_rate"],
        source_refs=[source_ref],
    )
    mount = WidgetMount(widget="RiskFreePicker", props={"currency": "INR"})
    check = CheckQuestion(
        prompt="Why subtract sovereign default spread from India's 10Y bond yield?",
        concept_id="concept.risk_free_rate",
        expected_idea="Because a local government bond can still carry sovereign default risk.",
    )
    beat = Beat(
        beat_id="beat.rf_01",
        session_id="session.t3_s2",
        order=1,
        concept_id="concept.risk_free_rate",
        title="Clean risk-free rates",
        paragraphs=[paragraph],
        widgets=[mount],
        check=check,
    )
    lesson = Lesson(lesson_id="lesson.t3_s2", session_id="session.t3_s2", beats=[beat])
    session = Session(
        session_id="session.t3_s2",
        module_id="module.t3_rates",
        track_id="track.3_foundations",
        order=2,
        title="Risk-Free Rates & Currency Consistency",
        summary="Build a clean risk-free rate in any currency.",
        lesson_id=lesson.lesson_id,
        objective_ids=["obj.clean_rf"],
        callbacks=["concept.bond_basics"],
    )
    module = Module(
        module_id="module.t3_rates",
        track_id="track.3_foundations",
        order=1,
        title="Rates & Bonds",
        summary="Discounting, bonds, and clean risk-free rates.",
        session_ids=[session.session_id],
    )
    track = Track(
        track_id="track.3_foundations",
        number=3,
        title="Foundations of finance",
        purpose="Time value of money, risk and return, bonds, rates, and discount rates.",
        module_ids=[module.module_id],
    )
    turn = TutorTurn(say=[paragraph], mount=[mount], check=check, advance=False, cited=[source_ref])
    widget = Widget(
        name="RiskFreePicker",
        title="Clean Risk-Free Rate Picker",
        teaches="Subtracting sovereign default spread by currency",
        component_name="RiskFreePicker",
        props_schema={"type": "object"},
        event_schema={"type": "object"},
    )
    event = WidgetEvent(
        event_id="evt.01",
        user_id="user.alice",
        session_id=session.session_id,
        beat_id=beat.beat_id,
        widget="RiskFreePicker",
        control="country",
        old_value="United States",
        new_value="India",
        output_snapshot={"clean_risk_free_rate_pct": 5.34},
        recorded_at=NOW,
    )
    chunk = Chunk(
        chunk_id="chunk.rf_01",
        source_id="src.damodaran_rf",
        source_kind="slide",
        track_id=track.track_id,
        module_id=module.module_id,
        concept_ids=["concept.risk_free_rate"],
        locator="Deck 03 · Slide 14",
        difficulty=2,
        text="Subtract sovereign default spread from the 10-year local bond yield.",
        text_for_embedding="Risk-free rate sovereign default spread 10-year local bond yield",
    )
    query = Query(text="What is a risk-free rate?", concepts=["concept.risk_free_rate"], max_difficulty=2, k=5)
    hit = Hit(chunk=chunk, score=0.92, stage="rerank")
    mastery = Mastery(
        user_id="user.alice",
        concept_id="concept.risk_free_rate",
        level="solid",
        confidence=0.95,
        last_seen=NOW,
        evidence_count=1,
    )
    evidence = MasteryEvidence(
        evidence_id="ev.01",
        user_id="user.alice",
        concept_id="concept.risk_free_rate",
        kind="assessment_item",
        from_level="working",
        to_level="solid",
        source_id="att.01",
        attempt_id="att.01",
        item_id="item.rf_clean_01",
        summary="Solved clean risk-free rate item unaided.",
        recorded_at=NOW,
    )
    enrollment = Enrollment(
        user_id="user.alice",
        track_id=track.track_id,
        current_session_id=session.session_id,
        current_beat_id=beat.beat_id,
        updated_at=NOW,
    )
    progress = LessonProgress(
        user_id="user.alice",
        session_id=session.session_id,
        current_beat_id=beat.beat_id,
        completed_beat_ids=[],
        widget_states={"RiskFreePicker": {"country": "India"}},
        updated_at=NOW,
    )
    remediation = RemediationPath(
        path_id="rem.01",
        user_id="user.alice",
        session_id=session.session_id,
        target_concept_id="concept.wacc",
        frontier_concept_id="concept.bond_basics",
        steps=[RemediationStep(concept_id="concept.bond_basics", demonstrated=True)],
        reassembled=True,
        created_at=NOW,
    )
    attempt = Attempt(
        attempt_id="att.01",
        assessment_id="asmt.t3_s1_01",
        user_id="user.alice",
        session_id=session.session_id,
        status="submitted",
        started_at=NOW,
        submitted_at=NOW,
        responses=[
            Response(
                response_id="resp.01",
                attempt_id="att.01",
                item_id="item.rf_clean_01",
                answer={"value": 5.4, "unit": "%"},
                answered_at=NOW,
            )
        ],
        item_grades=[
            ItemGrade(
                item_id="item.rf_clean_01",
                objective_id="obj.clean_rf",
                concept_ids=["concept.risk_free_rate"],
                correct=True,
                justification="Exact match within tolerance.",
                criterion_scores=[
                    CriterionScore(criterion_id="crit.acc", points_awarded=2, max_points=2, justification="Accurate.")
                ],
                remediation=RemediationTarget(concept_id="concept.risk_free_rate", reason="None needed."),
            )
        ],
        concept_breakdown=[ConceptBreakdown(concept_id="concept.risk_free_rate", status="solid", summary="Mastered.")],
        passed=True,
    )
    model_call = ModelCallRecord(
        call_id="mcall.01",
        call_site="tutor.turn",
        model_id="test-model",
        prompt_version="v1",
        input_tokens=120,
        output_tokens=80,
        latency_ms=42,
        first_attempt_valid=True,
        created_at=NOW,
    )
    retrieval_call = RetrievalCallRecord(
        call_id="rcall.01",
        query_text=query.text,
        concept_filters=query.concepts,
        candidate_count=12,
        hit_chunk_ids=[hit.chunk.chunk_id],
        top_score=hit.score,
        latency_ms=9,
        created_at=NOW,
    )
    assert turn.advance is False
    assert widget.name == event.widget
    assert mastery.level == evidence.to_level
    assert enrollment.current_beat_id == progress.current_beat_id
    assert remediation.reassembled is True
    assert attempt.passed is True
    assert model_call.first_attempt_valid is True
    assert retrieval_call.top_score == pytest.approx(0.92)
    assert (
        Objective(
            objective_id="obj.clean_rf",
            session_id=session.session_id,
            description="Compute a clean risk-free rate for any currency.",
            concept_ids=["concept.risk_free_rate"],
            critical=True,
            outcome_ref=3,
        ).critical
        is True
    )
