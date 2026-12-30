"""Checks one lesson: its steps and its short test."""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

from pydantic import ValidationError

from core.domain.steps import LessonStep, StepLesson
from core.lesson_checks.facts import CourseFacts
from core.lesson_checks.formulas import check_lesson_formulas, check_step_progressive_wording
from core.lesson_checks.parts import words_in
from core.lesson_checks.picture import check_picture
from core.lesson_checks.question import check_question, right_place
from core.lesson_checks.real_scenarios import check_real_scenarios
from core.lesson_checks.report import Notes, Report
from core.lesson_checks.strict_json import read_json
from core.lesson_checks.wording import (
    check_braces,
    check_sentences,
    check_wording,
    key_words,
    numbers,
    overlap,
    school_grade,
    sentences,
    words,
)
from core.lessons import DEFAULT_LESSONS_DIR

MOST_OPENING_WORDS = 76  # writers aim for 75; one over is let through
MOST_SIMPLER_WORDS = 60
MOST_NOTES_WORDS = 135  # writers aim for 120
MOST_WORDS_A_SENTENCE = 26
MOST_WORDS_A_SENTENCE_ON_AVERAGE = 15
HARDEST_GRADE = 8.5
HARD_GRADE = 7.2
_HE_OR_SHE = re.compile(r"\b(?:he|she|his|her|hers|him)\b", re.IGNORECASE)
_REMOVED_YOUTUBE_OR_EXTRA_RE = re.compile(
    r"(?:"
    r"youtube(?:-nocookie)?\.com"
    r"|youtu\.be/"
    r"|\b(?:watch|play|hear|open)\s+(?:the\s+|this\s+|a\s+)?(?:video|clip)\b"
    r"|\b(?:video\s+clip|this\s+clip|the\s+clip|short\s+clip)\b"
    r"|(?:\A|[\s.(])clip:\s"
    r"|\balso\s+in\s+this\s+lecture\b"
    r"|\b(?:see|check|in|also\s+in|from)\s+the\s+extras?\b"
    r"|\bthe\s+extras\s+(?:say|own|show|cover|explain|on)\b"
    r"|\bthe\s+extra\s+(?:says|owns|shows)\b"
    r"|\blesson\s+\d+'s\s+extras?\b"
    r"|\bthe\s+(?:first|second|third)\s+extra\s+(?:compares|shows|explains|covers|is|says)\b"
    r"|\(extras?\)"
    r"|~?\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}"
    r"|(?:\[|~)\d{1,2}:\d{2}\]?"
    r")",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class CheckedLesson:
    """A lesson file and what the checks found. `lesson` is None when the file can't be read as a lesson."""

    slug: str
    lesson: StepLesson | None
    report: Report


def check_file(path: Path, facts: CourseFacts) -> CheckedLesson:
    """Read and check one file in content/lessons."""
    try:
        data = read_json(path)
    except ValueError as error:
        return CheckedLesson(path.stem, None, Report(errors=[f"not valid JSON: {error}"]))
    is_published = path.resolve().parent == DEFAULT_LESSONS_DIR.resolve()
    return check_data(path.stem, data, facts, require_pilot_coverage=is_published)


def check_data(slug: str, data: object, facts: CourseFacts, *, require_pilot_coverage: bool = False) -> CheckedLesson:
    """Check a lesson that has been read but not trusted yet. `slug` is its file name without .json."""
    try:
        lesson = StepLesson.model_validate(data)
    except ValidationError as error:
        return CheckedLesson(slug, None, Report(errors=_what_doesnt_fit(error)))
    return CheckedLesson(slug, lesson, check_lesson(slug, lesson, facts, require_pilot_coverage=require_pilot_coverage))


def check_lesson(slug: str, lesson: StepLesson, facts: CourseFacts, *, require_pilot_coverage: bool = False) -> Report:
    """Every rule that needs only this lesson."""
    report = Report()
    if lesson.session_id != f"session.{slug}":
        report.errors.append(f'the file is called {slug}.json, so session_id must be "session.{slug}"')
    if slug not in facts.lessons:
        report.errors.append(f"the course has no lesson called {slug} (see content/sessions)")
    kinds = {step.scene.view.kind for step in lesson.steps}
    if len(kinds) == 1:
        report.warnings.append(f"all three pictures are '{kinds.pop()}'")
    prior = facts.prior_abbreviations.get(slug, frozenset())
    earned = set(prior)
    for step in lesson.steps:
        check_step(step, report.about(f"step {step.step}"), facts, prior_abbreviations=frozenset(earned))
        if step.formula is not None:
            earned.update(step.formula.introduced_abbreviations)
    check_lesson_formulas(lesson, report, prior_abbreviations=prior, require_pilot_coverage=require_pilot_coverage)
    prompts = [key_words(step.question.prompt) for step in lesson.steps]
    if any(overlap(a, b) > 0.6 for a, b in combinations(prompts, 2)):
        report.warnings.append("two step questions are nearly the same")
    _check_test(lesson, report, allowed_abbreviations=frozenset(earned))
    check_real_scenarios(lesson, report, require_pilot_coverage=require_pilot_coverage)
    _check_places(lesson, report)
    return report


def _what_doesnt_fit(error: ValidationError) -> list[str]:
    """Pydantic's findings as "step 2: scene.view.bars.fmt: ..." lines."""
    lines = []
    for problem in error.errors(include_url=False):
        path = [str(piece) for piece in problem["loc"]]
        if path[:1] == ["steps"] and len(path) > 1:
            path = [f"step {int(path[1]) + 1}", *path[2:]]
        place, inside = path[0] if path else "the lesson", ".".join(path[1:])
        message = problem["msg"].removeprefix("Value error, ")
        lines.append(": ".join(piece for piece in (place, inside, message) if piece))
    return lines


def check_step(
    step: LessonStep, notes: Notes, facts: CourseFacts, *, prior_abbreviations: frozenset[str] = frozenset()
) -> None:
    """Every rule for one step, shared by lessons and practice labs."""
    for concept in step.concept_ids:
        if concept not in facts.concepts:
            notes.error(f"unknown concept {concept} (see content/concepts)")
    _check_opening(step, notes)
    _check_simpler(step, notes)
    length = len(words(step.notes))
    if length > MOST_NOTES_WORDS:
        notes.warn(f"notes are {length} words (max 120)")
    if _HE_OR_SHE.search(step.title) or _HE_OR_SHE.search(step.scene.title):
        notes.warn(
            "on a phone the picture comes before the words, so its title can't say he, she, his or her: use the name"
        )
    check_braces([step.title, *step.opening, step.simpler, step.goal], notes)
    check_question(step.question, notes)
    check_step_progressive_wording(step, notes, prior_abbreviations=prior_abbreviations)
    _check_no_removed_refs(step, notes)
    check_picture(step.scene, notes, facts.icons)


def _everything_read_in(step: LessonStep) -> list[str]:
    choices = step.question.choices
    said = [step.title, " ".join(step.opening), step.simpler, step.question.prompt, step.goal]
    return [*said, *(c.text for c in choices), *(c.reply for c in choices), *words_in(step.scene)]


def _check_opening(step: LessonStep, notes: Notes) -> None:
    opening = " ".join(step.opening)
    length = len(words(opening))
    if length > MOST_OPENING_WORDS:
        notes.error(f"opening is {length} words (max 75)")
    _check_plainness("opening", opening, notes)
    average = length / max(1, len(sentences(opening)))
    if average > MOST_WORDS_A_SENTENCE_ON_AVERAGE:
        notes.error(f"opening averages {average:.1f} words a sentence (max {MOST_WORDS_A_SENTENCE_ON_AVERAGE})")
    for paragraph in step.opening:
        figures = numbers(paragraph)
        if len(figures) > 3:
            notes.warn(f"{len(figures)} numbers in one paragraph (aim for 3): {', '.join(figures)}")
    if step.step == 1 and "**" in step.opening[0]:
        notes.warn("a term is named in the first paragraph of step 1")


def _check_simpler(step: LessonStep, notes: Notes) -> None:
    length = len(words(step.simpler))
    if length > MOST_SIMPLER_WORDS:
        notes.error(f"simpler is {length} words (max {MOST_SIMPLER_WORDS})")
    _check_plainness("simpler", step.simpler, notes)


def _check_plainness(name: str, text: str, notes: Notes) -> None:
    grade = school_grade(text)
    if grade > HARDEST_GRADE:
        notes.error(f"{name} reads at school grade {grade:.1f} (max {HARDEST_GRADE}, aim for 6)")
    elif grade > HARD_GRADE:
        notes.warn(f"{name} reads at school grade {grade:.1f} (aim for 6)")
    check_sentences(name, text, notes, most=MOST_WORDS_A_SENTENCE)


def _check_no_removed_refs(step: LessonStep, notes: Notes) -> None:
    """Block stale YouTube, video-clip, timestamp, and 'extras' references across prose and tutor notes."""
    for text in (*_everything_read_in(step), step.notes):
        if match := _REMOVED_YOUTUBE_OR_EXTRA_RE.search(text):
            notes.error(f"references removed video clip or extra: “{match.group(0).strip()}”")


def _check_test(lesson: StepLesson, report: Report, *, allowed_abbreviations: frozenset[str] = frozenset()) -> None:
    if not 4 <= len(lesson.test) <= 6:
        report.warnings.append(f"{len(lesson.test)} test questions (want 5)")
    elif {question.step for question in lesson.test} != {1, 2, 3}:
        report.errors.append("the test must cover all three steps")
    for i, question in enumerate(lesson.test, start=1):
        notes = report.about(f"test {i}")
        check_question(question, notes)
        choices = question.choices
        texts = [question.prompt, *(c.text for c in choices), *(c.reply for c in choices)]
        check_wording(texts, notes, allowed_abbreviations=allowed_abbreviations)
        for text in texts:
            if match := _REMOVED_YOUTUBE_OR_EXTRA_RE.search(text):
                notes.error(f"references removed video clip or extra: “{match.group(0).strip()}”")
        asked = key_words(question.prompt)
        if overlap(asked, key_words(lesson.steps[question.step - 1].question.prompt)) > 0.5:
            notes.warn("too close to the question already asked in the lesson")


def _check_places(lesson: StepLesson, report: Report) -> None:
    """The right answer has to move around, or a learner can pick it without reading."""
    questions = [*(step.question for step in lesson.steps), *lesson.test]
    places = {right_place(question) for question in questions}
    if len(questions) > 4 and len(places) == 1:
        report.errors.append(f"the right answer is always choice {places.pop()}: put it in a different place each time")
