"""Loads the lessons people write in `content/lessons/`: three steps each, and a short test."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from core.domain import Session
from core.domain.steps import LessonStep, StepLesson

_LOGGER = logging.getLogger(__name__)
DEFAULT_LESSONS_DIR = Path(__file__).resolve().parent.parent / "content" / "lessons"


@dataclass(frozen=True)
class LessonLibrary:
    """Every authored lesson, keyed by session."""

    lessons: dict[str, StepLesson] = field(default_factory=dict)

    def get(self, session_id: str) -> StepLesson:
        """Return one lesson or raise KeyError."""
        return self.lessons[session_id]

    def step(self, session_id: str, number: int) -> LessonStep:
        """Return one step of one lesson."""
        return self.get(session_id).steps[number - 1]

    def __contains__(self, session_id: object) -> bool:
        return session_id in self.lessons

    def __len__(self) -> int:
        return len(self.lessons)

    def all_steps(self) -> Iterator[tuple[str, LessonStep]]:
        """Walk every step in the library."""
        for session_id, lesson in self.lessons.items():
            for step in lesson.steps:
                yield session_id, step


def load_lesson_file(path: Path) -> StepLesson:
    """Read and strictly validate one lesson file."""
    lesson = StepLesson.model_validate(json.loads(path.read_text(encoding="utf-8")))
    if path.stem != lesson.session_id.removeprefix("session."):
        raise ValueError(f"{path.name} contains {lesson.session_id}; file and session names must match")
    return lesson


def _readable_lessons(folder: Path) -> Iterator[StepLesson]:
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        try:
            yield load_lesson_file(path)
        except ValueError:
            _LOGGER.exception("LESSON_UNREADABLE: %s was skipped; every other lesson still works", path.name)


@lru_cache(maxsize=4)
def load_lesson_library(lessons_dir: Path = DEFAULT_LESSONS_DIR) -> LessonLibrary:
    """Load every lesson file once, leaving out (and reporting) any that breaks the contract.

    The content checks fail the build on a bad file. In production one bad file must cost one lesson, not the course.
    """
    return LessonLibrary({lesson.session_id: lesson for lesson in _readable_lessons(lessons_dir)})


def with_own_test(session: Session, lessons: LessonLibrary) -> Session:
    """A lesson has a short test when its file holds one. Nothing else gets a say."""
    has_test = session.session_id in lessons and bool(lessons.get(session.session_id).test)
    return session.model_copy(update={"has_test": has_test})
