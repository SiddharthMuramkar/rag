"""The generated course outline (web/src/generated/courseOutline.ts) mirrors the real curriculum.

Offline: renders the TypeScript through the generator, then reads the numbers back out of the text so
the landing page and Lessons home can never show hand-typed or stale counts.
"""

from __future__ import annotations

import dataclasses
import json
import re
from pathlib import Path

import pytest

import scripts.generate_ts_types as ts_gen
from core.lesson_checks.report import Report
from core.lesson_checks.wording import check_wording
from core.loader import CurriculumCatalog, load_curriculum
from scripts.course_outline_ts import build_course_outline, render_course_outline_ts

REPO_ROOT = Path(__file__).resolve().parents[1]
COMMITTED_OUTLINE = REPO_ROOT / "web" / "src" / "generated" / "courseOutline.ts"

EXPECTED_TRACKS = 7
EXPECTED_LESSONS = 163

TOTALS_RE = re.compile(r"^export const COURSE_TOTALS = \{ tracks: (\d+), lessons: (\d+) \} as const;$", re.MULTILINE)
TEXT = r'("(?:[^"\\]|\\.)*")'
LESSON_RE = re.compile(rf'^      \{{ id: ("[^"]+"), name: {TEXT}, title: {TEXT} \}},$', re.MULTILINE)
TRACK_ID_RE = re.compile(r'^    id: ("[^"]+"),$', re.MULTILINE)
TRACK_PURPOSE_RE = re.compile(r'^    purpose: ("(?:[^"\\]|\\.)*"),$', re.MULTILINE)
TRACK_COUNTS_RE = re.compile(r"^    lessonCount: (\d+),$", re.MULTILINE)


@pytest.fixture(scope="module")
def catalog() -> CurriculumCatalog:
    return load_curriculum()


@pytest.fixture(scope="module")
def rendered(catalog: CurriculumCatalog) -> str:
    return render_course_outline_ts(catalog)


def test_totals_match_catalog_and_course_shape(catalog: CurriculumCatalog, rendered: str) -> None:
    match = TOTALS_RE.search(rendered)
    assert match is not None, "COURSE_TOTALS line missing from the rendered outline"
    tracks, lessons = (int(group) for group in match.groups())

    assert (tracks, lessons) == (len(catalog.tracks), len(catalog.sessions))
    assert (tracks, lessons) == (EXPECTED_TRACKS, EXPECTED_LESSONS)


def test_tracks_appear_in_curriculum_order_with_their_counts(catalog: CurriculumCatalog, rendered: str) -> None:
    track_ids = [json.loads(raw) for raw in TRACK_ID_RE.findall(rendered)]
    assert track_ids == [track.track_id for track in catalog.tracks]

    purposes = [json.loads(raw) for raw in TRACK_PURPOSE_RE.findall(rendered)]
    assert purposes == [track.purpose for track in catalog.tracks]

    counts = [int(lessons) for lessons in TRACK_COUNTS_RE.findall(rendered)]
    assert counts == [sum(1 for s in catalog.sessions if s.track_id == track.track_id) for track in catalog.tracks]
    assert sum(counts) == EXPECTED_LESSONS


def test_every_session_appears_exactly_once_in_order(catalog: CurriculumCatalog, rendered: str) -> None:
    rows = [tuple(map(json.loads, raw)) for raw in LESSON_RE.findall(rendered)]
    assert [row[0] for row in rows] == [session.session_id for session in catalog.sessions]
    assert len({row[0] for row in rows}) == len(rows) == EXPECTED_LESSONS
    assert rows == [(s.session_id, s.name, s.title) for s in catalog.sessions]
    for session in catalog.sessions:
        assert rendered.count(json.dumps(session.session_id)) == 1, session.session_id


def test_every_lesson_has_a_name_a_beginner_understands(catalog: CurriculumCatalog) -> None:
    """The list of lessons is the first thing a new learner reads. The professor's own titles stay small, below."""
    names = [session.name for session in catalog.sessions]
    assert len(set(names)) == len(names)
    assert not {step.title for _, step in catalog.lessons.all_steps()} & set(names)
    report = Report()
    check_wording(names, report.about("lesson names"))
    assert report.errors == []
    lecture_words = (
        r"\d+[A-Z]?\.|Preview|Overview|Hurdle|Valuation|Equity|Beta|Premium|Multiple|Ratio|Leverage|Terminal"
    )
    assert [name for name in names if re.search(rf"\b(?:{lecture_words})", name, re.IGNORECASE)] == []
    assert [name for name in names if name.endswith(".") or not name[0].isupper()] == []


def test_the_outline_keeps_no_record_of_which_lessons_have_a_test(rendered: str) -> None:
    """The lesson's own file decides that. A second record here could only ever disagree with it."""
    assert not re.search(r"hasTest|testCount|tests:", rendered)


def test_committed_file_matches_fresh_render(rendered: str) -> None:
    assert COMMITTED_OUTLINE.is_file(), "Run: uv run python scripts/generate_ts_types.py"
    assert COMMITTED_OUTLINE.read_text(encoding="utf-8") == rendered, (
        "web/src/generated/courseOutline.ts is stale. Run: uv run python scripts/generate_ts_types.py"
    )


def test_outline_is_registered_for_drift_check(rendered: str) -> None:
    targets = ts_gen.render_targets()
    outline_path = ts_gen.ROOT / "web" / "src" / "generated" / "courseOutline.ts"
    assert targets[outline_path] == rendered


def test_render_is_deterministic(catalog: CurriculumCatalog, rendered: str) -> None:
    assert render_course_outline_ts(catalog) == rendered
    assert render_course_outline_ts() == rendered
    assert re.search(r"\d{4}-\d{2}-\d{2}", rendered) is None, "No timestamps in generated output"
    assert rendered.startswith("// AUTO-GENERATED")
    assert "scripts/generate_ts_types.py" in rendered.splitlines()[1]


def test_nothing_but_ids_names_and_titles_leaves_the_outline(catalog: CurriculumCatalog, rendered: str) -> None:
    assert '"beat.' not in rendered
    assert '"obj.' not in rendered
    for session in catalog.sessions:
        assert session.summary not in rendered, f"summary of {session.session_id} leaked"


def test_track_without_lessons_fails_loudly(catalog: CurriculumCatalog) -> None:
    last_track = catalog.tracks[-1].track_id
    trimmed = dataclasses.replace(catalog, sessions=[s for s in catalog.sessions if s.track_id != last_track])
    with pytest.raises(ValueError, match=re.escape(last_track)):
        build_course_outline(trimmed)
