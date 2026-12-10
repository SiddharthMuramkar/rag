"""Live-mode configuration dry test (SPEC M8): with live settings (``RAGBOT_OFFLINE`` unset, both keys set to
placeholder values), every live component is built and wired, and nothing opens a network connection.

- every agent role gets an ``OpenAIChatModel`` on the ``OpenAICompatibleProvider('lithosai')`` endpoint;
- ``build_retriever`` and the course orchestrator of ``create_app`` get a ``PineconeRetriever``;
- the app answers ``/health`` in live mode, and the course catalog and lesson routes, which read only the
  committed corpus, still answer.

Building is lazy everywhere (clients are made on first use), so any import error, missing name or wrong wiring
fails here, while a real request would be refused by the socket guard below.
"""

from __future__ import annotations

import socket

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import Agent
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider

from ragbot.ai import agents
from ragbot.ai.provider import LITHOSAI_PROVIDER_NAME, build_model
from ragbot.ai.schemas import MODEL_ROLES
from ragbot.config import LITHOSAI_BASE_URL, Settings
from ragbot.retrieval import PineconeRetriever, build_retriever
from ragbot.server import create_app

LIVE_ENV = {"LITHOSAI_API_KEY": "li-dry-run", "PINECONE_API_KEY": "pc-dry-run"}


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
        assert health["keys_configured"] == {"pinecone": True, "lithosai": True}

        catalog = client.get("/api/course/catalog")
        assert catalog.status_code == 200
        assert len(catalog.json()["courses"]) == 7
        assert catalog.json()["total_lessons"] == 45

        lesson = client.get("/api/course/lessons/acc-01-financial-statements-overview")
        assert lesson.status_code == 200
        assert lesson.json()["lesson"]["id"] == "acc-01-financial-statements-overview"
