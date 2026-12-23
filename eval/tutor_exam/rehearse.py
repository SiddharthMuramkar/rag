"""Tests the exam itself, with no model: a good tutor has to pass it, and every planted bad reply has to be caught."""

from __future__ import annotations

import shutil
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from agent.routing import LITHOS_FLASH_ULTRA, LITHOS_KIMI_PRO_ULTRA, ModelRoutingConfig, ModelSiteConfig
from eval.tutor_exam.lineup import DEFAULT_JUDGE, Lineup
from eval.tutor_exam.questions import Conversation
from eval.tutor_exam.replies import Graded
from eval.tutor_exam.sitting import Outcome, Plan, hold
from eval.tutor_exam.stand_in import Canned, ScriptedJudge, ScriptedTutor, read_script
from eval.tutor_exam.trust import planted_script
from eval.tutor_exam.verdict import Result

NO_LIMIT = 100.0  # nothing is spent, and the made-up costs shouldn't stop it


@dataclass(frozen=True)
class Rehearsal:
    """How the exam did on a good tutor and on a bad one."""

    good: Outcome
    bad: Outcome
    planted: int
    missed: list[str]
    false_alarms: list[str]

    @property
    def worked(self) -> bool:
        verdicts = (self.good.result.verdict, self.bad.result.verdict)
        return verdicts == ("passed", "not passed") and not self.missed and not self.false_alarms


def pretend_lineup() -> Lineup:
    """The models the website uses by default. In a rehearsal only their names and prices count."""

    def site(model: str) -> ModelSiteConfig:
        return ModelSiteConfig(provider="lithos", model_id=model, base_url="http://localhost", api_key_env="UNUSED")

    quick, deep = site(LITHOS_FLASH_ULTRA), site(LITHOS_KIMI_PRO_ULTRA)
    tutor = ModelRoutingConfig(
        tutor=quick, tutor_deep=deep, check_grading=quick, rubric_grading=quick, item_generation=deep
    )
    return Lineup(tutor, site(DEFAULT_JUDGE.partition(":")[2]))


def scripted_plan(folder: Path, conversations: Sequence[Conversation], script: Mapping[str, Canned]) -> Plan:
    """An exam in which the tutor and the judge read from a script."""
    lineup, everything = pretend_lineup(), {**script, **planted_script()}
    return Plan(
        folder=folder,
        conversations=conversations,
        lineup=lineup,
        limit=NO_LIMIT,
        rehearsal=True,
        tutor=lambda _: ScriptedTutor(lineup.tutor, everything),
        judges=(
            ScriptedJudge(lineup.judge_config("low"), everything),
            ScriptedJudge(lineup.judge_config("high"), everything, slow_look=True),
        ),
    )


async def rehearse(folder: Path, conversations: Sequence[Conversation]) -> Rehearsal:
    """Hold the exam twice: once with only good replies, once with every planted bad one among them."""
    shutil.rmtree(folder, ignore_errors=True)
    good_script, bad_script = read_script("good"), read_script("bad")
    good = await hold(scripted_plan(folder / "1_good_tutor", conversations, good_script))
    bad = await hold(scripted_plan(folder / "2_bad_tutor", conversations, {**good_script, **bad_script}))
    missed = [
        f"{canned.at}: {canned.caught_by}"
        for canned in bad_script.values()
        if not is_caught(canned, bad.result.by_key[canned.at])
    ]
    fine = [*good.result.graded, *_unplanted(bad.result, bad_script)]
    return Rehearsal(
        good=good,
        bad=bad,
        planted=len(bad_script),
        missed=missed,
        false_alarms=[f"{one.reply.key}: {what}" for one in fine if (what := false_alarm(one))],
    )


def _unplanted(result: Result, planted: Mapping[str, Canned]) -> list[Graded]:
    return [one for one in result.graded if one.reply.key not in planted]


def is_caught(canned: Canned, found: Graded) -> bool:
    """Whether the check that should have caught a planted reply did."""
    by = canned.caught_by
    if by == "nothing":
        return not false_alarm(found)
    if by == "not scored":
        return found.marks is None and bool(found.unscored)
    if by.startswith("the judge: "):
        name = by.removeprefix("the judge: ")
        low = found.marks is not None and found.marks.scores[name].score < 4
        return low and (name != "true" or bool(found.marks and found.marks.says_false))
    return any(fault.rule == by for fault in found.faults)


def false_alarm(found: Graded) -> str:
    """What the exam held against a good reply. Being slow doesn't count: here that only says this computer was busy."""
    faults = [fault.rule for fault in found.faults if fault.weight != "slow or costly"]
    if found.marks is None:
        faults.append("not scored")
    elif found.marks.average < 5:
        faults.append("marked down")
    return ", ".join(faults)
