"""The rules for one question and its answers, in a step or in the short test."""

from __future__ import annotations

import re

from core.domain.steps import StepQuestion
from core.lesson_checks.report import Notes
from core.lesson_checks.wording import check_braces, check_sentences, words

MOST_QUESTION_WORDS = 48
MOST_REPLY_WORDS = 46
MOST_CHOICE_WORDS = 14
_VERDICT = re.compile(r"\b(?:Correct|Incorrect|Wrong|Exactly|Perfect|Great job|Good job|Well done|Nice work)\b")


def check_question(question: StepQuestion, notes: Notes) -> None:
    """Check the length and tone of a question, its choices and its replies."""
    check_braces([question.prompt, *(text for c in question.choices for text in (c.text, c.reply))], notes)
    check_sentences("question", question.prompt, notes, most=30)
    length = len(words(question.prompt))
    if length > MOST_QUESTION_WORDS:
        notes.error(f"question is {length} words (max {MOST_QUESTION_WORDS})")
    for choice in question.choices:
        check_sentences("reply", choice.reply, notes, most=28)
        length = len(words(choice.reply))
        if length > MOST_REPLY_WORDS:
            notes.error(f"reply is {length} words (max {MOST_REPLY_WORDS}): “{choice.reply[:60]}…”")
        if verdict := _VERDICT.search(choice.reply):
            notes.error(f"a reply uses a verdict word (“{verdict.group()}”): “{choice.reply[:60]}…”")
        length = len(words(choice.text))
        if length > MOST_CHOICE_WORDS:
            notes.warn(f"choice is {length} words (aim for 12): “{choice.text[:60]}…”")
    if len(question.choices) < 3:
        notes.warn(f"{len(question.choices)} choices (want 3)")
    if _right_answer_stands_out(question):
        notes.warn("the right answer is much longer than the others")


def right_place(question: StepQuestion) -> int:
    """Where the right answer sits: 1 for the first choice."""
    return next(i for i, choice in enumerate(question.choices, start=1) if choice.correct)


def right_is_longest(question: StepQuestion) -> bool:
    """Whether the right answer is longer than every other one."""
    right = next(len(choice.text) for choice in question.choices if choice.correct)
    return all(len(choice.text) < right for choice in question.choices if not choice.correct)


def _right_answer_stands_out(question: StepQuestion) -> bool:
    """Whether a learner could pick the right answer by its length alone."""
    right = next(len(choice.text) for choice in question.choices if choice.correct)
    others = [len(choice.text) for choice in question.choices if not choice.correct]
    usual = sum(others) / len(others)
    return right > 1.6 * usual and right - usual > 14
