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


# --- scrubbing: Chunk IDs survive, other values keep the default redaction --------------

SESSION_CHUNK_ID = "02-Statistics-101/slides/Session2A.md#0001"


def test_chunk_id_attributes_are_not_redacted_even_when_they_contain_sensitive_words(capfire):
    with logfire.span("probe", dense_ids=[SESSION_CHUNK_ID]):
        pass

    [span] = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    assert list(span["attributes"]["dense_ids"]) == [SESSION_CHUNK_ID]


def test_other_attributes_keep_the_default_redaction(capfire):
    with logfire.span("probe", note="a Session transcript"):
        pass

    [span] = capfire.exporter.exported_spans_as_dict()
    assert "Scrubbed" in span["attributes"]["note"]
    assert "a Session transcript" not in span["attributes"]["note"]
