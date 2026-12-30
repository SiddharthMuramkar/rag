"""Turns a model's live events into what a page can show: what it is doing, and the words so far."""

from __future__ import annotations

import time
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel
from pydantic_ai import Agent
from pydantic_ai.messages import (
    FunctionToolCallEvent,
    ModelMessage,
    ModelResponseRejectedEvent,
    PartDeltaEvent,
    PartStartEvent,
    TextPart,
    TextPartDelta,
)
from pydantic_ai.models import Model
from pydantic_ai.run import AgentRunResult, AgentRunResultEvent
from pydantic_ai.settings import ModelSettings
from pydantic_ai.usage import UsageLimits

from agent.ports import OutputT, PartialReader, StatusReader, StreamChunk

TOOL_STATUS_COPY: dict[str, str] = {
    "look_up": "Checking what the professor said…",
    "work_out": "Working out the numbers…",
}

DEFAULT_TOOL_STATUS = "Working through your question…"
RESET_STATUS_COPY = "Refining the explanation…"


@dataclass
class StreamRunOutcome[OutputT: BaseModel]:
    """Final run result and first-answer-token timing collected from `stream_agent_events`."""

    result: AgentRunResult[OutputT]
    ttft_ms: int | None


def plain_tool_status(tool_name: str) -> str:
    """Map an internal tool name to plain-English learner status copy (zero internal names)."""
    return TOOL_STATUS_COPY.get(tool_name, DEFAULT_TOOL_STATUS)


async def stream_agent_events(
    *,
    agent: Agent[Any, OutputT],
    user_prompt: str,
    deps: PartialReader,
    model: Model,
    model_settings: ModelSettings | None,
    message_history: list[ModelMessage] | None,
    usage_limits: UsageLimits | None,
    t0: float,
    outcome_box: list[StreamRunOutcome[OutputT]],
) -> AsyncIterator[StreamChunk[OutputT]]:
    """Stream what the model is doing, the words so far, and a reset when it starts a reply again."""
    text_buf = ""
    shown: BaseModel | None = None
    last_status: str | None = None
    ttft_ms: int | None = None

    async with agent.run_stream_events(
        user_prompt,
        deps=deps,
        model=model,
        model_settings=model_settings,
        message_history=message_history,
        usage_limits=usage_limits,
    ) as events:
        async for event in events:
            if isinstance(event, FunctionToolCallEvent):
                yield StreamChunk(kind="status", status=plain_tool_status(event.part.tool_name), is_final=False)
                continue

            if isinstance(event, ModelResponseRejectedEvent):
                text_buf = ""
                shown = None
                last_status = None
                yield StreamChunk(kind="reset", status=RESET_STATUS_COPY, reason=RESET_STATUS_COPY, is_final=False)
                continue

            new_text: str | None = None
            if isinstance(event, PartStartEvent) and isinstance(event.part, TextPart):
                text_buf = new_text = event.part.content or ""
            elif isinstance(event, PartDeltaEvent) and isinstance(event.delta, TextPartDelta):
                new_text = event.delta.content_delta
                text_buf += new_text
            if new_text is not None:
                if new_text and ttft_ms is None:
                    ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
                partial: Any = deps.read_partial(text_buf) if new_text else None
                if partial is not None and partial != shown:
                    shown = partial
                    yield StreamChunk(kind="delta", output=partial, is_final=False)
                if new_text and isinstance(deps, StatusReader):
                    phase_status = deps.read_status(text_buf)
                    if phase_status and phase_status != last_status:
                        last_status = phase_status
                        yield StreamChunk(kind="status", status=phase_status, is_final=False)
                continue

            if isinstance(event, AgentRunResultEvent):
                if ttft_ms is None:
                    ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
                outcome_box.append(StreamRunOutcome(result=event.result, ttft_ms=ttft_ms))
