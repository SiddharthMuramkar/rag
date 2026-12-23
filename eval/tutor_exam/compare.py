"""Whether the tutor got better or worse since the last exam, judged only on the replies that both exams have."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from eval.tutor_exam.fingerprint import JUDGE, what_changed
from eval.tutor_exam.replies import Graded
from eval.tutor_exam.verdict import Result, has, is_plain

NOTICEABLE = 0.1  # two exams of the same tutor differ by about half of this
A_LOT = 1.0  # a single reply has to move this far before it's worth a look


class Moved(BaseModel):
    """One reply whose marks went up or down a lot."""

    model_config = ConfigDict(extra="forbid")

    key: str
    asked: str
    before: float
    now: float


class Change(BaseModel):
    """This exam next to the one before it."""

    model_config = ConfigDict(extra="forbid")

    since: datetime
    verdict: Literal["better", "worse", "about the same"]
    replies: int
    average_before: float
    average_now: float
    untrue_before: int
    untrue_now: int
    plain_before: float
    plain_now: float
    changed: list[str]
    worse: list[Moved]
    better: list[Moved]

    @property
    def judge_changed(self) -> bool:
        return JUDGE in self.changed


def compare(now: Result, earlier: Sequence[Result]) -> Change | None:
    """This exam against the latest earlier one it shares scored replies with."""
    for before in reversed(earlier):
        pairs = _pairs(before, now)
        if pairs:
            return _change(before, now, pairs)
    return None


def _pairs(before: Result, now: Result) -> list[tuple[Graded, Graded]]:
    old = before.by_key
    return [
        (old[one.reply.key], one)
        for one in now.graded
        if one.reply.key in old
        and one.marks
        and (was := old[one.reply.key]).marks
        and was.reply.asked == one.reply.asked
    ]


def _change(before: Result, now: Result, pairs: Sequence[tuple[Graded, Graded]]) -> Change:
    old, new = [pair[0] for pair in pairs], [pair[1] for pair in pairs]
    average_before, average_now = _average(old), _average(new)
    untrue_before, untrue_now = _count_untrue(old), _count_untrue(new)
    moved = [
        Moved(key=a.reply.key, asked=a.reply.asked, before=a.marks.average, now=b.marks.average)
        for a, b in pairs
        if a.marks and b.marks and abs(a.marks.average - b.marks.average) >= A_LOT
    ]
    moved.sort(key=lambda one: one.now - one.before)
    gained = average_now - average_before
    verdict: Literal["better", "worse", "about the same"] = "about the same"
    if untrue_now != untrue_before:
        verdict = "better" if untrue_now < untrue_before else "worse"
    elif abs(gained) >= NOTICEABLE:
        verdict = "better" if gained > 0 else "worse"
    return Change(
        since=before.finished_at,
        verdict=verdict,
        replies=len(pairs),
        average_before=average_before,
        average_now=average_now,
        untrue_before=untrue_before,
        untrue_now=untrue_now,
        plain_before=sum(map(is_plain, old)) / len(old),
        plain_now=sum(map(is_plain, new)) / len(new),
        changed=what_changed(before.start.fingerprint, now.start.fingerprint),
        worse=[one for one in moved if one.now < one.before],
        better=[one for one in reversed(moved) if one.now > one.before],
    )


def _average(graded: Sequence[Graded]) -> float:
    return sum(one.marks.average for one in graded if one.marks) / len(graded)


def _count_untrue(graded: Sequence[Graded]) -> int:
    return sum(has(one, "untrue") for one in graded)
