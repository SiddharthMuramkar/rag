"""The whole course is there: seven courses, 163 lessons, their ideas and their lectures."""

from __future__ import annotations

import json
from pathlib import Path

from agent.plain_language import find_internal_terms
from core.loader import load_concept_graph, load_curriculum
from retrieval.pipeline.sources import CORE_SOURCES

REPO_ROOT = Path(__file__).resolve().parents[1]

EXPECTED_CLASSES: list[tuple[str, int]] = [
    ("track.1_accounting", 12),
    ("track.2_statistics", 14),
    ("track.3_foundations", 12),
    ("track.4_corporate_finance", 37),
    ("track.5_valuation", 25),
    ("track.6_investment_philosophies", 42),
    ("track.7_corporate_life_cycle", 21),
]


def test_all_seven_damodaran_classes_have_exact_session_counts() -> None:
    """All 7 classes and 163 sessions match the Damodaran syllabus."""
    catalog = load_curriculum()
    assert len(catalog.tracks) == 7
    assert len(catalog.sessions) == 163

    for idx, (track_id, total_s) in enumerate(EXPECTED_CLASSES):
        track = catalog.tracks[idx]
        assert track.track_id == track_id
        assert track.number == idx + 1
        sessions = [s for s in catalog.sessions if s.track_id == track_id]
        assert len(sessions) == total_s, f"{track_id}: expected {total_s} sessions, got {len(sessions)}"


def test_every_idea_says_what_beginners_get_wrong_about_it() -> None:
    concepts = load_concept_graph().all_concepts()
    assert len(concepts) == 76
    for concept in concepts:
        assert len(concept.misconceptions) >= 2, concept.concept_id
        for misconception in concept.misconceptions:
            assert len(misconception.strip()) >= 20, concept.concept_id
            assert not find_internal_terms(misconception), concept.concept_id


def test_damodaran_corpus_sources_coverage_and_isolation() -> None:
    """The tutor searches the lectures of all 163 lessons, and never the professor's tests."""
    catalog = load_curriculum()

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
