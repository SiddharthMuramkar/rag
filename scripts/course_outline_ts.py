"""Render ``web/src/generated/courseOutline.ts``: every class and lesson of the course, in curriculum order.

The landing page and the Lessons home show the real course (class titles, lesson titles and lesson
counts) without anyone hand-typing a number. The data comes from ``core.loader.load_curriculum``,
the same validated catalog the backend serves, never from ad-hoc JSON parsing.

Only stable fields leave Python: track id/title/purpose and session id/name/title. Whether a lesson has a short
test is not one of them: the lesson's own file decides that, and the backend says so when a lesson opens.
Summaries and objectives are never emitted. Totals are counted from the data.
Output is deterministic (curriculum order, no timestamps) so ``generate_ts_types.py --check`` catches drift.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

from core.loader import CurriculumCatalog, load_curriculum

COURSE_OUTLINE_HEADER = (
    "// AUTO-GENERATED from the curriculum content (core.loader.load_curriculum) via scripts/generate_ts_types.py.\n"
    "// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.\n"
)

_LESSON_INTERFACE = (
    "export interface CourseOutlineLesson {\n"
    "  id: string;\n"
    "  /** What we call it, in plain words. */\n"
    "  name: string;\n"
    "  /** What the professor calls the lecture. */\n"
    "  title: string;\n"
    "}"
)

_TRACK_INTERFACE = (
    "export interface CourseOutlineTrack {\n"
    "  id: string;\n"
    "  title: string;\n"
    "  purpose: string;\n"
    "  lessons: readonly CourseOutlineLesson[];\n"
    "  lessonCount: number;\n"
    "}"
)


@dataclass(frozen=True)
class OutlineLesson:
    """One lesson row: a curriculum Session reduced to its learner-safe, stable fields."""

    id: str
    name: str
    title: str


@dataclass(frozen=True)
class OutlineTrack:
    """One class: a curriculum Track with its lessons in curriculum order."""

    id: str
    title: str
    purpose: str
    lessons: tuple[OutlineLesson, ...]

    @property
    def lesson_count(self) -> int:
        return len(self.lessons)


@dataclass(frozen=True)
class OutlineTotals:
    """Whole-course counts, derived from the outline (never hand-typed)."""

    tracks: int
    lessons: int


def build_course_outline(catalog: CurriculumCatalog) -> tuple[OutlineTrack, ...]:
    """Group the catalog's sessions under their tracks, keeping the loader's curriculum order."""
    lessons_by_track: dict[str, list[OutlineLesson]] = {track.track_id: [] for track in catalog.tracks}
    for session in catalog.sessions:
        if session.track_id not in lessons_by_track:
            raise ValueError(f"Session {session.session_id} belongs to unknown track {session.track_id!r}")
        lessons_by_track[session.track_id].append(OutlineLesson(session.session_id, session.name, session.title))

    outline: list[OutlineTrack] = []
    for track in catalog.tracks:
        lessons = lessons_by_track[track.track_id]
        if not lessons:
            raise ValueError(f"Track {track.track_id} has no sessions; refusing to emit an empty class")
        outline.append(
            OutlineTrack(id=track.track_id, title=track.title, purpose=track.purpose, lessons=tuple(lessons))
        )
    return tuple(outline)


def course_totals(outline: tuple[OutlineTrack, ...]) -> OutlineTotals:
    """Count tracks and lessons across the outline."""
    return OutlineTotals(tracks=len(outline), lessons=sum(track.lesson_count for track in outline))


def _ts_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def _render_track(track: OutlineTrack) -> str:
    lines = [
        "  {",
        f"    id: {_ts_string(track.id)},",
        f"    title: {_ts_string(track.title)},",
        f"    purpose: {_ts_string(track.purpose)},",
        "    lessons: [",
    ]
    for lesson in track.lessons:
        named = f"name: {_ts_string(lesson.name)}, title: {_ts_string(lesson.title)}"
        lines.append(f"      {{ id: {_ts_string(lesson.id)}, {named} }},")
    lines.extend(
        [
            "    ],",
            f"    lessonCount: {track.lesson_count},",
            "  },",
        ]
    )
    return "\n".join(lines)


def render_course_outline_ts(catalog: CurriculumCatalog | None = None) -> str:
    """Return the full text of ``web/src/generated/courseOutline.ts`` (loads the curriculum when not given)."""
    outline = build_course_outline(catalog if catalog is not None else load_curriculum())
    totals = course_totals(outline)
    tracks_block = "\n".join(
        ["export const COURSE_OUTLINE: readonly CourseOutlineTrack[] = ["]
        + [_render_track(track) for track in outline]
        + ["];"]
    )
    totals_line = f"export const COURSE_TOTALS = {{ tracks: {totals.tracks}, lessons: {totals.lessons} }} as const;"
    blocks = [COURSE_OUTLINE_HEADER.rstrip(), _LESSON_INTERFACE, _TRACK_INTERFACE, tracks_block, totals_line]
    return "\n\n".join(blocks) + "\n"
