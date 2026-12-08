"""Logfire setup: nothing is sent unless a Logfire credential is set; console stays off.

``logfire.configure`` is spied on, so no test configures the real SDK for sending.
"""

from dataclasses import replace

import logfire
import pytest

from ragbot.config import Settings
from ragbot.observability import configure_logfire

BASE_ENV = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}


@pytest.fixture
def configure_calls(monkeypatch) -> list[dict]:
    calls: list[dict] = []
    monkeypatch.setattr(logfire, "configure", lambda **kwargs: calls.append(kwargs))
    return calls


def test_without_a_logfire_credential_nothing_is_sent(configure_calls):
    configure_logfire(Settings.from_env(BASE_ENV))

    assert len(configure_calls) == 1
    assert configure_calls[0]["send_to_logfire"] is False


def test_with_a_logfire_credential_sending_is_turned_on(configure_calls):
    settings = replace(Settings.from_env(BASE_ENV), logfire_token_present=True)

    configure_logfire(settings)

    assert configure_calls[0]["send_to_logfire"] is True


def test_console_output_is_off_so_ask_prints_only_the_answer(configure_calls):
    configure_logfire(Settings.from_env(BASE_ENV))

    assert configure_calls[0]["console"] is False
