"""Streams one tutor reply as small events: `ack`, `status`, `delta` as words arrive, then `final` or `error`."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Mapping
from typing import Protocol

from pydantic import BaseModel

from agent.ports import ModelExecutionError, ModelPort, ModelRunResult, StreamingModelPort
from classroom.asking import PreparedAsk
from classroom.context import PROMPT_VERSION, build_turn_prompt
from classroom.models import AckFrame, ClassroomTurn, DeltaFrame, ErrorFrame, FinalFrame, StatusFrame, TutorAnswer
from classroom.passages import Passage
from classroom.tutor import ClassroomDeps, classroom_tutor

_LOGGER = logging.getLogger(__name__)

SEARCH_PATIENCE_S = 2.5
SLOW_AFTER_S = 6.0
DEADLINE_S: Mapping[str, float] = {"tutor": 40.0, "tutor_deep": 90.0}

THINKING = "Thinking…"
THINKING_HARD = "Thinking this through…"
STILL_THINKING = "Still thinking. This one's worth getting right."
UNAVAILABLE = "I can't reach the tutor right now. Your lesson still works."
TOO_SLOW = "That took too long, so I stopped. Your lesson still works."

_WritingKey = tuple[asyncio.AbstractEventLoop, str, str, str]


class TutorDesk(Protocol):
    """Where questions are asked and replies are kept: the classroom, or the practice labs."""

    model_port: ModelPort

    def search(self, ask: PreparedAsk, question: str) -> list[Passage]: ...

    def tutor_deps(self, ask: PreparedAsk, passages: list[Passage]) -> ClassroomDeps: ...

    def finalize_ask(
        self, ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None
    ) -> ClassroomTurn: ...


def _event(name: str, payload: BaseModel) -> str:
    """One Server-Sent Event."""
    return f"event: {name}\ndata: {json.dumps(payload.model_dump(mode='json'), separators=(',', ':'))}\n\n"


class _Reply:
    """A reply while it is being written. It keeps going if the page goes away, and a second request can join it."""

    def __init__(self) -> None:
        self._frames: list[str] = []
        self._ended = False
        self._news = asyncio.Event()

    def send(self, event: str, payload: BaseModel) -> None:
        self._frames.append(_event(event, payload))
        self._news.set()

    def end(self) -> None:
        self._ended = True
        self._news.set()

    async def read(self) -> AsyncIterator[str]:
        """Every event from the first one on, as it arrives. Any number of readers can do this at once."""
        read = 0
        while True:
            while read < len(self._frames):
                yield self._frames[read]
                read += 1
            if self._ended:
                return
            self._news.clear()
            await self._news.wait()


_WRITING: dict[_WritingKey, _Reply] = {}
_TASKS: set[asyncio.Task[None]] = set()  # asyncio only keeps weak references to running tasks


def _ack(step: int, kind: str, question: str, client_turn_id: str) -> AckFrame:
    return AckFrame.model_validate({"step": step, "kind": kind, "question": question, "client_turn_id": client_turn_id})


async def replay_turn(turn: ClassroomTurn, client_turn_id: str) -> AsyncIterator[str]:
    """A question that already has its answer: no waiting and no second model call."""
    yield _event("ack", _ack(turn.step, turn.kind, turn.question, client_turn_id))
    yield _event("final", FinalFrame(turn=turn))


async def stream_reply(desk: TutorDesk, ask: PreparedAsk) -> AsyncIterator[str]:
    """Answer a question, one event at a time. Sending the same question twice at once gives one reply, twice."""
    key: _WritingKey = (
        asyncio.get_running_loop(),
        ask.user_id,
        ask.session_id,
        ask.request.client_turn_id,
    )
    reply = _WRITING.get(key)
    if reply is None:
        reply = _WRITING[key] = _Reply()
        task = asyncio.create_task(_write(desk, ask, reply, key))
        _TASKS.add(task)
        task.add_done_callback(_TASKS.discard)
    async for frame in reply.read():
        yield frame


async def _write(desk: TutorDesk, ask: PreparedAsk, reply: _Reply, key: _WritingKey) -> None:
    """Write one reply from start to finish. Whatever goes wrong, the last event is something the learner can use."""
    facts, request = ask.facts, ask.request
    call_site = facts.route.call_site
    reply.send("ack", _ack(request.step, request.kind, facts.message, request.client_turn_id))
    if ask.refusal is not None:
        _LOGGER.warning("CLASSROOM_ASKED_A_LOT: session=%s", ask.session_id)
        reply.send("error", ErrorFrame(code="asked_a_lot", message=ask.refusal, simpler=facts.step.simpler))
        reply.end()
        _WRITING.pop(key, None)
        return
    reply.send("status", StatusFrame(message=THINKING_HARD if call_site == "tutor_deep" else THINKING))
    slow = asyncio.get_running_loop().call_later(
        SLOW_AFTER_S, lambda: reply.send("status", StatusFrame(message=STILL_THINKING))
    )
    try:
        async with asyncio.timeout(DEADLINE_S[call_site]):
            deps = desk.tutor_deps(ask, await _find_passages(desk, ask))
            result = await _run_tutor(desk, ask, deps, reply, slow)
        turn = await asyncio.to_thread(
            desk.finalize_ask, ask, result.output, deps.passages, model_call_id=result.call_record.call_id
        )
        reply.send("final", FinalFrame(turn=turn))
    except TimeoutError:
        _LOGGER.warning("CLASSROOM_REPLY_TOO_SLOW: call_site=%s session=%s", call_site, ask.session_id)
        reply.send("error", ErrorFrame(code="tutor_slow", message=TOO_SLOW, simpler=facts.step.simpler))
    except ModelExecutionError as exc:
        _LOGGER.warning("CLASSROOM_REPLY_FAILED: call_id=%s session=%s", exc.call_record.call_id, ask.session_id)
        reply.send("error", ErrorFrame(code="tutor_unavailable", message=UNAVAILABLE, simpler=facts.step.simpler))
    except Exception:
        _LOGGER.exception("CLASSROOM_REPLY_FAILED: session=%s", ask.session_id)
        reply.send("error", ErrorFrame(code="tutor_unavailable", message=UNAVAILABLE, simpler=facts.step.simpler))
    finally:
        slow.cancel()
        reply.end()
        _WRITING.pop(key, None)


def load_model(port: ModelPort) -> None:
    """Build the model adapter if nothing has used it yet. That imports the provider's library, which is slow."""
    resolve = getattr(port, "resolve", None)
    if callable(resolve):
        resolve()


async def _find_passages(desk: TutorDesk, ask: PreparedAsk) -> list[Passage]:
    """Search the lectures, but not for long: a reply without a quote beats a learner left waiting."""
    if not ask.wants_passages:
        return []
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(desk.search, ask, ask.request.message), timeout=SEARCH_PATIENCE_S
        )
    except TimeoutError:
        _LOGGER.warning("CLASSROOM_SEARCH_SLOW: answering without passages for session=%s", ask.session_id)
        return []


async def _run_tutor(
    desk: TutorDesk, ask: PreparedAsk, deps: ClassroomDeps, reply: _Reply, slow: asyncio.TimerHandle
) -> ModelRunResult[TutorAnswer]:
    """Run the tutor and pass its words on as they arrive."""
    port, call_site, prompt = desk.model_port, ask.facts.route.call_site, build_turn_prompt(deps.facts)
    await asyncio.to_thread(load_model, port)
    if not isinstance(port, StreamingModelPort):
        return await asyncio.to_thread(
            port.run_structured,
            agent=classroom_tutor,
            user_prompt=prompt,
            deps=deps,
            call_site=call_site,
            prompt_version=PROMPT_VERSION,
            session_id=ask.session_id,
            message_history=ask.history,
        )
    result: ModelRunResult[TutorAnswer] | None = None
    async for chunk in port.run_structured_stream(
        agent=classroom_tutor,
        user_prompt=prompt,
        deps=deps,
        call_site=call_site,
        prompt_version=PROMPT_VERSION,
        session_id=ask.session_id,
        message_history=ask.history,
    ):
        if chunk.result is not None:
            result = chunk.result
        elif chunk.kind == "delta" and chunk.output is not None:
            slow.cancel()
            reply.send("delta", DeltaFrame(say=chunk.output.say))
        elif chunk.status:
            reply.send("status", StatusFrame(message=chunk.status))
    if result is None:
        raise RuntimeError("The tutor stopped without finishing its reply.")
    return result
