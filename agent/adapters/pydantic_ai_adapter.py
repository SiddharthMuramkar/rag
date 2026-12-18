"""Sole provider-SDK boundary for LLM execution, per-site routing, and SQL call logging (§5.4)."""

from __future__ import annotations

import os
import time
from collections.abc import AsyncIterator, Sequence
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pydantic_ai
from pydantic_ai import Agent
from pydantic_ai.messages import ModelMessage, RetryPromptPart, ToolReturnPart
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings

from agent.adapters.offline_adapter import build_offline_tutor_model
from agent.adapters.offline_assessment_models import build_offline_grader_model, build_offline_item_gen_model
from agent.adapters.offline_check_grader import build_offline_check_grader_model
from agent.check_grader import CheckGraderDeps
from agent.ports import (
    CallSite,
    DepsT,
    ModelExecutionError,
    ModelRoutingConfig,
    ModelRunResult,
    ModelSiteConfig,
    OutputT,
    StreamChunk,
)
from agent.tutor import TutorDeps
from core.domain import ModelCallRecord, SessionId, TutorTurn
from persistence.db import Database
from persistence.model_calls import record_model_call

pydantic_ai.BANNER_ENABLED = False


def _construct_provider_model(site: ModelSiteConfig, *, call_site: CallSite, deps: Any) -> Model:
    """Instantiate a Pydantic AI Model strictly inside agent/adapters/."""
    if site.provider == "offline":
        if call_site == "tutor" and isinstance(deps, TutorDeps):
            return build_offline_tutor_model(deps)
        if call_site == "grading":
            if isinstance(deps, CheckGraderDeps):
                return build_offline_check_grader_model(deps)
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


def _build_model_settings(site: ModelSiteConfig) -> ModelSettings | None:
    """Build explicit token, timeout, and reasoning settings for live model calls."""
    if site.provider == "offline":
        return None
    settings: ModelSettings = {
        "temperature": site.temperature,
        "timeout": site.timeout_s,
    }
    if site.max_tokens is not None:
        settings["max_tokens"] = site.max_tokens
    if site.reasoning_effort is not None:
        settings["extra_body"] = {"reasoning_effort": site.reasoning_effort}
    return settings


def _count_retries(messages: Sequence[ModelMessage]) -> int:
    return sum(
        1
        for msg in messages
        for part in msg.parts
        if isinstance(part, RetryPromptPart) or (isinstance(part, ToolReturnPart) and part.retry is not None)
    )


def _offline_stream_partials(final_out: Any) -> list[Any]:
    if not (isinstance(final_out, TutorTurn) and final_out.say):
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


class PydanticAIModelAdapter:
    """Implements ModelPort and StreamingModelPort via Pydantic AI with SQL model_calls logging (§5.4)."""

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

    def _log_record(
        self,
        *,
        call_id: str,
        call_site: CallSite,
        site: ModelSiteConfig,
        prompt_version: str,
        session_id: SessionId | None,
        started_at: datetime,
        t0: float,
        input_tokens: int = 0,
        output_tokens: int = 0,
        retry_count: int = 0,
        error: str | None = None,
    ) -> ModelCallRecord:
        record = ModelCallRecord(
            call_id=call_id,
            call_site=call_site,
            model_id=site.model_id,
            prompt_version=prompt_version,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            latency_ms=max(0, int((time.perf_counter() - t0) * 1000)),
            first_attempt_valid=(error is None and retry_count == 0),
            error=error,
            session_id=session_id,
            created_at=started_at,
        )
        if self._db is not None:
            record_model_call(self._db, record)
        return record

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
    ) -> ModelRunResult[OutputT]:
        site = self._config.for_site(call_site)
        call_id = f"mcall.{uuid4().hex[:16]}"
        started_at = datetime.now(UTC)
        t0 = time.perf_counter()
        try:
            model = _construct_provider_model(site, call_site=call_site, deps=deps)
            result = agent.run_sync(
                user_prompt,
                deps=deps,
                model=model,
                model_settings=_build_model_settings(site),
                message_history=list(message_history) if message_history else None,
            )
            usage = result.usage
            retry_count = _count_retries(result.new_messages())
            record = self._log_record(
                call_id=call_id,
                call_site=call_site,
                site=site,
                prompt_version=prompt_version,
                session_id=session_id,
                started_at=started_at,
                t0=t0,
                input_tokens=int(usage.input_tokens or 0),
                output_tokens=int(usage.output_tokens or 0),
                retry_count=retry_count,
            )
            return ModelRunResult(output=result.output, call_record=record, retry_count=retry_count)
        except Exception as exc:
            record = self._log_record(
                call_id=call_id,
                call_site=call_site,
                site=site,
                prompt_version=prompt_version,
                session_id=session_id,
                started_at=started_at,
                t0=t0,
                error=f"{type(exc).__name__}: {exc}",
            )
            raise ModelExecutionError(
                f"Model call {call_id} failed at {call_site} ({site.model_id}): {exc}",
                call_record=record,
            ) from exc

    async def run_structured_stream(
        self,
        *,
        agent: Agent[DepsT, OutputT],
        user_prompt: str,
        deps: DepsT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> AsyncIterator[StreamChunk[OutputT]]:
        """Stream partial structured output snapshots followed by one validated final ModelRunResult."""
        site = self._config.for_site(call_site)
        call_id = f"mcall.{uuid4().hex[:16]}"
        started_at = datetime.now(UTC)
        t0 = time.perf_counter()
        history_arg = list(message_history) if message_history else None
        try:
            model = _construct_provider_model(site, call_site=call_site, deps=deps)
            if site.provider == "offline":
                result = await agent.run(
                    user_prompt,
                    deps=deps,
                    model=model,
                    model_settings=None,
                    message_history=history_arg,
                )
                final_output = result.output
                usage = result.usage
                retry_count = _count_retries(result.new_messages())
                for partial in _offline_stream_partials(final_output):
                    yield StreamChunk(output=partial, is_final=False)
            else:
                async with agent.run_stream(
                    user_prompt,
                    deps=deps,
                    model=model,
                    model_settings=_build_model_settings(site),
                    message_history=history_arg,
                ) as stream:
                    async for partial in stream.stream_output(debounce_by=0.05):
                        yield StreamChunk(output=partial, is_final=False)
                    final_output = await stream.get_output()
                    usage = stream.usage
                    retry_count = _count_retries(stream.new_messages())

            record = self._log_record(
                call_id=call_id,
                call_site=call_site,
                site=site,
                prompt_version=prompt_version,
                session_id=session_id,
                started_at=started_at,
                t0=t0,
                input_tokens=int(usage.input_tokens or 0),
                output_tokens=int(usage.output_tokens or 0),
                retry_count=retry_count,
            )
            run_result = ModelRunResult(output=final_output, call_record=record, retry_count=retry_count)
            yield StreamChunk(output=final_output, is_final=True, result=run_result)
        except Exception as exc:
            record = self._log_record(
                call_id=call_id,
                call_site=call_site,
                site=site,
                prompt_version=prompt_version,
                session_id=session_id,
                started_at=started_at,
                t0=t0,
                error=f"{type(exc).__name__}: {exc}",
            )
            raise ModelExecutionError(
                f"Model call {call_id} failed at {call_site} ({site.model_id}): {exc}",
                call_record=record,
            ) from exc
