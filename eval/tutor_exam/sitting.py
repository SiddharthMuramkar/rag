"""One exam from start to finish: open the classroom, try the judge out, run it, and leave a result and a page behind."""

from __future__ import annotations

import asyncio
import logging
import signal
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from eval.tutor_exam.compare import Change, compare
from eval.tutor_exam.exam import Exam
from eval.tutor_exam.fingerprint import take_fingerprint
from eval.tutor_exam.journal import Finished, Journal, JudgePaid, Start, Trusted
from eval.tutor_exam.judge import Judge, JudgeModel
from eval.tutor_exam.lineup import Lineup
from eval.tutor_exam.money import Prices, Purse, Tariff
from eval.tutor_exam.questions import Conversation, load_conversations
from eval.tutor_exam.report import REPORT_FILE, write_page
from eval.tutor_exam.room import Room
from eval.tutor_exam.start import CantStart
from eval.tutor_exam.trouble import name_the_key
from eval.tutor_exam.trust import find_distrust
from eval.tutor_exam.verdict import Result, earlier_results, save_result, work_out

STOPPED_BY_HAND = "You stopped it."
LOG_FILE = "log.txt"


@dataclass(frozen=True)
class Plan:
    """What to run, with whom, and for how much."""

    folder: Path
    conversations: Sequence[Conversation]
    lineup: Lineup
    limit: float
    quick: bool = False
    rehearsal: bool = False
    tutor: Callable[[Any], Any] | None = None  # puts a stand-in where the website's own model would be
    judges: tuple[JudgeModel, JudgeModel] | None = None


@dataclass(frozen=True)
class Outcome:
    """The result, how it compares, and the page to open."""

    result: Result
    change: Change | None
    page: Path


async def hold(
    plan: Plan, tell: Callable[[Journal], None] = lambda _: None, on_stop: Callable[[], None] = lambda: None
) -> Outcome:
    """Hold the exam, or carry on with one that was interrupted in the same folder. `tell` hears about every finished
    conversation, and `on_stop` about the first Ctrl-C."""
    plan.folder.mkdir(parents=True, exist_ok=True)
    with _log_to(plan.folder / LOG_FILE):
        return await _hold(plan, tell, on_stop)


async def _hold(plan: Plan, tell: Callable[[Journal], None], on_stop: Callable[[], None]) -> Outcome:
    journal = Journal(plan.folder)
    if journal.start is None:
        journal.write("start", _start_line(plan))
    tariff = Tariff(Prices.load(), plan.lineup.names)
    purse = Purse(plan.limit, journal.spent)
    room = await asyncio.to_thread(Room.open, journal.database)
    if plan.tutor:
        room.listen(plan.tutor)
    judge = _seat_the_judge(plan, purse, tariff, journal)
    await room.warm_up()
    if not journal.judge_trusted:
        everyone = {one.id: one for one in load_conversations()}
        if problem := await find_distrust(judge, everyone, room):
            problem = name_the_key(problem, plan.lineup.judge.api_key_env)
            raise CantStart(f"{problem} The tutor wasn't asked anything.")
        journal.write("trusted", Trusted(at=_now()))
    exam = Exam(room, judge, journal, purse=purse, tariff=tariff, tell=lambda: tell(journal))
    with _StopGently(exam, on_stop):
        await exam.run(plan.conversations)
    return _wrap_up(plan, journal, room, name_the_key(exam.stopped, plan.lineup.tutor.tutor.api_key_env))


def _start_line(plan: Plan) -> Start:
    names = plan.lineup.names
    return Start(
        at=_now(),
        fingerprint=take_fingerprint(plan.lineup, plan.conversations),
        conversations=[one.id for one in plan.conversations],
        quick=plan.quick,
        rehearsal=plan.rehearsal,
        models={"quick": names.quick, "deep": names.deep, "judge": names.judge},
    )


def _seat_the_judge(plan: Plan, purse: Purse, tariff: Tariff, journal: Journal) -> Judge:
    quick_look, slow_look = plan.judges or (
        PydanticAIModelAdapter(config=plan.lineup.judge_config("low")),
        PydanticAIModelAdapter(config=plan.lineup.judge_config("high")),
    )
    return Judge(
        quick_look,
        slow_look,
        purse=purse,
        tariff=tariff,
        note=lambda reply, usd: journal.write("judge", JudgePaid(reply=reply, usd=usd)),
    )


def _wrap_up(plan: Plan, journal: Journal, room: Room, stopped: str) -> Outcome:
    now = _now()
    result = work_out(journal, plan.conversations, room.lessons, stopped=stopped, now=now)
    earlier = earlier_results(plan.folder, before=now)
    change = None if stopped else compare(result, earlier)
    courses = {track.number: track.title for track in room.app.state.catalog.tracks}
    page = plan.folder / REPORT_FILE
    page.write_text(write_page(result, change, earlier, plan.conversations, courses), encoding="utf-8")
    save_result(plan.folder, result)
    if not stopped:
        journal.write("finished", Finished(at=now))
        for file in plan.folder.glob(f"{journal.database.name}*"):
            file.unlink()  # its conversations are all in the journal by now
    return Outcome(result, change, page)


def _now() -> datetime:
    return datetime.now(UTC)


@contextmanager
def _log_to(path: Path) -> Iterator[None]:
    """Keep the app's own warnings in the exam's folder, and off the screen."""
    root, handler = logging.getLogger(), logging.FileHandler(path, encoding="utf-8", delay=True)
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root.addHandler(handler)
    try:
        yield
    finally:
        root.removeHandler(handler)
        handler.close()


class _StopGently:
    """The first Ctrl-C lets the replies that are being written finish, because they're paid for. The second doesn't."""

    def __init__(self, exam: Exam, on_stop: Callable[[], None]) -> None:
        self._exam = exam
        self._on_stop = on_stop

    def __enter__(self) -> None:
        try:
            asyncio.get_running_loop().add_signal_handler(signal.SIGINT, self._stop)
        except (NotImplementedError, RuntimeError, ValueError):  # Windows, or not the main thread
            pass

    def _stop(self) -> None:
        self._exam.stop(STOPPED_BY_HAND)
        self.__exit__()
        self._on_stop()

    def __exit__(self, *_: object) -> None:
        try:
            asyncio.get_running_loop().remove_signal_handler(signal.SIGINT)
        except (NotImplementedError, RuntimeError, ValueError):
            pass
