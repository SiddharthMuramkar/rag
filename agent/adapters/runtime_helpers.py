"""Loop-scoped httpx2 client pool, call-site limits/settings, retry counting, and Logfire helpers."""

from __future__ import annotations

import asyncio
import logging
import weakref
from collections.abc import Sequence
from typing import Any

import httpx2
import logfire
from pydantic_ai.messages import ModelMessage, RetryFeedbackPart, RetryPromptPart, ToolReturnPart
from pydantic_ai.usage import UsageLimits

from agent.adapters.provider_factory import logfire_ready
from agent.ports import CallSite, ModelSiteConfig
from core.domain import ModelCallRecord, SessionId

logger = logging.getLogger(__name__)
TUTOR_REQUEST_LIMIT = 4
BREAKDOWN_REQUEST_LIMIT = 5
BREAKDOWN_TOOL_CALLS_LIMIT = 2
FLASH_BREAKDOWN_MAX_TOKENS, FLASH_BREAKDOWN_TIMEOUT_S = 2400, 18.0
KIMI_BREAKDOWN_MAX_TOKENS, KIMI_BREAKDOWN_TIMEOUT_S = 4096, 40.0
_BREAKDOWN_OVERRIDES: dict[str, dict[str, object]] = {
    "tutor": {
        "max_tokens": FLASH_BREAKDOWN_MAX_TOKENS,
        "timeout_s": FLASH_BREAKDOWN_TIMEOUT_S,
        "reasoning_effort": "none",
    },
    "tutor_deep": {
        "max_tokens": KIMI_BREAKDOWN_MAX_TOKENS,
        "timeout_s": KIMI_BREAKDOWN_TIMEOUT_S,
        "reasoning_effort": "medium",
    },
}
_LOOP_CLIENTS: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx2.AsyncClient] = weakref.WeakKeyDictionary()


def is_breakdown_prompt(prompt_version: str) -> bool:
    """Return True for breakdown tutor calls (`breakdown_*`), which use tighter budgets and tool caps."""
    return prompt_version.startswith("breakdown_")


def usage_limits_for_call(call_site: CallSite, prompt_version: str) -> UsageLimits | None:
    """Return Pydantic AI UsageLimits calibrated for routine tutor vs breakdown tutor calls."""
    if is_breakdown_prompt(prompt_version):
        return UsageLimits(request_limit=BREAKDOWN_REQUEST_LIMIT, tool_calls_limit=BREAKDOWN_TOOL_CALLS_LIMIT)
    return UsageLimits(request_limit=TUTOR_REQUEST_LIMIT) if call_site in ("tutor", "tutor_deep") else None


def effective_site_for_call(site: ModelSiteConfig, call_site: CallSite, prompt_version: str) -> ModelSiteConfig:
    """Apply SPEC-v4 §6.2 per-attempt max_tokens, timeout_s, and reasoning_effort overrides for breakdown calls."""
    if not is_breakdown_prompt(prompt_version) or site.provider == "offline":
        return site
    override = _BREAKDOWN_OVERRIDES.get(call_site)
    return site.model_copy(update=override) if override is not None else site


def get_pooled_http_client() -> httpx2.AsyncClient | None:
    """Return a loop-scoped `httpx2.AsyncClient` when an event loop is running, else `None`."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return None
    client = _LOOP_CLIENTS.get(loop)
    if client is None or getattr(client, "is_closed", False):
        client = _LOOP_CLIENTS[loop] = httpx2.AsyncClient()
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


def emit_logfire_breakdown_dropped(
    *, call_id: str, call_site: str, session_id: SessionId | None, code: str, reason: str
) -> None:
    """Emit structured `breakdown_dropped` warning to Logfire when Layer 5 degrades a widget to prose."""
    if logfire_ready():
        logfire.warn(
            "breakdown_dropped", call_id=call_id, call_site=call_site, session_id=session_id, code=code, reason=reason
        )


def maybe_log_breakdown_dropped(*, call_id: str, call_site: str, session_id: SessionId | None, deps: Any) -> None:
    """Inspect deps after a breakdown run and emit Logfire telemetry if Layer 5 dropped the widget."""
    code = getattr(deps, "breakdown_dropped_code", None)
    if isinstance(code, str) and code:
        reason = str(getattr(deps, "breakdown_dropped_reason", "") or "")
        emit_logfire_breakdown_dropped(
            call_id=call_id, call_site=call_site, session_id=session_id, code=code, reason=reason
        )
