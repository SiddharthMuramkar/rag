"""Provider routing, env precedence, FallbackModel failover, ModelPool lifecycle, costs, and schemas."""

from __future__ import annotations

import asyncio
import json
import os
import socket
from pathlib import Path
from typing import Any

import httpx2
import pytest
from pydantic_ai import Agent
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.function import FunctionModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider
from pydantic_ai.providers.vercel import VercelProvider

from ragbot.a2ui_composer import COMPOSE_MAX_TOKENS
from ragbot.ai.offline_models import offline_model
from ragbot.ai.provider import (
    LITHOSAI_PROVIDER_NAME,
    THINKING_DISABLED,
    THINKING_ENABLED,
    VERCEL_PROVIDER_NAME,
    VERCEL_ROLE_MAX_TOKENS,
    ModelPool,
    build_model,
    model_profile_for,
    model_settings_for,
    vercel_model_profile_for,
)
from ragbot.ai.schemas import MODEL_ROLES, AdaptiveWidgetDirective, GroundingVerdict, ModelRole, TutorTurnOutput
from ragbot.answer import MAX_OUTPUT_TOKENS
from ragbot.config import (
    AI_GATEWAY_KEY,
    LITHOSAI_BASE_URL,
    LITHOSAI_KEY,
    LITHOSAI_MODEL,
    VERCEL_AI_GATEWAY_BASE_URL,
    VERCEL_DEFAULT_MODEL,
    MissingKeyError,
    Settings,
    load_env_file,
    provider_label,
    require_keys,
    resolve_provider,
)
from ragbot.observability import (
    LITHOSAI_RATES_PER_MILLION_USD,
    MODEL_RATES_PER_MILLION_USD,
    estimate_cost_usd,
)


def _final_result_completion(model_name: str, args: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "created": 0,
        "model": model_name,
        "choices": [
            {
                "index": 0,
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": "call_1",
                            "type": "function",
                            "function": {"name": "final_result", "arguments": json.dumps(args)},
                        }
                    ],
                },
            }
        ],
        "usage": {"prompt_tokens": 12, "completion_tokens": 6, "total_tokens": 18},
    }


# --- env file precedence --------------------------------------------------------------------------


def test_load_env_file_precedence_os_over_env_local_over_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_local_file = tmp_path / ".env.local"
    env_file.write_text(
        "AI_GATEWAY_API_KEY=from-env\nLITHOSAI_API_KEY=lithos-from-env\nRAGBOT_PROVIDER=lithosai\n",
        encoding="utf-8",
    )
    env_local_file.write_text(
        "AI_GATEWAY_API_KEY=from-local\nRAGBOT_PROVIDER=vercel\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("RAGBOT_PROVIDER", "auto")

    load_env_file(env_file)

    assert os.environ["RAGBOT_PROVIDER"] == "auto"  # os.environ wins over .env.local and .env
    assert os.environ["AI_GATEWAY_API_KEY"] == "from-local"  # .env.local wins over .env
    assert os.environ["LITHOSAI_API_KEY"] == "lithos-from-env"  # .env fills keys absent from .env.local


def test_load_env_file_accepts_explicit_local_path_and_ignores_missing_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    custom_local = tmp_path / "override.env"
    custom_local.write_text("AI_GATEWAY_API_KEY=explicit-local\n", encoding="utf-8")

    load_env_file(tmp_path / "missing.env", local_path=custom_local)

    assert os.environ["AI_GATEWAY_API_KEY"] == "explicit-local"


# --- config invariants, provider resolution, key fallback chain & require_keys --------------------


def test_default_answer_model_and_parallel_widgets_invariants() -> None:
    assert Settings().answer_model == LITHOSAI_MODEL
    assert Settings.from_env({}).answer_model == LITHOSAI_MODEL
    assert Settings().parallel_widgets is False
    assert Settings.from_env({}).parallel_widgets is False
    assert Settings.from_env({"RAGBOT_PARALLEL_WIDGETS": "1"}).parallel_widgets is True
    assert Settings.from_env({"RAGBOT_PARALLEL_WIDGETS": "true"}).parallel_widgets is True
    assert Settings.from_env({"RAGBOT_PARALLEL_WIDGETS": "0"}).parallel_widgets is False
    assert Settings.from_env({}).ai_gateway_base_url == VERCEL_AI_GATEWAY_BASE_URL
    assert (
        Settings.from_env({"AI_GATEWAY_BASE_URL": " https://custom.gateway.test/v1 "}).ai_gateway_base_url
        == "https://custom.gateway.test/v1"
    )


def test_ai_gateway_key_fallback_chain() -> None:
    assert (
        Settings.from_env(
            {
                "AI_GATEWAY_API_KEY": "primary-key",
                "VERCEL_AI_GATEWAY_API_KEY": "secondary-key",
                "VERCEL_OIDC_TOKEN": "oidc-token",
            }
        ).ai_gateway_api_key
        == "primary-key"
    )
    assert (
        Settings.from_env(
            {
                "AI_GATEWAY_API_KEY": "   ",
                "VERCEL_AI_GATEWAY_API_KEY": "secondary-key",
                "VERCEL_OIDC_TOKEN": "oidc-token",
            }
        ).ai_gateway_api_key
        == "secondary-key"
    )
    assert Settings.from_env({"VERCEL_OIDC_TOKEN": "oidc-token"}).ai_gateway_api_key == "oidc-token"
    assert Settings.from_env({"VERCEL_OIDC_TOKEN": "  "}).ai_gateway_api_key is None


@pytest.mark.parametrize(
    ("env", "expected_provider", "expected_label"),
    [
        ({}, "lithosai", "LithosAI"),
        ({"LITHOSAI_API_KEY": "li"}, "lithosai", "LithosAI"),
        ({"AI_GATEWAY_API_KEY": "vg"}, "vercel", "Vercel AI Gateway"),
        ({"AI_GATEWAY_API_KEY": "vg", "LITHOSAI_API_KEY": "li"}, "vercel", "Vercel AI Gateway"),
        (
            {"RAGBOT_PROVIDER": "auto", "VERCEL_OIDC_TOKEN": "oidc", "LITHOSAI_API_KEY": "li"},
            "vercel",
            "Vercel AI Gateway",
        ),
        ({"RAGBOT_PROVIDER": "vercel", "LITHOSAI_API_KEY": "li"}, "vercel", "Vercel AI Gateway"),
        ({"RAGBOT_PROVIDER": "lithosai", "AI_GATEWAY_API_KEY": "vg"}, "lithosai", "LithosAI"),
        ({"RAGBOT_PROVIDER": "  VERCEL  "}, "vercel", "Vercel AI Gateway"),
    ],
)
def test_resolve_provider_and_label(env: dict[str, str], expected_provider: str, expected_label: str) -> None:
    settings = Settings.from_env(env)
    assert resolve_provider(settings) == expected_provider
    assert provider_label(settings) == expected_label


def test_invalid_provider_choice_is_rejected() -> None:
    with pytest.raises(ValueError, match="RAGBOT_PROVIDER"):
        Settings.from_env({"RAGBOT_PROVIDER": "bedrock"})
    with pytest.raises(ValueError, match="RAGBOT_PROVIDER"):
        Settings(provider="bedrock")  # type: ignore[arg-type]


def test_require_keys_for_auto_vercel_and_lithosai() -> None:
    # Auto mode preserves exact PINECONE_API_KEY and LITHOSAI_API_KEY match and notes AI_GATEWAY_API_KEY
    with pytest.raises(MissingKeyError, match=r"PINECONE_API_KEY and LITHOSAI_API_KEY.*AI_GATEWAY_API_KEY"):
        require_keys(Settings())

    # Auto mode passes with Pinecone + Vercel key (no LithosAI key needed)
    require_keys(Settings.from_env({"PINECONE_API_KEY": "pc", "AI_GATEWAY_API_KEY": "vg"}))

    # Explicit vercel mode requires AI_GATEWAY_API_KEY even if LITHOSAI_API_KEY is set
    with pytest.raises(MissingKeyError, match=AI_GATEWAY_KEY) as vercel_exc:
        require_keys(
            Settings.from_env({"PINECONE_API_KEY": "pc", "LITHOSAI_API_KEY": "li", "RAGBOT_PROVIDER": "vercel"})
        )
    assert LITHOSAI_KEY not in str(vercel_exc.value)

    # Explicit lithosai mode requires LITHOSAI_API_KEY even if AI_GATEWAY_API_KEY is set
    with pytest.raises(MissingKeyError, match=LITHOSAI_KEY) as lithos_exc:
        require_keys(
            Settings.from_env({"PINECONE_API_KEY": "pc", "AI_GATEWAY_API_KEY": "vg", "RAGBOT_PROVIDER": "lithosai"})
        )
    assert AI_GATEWAY_KEY not in str(lithos_exc.value)


# --- per-role model resolution --------------------------------------------------------------------


def test_model_for_role_translation_and_overrides() -> None:
    vercel_default = Settings.from_env({"AI_GATEWAY_API_KEY": "vg"})
    assert vercel_default.answer_model == LITHOSAI_MODEL
    assert {vercel_default.model_for_role(role) for role in MODEL_ROLES} == {VERCEL_DEFAULT_MODEL}

    lithos_default = Settings.from_env({"LITHOSAI_API_KEY": "li"})
    assert {lithos_default.model_for_role(role) for role in MODEL_ROLES} == {LITHOSAI_MODEL}

    per_role = Settings.from_env(
        {
            "AI_GATEWAY_API_KEY": "vg",
            "RAGBOT_ANSWER_MODEL": "google/gemini-2.5-flash",
            "RAGBOT_TUTOR_MODEL": "deepseek/deepseek-v4.1-flash",
            "RAGBOT_WIDGET_MODEL": "openai/gpt-5-mini",
            "RAGBOT_ASSESSMENT_MODEL": "google/gemini-2.5-flash-lite",
            "RAGBOT_JUDGE_MODEL": "anthropic/claude-haiku-4.5",
        }
    )
    assert per_role.model_for_role("tutor") == "deepseek/deepseek-v4.1-flash"
    assert per_role.model_for_role("widget") == "openai/gpt-5-mini"
    assert per_role.model_for_role("assessment") == "google/gemini-2.5-flash-lite"
    assert per_role.model_for_role("judge") == "anthropic/claude-haiku-4.5"

    partial = Settings.from_env(
        {
            "AI_GATEWAY_API_KEY": "vg",
            "RAGBOT_ANSWER_MODEL": "google/gemini-2.5-flash",
            "RAGBOT_JUDGE_MODEL": "anthropic/claude-haiku-4.5",
        }
    )
    assert partial.model_for_role("tutor") == "google/gemini-2.5-flash"
    assert partial.model_for_role("widget") == "google/gemini-2.5-flash"
    assert partial.model_for_role("judge") == "anthropic/claude-haiku-4.5"


# --- provider-safe model settings & profiles ------------------------------------------------------


@pytest.mark.parametrize("role", MODEL_ROLES)
def test_provider_safe_settings_for_vercel_and_lithosai(role: ModelRole) -> None:
    # Vercel Anthropic & Gemini Flash Lite & GPT-4o-mini: clean max_tokens, no extra_body, no temperature
    for model_name in (
        "anthropic/claude-haiku-4.5",
        "google/gemini-2.5-flash-lite",
        "openai/gpt-4o-mini",
    ):
        cfg = model_settings_for(role, provider="vercel", model_name=model_name)
        assert cfg == {"max_tokens": VERCEL_ROLE_MAX_TOKENS[role]}
        assert "extra_body" not in cfg
        assert "temperature" not in cfg
        assert "thinking" not in cfg

    # Vercel DeepSeek & default-thinking OpenAI models: thinking=False, no extra_body, no temperature
    for model_name in (VERCEL_DEFAULT_MODEL, "openai/gpt-5-mini"):
        cfg = model_settings_for(role, provider="vercel", model_name=model_name)
        assert cfg == {"max_tokens": VERCEL_ROLE_MAX_TOKENS[role], "thinking": False}
        assert "temperature" not in cfg
        assert "extra_body" not in cfg

    # Vercel non-lite Gemini 2.5: extra_body reasoning effort none, no temperature
    gem_cfg = model_settings_for(role, provider="vercel", model_name="google/gemini-2.5-flash")
    assert gem_cfg == {
        "max_tokens": VERCEL_ROLE_MAX_TOKENS[role],
        "extra_body": {"reasoning": {"effort": "none"}},
    }
    assert "temperature" not in gem_cfg

    # Vercel Gemini tutor/widget roles use prompted structured output to avoid tool-schema stripping; judge/assessment stay default
    for gemini_model in ("google/gemini-2.5-flash", "google/gemini-2.5-flash-lite"):
        prof = vercel_model_profile_for(role, model_name=gemini_model)
        if role in ("tutor", "widget"):
            assert prof is not None and prof.get("default_structured_output_mode") == "prompted"
        else:
            assert prof is None
    assert vercel_model_profile_for(role, model_name=VERCEL_DEFAULT_MODEL) is None

    # LithosAI DeepSeek keeps DeepSeek thinking extra_body
    lithos_ds = model_settings_for(role, provider="lithosai", model_name=LITHOSAI_MODEL)
    expected_tokens = MAX_OUTPUT_TOKENS if role == "tutor" else COMPOSE_MAX_TOKENS
    expected_extra = THINKING_ENABLED if role == "tutor" else THINKING_DISABLED
    assert lithos_ds == {"max_tokens": expected_tokens, "extra_body": expected_extra}

    # LithosAI non-DeepSeek drops DeepSeek extra_body
    lithos_other = model_settings_for(role, provider="lithosai", model_name="qwen/qwen-2.5-72b")
    assert lithos_other == {"max_tokens": expected_tokens}
    assert "extra_body" not in lithos_other


def test_model_profile_for_lithosai_deepseek_vs_non_deepseek() -> None:
    tutor_ds = model_profile_for("tutor")
    assert tutor_ds.get("openai_chat_supports_max_completion_tokens") is False
    assert tutor_ds.get("thinking_enabled_by_default") is True
    assert tutor_ds.get("supports_forced_tool_choice_with_thinking") is False

    widget_ds = model_profile_for("widget")
    assert widget_ds.get("thinking_enabled_by_default") is False

    tutor_non_ds = model_profile_for("tutor", model_name="qwen/qwen-2.5-72b")
    assert tutor_non_ds.get("thinking_enabled_by_default") is False


def test_vercel_wire_payloads_for_gpt5_mini_and_gemini_25_flash() -> None:
    async def _run(model_name: str) -> dict[str, Any]:
        captured: list[dict[str, Any]] = []

        async def handler(request: httpx2.Request) -> httpx2.Response:
            assert request.url.host == httpx2.URL(VERCEL_AI_GATEWAY_BASE_URL).host
            captured.append(json.loads(request.content))
            return httpx2.Response(
                200,
                json=_final_result_completion(model_name, {"grounded": True, "reason": "Supported."}),
            )

        settings = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-test", "RAGBOT_ANSWER_MODEL": model_name})
        async with httpx2.AsyncClient(transport=httpx2.MockTransport(handler)) as client:
            model = build_model(settings, role="judge", http_client=client)
            agent: Agent[None, GroundingVerdict] = Agent(model, output_type=GroundingVerdict)
            result = await agent.run("Verify grounding.")
            assert result.output == GroundingVerdict(grounded=True, reason="Supported.")
        return captured[0]

    gpt5_body = asyncio.run(_run("openai/gpt-5-mini"))
    assert gpt5_body["model"] == "openai/gpt-5-mini"
    assert gpt5_body["reasoning_effort"] == "minimal"
    assert "temperature" not in gpt5_body
    assert "thinking" not in gpt5_body

    gemini_body = asyncio.run(_run("google/gemini-2.5-flash"))
    assert gemini_body["model"] == "google/gemini-2.5-flash"
    assert gemini_body["reasoning"] == {"effort": "none"}
    assert "temperature" not in gemini_body
    assert "thinking" not in gemini_body

    deepseek_body = asyncio.run(_run(VERCEL_DEFAULT_MODEL))
    assert deepseek_body["model"] == VERCEL_DEFAULT_MODEL
    assert deepseek_body["reasoning_effort"] == "none"
    assert "temperature" not in deepseek_body
    assert "thinking" not in deepseek_body


# --- build_model & FallbackModel failover ---------------------------------------------------------


def test_build_model_vercel_lithosai_offline_and_missing_keys() -> None:
    offline_settings = Settings.from_env(
        {"RAGBOT_OFFLINE": "1", "AI_GATEWAY_API_KEY": "vg", "RAGBOT_FALLBACK_MODELS": "openai/gpt-5-mini"}
    )
    for role in MODEL_ROLES:
        model = build_model(offline_settings, role=role)
        assert isinstance(model, FunctionModel)
        assert model is offline_model(role)

    vercel_settings = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-secret"})
    v_model = build_model(vercel_settings, role="tutor")
    assert isinstance(v_model, OpenAIChatModel)
    assert v_model.system == VERCEL_PROVIDER_NAME
    assert isinstance(v_model._provider, VercelProvider)
    assert v_model.base_url.rstrip("/") == VERCEL_AI_GATEWAY_BASE_URL
    assert v_model.model_name == VERCEL_DEFAULT_MODEL
    assert v_model.client.api_key == "vg-secret"

    # Fallback list containing only the primary model does not wrap in FallbackModel
    dup_fallback = Settings.from_env(
        {"AI_GATEWAY_API_KEY": "vg-secret", "RAGBOT_FALLBACK_MODELS": f"{VERCEL_DEFAULT_MODEL}, {LITHOSAI_MODEL}"}
    )
    assert isinstance(build_model(dup_fallback, role="tutor"), OpenAIChatModel)

    with pytest.raises(MissingKeyError, match=AI_GATEWAY_KEY):
        build_model(Settings.from_env({"RAGBOT_PROVIDER": "vercel"}), role="tutor")

    with pytest.raises(MissingKeyError, match=LITHOSAI_KEY):
        build_model(Settings.from_env({"RAGBOT_PROVIDER": "lithosai", "AI_GATEWAY_API_KEY": "vg"}), role="tutor")


def test_fallback_model_fails_over_on_http_503_and_reports_winning_model_name() -> None:
    seen_models: list[str] = []

    async def handler(request: httpx2.Request) -> httpx2.Response:
        assert request.url.host == httpx2.URL(VERCEL_AI_GATEWAY_BASE_URL).host
        body = json.loads(request.content)
        seen_models.append(body["model"])
        if body["model"] == "deepseek/deepseek-v4.1-flash":
            return httpx2.Response(503, json={"error": {"message": "upstream overloaded"}})
        return httpx2.Response(
            200,
            json=_final_result_completion(
                "google/gemini-2.5-flash",
                {"grounded": True, "reason": "Verified by fallback."},
            ),
        )

    settings = Settings.from_env(
        {
            "AI_GATEWAY_API_KEY": "vg-fallback",
            "RAGBOT_FALLBACK_MODELS": "google/gemini-2.5-flash, openai/gpt-5-mini",
        }
    )

    async def _run() -> Any:
        async with httpx2.AsyncClient(transport=httpx2.MockTransport(handler)) as client:
            model = build_model(settings, role="judge", http_client=client)
            assert isinstance(model, FallbackModel)
            assert [m.model_name for m in model.models] == [
                "deepseek/deepseek-v4.1-flash",
                "google/gemini-2.5-flash",
                "openai/gpt-5-mini",
            ]
            agent: Agent[None, GroundingVerdict] = Agent(model, output_type=GroundingVerdict)
            return await agent.run("Check grounding.", model_settings={"max_retries": 0})

    result = asyncio.run(_run())
    assert seen_models == ["deepseek/deepseek-v4.1-flash", "google/gemini-2.5-flash"]
    assert result.output == GroundingVerdict(grounded=True, reason="Verified by fallback.")
    assert result.response.model_name == "google/gemini-2.5-flash"


# --- ModelPool client reuse & shutdown close ------------------------------------------------------


def test_model_pool_reuses_client_across_roles_and_closes_on_exit() -> None:
    settings = Settings.from_env(
        {
            "AI_GATEWAY_API_KEY": "vg-pool",
            "RAGBOT_FALLBACK_MODELS": "google/gemini-2.5-flash",
        }
    )

    async def _exercise() -> None:
        pool = ModelPool(settings)
        # Outside context manager: returns fresh uncached models per call, holds no pooled client
        uncached_a = pool.model("tutor")
        uncached_b = pool.model("tutor")
        assert uncached_a is not uncached_b
        assert pool.http_client is None

        # Inside context manager: shares one httpx2.AsyncClient across roles & fallbacks, caches per role
        async with pool as entered:
            assert entered is pool
            shared_client = pool.http_client
            assert isinstance(shared_client, httpx2.AsyncClient)
            assert not shared_client.is_closed

            tutor_1 = pool.model("tutor")
            tutor_2 = pool.model("tutor")
            widget = pool.model("widget")
            assert tutor_1 is tutor_2
            assert isinstance(tutor_1, FallbackModel)
            assert isinstance(widget, FallbackModel)

            for fb_model in (*tutor_1.models, *widget.models):
                assert isinstance(fb_model, OpenAIChatModel)
                assert fb_model.client._client is shared_client

        # Shutdown closes shared client and clears cache
        assert shared_client.is_closed
        assert pool.http_client is None

        # Re-entry creates a brand-new open client
        async with pool:
            second_client = pool.http_client
            assert second_client is not None
            assert second_client is not shared_client
            assert not second_client.is_closed
        assert second_client.is_closed

    asyncio.run(_exercise())


def test_model_pool_offline_and_unknown_role() -> None:
    async def _exercise() -> None:
        pool = ModelPool(Settings(offline=True))
        async with pool:
            assert pool.http_client is None
            for role in MODEL_ROLES:
                assert pool.model(role) is offline_model(role)
            with pytest.raises(ValueError, match="unknown model role"):
                pool.model("poet")  # type: ignore[arg-type]

    asyncio.run(_exercise())


# --- observability cost rates & clamping ----------------------------------------------------------


@pytest.mark.parametrize(
    ("model_name", "expected_usd"),
    [
        (LITHOSAI_MODEL, (500_000 * 0.15 + 500_000 * 0.003 + 1_000_000 * 0.60) / 1_000_000),
        (VERCEL_DEFAULT_MODEL, (500_000 * 0.15 + 500_000 * 0.003 + 1_000_000 * 0.60) / 1_000_000),
        ("google/gemini-2.5-flash", (500_000 * 0.30 + 500_000 * 0.03 + 1_000_000 * 2.50) / 1_000_000),
        ("google/gemini-2.5-flash-lite", (500_000 * 0.10 + 500_000 * 0.01 + 1_000_000 * 0.40) / 1_000_000),
        ("openai/gpt-5-mini", (500_000 * 0.25 + 500_000 * 0.025 + 1_000_000 * 2.00) / 1_000_000),
        ("anthropic/claude-haiku-4.5", (500_000 * 1.00 + 500_000 * 0.10 + 1_000_000 * 5.00) / 1_000_000),
    ],
)
def test_estimate_cost_usd_covers_all_provider_models(model_name: str, expected_usd: float) -> None:
    assert LITHOSAI_RATES_PER_MILLION_USD is MODEL_RATES_PER_MILLION_USD
    cost = estimate_cost_usd(
        model_name,
        input_tokens=1_000_000,
        cached_input_tokens=500_000,
        output_tokens=1_000_000,
    )
    assert cost == pytest.approx(expected_usd)


def test_estimate_cost_usd_clamps_uncached_input_and_returns_none_for_unknown() -> None:
    # cached_input_tokens exceeding input_tokens must clamp uncached_input to 0 (never negative)
    clamped = estimate_cost_usd(
        "openai/gpt-5-mini",
        input_tokens=100,
        cached_input_tokens=500,
        output_tokens=0,
    )
    assert clamped == pytest.approx((500 * 0.025) / 1_000_000)
    assert clamped is not None and clamped >= 0.0
    assert estimate_cost_usd("unknown/model", input_tokens=100, cached_input_tokens=0, output_tokens=50) is None


# --- TutorTurnOutput compact schema & Python compatibility ----------------------------------------


def test_tutor_turn_output_skips_widget_fields_in_json_schema_and_keeps_python_compat() -> None:
    raw_schema = TutorTurnOutput.model_json_schema()
    prop_keys = list(raw_schema["properties"].keys())
    assert prop_keys[0] == "answer_markdown"
    assert "recommended_widget" not in raw_schema["properties"]
    assert "adaptive_widget" not in raw_schema["properties"]
    assert "$defs" not in raw_schema
    assert set(raw_schema["required"]) == set(prop_keys)

    transformed = OpenAIJsonSchemaTransformer(raw_schema).walk()
    assert len(json.dumps(transformed, separators=(",", ":"))) < 1300
    assert len(json.dumps(raw_schema, separators=(",", ":"))) < 1500

    # Backward-compatible Python instantiation and dict validation still accept both fields
    directive = {
        "widget": "FormulaBreakdownCard",
        "calculator_preset": "wacc",
        "reason": "Shows each piece cleanly.",
        "simplification_angle": "formula_parts",
        "focus_concept": "WACC",
    }
    validated = TutorTurnOutput.model_validate(
        {
            "answer_markdown": "WACC blends debt and equity costs.",
            "used_excerpt_numbers": [1],
            "is_refusal": False,
            "recommended_widget": "ValuationCalculator",
            "confusion_detected": True,
            "adaptive_widget": directive,
        }
    )
    assert validated.recommended_widget == "ValuationCalculator"
    assert validated.adaptive_widget == AdaptiveWidgetDirective(**directive)

    minimal = TutorTurnOutput(answer_markdown="Plain reply.", used_excerpt_numbers=[], is_refusal=False)
    assert minimal.recommended_widget is None
    assert minimal.adaptive_widget is None


# --- secret redaction & dry zero-socket wiring ----------------------------------------------------


def test_settings_repr_redacts_all_secrets() -> None:
    secrets = {
        "PINECONE_API_KEY": "pc-super-secret",
        "LITHOSAI_API_KEY": "li-super-secret",
        "AI_GATEWAY_API_KEY": "vg-super-secret",
        "DATABASE_URL": "postgresql://u:db-super-secret@host/db",
        "RAGBOT_BFF_HMAC_SECRET": "hmac-super-secret",
        "LOGFIRE_TOKEN": "lf-super-secret",
    }
    rendered = repr(Settings.from_env(secrets))
    for secret in secrets.values():
        assert secret not in rendered


def test_dry_zero_socket_wiring_for_vercel_lithosai_fallbacks_and_pool(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("wiring attempted to open a network socket")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket.socket, "connect_ex", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)

    vercel_settings = Settings.from_env(
        {
            "AI_GATEWAY_API_KEY": "vg-dry",
            "RAGBOT_FALLBACK_MODELS": "google/gemini-2.5-flash,openai/gpt-5-mini",
        }
    )
    lithos_settings = Settings.from_env({"LITHOSAI_API_KEY": "li-dry"})

    async def _wire() -> None:
        async with ModelPool(vercel_settings) as vercel_pool, ModelPool(lithos_settings) as lithos_pool:
            for role in MODEL_ROLES:
                v_model = vercel_pool.model(role)
                assert isinstance(v_model, FallbackModel)
                assert all(
                    isinstance(m, OpenAIChatModel) and isinstance(m._provider, VercelProvider) for m in v_model.models
                )
                l_model = lithos_pool.model(role)
                assert isinstance(l_model, OpenAIChatModel)
                assert isinstance(l_model._provider, OpenAICompatibleProvider)
                assert l_model.system == LITHOSAI_PROVIDER_NAME
                assert l_model.base_url.rstrip("/") == LITHOSAI_BASE_URL

    asyncio.run(_wire())
