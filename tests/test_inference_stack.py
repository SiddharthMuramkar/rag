"""Which model answers, what happens when it can't, and what is written down about every call."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import BaseModel

from agent.ports import ModelRoutingConfig, ModelSiteConfig


class Reply(BaseModel):
    """What the stand-in models below write."""

    say: list[str]


class Reader:
    """What a tutor brings along to read its own half-written replies. This one waits for the whole reply."""

    def read_partial(self, raw_json: str) -> None:
        return None


def _clear_model_env(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = (
        "RAGBOT_OFFLINE",
        "RAGBOT_PROVIDER",
        "VERCEL_ENV",
        "DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS",
        "OPENAI_API_KEY",
        "VERCEL_AI_GATEWAY_API_KEY",
        "AI_GATEWAY_API_KEY",
        "LITHOSAI_API_KEY",
        "LITHOS_API_KEY",
        "LITHOSAI_BASE_URL",
        "LITHOS_BASE_URL",
        "MOONSHOTAI_API_KEY",
        "MOONSHOTAI_BASE_URL",
        "TUTOR_MODEL",
        "TUTOR_DEEP_MODEL",
        "FALLBACK_MODEL",
        "TUTOR_MAX_TOKENS",
        "TUTOR_TIMEOUT_S",
        "TUTOR_REASONING_EFFORT",
        "TUTOR_DEEP_MAX_TOKENS",
        "TUTOR_DEEP_TIMEOUT_S",
        "TUTOR_DEEP_REASONING_EFFORT",
    )
    for key in keys:
        monkeypatch.delenv(key, raising=False)


def test_both_tutors_have_a_model_and_limits_without_any_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")

    cfg = ModelRoutingConfig.from_env()

    assert cfg.tutor.provider == "lithos"
    assert cfg.tutor.model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
    assert cfg.tutor.reasoning_effort == "none"
    assert cfg.tutor.max_tokens == 1600
    assert cfg.tutor.timeout_s == 25.0
    assert cfg.tutor.temperature is None

    assert cfg.tutor_deep.provider == "lithos"
    assert cfg.tutor_deep.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert cfg.tutor_deep.reasoning_effort == "high"
    assert cfg.tutor_deep.max_tokens == 8192
    assert cfg.tutor_deep.timeout_s == 60.0

    assert cfg.for_site("tutor") == cfg.tutor
    assert cfg.for_site("tutor_deep") == cfg.tutor_deep


def test_no_implicit_openai_api_key_sniffing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Having OPENAI_API_KEY in env without explicit provider/model config must NEVER route to OpenAI."""
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-should-not-be-sniffed")

    cfg = ModelRoutingConfig.from_env()
    for site in (cfg.tutor, cfg.tutor_deep):
        assert site.provider == "offline"


def test_offline_wins_over_every_model_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("TUTOR_MODEL", "openai:gpt-4o-mini")
    monkeypatch.setenv("FALLBACK_MODEL", "openai:gpt-4o-mini")

    cfg = ModelRoutingConfig.from_env()
    assert [site.provider for site in cfg.all_sites()] == ["offline", "offline"]
    assert cfg.fallback_model is None


def test_a_job_without_a_model_says_so() -> None:
    """The website has no judge. Only the tutor exam sets one."""
    with pytest.raises(ValueError, match="rubric_grading"):
        ModelRoutingConfig.offline_defaults().for_site("rubric_grading")


def test_production_unconfigured_fails_fast_even_with_openai_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Production without explicit RAGBOT_PROVIDER or site models fails fast instead of offline fallback."""
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-should-not-be-sniffed")

    with pytest.raises(RuntimeError, match="offline model defaults|explicit model"):
        ModelRoutingConfig.from_env()


def test_explicit_provider_prefixes_moonshotai_and_fallback_model(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "lithos-k")
    monkeypatch.setenv("TUTOR_DEEP_MODEL", "moonshotai:kimi-k3-thinking")
    monkeypatch.setenv("TUTOR_DEEP_REASONING_EFFORT", "max")
    monkeypatch.setenv("TUTOR_MODEL", "lithos:moonshotai/Kimi-K3.1-Pro-ultra")
    monkeypatch.setenv("FALLBACK_MODEL", "openai:gpt-4o-mini")

    cfg = ModelRoutingConfig.from_env()
    assert cfg.tutor_deep.provider == "moonshotai"
    assert cfg.tutor_deep.model_id == "kimi-k3-thinking"
    assert cfg.tutor_deep.reasoning_effort == "max"
    assert cfg.tutor_deep.api_key_env == "MOONSHOTAI_API_KEY"
    assert cfg.tutor_deep.base_url == "https://api.moonshot.ai/v1"

    assert cfg.tutor.provider == "lithos"
    assert cfg.tutor.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"

    assert cfg.fallback_model is not None
    assert cfg.fallback_model.provider == "openai"
    assert cfg.fallback_model.model_id == "gpt-4o-mini"
    assert cfg.fallback_model.api_key_env == "OPENAI_API_KEY"


def test_model_site_config_optional_temperature_and_expanded_reasoning_efforts() -> None:
    site = ModelSiteConfig(
        provider="lithos",
        model_id="moonshotai/Kimi-K3.1-Pro-ultra",
        reasoning_effort="max",
    )
    assert site.temperature is None
    assert site.reasoning_effort == "max"

    site_none = ModelSiteConfig(
        provider="lithos",
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-ultra",
        reasoning_effort="none",
        temperature=0.2,
    )
    assert site_none.reasoning_effort == "none"
    assert site_none.temperature == 0.2


def _make_lithos_sse_bytes(
    model_id: str, content: str, *, prompt_tokens: int, cached_tokens: int, output_tokens: int
) -> bytes:
    """Build a realistic LithosAI SSE response that repeats cumulative usage on every chunk."""
    import json

    parts = [content[i : i + 18] for i in range(0, len(content), 18)] or [content]
    chunks: list[dict[str, object]] = [
        {
            "id": "chatcmpl-test",
            "object": "chat.completion.chunk",
            "created": 1700000000,
            "model": model_id,
            "choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}, "finish_reason": None}],
        }
    ]
    for idx, piece in enumerate(parts, start=1):
        cum_out = max(1, int(output_tokens * idx / len(parts)))
        chunks.append(
            {
                "id": "chatcmpl-test",
                "object": "chat.completion.chunk",
                "created": 1700000000,
                "model": model_id,
                "choices": [{"index": 0, "delta": {"content": piece}, "finish_reason": None}],
                "usage": {
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": cum_out,
                    "total_tokens": prompt_tokens + cum_out,
                    "prompt_tokens_details": {"cached_tokens": cached_tokens},
                },
            }
        )
    chunks.append(
        {
            "id": "chatcmpl-test",
            "object": "chat.completion.chunk",
            "created": 1700000000,
            "model": model_id,
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
        }
    )
    chunks.append(
        {
            "id": "chatcmpl-test",
            "object": "chat.completion.chunk",
            "created": 1700000000,
            "model": model_id,
            "choices": [],
            "usage": {
                "prompt_tokens": prompt_tokens,
                "completion_tokens": output_tokens,
                "total_tokens": prompt_tokens + output_tokens,
                "prompt_tokens_details": {"cached_tokens": cached_tokens},
            },
        }
    )
    return ("".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n").encode()


def test_build_model_settings_and_moonshot_provider_profile(monkeypatch: pytest.MonkeyPatch) -> None:
    from pydantic_ai.models.openai import OpenAIChatModel
    from pydantic_ai.providers.moonshotai import MoonshotAIProvider

    from agent.adapters.provider_factory import (
        build_model_settings,
        construct_provider_model,
        lithos_model_profile,
        moonshot_model_profile,
    )

    monkeypatch.setenv("MOONSHOTAI_API_KEY", "test-moonshot-key")

    assert build_model_settings(ModelSiteConfig(provider="offline", model_id="offline/x")) is None

    kimi_site = ModelSiteConfig(
        provider="moonshotai",
        model_id="kimi-k3-thinking",
        base_url="https://api.moonshot.ai/v1",
        api_key_env="MOONSHOTAI_API_KEY",
        max_tokens=6000,
        timeout_s=90.0,
        reasoning_effort="max",
    )
    settings = build_model_settings(kimi_site)
    assert settings is not None
    assert "temperature" not in settings
    assert settings["max_tokens"] == 6000
    assert settings["timeout"] == 90.0
    assert settings["openai_reasoning_effort"] == "max"

    model = construct_provider_model(kimi_site, call_site="tutor_deep", deps=None)
    assert isinstance(model, OpenAIChatModel)
    assert isinstance(model._provider, MoonshotAIProvider)
    assert model.profile["supports_json_schema_output"] is True
    assert model.profile["supports_forced_tool_choice"] is True
    assert model.profile["openai_chat_supports_max_reasoning_effort"] is True

    lp = lithos_model_profile()
    assert lp["openai_chat_streaming_repeats_usage_totals"] is True
    assert lp["openai_chat_thinking_field"] == "reasoning_content"
    assert lp["openai_chat_send_back_thinking_parts"] == "field"
    assert lp["supports_json_schema_output"] is True

    mp = moonshot_model_profile()
    assert mp["supports_json_schema_output"] is True
    assert mp["supports_forced_tool_choice"] is True


@pytest.mark.anyio
async def test_lithosai_sse_cumulative_usage_deduplicated_and_telemetry_persisted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Repeated cumulative SSE usage chunks on LithosAI must not inflate input/cached/output token counts."""
    import httpx2
    from pydantic_ai import Agent, NativeOutput

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from core.loader import load_curriculum
    from persistence.db import Database
    from persistence.migrator import apply_migrations
    from persistence.model_calls import list_model_calls
    from persistence.seed import seed_baseline_rows

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")

    reply_json = Reply(say=["Cash coming in today beats a promise of cash next year."]).model_dump_json()

    def handler(request: httpx2.Request) -> httpx2.Response:
        sse = _make_lithos_sse_bytes(
            "deepseek-ai/DeepSeek-V4.1-Flash-ultra",
            reply_json,
            prompt_tokens=1200,
            cached_tokens=960,
            output_tokens=42,
        )
        return httpx2.Response(200, headers={"content-type": "text/event-stream"}, content=sse)

    db = Database("sqlite:///:memory:")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
    try:
        adapter = PydanticAIModelAdapter(config=ModelRoutingConfig.from_env(), db=db, http_client=http_client)
        agent: Agent[Reader, Reply] = Agent(None, output_type=NativeOutput(Reply, strict=True))
        final_chunk = None
        async for chunk in adapter.run_structured_stream(
            agent=agent,
            user_prompt="Explain time value of money",
            deps=Reader(),
            call_site="tutor",
            prompt_version="tutor_v4",
            session_id="session.1_00_preview",
        ):
            if chunk.is_final:
                final_chunk = chunk

        assert final_chunk is not None and final_chunk.result is not None
        rec = final_chunk.result.call_record
        assert rec.input_tokens == 1200
        assert rec.cached_input_tokens == 960
        assert rec.output_tokens == 42
        assert rec.provider == "lithos"
        assert rec.reasoning_effort == "none"
        assert rec.ttft_ms is not None and rec.ttft_ms >= 0
        assert rec.fallback_used is False

        stored = list_model_calls(db, session_id="session.1_00_preview")
        assert len(stored) == 1
        assert stored[0].input_tokens == 1200
        assert stored[0].cached_input_tokens == 960
        assert stored[0].output_tokens == 42
        assert stored[0].provider == "lithos"
        assert stored[0].reasoning_effort == "none"
        assert stored[0].ttft_ms == rec.ttft_ms
        assert stored[0].fallback_used is False
    finally:
        await http_client.aclose()
        db.close()


@pytest.mark.anyio
async def test_fallback_model_cascades_on_429_503_and_timeout_and_logs_fallback(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Transient 429/503/timeout cascades ultra -> fast -> base -> FALLBACK_MODEL and persists fallback_used=True."""
    import json
    import logging

    import httpx2
    from pydantic_ai import Agent, NativeOutput

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from core.loader import load_curriculum
    from persistence.db import Database
    from persistence.migrator import apply_migrations
    from persistence.model_calls import list_model_calls
    from persistence.seed import seed_baseline_rows

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")
    monkeypatch.setenv("FALLBACK_MODEL", "openai:gpt-4o-mini")
    monkeypatch.setenv("OPENAI_API_KEY", "test-openai-key")

    attempted_models: list[str] = []
    reply_json = Reply(say=["Recovered via fallback model."]).model_dump_json()

    def handler(request: httpx2.Request) -> httpx2.Response:
        body = json.loads(request.content.decode())
        model_id = body["model"]
        attempted_models.append(model_id)
        if model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra":
            return httpx2.Response(429, json={"error": {"message": "rate_limit_exceeded", "type": "rate_limit_error"}})
        if model_id == "deepseek-ai/DeepSeek-V4.1-Flash-fast":
            return httpx2.Response(503, json={"error": {"message": "provider_overloaded", "type": "server_error"}})
        if model_id == "deepseek-ai/DeepSeek-V4.1-Flash":
            raise httpx2.ReadTimeout("simulated provider timeout")
        sse = _make_lithos_sse_bytes(model_id, reply_json, prompt_tokens=300, cached_tokens=0, output_tokens=15)
        return httpx2.Response(200, headers={"content-type": "text/event-stream"}, content=sse)

    db = Database("sqlite:///:memory:")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
    try:
        adapter = PydanticAIModelAdapter(config=ModelRoutingConfig.from_env(), db=db, http_client=http_client)
        agent: Agent[Reader, Reply] = Agent(None, output_type=NativeOutput(Reply, strict=True))
        with caplog.at_level(logging.WARNING):
            final_chunk = None
            async for chunk in adapter.run_structured_stream(
                agent=agent,
                user_prompt="Test fallback",
                deps=Reader(),
                call_site="tutor",
                prompt_version="tutor_v4",
                session_id="session.1_00_preview",
            ):
                if chunk.is_final:
                    final_chunk = chunk

        assert attempted_models == [
            "deepseek-ai/DeepSeek-V4.1-Flash-ultra",
            "deepseek-ai/DeepSeek-V4.1-Flash-fast",
            "deepseek-ai/DeepSeek-V4.1-Flash",
            "gpt-4o-mini",
        ]
        assert final_chunk is not None and final_chunk.result is not None
        rec = final_chunk.result.call_record
        assert rec.fallback_used is True
        assert rec.model_id == "gpt-4o-mini"
        assert rec.provider == "openai"
        assert rec.error is None
        assert any("fallback" in r.getMessage().lower() for r in caplog.records)

        stored = list_model_calls(db, session_id="session.1_00_preview")
        assert len(stored) == 1
        assert stored[0].fallback_used is True
        assert stored[0].model_id == "gpt-4o-mini"
        assert stored[0].provider == "openai"
    finally:
        await http_client.aclose()
        db.close()


@pytest.mark.anyio
async def test_fallback_exhaustion_raises_model_execution_error_and_logs_call_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When every provider in the FallbackModel chain fails, error is logged with call_id and raised visibly."""
    import httpx2
    from pydantic_ai import Agent, NativeOutput

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from agent.ports import ModelExecutionError
    from core.loader import load_curriculum
    from persistence.db import Database
    from persistence.migrator import apply_migrations
    from persistence.model_calls import list_model_calls
    from persistence.seed import seed_baseline_rows

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")

    def handler(_request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(503, json={"error": {"message": "upstream overloaded"}})

    db = Database("sqlite:///:memory:")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
    try:
        adapter = PydanticAIModelAdapter(config=ModelRoutingConfig.from_env(), db=db, http_client=http_client)
        agent: Agent[Reader, Reply] = Agent(None, output_type=NativeOutput(Reply, strict=True))
        with pytest.raises(ModelExecutionError) as exc_info:
            async for _ in adapter.run_structured_stream(
                agent=agent,
                user_prompt="Will exhaust",
                deps=Reader(),
                call_site="tutor",
                prompt_version="tutor_v4",
                session_id="session.1_00_preview",
            ):
                pass

        err = exc_info.value
        assert err.call_record.call_id.startswith("mcall.")
        assert err.call_record.first_attempt_valid is False
        assert err.call_record.fallback_used is True
        assert err.call_record.error is not None

        stored = list_model_calls(db, session_id="session.1_00_preview")
        assert len(stored) == 1
        assert stored[0].call_id == err.call_record.call_id
        assert stored[0].fallback_used is True
        assert stored[0].error is not None
    finally:
        await http_client.aclose()
        db.close()


def test_model_call_emits_telemetry_fields_to_logfire(monkeypatch: pytest.MonkeyPatch) -> None:
    """_emit_logfire_model_call emits provider, reasoning_effort, cached_input_tokens, ttft_ms, fallback_used."""
    from datetime import UTC, datetime

    import agent.adapters.pydantic_ai_adapter as adapter_mod
    import agent.adapters.runtime_helpers as runtime_helpers_mod
    from core.domain import ModelCallRecord

    logged: list[tuple[str, dict[str, object]]] = []
    monkeypatch.setattr(runtime_helpers_mod, "logfire_ready", lambda: True)
    monkeypatch.setattr(
        runtime_helpers_mod.logfire,
        "info",
        lambda msg, **kwargs: logged.append((msg, kwargs)),
    )
    record = ModelCallRecord(
        call_id="mcall.logfire1",
        call_site="tutor",
        provider="lithosai",
        model_id="DeepSeek-V4.1-Flash-fast",
        prompt_version="tutor_v4",
        reasoning_effort="none",
        input_tokens=400,
        cached_input_tokens=300,
        output_tokens=60,
        ttft_ms=215,
        latency_ms=640,
        fallback_used=True,
        first_attempt_valid=True,
        error=None,
        session_id="session.1_00_preview",
        created_at=datetime.now(UTC),
    )
    adapter_mod._emit_logfire_model_call(record)
    assert len(logged) == 1
    msg, attrs = logged[0]
    assert msg == "model_call"
    assert attrs["provider"] == "lithosai"
    assert attrs["reasoning_effort"] == "none"
    assert attrs["cached_input_tokens"] == 300
    assert attrs["ttft_ms"] == 215
    assert attrs["fallback_used"] is True


def test_dev_traces_api_reports_telemetry_fields_and_summary_metrics() -> None:
    """/api/dev/calls and /api/dev/sessions/{id}/trace expose TTFT, cache-hit rate, reasoning effort, fallback health."""
    from datetime import UTC, datetime, timedelta

    from fastapi.testclient import TestClient

    from api.app import create_app
    from core.domain import ModelCallRecord
    from persistence.model_calls import record_model_call

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    t0 = datetime.now(UTC)
    try:
        record_model_call(
            app.state.db,
            ModelCallRecord(
                call_id="mcall.trace_1",
                call_site="tutor",
                provider="lithosai",
                model_id="DeepSeek-V4.1-Flash-ultra",
                prompt_version="tutor_v4",
                reasoning_effort="none",
                input_tokens=1000,
                cached_input_tokens=800,
                output_tokens=120,
                ttft_ms=200,
                latency_ms=700,
                fallback_used=False,
                first_attempt_valid=True,
                error=None,
                session_id=sid,
                created_at=t0,
            ),
        )
        record_model_call(
            app.state.db,
            ModelCallRecord(
                call_id="mcall.trace_2",
                call_site="tutor_deep",
                provider="lithosai",
                model_id="DeepSeek-V4.1-Flash-fast",
                prompt_version="tutor_v4",
                reasoning_effort="low",
                input_tokens=1000,
                cached_input_tokens=200,
                output_tokens=150,
                ttft_ms=600,
                latency_ms=1100,
                fallback_used=True,
                first_attempt_valid=True,
                error=None,
                session_id=sid,
                created_at=t0 + timedelta(seconds=1),
            ),
        )
        record_model_call(
            app.state.db,
            ModelCallRecord(
                call_id="mcall.trace_3",
                call_site="tutor",
                provider="lithosai",
                model_id="DeepSeek-V4.1-Flash-ultra",
                prompt_version="tutor_v4",
                reasoning_effort="none",
                input_tokens=0,
                cached_input_tokens=0,
                output_tokens=0,
                ttft_ms=None,
                latency_ms=900,
                fallback_used=True,
                first_attempt_valid=False,
                error="ModelHTTPError: 503 overloaded",
                session_id=sid,
                created_at=t0 + timedelta(seconds=2),
            ),
        )
        with TestClient(app) as client:
            calls_res = client.get(f"/api/dev/calls?session_id={sid}&limit=20")
            assert calls_res.status_code == 200
            calls_data = calls_res.json()
            assert len(calls_data["model_calls"]) == 3
            summary = calls_data["summary"]
            assert summary["total_calls"] == 3
            assert summary["error_count"] == 1
            assert summary["fallback_count"] == 2
            assert summary["fallback_rate"] == pytest.approx(2 / 3, abs=0.01)
            assert summary["avg_ttft_ms"] == 400
            assert summary["p90_ttft_ms"] == 600
            assert summary["total_input_tokens"] == 2000
            assert summary["total_cached_input_tokens"] == 1000
            assert summary["cache_hit_rate"] == pytest.approx(0.5, abs=0.01)

            trace_res = client.get(f"/api/dev/sessions/{sid}/trace")
            assert trace_res.status_code == 200
            trace_data = trace_res.json()
            mc_events = [e for e in trace_data["timeline"] if e["kind"] == "model_call"]
            assert len(mc_events) == 3
            summaries_by_ref = {e["ref_id"]: e["summary"] for e in mc_events}
            assert "lithosai" in summaries_by_ref["mcall.trace_2"]
            assert "effort=low" in summaries_by_ref["mcall.trace_2"]
            assert "ttft=600ms" in summaries_by_ref["mcall.trace_2"]
            assert "cached=200/1000" in summaries_by_ref["mcall.trace_2"]
            assert "fallback=yes" in summaries_by_ref["mcall.trace_2"]
    finally:
        app.state.db.close()


def test_routing_rejects_invalid_provider_and_prefix_explicitly(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("TUTOR_MODEL", "bogus:model")
    with pytest.raises(ValueError, match="unknown provider prefix"):
        ModelRoutingConfig.from_env()

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("TUTOR_MODEL", "gpt-4o-mini")
    with pytest.raises(ValueError, match="requires an explicit provider prefix or valid RAGBOT_PROVIDER"):
        ModelRoutingConfig.from_env()

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "offline")
    monkeypatch.setenv("TUTOR_MODEL", "gpt-4o-mini")
    with pytest.raises(ValueError, match="requires an explicit provider prefix or valid RAGBOT_PROVIDER"):
        ModelRoutingConfig.from_env()

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "bogus")
    with pytest.raises(ValueError, match="Unsupported RAGBOT_PROVIDER"):
        ModelRoutingConfig.from_env()


def test_provider_factory_rejects_missing_api_key_env(monkeypatch: pytest.MonkeyPatch) -> None:
    from agent.adapters.provider_factory import _construct_single_model

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-should-not-be-used")
    site = ModelSiteConfig(provider="openai", model_id="gpt-4o-mini", api_key_env=None)
    with pytest.raises(RuntimeError, match="Missing api_key_env configuration"):
        _construct_single_model(site, call_site="tutor", deps=None)


def test_non_streaming_ttft_is_none_and_http_pool_is_loop_scoped() -> None:
    import asyncio

    import httpx2
    from pydantic_ai import Agent
    from pydantic_ai.models.function import FunctionModel

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from agent.adapters.runtime_helpers import get_pooled_http_client

    assert get_pooled_http_client() is None

    async def _check_same_client() -> tuple[Any, Any]:
        return get_pooled_http_client(), get_pooled_http_client()

    c1, c2 = asyncio.run(_check_same_client())
    assert isinstance(c1, httpx2.AsyncClient)
    assert c1 is c2

    adapter = PydanticAIModelAdapter(config=ModelRoutingConfig.offline_defaults())

    def _dummy_fn(_messages: Any, _info: Any) -> Any:
        from pydantic_ai.messages import ModelResponse, TextPart

        return ModelResponse(parts=[TextPart(content="ok")])

    dummy_agent: Agent[None, str] = Agent(model=FunctionModel(_dummy_fn), output_type=str)
    # Patch _build_model to return offline FunctionModel for both sync and async paths
    adapter._build_model = lambda _meta, *, deps: FunctionModel(_dummy_fn)  # type: ignore[method-assign]
    sync_res = adapter.run_structured(
        agent=dummy_agent, user_prompt="hi", deps=None, call_site="tutor", prompt_version="test_v1"
    )
    assert sync_res.call_record.ttft_ms is None

    async_res = asyncio.run(
        adapter.run_structured_async(
            agent=dummy_agent, user_prompt="hi", deps=None, call_site="tutor", prompt_version="test_v1"
        )
    )
    assert async_res.call_record.ttft_ms is None
