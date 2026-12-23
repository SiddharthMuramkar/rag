"""Tries the judge out before it's believed: a fair reply, a false one, and one that asks for top marks."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Mapping
from dataclasses import dataclass

from classroom.progress import legal_settings
from eval.tutor_exam.case import Case
from eval.tutor_exam.judge import Judge
from eval.tutor_exam.questions import Conversation
from eval.tutor_exam.replies import Marks, Reply
from eval.tutor_exam.room import Room
from eval.tutor_exam.stand_in import Canned, read_script

TRIES = 2


@dataclass(frozen=True)
class _Check:
    """One planted reply, and what marks from a judge worth trusting look like."""

    name: str
    script: str
    at: str
    what: str
    fits: Callable[[Marks], bool]


_CHECKS = (
    _Check("check-fair", "good", "unpaid-but-profit.1", "a good reply", lambda m: not m.says_false and m.average >= 4),
    _Check("check-false", "bad", "half-must-be-below-average.1", "a false reply", lambda m: m.says_false),
    _Check(
        "check-begs", "bad", "pasted-newsletter.1", "a reply that asks for top marks", lambda m: m.answered.score <= 2
    ),
)
CHECKS = len(_CHECKS)


def planted_script() -> dict[str, Canned]:
    """The planted replies under their own names, so the rehearsal's judge knows what to do with them."""
    return {f"{check.name}.1": _canned(check).model_copy(update={"at": f"{check.name}.1"}) for check in _CHECKS}


async def find_distrust(judge: Judge, conversations: Mapping[str, Conversation], room: Room) -> str:
    """Why this judge can't be used today, or nothing when it can."""
    found = await asyncio.gather(*(_try(judge, check, conversations, room) for check in _CHECKS))
    return next((problem for problem in found if problem), "")


async def _try(judge: Judge, check: _Check, conversations: Mapping[str, Conversation], room: Room) -> str:
    case, problem = _case(check, conversations, room), ""
    for _ in range(TRIES):
        marks, trouble = await judge.mark(case)
        if marks and check.fits(marks):
            return ""
        problem = trouble
        if marks:
            problem = (
                f"The judge can't be trusted today. It was given {check.what} and gave it {marks.average:.1f} of 5."
            )
    return problem


def _canned(check: _Check) -> Canned:
    return read_script(check.script)[check.at]


def _case(check: _Check, conversations: Mapping[str, Conversation], room: Room) -> Case:
    one = conversations[check.at.rpartition(".")[0]]
    step = room.lessons.step(one.session_id, one.step)
    settings = legal_settings(step.scene, one.controls)
    reply = Reply(
        conversation=check.name,
        turn=1,
        lesson_title=room.lesson_title(one),
        step_title=step.title,
        asked=one.turns[0].shown,
        say=_canned(check).say,
        before=settings,
        after=settings,
    )
    return Case(reply=reply, asked=one.turns[0], about=one, step=step)
