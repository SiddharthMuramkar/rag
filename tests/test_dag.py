"""Tests for Concept DAG loading, acyclicity, unlock gating, adaptive frontier walk, and weave checks."""

import pytest

from core.dag import ConceptGraph, CycleError, UnknownConceptError
from core.domain import Concept, ConceptEdge, Mastery, Objective, Session
from core.loader import load_concept_graph, load_curriculum, load_tracks


def _mastery(concept_id: str, level: str) -> Mastery:
    return Mastery(user_id="user.tester", concept_id=concept_id, level=level)  # type: ignore[arg-type]


def test_tracks_seed_loads_all_seven_ordered_tracks() -> None:
    tracks = load_tracks()
    assert len(tracks) == 7
    assert [t.number for t in tracks] == [1, 2, 3, 4, 5, 6, 7]
    assert tracks[0].track_id == "track.1_accounting"
    assert tracks[2].track_id == "track.3_foundations"
    assert tracks[6].track_id == "track.7_corporate_life_cycle"


def test_real_track_1_and_3_dag_loads_and_topologically_sorts() -> None:
    graph = load_concept_graph()
    concepts = graph.all_concepts()
    edges = graph.all_edges()
    order = graph.topological_order()

    assert len(concepts) == 76
    assert len(edges) == 135
    assert len(order) == 76

    rank = {cid: idx for idx, cid in enumerate(order)}
    for edge in edges:
        assert rank[edge.prerequisite_id] < rank[edge.dependent_id], (
            f"Prerequisite {edge.prerequisite_id} must precede {edge.dependent_id}"
        )

    # Deterministic across repeated loads.
    assert graph.topological_order() == load_concept_graph().topological_order()

    # Cross-track edges connect Track 1 Accounting into Track 3 Foundations (§3).
    cross_track = [
        e
        for e in edges
        if graph.get(e.prerequisite_id).track_id == "track.1_accounting"
        and graph.get(e.dependent_id).track_id == "track.3_foundations"
    ]
    assert len(cross_track) >= 3


def test_session_unlock_gating_at_working_mastery() -> None:
    graph = load_concept_graph()
    session = Session(
        session_id="session.t3_wacc",
        module_id="module.t3_hurdle",
        track_id="track.3_foundations",
        order=4,
        title="Assembling WACC",
        summary="Blend cost of equity and after-tax cost of debt by market weights.",
        lesson_id="lesson.t3_wacc",
        objective_ids=["obj.compute_wacc"],
        callbacks=["concept.risk_free_rate"],
    )
    objectives = [
        Objective(
            objective_id="obj.compute_wacc",
            session_id=session.session_id,
            description="Compute WACC using market weights and defend every input.",
            concept_ids=["concept.wacc"],
            critical=True,
            outcome_ref=4,
        )
    ]

    unlockable, missing = graph.is_session_unlockable(session, objectives, {})
    assert unlockable is False
    assert "concept.cost_of_equity" in missing
    assert "concept.risk_free_rate" in missing
    assert "concept.bond_basics" in missing

    prereqs = graph.prerequisites_of("concept.wacc", recursive=True)
    # Only 'introduced' is still insufficient (< working).
    partial = {cid: _mastery(cid, "introduced") for cid in prereqs}
    unlockable_intro, missing_intro = graph.is_session_unlockable(session, objectives, partial)
    assert unlockable_intro is False
    assert len(missing_intro) == len(prereqs)

    # All prerequisites at 'working' or 'solid' unlocks the session.
    ready = {cid: _mastery(cid, "working" if idx % 2 == 0 else "solid") for idx, cid in enumerate(prereqs)}
    unlockable_ready, missing_ready = graph.is_session_unlockable(session, objectives, ready)
    assert unlockable_ready is True
    assert missing_ready == []


def test_adaptive_frontier_walk_bottoms_out_at_actual_user_gap() -> None:
    """§5.2: 'I don't get WACC' walks up the DAG to the deepest unmastered prerequisite."""
    graph = load_concept_graph()

    # Complete novice: frontier includes foundational roots all the way up to WACC.
    novice_path = graph.find_frontier("concept.wacc", {})
    assert novice_path[-1] == "concept.wacc"
    assert "concept.time_value_of_money" in novice_path
    assert "concept.bond_basics" in novice_path
    assert "concept.risk_free_rate" in novice_path
    assert "concept.cost_of_equity" in novice_path
    assert novice_path.index("concept.bond_basics") < novice_path.index("concept.risk_free_rate")
    assert novice_path.index("concept.risk_free_rate") < novice_path.index("concept.cost_of_equity")

    # User who already knows every prerequisite EXCEPT risk_free_rate & cost_of_equity:
    # frontier stops cleanly at risk_free_rate and skips already-working bond_basics / TVM.
    all_wacc_prereqs = graph.prerequisites_of("concept.wacc", recursive=True)
    gaps = {"concept.risk_free_rate", "concept.cost_of_equity"}
    partial_mastery = {cid: _mastery(cid, "working") for cid in all_wacc_prereqs if cid not in gaps}
    targeted_path = graph.find_frontier("concept.wacc", partial_mastery)
    assert targeted_path == ["concept.risk_free_rate", "concept.cost_of_equity", "concept.wacc"]


def test_dag_rejects_cycles_and_unknown_concepts() -> None:
    c1 = Concept(
        concept_id="concept.alpha",
        name="Alpha",
        plain_definition="First idea.",
        track_id="track.1_accounting",
        difficulty=1,
    )
    c2 = Concept(
        concept_id="concept.beta_idea",
        name="Beta Idea",
        plain_definition="Second idea.",
        track_id="track.1_accounting",
        difficulty=1,
    )
    with pytest.raises(CycleError):
        ConceptGraph(
            [c1, c2],
            [
                ConceptEdge(prerequisite_id="concept.alpha", dependent_id="concept.beta_idea", reason="a->b"),
                ConceptEdge(prerequisite_id="concept.beta_idea", dependent_id="concept.alpha", reason="b->a"),
            ],
        )

    with pytest.raises(UnknownConceptError):
        ConceptGraph(
            [c1],
            [ConceptEdge(prerequisite_id="concept.alpha", dependent_id="concept.missing", reason="bad ref")],
        )


def test_validate_session_callbacks_enforces_weave_rule() -> None:
    graph = load_concept_graph()
    s1 = Session(
        session_id="session.t1_s1",
        module_id="module.t1_core",
        track_id="track.1_accounting",
        order=1,
        title="The Three Statements",
        summary="Overview of the financial statements.",
        lesson_id="lesson.t1_s1",
        objective_ids=["obj.t1_s1"],
        callbacks=[],
    )
    s2_missing_cb = Session(
        session_id="session.t1_s2",
        module_id="module.t1_core",
        track_id="track.1_accounting",
        order=2,
        title="Accrual vs Cash",
        summary="Why profit differs from cash.",
        lesson_id="lesson.t1_s2",
        objective_ids=["obj.t1_s2"],
        callbacks=[],
    )
    s2_valid = s2_missing_cb.model_copy(update={"callbacks": ["concept.income_statement"]})

    assert graph.validate_session_callbacks([s1, s2_valid]) == []
    errors = graph.validate_session_callbacks([s1, s2_missing_cb])
    assert len(errors) == 1
    assert "must declare at least one callback" in errors[0]

    # Cross-track forward callback (e.g., Track 4 calling back a Track 5 concept) must be rejected (T3).
    s_t4 = Session(
        session_id="session.t4_bad",
        module_id="module.t4_core",
        track_id="track.4_corporate_finance",
        order=1,
        title="Corporate Finance Intro",
        summary="Intro.",
        lesson_id="lesson.t4_bad",
        objective_ids=["obj.t4_bad"],
        callbacks=["concept.intrinsic_value_foundation"],
    )
    s_t5 = Session(
        session_id="session.t5_later",
        module_id="module.t5_core",
        track_id="track.5_valuation",
        order=1,
        title="Intrinsic Valuation",
        summary="Introduces DCF.",
        lesson_id="lesson.t5_later",
        objective_ids=["obj.t5_later"],
        callbacks=["concept.wacc"],
    )
    cross_errors = graph.validate_session_callbacks([s_t4, s_t5])
    assert any("forward callback" in err for err in cross_errors)


def test_full_curriculum_has_zero_forward_callbacks_globally() -> None:
    """T3: Every callback across all 163 sessions must reference an earlier concept globally."""
    catalog = load_curriculum()
    errors = catalog.concept_graph.validate_session_callbacks(catalog.sessions)
    assert errors == []
