"""CLI: `ragbot ingest` flags, messages, and exit behaviour. No network."""

import pytest
from pinecone import RateLimitError

from ragbot.cli import main
from tests.conftest import slide_record


@pytest.fixture
def cli_env(monkeypatch):
    """Control the environment: no .env loading, fake keys present by default."""
    monkeypatch.setattr("ragbot.cli.load_env_file", lambda *args, **kwargs: None)
    monkeypatch.setenv("PINECONE_API_KEY", "pc-test")
    monkeypatch.setenv("LITHOSAI_API_KEY", "li-test")
    monkeypatch.delenv("RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET", raising=False)
    return monkeypatch


def test_dry_run_prints_counts_and_estimated_tokens_without_network(make_corpus, cli_env, capsys):
    def boom(*args, **kwargs):
        raise AssertionError("dry run must not construct a Pinecone client")

    cli_env.setattr("ragbot.ingest.Pinecone", boom)
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    main(["ingest", "--corpus-root", str(root), "--dry-run"])
    out = capsys.readouterr().out
    assert "dry run" in out
    assert "chunks: 1 (slide 1)" in out
    assert "estimated embed tokens per model: 100" in out
    assert "added:" not in out


def test_refusal_over_budget_exits_nonzero_and_says_owner_must_decide(make_corpus, cli_env):
    def boom(*args, **kwargs):
        raise AssertionError("refused run must not construct a client")

    cli_env.setattr("ragbot.ingest.Pinecone", boom)
    cli_env.setenv("RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET", "10")
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])
    assert info.value.code != 0
    assert "owner must decide" in str(info.value.code)
    assert "--confirm-quota" in str(info.value.code)


def test_confirm_quota_flag_lets_an_over_budget_run_proceed(make_corpus, cli_env, fake_pinecone, capsys):
    clients = fake_pinecone(index_exists=True)
    cli_env.setenv("RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET", "10")
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    main(["ingest", "--corpus-root", str(root), "--confirm-quota"])
    assert len(clients) == 1
    assert "added: 1" in capsys.readouterr().out


def test_missing_key_exits_with_message_naming_the_key(make_corpus, cli_env):
    cli_env.delenv("PINECONE_API_KEY")
    root = make_corpus(slides=[slide_record(1)])
    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])
    assert "PINECONE_API_KEY" in str(info.value.code)


def test_rate_limit_at_the_end_is_reported_as_a_clear_message(make_corpus, cli_env, fake_pinecone):
    fake_pinecone(index_exists=True, upsert_errors=[RateLimitError("monthly limit")] * 20)
    cli_env.setattr("ragbot.ingest.time.sleep", lambda *_: None)
    root = make_corpus(slides=[slide_record(1)])
    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])
    assert "rate limit" in str(info.value.code).lower()
    assert "retry later" in str(info.value.code).lower()


def test_ask_prints_only_the_answer_text(cli_env, capsys):
    from ragbot.answer import Answer

    seen = {}

    def fake_ask(question, settings=None, **kwargs):
        seen["question"] = question
        seen["settings"] = settings
        return Answer(text="Survivor bias is a sampling error.", images=[], prompt_version="v1", model="m")

    cli_env.setattr("ragbot.cli.ask", fake_ask)
    main(["ask", "What is survivor bias?"])
    assert capsys.readouterr().out == "Survivor bias is a sampling error.\n"
    assert seen["question"] == "What is survivor bias?"


def test_ask_missing_key_exits_with_message_naming_the_key(cli_env):
    cli_env.delenv("LITHOSAI_API_KEY")
    with pytest.raises(SystemExit) as info:
        main(["ask", "What is survivor bias?"])
    assert "LITHOSAI_API_KEY" in str(info.value.code)


def test_ask_owner_facing_error_exits_nonzero_with_its_message(cli_env, monkeypatch):
    from ragbot.answer import IndexNotReadyError

    def fake_ask(question, settings=None, **kwargs):
        raise IndexNotReadyError("Pinecone index 'ragbot-course' has no Chunks. Run `ragbot ingest` first.")

    cli_env.setattr("ragbot.cli.ask", fake_ask)
    with pytest.raises(SystemExit) as info:
        main(["ask", "What is survivor bias?"])
    assert info.value.code != 0
    assert "ragbot ingest" in str(info.value.code)


def test_ask_requires_a_question(cli_env):
    with pytest.raises(SystemExit) as info:
        main(["ask"])
    assert info.value.code != 0
