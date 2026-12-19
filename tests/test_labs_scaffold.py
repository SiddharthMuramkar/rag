"""Unit tests for the isolated labs/ package protocols, Trap Card isolation, and syllabus firewall."""

from __future__ import annotations

import pytest

from core.domain import LabDefinition, TrapCard
from labs import (
    LabRepositoryPort,
    LabRuntimeDeps,
    assert_not_lab_filing_source,
    build_lab_guide_query,
    filter_allowed_concepts,
    is_concept_allowed_in_lab,
    select_phase2_trap_cards,
    strip_trap_cards_for_client,
)


def _sample_lab() -> LabDefinition:
    return LabDefinition(
        lab_id="lab.1_1",
        track_id="track.1_accounting",
        class_number=1,
        after_session_id="session.1_04a",
        title="Follow the Cash: Is This Profit Real?",
        summary="Compare net income against operating and free cash flow.",
        is_class_gate=False,
        allowed_concept_ids=["concept.accrual_vs_cash", "concept.cash_flow_statement"],
        trap_cards=[
            TrapCard(
                trap_id="trap.cost_capex",
                lab_id="lab.1_1",
                ticker="COST",
                peer_ticker="NVDA",
                concept_id="concept.cash_flow_statement",
                severity="concept_error",
                trigger_condition="Treats warehouse CapEx as operating cash outflow.",
                challenge_prompt="Where do warehouse additions sit on Costco's cash flow statement?",
                remediation_session_id="session.1_04",
            ),
            TrapCard(
                trap_id="trap.cost_general",
                lab_id="lab.1_1",
                ticker="COST",
                peer_ticker=None,
                concept_id="concept.accrual_vs_cash",
                severity="opinion_stress",
                trigger_condition="Commits verdict with narrow margin of evidence.",
                challenge_prompt="What membership-renewal shift would change your verdict?",
                remediation_session_id="session.1_02",
            ),
            TrapCard(
                trap_id="trap.cmg_other",
                lab_id="lab.1_1",
                ticker="CMG",
                peer_ticker="LLY",
                concept_id="concept.cash_flow_statement",
                severity="concept_error",
                trigger_condition="Different anchor ticker.",
                challenge_prompt="Should not be selected for COST.",
                remediation_session_id="session.1_04",
            ),
        ],
    )


def test_strip_trap_cards_never_leaks_server_only_cards() -> None:
    lab = _sample_lab()
    client_view = strip_trap_cards_for_client(lab)
    assert client_view.lab_id == "lab.1_1"
    assert "trap_cards" not in client_view.model_dump()


def test_select_phase2_trap_cards_filters_by_active_anchor_and_peer() -> None:
    lab = _sample_lab()
    selected = select_phase2_trap_cards(lab, anchor_ticker="COST", peer_ticker="NVDA")
    assert [c.trap_id for c in selected] == ["trap.cost_capex", "trap.cost_general"]

    other_peer = select_phase2_trap_cards(lab, anchor_ticker="COST", peer_ticker="XOM")
    assert [c.trap_id for c in other_peer] == ["trap.cost_general"]


def test_lab_syllabus_firewall_and_lab_guide_query_builder() -> None:
    lab = _sample_lab()
    assert is_concept_allowed_in_lab(lab, "concept.cash_flow_statement") is True
    assert is_concept_allowed_in_lab(lab, "concept.rd_capitalization") is False

    filtered = filter_allowed_concepts(
        lab,
        ["concept.accrual_vs_cash", "concept.rd_capitalization", "concept.cash_flow_statement"],
    )
    assert filtered == ["concept.accrual_vs_cash", "concept.cash_flow_statement"]

    query = build_lab_guide_query(lab, text="How do operating and free cash flow differ?")
    assert query.source_kinds == ["lab_guide"]
    assert query.concepts == ["concept.accrual_vs_cash", "concept.cash_flow_statement"]

    scoped = build_lab_guide_query(
        lab,
        text="Operating cash flow check",
        concept_ids=["concept.cash_flow_statement"],
        k=3,
    )
    assert scoped.concepts == ["concept.cash_flow_statement"]
    assert scoped.k == 3

    with pytest.raises(ValueError, match="outside lab"):
        build_lab_guide_query(lab, text="Capitalize R&D", concept_ids=["concept.rd_capitalization"])


def test_assert_not_lab_filing_source_blocks_core8_and_postclass_paths() -> None:
    assert_not_lab_filing_source("content/datasets/real_statements.json")
    with pytest.raises(ValueError, match="real_world_lab_library"):
        assert_not_lab_filing_source("content/datasets/real_world_lab_library.json")
    with pytest.raises(ValueError, match="postclass"):
        assert_not_lab_filing_source("assets/accounting/postclass/session1.pdf")


def test_lab_runtime_deps_exposes_protocol_seams() -> None:
    assert hasattr(LabRepositoryPort, "get_anchor_company")
    assert hasattr(LabRuntimeDeps, "__dataclass_fields__")
    assert set(LabRuntimeDeps.__dataclass_fields__) == {"model", "retrieval", "repository"}
