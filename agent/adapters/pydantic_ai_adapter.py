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

from agent.adapters.event_stream import StreamRunOutcome, stream_agent_events
from agent.adapters.provider_factory import (
    FallbackTracker,
    build_fallback_sites,
    build_model_settings,
    construct_provider_model,
    resolve_winning_model_info,
)
from agent.adapters.redaction import redact_provider_error
from agent.adapters.runtime_helpers import (
    count_retries,
    effective_site_for_call,
    emit_logfire_model_call,
    get_pooled_http_client,
    is_breakdown_prompt,
    maybe_log_breakdown_dropped,
    usage_limits_for_call,
)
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
_count_retries = count_retries
_emit_logfire_model_call = emit_logfire_model_call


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


class PydanticAIModelAdapter:
    """Implements ModelPort and StreamingModelPort via Pydantic AI with SQL + Logfire logging."""

    def __init__(
        self, *, config: ModelRoutingConfig | None = None, db: Database | None = None, http_client: Any | None = None
    ) -> None:
        self._config, self._db, self._http_client = config or ModelRoutingConfig.from_env(), db, http_client

    @property
    def config(self) -> ModelRoutingConfig:
        return self._config

    def _start_call(self, *, call_site: CallSite, prompt_version: str, session_id: SessionId | None) -> _CallMeta:
        site = effective_site_for_call(self._config.for_site(call_site), call_site, prompt_version)
        tracker = FallbackTracker(call_site=call_site, primary_provider=site.provider, primary_model_id=site.model_id)
        cid = f"mcall.{uuid4().hex[:16]}"
        return _CallMeta(
            cid, call_site, site, prompt_version, session_id, datetime.now(UTC), time.perf_counter(), tracker
        )

    def _build_model(self, meta: _CallMeta, *, deps: Any) -> Any:
        if _construct_provider_model is construct_provider_model:
            client = self._http_client or (get_pooled_http_client() if meta.site.provider != "offline" else None)
            use_lithos = is_breakdown_prompt(meta.prompt_version)
            return construct_provider_model(
                meta.site,
                call_site=meta.call_site,
                deps=deps,
                fallback_model=self._config.fallback_model,
                tracker=meta.tracker,
                http_client=client,
                use_lithos_transformer=use_lithos,
            )
        return _construct_provider_model(meta.site, call_site=meta.call_site, deps=deps)

    def _run_kwargs(self, meta: _CallMeta, deps: Any, history: Sequence[ModelMessage] | None) -> dict[str, Any]:
        chain = build_fallback_sites(meta.site, fallback_model=self._config.fallback_model, call_site=meta.call_site)
        return {
            "deps": deps,
            "model": self._build_model(meta, deps=deps),
            "model_settings": _build_model_settings(meta.site, disable_sdk_retries=len(chain) > 1),
            "message_history": list(history) if history else None,
            "usage_limits": usage_limits_for_call(meta.call_site, meta.prompt_version),
        }

    def _persist_record(self, record: ModelCallRecord, deps: Any = None) -> ModelCallRecord:
        if self._db is not None:
            record_model_call(self._db, record)
        _emit_logfire_model_call(record)
        if record.error is None and deps is not None:
            maybe_log_breakdown_dropped(
                call_id=record.call_id, call_site=record.call_site, session_id=record.session_id, deps=deps
            )
        return record

    def _make_record(
        self,
        meta: _CallMeta,
        prov: str,
        mid: str,
        fb: bool,
        ok: bool,
        usage: Any = None,
        ttft_ms: int | None = None,
        error: str | None = None,
    ) -> ModelCallRecord:
        return ModelCallRecord(
            call_id=meta.call_id,
            call_site=meta.call_site,
            provider=prov,
            model_id=mid,
            prompt_version=meta.prompt_version,
            reasoning_effort=meta.site.reasoning_effort,
            input_tokens=int(usage.input_tokens or 0) if usage is not None else 0,
            cached_input_tokens=int(usage.cache_read_tokens or 0) if usage is not None else 0,
            output_tokens=int(usage.output_tokens or 0) if usage is not None else 0,
            ttft_ms=ttft_ms,
            latency_ms=max(0, int((time.perf_counter() - meta.t0) * 1000)),
            fallback_used=fb,
            first_attempt_valid=ok,
            error=error,
            session_id=meta.session_id,
            created_at=meta.started_at,
        )

    def _finish(self, meta: _CallMeta, res: Any, ttft_ms: int | None) -> tuple[ModelCallRecord, int]:
        msgs = res.new_messages()
        retries = _count_retries(msgs)
        prov, mid, fb = resolve_winning_model_info(msgs, primary_site=meta.site, tracker=meta.tracker)
        return self._make_record(meta, prov, mid, fb, retries == 0, res.usage, ttft_ms), retries

    def _fail(self, meta: _CallMeta, exc: Exception, persisted: ModelCallRecord) -> ModelExecutionError:
        msg = f"Model call {meta.call_id} failed at {meta.call_site} ({meta.site.model_id}): {type(exc).__name__}"
        return ModelExecutionError(msg, call_record=persisted)

    def _err(self, meta: _CallMeta, exc: Exception) -> ModelCallRecord:
        safe = redact_provider_error(f"{type(exc).__name__}: {exc}")
        return self._make_record(
            meta, meta.site.provider, meta.site.model_id, meta.tracker.fallback_used, False, error=safe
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
            res = agent.run_sync(user_prompt, **self._run_kwargs(meta, deps, message_history))
            rec, retries = self._finish(meta, res, None)
            return ModelRunResult(output=res.output, call_record=self._persist_record(rec, deps), retry_count=retries)
        except Exception as exc:
            raise self._fail(meta, exc, self._persist_record(self._err(meta, exc))) from exc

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
            res = await agent.run(user_prompt, **self._run_kwargs(meta, deps, message_history))
            rec, retries = self._finish(meta, res, None)
            persisted = await asyncio.to_thread(self._persist_record, rec, deps)
            return ModelRunResult(output=res.output, call_record=persisted, retry_count=retries)
        except Exception as exc:
            raise self._fail(meta, exc, await asyncio.to_thread(self._persist_record, self._err(meta, exc))) from exc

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
        try:
            box: list[StreamRunOutcome[OutputT]] = []
            kw = self._run_kwargs(meta, deps, message_history)
            async for chunk in stream_agent_events(
                agent=agent, user_prompt=user_prompt, t0=meta.t0, outcome_box=box, **kw
            ):
                yield chunk
            if not box:
                raise RuntimeError("Event stream ended without producing a final AgentRunResultEvent.")
            out = box[-1]
            rec, retries = self._finish(meta, out.result, out.ttft_ms)
            persisted = await asyncio.to_thread(self._persist_record, rec, deps)
            run_res = ModelRunResult(output=out.result.output, call_record=persisted, retry_count=retries)
            yield StreamChunk(kind="final", output=out.result.output, is_final=True, result=run_res)
        except Exception as exc:
            raise self._fail(meta, exc, await asyncio.to_thread(self._persist_record, self._err(meta, exc))) from exc
