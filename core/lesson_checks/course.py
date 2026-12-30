"""Checks that only make sense with every lesson on the table."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from itertools import combinations

from core.domain.steps import StepLesson, StepQuestion
from core.lesson_checks.facts import CourseFacts
from core.lesson_checks.formulas import check_course_formulas
from core.lesson_checks.glossary import WordMeaning, check_lesson_words, find_taught_words
from core.lesson_checks.question import right_is_longest, right_place
from core.lesson_checks.wording import key_words, overlap

SAME_EXAMPLE = 0.42
SAME_QUESTION = 0.55
MOST_LONGEST = 0.40  # share of questions whose right answer may be the longest one
MOST_IN_ONE_PLACE = 0.50  # share of right answers that may sit in the same place
FEW_QUESTIONS = 30  # below this, a share says little


@dataclass
class CourseReport:
    """What the checks found across lessons."""

    errors: list[str] = field(default_factory=list)
    gaps: list[str] = field(default_factory=list)  # something is missing, but what's there is fine
    warnings: list[str] = field(default_factory=list)


def check_course(
    lessons: Mapping[str, StepLesson], words: Mapping[str, WordMeaning], facts: CourseFacts
) -> CourseReport:
    """Compare every lesson with every other one, and with the course. `lessons` must be in course order."""
    report = CourseReport(
        errors=[
            *find_lookalikes(lessons),
            *check_lesson_words(words),
            *check_course_formulas(lessons, words, facts),
        ],
        warnings=_easy_to_guess(lessons),
    )
    missing = [slug for slug in facts.lessons if slug not in lessons]
    if missing:
        report.gaps.append(
            f"{len(missing)} of the course's {len(facts.lessons)} lessons aren't in content/lessons: {_some(missing)}"
        )
    taught = {word.term for word in find_taught_words(words, lessons)}
    taught.update(
        abbr
        for lesson in lessons.values()
        for step in lesson.steps
        if step.formula is not None
        for abbr in step.formula.introduced_abbreviations
    )
    untaught = [term for term in words if term not in taught]
    if untaught:
        report.gaps.append(
            f"no step explains these words of content/lesson_words.json in bold, so nobody can tap them: "
            f"{_some(untaught)}"
        )
    return report


@dataclass(frozen=True)
class _Step:
    """The parts of a step that must differ from every other step."""

    slug: str
    number: int
    title: str
    example: frozenset[str]
    question: frozenset[str]

    def __str__(self) -> str:
        return f"{self.slug} step {self.number}"


def find_lookalikes(lessons: Mapping[str, StepLesson], about: str | None = None) -> list[str]:
    """Steps that repeat another step's title, everyday example or question. `about` keeps only one lesson's."""
    steps = [
        _Step(slug, step.step, step.title, key_words(step.simpler), key_words(step.question.prompt))
        for slug, lesson in lessons.items()
        for step in lesson.steps
    ]
    found = []
    for a, b in combinations(steps, 2):
        if about is not None and about not in (a.slug, b.slug):
            continue
        if a.title == b.title:
            found.append(f"same title in {a} and {b}: “{a.title}”")
        if overlap(a.example, b.example) > SAME_EXAMPLE:
            found.append(f"{a} and {b} use nearly the same everyday example (simpler)")
        if overlap(a.question, b.question) > SAME_QUESTION:
            found.append(f"{a} and {b} ask nearly the same question")
    return found


def _easy_to_guess(lessons: Mapping[str, StepLesson]) -> list[str]:
    """Classes where a learner could do well by always picking the longest answer, or always the same place."""
    by_class: dict[str, list[StepQuestion]] = defaultdict(list)
    for slug, lesson in lessons.items():
        by_class[slug.split("_")[0]] += [*(step.question for step in lesson.steps), *lesson.test]
    found = []
    for number, questions in by_class.items():
        if len(questions) < FEW_QUESTIONS:
            continue
        longest = sum(map(right_is_longest, questions)) / len(questions)
        if round(longest, 2) > MOST_LONGEST:
            found.append(
                f"class {number}: the right answer is the longest one in {longest:.0%} of the questions "
                f"(aim for {MOST_LONGEST:.0%} at most)"
            )
        places = [right_place(question) for question in questions]
        for place in sorted(set(places)):
            share = places.count(place) / len(places)
            if share > MOST_IN_ONE_PLACE:
                found.append(f"class {number}: the right answer is choice {place} in {share:.0%} of the questions")
    return found


def _some(names: Sequence[str], most: int = 8) -> str:
    """A list that stays readable when it's long."""
    shown = ", ".join(names[:most])
    return shown if len(names) <= most else f"{shown} and {len(names) - most} more"
