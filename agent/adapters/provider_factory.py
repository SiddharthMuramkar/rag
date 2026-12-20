"""Provider SDK factory, LithosAI/Moonshot profiles, settings, and logged FallbackModel chains (§6.1-§6.2)."""

from __future__ import annotations

import logging
import os
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

import logfire
from pydantic_ai.exceptions import ModelAPIError, ModelConnectionError, ModelHTTPError
from pydantic_ai.messages import ModelMessage, ModelResponse
from pydantic_ai.models import Model
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIChatModelSettings
from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer, OpenAIModelProfile
from pydantic_ai.providers.moonshotai import MoonshotAIProvider
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider

from agent.adapters.offline_adapter import build_offline_tutor_model
from agent.adapters.offline_assessment_models import build_offline_grader_model, build_offline_item_gen_model
from agent.adapters.offline_check_grader import build_offline_check_grader_model
from agent.check_grader import CheckGraderDeps
from agent.ports import (
    LITHOS_FLASH_FAST,
    LITHOS_FLASH_STD,
    LITHOS_FLASH_ULTRA,
    CallSite,
    ModelSiteConfig,
)
from agent.tutor_types import TutorDeps

logger = logging.getLogger(__name__)

_PROVIDER_NORMALIZE: dict[str, str] = {
    "lithosai": "lithos",
    "lithos": "lithos",
    "moonshotai": "moonshotai",
    "moonshot": "moonshotai",
    "openai": "openai",
    "vercel_gateway": "vercel_gateway",
    "function": "offline",
    "offline": "offline",
}


def lithos_model_profile() -> OpenAIModelProfile:
    """OpenAIModelProfile calibrated for LithosAI cumulative SSE usage, reasoning_content, and strict JSON."""
    return OpenAIModelProfile(
        openai_chat_streaming_repeats_usage_totals=True,
        openai_chat_thinking_field="reasoning_content",
        openai_chat_send_back_thinking_parts="field",
        supports_json_schema_output=True,
        supports_json_object_output=True,
        supports_forced_tool_choice=True,
        supports_thinking=True,
        openai_supports_reasoning=True,
        openai_supports_reasoning_effort_none=True,
        openai_chat_supports_max_reasoning_effort=True,
        json_schema_transformer=OpenAIJsonSchemaTransformer,
    )


def moonshot_model_profile() -> OpenAIModelProfile:
    """OpenAIModelProfile override for first-party MoonshotAI Kimi K3.x strict JSON and tool calling."""
    return OpenAIModelProfile(
        openai_chat_thinking_field="reasoning_content",
        openai_chat_send_back_thinking_parts="field",
        supports_json_schema_output=True,
        supports_json_object_output=True,
        supports_forced_tool_choice=True,
        supports_thinking=True,
        openai_supports_reasoning=True,
        openai_chat_supports_max_reasoning_effort=True,
        json_schema_transformer=OpenAIJsonSchemaTransformer,
    )


def build_model_settings(
    site: ModelSiteConfig,
    *,
    disable_sdk_retries: bool = False,
) -> OpenAIChatModelSettings | None:
    """Build explicit token, timeout, optional temperature, and reasoning settings for live calls."""
    if site.provider == "offline":
        return None
    settings: OpenAIChatModelSettings = {"timeout": site.timeout_s}
    if site.temperature is not None:
        settings["temperature"] = site.temperature
    if site.max_tokens is not None:
        settings["max_tokens"] = site.max_tokens
    if site.reasoning_effort is not None:
        settings["openai_reasoning_effort"] = site.reasoning_effort
    if disable_sdk_retries:
        settings["max_retries"] = 0
    return settings


def is_transient_provider_error(exc: Exception) -> bool:
    """Return True only for retryable transient provider failures (408/429/5xx/connection/timeout)."""
    if isinstance(exc, ModelHTTPError):
        return exc.status_code in (408, 429) or exc.status_code >= 500
    if isinstance(exc, (ModelConnectionError, TimeoutError)):
        return True
    if isinstance(exc, ModelAPIError):
        return "timeout" in str(exc).lower() or "overloaded" in str(exc).lower()
    return "timeout" in type(exc).__name__.lower()


def logfire_ready() -> bool:
    """Return True when Logfire has been configured, avoiding noisy warnings in isolated unit tests."""
    return bool(getattr(logfire.DEFAULT_LOGFIRE_INSTANCE.config, "_initialized", False))


@dataclass
class FallbackTracker:
    """Tracks transient provider failures during one FallbackModel execution and logs every cascade."""

    call_site: CallSite
    primary_provider: str
    primary_model_id: str
    failures: list[str] = field(default_factory=list)

    @property
    def fallback_used(self) -> bool:
        return bool(self.failures)

    def should_fallback(self, exc: Exception) -> bool:
        if not is_transient_provider_error(exc):
            return False
        failed_model = getattr(exc, "model_name", self.primary_model_id)
        summary = f"{failed_model}: {type(exc).__name__}({exc})"
        self.failures.append(summary)
        logger.warning(
            "Model fallback triggered at call_site=%s after transient failure on %s: %s",
            self.call_site,
            failed_model,
            exc,
        )
        if logfire_ready():
            logfire.warn(
                "model_fallback_triggered",
                call_site=self.call_site,
                primary_provider=self.primary_provider,
                primary_model_id=self.primary_model_id,
                failed_model_id=failed_model,
                error_type=type(exc).__name__,
                error_message=str(exc),
            )
        return True


def build_fallback_sites(
    site: ModelSiteConfig,
    *,
    fallback_model: ModelSiteConfig | None = None,
) -> list[ModelSiteConfig]:
    """Expand LithosAI Flash tiers (ultra -> fast -> base) and append optional cross-provider fallback."""
    if site.provider == "offline":
        return [site]
    candidates: list[ModelSiteConfig] = [site]
    if site.provider == "lithos":
        if site.model_id == LITHOS_FLASH_ULTRA:
            candidates.append(site.model_copy(update={"model_id": LITHOS_FLASH_FAST}))
            candidates.append(site.model_copy(update={"model_id": LITHOS_FLASH_STD}))
        elif site.model_id == LITHOS_FLASH_FAST:
            candidates.append(site.model_copy(update={"model_id": LITHOS_FLASH_STD}))
    if fallback_model is not None and fallback_model.provider != "offline":
        seen = {(c.provider, c.model_id) for c in candidates}
        if (fallback_model.provider, fallback_model.model_id) not in seen:
            merged = fallback_model.model_copy(
                update={
                    "max_tokens": fallback_model.max_tokens or site.max_tokens,
                    "timeout_s": fallback_model.timeout_s or site.timeout_s,
                }
            )
            candidates.append(merged)
    return candidates


def _construct_single_model(
    site: ModelSiteConfig,
    *,
    call_site: CallSite,
    deps: Any,
    http_client: Any | None = None,
) -> Model:
    if site.provider == "offline":
        if call_site in ("tutor", "tutor_deep") and isinstance(deps, TutorDeps):
            return build_offline_tutor_model(deps)
        if call_site == "check_grading" or isinstance(deps, CheckGraderDeps):
            return build_offline_check_grader_model(deps)
        if call_site == "rubric_grading":
            return build_offline_grader_model(deps)
        if call_site == "item_generation":
            return build_offline_item_gen_model(deps)
        raise RuntimeError(f"Offline FunctionModel not implemented for call_site={call_site!r}.")

    if not site.api_key_env:
        raise RuntimeError(f"Missing api_key_env configuration for provider {site.provider!r}.")
    api_key = os.getenv(site.api_key_env, "").strip()
    if not api_key:
        raise RuntimeError(f"Missing API key environment variable {site.api_key_env!r} for provider {site.provider!r}.")

    if site.provider == "lithos":
        if not site.base_url:
            raise RuntimeError("Missing base_url for provider 'lithos'.")
        profile = lithos_model_profile()
        lithos_provider = OpenAICompatibleProvider(
            "lithosai",
            base_url=site.base_url,
            api_key=api_key,
            http_client=http_client,
            profile=profile,
        )
        return OpenAIChatModel(site.model_id, provider=lithos_provider, profile=profile)

    if site.provider == "moonshotai":
        profile = moonshot_model_profile()
        moonshot_provider = (
            MoonshotAIProvider(api_key=api_key, base_url=site.base_url, http_client=http_client)
            if http_client is not None
            else MoonshotAIProvider(api_key=api_key, base_url=site.base_url)
        )
        return OpenAIChatModel(site.model_id, provider=moonshot_provider, profile=profile)

    if site.provider == "openai":
        openai_provider = OpenAIProvider(api_key=api_key, http_client=http_client)
        return OpenAIChatModel(site.model_id, provider=openai_provider)

    if site.provider == "vercel_gateway":
        if not site.base_url:
            raise RuntimeError("Missing base_url for provider 'vercel_gateway'.")
        gateway_provider = OpenAICompatibleProvider(
            "vercel_gateway",
            base_url=site.base_url,
            api_key=api_key,
            http_client=http_client,
        )
        return OpenAIChatModel(site.model_id, provider=gateway_provider)

    raise RuntimeError(f"Unsupported model provider {site.provider!r}.")


def construct_provider_model(
    site: ModelSiteConfig,
    *,
    call_site: CallSite,
    deps: Any,
    fallback_model: ModelSiteConfig | None = None,
    tracker: FallbackTracker | None = None,
    http_client: Any | None = None,
) -> Model:
    """Instantiate a Pydantic AI Model or logged FallbackModel chain strictly inside agent/adapters/."""
    candidates = build_fallback_sites(site, fallback_model=fallback_model)
    models = [
        _construct_single_model(candidate, call_site=call_site, deps=deps, http_client=http_client)
        for candidate in candidates
    ]
    if len(models) == 1:
        return models[0]
    handler = tracker.should_fallback if tracker is not None else is_transient_provider_error
    return FallbackModel(models[0], *models[1:], fallback_on=handler)


def resolve_winning_model_info(
    messages: Sequence[ModelMessage],
    *,
    primary_site: ModelSiteConfig,
    tracker: FallbackTracker | None,
) -> tuple[str, str, bool]:
    """Return `(provider, model_id, fallback_used)` reflecting the model that actually answered."""
    winning_model = primary_site.model_id
    winning_provider: str = primary_site.provider
    for msg in reversed(messages):
        if isinstance(msg, ModelResponse):
            if msg.model_name and primary_site.provider != "offline":
                winning_model = msg.model_name
            if msg.provider_name and primary_site.provider != "offline":
                normalized = _PROVIDER_NORMALIZE.get(msg.provider_name.lower(), msg.provider_name.lower())
                winning_provider = normalized
            break
    used_fallback = bool(
        (tracker and tracker.fallback_used)
        or (
            primary_site.provider != "offline"
            and (winning_model != primary_site.model_id or winning_provider != primary_site.provider)
        )
    )
    return winning_provider, winning_model, used_fallback
