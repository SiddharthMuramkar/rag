"""Native event-stream bridge over Pydantic AI `agent.run_stream_events()` (§6.3)."""

from __future__ import annotations

import re
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import pydantic_core
from pydantic import BaseModel, ValidationError
from pydantic_ai import Agent
from pydantic_ai.messages import (
    FunctionToolCallEvent,
    FunctionToolResultEvent,
    ModelMessage,
    ModelResponseRejectedEvent,
    PartDeltaEvent,
    PartStartEvent,
    TextPart,
    TextPartDelta,
)
from pydantic_ai.models import Model
from pydantic_ai.models.function import FunctionModel
from pydantic_ai.run import AgentRunResult, AgentRunResultEvent
from pydantic_ai.settings import ModelSettings
from pydantic_ai.usage import UsageLimits

from agent.plain_language import replace_internal_terms
from agent.ports import OutputT, StreamChunk
from core.domain import Paragraph, SourceRef, TutorReply, TutorTurn, WidgetMount

TOOL_STATUS_COPY: dict[str, str] = {
    "retrieve_source": "Checking the course notes…",
    "compute_finance": "Running the numbers…",
    "show_scene": "Opening the interactive visual…",
    "compose_visual": "Building a custom visual…",
    "patch_visual": "Updating the visual…",
    "mount_widget": "Preparing the interactive picture…",
    "read_widget_state": "Checking your latest picture inputs…",
    "get_mastery": "Reviewing your progress…",
    "record_evidence": "Saving your progress…",
}

DEFAULT_TOOL_STATUS = "Working through your question…"
RESET_STATUS_COPY = "Refining the explanation…"
_CONCEPT_ID_RE = re.compile(r"^concept\.[a-z0-9][a-z0-9._-]{1,96}$")


@dataclass
class StreamRunOutcome[OutputT: BaseModel]:
    """Final run result and first-answer-token timing collected from `stream_agent_events`."""

    result: AgentRunResult[OutputT]
    ttft_ms: int | None


def plain_tool_status(tool_name: str) -> str:
    """Map an internal tool name to plain-English learner status copy (zero internal names)."""
    return TOOL_STATUS_COPY.get(tool_name, DEFAULT_TOOL_STATUS)


def extract_visual_payload(tool_name: str, content: Any) -> dict[str, Any] | None:
    """Extract a learner-safe visual payload when a v1 widget or v3 A2UI visual tool completes."""
    if tool_name == "mount_widget":
        if isinstance(content, WidgetMount):
            return {"mounts": [content.model_dump(mode="json")]}
        if isinstance(content, dict) and isinstance(content.get("widget"), str):
            return {"mounts": [content]}
        return None
    if tool_name in ("show_scene", "compose_visual", "patch_visual"):
        if isinstance(content, BaseModel):
            dumped = content.model_dump(mode="json", by_alias=True)
            if isinstance(dumped.get("surface_id"), str) and isinstance(dumped.get("envelopes"), list):
                payload: dict[str, Any] = {
                    "surface_id": dumped["surface_id"],
                    "envelopes": dumped["envelopes"],
                }
                if dumped.get("macro") is not None:
                    payload["macro"] = dumped["macro"]
                if dumped.get("snapshot") is not None:
                    payload["snapshot"] = dumped["snapshot"]
                return payload
        if (
            isinstance(content, dict)
            and isinstance(content.get("surface_id"), str)
            and isinstance(content.get("envelopes"), list)
        ):
            return content
    return None


def _parse_partial_paragraphs(raw_json: str) -> list[Paragraph]:
    """Incrementally parse partial NativeOutput JSON into inline-scrubbed Paragraph objects."""
    stripped = raw_json.lstrip()
    if not stripped.startswith("{"):
        return []
    try:
        parsed = pydantic_core.from_json(stripped, allow_partial="trailing-strings")
    except ValueError:
        return []
    if not isinstance(parsed, dict):
        return []
    raw_say = parsed.get("say")
    if not isinstance(raw_say, list):
        return []
    paragraphs: list[Paragraph] = []
    for item in raw_say:
        if not isinstance(item, dict):
            continue
        raw_text = item.get("text")
        if not isinstance(raw_text, str) or not raw_text.strip():
            continue
        clean_text = replace_internal_terms(raw_text)
        terms = [t for t in item.get("terms", []) if isinstance(t, str) and _CONCEPT_ID_RE.fullmatch(t)]
        refs: list[SourceRef] = []
        raw_refs = item.get("source_refs")
        if isinstance(raw_refs, list):
            for ref in raw_refs:
                if isinstance(ref, dict):
                    try:
                        refs.append(SourceRef.model_validate(ref))
                    except Exception:
                        pass
        try:
            paragraphs.append(Paragraph(text=clean_text, terms=terms, source_refs=refs))
        except ValidationError:
            continue
    return paragraphs


def _build_partial_output(paragraphs: list[Paragraph], output_hint: Any) -> Any:
    if output_hint is TutorTurn:
        return TutorTurn(say=paragraphs)
    return TutorReply(say=paragraphs)


def _offline_fallback_partials(final_out: Any) -> list[Any]:
    if not (isinstance(final_out, (TutorReply, TutorTurn)) and final_out.say):
        return []
    partials: list[Any] = []
    first_p = final_out.say[0]
    words = first_p.text.split()
    if len(words) >= 6:
        half = first_p.model_copy(update={"text": " ".join(words[: max(3, len(words) // 2)])})
        partials.append(final_out.model_copy(update={"say": [half]}))
    if len(final_out.say) > 1:
        partials.append(final_out.model_copy(update={"say": [first_p]}))
    return partials


async def stream_agent_events(
    *,
    agent: Agent[Any, OutputT],
    user_prompt: str,
    deps: Any,
    model: Model,
    model_settings: ModelSettings | None,
    message_history: list[ModelMessage] | None,
    usage_limits: UsageLimits | None,
    t0: float,
    outcome_box: list[StreamRunOutcome[OutputT]],
) -> AsyncIterator[StreamChunk[OutputT]]:
    """Stream typed status, visual, delta, and reset chunks from `agent.run_stream_events()`."""
    if isinstance(model, FunctionModel) and model.stream_function is None:
        result = await agent.run(
            user_prompt,
            deps=deps,
            model=model,
            model_settings=model_settings,
            message_history=message_history,
            usage_limits=usage_limits,
        )
        sync_ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
        for visual_payload in getattr(deps, "emitted_visual_results", ()):
            yield StreamChunk(kind="visual", visual=visual_payload, is_final=False)
        for partial in _offline_fallback_partials(result.output):
            yield StreamChunk(kind="delta", output=partial, is_final=False)
        outcome_box.append(StreamRunOutcome(result=result, ttft_ms=sync_ttft_ms))
        return

    text_buf = ""
    last_emitted_texts: tuple[str, ...] = ()
    ttft_ms: int | None = None
    output_hint = getattr(agent, "output_type", None)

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

            if isinstance(event, FunctionToolResultEvent):
                visual = extract_visual_payload(event.part.tool_name, event.part.content)
                if visual is not None:
                    yield StreamChunk(kind="visual", visual=visual, is_final=False)
                continue

            if isinstance(event, ModelResponseRejectedEvent):
                text_buf = ""
                last_emitted_texts = ()
                yield StreamChunk(kind="reset", status=RESET_STATUS_COPY, reason=RESET_STATUS_COPY, is_final=False)
                continue

            if isinstance(event, PartStartEvent) and isinstance(event.part, TextPart):
                text_buf = event.part.content or ""
                if text_buf:
                    if ttft_ms is None:
                        ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
                    paragraphs = _parse_partial_paragraphs(text_buf)
                    if paragraphs:
                        key = tuple(p.text for p in paragraphs)
                        if key != last_emitted_texts:
                            last_emitted_texts = key
                            yield StreamChunk(
                                kind="delta",
                                output=_build_partial_output(paragraphs, output_hint),
                                is_final=False,
                            )
                continue

            if isinstance(event, PartDeltaEvent) and isinstance(event.delta, TextPartDelta):
                if event.delta.content_delta:
                    if ttft_ms is None:
                        ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
                    text_buf += event.delta.content_delta
                    paragraphs = _parse_partial_paragraphs(text_buf)
                    if paragraphs:
                        key = tuple(p.text for p in paragraphs)
                        if key != last_emitted_texts:
                            last_emitted_texts = key
                            yield StreamChunk(
                                kind="delta",
                                output=_build_partial_output(paragraphs, output_hint),
                                is_final=False,
                            )
                continue

            if isinstance(event, AgentRunResultEvent):
                if ttft_ms is None:
                    ttft_ms = max(0, int((time.perf_counter() - t0) * 1000))
                outcome_box.append(StreamRunOutcome(result=event.result, ttft_ms=ttft_ms))
