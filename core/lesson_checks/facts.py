"""Reads what lessons are compared with: the course, its concepts, the lectures and the icons the page can draw."""

from __future__ import annotations

import csv
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from core.loader import load_curriculum

REPO_ROOT = Path(__file__).resolve().parents[2]
LECTURES_FILE = "transcripts/INDEX.csv"
ICONS_FILE = "web/src/components/scene/icons.tsx"
_ICON_LIST = re.compile(r"SCENE_ICONS = \{(.*?)\}", re.DOTALL)
_ICON_NAME = re.compile(r"(\w+): [A-Z]\w+")
_TIME = re.compile(r"(\d+)\s*([hms])")
_SECONDS_IN = {"h": 3600, "m": 60, "s": 1}


@dataclass(frozen=True)
class Lecture:
    """One of Prof. Damodaran's videos."""

    title: str
    seconds: int


@dataclass(frozen=True)
class CourseFacts:
    """What a lesson may refer to."""

    lessons: tuple[str, ...]  # every lesson of the course by its file name, in the order they're taught
    concepts: frozenset[str]
    lectures: Mapping[str, Lecture]  # by YouTube id
    icons: frozenset[str]


def load_course_facts() -> CourseFacts:
    """Read them from the repo. Only build tools and tests need this: a server doesn't ship all of these files."""
    catalog = load_curriculum()
    return CourseFacts(
        lessons=tuple(session.session_id.removeprefix("session.") for session in catalog.sessions),
        concepts=frozenset(concept.concept_id for concept in catalog.concept_graph.all_concepts()),
        lectures=_read_lectures(REPO_ROOT / LECTURES_FILE),
        icons=_read_icons(REPO_ROOT / ICONS_FILE),
    )


def _read_lectures(path: Path) -> dict[str, Lecture]:
    with path.open(encoding="utf-8", newline="") as file:
        rows = [row for row in csv.DictReader(file) if row["duration"]]
    return {row["video_id"]: Lecture(row["title"], _seconds(row["duration"])) for row in rows}


def _seconds(duration: str) -> int:
    """Turn "1h 2m 39s" into seconds."""
    return sum(int(amount) * _SECONDS_IN[unit] for amount, unit in _TIME.findall(duration))


def _read_icons(path: Path) -> frozenset[str]:
    found = _ICON_LIST.search(path.read_text(encoding="utf-8"))
    if found is None:
        raise ValueError(f"{path} no longer lists the icons as `SCENE_ICONS = {{...}}`, so they can't be checked")
    return frozenset(_ICON_NAME.findall(found.group(1)))
