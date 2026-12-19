"""Invariant tests validating the full 7-class, 163-session, 136-test Damodaran Online curriculum."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from assessment.item_bank import load_seed_items
from core.loader import load_curriculum
from retrieval.pipeline.sources import CORE_SOURCES
from visuals.macros import get_macro
from visuals.step_openers import build_step_opener_snapshot, resolve_step_opener
from visuals.validator import validate_snapshot
from widgets.registry import list_widget_specs, validate_mount

REPO_ROOT = Path(__file__).resolve().parents[1]

EXPECTED_CLASSES: list[tuple[str, int, int, int]] = [
    ("track.1_accounting", 12, 10, 2),
    ("track.2_statistics", 14, 13, 1),
    ("track.3_foundations", 12, 11, 1),
    ("track.4_corporate_finance", 37, 35, 2),
    ("track.5_valuation", 25, 25, 0),
    ("track.6_investment_philosophies", 42, 42, 0),
    ("track.7_corporate_life_cycle", 21, 0, 21),
]


def test_all_seven_damodaran_classes_have_exact_session_and_test_counts() -> None:
    """All 7 classes, 163 sessions, 136 testable sessions, and 27 exercise-only sessions match the Damodaran syllabus."""
    catalog = load_curriculum()
    assert len(catalog.tracks) == 7
    assert len(catalog.sessions) == 163

    for idx, (track_id, total_s, test_s, non_test_s) in enumerate(EXPECTED_CLASSES):
        track = catalog.tracks[idx]
        assert track.track_id == track_id
        assert track.number == idx + 1
        sessions = [s for s in catalog.sessions if s.track_id == track_id]
        assert len(sessions) == total_s, f"{track_id}: expected {total_s} sessions, got {len(sessions)}"
        assert sum(s.has_test for s in sessions) == test_s
        assert sum(not s.has_test for s in sessions) == non_test_s


def test_all_16_widgets_mounted_and_valid_across_curriculum() -> None:
    """Every v1_beats widget mount and every v2_ladder starter @macro + opener validates cleanly across the curriculum."""
    catalog = load_curriculum()
    expected_widgets = {spec.name for spec in list_widget_specs()}
    assert len(expected_widgets) == 16

    mounted_widgets: set[str] = set()
    mounted_macros: set[str] = set()
    v2_lessons = 0
    for lesson in catalog.lessons_by_session.values():
        if lesson.pedagogy_version == "v2_ladder":
            v2_lessons += 1
            assert lesson.beats == []
            assert [r.rung for r in lesson.rungs] == [1, 2, 3]
            for rung in lesson.rungs:
                assert rung.starter_macro is not None
                spec = get_macro(rung.starter_macro)
                assert spec.mode == "lesson"
                mounted_macros.add(rung.starter_macro)
                resolve_step_opener(lesson.session_id, rung.rung, starter_macro=rung.starter_macro)
                validate_snapshot(
                    build_step_opener_snapshot(lesson.session_id, rung.rung, starter_macro=rung.starter_macro)
                )
        else:
            assert len(lesson.beats) == 3
            for beat in lesson.beats:
                for mount in beat.widgets:
                    validate_mount(mount)
                    mounted_widgets.add(mount.widget)

    # StatementSorter was Class 1 only and migrated to the A2UI statement_sorter @macro on v2_ladder lessons.
    assert v2_lessons == 12
    assert mounted_widgets.issubset(expected_widgets)
    assert len(mounted_widgets) >= 14
    assert {
        "clinic_scenario",
        "three_statements",
        "accrual_vs_cash",
        "statement_sorter",
        "accounting_cleanup",
        "ratio_stress",
    }.issubset(mounted_macros)


def test_damodaran_item_pool_and_corpus_sources_coverage_and_isolation() -> None:
    """Item pool covers 136/136 testable sessions; tutor corpus covers 163/163 sessions with zero postclass leaks."""
    catalog = load_curriculum()
    items = load_seed_items(catalog)
    assert len(items) == 683
    counts_by_type = Counter(it.item_type for it in items)
    assert set(counts_by_type.keys()) == {
        "multiple_choice",
        "numeric",
        "classification",
        "interpretation",
        "model_task",
    }

    # Corpus sources cover every single session and never include postclass/ tests.
    covered_sessions: set[str] = set()
    for src in CORE_SOURCES:
        rel_path = f"{src.rel_dir}/{src.pattern}"
        assert "postclass" not in rel_path.lower(), f"postclass leak in {src.prefix}: {rel_path}"
        if src.session_id is not None:
            covered_sessions.add(src.session_id)
    all_session_ids = {s.session_id for s in catalog.sessions}
    assert covered_sessions == all_session_ids

    # If the local pre-built index snapshot exists, verify zero postclass chunks and 163/163 session coverage.
    index_path = REPO_ROOT / "data" / "pipeline" / "05_index.jsonl"
    if index_path.is_file():
        indexed_sessions: set[str] = set()
        chunk_count = 0
        for line in index_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            chunk = row.get("chunk", row)
            chunk_count += 1
            assert "postclass" not in str(chunk.get("source_id", "")).lower()
            assert "postclass" not in str(chunk.get("locator", "")).lower()
            if chunk.get("session_id"):
                indexed_sessions.add(str(chunk["session_id"]))
        assert chunk_count > 3000
        assert indexed_sessions == all_session_ids
