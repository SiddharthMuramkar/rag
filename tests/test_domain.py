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
