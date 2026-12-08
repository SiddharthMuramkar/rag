"""Config: provider keys are required and named in errors; budget is configurable."""

import pytest

from ragbot.config import (
    DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET,
    MissingKeyError,
    Settings,
    require_keys,
)


def test_missing_pinecone_key_is_named():
    settings = Settings.from_env({"LITHOSAI_API_KEY": "x"})
    with pytest.raises(MissingKeyError) as info:
        require_keys(settings)
    assert "PINECONE_API_KEY" in str(info.value)
    assert "LITHOSAI_API_KEY" not in str(info.value)


def test_missing_lithosai_key_is_named():
    settings = Settings.from_env({"PINECONE_API_KEY": "x"})
    with pytest.raises(MissingKeyError) as info:
        require_keys(settings)
    assert "LITHOSAI_API_KEY" in str(info.value)
    assert "PINECONE_API_KEY" not in str(info.value)


def test_both_missing_names_both_keys():
    with pytest.raises(MissingKeyError) as info:
        require_keys(Settings.from_env({}))
    assert "PINECONE_API_KEY" in str(info.value)
    assert "LITHOSAI_API_KEY" in str(info.value)


def test_both_present_passes():
    require_keys(Settings.from_env({"PINECONE_API_KEY": "p", "LITHOSAI_API_KEY": "l"}))


def test_budget_defaults_to_ten_million_and_reads_env_override():
    assert DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET == 10_000_000
    assert Settings.from_env({}).monthly_embed_token_budget == 10_000_000
    overridden = Settings.from_env({"RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET": "10000000"})
    assert overridden.monthly_embed_token_budget == 10_000_000
