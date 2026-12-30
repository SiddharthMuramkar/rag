"""Runs the exam: four conversations at a time, each one asked and marked, with everything written down as it happens."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Sequence

from classroom.progress import Settings, legal_settings
from eval.tutor_exam.case import Case, case_for
from eval.tutor_exam.journal import Journal, Marked
from eval.tutor_exam.judge import Judge
from eval.tutor_exam.money import LimitReached, Purse, Tariff
from eval.tutor_exam.moves import moves_made, settings_after
from eval.tutor_exam.questions import Conversation
from eval.tutor_exam.record import Call, RecordingPort
from eval.tutor_exam.replies import Marks, Reply
from eval.tutor_exam.room import Heard, Room
from eval.tutor_exam.trouble import explain

AT_ONCE = 4
TRIES = 2  # a question that gets no reply is asked once more, as a learner would
NOBODY_THERE = 4  # this many questions without a reply before the first one that gets one: the tutor can't be reached
LIMIT_REACHED = "It reached the spending limit."


class Exam:
    """One run through the conversations. Whatever is already in the journal is neither asked nor paid for again."""

    def __init__(
        self, room: Room, judge: Judge, journal: Journal, *, purse: Purse, tariff: Tariff, tell: Callable[[], None]
    ) -> None:
        self.stopped = ""
        self._room = room
        self._judge = judge
        self._journal = journal
        self._purse = purse
        self._tariff = tariff
        self._tell = tell
        self._written_now: set[str] = set()
        self._unanswered = 0
        self._last_error = ""
        self._answered = False
        room.listen(lambda port: RecordingPort(port, tariff=tariff, note=self._write_down))

    def stop(self, why: str) -> None:
        """Start nothing new. What is being written is still waited for, because it's paid for either way."""
        self.stopped = self.stopped or why

    async def run(self, conversations: Sequence[Conversation]) -> None:
        """Go through them all, or until something says stop."""
        waiting = iter(conversations)

        async def work() -> None:
            for one in waiting:
                try:
                    await self._ask_all(one)
                    await self._mark_all(one)
                except LimitReached:
                    self.stop(LIMIT_REACHED)
                if self.stopped:
                    return
                self._tell()

        await asyncio.gather(*(work() for _ in range(AT_ONCE)))

    async def _ask_all(self, one: Conversation) -> None:
        if all(self._journal.has_reply(f"{one.id}.{n}") for n in range(1, len(one.turns) + 1)):
            return
        scene = self._room.scene(one)
        settings = legal_settings(scene, one.controls)
        if not self._journal.has_reply(f"{one.id}.1"):
            await self._room.sit_down(one)
        active_breakdown_turn_id: str | None = None
        for number in range(1, len(one.turns) + 1):
            if self.stopped:
                return
            key = f"{one.id}.{number}"
            if not self._journal.has_reply(key):
                self._journal.write(
                    "reply",
                    await self._ask(one, number, settings, active_breakdown_turn_id=active_breakdown_turn_id),
                )
            reply = self._journal.replies[key]
            settings = reply.after
            if reply.breakdown is not None and reply.turn_id:
                active_breakdown_turn_id = reply.turn_id
            if reply.moves:
                await self._room.leave_controls_at(one, settings)

    async def _ask(
        self,
        one: Conversation,
        number: int,
        settings: Settings,
        *,
        active_breakdown_turn_id: str | None = None,
    ) -> Reply:
        key, tries = f"{one.id}.{number}", 0
        while True:
            tries += 1
            async with self._purse.room_for(self._tariff.most(one.speeds[number - 1])):
                heard = await self._room.ask(
                    one,
                    number,
                    one.turns[number - 1],
                    settings,
                    active_breakdown_turn_id=active_breakdown_turn_id,
                )
            if heard.turn is not None or tries == TRIES or self._nobody_is_there():
                break
        self._answered = self._answered or heard.turn is not None
        return self._as_reply(one, number, settings, heard, tries, timed=key in self._written_now)

    def _nobody_is_there(self) -> bool:
        """Stop early when no question gets a reply, instead of paying for the rest, which won't either."""
        self._unanswered += 1
        if not self._answered and self._unanswered >= NOBODY_THERE:
            self.stop(f"The tutor doesn't answer. {explain(self._last_error)}".strip())
        return bool(self.stopped)

    def _as_reply(
        self, one: Conversation, number: int, settings: Settings, heard: Heard, tries: int, *, timed: bool
    ) -> Reply:
        scene = self._room.scene(one)
        about = {
            "conversation": one.id,
            "turn": number,
            "lesson_title": self._room.lesson_title(one),
            "step_title": self._room.lessons.step(one.session_id, one.step).title,
            "asked": one.turns[number - 1].shown,
            "speed": one.speeds[number - 1],
            "tries": tries,
            "first_words_s": heard.first_words_s
            if timed
            else None,  # a saved reply comes back at once: no time to tell
            "finished_s": heard.finished_s if timed else None,
        }
        if heard.turn is None:
            return Reply.model_validate({**about, "before": settings, "after": settings, "trouble": heard.trouble})
        answer, after = heard.turn.answer, settings_after(scene, settings, heard.turn)
        brought = answer.picture and self._room.lessons.step(answer.picture.session_id, answer.picture.step).title
        return Reply.model_validate(
            {
                **about,
                "turn_id": heard.turn.turn_id,
                "say": answer.say,
                "before": settings,
                "after": after,
                "moves": moves_made(scene, settings, after, heard.turn),
                "brought": brought,
                "breakdown": answer.breakdown,
                "next_questions": answer.next_questions,
                "sources": [source.title for source in heard.turn.sources],
            }
        )

    async def _mark_all(self, one: Conversation) -> None:
        for number in range(1, len(one.turns) + 1):
            key = f"{one.id}.{number}"
            if self.stopped or key not in self._journal.replies:
                return
            if not self._journal.is_settled(key):
                marks, unscored = await self._judge_one(self._case(one, number))
                self._journal.write("marked", Marked(reply=key, marks=marks, unscored=unscored))

    async def _judge_one(self, case: Case) -> tuple[Marks | None, str]:
        if case.reply.trouble:
            return None, "There was no reply to mark."
        return await self._judge.mark(case)

    def _case(self, one: Conversation, number: int) -> Case:
        return case_for(one, number, self._journal.replies, self._room.lessons)

    def _write_down(self, call: Call) -> None:
        self._written_now.add(f"{call.conversation}.{call.turn}")
        self._last_error = call.error or ""
        self._purse.pay(call.usd)
        self._journal.write("call", call)
