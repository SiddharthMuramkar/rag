"""Unit tests for Step 4: model site limits, fail-closed production startup guards, and live eval budget."""

from __future__ import annotations

import pytest

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter, _build_model_settings
from agent.ports import ModelRoutingConfig, ModelSiteConfig
from api.app import create_app
from eval.live_journeys import TurnBudget, TurnBudgetExceeded, percentile
from retrieval.adapters.factory import RetrievalAdapters, build_adapters
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.service import RetrievalService


def test_model_site_limits_and_env_overrides(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-key")
    for key in (
        "TUTOR_MAX_TOKENS",
        "TUTOR_TIMEOUT_S",
        "TUTOR_REASONING_EFFORT",
        "CHECK_GRADING_MAX_TOKENS",
        "GRADING_MAX_TOKENS",
    ):
        monkeypatch.delenv(key, raising=False)

    cfg = ModelRoutingConfig.from_env()
    assert cfg.tutor.max_tokens == 1600
    assert cfg.tutor.timeout_s == 25.0
    assert cfg.tutor.reasoning_effort == "none"
    assert cfg.tutor_deep.max_tokens == 4096
    assert cfg.tutor_deep.timeout_s == 45.0
    assert cfg.tutor_deep.reasoning_effort == "low"
    assert cfg.check_grading.max_tokens == 300
    assert cfg.check_grading.timeout_s == 15.0
    assert cfg.rubric_grading.max_tokens == 4096
    assert cfg.rubric_grading.timeout_s == 45.0
    assert cfg.item_generation.max_tokens == 6000
    assert cfg.item_generation.timeout_s == 90.0

    monkeypatch.setenv("TUTOR_MAX_TOKENS", "900")
    monkeypatch.setenv("TUTOR_TIMEOUT_S", "45.5")
    monkeypatch.setenv("TUTOR_REASONING_EFFORT", "low")
    monkeypatch.setenv("CHECK_GRADING_MAX_TOKENS", "150")

    cfg2 = ModelRoutingConfig.from_env()
    assert cfg2.tutor.max_tokens == 900
    assert cfg2.tutor.timeout_s == 45.5
    assert cfg2.tutor.reasoning_effort == "low"
    assert cfg2.check_grading.max_tokens == 150


def test_build_model_settings_passes_tokens_timeout_and_reasoning() -> None:
    offline_site = ModelSiteConfig(provider="offline", model_id="offline/test", max_tokens=500)
    assert _build_model_settings(offline_site) is None

    live_site = ModelSiteConfig(
        provider="lithos",
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-ultra",
        temperature=0.25,
        max_tokens=1100,
        timeout_s=25.0,
        reasoning_effort="low",
    )
    settings = _build_model_settings(live_site)
    assert settings is not None
    assert settings["temperature"] == 0.25
    assert settings["max_tokens"] == 1100
    assert settings["timeout"] == 25.0
    assert settings["openai_reasoning_effort"] == "low"


def test_production_refuses_sqlite_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    with pytest.raises(RuntimeError, match="PostgreSQL DATABASE_URL"):
        create_app(":memory:")


def test_production_refuses_in_memory_retrieval_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.delenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", raising=False)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setattr("api.app._ensure_production_database", lambda _db: None)

    with pytest.raises(RuntimeError, match="in-memory/local-hash retrieval defaults"):
        create_app(":memory:")


def test_production_refuses_offline_model_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.delenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", raising=False)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setattr("api.app._ensure_production_database", lambda _db: None)

    real_like = build_adapters()
    fake_adapters = RetrievalAdapters(
        embeddings=real_like.embeddings,
        store=real_like.store,
        reranker=real_like.reranker,
        vector_store_kind="pinecone",
        embeddings_kind="pinecone",
        reranker_kind="pinecone",
    )
    monkeypatch.setattr("api.app.build_adapters", lambda index_path=None: fake_adapters)

    with pytest.raises(RuntimeError, match="offline model defaults"):
        create_app(":memory:")


def test_production_boots_with_explicit_override_or_real_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", "1")
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setattr("api.app._ensure_production_database", lambda _db: None)

    app = create_app(":memory:")
    app.state.db.close()

    # Now without override, verify a real non-offline config + non-memory retrieval service boots cleanly.
    monkeypatch.delenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS")
    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-key")

    live_cfg = ModelRoutingConfig.from_env()
    port = PydanticAIModelAdapter(config=live_cfg)
    svc = RetrievalService(
        embeddings=LocalHashEmbeddings(),
        store=InMemoryVectorStore(),
        reranker=LexicalHybridReranker(),
    )
    app2 = create_app(":memory:", retrieval_service=svc, model_port=port)
    app2.state.db.close()


def test_turn_budget_and_percentiles() -> None:
    budget = TurnBudget(max_turns=3, max_usd=1.0)
    budget.consume(2, est_usd=0.2)
    budget.consume(1, est_usd=0.2)
    with pytest.raises(TurnBudgetExceeded, match="Turn budget reached"):
        budget.consume(1, est_usd=0.01)

    spend_budget = TurnBudget(max_turns=100, max_usd=0.05)
    with pytest.raises(TurnBudgetExceeded, match="Spend cap reached"):
        spend_budget.consume(1, est_usd=0.06)

    assert percentile([], 50) == 0.0
    assert percentile([100, 200, 300, 400, 500], 50) == 300.0
    assert percentile([100, 200, 300, 400, 500], 90) == 500.0
