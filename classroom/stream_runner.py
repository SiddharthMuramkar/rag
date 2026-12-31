"""Pure agent-selection and stream-adaptation runner (zero persistence and zero classroom.stream imports)."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Callable, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal

from agent.ports import ModelPort, ModelRunResult, StreamingModelPort
from classroom import context as ctx
from classroom.breakdown_tutor import breakdown_tutor
from classroom.deps import ClassroomDeps
from classroom.models import BreakdownTutorOutput, DeltaFrame, RoutineTutorOutput, StatusFrame, TutorAnswer
from classroom.tutor import classroom_tutor
from core.domain import SessionId

if TYPE_CHECKING:
    from pydantic_ai.messages import ModelMessage

REFINING_REPLY = "Refining the explanation…"
REFINING_BREAKDOWN = "Refining the breakdown widget…"
FrameCallback = Callable[[Literal["status", "delta"], StatusFrame | DeltaFrame], None]


@dataclass(frozen=True)
class StreamEvent:
    """One adapted frame or final validated TutorAnswer produced by `run_tutor_stream`."""

    kind: Literal["status", "delta", "final"]
    frame: StatusFrame | DeltaFrame | None = None
    result: ModelRunResult[TutorAnswer] | None = None


def load_model(port: ModelPort) -> None:
    """Build the model adapter if nothing has used it yet."""
    if callable(resolve := getattr(port, "resolve", None)):
        resolve()


def adapt_tutor_output(output: RoutineTutorOutput | BreakdownTutorOutput, deps: ClassroomDeps) -> TutorAnswer:
    """Adapt either split agent output type into the unified TutorAnswer wire/persistence model."""
    if isinstance(output, BreakdownTutorOutput):
        return TutorAnswer(
            say=output.say,
            breakdown=deps.validated_breakdown,
            next_questions=output.next_questions,
            cited_chunk_ids=output.cited_chunk_ids,
        )
    return TutorAnswer(
        moves=output.moves,
        say=output.say,
        picture=output.picture,
        next_questions=output.next_questions,
        cited_chunk_ids=output.cited_chunk_ids,
    )


def _wrap(raw: ModelRunResult[Any], deps: ClassroomDeps) -> ModelRunResult[TutorAnswer]:
    ans = adapt_tutor_output(raw.output, deps)
    return ModelRunResult(output=ans, call_record=raw.call_record, retry_count=raw.retry_count)


def _bd_instructions(current: str, explicit: str | None) -> str:
    if explicit is not None:
        return explicit
    routine = ctx.load_prompt()
    return ctx.load_breakdown_prompt() + current[len(routine) :] if current.startswith(routine) else current


def _emit(kind: Literal["status", "delta"], frame: StatusFrame | DeltaFrame, cb: FrameCallback | None) -> StreamEvent:
    if cb is not None:
        cb(kind, frame)
    return StreamEvent(kind=kind, frame=frame)


async def run_tutor_stream(
    agent_runner: ModelPort,
    deps: ClassroomDeps,
    facts: ctx.TurnFacts,
    *,
    on_frame: FrameCallback | None = None,
    session_id: SessionId | None = None,
    message_history: Sequence[ModelMessage] | None = None,
    breakdown_instructions: str | None = None,
) -> AsyncIterator[StreamEvent]:
    """Run routine or breakdown tutor and yield adapted status, delta, reset, and final events."""
    is_bd = facts.route.breakdown
    if is_bd:
        deps.instructions = _bd_instructions(deps.instructions, breakdown_instructions)
    kw: dict[str, Any] = {
        "agent": breakdown_tutor if is_bd else classroom_tutor,
        "user_prompt": ctx.build_turn_prompt(facts),
        "deps": deps,
        "call_site": facts.route.call_site,
        "prompt_version": ctx.BREAKDOWN_PROMPT_VERSION if is_bd else ctx.PROMPT_VERSION,
        "session_id": session_id,
        "message_history": message_history,
    }
    await asyncio.to_thread(load_model, agent_runner)
    if not isinstance(agent_runner, StreamingModelPort):
        run_sync: Any = agent_runner.run_structured
        yield StreamEvent(kind="final", result=_wrap(await asyncio.to_thread(run_sync, **kw), deps))
        return
    async for chunk in agent_runner.run_structured_stream(**kw):
        if chunk.result is not None:
            yield StreamEvent(kind="final", result=_wrap(chunk.result, deps))
        elif chunk.kind == "reset":
            yield _emit("delta", DeltaFrame(say=[]), on_frame)
            msg = REFINING_BREAKDOWN if is_bd else (chunk.status or REFINING_REPLY)
            yield _emit("status", StatusFrame(message=msg), on_frame)
        elif chunk.kind == "delta" and isinstance(say := getattr(chunk.output, "say", None), list):
            yield _emit("delta", DeltaFrame(say=say), on_frame)
        elif chunk.status:
            yield _emit("status", StatusFrame(message=chunk.status), on_frame)
