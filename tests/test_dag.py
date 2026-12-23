"""The map of ideas: it loads, has no circles, and never points backward."""

import pytest

from core.dag import BackwardEdgeError, ConceptGraph, CycleError, UnknownConceptError
from core.domain import Concept, ConceptEdge
from core.loader import load_concept_graph, load_curriculum, load_tracks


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
    assert len(edges) == 148
    assert len(order) == 76

    rank = {cid: idx for idx, cid in enumerate(order)}
    for edge in edges:
        assert rank[edge.prerequisite_id] < rank[edge.dependent_id], (
            f"Prerequisite {edge.prerequisite_id} must precede {edge.dependent_id}"
        )
        pre_track = int(graph.get(edge.prerequisite_id).track_id.removeprefix("track.").split("_", 1)[0])
        dep_track = int(graph.get(edge.dependent_id).track_id.removeprefix("track.").split("_", 1)[0])
        assert pre_track <= dep_track, (
            f"Backward cross-Class edge {edge.prerequisite_id} (T{pre_track}) -> {edge.dependent_id} (T{dep_track})"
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

    c_t3 = Concept(
        concept_id="concept.t3_item",
        name="Foundations Item",
        plain_definition="Taught in Class 3.",
        track_id="track.3_foundations",
        difficulty=2,
    )
    c_t4 = Concept(
        concept_id="concept.t4_item",
        name="Corporate Finance Item",
        plain_definition="Taught in Class 4.",
        track_id="track.4_corporate_finance",
        difficulty=3,
    )
    with pytest.raises(BackwardEdgeError):
        ConceptGraph(
            [c_t3, c_t4],
            [
                ConceptEdge(
                    prerequisite_id="concept.t4_item",
                    dependent_id="concept.t3_item",
                    reason="invalid Class 4 -> Class 3 backward dependency",
                )
            ],
        )


def test_seven_class_dag_spine_repairs_class_4_and_bridges_classes_1_through_7() -> None:
    """Repaired 7-Class DAG moves CRP & synthetic Kd to Class 4, rewires Class 3 Kd(1-t), and bridges T1 -> T7."""
    catalog = load_curriculum()
    graph = catalog.concept_graph

    # Class 4 concepts previously misfiled in Class 3 now belong to Class 4.
    assert graph.get("concept.country_risk_premium").track_id == "track.4_corporate_finance"
    assert graph.get("concept.synthetic_rating_cost_of_debt").track_id == "track.4_corporate_finance"

    # Every concept's introduced_in_session_id aligns with its Class track_id.
    session_tracks = {s.session_id: s.track_id for s in catalog.sessions}
    for concept in graph.all_concepts():
        if concept.introduced_in_session_id is not None:
            assert session_tracks[concept.introduced_in_session_id] == concept.track_id, (
                f"{concept.concept_id} has track_id={concept.track_id} "
                f"but introduced in {concept.introduced_in_session_id} ({session_tracks[concept.introduced_in_session_id]})"
            )

    # Class 3 after_tax_cost_of_debt depends directly on Rf, default_spread, and marginal tax — never Class 4 synthetic Kd.
    assert set(graph.direct_prerequisites("concept.after_tax_cost_of_debt")) == {
        "concept.risk_free_rate",
        "concept.default_spread",
        "concept.effective_vs_marginal_tax",
    }

    # All 12 forward cross-Class bridge edges exist in the loaded graph.
    expected_bridges = {
        ("concept.income_statement", "concept.mean_vs_median"),
        ("concept.accounting_ratios", "concept.comparable_peer_selection"),
        ("concept.distributions_skewness", "concept.risk_and_diversification"),
        ("concept.correlation_vs_causation", "concept.risk_and_diversification"),
        ("concept.regression_and_beta", "concept.beta_systematic_risk"),
        ("concept.regression_and_beta", "concept.investment_hurdle_rate"),
        ("concept.investment_hurdle_rate", "concept.intrinsic_value_foundation"),
        ("concept.excess_return_spread", "concept.growth_from_reinvestment"),
        ("concept.optimal_capital_structure", "concept.operating_to_equity_bridge"),
        ("concept.dividend_buyback_policy", "concept.fcfe_equity_cash_flow"),
        ("concept.excess_return_spread", "concept.growth_investing"),
        ("concept.dividend_buyback_policy", "concept.value_investing"),
    }
    edge_pairs = {(e.prerequisite_id, e.dependent_id) for e in graph.all_edges()}
    assert ("concept.synthetic_rating_cost_of_debt", "concept.after_tax_cost_of_debt") not in edge_pairs
    assert expected_bridges.issubset(edge_pairs)

    # Continuous Class 1 -> Class 7 spine: every consecutive Class pair has at least one direct forward edge,
    # and Class 1 Accounting reaches all downstream Classes 2..7 including capstone valuation.
    def track_num(cid: str) -> int:
        return int(graph.get(cid).track_id.removeprefix("track.").split("_", 1)[0])

    adjacent_pairs = {(track_num(e.prerequisite_id), track_num(e.dependent_id)) for e in graph.all_edges()}
    for n in range(1, 7):
        assert (n, n + 1) in adjacent_pairs, f"Missing direct forward bridge from Class {n} to Class {n + 1}"

    reachable_from_t1 = {c.concept_id for c in graph.all_concepts() if track_num(c.concept_id) == 1}
    for cid in graph.topological_order():
        if reachable_from_t1.intersection(graph.direct_prerequisites(cid)):
            reachable_from_t1.add(cid)
    assert {track_num(cid) for cid in reachable_from_t1} == {1, 2, 3, 4, 5, 6, 7}
    assert "concept.capstone_business_valuation" in reachable_from_t1
