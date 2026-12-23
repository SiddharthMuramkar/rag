"""Streams a reply that is already written, so features work with no AI provider configured."""

from __future__ import annotations

from collections.abc import AsyncIterator

from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from agent.ports import ScriptedReply

_CHUNK_CHARS = 24


def build_scripted_model(deps: ScriptedReply) -> FunctionModel:
    """A stand-in model that answers every request with the deps' own scripted reply, a few characters at a time."""

    def _reply(_messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        return ModelResponse(parts=[TextPart(content=deps.scripted_answer().model_dump_json())])

    async def _stream(_messages: list[ModelMessage], _info: AgentInfo) -> AsyncIterator[str]:
        raw = deps.scripted_answer().model_dump_json()
        for start in range(0, len(raw), _CHUNK_CHARS):
            yield raw[start : start + _CHUNK_CHARS]

    return FunctionModel(_reply, stream_function=_stream)
