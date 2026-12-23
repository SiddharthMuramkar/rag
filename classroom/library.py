"""Finds pictures anywhere in the course that fit a learner's question. Plain word matching, no network."""

from __future__ import annotations

import logging
import math
import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

from classroom.models import PictureRef
from core.dag import ConceptGraph
from core.domain.steps import LessonStep, StepLesson
from core.lessons import DEFAULT_LESSONS_DIR, LessonLibrary, load_lesson_file

_LOGGER = logging.getLogger(__name__)
MAX_PICTURES = 3
MIN_COVERAGE = 0.4  # share of the question's meaning a picture has to touch
MIN_WORDS_IN_COMMON = 2
RARE_SHARE = 0.03  # a word in at most this share of steps can carry a match by itself
RARE_STEPS = 2.0  # and so can a word in this many steps, however small the library is
_WORD = re.compile(r"[a-z][a-z0-9&]+")
_HOLE = re.compile(r"\{[^{}]*\}")
_COMMON_WORDS = frozenset(
    "a about actually again all also always am an and another any anything are as ask at away be because been before "
    "being better between big but by call called can cannot come could did didn different do does doesn doing don done "
    "down each easy else even ever every everything example explain fact few find first for from get gets getting give "
    "go goes going gonna good got had has have haven having he help her here him his how idea if in instead into is isn "
    "it its just keep kind know less let like little ll look lot make makes many matter maybe me mean means might mine "
    "more most much my need never new next no not nothing now of off ok okay on once one only or other our out over own "
    "part people please point put question quite re really right said same say says see seem should show simple simply "
    "since small so some someone something still such sure take talk tell than thank thanks that the their them then "
    "there these they thing things think this those though through time to today too try two understand up us use used "
    "using ve very want wants was wasn way we well went were what when where whether which while who whole whose why "
    "will wish with without won word words work works would wrong yes yet you your yours".split()
)


@dataclass(frozen=True)
class Picture:
    """One picture the tutor may bring into the chat."""

    ref: PictureRef
    title: str
    goal: str


def _stem(word: str) -> str:
    """Fold the common endings together, so "loans", "loaned" and "loan" are one word."""
    for ending in ("ings", "ing", "ies", "ied", "ers", "ed", "es", "er", "ly", "s"):
        if word.endswith(ending) and len(word) - len(ending) >= 3:
            word = word[: -len(ending)] + ("y" if ending in ("ies", "ied") else "")
            break
    return word.rstrip("e") if len(word) > 3 else word


def content_words(text: str) -> list[str]:
    """The words that carry meaning, folded to their stems, in order and without repeats."""
    words = _WORD.findall(text.lower().replace("’", "'").replace("'", " "))
    return list(dict.fromkeys(_stem(w) for w in words if w not in _COMMON_WORDS))


class PictureLibrary:
    """Every authored step, searchable by the words in its title, goal, picture and takeaway."""

    def __init__(self, lessons: LessonLibrary, concepts: ConceptGraph) -> None:
        self._lessons = lessons
        self._concepts = concepts

    def _step_words(self, step: LessonStep) -> dict[str, float]:
        """Weigh each word by where it appears: titles say most about a picture."""
        names = [self._concepts.get(cid) for cid in step.concept_ids if cid in self._concepts]
        fields = (
            (1.0, " ".join(_HOLE.sub(" ", rule.text) for rule in step.scene.say)),
            (1.5, " ".join([concept.name for concept in names] + [a for c in names for a in c.abbreviations])),
            (2.0, step.goal),
            (2.5, step.scene.title),
            (3.0, step.title),
        )
        weights: dict[str, float] = {}
        for weight, text in fields:  # later fields weigh more, so they overwrite
            weights.update(dict.fromkeys(content_words(text), weight))
        return weights

    @cached_property
    def _index(self) -> list[tuple[Picture, dict[str, float]]]:
        return [
            (
                Picture(PictureRef(session_id=session_id, step=step.step), step.title, step.goal),
                self._step_words(step),
            )
            for session_id, step in self._lessons.all_steps()
        ]

    @cached_property
    def _spread(self) -> Counter[str]:
        return Counter(word for _, words in self._index for word in words)

    def _rarity(self, word: str) -> float:
        """Rare words count for more. A word no lesson uses still counts against every picture."""
        return math.log(1 + len(self._index) / max(self._spread[word], 1))

    def find(self, question: str, *, here: PictureRef) -> list[Picture]:
        """Up to three pictures that really match, best first, one per lesson. Never the one on screen."""
        asked = content_words(question)
        if not asked or not self._index:
            return []
        total = sum(self._rarity(word) for word in asked)
        rare = max(RARE_STEPS, RARE_SHARE * len(self._index))
        best: dict[str, tuple[float, Picture]] = {}
        for picture, words in self._index:
            if picture.ref == here:
                continue
            shared = [word for word in asked if word in words]
            told = len(shared) >= MIN_WORDS_IN_COMMON or any(
                self._spread[word] <= rare and words[word] >= 1.5 for word in shared
            )
            if not told or sum(self._rarity(word) for word in shared) < MIN_COVERAGE * total:
                continue
            score = sum(self._rarity(word) * words[word] for word in shared)
            lesson = picture.ref.session_id
            if lesson not in best or score > best[lesson][0]:
                best[lesson] = (score, picture)
        ranked = sorted(best.values(), key=lambda found: -found[0])
        return [picture for _, picture in ranked[:MAX_PICTURES]]


def _readable_lessons(folder: Path) -> Iterator[StepLesson]:
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        try:
            yield load_lesson_file(path)
        except ValueError:
            _LOGGER.exception("LESSON_UNREADABLE: %s was skipped; every other lesson still works", path.name)


def load_readable_lessons(folder: Path = DEFAULT_LESSONS_DIR) -> LessonLibrary:
    """Load the authored lessons, leaving out (and reporting) any file that breaks the contract.

    The content checks fail the build on a bad file. This is the second line of defence: one bad file
    in production closes one lesson, not the whole course.
    """
    return LessonLibrary({lesson.session_id: lesson for lesson in _readable_lessons(folder)})
