"""Provider SDK factory, LithosAI/Moonshot profiles, settings, and logged FallbackModel chains."""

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
from pydantic_ai.providers.moonshotai import MoonshotAIProvider
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider

from agent.adapters.offline_script import build_scripted_model
from agent.adapters.profiles import (
    _LithosJsonSchemaTransformer as _LithosJsonSchemaTransformer,
)
from agent.adapters.profiles import lithos_model_profile as lithos_model_profile
from agent.adapters.profiles import moonshot_model_profile as moonshot_model_profile
from agent.ports import (
    LITHOS_FLASH_FAST,
    LITHOS_FLASH_STD,
    LITHOS_FLASH_ULTRA,
    LITHOS_KIMI_PRO_ULTRA,
    CallSite,
    ModelSiteConfig,
    ScriptedReply,
)

logger = logging.getLogger(__name__)
_FLASH_TIERS = (LITHOS_FLASH_ULTRA, LITHOS_FLASH_FAST, LITHOS_FLASH_STD)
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


def build_model_settings(site: ModelSiteConfig, *, disable_sdk_retries: bool = False) -> OpenAIChatModelSettings | None:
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
        self.failures.append(f"{failed_model}: {type(exc).__name__}({exc})")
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
    site: ModelSiteConfig, *, fallback_model: ModelSiteConfig | None = None, call_site: CallSite | None = None
) -> list[ModelSiteConfig]:
    """List the models to try in order: slower LithosAI Flash tiers, then any cross-provider fallback."""
    if site.provider == "offline":
        return [site]
    slower: tuple[str, ...] = ()
    if site.provider == "lithos" and site.model_id in _FLASH_TIERS:
        slower = _FLASH_TIERS[_FLASH_TIERS.index(site.model_id) + 1 :]
    elif site.provider == "lithos" and site.model_id == LITHOS_KIMI_PRO_ULTRA and call_site == "tutor_deep":
        slower = _FLASH_TIERS
    candidates = [site, *(site.model_copy(update={"model_id": mid}) for mid in slower)]
    if fallback_model is not None and fallback_model.provider != "offline":
        if (fallback_model.provider, fallback_model.model_id) not in {(c.provider, c.model_id) for c in candidates}:
            candidates.append(
                fallback_model.model_copy(
                    update={
                        "max_tokens": fallback_model.max_tokens or site.max_tokens,
                        "timeout_s": fallback_model.timeout_s or site.timeout_s,
                    }
                )
            )
    return candidates


def _construct_single_model(
    site: ModelSiteConfig,
    *,
    call_site: CallSite,
    deps: Any,
    http_client: Any | None = None,
    use_lithos_transformer: bool = False,
) -> Model:
    if site.provider == "offline":
        if isinstance(deps, ScriptedReply):
            return build_scripted_model(deps)
        raise RuntimeError(f"Nothing can answer {call_site!r} without a provider: its deps have no scripted reply.")
    if not site.api_key_env:
        raise RuntimeError(f"Missing api_key_env configuration for provider {site.provider!r}.")
    api_key = os.getenv(site.api_key_env, "").strip()
    if not api_key:
        raise RuntimeError(f"Missing API key environment variable {site.api_key_env!r} for provider {site.provider!r}.")
    if site.provider == "lithos":
        if not site.base_url:
            raise RuntimeError("Missing base_url for provider 'lithos'.")
        profile = lithos_model_profile(use_lithos_transformer=use_lithos_transformer)
        provider = OpenAICompatibleProvider(
            "lithosai", base_url=site.base_url, api_key=api_key, http_client=http_client, profile=profile
        )
        return OpenAIChatModel(site.model_id, provider=provider, profile=profile)
    if site.provider == "moonshotai":
        kwargs: dict[str, Any] = {"api_key": api_key, "base_url": site.base_url}
        if http_client is not None:
            kwargs["http_client"] = http_client
        return OpenAIChatModel(site.model_id, provider=MoonshotAIProvider(**kwargs), profile=moonshot_model_profile())
    if site.provider == "openai":
        return OpenAIChatModel(site.model_id, provider=OpenAIProvider(api_key=api_key, http_client=http_client))
    if site.provider == "vercel_gateway":
        if not site.base_url:
            raise RuntimeError("Missing base_url for provider 'vercel_gateway'.")
        gateway = OpenAICompatibleProvider(
            "vercel_gateway", base_url=site.base_url, api_key=api_key, http_client=http_client
        )
        return OpenAIChatModel(site.model_id, provider=gateway)
    raise RuntimeError(f"Unsupported model provider {site.provider!r}.")


def construct_provider_model(
    site: ModelSiteConfig,
    *,
    call_site: CallSite,
    deps: Any,
    fallback_model: ModelSiteConfig | None = None,
    tracker: FallbackTracker | None = None,
    http_client: Any | None = None,
    use_lithos_transformer: bool = False,
) -> Model:
    """Instantiate a Pydantic AI Model or logged FallbackModel chain strictly inside agent/adapters/."""
    candidates = build_fallback_sites(site, fallback_model=fallback_model, call_site=call_site)
    models = [
        _construct_single_model(
            c, call_site=call_site, deps=deps, http_client=http_client, use_lithos_transformer=use_lithos_transformer
        )
        for c in candidates
    ]
    if len(models) == 1:
        return models[0]
    handler = tracker.should_fallback if tracker is not None else is_transient_provider_error
    return FallbackModel(models[0], *models[1:], fallback_on=handler)


def resolve_winning_model_info(
    messages: Sequence[ModelMessage], *, primary_site: ModelSiteConfig, tracker: FallbackTracker | None
) -> tuple[str, str, bool]:
    """Return `(provider, model_id, fallback_used)` reflecting the model that actually answered."""
    winning_model, winning_provider = primary_site.model_id, str(primary_site.provider)
    for msg in reversed(messages):
        if isinstance(msg, ModelResponse):
            if msg.model_name and primary_site.provider != "offline":
                winning_model = msg.model_name
            if msg.provider_name and primary_site.provider != "offline":
                winning_provider = _PROVIDER_NORMALIZE.get(msg.provider_name.lower(), msg.provider_name.lower())
            break
    used_fallback = bool(
        (tracker and tracker.fallback_used)
        or (
            primary_site.provider != "offline"
            and (winning_model != primary_site.model_id or winning_provider != primary_site.provider)
        )
    )
    return winning_provider, winning_model, used_fallback
