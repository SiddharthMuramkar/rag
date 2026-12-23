"""The finance words a learner can tap: what each one means, and which step explains it."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from core.domain.steps import StepLesson
from core.lesson_checks.report import Report
from core.lesson_checks.strict_json import read_json
from core.lesson_checks.wording import check_wording

_BOLD = re.compile(r"\*\*(.+?)\*\*")


class WordMeaning(BaseModel):
    """One entry of content/lesson_words.json: other spellings of the word, and its meaning in one plain line."""

    model_config = ConfigDict(extra="forbid")

    also: list[str]
    say: str = Field(min_length=1)


@dataclass(frozen=True)
class TaughtWord:
    """A word a learner can tap, and the first step that explains it."""

    term: str
    forms: list[str]  # every spelling to look for, longest first
    say: str
    slug: str
    step: int


_WORDS_FILE = TypeAdapter(dict[str, WordMeaning])


def load_lesson_words(path: Path) -> dict[str, WordMeaning]:
    """Read content/lesson_words.json. Raises ValueError when it isn't a list of words with meanings."""
    return _WORDS_FILE.validate_python(read_json(path))


def find_taught_words(words: Mapping[str, WordMeaning], lessons: Mapping[str, StepLesson]) -> list[TaughtWord]:
    """The words that some step explains, each with the first step that does. `lessons` must be in course order.

    A step explains a word when its opening shows it in bold: "That yearly slice is called **depreciation**."
    """
    homes: dict[str, tuple[int, str, int]] = {}
    for order, (slug, lesson) in enumerate(lessons.items()):
        for step in lesson.steps:
            for bold in _BOLD.findall(" ".join(step.opening)):
                homes.setdefault(bold.lower().strip(".,:;"), (order, slug, step.step))
    taught = []
    for term, meaning in words.items():
        forms = [term, *meaning.also]
        found = [homes[form.lower()] for form in forms if form.lower() in homes]
        if found:
            _, slug, step_number = min(found)
            taught.append(TaughtWord(term, sorted(forms, key=len, reverse=True), meaning.say, slug, step_number))
    return taught


def check_lesson_words(words: Mapping[str, WordMeaning]) -> list[str]:
    """What is wrong with the word list itself."""
    report = Report()
    owner: dict[str, str] = {}
    for term, meaning in words.items():
        notes = report.about(f"the word “{term}”")
        check_wording([meaning.say], notes)
        for form in (term, *meaning.also):
            if form.lower() in owner:
                notes.error(f"“{form}” is already listed under “{owner[form.lower()]}”")
            owner.setdefault(form.lower(), term)
    return report.errors
