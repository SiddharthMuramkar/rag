"""Reads what lessons are compared with: the course, its concepts and the icons the page can draw."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from core.lessons import DEFAULT_LESSONS_DIR, load_lesson_file
from core.loader import load_curriculum

REPO_ROOT = Path(__file__).resolve().parents[2]
ICONS_FILE = "web/src/components/scene/icons.tsx"
_ICON_LIST = re.compile(r"SCENE_ICONS = \{(.*?)\}", re.DOTALL)
_ICON_NAME = re.compile(r"(\w+): [A-Z]\w+")


@dataclass(frozen=True)
class CourseFacts:
    """What a lesson may refer to."""

    lessons: tuple[str, ...]  # every lesson of the course by its file name, in the order they're taught
    concepts: frozenset[str]
    icons: frozenset[str]
    prior_abbreviations: Mapping[str, frozenset[str]] = field(default_factory=dict)


def load_course_facts() -> CourseFacts:
    """Read them from the repo. Only build tools and tests need this: a server doesn't ship all of these files."""
    catalog = load_curriculum()
    lessons = tuple(session.session_id.removeprefix("session.") for session in catalog.sessions)
    return CourseFacts(
        lessons=lessons,
        concepts=frozenset(concept.concept_id for concept in catalog.concept_graph.all_concepts()),
        icons=_read_icons(REPO_ROOT / ICONS_FILE),
        prior_abbreviations=_read_prior_abbreviations(lessons, DEFAULT_LESSONS_DIR),
    )


def _read_prior_abbreviations(lessons: tuple[str, ...], folder: Path) -> dict[str, frozenset[str]]:
    """Precompute cumulative formula-introduced abbreviations from earlier lessons in course order."""
    earned: set[str] = set()
    by_slug: dict[str, frozenset[str]] = {}
    for slug in lessons:
        by_slug[slug] = frozenset(earned)
        path = folder / f"{slug}.json"
        if not path.is_file():
            continue
        try:
            loaded = load_lesson_file(path)
        except ValueError:
            continue
        for step in loaded.steps:
            if step.formula is not None:
                earned.update(step.formula.introduced_abbreviations)
    return by_slug


def _read_icons(path: Path) -> frozenset[str]:
    found = _ICON_LIST.search(path.read_text(encoding="utf-8"))
    if found is None:
        raise ValueError(f"{path} no longer lists the icons as `SCENE_ICONS = {{...}}`, so they can't be checked")
    return frozenset(_ICON_NAME.findall(found.group(1)))
