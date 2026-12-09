"""The model factory: one Pydantic AI model per agent role, live or offline.

- Offline (``settings.offline``): the deterministic FunctionModel for the role, from
  ``ragbot.ai.offline_models``. No key, no network.
- Live: ``OpenAIChatModel`` on LithosAI through ``OpenAICompatibleProvider("lithosai")``. The tutor
  thinks (``MAX_OUTPUT_TOKENS``, thinking enabled); the widget composer, the assessment writer and the
  grounding judge return structured JSON with thinking disabled (``COMPOSE_MAX_TOKENS``), so no output
  budget is spent on a reasoning trace. Building the model makes no network call.

LithosAI serves DeepSeek models behind DeepSeek's Chat Completions format, so each role's model profile
says what that endpoint accepts (``model_profile_for``): the output budget goes out as ``max_tokens`` (the
endpoint ignores ``max_completion_tokens``), and the output tool is never forced while thinking is on
(DeepSeek rejects a forced ``tool_choice`` in thinking mode).
"""

from __future__ import annotations

from typing import Any

from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIChatModelSettings
from pydantic_ai.profiles.openai import OpenAIModelProfile
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider

from ragbot.a2ui_composer import COMPOSE_MAX_TOKENS
from ragbot.ai.offline_models import offline_model
from ragbot.ai.schemas import MODEL_ROLES, ModelRole
from ragbot.answer import MAX_OUTPUT_TOKENS
from ragbot.config import ENV_FILE, LITHOSAI_BASE_URL, LITHOSAI_KEY, MissingKeyError, Settings

LITHOSAI_PROVIDER_NAME = "lithosai"
THINKING_ENABLED: dict[str, Any] = {"thinking": {"type": "enabled"}}
THINKING_DISABLED: dict[str, Any] = {"thinking": {"type": "disabled"}}


def model_settings_for(role: ModelRole) -> OpenAIChatModelSettings:
    """Live request settings for a role: the tutor reasons; the structured-output roles do not."""
    if role == "tutor":
        return OpenAIChatModelSettings(max_tokens=MAX_OUTPUT_TOKENS, extra_body=THINKING_ENABLED)
    return OpenAIChatModelSettings(max_tokens=COMPOSE_MAX_TOKENS, extra_body=THINKING_DISABLED)


def model_profile_for(role: ModelRole) -> OpenAIModelProfile:
    """What LithosAI's DeepSeek endpoint accepts for a role, merged over the provider's default profile.

    - ``max_tokens``, not ``max_completion_tokens``: the endpoint silently ignores the latter, so the role's
      output budget would never apply.
    - Thinking is on by default for the tutor only (its ``extra_body`` turns it on), and a forced
      ``tool_choice`` is never sent while thinking is on: DeepSeek answers "Thinking mode does not support
      this tool_choice". The structured-output roles think not at all, so their output tool is still forced.
    """
    return OpenAIModelProfile(
        openai_chat_supports_max_completion_tokens=False,
        thinking_enabled_by_default=role == "tutor",
        supports_forced_tool_choice_with_thinking=False,
    )


def build_model(settings: Settings, *, role: ModelRole) -> Model:
    """The model for ``role``. Raises MissingKeyError in live mode without LITHOSAI_API_KEY, and
    ValueError for an unknown role."""
    if role not in MODEL_ROLES:
        raise ValueError(f"unknown model role {role!r}; expected one of {', '.join(MODEL_ROLES)}")
    if settings.offline:
        return offline_model(role)
    if not settings.lithosai_api_key:
        raise MissingKeyError(f"Missing {LITHOSAI_KEY}. Set it in {ENV_FILE} or the environment, then re-run.")
    provider = OpenAICompatibleProvider(
        LITHOSAI_PROVIDER_NAME,
        base_url=LITHOSAI_BASE_URL,
        api_key=settings.lithosai_api_key,
        profile=model_profile_for(role),
    )
    return OpenAIChatModel(settings.answer_model, provider=provider, settings=model_settings_for(role))


__all__ = ["LITHOSAI_PROVIDER_NAME", "build_model", "model_profile_for", "model_settings_for"]
