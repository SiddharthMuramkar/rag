"""CLI: `ragbot ingest` and `ragbot eval` flags, messages, and exit behaviour. No network."""

import json

import httpx2
import pytest
from pinecone import PineconeConnectionError, RateLimitError

from ragbot.answer import Answer, AskError, RetrievedChunk
from ragbot.cli import main
from ragbot.images import DescriptionError, VisionAccessError
from tests.conftest import add_slide_images, slide_record
from tests.test_answer import world  # noqa: F401  (fixture: fakes Pinecone and LithosAI)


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


def test_refusal_over_budget_exits_nonzero_and_says_owner_must_decide(make_corpus, cli_env, fake_pinecone):
    clients = fake_pinecone(index_exists=False)
    cli_env.setenv("RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET", "10")
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])
    assert info.value.code != 0
    assert "owner must decide" in str(info.value.code)
    assert "--confirm-quota" in str(info.value.code)
    assert clients[0].created == [] and clients[0].upserts == [], "a refused run writes nothing"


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


def test_report_prints_all_five_counts_and_failed_ids_on_a_rerun(make_corpus, cli_env, fake_pinecone, capsys):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    main(["ingest", "--corpus-root", str(root)])
    capsys.readouterr()
    main(["ingest", "--corpus-root", str(root)])
    out = capsys.readouterr().out
    assert "added: 0 updated: 0 unchanged: 1 deleted: 0 failed: 0 []" in out


def test_rejected_item_is_listed_in_the_report_and_the_run_exits_cleanly(make_corpus, cli_env, fake_pinecone, capsys):
    slide = slide_record(1)
    fake_pinecone(index_exists=True, reject_ids=[slide["id"]])
    root = make_corpus(slides=[slide])
    main(["ingest", "--corpus-root", str(root)])
    out = capsys.readouterr().out
    assert "failed: 1" in out
    assert slide["id"] in out
    assert "re-run" in out


def test_persistent_rate_limit_while_reading_the_index_is_a_clear_exit(make_corpus, cli_env, fake_pinecone):
    fake_pinecone(index_exists=True, read_errors=[RateLimitError("monthly limit")] * 20)
    cli_env.setattr("ragbot.ingest.time.sleep", lambda *_: None)
    root = make_corpus(slides=[slide_record(1)])
    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])
    assert "rate limit" in str(info.value.code).lower()
    assert "retry later" in str(info.value.code).lower()
    assert "nothing was written" in str(info.value.code).lower()


# --- Slide images in the report -------------------------------------------------------

IMAGE_DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"


@pytest.fixture
def cli_images(cli_env, tmp_path, monkeypatch):
    """CLI with images: the description cache lives in tmp, not in the repo."""
    monkeypatch.setattr("ragbot.cli.IMAGE_CACHE_PATH", tmp_path / "image-descriptions.jsonl")
    return cli_env


def add_images(root, pngs):
    add_slide_images(
        root,
        doc_id="01-Accounting-101/postclass/session2Atest.md",
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs=pngs,
    )


def use_describer(monkeypatch, describe):
    monkeypatch.setattr("ragbot.ingest.make_describer", lambda api_key, model: describe)


def test_report_prints_slide_image_counts(make_corpus, cli_images, fake_pinecone, capsys):
    fake_pinecone(index_exists=True)
    use_describer(cli_images, lambda chunk_id, png: "A chart.")
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x"})

    main(["ingest", "--corpus-root", str(root)])

    out = capsys.readouterr().out
    assert "images: 1 (from cache 0, described 1, description failed 0)" in out


def test_failed_description_is_listed_by_id_and_the_run_exits_cleanly(make_corpus, cli_images, fake_pinecone, capsys):
    fake_pinecone(index_exists=True)

    def broken(chunk_id, png):
        raise DescriptionError("HTTP 500: upstream down")

    use_describer(cli_images, broken)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x"})

    main(["ingest", "--corpus-root", str(root)])

    out = capsys.readouterr().out
    assert "description failed 1" in out
    assert f"{IMAGE_DIR}/session2Atest.pdf-0003-01.png" in out
    assert "HTTP 500: upstream down" in out
    assert "re-run" in out


def test_account_refusal_exits_nonzero_and_says_nothing_was_written(make_corpus, cli_images, fake_pinecone):
    clients = fake_pinecone(index_exists=True)

    def refused(chunk_id, png):
        raise VisionAccessError("HTTP 402: insufficient credit")

    use_describer(cli_images, refused)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x"})

    with pytest.raises(SystemExit) as info:
        main(["ingest", "--corpus-root", str(root)])

    assert "402" in str(info.value.code)
    assert "Nothing was written" in str(info.value.code)
    assert all(c.upserts == [] and c.deletes == [] and c.created == [] for c in clients)


def test_dry_run_prints_slide_image_counts_without_any_vision_call(make_corpus, cli_images, monkeypatch, capsys):
    def boom(api_key, model):
        raise AssertionError("a dry run must not build the vision client")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x", "session2Atest.pdf-0004-01.png": b"y"})

    main(["ingest", "--corpus-root", str(root), "--dry-run"])

    out = capsys.readouterr().out
    assert "dry run" in out
    assert "images: 2 (from cache 0, to describe 2)" in out


def test_dry_run_with_skip_images_prints_skipped_images_and_no_vision_estimate(
    make_corpus, cli_images, monkeypatch, capsys
):
    def boom(api_key, model):
        raise AssertionError("a dry run must not build the vision client")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x", "session2Atest.pdf-0004-01.png": b"y"})

    main(["ingest", "--corpus-root", str(root), "--dry-run", "--skip-images"])

    out = capsys.readouterr().out
    assert "dry run" in out
    assert "images: 2 (from cache 0, skipped 2)" in out
    assert "to describe" not in out


def test_skip_images_run_prints_skipped_count_and_makes_no_vision_call(
    make_corpus, cli_images, fake_pinecone, monkeypatch, capsys
):
    clients = fake_pinecone(index_exists=True)

    def boom(api_key, model):
        raise AssertionError("skip mode must not build the vision client")

    monkeypatch.setattr("ragbot.ingest.make_describer", boom)
    root = make_corpus(slides=[slide_record(1)])
    add_images(root, {"session2Atest.pdf-0003-01.png": b"x"})

    main(["ingest", "--corpus-root", str(root), "--skip-images"])

    out = capsys.readouterr().out
    assert "images: 1 (from cache 0, described 0, description failed 0, skipped 1)" in out
    assert clients[0].stored_ids() == {slide_record(1)["id"]}, "the uncached image is not written"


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


def test_ask_connection_failure_exits_with_the_message_and_no_traceback(cli_env, world):
    world.search_error = PineconeConnectionError("connection reset")
    with pytest.raises(SystemExit) as info:
        main(["ask", "What is survivor bias?"])
    assert isinstance(info.value.code, str)
    assert "Pinecone is unavailable" in info.value.code


EVAL_CHUNK_ID = "02-Statistics-101/slides/Session2A.md#0001"


def _eval_golden(tmp_path):
    golden = tmp_path / "golden.json"
    golden.write_text(
        json.dumps(
            [
                {
                    "id": "g01",
                    "question": "What is survivor bias?",
                    "expected_chunk_ids": [EVAL_CHUNK_ID],
                    "out_of_corpus": False,
                    "kind": "slide",
                    "notes": "",
                }
            ]
        ),
        encoding="utf-8",
    )
    return golden


def _eval_judge(*, grounded: bool = True, reason: str = "Supported by excerpt 1."):
    """An httpx2 async transport handler returning a ``final_result`` grounding verdict for the judge agent."""

    async def handle(self: httpx2.AsyncHTTPTransport, request: httpx2.Request) -> httpx2.Response:
        payload = json.loads(request.content)
        body = {
            "id": "chatcmpl-judge",
            "object": "chat.completion",
            "created": 0,
            "model": payload.get("model", "m"),
            "choices": [
                {
                    "index": 0,
                    "finish_reason": "tool_calls",
                    "message": {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "call_judge",
                                "type": "function",
                                "function": {
                                    "name": "final_result",
                                    "arguments": json.dumps({"grounded": grounded, "reason": reason}),
                                },
                            }
                        ],
                    },
                }
            ],
            "usage": {"prompt_tokens": 12, "completion_tokens": 6, "total_tokens": 18},
        }
        return httpx2.Response(200, json=body)

    return handle


def test_eval_writes_the_summary_file_and_prints_the_headline(tmp_path, cli_env, capsys):
    chunk = RetrievedChunk(id=EVAL_CHUNK_ID, text="Survivor bias excerpt", source_kind="slide", module="02")
    cli_env.setattr(
        "ragbot.eval.ask",
        lambda question, settings=None, **_: Answer(text="Survivor bias is a sampling error.", chunks=[chunk]),
    )
    cli_env.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", _eval_judge(grounded=True))
    out = tmp_path / "summary.json"

    main(["eval", "--golden", str(_eval_golden(tmp_path)), "--out", str(out)])

    text = capsys.readouterr().out
    assert "recall@8: 1.00" in text
    assert "grounded: 1/1" in text
    assert "errors: 0" in text
    assert str(out) in text
    summary = json.loads(out.read_text(encoding="utf-8"))
    assert summary["item_count"] == 1
    assert summary["items"][0]["grounded"] is True


def test_eval_exits_nonzero_when_a_question_errored_and_still_writes_the_summary(tmp_path, cli_env):
    def failing_ask(question, settings=None, **_):
        raise AskError("no index")

    cli_env.setattr("ragbot.eval.ask", failing_ask)
    cli_env.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", _eval_judge(grounded=True))
    out = tmp_path / "summary.json"

    with pytest.raises(SystemExit) as info:
        main(["eval", "--golden", str(_eval_golden(tmp_path)), "--out", str(out)])

    assert info.value.code != 0
    assert json.loads(out.read_text(encoding="utf-8"))["errors"] == 1


def test_eval_missing_key_exits_naming_the_key_before_any_question(tmp_path, cli_env):
    cli_env.delenv("LITHOSAI_API_KEY")

    def must_not_be_asked(*args, **kwargs):
        raise AssertionError("asked before the key check")

    cli_env.setattr("ragbot.eval.ask", must_not_be_asked)

    with pytest.raises(SystemExit) as info:
        main(["eval", "--golden", str(_eval_golden(tmp_path)), "--out", str(tmp_path / "summary.json")])

    assert "LITHOSAI_API_KEY" in str(info.value.code)
    assert not (tmp_path / "summary.json").exists()


def test_ask_requires_a_question(cli_env):
    with pytest.raises(SystemExit) as info:
        main(["ask"])
    assert info.value.code != 0


def test_cli_configures_logfire_before_the_command_runs(make_corpus, cli_env, monkeypatch):
    order: list[str] = []
    monkeypatch.setattr("ragbot.cli.configure_logfire", lambda settings: order.append("configure"))

    def fake_ask(question, session_filters=None, settings=None):
        order.append("ask")
        return Answer(text="ok")

    monkeypatch.setattr("ragbot.cli.ask", fake_ask)
    main(["ask", "What is survivor bias?"])
    assert order == ["configure", "ask"]


def test_chat_runs_the_multi_turn_loop_with_settings_from_the_environment(cli_env):
    seen = {}

    def fake_run_chat(settings, **kwargs):
        seen["settings"] = settings

    cli_env.setattr("ragbot.cli.run_chat", fake_run_chat)
    main(["chat"])
    assert seen["settings"].pinecone_api_key == "pc-test"
    assert seen["settings"].lithosai_api_key == "li-test"


def test_chat_missing_key_exits_with_message_naming_the_key(cli_env):
    cli_env.delenv("LITHOSAI_API_KEY")
    with pytest.raises(SystemExit) as info:
        main(["chat"])
    assert "LITHOSAI_API_KEY" in str(info.value.code)


# --- ask filters: --source-kind and --module -------------------------------------------


def _capture_ask(cli_env):
    from ragbot.answer import Answer

    seen = {}

    def fake_ask(question, settings=None, **kwargs):
        seen.update(kwargs)
        return Answer(text="ok", images=[], prompt_version="v1", model="m")

    cli_env.setattr("ragbot.cli.ask", fake_ask)
    return seen


def test_ask_passes_source_kind_and_module_as_session_filters(cli_env, capsys):
    seen = _capture_ask(cli_env)
    main(["ask", "What is survivor bias?", "--source-kind", "slide", "--module", "statistics"])
    assert seen["session_filters"] == {
        "source_kind": "slide",
        "module": ("02-Statistics-101", "03_statistics"),
    }


def test_ask_accepts_a_raw_module_name_as_well(cli_env, capsys):
    seen = _capture_ask(cli_env)
    main(["ask", "What is survivor bias?", "--module", "03_statistics"])
    assert seen["session_filters"] == {"module": ("02-Statistics-101", "03_statistics")}


def test_ask_without_filter_flags_passes_no_session_filters(cli_env, capsys):
    seen = _capture_ask(cli_env)
    main(["ask", "What is survivor bias?"])
    assert seen["session_filters"] is None


def test_ask_rejects_an_unknown_source_kind(cli_env):
    _capture_ask(cli_env)
    with pytest.raises(SystemExit) as info:
        main(["ask", "What is survivor bias?", "--source-kind", "video"])
    assert info.value.code != 0


def test_ask_rejects_an_unknown_module_and_lists_the_choices(cli_env, capsys):
    _capture_ask(cli_env)
    with pytest.raises(SystemExit) as info:
        main(["ask", "What is survivor bias?", "--module", "no-such-module"])
    assert info.value.code != 0
    err = capsys.readouterr().err
    assert "statistics" in err
