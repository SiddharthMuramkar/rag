"""The model factory: one Pydantic AI model per agent role, live or offline.

- Offline (``settings.offline``): the deterministic FunctionModel for the role, from
  ``ragbot.ai.offline_models``. No key, no network.
- Live (Vercel AI Gateway): ``OpenAIChatModel`` through ``VercelProvider``, with provider-safe
  request settings (clean ``max_tokens``, ``thinking=False`` on default-thinking OpenAI and DeepSeek
  models, ``extra_body={"reasoning": {"effort": "none"}}`` on non-lite ``google/gemini-2.5-*``, and
  no ``temperature`` override) plus ``vercel_model_profile_for`` (prompted structured output for
  Gemini ``tutor`` and ``widget`` roles so arbitrary-prop A2UI JSON is never stripped by Gemini's
  function-calling schema compiler).
- Live (LithosAI): ``OpenAIChatModel`` through ``OpenAICompatibleProvider("lithosai")``. On
  DeepSeek models, the tutor thinks (``MAX_OUTPUT_TOKENS``, thinking enabled) and structured-output
  roles disable thinking (``COMPOSE_MAX_TOKENS``); ``model_profile_for`` configures ``max_tokens``
  and disables forced ``tool_choice`` while thinking is on.
- When ``settings.fallback_models`` is non-empty, ``build_model`` wraps primary and fallback models
  in ``FallbackModel``. Building models makes no network call.
- ``ModelPool`` shares one ``httpx2.AsyncClient`` across live roles for the lifetime of an async
  context manager (e.g., FastAPI lifespan) and closes it cleanly on exit.
"""

from __future__ import annotations

from types import TracebackType
from typing import Any

import httpx2
from pydantic_ai.models import Model, create_async_httpx2_client
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIChatModelSettings
from pydantic_ai.profiles.openai import OpenAIModelProfile
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider
from pydantic_ai.providers.vercel import VercelProvider

from ragbot.a2ui_composer import COMPOSE_MAX_TOKENS
from ragbot.ai.offline_models import offline_model
from ragbot.ai.schemas import MODEL_ROLES, ModelRole
from ragbot.answer import MAX_OUTPUT_TOKENS
from ragbot.config import (
    AI_GATEWAY_KEY,
    ENV_FILE,
    LITHOSAI_BASE_URL,
    LITHOSAI_KEY,
    LITHOSAI_MODEL,
    VERCEL_DEFAULT_MODEL,
    LiveProvider,
    MissingKeyError,
    Settings,
    resolve_provider,
)

LITHOSAI_PROVIDER_NAME = "lithosai"
VERCEL_PROVIDER_NAME = "vercel"
THINKING_ENABLED: dict[str, Any] = {"thinking": {"type": "enabled"}}
THINKING_DISABLED: dict[str, Any] = {"thinking": {"type": "disabled"}}
VERCEL_ROLE_MAX_TOKENS: dict[ModelRole, int] = {
    "tutor": 4096,
    "widget": COMPOSE_MAX_TOKENS,
    "assessment": COMPOSE_MAX_TOKENS,
    "judge": 1024,
}


def _is_deepseek_model(model_name: str | None) -> bool:
    effective = model_name or LITHOSAI_MODEL
    return "deepseek" in effective.lower()


def _is_vercel_deepseek_model(model_name: str | None) -> bool:
    return bool(model_name and "deepseek" in model_name.strip().lower())


def _is_gemini_model(model_name: str | None) -> bool:
    return bool(model_name and model_name.strip().lower().startswith("google/gemini-"))


def _is_default_thinking_openai_model(model_name: str | None) -> bool:
    if not model_name or not model_name.strip().lower().startswith("openai/"):
        return False
    profile = VercelProvider.model_profile(model_name.strip())
    return bool(profile and profile.get("thinking_enabled_by_default"))


def _is_non_lite_gemini_25(model_name: str | None) -> bool:
    if not model_name:
        return False
    lowered = model_name.strip().lower()
    return lowered.startswith("google/gemini-2.5-") and "lite" not in lowered


def vercel_model_profile_for(role: ModelRole, *, model_name: str | None = None) -> OpenAIModelProfile | None:
    """Optional profile override merged onto ``VercelProvider``'s model profile for ``role``.

    Gemini's function-calling schema compiler strips ``additionalProperties: true`` from open-ended
    ``dict[str, Any]`` tool parameters (causing ``WidgetSurfaceOutput.messages`` to serialize as
    empty ``{}`` items) and can truncate streamed ``final_result`` tool calls mid-sentence. Using
    prompted structured output for Gemini ``tutor`` and ``widget`` roles avoids both defects while
    preserving tool calling (e.g. ``fetch_additional_excerpts``) and incremental JSON streaming.
    """
    if _is_gemini_model(model_name) and role in ("tutor", "widget"):
        return OpenAIModelProfile(default_structured_output_mode="prompted")
    return None


def model_settings_for(
    role: ModelRole,
    *,
    provider: LiveProvider = "lithosai",
    model_name: str | None = None,
) -> OpenAIChatModelSettings:
    """Live request settings for a role, tailored to the provider and model."""
    if provider == "vercel":
        max_tokens = VERCEL_ROLE_MAX_TOKENS[role]
        if _is_default_thinking_openai_model(model_name) or _is_vercel_deepseek_model(model_name):
            return OpenAIChatModelSettings(max_tokens=max_tokens, thinking=False)
        if _is_non_lite_gemini_25(model_name):
            return OpenAIChatModelSettings(max_tokens=max_tokens, extra_body={"reasoning": {"effort": "none"}})
        return OpenAIChatModelSettings(max_tokens=max_tokens)

    max_tokens = MAX_OUTPUT_TOKENS if role == "tutor" else COMPOSE_MAX_TOKENS
    if _is_deepseek_model(model_name):
        extra_body = THINKING_ENABLED if role == "tutor" else THINKING_DISABLED
        return OpenAIChatModelSettings(max_tokens=max_tokens, extra_body=extra_body)
    return OpenAIChatModelSettings(max_tokens=max_tokens)


def model_profile_for(role: ModelRole, *, model_name: str | None = None) -> OpenAIModelProfile:
    """What LithosAI's endpoint accepts for a role, merged over the provider's default profile.

    - ``max_tokens``, not ``max_completion_tokens``: the endpoint silently ignores the latter, so the role's
      output budget would never apply.
    - Thinking is on by default for the tutor only on DeepSeek models (its ``extra_body`` turns it on),
      and a forced ``tool_choice`` is never sent while thinking is on: DeepSeek answers "Thinking mode does
      not support this tool_choice". The structured-output roles think not at all, so their output tool is
      still forced.
    """
    return OpenAIModelProfile(
        openai_chat_supports_max_completion_tokens=False,
        thinking_enabled_by_default=role == "tutor" and _is_deepseek_model(model_name),
        supports_forced_tool_choice_with_thinking=False,
    )


def _build_single_model(
    settings: Settings,
    *,
    provider_kind: LiveProvider,
    model_name: str,
    role: ModelRole,
    http_client: httpx2.AsyncClient | None,
) -> OpenAIChatModel:
    if provider_kind == "vercel":
        api_key = settings.ai_gateway_api_key
        assert api_key is not None
        if http_client is not None:
            vercel_provider = VercelProvider(
                api_key=api_key,
                base_url=settings.ai_gateway_base_url,
                http_client=http_client,
            )
        else:
            vercel_provider = VercelProvider(
                api_key=api_key,
                base_url=settings.ai_gateway_base_url,
            )
        return OpenAIChatModel(
            model_name,
            provider=vercel_provider,
            profile=vercel_model_profile_for(role, model_name=model_name),
            settings=model_settings_for(role, provider="vercel", model_name=model_name),
        )

    lithosai_key = settings.lithosai_api_key
    assert lithosai_key is not None
    lithosai_provider = OpenAICompatibleProvider(
        LITHOSAI_PROVIDER_NAME,
        base_url=LITHOSAI_BASE_URL,
        api_key=lithosai_key,
        http_client=http_client,
        profile=model_profile_for(role, model_name=model_name),
    )
    return OpenAIChatModel(
        model_name,
        provider=lithosai_provider,
        settings=model_settings_for(role, provider="lithosai", model_name=model_name),
    )


def build_model(
    settings: Settings,
    *,
    role: ModelRole,
    http_client: httpx2.AsyncClient | None = None,
) -> Model:
    """The model for ``role``. Raises MissingKeyError in live mode without the active provider's key,
    and ValueError for an unknown role."""
    if role not in MODEL_ROLES:
        raise ValueError(f"unknown model role {role!r}; expected one of {', '.join(MODEL_ROLES)}")
    if settings.offline:
        return offline_model(role)

    provider_kind = resolve_provider(settings)
    if provider_kind == "vercel":
        if not settings.ai_gateway_api_key:
            raise MissingKeyError(f"Missing {AI_GATEWAY_KEY}. Set it in {ENV_FILE} or the environment, then re-run.")
    else:
        if not settings.lithosai_api_key:
            alt_note = f" (or {AI_GATEWAY_KEY})" if settings.provider == "auto" else ""
            raise MissingKeyError(
                f"Missing {LITHOSAI_KEY}{alt_note}. Set it in {ENV_FILE} or the environment, then re-run."
            )

    primary_name = settings.model_for_role(role)
    primary = _build_single_model(
        settings,
        provider_kind=provider_kind,
        model_name=primary_name,
        role=role,
        http_client=http_client,
    )

    fallback_names: list[str] = []
    seen = {primary_name}
    for raw_name in settings.fallback_models:
        resolved_name = VERCEL_DEFAULT_MODEL if provider_kind == "vercel" and raw_name == LITHOSAI_MODEL else raw_name
        if resolved_name not in seen:
            seen.add(resolved_name)
            fallback_names.append(resolved_name)
    if not fallback_names:
        return primary

    fallbacks = [
        _build_single_model(
            settings,
            provider_kind=provider_kind,
            model_name=name,
            role=role,
            http_client=http_client,
        )
        for name in fallback_names
    ]
    return FallbackModel(primary, *fallbacks)


class ModelPool:
    """Lifespan-scoped pool that shares one ``httpx2.AsyncClient`` across live models.

    When entered via ``async with ModelPool(settings) as pool:``, every live role reuses a single
    pooled HTTP/2 client (and caches one model per role) until ``__aexit__`` closes it cleanly.
    Outside an active context manager, ``model(role)`` returns a fresh uncached model with its own
    per-call client so nothing leaks.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._http_client: httpx2.AsyncClient | None = None
        self._models: dict[ModelRole, Model] = {}
        self._entered = False

    @property
    def http_client(self) -> httpx2.AsyncClient | None:
        return self._http_client

    async def __aenter__(self) -> ModelPool:
        self._models.clear()
        if not self.settings.offline:
            self._http_client = create_async_httpx2_client()
        self._entered = True
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        client = self._http_client
        self._http_client = None
        self._models.clear()
        self._entered = False
        if client is not None:
            await client.aclose()

    def model(self, role: ModelRole) -> Model:
        if role not in MODEL_ROLES:
            raise ValueError(f"unknown model role {role!r}; expected one of {', '.join(MODEL_ROLES)}")
        if self.settings.offline:
            return offline_model(role)
        if not self._entered:
            return build_model(self.settings, role=role)
        cached = self._models.get(role)
        if cached is not None:
            return cached
        built = build_model(self.settings, role=role, http_client=self._http_client)
        self._models[role] = built
        return built


__all__ = [
    "LITHOSAI_PROVIDER_NAME",
    "VERCEL_PROVIDER_NAME",
    "VERCEL_ROLE_MAX_TOKENS",
    "ModelPool",
    "build_model",
    "model_profile_for",
    "model_settings_for",
    "vercel_model_profile_for",
]
