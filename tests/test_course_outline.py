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
from core.loader import CurriculumCatalog, load_curriculum
from scripts.course_outline_ts import build_course_outline, render_course_outline_ts

REPO_ROOT = Path(__file__).resolve().parents[1]
COMMITTED_OUTLINE = REPO_ROOT / "web" / "src" / "generated" / "courseOutline.ts"

EXPECTED_TRACKS = 7
EXPECTED_LESSONS = 163
EXPECTED_TESTS = 136

TOTALS_RE = re.compile(
    r"^export const COURSE_TOTALS = \{ tracks: (\d+), lessons: (\d+), tests: (\d+) \} as const;$",
    re.MULTILINE,
)
LESSON_RE = re.compile(r'^      \{ id: ("[^"]+"), title: ("(?:[^"\\]|\\.)*"), hasTest: (true|false) \},$', re.MULTILINE)
TRACK_ID_RE = re.compile(r'^    id: ("[^"]+"),$', re.MULTILINE)
TRACK_PURPOSE_RE = re.compile(r'^    purpose: ("(?:[^"\\]|\\.)*"),$', re.MULTILINE)
TRACK_COUNTS_RE = re.compile(r"^    lessonCount: (\d+),\n    testCount: (\d+),$", re.MULTILINE)


@pytest.fixture(scope="module")
def catalog() -> CurriculumCatalog:
    return load_curriculum()


@pytest.fixture(scope="module")
def rendered(catalog: CurriculumCatalog) -> str:
    return render_course_outline_ts(catalog)


def test_totals_match_catalog_and_course_shape(catalog: CurriculumCatalog, rendered: str) -> None:
    match = TOTALS_RE.search(rendered)
    assert match is not None, "COURSE_TOTALS line missing from the rendered outline"
    tracks, lessons, tests = (int(group) for group in match.groups())

    assert (tracks, lessons, tests) == (
        len(catalog.tracks),
        len(catalog.sessions),
        sum(1 for session in catalog.sessions if session.has_test),
    )
    assert (tracks, lessons, tests) == (EXPECTED_TRACKS, EXPECTED_LESSONS, EXPECTED_TESTS)


def test_tracks_appear_in_curriculum_order_with_their_counts(catalog: CurriculumCatalog, rendered: str) -> None:
    track_ids = [json.loads(raw) for raw in TRACK_ID_RE.findall(rendered)]
    assert track_ids == [track.track_id for track in catalog.tracks]

    purposes = [json.loads(raw) for raw in TRACK_PURPOSE_RE.findall(rendered)]
    assert purposes == [track.purpose for track in catalog.tracks]

    counts = [(int(lessons), int(tests)) for lessons, tests in TRACK_COUNTS_RE.findall(rendered)]
    expected = [
        (
            sum(1 for s in catalog.sessions if s.track_id == track.track_id),
            sum(1 for s in catalog.sessions if s.track_id == track.track_id and s.has_test),
        )
        for track in catalog.tracks
    ]
    assert counts == expected
    assert sum(lessons for lessons, _ in counts) == EXPECTED_LESSONS
    assert sum(tests for _, tests in counts) == EXPECTED_TESTS


def test_every_session_appears_exactly_once_in_order(catalog: CurriculumCatalog, rendered: str) -> None:
    rows = [
        (json.loads(raw_id), json.loads(raw_title), flag == "true")
        for raw_id, raw_title, flag in LESSON_RE.findall(rendered)
    ]
    assert [row[0] for row in rows] == [session.session_id for session in catalog.sessions]
    assert len({row[0] for row in rows}) == len(rows) == EXPECTED_LESSONS
    assert rows == [(s.session_id, s.title, s.has_test) for s in catalog.sessions]
    for session in catalog.sessions:
        assert rendered.count(json.dumps(session.session_id)) == 1, session.session_id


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


def test_no_beat_text_or_template_sentences_leak(catalog: CurriculumCatalog, rendered: str) -> None:
    assert "Key Takeaways" not in rendered
    assert "post-class" not in rendered.lower()
    assert '"beat.' not in rendered
    assert '"obj.' not in rendered
    allowed_titles = {s.title for s in catalog.sessions} | {t.title for t in catalog.tracks}
    for session in catalog.sessions:
        assert session.summary not in rendered, f"summary of {session.session_id} leaked"
        for beat in catalog.get_lesson(session.session_id).beats:
            assert beat.beat_id not in rendered, f"beat id {beat.beat_id} leaked"
            if beat.title not in allowed_titles:
                assert json.dumps(beat.title) not in rendered, f"beat title {beat.title!r} leaked"
            for paragraph in beat.paragraphs:
                assert paragraph.text not in rendered, f"beat text from {beat.beat_id} leaked"


def test_track_without_lessons_fails_loudly(catalog: CurriculumCatalog) -> None:
    last_track = catalog.tracks[-1].track_id
    trimmed = dataclasses.replace(catalog, sessions=[s for s in catalog.sessions if s.track_id != last_track])
    with pytest.raises(ValueError, match=re.escape(last_track)):
        build_course_outline(trimmed)
