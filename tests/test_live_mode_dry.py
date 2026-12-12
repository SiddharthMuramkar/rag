"""Live-mode configuration dry test (SPEC M8; v2 SPEC V2-M8): with live settings (``RAGBOT_OFFLINE`` unset, both
keys set to placeholder values), every live component is built and wired, and nothing opens a network connection.

- every agent role gets an ``OpenAIChatModel`` on the ``OpenAICompatibleProvider('lithosai')`` endpoint, named
  ``deepseek-ai/DeepSeek-V4.1-Flash`` unless ``RAGBOT_ANSWER_MODEL`` says otherwise;
- ``build_retriever`` and the course orchestrator of ``create_app`` get a ``PineconeRetriever``;
- a ``DATABASE_URL`` selects the ``PostgresStateStore`` (it wins over ``RAGBOT_STATE_DB``, and never offline), and
  the app's journey and preferences routes read and write through it;
- the app answers ``/health`` in live mode, and the course catalog and lesson routes, which read only the
  committed corpus, still answer.

Building is lazy everywhere (clients and database connections are made on first use), so any import error, missing
name or wrong wiring fails here, while a real request would be refused by the guards below: Python's sockets, and
``psycopg.connect`` (libpq connects below the ``socket`` module). The Postgres routes run on the fake driver of
``tests/test_progress_store.py``, put in at the store's one driver seam.
"""

from __future__ import annotations

import socket
import threading

import psycopg
import pytest
from fastapi.testclient import TestClient
from pydantic_ai import Agent
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider
from pydantic_ai.providers.vercel import VercelProvider

from ragbot.ai import agents
from ragbot.ai.provider import LITHOSAI_PROVIDER_NAME, VERCEL_PROVIDER_NAME, build_model
from ragbot.ai.schemas import MODEL_ROLES
from ragbot.config import LITHOSAI_BASE_URL, VERCEL_AI_GATEWAY_BASE_URL, VERCEL_DEFAULT_MODEL, Settings
from ragbot.course import storage
from ragbot.course.storage import PG_SCHEMA, PG_SCHEMA_LOCK, PG_SELECT, PG_UPSERT, PostgresStateStore, SQLiteStateStore
from ragbot.retrieval import PineconeRetriever, build_retriever
from ragbot.server import create_app
from tests.test_progress_store import DSN, PASSWORD, FakePostgres

LIVE_ENV = {"LITHOSAI_API_KEY": "li-dry-run", "PINECONE_API_KEY": "pc-dry-run"}
VERCEL_ENV = {"AI_GATEWAY_API_KEY": "vg-dry-run", "PINECONE_API_KEY": "pc-dry-run"}
DEEPSEEK_V4_1_FLASH = "deepseek-ai/DeepSeek-V4.1-Flash"


@pytest.fixture
def live_settings() -> Settings:
    return Settings.from_env(LIVE_ENV)


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Any socket connection or DNS lookup fails the test: wiring the live mode must not touch the network."""

    def refuse(*args, **kwargs):
        raise AssertionError("live-mode wiring tried to open a network connection")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket.socket, "connect_ex", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(psycopg, "connect", refuse)  # libpq opens its own sockets


def test_live_env_selects_the_live_mode(live_settings):
    assert live_settings.offline is False
    assert live_settings.lithosai_api_key == "li-dry-run"
    assert live_settings.pinecone_api_key == "pc-dry-run"
    assert Settings.from_env({**LIVE_ENV, "RAGBOT_OFFLINE": "1"}).offline is True


@pytest.mark.parametrize("role", MODEL_ROLES)
def test_every_role_gets_an_openai_chat_model_on_the_lithosai_provider(live_settings, role):
    model = build_model(live_settings, role=role)

    assert isinstance(model, OpenAIChatModel)
    assert LITHOSAI_PROVIDER_NAME == "lithosai"
    assert model.system == LITHOSAI_PROVIDER_NAME
    assert model.base_url.rstrip("/") == LITHOSAI_BASE_URL
    assert model.model_name == live_settings.answer_model
    assert isinstance(model._provider, OpenAICompatibleProvider)
    assert model._provider.name == LITHOSAI_PROVIDER_NAME
    assert model.client.api_key == "li-dry-run"


def test_the_live_answer_model_is_deepseek_v4_1_flash_on_lithosai_unless_overridden(live_settings):
    assert live_settings.answer_model == DEEPSEEK_V4_1_FLASH
    assert LITHOSAI_BASE_URL.startswith("https://")
    for role in MODEL_ROLES:
        model = build_model(live_settings, role=role)
        assert (model.model_name, model.system) == (DEEPSEEK_V4_1_FLASH, "lithosai")

    other = Settings.from_env({**LIVE_ENV, "RAGBOT_ANSWER_MODEL": " deepseek-ai/DeepSeek-V4.1-Pro "})
    assert other.answer_model == "deepseek-ai/DeepSeek-V4.1-Pro"
    assert {build_model(other, role=role).model_name for role in MODEL_ROLES} == {"deepseek-ai/DeepSeek-V4.1-Pro"}
    assert Settings.from_env({**LIVE_ENV, "RAGBOT_ANSWER_MODEL": "  "}).answer_model == DEEPSEEK_V4_1_FLASH


def test_the_four_named_agents_take_the_live_models(live_settings):
    named = {
        "tutor": agents.finance_tutor_agent,
        "widget": agents.a2ui_widget_composer_agent,
        "assessment": agents.lesson_assessment_agent,
        "judge": agents.eval_grounding_judge_agent,
    }
    assert set(named) == set(MODEL_ROLES)
    for role, agent in named.items():
        assert isinstance(agent, Agent)
        with agent.override(model=build_model(live_settings, role=role)):
            pass  # binding the model builds nothing that calls out


def test_the_live_retriever_is_pinecone(live_settings):
    retriever = build_retriever(live_settings)
    assert isinstance(retriever, PineconeRetriever)


def test_the_live_app_wires_pinecone_into_the_course_routes_and_answers_without_a_network(live_settings):
    app = create_app(live_settings)
    assert isinstance(app.state.course.retriever, PineconeRetriever)

    with TestClient(app) as client:
        health = client.get("/health").json()
        assert health["mode"] == "live"
        assert health["provider"] == "lithosai"
        assert health["answer_model"] == DEEPSEEK_V4_1_FLASH
        assert health["keys_configured"] == {"pinecone": True, "lithosai": True, "vercel": False}
        assert app.state.model_pool.http_client is not None
        assert not any(thread.name == "ragbot-index-warmup" for thread in threading.enumerate())

        catalog = client.get("/api/course/catalog")
        assert catalog.status_code == 200
        assert len(catalog.json()["courses"]) == 7
        assert catalog.json()["total_lessons"] == 45

        lesson = client.get("/api/course/lessons/acc-01-financial-statements-overview")
        assert lesson.status_code == 200
        assert lesson.json()["lesson"]["id"] == "acc-01-financial-statements-overview"
    assert app.state.model_pool.http_client is None


@pytest.mark.parametrize("role", MODEL_ROLES)
def test_every_role_wires_vercel_ai_gateway_and_fallback_models_without_a_network(role):
    vercel_settings = Settings.from_env(VERCEL_ENV)
    model = build_model(vercel_settings, role=role)
    assert isinstance(model, OpenAIChatModel)
    assert isinstance(model._provider, VercelProvider)
    assert model._provider.name == VERCEL_PROVIDER_NAME
    assert model.base_url.rstrip("/") == VERCEL_AI_GATEWAY_BASE_URL
    assert model.model_name == VERCEL_DEFAULT_MODEL
    assert model.client.api_key == "vg-dry-run"

    with_fallbacks = Settings.from_env(
        {**VERCEL_ENV, "RAGBOT_FALLBACK_MODELS": "google/gemini-2.5-flash,openai/gpt-5-mini"}
    )
    fallback_model = build_model(with_fallbacks, role=role)
    assert isinstance(fallback_model, FallbackModel)
    assert [m.model_name for m in fallback_model.models] == [
        VERCEL_DEFAULT_MODEL,
        "google/gemini-2.5-flash",
        "openai/gpt-5-mini",
    ]


def test_vercel_live_app_enters_and_exits_model_pool_and_reports_health_without_a_network():
    settings = Settings.from_env({**VERCEL_ENV, "RAGBOT_TUTOR_MODEL": "google/gemini-2.5-flash"})
    app = create_app(settings)
    assert isinstance(app.state.course.retriever, PineconeRetriever)
    assert app.state.course.model_pool is app.state.model_pool
    assert app.state.model_pool.http_client is None

    with TestClient(app) as client:
        assert app.state.model_pool.http_client is not None
        response = client.get("/health")
        assert response.status_code == 200
        assert "vg-dry-run" not in response.text
        health = response.json()
        assert health["mode"] == "live"
        assert health["provider"] == "vercel"
        assert health["answer_model"] == "google/gemini-2.5-flash"
        assert health["keys_configured"] == {"pinecone": True, "lithosai": False, "vercel": True}
    assert app.state.model_pool.http_client is None


def test_a_live_database_url_selects_the_postgres_store_and_connects_to_nothing(tmp_path):
    sqlite_file = tmp_path / "progress.db"
    env = {**LIVE_ENV, "DATABASE_URL": DSN, "RAGBOT_STATE_DB": str(sqlite_file)}
    settings = Settings.from_env(env)

    store = storage.open_state_store(settings)  # psycopg.connect is refused above: nothing is opened here

    assert isinstance(store, PostgresStateStore)
    assert store.backend_name == "postgres"
    assert PASSWORD not in repr(store) and PASSWORD not in repr(settings)
    assert not sqlite_file.exists()  # DATABASE_URL wins: the SQLite file is never made
    # The same environment offline never selects Postgres, and without DATABASE_URL live mode keeps to SQLite.
    assert isinstance(storage.open_state_store(Settings.from_env({**env, "RAGBOT_OFFLINE": "1"})), SQLiteStateStore)
    assert isinstance(storage.open_state_store(Settings.from_env({**env, "DATABASE_URL": ""})), SQLiteStateStore)
    assert storage.open_state_store(Settings.from_env(LIVE_ENV)) is None


def test_the_live_app_keeps_the_journey_and_unlock_all_in_postgres_without_a_network(monkeypatch):
    postgres = FakePostgres()
    monkeypatch.setattr(storage, "_psycopg_connect", postgres.connect)
    app = create_app(Settings.from_env({**LIVE_ENV, "DATABASE_URL": DSN}))
    assert isinstance(app.state.course.retriever, PineconeRetriever)
    assert postgres.dsns == []  # building the live app connects to no database

    with TestClient(app) as client:
        assert client.get("/health").json()["mode"] == "live"

        first = client.get("/api/course/journey", params={"learner_id": "ada"})
        assert first.status_code == 200
        body = first.json()
        assert (body["persisted"], body["storage_backend"]) == (True, "postgres")
        journey = body["journey"]
        assert (journey["total_courses"], journey["total_lessons"], journey["unlock_all_mode"]) == (7, 45, False)
        assert [course["unlocked"] for course in journey["courses"]] == [True] + [False] * 6
        assert postgres.statements == [PG_SCHEMA_LOCK, *PG_SCHEMA, PG_SELECT]
        assert postgres.rows == {}

        unlocked = client.post("/api/course/preferences", params={"learner_id": "ada"}, json={"unlock_all_mode": True})
        assert unlocked.status_code == 200
        assert unlocked.json()["persisted"] is True
        assert unlocked.json()["journey"]["unlock_all_mode"] is True
        assert all(course["unlocked"] for course in unlocked.json()["journey"]["courses"])

        again = client.get("/api/course/journey", params={"learner_id": "ada"}).json()
        assert again["journey"]["unlock_all_mode"] is True and again["state"]["unlock_all_mode"] is True

    assert PG_UPSERT in postgres.statements
    assert postgres.rows["ada"][0]["unlock_all_mode"] is True
    assert set(postgres.dsns) == {DSN}
    assert all(connection.closed for connection in postgres.connections)
