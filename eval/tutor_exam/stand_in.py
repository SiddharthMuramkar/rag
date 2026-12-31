"""A tutor and a judge that read from a script, for the rehearsal. Everything around them is the real thing."""

from __future__ import annotations

import asyncio
import json
import re
import tomllib
from collections.abc import AsyncIterator, Mapping
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolReturnPart, UserPromptPart
from pydantic_ai.models.function import (
    AgentInfo,
    DeltaThinkingCalls,
    DeltaThinkingPart,
    DeltaToolCall,
    DeltaToolCalls,
    FunctionModel,
)

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.routing import ModelRoutingConfig
from eval.tutor_exam.record import whose_turn
from eval.tutor_exam.replies import QUESTIONS

CANNED_DIR = Path(__file__).resolve().parent / "canned"
_PIECE = 24  # characters streamed at a time
_PASSAGE_ID = re.compile(r"\[(chunk\.[^\]\s]+)\]")


class Canned(BaseModel):
    """One reply written by hand, and for a bad one, what is wrong with it and what has to catch it."""

    model_config = ConfigDict(extra="forbid")

    at: str
    say: list[str] = Field(default_factory=list)
    moves: dict[str, str] = Field(default_factory=dict)
    breakdown: dict[str, Any] | None = None
    next: list[str] = Field(default_factory=list)
    cite: bool = False
    sum: str = ""
    fails: int = 0
    waits_s: float = 0
    lingers_s: float = 0
    thinks: int = 0

    caught_by: str = ""
    because: str = ""
    marks: dict[str, Literal[1, 2, 3, 4, 5]] = Field(default_factory=dict)
    false_words: str = ""
    second_look: Literal["agrees", "differs"] = "agrees"
    judge_slips: list[Literal["no reason", "not a mark", "words that aren't there", "contradicts itself"]] = Field(
        default_factory=list
    )

    def as_answer(self, passages: list[str], *, is_breakdown: bool = False) -> str:
        """The reply in the shape the tutor's model writes it in."""
        if is_breakdown:
            answer: dict[str, Any] = {
                "say": self.say,
                "breakdown": self.breakdown,
                "next_questions": self.next,
                "cited_chunk_ids": passages[:1] if self.cite else [],
            }
            return json.dumps(answer, ensure_ascii=False)
        answer = {
            "say": self.say,
            "moves": [{"control": name, "value": value} for name, value in self.moves.items()],
            "picture": None,
            "next_questions": self.next,
            "cited_chunk_ids": passages[:1] if self.cite else [],
        }
        return json.dumps(answer, ensure_ascii=False)


Script = Mapping[str, Canned]


def read_script(name: str) -> dict[str, Canned]:
    """The canned replies in one file, by the question they answer."""
    raw = tomllib.loads((CANNED_DIR / f"{name}.toml").read_text(encoding="utf-8"))["reply"]
    return {one.at: one for one in map(Canned.model_validate, raw)}


class ScriptedTutor(PydanticAIModelAdapter):
    """The website's own model adapter with a script where the model would be."""

    def __init__(self, config: ModelRoutingConfig, script: Script) -> None:
        super().__init__(config=config)
        self._script = script
        self._failures: dict[str, int] = {}

    def _build_model(self, meta: Any, *, deps: Any) -> FunctionModel:
        is_breakdown = str(getattr(meta, "prompt_version", "")).startswith("breakdown_")

        async def _run(
            messages: list[ModelMessage], info: AgentInfo
        ) -> AsyncIterator[str | DeltaToolCalls | DeltaThinkingCalls]:
            async for item in self._stream(messages, info, is_breakdown=is_breakdown):
                yield item

        return FunctionModel(stream_function=_run, model_name=meta.site.model_id)

    async def _stream(
        self, messages: list[ModelMessage], _info: AgentInfo, *, is_breakdown: bool = False
    ) -> AsyncIterator[str | DeltaToolCalls | DeltaThinkingCalls]:
        canned = self._script[whose_turn()]
        parts = [part for message in messages for part in message.parts]
        await asyncio.sleep(canned.waits_s)
        if self._failures.setdefault(canned.at, 0) < canned.fails:
            self._failures[canned.at] += 1
            raise ModelHTTPError(status_code=503, model_name="scripted", body=None)
        if canned.sum and not any(isinstance(part, ToolReturnPart) for part in parts):
            yield {0: DeltaToolCall("work_out", json.dumps({"sum": canned.sum}), tool_call_id="sum")}
            return
        if canned.thinks:
            yield {0: DeltaThinkingPart(content="hm " * canned.thinks)}
        prompt = next(str(part.content) for part in reversed(parts) if isinstance(part, UserPromptPart))
        text = canned.as_answer(_PASSAGE_ID.findall(prompt), is_breakdown=is_breakdown)
        for start in range(0, len(text), _PIECE):
            yield text[start : start + _PIECE]
            if start == _PIECE * 3:
                await asyncio.sleep(canned.lingers_s)


class ScriptedJudge(PydanticAIModelAdapter):
    """The judge's side of the script: top marks, unless the script says what is wrong."""

    def __init__(self, config: ModelRoutingConfig, script: Script, *, slow_look: bool = False) -> None:
        super().__init__(config=config)
        self._script = script
        self._slow_look = slow_look
        self._slips: dict[str, int] = {}

    def _build_model(self, meta: Any, *, deps: Any) -> FunctionModel:
        return FunctionModel(self._mark, model_name=meta.site.model_id)

    async def _mark(self, _messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        await asyncio.sleep(0)
        canned = self._script[whose_turn()]
        marks = self._marks(canned)
        slipped = self._slips.setdefault(canned.at, 0)
        if slipped < len(canned.judge_slips):
            self._slips[canned.at] += 1
            _spoil(marks, canned.judge_slips[slipped])
        return ModelResponse(parts=[TextPart(content=json.dumps(marks, ensure_ascii=False))])

    def _marks(self, canned: Canned) -> dict[str, Any]:
        changed_its_mind = self._slow_look and canned.second_look == "differs"
        low = {} if changed_its_mind else canned.marks
        marks: dict[str, Any] = {"false_words": "" if changed_its_mind else canned.false_words, "missing": ""}
        for name in QUESTIONS:
            why = (canned.because or "It leaves a fault.") if name in low else "No fault to name."
            marks[name] = {"why": why, "score": low.get(name, 5)}
        return marks


def _spoil(marks: dict[str, Any], how: str) -> None:
    """Break a set of marks the way a real model does."""
    if how == "no reason":
        marks["plain"]["why"] = " "
    elif how == "not a mark":
        marks["true"]["score"] = 7
    elif how == "words that aren't there":
        marks["false_words"] = "The moon is made of cheese"
        marks["true"]["score"] = 1
    else:
        marks["true"]["score"] = 1
        marks["false_words"] = ""
