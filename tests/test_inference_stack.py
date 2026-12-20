"""TDD tests for #92: 5-call-site LithosAI routing, FallbackModel, SSE usage dedup, and 7-frame streaming."""

from __future__ import annotations

from typing import Any

import pytest

from agent.ports import ModelRoutingConfig, ModelSiteConfig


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
        "CHECK_GRADING_MODEL",
        "RUBRIC_GRADING_MODEL",
        "GRADING_MODEL",
        "ITEM_GEN_MODEL",
        "FALLBACK_MODEL",
        "TUTOR_MAX_TOKENS",
        "TUTOR_TIMEOUT_S",
        "TUTOR_REASONING_EFFORT",
        "TUTOR_DEEP_MAX_TOKENS",
        "TUTOR_DEEP_TIMEOUT_S",
        "TUTOR_DEEP_REASONING_EFFORT",
        "CHECK_GRADING_MAX_TOKENS",
        "CHECK_GRADING_TIMEOUT_S",
        "CHECK_GRADING_REASONING_EFFORT",
        "RUBRIC_GRADING_MAX_TOKENS",
        "RUBRIC_GRADING_TIMEOUT_S",
        "RUBRIC_GRADING_REASONING_EFFORT",
        "GRADING_MAX_TOKENS",
        "GRADING_TIMEOUT_S",
        "GRADING_REASONING_EFFORT",
        "ITEM_GEN_MAX_TOKENS",
        "ITEM_GEN_TIMEOUT_S",
        "ITEM_GEN_REASONING_EFFORT",
    )
    for key in keys:
        monkeypatch.delenv(key, raising=False)


def test_lithosai_five_call_site_defaults_match_spec(monkeypatch: pytest.MonkeyPatch) -> None:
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
    assert cfg.tutor_deep.model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
    assert cfg.tutor_deep.reasoning_effort == "low"
    assert cfg.tutor_deep.max_tokens == 4096
    assert cfg.tutor_deep.timeout_s == 45.0

    assert cfg.check_grading.provider == "lithos"
    assert cfg.check_grading.model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
    assert cfg.check_grading.reasoning_effort == "none"
    assert cfg.check_grading.max_tokens == 300
    assert cfg.check_grading.timeout_s == 15.0

    assert cfg.rubric_grading.provider == "lithos"
    assert cfg.rubric_grading.model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
    assert cfg.rubric_grading.reasoning_effort == "low"
    assert cfg.rubric_grading.max_tokens == 4096
    assert cfg.rubric_grading.timeout_s == 45.0

    assert cfg.item_generation.provider == "lithos"
    assert cfg.item_generation.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert cfg.item_generation.reasoning_effort == "low"
    assert cfg.item_generation.max_tokens == 6000
    assert cfg.item_generation.timeout_s == 90.0

    assert cfg.for_site("tutor") == cfg.tutor
    assert cfg.for_site("tutor_deep") == cfg.tutor_deep
    assert cfg.for_site("check_grading") == cfg.check_grading
    assert cfg.for_site("rubric_grading") == cfg.rubric_grading
    assert cfg.for_site("item_generation") == cfg.item_generation


def test_no_implicit_openai_api_key_sniffing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Having OPENAI_API_KEY in env without explicit provider/model config must NEVER route to OpenAI."""
    _clear_model_env(monkeypatch)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-should-not-be-sniffed")

    cfg = ModelRoutingConfig.from_env()
    for site in (cfg.tutor, cfg.tutor_deep, cfg.check_grading, cfg.rubric_grading, cfg.item_generation):
        assert site.provider == "offline"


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
    monkeypatch.setenv("RUBRIC_GRADING_MODEL", "lithos:moonshotai/Kimi-K3.1-Pro-ultra")
    monkeypatch.setenv("FALLBACK_MODEL", "openai:gpt-4o-mini")

    cfg = ModelRoutingConfig.from_env()
    assert cfg.tutor_deep.provider == "moonshotai"
    assert cfg.tutor_deep.model_id == "kimi-k3-thinking"
    assert cfg.tutor_deep.reasoning_effort == "max"
    assert cfg.tutor_deep.api_key_env == "MOONSHOTAI_API_KEY"
    assert cfg.tutor_deep.base_url == "https://api.moonshot.ai/v1"

    assert cfg.rubric_grading.provider == "lithos"
    assert cfg.rubric_grading.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"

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

    model = construct_provider_model(kimi_site, call_site="item_generation", deps=None)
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
    from core.domain import Paragraph, TutorReply
    from core.loader import load_curriculum
    from persistence.db import Database
    from persistence.migrator import apply_migrations
    from persistence.model_calls import list_model_calls
    from persistence.seed import seed_baseline_rows

    _clear_model_env(monkeypatch)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")

    reply_json = TutorReply(
        say=[Paragraph(text="Cash coming in today beats a promise of cash next year.")],
        cited_chunk_ids=[],
        goal_evidence_updates=[],
        advance_suggestion=False,
    ).model_dump_json()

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
        agent: Agent[None, TutorReply] = Agent(None, output_type=NativeOutput(TutorReply, strict=True))
        final_chunk = None
        async for chunk in adapter.run_structured_stream(
            agent=agent,
            user_prompt="Explain time value of money",
            deps=None,
            call_site="tutor",
            prompt_version="tutor_v2",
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
    from core.domain import Paragraph, TutorReply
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
    reply_json = TutorReply(say=[Paragraph(text="Recovered via fallback model.")]).model_dump_json()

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
        agent: Agent[None, TutorReply] = Agent(None, output_type=NativeOutput(TutorReply, strict=True))
        with caplog.at_level(logging.WARNING):
            final_chunk = None
            async for chunk in adapter.run_structured_stream(
                agent=agent,
                user_prompt="Test fallback",
                deps=None,
                call_site="tutor",
                prompt_version="tutor_v2",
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
    from core.domain import TutorReply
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
        agent: Agent[None, TutorReply] = Agent(None, output_type=NativeOutput(TutorReply, strict=True))
        with pytest.raises(ModelExecutionError) as exc_info:
            async for _ in adapter.run_structured_stream(
                agent=agent,
                user_prompt="Will exhaust",
                deps=None,
                call_site="tutor",
                prompt_version="tutor_v2",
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


def _parse_sse(body: str) -> list[tuple[str, dict[str, object]]]:
    import json

    frames: list[tuple[str, dict[str, object]]] = []
    for raw_block in body.split("\n\n"):
        block = raw_block.strip()
        if not block:
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


def test_tutor_agent_uses_native_output_tutor_reply_strict() -> None:
    from pydantic_ai import NativeOutput

    from agent.tutor import tutor_agent
    from core.domain import TutorReply

    assert isinstance(tutor_agent.output_type, NativeOutput)
    assert tutor_agent.output_type.outputs is TutorReply
    assert tutor_agent.output_type.strict is True


def test_sse_7_frame_contract_immediate_ack_status_visual_before_delta_and_zero_tool_names() -> None:
    """SSE opens with ack -> plain-English status -> visual before delta, with zero internal tool names."""
    from fastapi.testclient import TestClient

    from api.app import create_app

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    internal_tool_names = (
        "retrieve_source",
        "compute_finance",
        "mount_widget",
        "read_widget_state",
        "get_mastery",
        "record_evidence",
        "show_scene",
        "compose_visual",
        "patch_visual",
    )
    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200
            # On v2_ladder lessons, stepping from Rung 1 -> Rung 2 emits a deterministic pre-prose visual frame.
            res = client.post(
                f"/api/lesson/{sid}/turn/stream",
                json={"action": "continue"},
            )
            assert res.status_code == 200
            frames = _parse_sse(res.text)
            names = [name for name, _ in frames]

            assert names[0] == "ack"
            assert names[1] == "status"
            assert "visual" in names
            assert "delta" in names
            assert names[-1] == "final"
            assert names.index("visual") < names.index("delta")

            for name, payload in frames:
                if name in ("status", "delta", "reset", "error"):
                    blob = str(payload)
                    for tool in internal_tool_names:
                        assert tool not in blob, f"Leaked internal tool name {tool!r} in {name} frame: {payload}"
    finally:
        app.state.db.close()


def test_sse_tool_call_and_result_emit_plain_status_and_visual_before_delta(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Streamed FunctionToolCallEvent / FunctionToolResultEvent emit plain status + visual frames before delta."""
    import json

    from fastapi.testclient import TestClient
    from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
    from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel

    import agent.adapters.pydantic_ai_adapter as adapter_mod
    from api.app import create_app
    from core.domain import Paragraph, TutorReply

    calls = 0

    def _sync_fn(_msgs: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        return ModelResponse(
            parts=[TextPart(content=TutorReply(say=[Paragraph(text="Balance sheet check.")]).model_dump_json())]
        )

    async def _stream_fn(_msgs: list[ModelMessage], _info: AgentInfo):
        nonlocal calls
        calls += 1
        if calls == 1:
            yield {
                0: DeltaToolCall(
                    name="retrieve_source",
                    json_args=json.dumps({"text": "accounting identity", "k": 2}),
                ),
                1: DeltaToolCall(
                    name="mount_widget",
                    json_args=json.dumps({"widget": "ClinicInvoice", "anchor": "inline"}),
                ),
            }
            return
        raw = TutorReply(
            say=[Paragraph(text="The accounting identity keeps assets balanced with claims.")],
        ).model_dump_json()
        yield raw[:30]
        yield raw[30:]

    from api.identity import DEFAULT_OFFLINE_USER_ID
    from persistence.progression import set_unlock_all

    app = create_app(":memory:")
    sid = "session.3_02_structure_of_business"
    try:
        set_unlock_all(app.state.db, user_id=DEFAULT_OFFLINE_USER_ID, unlock_all=True)
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200
            monkeypatch.setattr(
                adapter_mod,
                "_construct_provider_model",
                lambda site, *, call_site, deps: FunctionModel(_sync_fn, stream_function=_stream_fn),
            )
            res = client.post(
                f"/api/lesson/{sid}/turn/stream",
                json={"action": "message", "message": "Show me the balance sheet visual."},
            )
            assert res.status_code == 200
            frames = _parse_sse(res.text)
            status_msgs = [str(p["message"]) for n, p in frames if n == "status"]
            assert "Checking the course notes…" in status_msgs
            assert "Preparing the interactive picture…" in status_msgs
            visual_mounts = [
                m
                for n, p in frames
                if n == "visual"
                for m in (p.get("mounts") or [])  # type: ignore[union-attr]
            ]
            assert any(m["widget"] == "ClinicInvoice" and m["anchor"] == "inline" for m in visual_mounts)
            names = [n for n, _ in frames]
            assert max(i for i, n in enumerate(names) if n == "visual") < names.index("delta")
            assert names[-1] == "final"
    finally:
        app.state.db.close()


def test_sse_inline_internal_term_scrub_without_reset_or_retry(monkeypatch: pytest.MonkeyPatch) -> None:
    """Internal-term leaks in TutorReply are scrubbed inline in delta & final with zero resets and zero retries."""
    from fastapi.testclient import TestClient
    from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
    from pydantic_ai.models.function import AgentInfo, FunctionModel

    import agent.adapters.pydantic_ai_adapter as adapter_mod
    from api.app import create_app
    from core.domain import Paragraph, TutorReply
    from persistence.model_calls import list_model_calls

    calls = 0
    leaky_reply = TutorReply(
        say=[Paragraph(text="Drag the widget to check the corpus via retrieve_source in this TutorTurn.")],
    ).model_dump_json()

    def _sync_fn(_msgs: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        nonlocal calls
        calls += 1
        return ModelResponse(parts=[TextPart(content=leaky_reply)])

    async def _stream_fn(_msgs: list[ModelMessage], _info: AgentInfo):
        nonlocal calls
        calls += 1
        yield leaky_reply[:35]
        yield leaky_reply[35:]

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200
            monkeypatch.setattr(
                adapter_mod,
                "_construct_provider_model",
                lambda site, *, call_site, deps: FunctionModel(_sync_fn, stream_function=_stream_fn),
            )
            res = client.post(
                f"/api/lesson/{sid}/turn/stream",
                json={"action": "message", "message": "Explain this step."},
            )
            assert res.status_code == 200
            frames = _parse_sse(res.text)
            names = [name for name, _ in frames]

            assert calls == 1
            assert "reset" not in names
            assert names[-1] == "final"

            for name, payload in frames:
                if name == "delta":
                    for para in payload["paragraphs"]:  # type: ignore[index]
                        text = para["text"].lower()
                        assert "widget" not in text
                        assert "corpus" not in text
                        assert "retrieve_source" not in text
                        assert "tutorturn" not in text

            final_turn_text = frames[-1][1]["turns"][-1]["tutor_turn"]["say"][0]["text"]  # type: ignore[index]
            assert "picture" in final_turn_text.lower()
            assert "widget" not in final_turn_text.lower()
            assert "corpus" not in final_turn_text.lower()

            latest_call = list_model_calls(app.state.db, session_id=sid)[0]
            assert latest_call.first_attempt_valid is True
    finally:
        app.state.db.close()


def test_sse_hard_semantic_rejection_emits_reset_then_streams_retry(monkeypatch: pytest.MonkeyPatch) -> None:
    """ModelResponseRejectedEvent on hard semantic failure emits event: reset before streaming retry + final."""
    from fastapi.testclient import TestClient
    from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
    from pydantic_ai.models.function import AgentInfo, FunctionModel

    import agent.adapters.pydantic_ai_adapter as adapter_mod
    from api.app import create_app
    from core.domain import Paragraph, TutorReply
    from persistence.model_calls import list_model_calls

    calls = 0
    # Over-length routine reply (> 320 words on v2_ladder) triggers hard semantic ModelRetry on attempt 1
    too_long_text = " ".join(["cashflow"] * 340)
    clean_text = "The Accounting Identity simply means what the clinic owns equals what it owes plus owner equity."

    def _sync_fn(_msgs: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        nonlocal calls
        calls += 1
        txt = too_long_text if calls == 1 else clean_text
        return ModelResponse(parts=[TextPart(content=TutorReply(say=[Paragraph(text=txt)]).model_dump_json())])

    async def _stream_fn(_msgs: list[ModelMessage], _info: AgentInfo):
        nonlocal calls
        calls += 1
        txt = too_long_text if calls == 1 else clean_text
        raw = TutorReply(say=[Paragraph(text=txt)]).model_dump_json()
        yield raw[:40]
        yield raw[40:]

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200
            monkeypatch.setattr(
                adapter_mod,
                "_construct_provider_model",
                lambda site, *, call_site, deps: FunctionModel(_sync_fn, stream_function=_stream_fn),
            )
            res = client.post(
                f"/api/lesson/{sid}/turn/stream",
                json={"action": "message", "message": "Explain cash flow briefly."},
            )
            assert res.status_code == 200
            frames = _parse_sse(res.text)
            names = [name for name, _ in frames]

            assert calls == 2
            assert "reset" in names
            reset_idx = names.index("reset")
            assert any(n == "delta" for n in names[:reset_idx])
            assert any(n == "delta" for n in names[reset_idx + 1 :])
            assert names[-1] == "final"

            final_text = frames[-1][1]["turns"][-1]["tutor_turn"]["say"][0]["text"]  # type: ignore[index]
            assert final_text == clean_text

            latest_call = list_model_calls(app.state.db, session_id=sid)[0]
            assert latest_call.first_attempt_valid is False
    finally:
        app.state.db.close()


def test_http_502_and_sse_error_with_call_id_on_provider_exhaustion(monkeypatch: pytest.MonkeyPatch) -> None:
    """When all fallback providers fail, /turn returns HTTP 502 with call_id and /turn/stream emits event: error."""
    import httpx2
    from fastapi.testclient import TestClient

    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
    from api.app import create_app

    def failing_handler(_request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(503, json={"error": {"message": "overloaded"}})

    http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(failing_handler))
    # First start session offline so progress exists, then swap lesson_service model_port to failing LithosAI adapter
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    offline_app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(offline_app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200

            _clear_model_env(monkeypatch)
            monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
            monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithos-key")
            failing_cfg = ModelRoutingConfig.from_env()
            monkeypatch.setenv("RAGBOT_OFFLINE", "1")
            failing_port = PydanticAIModelAdapter(
                config=failing_cfg,
                db=offline_app.state.db,
                http_client=http_client,
            )
            offline_app.state.lesson_service._model_port = failing_port

            sync_res = client.post(
                f"/api/lesson/{sid}/turn",
                json={"action": "message", "message": "Hello?"},
            )
            assert sync_res.status_code == 502
            detail = sync_res.json()["detail"]
            assert detail["error"] == "model_execution_failed"
            assert detail["call_id"].startswith("mcall.")
            assert "try again" in detail["message"].lower()

            stream_res = client.post(
                f"/api/lesson/{sid}/turn/stream",
                json={"action": "message", "message": "Hello again?"},
            )
            assert stream_res.status_code == 200
            frames = _parse_sse(stream_res.text)
            assert frames[0][0] == "ack"
            assert frames[-1][0] == "error"
            err_payload = frames[-1][1]
            assert err_payload["error"] == "model_execution_failed"
            assert str(err_payload["call_id"]).startswith("mcall.")
            assert "try again" in str(err_payload["message"]).lower()
    finally:
        offline_app.state.db.close()


def test_consecutive_confused_turns_escalate_to_tutor_deep() -> None:
    """Two consecutive confused turns on the same concept route the second turn to call_site='tutor_deep'."""
    from fastapi.testclient import TestClient

    from api.app import create_app
    from persistence.model_calls import list_model_calls

    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            assert client.post(f"/api/lesson/{sid}/start").status_code == 200
            assert client.post(f"/api/lesson/{sid}/turn", json={"action": "confused"}).status_code == 200
            assert client.post(f"/api/lesson/{sid}/turn", json={"action": "confused"}).status_code == 200

            calls = list_model_calls(app.state.db, session_id=sid)
            assert calls[0].call_site == "tutor_deep"
    finally:
        app.state.db.close()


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
        prompt_version="tutor_v2",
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
                prompt_version="tutor_v2",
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
                prompt_version="tutor_v2",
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
                call_site="check_grading",
                provider="lithosai",
                model_id="DeepSeek-V4.1-Flash-ultra",
                prompt_version="check_grader_v1",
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
            assert trace_data["summary"] == summary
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


def test_read_ladder_state_logs_warning_on_corrupt_state(caplog: pytest.LogCaptureFixture) -> None:
    import logging
    from datetime import UTC, datetime

    from agent.ladder_state import read_ladder_state
    from core.domain import LessonProgress

    progress = LessonProgress(
        user_id="u1",
        session_id="session.1_01_financial_statements_overview",
        current_beat_id="beat.1_01_financial_statements_overview.rung_2",
        active_rung=2,
        visual_state={"ladder": {"unexpected_field": 123}},
        updated_at=datetime.now(UTC),
    )
    with caplog.at_level(logging.WARNING, logger="agent.ladder_state"):
        state = read_ladder_state(progress)

    assert state.rungs_visited == [2]
    assert any("Corrupt persisted ladder state" in rec.getMessage() for rec in caplog.records)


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
        agent=dummy_agent, user_prompt="hi", deps=None, call_site="check_grading", prompt_version="test_v1"
    )
    assert sync_res.call_record.ttft_ms is None

    async_res = asyncio.run(
        adapter.run_structured_async(
            agent=dummy_agent, user_prompt="hi", deps=None, call_site="check_grading", prompt_version="test_v1"
        )
    )
    assert async_res.call_record.ttft_ms is None
