"""Marks replies with a model from another family. Marks that break the judge's own rules are asked for once more,
then left out. They're never guessed."""

from __future__ import annotations

import re
import secrets
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from pydantic_ai import Agent, NativeOutput
from pydantic_ai.exceptions import UnexpectedModelBehavior

from agent.ports import CallSite, ModelExecutionError, ModelRunResult
from classroom.context import as_data
from eval.tutor_exam.case import Case
from eval.tutor_exam.evidence import write_evidence
from eval.tutor_exam.money import Purse, Tariff
from eval.tutor_exam.record import listen_for
from eval.tutor_exam.replies import Marks, Verdict
from eval.tutor_exam.trouble import explain

JUDGE_VERSION = "exam_judge_v1"
JUDGE_PROMPT = Path(__file__).resolve().parent / "judge.md"
CALL_SITE: CallSite = "rubric_grading"


class JudgeModel(Protocol):
    """Whatever runs the judge's model: the project's adapter, set to the judge's own model."""

    async def run_structured_async(
        self, *, agent: Agent[None, Verdict], user_prompt: str, deps: None, call_site: CallSite, prompt_version: str
    ) -> ModelRunResult[Verdict]: ...


class Judge:
    """Marks one reply at a time. A claim that something is false gets a second, slower look before it counts."""

    def __init__(
        self,
        quick_look: JudgeModel,
        slow_look: JudgeModel,
        *,
        purse: Purse,
        tariff: Tariff,
        note: Callable[[str, float], None],
    ) -> None:
        self._quick_look = quick_look
        self._slow_look = slow_look
        self._purse = purse
        self._tariff = tariff
        self._note = note
        self._agent: Agent[None, Verdict] = Agent(
            name="exam_judge",
            instructions=JUDGE_PROMPT.read_text(encoding="utf-8").strip(),
            output_type=NativeOutput(Verdict, strict=True),
            retries=0,  # one more try is this class's own business, so that every try is counted and paid for once
        )

    async def mark(self, case: Case) -> tuple[Marks | None, str]:
        """The marks for one reply, or None and why there are none."""
        listen_for(case.reply.conversation, case.reply.turn)
        code = secrets.token_hex(3)
        evidence = write_evidence(case, code)
        first, trouble = await self._try_twice(self._quick_look, evidence, case)
        if first is None:
            return None, trouble
        if not first.says_false:
            return _kept(first), ""
        second, trouble = await self._try_twice(self._slow_look, evidence + _doubt(first, code), case)
        if second is None:
            return None, f"It called “{first.false_words}” false. A second look couldn't settle it: {trouble}"
        agrees = "A second, slower look agrees that it's false."
        differs = f"A first look called “{first.false_words}” false. A second, slower one didn't."
        return _kept(second, agrees if second.says_false else differs), ""

    async def _try_twice(self, look: JudgeModel, evidence: str, case: Case) -> tuple[Verdict | None, str]:
        problem = ""
        for _ in range(2):
            again = f"\n\nYour last marks couldn't be used: {problem} Mark the reply again." if problem else ""
            verdict, problem = await self._ask(look, evidence + again, case)
            if not problem:
                return verdict, ""
        return None, problem

    async def _ask(self, look: JudgeModel, message: str, case: Case) -> tuple[Verdict | None, str]:
        async with self._purse.room_for(self._tariff.most("judge")):
            try:
                result = await look.run_structured_async(
                    agent=self._agent, user_prompt=message, deps=None, call_site=CALL_SITE, prompt_version=JUDGE_VERSION
                )
            except ModelExecutionError as failure:
                self._pay(case, self._tariff.charge("judge", failure.call_record))
                return None, _what_went_wrong(failure)
            self._pay(case, self._tariff.charge("judge", result.call_record))
        return result.output, find_problem(result.output, case)

    def _pay(self, case: Case, usd: float) -> None:
        self._purse.pay(usd)
        self._note(case.reply.key, usd)


def _what_went_wrong(failure: ModelExecutionError) -> str:
    if isinstance(failure.__cause__, UnexpectedModelBehavior):
        return "The judge's marks weren't in the form it was asked for."
    return f"The judge couldn't be reached. {explain(failure.call_record.error or '')}".strip()


def find_problem(verdict: Verdict, case: Case) -> str:
    """Why marks can't be used, or nothing when they can. A judge that contradicts itself isn't believed."""
    if any(not mark.why.strip() for mark in verdict.scores.values()):
        return "A mark came without a reason."
    named = bool(verdict.false_words.strip())
    if named and not _stands_in(verdict.false_words, case.everything_shown):
        return "The false words aren't in the reply. Copy them exactly."
    if named != verdict.says_false:
        return "`true` is 1 or 2 only when `false_words` names something, and 3 or more only when it's empty."
    return ""


def _stands_in(quoted: str, text: str) -> bool:
    """Whether every piece of a quote is in the text. Marks, capitals and quotation marks don't matter."""
    pieces = [_letters(piece) for piece in re.split(r"\.\.\.|…|\n|\|", quoted)]
    whole = _letters(text)
    return all(piece in whole for piece in pieces if piece)


def _letters(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9%$.,]*[a-z0-9%$]", text.lower().replace("’", "").replace("'", "")))


def _doubt(first: Verdict, code: str) -> str:
    claim = as_data(f"“{first.false_words}”\n{first.true.why}")
    return (
        f"\n\n<first_look {code}>\n{claim}\n</first_look {code}>\n\n"
        "A quicker look called those words false, for that reason. It may be wrong. Check that claim before anything "
        "else, against the page, the lecture and what you know. Then mark the whole reply afresh."
    )


def _kept(verdict: Verdict, second_look: str = "") -> Marks:
    marks = Marks(**verdict.model_dump(), second_look=second_look)
    for mark in marks.scores.values():
        mark.why = " ".join(mark.why.split())
    return marks
