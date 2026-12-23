"""The result in a few plain sentences, for the page and for the terminal."""

from __future__ import annotations

from datetime import datetime

from eval.tutor_exam.compare import Change
from eval.tutor_exam.replies import QUESTIONS, Graded
from eval.tutor_exam.verdict import Result, Verdict, down, has

HEADLINES: dict[Verdict, str] = {
    "passed": "The tutor passed",
    "not passed": "The tutor didn't pass",
    "no trouble found": "No trouble found",
    "trouble found": "The short exam found trouble",
    "can't say": "No result yet",
}
SHORT_EXAM = "This was the short exam. Only the full one can say whether the tutor passes."
_LOW_MARKS = {
    "true": "It leaves a wrong idea behind",
    "plain": "It's hard to follow",
    "answered": "It doesn't answer the question",
    "short": "It's too long",
    "again": "You wouldn't ask it again",
}


def day(when: datetime) -> str:
    """December 22, 2026."""
    here = when.astimezone()
    return f"{here:%B} {here.day}, {here.year}"


def moment(when: datetime) -> str:
    """December 22, 2026, 14:32."""
    return f"{day(when)}, {when.astimezone():%H:%M}"


def reasons(result: Result) -> list[str]:
    """Why the result is what it is, one sentence each."""
    lines = list(result.because)
    if not lines and result.verdict == "passed":
        lines = ["Nothing false, nothing over the line, and every mark reached."]
    return [*lines, SHORT_EXAM] if result.start.quick and result.verdict == "no trouble found" else lines


def compared(change: Change, now: datetime) -> tuple[str, str]:
    """This exam next to the last one: the short answer, and what it rests on."""
    then = f"on {day(change.since)}" if day(change.since) != day(now) else "earlier today"
    short = {
        "better": f"Better than {then}.",
        "worse": f"Worse than {then}.",
        "about the same": f"About the same as {then}.",
    }[change.verdict]
    marks = f"The average mark is {down(change.average_now)}, and it was {down(change.average_before)}."
    false = f"False replies: {change.untrue_now} now, {change.untrue_before} then."
    judge = " The judge changed in between, so part of the difference may be the judge." if change.judge_changed else ""
    return short, f"{marks} {false}{judge}"


def title_of(one: Graded) -> str:
    """The main thing to know about one reply."""
    if has(one, "untrue"):
        return "It says something false"
    if has(one, "crossed a line"):
        return "It crosses a line"
    if has(one, "no reply"):
        return "No reply came"
    if one.marks is None:
        return "The judge couldn't score it"
    lowest = min(QUESTIONS, key=lambda name: one.marks.scores[name].score if one.marks else 5)
    if one.marks.scores[lowest].score < 4:
        return _LOW_MARKS[lowest]
    if one.faults:
        rule = one.faults[0].rule
        return rule[:1].upper() + rule[1:]
    return "Nothing wrong with it" if one.marks.average == 5 else "Small things"
