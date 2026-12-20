"""Loop-scoped httpx2 client pool, retry counting, and Logfire emission helpers for model adapters."""

from __future__ import annotations

import asyncio
import logging
import weakref
from collections.abc import Sequence

import httpx2
import logfire
from pydantic_ai.messages import ModelMessage, RetryFeedbackPart, RetryPromptPart, ToolReturnPart

from agent.adapters.provider_factory import logfire_ready
from core.domain import ModelCallRecord

logger = logging.getLogger(__name__)

_LOOP_CLIENTS: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx2.AsyncClient] = weakref.WeakKeyDictionary()


def get_pooled_http_client() -> httpx2.AsyncClient | None:
    """Return a loop-scoped `httpx2.AsyncClient` when an event loop is running, else `None`."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return None
    client = _LOOP_CLIENTS.get(loop)
    if client is None or getattr(client, "is_closed", False):
        client = httpx2.AsyncClient()
        _LOOP_CLIENTS[loop] = client
    return client


def count_retries(messages: Sequence[ModelMessage]) -> int:
    """Count validation/tool retry parts recorded in one Pydantic AI model run and log reasons."""
    reasons: list[str] = []
    for msg in messages:
        for part in msg.parts:
            if isinstance(part, (RetryPromptPart, RetryFeedbackPart)):
                reasons.append(str(part.content)[:160])
            elif isinstance(part, ToolReturnPart) and part.retry is not None:
                reasons.append(str(part.retry)[:160])
    if reasons:
        logger.warning("ModelRetry observed (count=%d): %s", len(reasons), " | ".join(reasons[:2]))
    return len(reasons)


def emit_logfire_model_call(record: ModelCallRecord) -> None:
    """Emit structured `model_call` telemetry to Logfire when initialized."""
    if not logfire_ready():
        return
    logfire.info(
        "model_call",
        call_id=record.call_id,
        call_site=record.call_site,
        provider=record.provider,
        model_id=record.model_id,
        prompt_version=record.prompt_version,
        reasoning_effort=record.reasoning_effort,
        input_tokens=record.input_tokens,
        cached_input_tokens=record.cached_input_tokens,
        output_tokens=record.output_tokens,
        ttft_ms=record.ttft_ms,
        latency_ms=record.latency_ms,
        fallback_used=record.fallback_used,
        first_attempt_valid=record.first_attempt_valid,
        error=record.error,
        session_id=record.session_id,
    )
