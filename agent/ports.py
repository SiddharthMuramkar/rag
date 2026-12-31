"""What a model call looks like from the outside. The lessons and the labs know only this file."""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal, Protocol, TypeVar, runtime_checkable

from pydantic import BaseModel

from agent.routing import (
    DEFAULT_GATEWAY_BASE_URL,
    DEFAULT_LITHOS_BASE_URL,
    DEFAULT_MOONSHOT_BASE_URL,
    LITHOS_FLASH_FAST,
    LITHOS_FLASH_STD,
    LITHOS_FLASH_ULTRA,
    LITHOS_KIMI_PRO_ULTRA,
    CallSite,
    ModelRoutingConfig,
    ModelSiteConfig,
    ProviderKind,
    parse_prefixed_site,
)
from core.domain import ModelCallRecord, SessionId
from core.domain.retrieval import ReasoningEffort

if TYPE_CHECKING:
    from pydantic_ai import Agent
    from pydantic_ai.messages import ModelMessage

__all__ = [
    "DEFAULT_GATEWAY_BASE_URL",
    "DEFAULT_LITHOS_BASE_URL",
    "DEFAULT_MOONSHOT_BASE_URL",
    "LITHOS_FLASH_FAST",
    "LITHOS_FLASH_STD",
    "LITHOS_FLASH_ULTRA",
    "LITHOS_KIMI_PRO_ULTRA",
    "PUBLIC_MODEL_ERROR_MESSAGE",
    "PartialReader",
    "CallSite",
    "DepsT",
    "ModelExecutionError",
    "ModelPort",
    "ModelRoutingConfig",
    "ModelRunResult",
    "ModelSiteConfig",
    "OutputT",
    "ProviderKind",
    "ReaderT",
    "ReasoningEffort",
    "ScriptedReply",
    "StatusReader",
    "StreamChunk",
    "StreamEventKind",
    "StreamingModelPort",
    "parse_prefixed_site",
]

StreamEventKind = Literal["status", "delta", "reset", "error", "final"]

DepsT = TypeVar("DepsT")
OutputT = TypeVar("OutputT", bound=BaseModel)


@dataclass(frozen=True)
class ModelRunResult[OutputT: BaseModel]:
    """Structured output paired with its persisted ModelCallRecord and retry count."""

    output: OutputT
    call_record: ModelCallRecord
    retry_count: int


@dataclass(frozen=True)
class StreamChunk[OutputT: BaseModel]:
    """One streamed event or validated final structured output chunk from StreamingModelPort."""

    kind: StreamEventKind = "delta"
    output: OutputT | None = None
    status: str | None = None
    reason: str | None = None
    is_final: bool = False
    result: ModelRunResult[OutputT] | None = None


PUBLIC_MODEL_ERROR_MESSAGE = "The tutor service is temporarily unavailable. Please try again."


class ModelExecutionError(RuntimeError):
    """Raised visibly whenever a model call or structured-output validation fails (never silent)."""

    def __init__(self, message: str, *, call_record: ModelCallRecord) -> None:
        self.call_record = call_record
        super().__init__(message)


class PartialReader(Protocol):
    """Agent deps that read their own half-written replies. Whatever they return is streamed as it is."""

    def read_partial(self, raw_json: str) -> BaseModel | None: ...


@runtime_checkable
class StatusReader(Protocol):
    """Optional agent deps hook emitting status phase lines (e.g. breakdown build progress) from partial JSON."""

    def read_status(self, raw_json: str) -> str | None: ...


ReaderT = TypeVar("ReaderT", bound=PartialReader)


@runtime_checkable
class ScriptedReply(Protocol):
    """Agent deps that can write a fixed reply for running without any AI provider."""

    def scripted_answer(self) -> BaseModel: ...


@runtime_checkable
class ModelPort(Protocol):
    """Provider-agnostic structured execution contract implemented solely inside agent/adapters/."""

    def run_structured(
        self,
        *,
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> ModelRunResult[OutputT]: ...


@runtime_checkable
class StreamingModelPort(ModelPort, Protocol):
    """Optional streaming extension on ModelPort yielding live events then a final ModelRunResult."""

    def run_structured_stream(
        self,
        *,
        agent: Agent[ReaderT, OutputT],
        user_prompt: str,
        deps: ReaderT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> AsyncIterator[StreamChunk[OutputT]]: ...
