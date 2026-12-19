"""Protocol contracts and re-exported model routing configuration for the agent layer (§5.1, §6.1)."""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import Any, Literal, Protocol, TypeVar, runtime_checkable

from pydantic import BaseModel
from pydantic_ai import Agent
from pydantic_ai.messages import ModelMessage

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
from core.domain import ConceptId, Mastery, ModelCallRecord, SessionId, SlugId, UserId
from core.domain.retrieval import ReasoningEffort

__all__ = [
    "DEFAULT_GATEWAY_BASE_URL",
    "DEFAULT_LITHOS_BASE_URL",
    "DEFAULT_MOONSHOT_BASE_URL",
    "LITHOS_FLASH_FAST",
    "LITHOS_FLASH_STD",
    "LITHOS_FLASH_ULTRA",
    "LITHOS_KIMI_PRO_ULTRA",
    "PUBLIC_MODEL_ERROR_MESSAGE",
    "CallSite",
    "DepsT",
    "LessonEvidenceKind",
    "LessonMasteryTarget",
    "MasteryStorePort",
    "ModelExecutionError",
    "ModelPort",
    "ModelRoutingConfig",
    "ModelRunResult",
    "ModelSiteConfig",
    "OutputT",
    "ProviderKind",
    "ReasoningEffort",
    "StreamChunk",
    "StreamEventKind",
    "StreamingModelPort",
    "parse_prefixed_site",
]

StreamEventKind = Literal["status", "visual", "delta", "reset", "error", "final"]
LessonEvidenceKind = Literal["lesson_ack", "beat_check", "widget_event"]
LessonMasteryTarget = Literal["introduced", "working"]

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
    visual: dict[str, Any] | None = None
    reason: str | None = None
    is_final: bool = False
    result: ModelRunResult[OutputT] | None = None


PUBLIC_MODEL_ERROR_MESSAGE = "The tutor service is temporarily unavailable. Please try again."


class ModelExecutionError(RuntimeError):
    """Raised visibly whenever a model call or structured-output validation fails (never silent, §5.4)."""

    def __init__(self, message: str, *, call_record: ModelCallRecord) -> None:
        self.call_record = call_record
        super().__init__(message)


@runtime_checkable
class ModelPort(Protocol):
    """Provider-agnostic structured execution contract implemented solely inside agent/adapters/ (§5.4)."""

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
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> AsyncIterator[StreamChunk[OutputT]]: ...


@runtime_checkable
class MasteryStorePort(Protocol):
    """Lesson-scoped mastery read/write port injected into TutorDeps (no direct DB access in agent)."""

    def get_mastery(self, user_id: UserId) -> dict[ConceptId, Mastery]: ...

    def record_lesson_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        kind: LessonEvidenceKind,
        target_level: LessonMasteryTarget,
        source_id: str,
        summary: str,
        widget_event_id: SlugId | None = None,
    ) -> Mastery: ...
