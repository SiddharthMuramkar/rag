"""Listens in between the classroom and the model: what the tutor was given, what it wrote, what it cost."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Callable, Sequence
from contextvars import ContextVar
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import capture_run_messages
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolReturnPart

from agent.ports import ModelExecutionError, StreamingModelPort
from classroom.deps import ClassroomDeps
from core.domain import ModelCallRecord
from eval.tutor_exam.money import Tariff
from eval.tutor_exam.questions import Speed


class Extract(BaseModel):
    """One piece of a lecture the tutor was shown."""

    title: str
    text: str


class Call(BaseModel):
    """One paid call to the tutor's model, as seen from inside. Written down before anything can go wrong with it."""

    model_config = ConfigDict(extra="forbid")

    conversation: str
    turn: int
    speed: Speed
    lost: bool
    is_breakdown: bool = False
    breakdown_dropped_code: str | None = None
    breakdown_dropped_reason: str | None = None
    word_limit: int
    model: str
    backup_used: bool = False
    error: str | None = None
    input_tokens: int = 0
    cached_tokens: int = 0
    output_tokens: int = 0
    usd: float = 0.0
    shown: str = Field(default="", description="Everything the tutor was sent for this turn, its rules left out.")
    extracts: list[Extract] = Field(default_factory=list)
    sums: list[str] = Field(default_factory=list, description="What the maths tool answered.")
    wrote: list[str] = Field(default_factory=list, description="The words as the model wrote them, before the tidying.")
    wrote_next: list[str] = Field(default_factory=list, description="Follow-up questions before Layer 5 repair.")


_NOW: ContextVar[tuple[str, int]] = ContextVar("exam_turn")
GAVE_UP = "It took too long and was stopped."


def listen_for(conversation: str, turn: int) -> None:
    """Say whose turn it is. Everything the app starts from here on inherits it, so four can run at once."""
    _NOW.set((conversation, turn))


def whose_turn() -> str:
    """The reply being written or marked right now."""
    conversation, turn = _NOW.get()
    return f"{conversation}.{turn}"


class RecordingPort:
    """The tutor's own model port with a notebook. It changes nothing on the way through."""

    def __init__(self, port: StreamingModelPort, *, tariff: Tariff, note: Callable[[Call], None]) -> None:
        self._port = port
        self._tariff = tariff
        self._note = note

    def resolve(self) -> Any:
        """Build the real adapter if it's still waiting for its first question. The classroom calls this to warm up."""
        resolve = getattr(self._port, "resolve", None)
        return resolve() if callable(resolve) else self._port

    def run_structured(self, **call: Any) -> Any:
        raise NotImplementedError("The lesson page always streams, so the exam does too.")

    async def run_structured_stream(self, **call: Any) -> AsyncIterator[Any]:
        record: ModelCallRecord | None = None
        with capture_run_messages() as messages:
            try:
                async for chunk in self._port.run_structured_stream(**call):
                    if chunk.result is not None:
                        record = chunk.result.call_record
                        self._write_down(call, record, messages)
                    yield chunk
            except ModelExecutionError as failure:
                self._write_down(call, failure.call_record, messages)
                raise
            except BaseException:  # the classroom gave up waiting; what was written until then is still paid for
                if record is None:
                    self._write_down(call, None, messages)
                raise

    def _write_down(
        self, call: dict[str, Any], record: ModelCallRecord | None, messages: Sequence[ModelMessage]
    ) -> None:
        deps: ClassroomDeps = call["deps"]
        history: Sequence[ModelMessage] = call.get("message_history") or ()
        new = messages[len(history) :]
        conversation, turn = _NOW.get()
        route = deps.facts.route
        speed: Speed = "deep" if route.call_site == "tutor_deep" else "quick"
        used = (
            {
                "model": record.model_id,
                "backup_used": self._tariff.is_backup(speed, record),
                "error": record.error,
                "input_tokens": record.input_tokens,
                "cached_tokens": record.cached_input_tokens,
                "output_tokens": record.output_tokens,
            }
            if record
            else {"model": "", "error": GAVE_UP}
        )
        wrote, wrote_next = _last_answer_in(new)
        self._note(
            Call(
                conversation=conversation,
                turn=turn,
                speed=speed,
                lost=route.lost,
                is_breakdown=route.breakdown,
                breakdown_dropped_code=deps.breakdown_dropped_code,
                breakdown_dropped_reason=deps.breakdown_dropped_reason,
                word_limit=route.word_limit,
                usd=self._tariff.charge(speed, record),
                shown="\n\n".join([*_words_of(history), str(call["user_prompt"])]),
                extracts=[Extract(title=p.source.title, text=p.text) for p in deps.passages.values()],
                sums=_sums_in(new),
                wrote=wrote,
                wrote_next=wrote_next,
                **used,
            )
        )


def _words_of(messages: Sequence[ModelMessage]) -> list[str]:
    return [str(part.content) for message in messages for part in message.parts if hasattr(part, "content")]


def _sums_in(messages: Sequence[ModelMessage]) -> list[str]:
    parts = [part for message in messages for part in message.parts]
    return [str(p.content) for p in parts if isinstance(p, ToolReturnPart) and p.tool_name == "work_out"]


def _last_answer_in(messages: Sequence[ModelMessage]) -> tuple[list[str], list[str]]:
    """The last reply the model wrote, word for word, plus its raw follow-up prompts."""
    for message in reversed(messages):
        if isinstance(message, ModelResponse):
            text = "".join(part.content for part in message.parts if isinstance(part, TextPart))
            try:
                parsed = json.loads(text)
            except ValueError:
                continue
            if not isinstance(parsed, dict):
                continue
            say = parsed.get("say", [])
            nxt = parsed.get("next_questions", [])
            wrote = [line for line in say if isinstance(line, str)] if isinstance(say, list) else []
            wrote_next = [item for item in nxt if isinstance(item, str)] if isinstance(nxt, list) else []
            return wrote, wrote_next
    return [], []
