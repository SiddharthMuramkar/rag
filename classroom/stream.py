"""Streams one tutor reply as small events: `ack`, `status`, `delta` as words arrive, then `final` or `error`."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Mapping
from datetime import datetime
from typing import Literal, Protocol

from agent.ports import ModelExecutionError, ModelPort, ModelRunResult
from classroom.admission import abandon_claim, finish_claim, poll_claim
from classroom.asking import PreparedAsk
from classroom.deps import ClassroomDeps
from classroom.inflight import _TASKS, _WRITING
from classroom.inflight import InFlightReply as _Reply
from classroom.inflight import WritingKey as _WritingKey
from classroom.inflight import format_sse as _event
from classroom.models import AckFrame, ClassroomTurn, DeltaFrame, ErrorFrame, FinalFrame, StatusFrame, TutorAnswer
from classroom.passages import Passage
from classroom.stream_runner import load_model as load_model
from classroom.stream_runner import run_tutor_stream
from persistence.db import Database

_LOGGER = logging.getLogger(__name__)
SEARCH_PATIENCE_S, SLOW_AFTER_S, POLL_INTERVAL_S = 2.5, 6.0, 0.2
DEADLINE_S: Mapping[str, float] = {"tutor": 40.0, "tutor_deep": 90.0}
POLL_TIMEOUT_S: Mapping[str, float] = {"tutor": 45.0, "tutor_deep": 95.0}

THINKING = "Thinking…"
THINKING_HARD = "Thinking this through…"
STILL_THINKING = "Still thinking. This one's worth getting right."
UNAVAILABLE = "I can't reach the tutor right now. Your lesson still works."
TOO_SLOW = "That took too long, so I stopped. Your lesson still works."


class TutorDesk(Protocol):
    """Where questions are asked and replies are kept: the classroom, or the practice labs."""

    model_port: ModelPort
    db: Database

    def now(self) -> datetime: ...
    def search(self, ask: PreparedAsk, question: str) -> list[Passage]: ...
    def tutor_deps(self, ask: PreparedAsk, passages: list[Passage]) -> ClassroomDeps: ...
    def finalize_ask(
        self, ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None
    ) -> ClassroomTurn: ...


def _ack(step: int, kind: str, question: str, cid: str) -> AckFrame:
    return AckFrame.model_validate({"step": step, "kind": kind, "question": question, "client_turn_id": cid})


_ErrCode = Literal["tutor_unavailable", "tutor_slow", "asked_a_lot"]


def _err(reply: _Reply, code: _ErrCode, message: str, simpler: str) -> None:
    reply.send("error", ErrorFrame(code=code, message=message, simpler=simpler))


async def replay_turn(turn: ClassroomTurn, client_turn_id: str) -> AsyncIterator[str]:
    """A question that already has its answer: no waiting and no second model call."""
    yield _event("ack", _ack(turn.step, turn.kind, turn.question, client_turn_id))
    yield _event("final", FinalFrame(turn=turn))


def start_reply(desk: TutorDesk, ask: PreparedAsk) -> _Reply:
    """Return the in-flight reply for this turn, starting the background writer once."""
    scope = ask.stream_scope or f"lesson:{ask.session_id}"
    key: _WritingKey = (asyncio.get_running_loop(), ask.user_id, scope, ask.request.client_turn_id)
    if (reply := _WRITING.get(key)) is None:
        reply = _WRITING[key] = _Reply()
        task = asyncio.create_task(_write(desk, ask, reply, key))
        _TASKS.add(task)
        task.add_done_callback(_TASKS.discard)
    return reply


async def stream_reply(desk: TutorDesk, ask: PreparedAsk) -> AsyncIterator[str]:
    """Answer a question, one event at a time. Sending the same question twice at once gives one reply, twice."""
    async for frame in start_reply(desk, ask).read():
        yield frame


async def _settle_claim(desk: TutorDesk, ask: PreparedAsk, turn: ClassroomTurn | None) -> None:
    if ask.claim_owner is None:
        return
    try:
        if turn is not None:
            await asyncio.to_thread(finish_claim, desk.db, ask, turn, now=desk.now())
        else:
            await asyncio.to_thread(abandon_claim, desk.db, ask, now=desk.now())
    except Exception:
        _LOGGER.exception("TUTOR_CLAIM_%s_FAILED: session=%s", "COMPLETE" if turn else "RELEASE", ask.session_id)


async def _wait_for_claim(desk: TutorDesk, ask: PreparedAsk, reply: _Reply, call_site: str) -> None:
    """Wait for another worker holding this turn's DB claim to finish, then stream the resulting turn or error."""
    simpler = ask.facts.step.simpler
    reply.send("status", StatusFrame(message=THINKING_HARD if call_site == "tutor_deep" else THINKING))
    slow = asyncio.get_running_loop().call_later(
        SLOW_AFTER_S, lambda: reply.send("status", StatusFrame(message=STILL_THINKING))
    )
    try:
        async with asyncio.timeout(POLL_TIMEOUT_S[call_site]):
            while True:
                state, turn = await asyncio.to_thread(poll_claim, desk.db, ask, now=desk.now())
                if state == "completed" and turn is not None:
                    reply.send("final", FinalFrame(turn=turn))
                    return
                if state in ("missing", "expired"):
                    _err(reply, "tutor_unavailable", UNAVAILABLE, simpler)
                    return
                await asyncio.sleep(POLL_INTERVAL_S)
    except TimeoutError:
        _LOGGER.warning("CLASSROOM_CLAIM_WAIT_SLOW: call_site=%s session=%s", call_site, ask.session_id)
        _err(reply, "tutor_slow", TOO_SLOW, simpler)
    except Exception:
        _LOGGER.exception("CLASSROOM_CLAIM_WAIT_FAILED: session=%s", ask.session_id)
        _err(reply, "tutor_unavailable", UNAVAILABLE, simpler)
    finally:
        slow.cancel()


async def _write(desk: TutorDesk, ask: PreparedAsk, reply: _Reply, key: _WritingKey) -> None:
    """Write one reply from start to finish. Whatever goes wrong, the last event is something the learner can use."""
    facts, req, call_site = ask.facts, ask.request, ask.facts.route.call_site
    simpler = facts.step.simpler
    reply.send("ack", _ack(req.step, req.kind, facts.message, req.client_turn_id))
    settled = False
    slow: asyncio.TimerHandle | None = None
    try:
        if ask.refusal is not None:
            _LOGGER.warning("CLASSROOM_ASKED_A_LOT: session=%s", ask.session_id)
            _err(reply, "asked_a_lot", ask.refusal, simpler)
            settled = True
            return
        if ask.joined_inflight:
            await _wait_for_claim(desk, ask, reply, call_site)
            settled = True
            return
        if ask.fixed_reply is not None:
            answer, passages, call_id = TutorAnswer(say=list(ask.fixed_reply)), {}, None
        else:
            reply.send("status", StatusFrame(message=THINKING_HARD if call_site == "tutor_deep" else THINKING))
            slow = asyncio.get_running_loop().call_later(
                SLOW_AFTER_S, lambda: reply.send("status", StatusFrame(message=STILL_THINKING))
            )
            async with asyncio.timeout(DEADLINE_S[call_site]):
                deps = desk.tutor_deps(ask, await _find_passages(desk, ask))
                result = await _run_tutor(desk, ask, deps, reply, slow)
            answer, passages, call_id = result.output, deps.passages, result.call_record.call_id
        turn = await asyncio.to_thread(desk.finalize_ask, ask, answer, passages, model_call_id=call_id)
        await _settle_claim(desk, ask, turn)
        settled = True
        reply.send("final", FinalFrame(turn=turn))
    except TimeoutError:
        _LOGGER.warning("CLASSROOM_REPLY_TOO_SLOW: call_site=%s session=%s", call_site, ask.session_id)
        await _settle_claim(desk, ask, None)
        settled = True
        _err(reply, "tutor_slow", TOO_SLOW, simpler)
    except Exception as exc:
        if isinstance(exc, ModelExecutionError):
            _LOGGER.warning("CLASSROOM_REPLY_FAILED: call_id=%s session=%s", exc.call_record.call_id, ask.session_id)
        else:
            _LOGGER.exception("CLASSROOM_REPLY_FAILED: session=%s", ask.session_id)
        await _settle_claim(desk, ask, None)
        settled = True
        _err(reply, "tutor_unavailable", UNAVAILABLE, simpler)
    finally:
        if slow is not None:
            slow.cancel()
        if not settled:
            await _settle_claim(desk, ask, None)
        reply.end()
        _WRITING.pop(key, None)


async def _find_passages(desk: TutorDesk, ask: PreparedAsk) -> list[Passage]:
    """Search the lectures, but not for long: a reply without a quote beats a learner left waiting."""
    if not ask.wants_passages:
        return []
    try:
        return await asyncio.wait_for(asyncio.to_thread(desk.search, ask, ask.request.message), SEARCH_PATIENCE_S)
    except TimeoutError:
        _LOGGER.warning("CLASSROOM_SEARCH_SLOW: answering without passages for session=%s", ask.session_id)
        return []


async def _run_tutor(
    desk: TutorDesk, ask: PreparedAsk, deps: ClassroomDeps, reply: _Reply, slow: asyncio.TimerHandle
) -> ModelRunResult[TutorAnswer]:
    """Run the selected tutor agent and forward status/delta/reset frames as they arrive."""
    result: ModelRunResult[TutorAnswer] | None = None
    stream = run_tutor_stream(
        desk.model_port,
        deps,
        deps.facts,
        session_id=ask.session_id,
        message_history=ask.history,
        breakdown_instructions=ask.breakdown_instructions,
    )
    async for ev in stream:
        if ev.result is not None:
            result = ev.result
        elif ev.kind == "delta" and isinstance(ev.frame, DeltaFrame):
            if ev.frame.say:
                slow.cancel()
            reply.send("delta", ev.frame)
        elif ev.kind == "status" and isinstance(ev.frame, StatusFrame):
            reply.send("status", ev.frame)
    if result is None:
        raise RuntimeError("The tutor stopped without finishing its reply.")
    return result
