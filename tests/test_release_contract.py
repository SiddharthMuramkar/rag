"""Production routing and local offline auth boundaries."""

import hmac
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent.ports import ModelRoutingConfig
from api.app import create_app


def test_hosted_learner_api_requires_verified_identity(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    key = "test-learner-signing-key"
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", key)

    app = create_app(":memory:")
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/api/curriculum").status_code == 401
        learner_id = "user_release_check"
        signature = hmac.digest(key.encode(), learner_id.encode(), "sha256").hex()
        headers = {"x-learner-id": learner_id, "x-learner-sig": signature}
        assert client.get("/api/curriculum", headers=headers).status_code == 200
        monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "user_maintainer")
        assert client.get("/api/dev/calls", headers=headers).status_code == 404
        maintainer_id = "user_maintainer"
        maintainer_signature = hmac.digest(key.encode(), maintainer_id.encode(), "sha256").hex()
        maintainer_headers = {"x-learner-id": maintainer_id, "x-learner-sig": maintainer_signature}
        assert client.get("/api/dev/calls", headers=maintainer_headers).status_code == 200
        monkeypatch.delenv("RAGBOT_BFF_HMAC_SECRET")
        assert client.get("/api/curriculum", headers=headers).status_code == 503
    app.state.db.close()


def test_lithosai_route_matches_existing_production_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.delenv("LITHOSAI_BASE_URL", raising=False)
    monkeypatch.delenv("LITHOS_BASE_URL", raising=False)
    monkeypatch.setenv("RAGBOT_PROVIDER", "lithosai")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-lithosai-key")
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "test-gateway-key")

    config = ModelRoutingConfig.from_env()
    for site in (config.tutor, config.tutor_deep, config.check_grading, config.rubric_grading):
        assert site.provider == "lithos"
        assert site.model_id == "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
        assert site.api_key_env == "LITHOSAI_API_KEY"
        assert site.base_url == "https://api.lithosai.cloud/v1"
    assert config.item_generation.provider == "lithos"
    assert config.item_generation.model_id == "moonshotai/Kimi-K3.1-Pro-ultra"
    assert config.item_generation.api_key_env == "LITHOSAI_API_KEY"
    assert config.item_generation.base_url == "https://api.lithosai.cloud/v1"


def test_preview_never_uses_shared_production_database_url(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    production_path = tmp_path / "production.db"
    preview_path = tmp_path / "preview.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{production_path}")
    monkeypatch.setenv("DIVERSIFIED_PREVIEW_DATABASE_URL", f"sqlite:///{preview_path}")

    app = create_app()
    assert preview_path.is_file()
    assert not production_path.exists()
    app.state.db.close()
