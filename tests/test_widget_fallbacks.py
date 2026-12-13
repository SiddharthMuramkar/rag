"""Lane 2A fallback verification: all 23 ConceptBreakdownMap and 24 FinancialComparisonTable step fallbacks
(plus all broad topic fallbacks) pass A2UI v1.0 STRICT_VALIDATION and the composer's full semantic checks."""

from __future__ import annotations

import json
from collections import deque
from typing import Any

import pytest

from ragbot.a2ui_composer import (
    _check_comparison_table,
    _check_concept_breakdown_map,
    _check_course_widgets,
    _check_grounding,
    _check_no_experiment_text,
    _surface_messages,
    validate_messages,
)
from ragbot.a2ui_contract import WIDGETS_SURFACE_ID
from ragbot.ai.widget_fallbacks import (
    STEP_COMPARISON_TABLES,
    STEP_CONCEPT_MAPS,
    TOPIC_COMPARISON_TABLES,
    TOPIC_CONCEPT_MAPS,
    TOPIC_FORMULA_CARDS,
    ComparisonTableFallback,
    ConceptMapFallback,
    comparison_table_component,
    concept_map_component,
    lookup_comparison_table,
    lookup_concept_map,
    lookup_formula_card,
)
from ragbot.course.catalog import COURSES

DUMMY_CHUNK_ID = "01-Accounting-101/slides/session1.md#0001"
ALLOWED_EXCERPTS = frozenset({DUMMY_CHUNK_ID})


def _catalog_steps() -> dict[str, tuple[str, str, str, str]]:
    """Map every catalog step_id to (target_widget, title, learning_objective, guided_experiment)."""
    return {
        step.id: (step.target_widget, step.title, step.learning_objective, step.guided_experiment)
        for course in COURSES
        for lesson in course.lessons
        for step in lesson.steps
    }


def _assert_single_connected_component(component: dict[str, Any], label: str) -> None:
    node_ids = {node["id"] for node in component["nodes"]}
    adj: dict[str, set[str]] = {nid: set() for nid in node_ids}
    for edge in component["edges"]:
        adj[edge["from"]].add(edge["to"])
        adj[edge["to"]].add(edge["from"])
    start = next(iter(node_ids))
    visited = {start}
    queue: deque[str] = deque([start])
    while queue:
        cur = queue.popleft()
        for nxt in adj[cur]:
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)
    assert visited == node_ids, f"{label}: disconnected nodes {node_ids - visited}"


def _validate_concept_map_fallback(
    fallback: ConceptMapFallback,
    *,
    label: str,
    guided_experiment: str | None = None,
) -> None:
    component = {**fallback.to_component(DUMMY_CHUNK_ID), "id": "root"}
    messages = _surface_messages(WIDGETS_SURFACE_ID, [component])

    validate_messages(messages)
    _check_grounding(messages, ALLOWED_EXCERPTS)
    _check_no_experiment_text(messages, guided_experiment=guided_experiment)
    _check_course_widgets(messages, guided_experiment=guided_experiment)
    _check_concept_breakdown_map(component, guided_experiment=guided_experiment)
    _assert_single_connected_component(component, label)


def _validate_comparison_table_fallback(
    fallback: ComparisonTableFallback,
    *,
    guided_experiment: str | None = None,
) -> None:
    component = {**fallback.to_component([DUMMY_CHUNK_ID]), "id": "root"}
    messages = _surface_messages(WIDGETS_SURFACE_ID, [component])

    validate_messages(messages)
    _check_grounding(messages, ALLOWED_EXCERPTS)
    _check_no_experiment_text(messages, guided_experiment=guided_experiment)
    _check_course_widgets(messages, guided_experiment=guided_experiment)
    _check_comparison_table(component)


def test_step_fallbacks_cover_all_19_concept_maps_and_20_comparison_tables() -> None:
    steps = _catalog_steps()
    expected_maps = {sid for sid, (widget, *_) in steps.items() if widget == "ConceptBreakdownMap"}
    expected_tables = {sid for sid, (widget, *_) in steps.items() if widget == "FinancialComparisonTable"}

    assert len(expected_maps) == 19
    assert len(expected_tables) == 20
    assert set(STEP_CONCEPT_MAPS) == expected_maps
    assert set(STEP_COMPARISON_TABLES) == expected_tables


@pytest.mark.parametrize("step_id", sorted(STEP_CONCEPT_MAPS))
def test_step_concept_map_passes_strict_and_composer_validators(step_id: str) -> None:
    _, _, _, guided_experiment = _catalog_steps()[step_id]
    _validate_concept_map_fallback(
        STEP_CONCEPT_MAPS[step_id],
        label=step_id,
        guided_experiment=guided_experiment,
    )


@pytest.mark.parametrize("step_id", sorted(STEP_COMPARISON_TABLES))
def test_step_comparison_table_passes_strict_and_composer_validators(step_id: str) -> None:
    _, _, _, guided_experiment = _catalog_steps()[step_id]
    _validate_comparison_table_fallback(
        STEP_COMPARISON_TABLES[step_id],
        guided_experiment=guided_experiment,
    )


@pytest.mark.parametrize("index", range(len(TOPIC_CONCEPT_MAPS)))
def test_topic_concept_map_passes_strict_and_composer_validators(index: int) -> None:
    _, fallback = TOPIC_CONCEPT_MAPS[index]
    _validate_concept_map_fallback(fallback, label=f"TOPIC_CONCEPT_MAPS[{index}]")


@pytest.mark.parametrize("index", range(len(TOPIC_COMPARISON_TABLES)))
def test_topic_comparison_table_passes_strict_and_composer_validators(index: int) -> None:
    _, fallback = TOPIC_COMPARISON_TABLES[index]
    _validate_comparison_table_fallback(fallback)


def test_lookup_resolves_exact_step_keywords_and_avoids_wacc_table_leakage() -> None:
    steps = _catalog_steps()
    for step_id, expected in STEP_CONCEPT_MAPS.items():
        _, title, objective, _ = steps[step_id]
        assert lookup_concept_map(step_id=step_id) is expected
        assert lookup_concept_map(text=f"{title} {objective}", step_title=title) is expected

    for step_id, expected in STEP_COMPARISON_TABLES.items():
        _, title, objective, _ = steps[step_id]
        assert lookup_comparison_table(step_id=step_id) is expected
        assert lookup_comparison_table(text=f"{title} {objective}", step_title=title) is expected

    # Accrual comparison lookup must resolve cleanly and never fall back to a WACC table.
    accrual = comparison_table_component(
        source_chunk_ids=[DUMMY_CHUNK_ID],
        text="Accrual accounting vs. cash accounting timing differences",
    )
    assert "WACC" not in json.dumps(accrual)

    # Generic non-WACC topic must not return a WACC table; WACC query does.
    generic = comparison_table_component(
        source_chunk_ids=[DUMMY_CHUNK_ID],
        text="Compare operating leases and financing leases for a retail chain.",
    )
    assert "WACC" not in json.dumps(generic)
    wacc_table = lookup_comparison_table(text="How does WACC behave as debt ratio changes?")
    assert "Cost of Capital" in wacc_table.title

    # Builder output passes composer checks end to end.
    built_map = {**concept_map_component(source_chunk_id=DUMMY_CHUNK_ID, text="What is WACC?"), "id": "root"}
    messages = _surface_messages(WIDGETS_SURFACE_ID, [built_map])
    validate_messages(messages)
    _check_no_experiment_text(messages)
    _check_course_widgets(messages)


@pytest.mark.parametrize("index", range(len(TOPIC_FORMULA_CARDS)))
def test_topic_formula_card_passes_strict_and_jargon_checks(index: int) -> None:
    from ragbot.eval_pedagogy import extract_widget_learner_texts, find_jargon_leaks

    _, fallback = TOPIC_FORMULA_CARDS[index]
    component = {**fallback.to_component([DUMMY_CHUNK_ID]), "id": "root"}
    messages = _surface_messages(WIDGETS_SURFACE_ID, [component])

    validate_messages(messages)
    _check_grounding(messages, ALLOWED_EXCERPTS)
    _check_no_experiment_text(messages)
    for text in extract_widget_learner_texts(messages):
        assert find_jargon_leaks(text) == []


def test_formula_card_fallback_never_leaks_wacc_into_accounting_lesson_1() -> None:
    from ragbot.ai.offline_models import WidgetRequest, _formula_card

    card = lookup_formula_card(
        step_id="acc-01-financial-statements-overview--s1",
        step_title="Why Accounting Exists",
        text="Accounting checks, records, and reports what has already happened.",
    )
    assert card is not None
    assert "Accounting" in card.title
    assert "WACC" not in json.dumps(card.to_component([DUMMY_CHUNK_ID]))

    built = _formula_card(
        WidgetRequest(
            question="Explain Why Accounting Exists from a simpler angle.",
            answer="Accounting records what a business owns, owes, and earned.",
            excerpts=(),
            target_widget="FormulaBreakdownCard",
            target_preset=None,
            guided_experiment=None,
            step_id="acc-01-financial-statements-overview--s1",
            step_title="Why Accounting Exists",
        ),
        preset=None,
    )
    assert built is not None
    assert "WACC" not in json.dumps(built)
    assert "Assets" in built["latex"]
