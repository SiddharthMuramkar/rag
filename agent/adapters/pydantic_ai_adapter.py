"""Sole provider-SDK boundary for LLM execution, per-site routing, telemetry, and SQL logging."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pydantic_ai
from pydantic_ai import Agent
from pydantic_ai.messages import ModelMessage
from pydantic_ai.usage import UsageLimits

from agent.adapters.event_stream import StreamRunOutcome, stream_agent_events
from agent.adapters.provider_factory import (
    FallbackTracker,
    build_fallback_sites,
    build_model_settings,
    construct_provider_model,
    resolve_winning_model_info,
)
from agent.adapters.redaction import redact_provider_error
from agent.adapters.runtime_helpers import count_retries, emit_logfire_model_call, get_pooled_http_client
from agent.ports import (
    CallSite,
    DepsT,
    ModelExecutionError,
    ModelRoutingConfig,
    ModelRunResult,
    ModelSiteConfig,
    OutputT,
    ReaderT,
    StreamChunk,
)
from core.domain import ModelCallRecord, SessionId
from persistence.db import Database
from persistence.model_calls import record_model_call

pydantic_ai.BANNER_ENABLED = False

# Back-compat aliases for unit tests that import or monkeypatch these directly.
_construct_provider_model = construct_provider_model
_build_model_settings = build_model_settings
_TUTOR_REQUEST_LIMIT = 4


@dataclass(frozen=True)
class _CallMeta:
    call_id: str
    call_site: CallSite
    site: ModelSiteConfig
    prompt_version: str
    session_id: SessionId | None
    started_at: datetime
    t0: float
    tracker: FallbackTracker


_count_retries = count_retries
_emit_logfire_model_call = emit_logfire_model_call


def _usage_limits_for_site(call_site: CallSite) -> UsageLimits | None:
    return UsageLimits(request_limit=_TUTOR_REQUEST_LIMIT) if call_site in ("tutor", "tutor_deep") else None


class PydanticAIModelAdapter:
    """Implements ModelPort and StreamingModelPort via Pydantic AI with SQL + Logfire logging."""

    def __init__(
        self,
        *,
        config: ModelRoutingConfig | None = None,
        db: Database | None = None,
        http_client: Any | None = None,
    ) -> None:
        self._config = config or ModelRoutingConfig.from_env()
        self._db = db
        self._http_client = http_client

    @property
    def config(self) -> ModelRoutingConfig:
        return self._config

    def _start_call(
        self,
        *,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None,
    ) -> _CallMeta:
        site = self._config.for_site(call_site)
        tracker = FallbackTracker(call_site=call_site, primary_provider=site.provider, primary_model_id=site.model_id)
        return _CallMeta(
            call_id=f"mcall.{uuid4().hex[:16]}",
            call_site=call_site,
            site=site,
            prompt_version=prompt_version,
            session_id=session_id,
            started_at=datetime.now(UTC),
            t0=time.perf_counter(),
            tracker=tracker,
        )

    def _build_model(self, meta: _CallMeta, *, deps: Any) -> Any:
        if _construct_provider_model is construct_provider_model:
            http_client = self._http_client
            if http_client is None and meta.site.provider != "offline":
                http_client = get_pooled_http_client()
            return construct_provider_model(
                meta.site,
                call_site=meta.call_site,
                deps=deps,
                fallback_model=self._config.fallback_model,
                tracker=meta.tracker,
                http_client=http_client,
            )
        return _construct_provider_model(meta.site, call_site=meta.call_site, deps=deps)

    def _settings_for(self, meta: _CallMeta) -> Any:
        fallback = self._config.fallback_model
        chain = build_fallback_sites(meta.site, fallback_model=fallback, call_site=meta.call_site)
        return _build_model_settings(meta.site, disable_sdk_retries=len(chain) > 1)

    def _persist_record(self, record: ModelCallRecord) -> ModelCallRecord:
        if self._db is not None:
            record_model_call(self._db, record)
        _emit_logfire_model_call(record)
        return record

    def _build_success_record(
        self,
        meta: _CallMeta,
        *,
        usage: Any,
        new_msgs: Sequence[ModelMessage],
        ttft_ms: int | None,
    ) -> tuple[ModelCallRecord, int]:
        retry_count = _count_retries(new_msgs)
        provider, model_id, fallback_used = resolve_winning_model_info(
            new_msgs, primary_site=meta.site, tracker=meta.tracker
        )
        record = ModelCallRecord(
            call_id=meta.call_id,
            call_site=meta.call_site,
            provider=provider,
            model_id=model_id,
            prompt_version=meta.prompt_version,
            reasoning_effort=meta.site.reasoning_effort,
            input_tokens=int(usage.input_tokens or 0),
            cached_input_tokens=int(usage.cache_read_tokens or 0),
            output_tokens=int(usage.output_tokens or 0),
            ttft_ms=ttft_ms,
            latency_ms=max(0, int((time.perf_counter() - meta.t0) * 1000)),
            fallback_used=fallback_used,
            first_attempt_valid=(retry_count == 0),
            error=None,
            session_id=meta.session_id,
            created_at=meta.started_at,
        )
        return record, retry_count

    def _build_error_record(self, meta: _CallMeta, exc: Exception) -> ModelCallRecord:
        safe_error = redact_provider_error(f"{type(exc).__name__}: {exc}")
        return ModelCallRecord(
            call_id=meta.call_id,
            call_site=meta.call_site,
            provider=meta.site.provider,
            model_id=meta.site.model_id,
            prompt_version=meta.prompt_version,
            reasoning_effort=meta.site.reasoning_effort,
            input_tokens=0,
            output_tokens=0,
            latency_ms=max(0, int((time.perf_counter() - meta.t0) * 1000)),
            fallback_used=meta.tracker.fallback_used,
            first_attempt_valid=False,
            error=safe_error,
            session_id=meta.session_id,
            created_at=meta.started_at,
        )

    def _make_execution_error(self, meta: _CallMeta, record: ModelCallRecord, exc: Exception) -> ModelExecutionError:
        return ModelExecutionError(
            f"Model call {meta.call_id} failed at {meta.call_site} ({meta.site.model_id}): {type(exc).__name__}",
            call_record=record,
        )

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
        meta = self._start_call(call_site=call_site, prompt_version=prompt_version, session_id=session_id)
        try:
            result = agent.run_sync(
                user_prompt,
                deps=deps,
                model=self._build_model(meta, deps=deps),
                model_settings=self._settings_for(meta),
                message_history=list(message_history) if message_history else None,
                usage_limits=_usage_limits_for_site(call_site),
            )
            record, retry_count = self._build_success_record(
                meta, usage=result.usage, new_msgs=result.new_messages(), ttft_ms=None
            )
            return ModelRunResult(
                output=result.output, call_record=self._persist_record(record), retry_count=retry_count
            )
        except Exception as exc:
            err_record = self._persist_record(self._build_error_record(meta, exc))
            raise self._make_execution_error(meta, err_record, exc) from exc

    async def run_structured_async(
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
        meta = self._start_call(call_site=call_site, prompt_version=prompt_version, session_id=session_id)
        try:
            result = await agent.run(
                user_prompt,
                deps=deps,
                model=self._build_model(meta, deps=deps),
                model_settings=self._settings_for(meta),
                message_history=list(message_history) if message_history else None,
                usage_limits=_usage_limits_for_site(call_site),
            )
            record, retry_count = self._build_success_record(
                meta, usage=result.usage, new_msgs=result.new_messages(), ttft_ms=None
            )
            record = await asyncio.to_thread(self._persist_record, record)
            return ModelRunResult(output=result.output, call_record=record, retry_count=retry_count)
        except Exception as exc:
            err_record = await asyncio.to_thread(self._persist_record, self._build_error_record(meta, exc))
            raise self._make_execution_error(meta, err_record, exc) from exc

    async def run_structured_stream(
        self,
        *,
        agent: Agent[ReaderT, OutputT],
        user_prompt: str,
        deps: ReaderT,
        call_site: CallSite,
        prompt_version: str,
        session_id: SessionId | None = None,
        message_history: Sequence[ModelMessage] | None = None,
    ) -> AsyncIterator[StreamChunk[OutputT]]:
        """Stream status, delta, reset, and final validated output via `agent.run_stream_events()`."""
        meta = self._start_call(call_site=call_site, prompt_version=prompt_version, session_id=session_id)
        history_arg = list(message_history) if message_history else None
        try:
            outcome_box: list[StreamRunOutcome[OutputT]] = []
            async for chunk in stream_agent_events(
                agent=agent,
                user_prompt=user_prompt,
                deps=deps,
                model=self._build_model(meta, deps=deps),
                model_settings=self._settings_for(meta),
                message_history=history_arg,
                usage_limits=_usage_limits_for_site(call_site),
                t0=meta.t0,
                outcome_box=outcome_box,
            ):
                yield chunk

            if not outcome_box:
                raise RuntimeError("Event stream ended without producing a final AgentRunResultEvent.")
            outcome = outcome_box[-1]
            record, retry_count = self._build_success_record(
                meta,
                usage=outcome.result.usage,
                new_msgs=outcome.result.new_messages(),
                ttft_ms=outcome.ttft_ms,
            )
            record = await asyncio.to_thread(self._persist_record, record)
            run_result = ModelRunResult(output=outcome.result.output, call_record=record, retry_count=retry_count)
            yield StreamChunk(kind="final", output=outcome.result.output, is_final=True, result=run_result)
        except Exception as exc:
            err_record = await asyncio.to_thread(self._persist_record, self._build_error_record(meta, exc))
            raise self._make_execution_error(meta, err_record, exc) from exc
