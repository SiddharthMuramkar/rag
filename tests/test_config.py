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


def test_answer_model_defaults_to_deepseek_flash_and_reads_env_override():
    from ragbot.config import DEFAULT_ANSWER_MODEL

    assert DEFAULT_ANSWER_MODEL == "deepseek-ai/DeepSeek-V4.1-Flash"
    assert Settings.from_env({}).answer_model == "deepseek-ai/DeepSeek-V4.1-Flash"
    overridden = Settings.from_env({"RAGBOT_ANSWER_MODEL": "some/other-model"})
    assert overridden.answer_model == "some/other-model"


def test_retrieval_depth_defaults_to_50_candidates_and_8_top_n():
    settings = Settings.from_env({})
    assert settings.candidates == 50
    assert settings.top_n == 8


def test_retrieval_depth_reads_env_overrides():
    settings = Settings.from_env({"RAGBOT_CANDIDATES": "20", "RAGBOT_TOP_N": "4"})
    assert settings.candidates == 20
    assert settings.top_n == 4


@pytest.mark.parametrize("name", ["RAGBOT_CANDIDATES", "RAGBOT_TOP_N"])
def test_retrieval_depth_rejects_non_positive_or_non_integer(name):
    with pytest.raises(ValueError, match=name):
        Settings.from_env({name: "0"})
    with pytest.raises(ValueError, match=name):
        Settings.from_env({name: "many"})


def test_top_n_cannot_exceed_candidates():
    with pytest.raises(ValueError, match="RAGBOT_TOP_N"):
        Settings.from_env({"RAGBOT_CANDIDATES": "5", "RAGBOT_TOP_N": "6"})


def test_logfire_token_presence_is_recorded_and_the_token_is_not_kept():
    settings = Settings.from_env({"LOGFIRE_TOKEN": "pylf-test-not-real"})
    assert settings.logfire_token_present is True
    assert "pylf-test-not-real" not in repr(settings)


def test_logfire_api_key_also_counts_as_a_logfire_credential():
    assert Settings.from_env({"LOGFIRE_API_KEY": "k"}).logfire_token_present is True


def test_no_logfire_credential_or_a_blank_one_means_not_present():
    assert Settings.from_env({}).logfire_token_present is False
    assert Settings.from_env({"LOGFIRE_TOKEN": "   "}).logfire_token_present is False


def test_candidates_at_the_reranker_document_limit_are_allowed():
    assert Settings.from_env({"RAGBOT_CANDIDATES": "100"}).candidates == 100


def test_candidates_above_the_reranker_document_limit_are_refused_at_config_time():
    with pytest.raises(ValueError, match="RAGBOT_CANDIDATES") as info:
        Settings.from_env({"RAGBOT_CANDIDATES": "101"})
    assert "100" in str(info.value)
