"""Sole provider-SDK boundary for LLM execution, per-site routing, and SQL call logging (§5.4)."""

from __future__ import annotations

import os
import time
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pydantic_ai
from pydantic_ai import Agent
from pydantic_ai.messages import RetryPromptPart, ToolReturnPart
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings

from agent.adapters.offline_adapter import build_offline_tutor_model
from agent.adapters.offline_assessment_models import build_offline_grader_model, build_offline_item_gen_model
from agent.ports import (
    CallSite,
    DepsT,
    ModelExecutionError,
    ModelRoutingConfig,
    ModelRunResult,
    ModelSiteConfig,
    OutputT,
)
from agent.tutor import TutorDeps
from core.domain import ModelCallRecord, SessionId
from persistence.db import Database
from persistence.model_calls import record_model_call

pydantic_ai.BANNER_ENABLED = False


def _construct_provider_model(site: ModelSiteConfig, *, call_site: CallSite, deps: Any) -> Model:
    """Instantiate a Pydantic AI Model strictly inside agent/adapters/."""
    if site.provider == "offline":
        if call_site == "tutor" and isinstance(deps, TutorDeps):
            return build_offline_tutor_model(deps)
        if call_site == "grading":
            return build_offline_grader_model(deps)
        if call_site == "item_generation":
            return build_offline_item_gen_model(deps)
        raise RuntimeError(f"Offline FunctionModel not implemented for call_site={call_site!r}.")

    api_key = os.getenv(site.api_key_env or "OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(f"Missing API key environment variable {site.api_key_env!r} for provider {site.provider!r}.")
    if site.provider == "openai":
        return OpenAIChatModel(site.model_id, provider=OpenAIProvider(api_key=api_key))
    if site.provider in ("vercel_gateway", "lithos"):
        if not site.base_url:
            raise RuntimeError(f"Missing base_url for provider {site.provider!r}.")
        return OpenAIChatModel(
            site.model_id,
            provider=OpenAIProvider(base_url=site.base_url, api_key=api_key),
        )
    raise RuntimeError(f"Unsupported model provider {site.provider!r}.")


class PydanticAIModelAdapter:
    """Implements ModelPort via Pydantic AI and writes every invocation to SQL model_calls (§5.4)."""

    def __init__(
        self,
        *,
        config: ModelRoutingConfig | None = None,
        db: Database | None = None,
    ) -> None:
        self._config = config or ModelRoutingConfig.from_env()
        self._db = db

    @property
    def config(self) -> ModelRoutingConfig:
        return self._config

    def run_structured(
        self,
        *,
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
    ) -> ModelRunResult[OutputT]:
        site = self._config.for_site(call_site)
        call_id = f"mcall.{uuid4().hex[:16]}"
        started_at = datetime.now(UTC)
        t0 = time.perf_counter()

        try:
            model = _construct_provider_model(site, call_site=call_site, deps=deps)
            settings = ModelSettings(temperature=site.temperature) if site.provider != "offline" else None
            result = agent.run_sync(
                user_prompt,
                deps=deps,
                model=model,
                model_settings=settings,
            )
            usage = result.usage
            retry_count = sum(
                1
                for msg in result.new_messages()
                for part in msg.parts
                if isinstance(part, RetryPromptPart) or (isinstance(part, ToolReturnPart) and part.retry is not None)
            )
            record = ModelCallRecord(
                call_id=call_id,
                call_site=call_site,
                model_id=site.model_id,
                prompt_version=prompt_version,
                input_tokens=int(usage.input_tokens or 0),
                output_tokens=int(usage.output_tokens or 0),
                latency_ms=max(0, int((time.perf_counter() - t0) * 1000)),
                first_attempt_valid=(retry_count == 0),
                error=None,
                session_id=session_id,
                created_at=started_at,
            )
            if self._db is not None:
                record_model_call(self._db, record)
            return ModelRunResult(output=result.output, call_record=record, retry_count=retry_count)
        except Exception as exc:
            record = ModelCallRecord(
                call_id=call_id,
                call_site=call_site,
                model_id=site.model_id,
                prompt_version=prompt_version,
                input_tokens=0,
                output_tokens=0,
                latency_ms=max(0, int((time.perf_counter() - t0) * 1000)),
                first_attempt_valid=False,
                error=f"{type(exc).__name__}: {exc}",
                session_id=session_id,
                created_at=started_at,
            )
            if self._db is not None:
                record_model_call(self._db, record)
            raise ModelExecutionError(
                f"Model call {call_id} failed at {call_site} ({site.model_id}): {exc}",
                call_record=record,
            ) from exc
