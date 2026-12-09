"""Eval harness: the golden set through ask(), recall at the reranked cutoff, a yes/no grounding
verdict per answer, and a summary file.

Seams: ``run_eval`` (golden items in, summary out), ``write_summary``, ``load_golden_set``.
ask() is faked at the ``ask_fn`` seam; the grounding judge's LithosAI client is faked with a
scripted object, so no test touches the network.
"""

import json
from dataclasses import replace
from types import SimpleNamespace

import httpx
import openai
import pytest

from ragbot.answer import REFUSAL, Answer, AskError, RetrievedChunk
from ragbot.config import DEFAULT_ANSWER_MODEL, MissingKeyError, Settings
from ragbot.eval import DEFAULT_GOLDEN_PATH, GoldenItem, load_golden_set, run_eval, write_summary

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}
LITHOSAI_URL = "https://api.lithosai.cloud/v1/chat/completions"

SUMMARY_FIELDS = {
    "run_at",
    "prompt_version",
    "answer_model",
    "candidates",
    "cutoff",
    "item_count",
    "answered",
    "errors",
    "recall_at_cutoff",
    "grounded_count",
    "grounded_rate",
    "items",
}
ITEM_FIELDS = {
    "id",
    "source_kind",
    "question",
    "out_of_corpus",
    "expected_chunk_ids",
    "retrieved_chunk_ids",
    "recall",
    "answer",
    "grounded",
    "error",
}


def settings(**overrides):
    return replace(Settings.from_env(KEYS), **overrides)


def cid(i: int) -> str:
    return f"02-Statistics-101/slides/S{i}.md#0000"


def chunk(i: int) -> RetrievedChunk:
    return RetrievedChunk(
        id=cid(i), text=f"excerpt {i} about sampling", source_kind="slide", module="02-Statistics-101"
    )


def item(item_id: str, expected=(), out=False, question=None) -> GoldenItem:
    return GoldenItem(
        id=item_id,
        question=question or f"question {item_id}?",
        expected_chunk_ids=list(expected),
        out_of_corpus=out,
        source_kind="slide",
        notes="",
    )


class ScriptedAsk:
    """Stands in for ``ragbot.answer.ask``. Outcomes are keyed by question; an Exception is raised."""

    def __init__(self, outcomes):
        self.outcomes = outcomes
        self.calls = []

    def __call__(self, question, settings=None, **_):
        self.calls.append(question)
        outcome = self.outcomes[question]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class FakeJudgeLLM:
    """Stands in for the LithosAI client used by the grounding judge. Replies are consumed in order;
    each reply is (content, reasoning_content) or an Exception to raise."""

    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []
        self.chat = SimpleNamespace(completions=self)

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if not self.replies:
            raise AssertionError("the judge was called more times than the test scripted")
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        content, reasoning = reply
        message = SimpleNamespace(role="assistant", content=content, reasoning_content=reasoning)
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="stop", message=message)])


def run(items, outcomes, replies=(), **overrides):
    return run_eval(
        items,
        settings=settings(**overrides),
        ask_fn=ScriptedAsk(outcomes),
        llm=FakeJudgeLLM(replies),
    )


def rows_by_id(summary):
    return {row["id"]: row for row in summary["items"]}


def test_summary_file_has_the_expected_fields(tmp_path):
    items = [item("g01", expected=[cid(1)]), item("g19", out=True)]
    outcomes = {
        items[0].question: Answer(text="A sampling answer.", chunks=[chunk(1)]),
        items[1].question: Answer(text=REFUSAL),
    }
    summary = run(items, outcomes, replies=[("yes", "")])
    path = tmp_path / "nested" / "summary.json"

    write_summary(summary, path)

    data = json.loads(path.read_text(encoding="utf-8"))
    assert SUMMARY_FIELDS <= set(data)
    assert data["item_count"] == 2
    assert data["prompt_version"] == "v2"
    assert data["answer_model"] == DEFAULT_ANSWER_MODEL
    assert data["candidates"] == 50
    assert data["cutoff"] == 8
    for row in data["items"]:
        assert ITEM_FIELDS <= set(row)


def test_recall_counts_expected_chunks_found_in_the_cutoff_window():
    items = [item("g01", expected=[cid(1)])]
    outcomes = {items[0].question: Answer(text="a", chunks=[chunk(2), chunk(1)])}

    summary = run(items, outcomes, replies=[("yes", "")], top_n=2)

    assert summary["cutoff"] == 2
    assert summary["items"][0]["recall"] == 1.0
    assert summary["recall_at_cutoff"] == 1.0


def test_recall_ignores_chunks_past_the_cutoff():
    items = [item("g01", expected=[cid(1)])]
    outcomes = {items[0].question: Answer(text="a", chunks=[chunk(2), chunk(1)])}

    summary = run(items, outcomes, replies=[("yes", "")], top_n=1)

    assert summary["items"][0]["recall"] == 0.0
    assert summary["items"][0]["retrieved_chunk_ids"] == [cid(2)]


def test_recall_is_the_share_of_expected_chunks_that_were_found():
    items = [item("g01", expected=[cid(1), cid(4)])]
    outcomes = {items[0].question: Answer(text="a", chunks=[chunk(1), chunk(2)])}

    summary = run(items, outcomes, replies=[("yes", "")])

    assert summary["items"][0]["recall"] == 0.5


def test_out_of_corpus_items_have_no_recall_and_do_not_count_toward_the_mean():
    items = [item("g01", expected=[cid(1)]), item("g19", out=True)]
    outcomes = {
        items[0].question: Answer(text="a", chunks=[chunk(1)]),
        items[1].question: Answer(text="a model answer", chunks=[chunk(5)]),
    }

    summary = run(items, outcomes, replies=[("yes", ""), ("no", "")])

    by_id = rows_by_id(summary)
    assert by_id["g19"]["recall"] is None
    assert by_id["g19"]["expected_chunk_ids"] == []
    assert summary["recall_at_cutoff"] == 1.0


def test_refusal_is_grounded_without_a_judge_call():
    items = [item("g19", out=True)]
    outcomes = {items[0].question: Answer(text=REFUSAL)}
    llm = FakeJudgeLLM([])

    summary = run_eval(items, settings=settings(), ask_fn=ScriptedAsk(outcomes), llm=llm)

    assert summary["items"][0]["grounded"] is True
    assert llm.calls == []


def test_grounding_judge_sees_excerpts_and_answer_and_reads_message_content_only():
    items = [item("g01", expected=[cid(1)], question="What is survivor bias?")]
    outcomes = {items[0].question: Answer(text="It is a sampling error.", chunks=[chunk(1)])}
    llm = FakeJudgeLLM([("no", "yes, this looks grounded to me")])

    summary = run_eval(items, settings=settings(), ask_fn=ScriptedAsk(outcomes), llm=llm)

    assert summary["items"][0]["grounded"] is False
    sent = llm.calls[0]["messages"][-1]["content"]
    assert "excerpt 1 about sampling" in sent
    assert "It is a sampling error." in sent
    assert llm.calls[0]["model"] == DEFAULT_ANSWER_MODEL


def test_grounded_rate_is_yes_verdicts_over_graded_answers():
    items = [item("g01", expected=[cid(1)]), item("g02", expected=[cid(2)]), item("g03", expected=[cid(3)])]
    outcomes = {
        items[0].question: Answer(text="a", chunks=[chunk(1)]),
        items[1].question: Answer(text="b", chunks=[chunk(2)]),
        items[2].question: Answer(text="c", chunks=[chunk(3)]),
    }

    summary = run(items, outcomes, replies=[("yes", ""), ("no", ""), ("yes", "")])

    assert summary["grounded_count"] == 2
    assert summary["grounded_rate"] == pytest.approx(2 / 3)


def test_judge_reply_other_than_yes_or_no_is_an_item_error_and_the_run_continues():
    items = [item("g01", expected=[cid(1)]), item("g02", expected=[cid(2)])]
    outcomes = {
        items[0].question: Answer(text="a", chunks=[chunk(1)]),
        items[1].question: Answer(text="b", chunks=[chunk(2)]),
    }

    summary = run(items, outcomes, replies=[("probably", ""), ("yes", "")])

    by_id = rows_by_id(summary)
    assert by_id["g01"]["grounded"] is None
    assert "yes or no" in by_id["g01"]["error"]
    assert by_id["g01"]["recall"] == 1.0
    assert by_id["g02"]["grounded"] is True
    assert summary["errors"] == 1


def test_lithosai_error_during_judging_is_recorded_and_the_run_continues():
    items = [item("g01", expected=[cid(1)]), item("g02", expected=[cid(2)])]
    outcomes = {
        items[0].question: Answer(text="a", chunks=[chunk(1)]),
        items[1].question: Answer(text="b", chunks=[chunk(2)]),
    }
    response = httpx.Response(402, request=httpx.Request("POST", LITHOSAI_URL))
    quota = openai.APIStatusError("lithosai error", response=response, body={"error": {"code": "insufficient_quota"}})

    summary = run(items, outcomes, replies=[quota, ("yes", "")])

    by_id = rows_by_id(summary)
    assert "grounding check" in by_id["g01"]["error"]
    assert by_id["g02"]["grounded"] is True
    assert summary["errors"] == 1


def test_the_grounding_judge_call_is_traced_like_every_lithosai_call(capfire, monkeypatch):
    """With no injected client, the judge is built by the same LithosAI factory as ask(), so its
    HTTP request is an instrumented span carrying the model."""
    items = [item("g01", expected=[cid(1)], question="What is survivor bias?")]
    outcomes = {items[0].question: Answer(text="It is a sampling error.", chunks=[chunk(1)])}

    def handler(request: httpx.Request) -> httpx.Response:
        body = {
            "id": "chatcmpl-judge",
            "object": "chat.completion",
            "created": 0,
            "model": DEFAULT_ANSWER_MODEL,
            "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "yes"}}],
        }
        return httpx.Response(200, json=body)

    def make_client(api_key=None, base_url=None, **_):
        return openai.OpenAI(
            api_key=api_key,
            base_url=base_url,
            max_retries=0,
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )

    monkeypatch.setattr("ragbot.llm.OpenAI", make_client)

    summary = run_eval(items, settings=settings(), ask_fn=ScriptedAsk(outcomes))

    assert summary["items"][0]["grounded"] is True
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    judged = [span for span in spans if span["attributes"].get("gen_ai.request.model") == DEFAULT_ANSWER_MODEL]
    assert judged, "the judge's LithosAI request should be an instrumented LLM span"


def test_failed_ask_is_recorded_and_is_not_counted_as_a_recall_miss():
    items = [item("g01", expected=[cid(1)]), item("g02", expected=[cid(2)])]
    outcomes = {
        items[0].question: AskError("Pinecone rate limit or monthly quota hit. Nothing was answered."),
        items[1].question: Answer(text="b", chunks=[chunk(2)]),
    }

    summary = run(items, outcomes, replies=[("yes", "")])

    by_id = rows_by_id(summary)
    assert by_id["g01"]["error"].startswith("Pinecone rate limit")
    assert by_id["g01"]["recall"] is None
    assert by_id["g01"]["grounded"] is None
    assert by_id["g02"]["recall"] == 1.0
    assert summary["errors"] == 1
    assert summary["answered"] == 1
    assert summary["recall_at_cutoff"] == 1.0


def test_missing_keys_fail_before_any_question_is_asked():
    ask = ScriptedAsk({})

    with pytest.raises(MissingKeyError, match="PINECONE_API_KEY"):
        run_eval(
            [item("g01")],
            settings=replace(settings(), pinecone_api_key=None),
            ask_fn=ask,
            llm=FakeJudgeLLM([]),
        )
    assert ask.calls == []


def test_load_golden_set_reads_the_item_fields(tmp_path):
    path = tmp_path / "golden.json"
    path.write_text(
        json.dumps(
            [
                {
                    "id": "g01",
                    "question": "Q?",
                    "expected_chunk_ids": ["a#0000"],
                    "out_of_corpus": False,
                    "kind": "slide",
                    "notes": "n",
                }
            ]
        ),
        encoding="utf-8",
    )

    assert load_golden_set(path) == [
        GoldenItem(
            id="g01", question="Q?", expected_chunk_ids=["a#0000"], out_of_corpus=False, source_kind="slide", notes="n"
        )
    ]


def test_default_golden_path_is_the_committed_set_of_twenty_questions():
    assert len(load_golden_set(DEFAULT_GOLDEN_PATH)) == 20
