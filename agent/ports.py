"""Protocol contracts and per-call-site model routing configuration for the agent layer (§5.1, §5.4)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Literal, Protocol, TypeVar, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent

from core.domain import ConceptId, Mastery, ModelCallRecord, SessionId, SlugId, UserId

CallSite = Literal["tutor", "item_generation", "grading"]
ProviderKind = Literal["offline", "openai", "vercel_gateway", "lithos"]
LessonEvidenceKind = Literal["lesson_ack", "beat_check", "widget_event"]
LessonMasteryTarget = Literal["introduced", "working"]

DepsT = TypeVar("DepsT")
OutputT = TypeVar("OutputT", bound=BaseModel)


class ModelSiteConfig(BaseModel):
    """Configuration for a single model call-site (tutor, item_generation, or grading)."""

    model_config = ConfigDict(extra="forbid")

    provider: ProviderKind
    model_id: str = Field(min_length=1)
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)
    base_url: str | None = None
    api_key_env: str | None = None


def _lithos_site(model_id: str) -> ModelSiteConfig:
    key_env = "LITHOSAI_API_KEY" if os.getenv("LITHOSAI_API_KEY") else "LITHOS_API_KEY"
    return ModelSiteConfig(
        provider="lithos",
        model_id=model_id,
        base_url=os.getenv("LITHOSAI_BASE_URL") or os.getenv("LITHOS_BASE_URL") or "https://api.lithosai.cloud/v1",
        api_key_env=key_env,
    )


def _resolve_site(env_override: str | None, default_model: str) -> ModelSiteConfig:
    """Resolve one call-site config from environment variables without importing any provider SDK."""
    offline = os.getenv("RAGBOT_OFFLINE", "").strip().lower() in {"1", "true", "yes"}
    if offline:
        return ModelSiteConfig(provider="offline", model_id=f"offline/{default_model}", temperature=0.0)

    raw = (env_override or "").strip()
    if raw.startswith("offline:"):
        return ModelSiteConfig(provider="offline", model_id=raw.split(":", 1)[1] or f"offline/{default_model}")

    if raw.startswith("openai:") and os.getenv("OPENAI_API_KEY"):
        return ModelSiteConfig(
            provider="openai",
            model_id=raw.split(":", 1)[1],
            api_key_env="OPENAI_API_KEY",
        )
    if raw.startswith("vercel_gateway:") and (
        os.getenv("VERCEL_AI_GATEWAY_API_KEY") or os.getenv("AI_GATEWAY_API_KEY")
    ):
        key_env = "VERCEL_AI_GATEWAY_API_KEY" if os.getenv("VERCEL_AI_GATEWAY_API_KEY") else "AI_GATEWAY_API_KEY"
        return ModelSiteConfig(
            provider="vercel_gateway",
            model_id=raw.split(":", 1)[1],
            base_url=os.getenv("VERCEL_AI_GATEWAY_BASE_URL", "https://ai-gateway.vercel.sh/v1"),
            api_key_env=key_env,
        )
    if raw.startswith("lithos:"):
        return _lithos_site(raw.split(":", 1)[1])
    if os.getenv("RAGBOT_PROVIDER", "").strip().lower() == "lithosai":
        return _lithos_site(raw or "deepseek-ai/DeepSeek-V4.1-Flash")

    # Automatic routing when env overrides omit a provider prefix.
    model_name = raw or default_model
    if os.getenv("OPENAI_API_KEY"):
        return ModelSiteConfig(provider="openai", model_id=model_name, api_key_env="OPENAI_API_KEY")
    if os.getenv("VERCEL_AI_GATEWAY_API_KEY") or os.getenv("AI_GATEWAY_API_KEY"):
        key_env = "VERCEL_AI_GATEWAY_API_KEY" if os.getenv("VERCEL_AI_GATEWAY_API_KEY") else "AI_GATEWAY_API_KEY"
        return ModelSiteConfig(
            provider="vercel_gateway",
            model_id=model_name,
            base_url=os.getenv("VERCEL_AI_GATEWAY_BASE_URL", "https://ai-gateway.vercel.sh/v1"),
            api_key_env=key_env,
        )
    return ModelSiteConfig(provider="offline", model_id=f"offline/{model_name}", temperature=0.0)


class ModelRoutingConfig(BaseModel):
    """Per-call-site model selection so tutoring, item generation, and grading swap by config (§5.4)."""

    model_config = ConfigDict(extra="forbid")

    tutor: ModelSiteConfig
    item_generation: ModelSiteConfig
    grading: ModelSiteConfig

    @classmethod
    def from_env(cls) -> ModelRoutingConfig:
        return cls(
            tutor=_resolve_site(os.getenv("TUTOR_MODEL"), "gpt-4o-mini"),
            item_generation=_resolve_site(os.getenv("ITEM_GEN_MODEL"), "gpt-4o-mini"),
            grading=_resolve_site(os.getenv("GRADING_MODEL"), "gpt-4o-mini"),
        )

    @classmethod
    def offline_defaults(cls) -> ModelRoutingConfig:
        return cls(
            tutor=ModelSiteConfig(provider="offline", model_id="offline/diversified-tutor-v1", temperature=0.0),
            item_generation=ModelSiteConfig(provider="offline", model_id="offline/item-gen-v1", temperature=0.0),
            grading=ModelSiteConfig(provider="offline", model_id="offline/grader-v1", temperature=0.0),
        )

    def for_site(self, call_site: CallSite) -> ModelSiteConfig:
        if call_site == "tutor":
            return self.tutor
        if call_site == "item_generation":
            return self.item_generation
        return self.grading


@dataclass(frozen=True)
class ModelRunResult[OutputT: BaseModel]:
    """Structured output paired with its persisted ModelCallRecord and retry count."""

    output: OutputT
    call_record: ModelCallRecord
    retry_count: int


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
    ) -> ModelRunResult[OutputT]: ...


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
