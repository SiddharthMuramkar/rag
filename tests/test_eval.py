"""Eval harness: the golden set through the tutor, recall at the reranked cutoff, a yes/no grounding
verdict per answer, threshold checks, and a summary file.

Seams: ``run_eval`` / ``arun_eval`` (golden items in, summary out), ``write_summary``,
``load_golden_set``, and ``check_eval_thresholds``. No test touches the live network.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import httpx
import httpx2
import openai
import pytest
from pydantic_ai.exceptions import (
    AgentRunError,
    ModelAPIError,
    ModelConnectionError,
    ModelHTTPError,
    ModelRequestTimeout,
    OutputTokenLimitExceeded,
)

from ragbot.ai import agents
from ragbot.ai import provider as provider_mod
from ragbot.answer import REFUSAL, Answer, AnswerTrace, AskError, RetrievedChunk, Usage
from ragbot.config import (
    AI_GATEWAY_KEY,
    DEFAULT_ANSWER_MODEL,
    LITHOSAI_KEY,
    VERCEL_AI_GATEWAY_BASE_URL,
    VERCEL_DEFAULT_MODEL,
    MissingKeyError,
    Settings,
)
from ragbot.eval import (
    DEFAULT_GOLDEN_PATH,
    GoldenItem,
    arun_eval,
    check_eval_thresholds,
    load_golden_set,
    run_eval,
    write_summary,
)
from ragbot.observability import instrument_pydantic_ai
from ragbot.retrieval.base import RetrievalResult
from ragbot.retrieval.local import LocalCorpusRetriever
from tests.conftest import slide_record

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}
VERCEL_KEYS = {"PINECONE_API_KEY": "pc-test", "AI_GATEWAY_API_KEY": "vg-test"}
LITHOSAI_URL = "https://api.lithosai.cloud/v1/chat/completions"

SUMMARY_FIELDS = {
    "run_at",
    "prompt_version",
    "provider",
    "answer_model",
    "judge_model",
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


def settings(**overrides: Any) -> Settings:
    return replace(Settings.from_env(KEYS), **overrides)


def cid(i: int) -> str:
    return f"02-Statistics-101/slides/S{i}.md#0000"


def chunk(i: int) -> RetrievedChunk:
    return RetrievedChunk(
        id=cid(i), text=f"excerpt {i} about sampling", source_kind="slide", module="02-Statistics-101"
    )


def item(item_id: str, expected: Any = (), out: bool = False, question: str | None = None) -> GoldenItem:
    return GoldenItem(
        id=item_id,
        question=question or f"question {item_id}?",
        expected_chunk_ids=list(expected),
        out_of_corpus=out,
        source_kind="slide",
        notes="",
    )


def _final_result_completion(model_name: str, args: dict[str, Any], *, call_id: str = "call_1") -> dict[str, Any]:
    return {
        "id": f"chatcmpl-{call_id}",
        "object": "chat.completion",
        "created": 0,
        "model": model_name,
        "choices": [
            {
                "index": 0,
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": call_id,
                            "type": "function",
                            "function": {"name": "final_result", "arguments": json.dumps(args)},
                        }
                    ],
                },
            }
        ],
        "usage": {"prompt_tokens": 12, "completion_tokens": 6, "total_tokens": 18},
    }


class ScriptedAsk:
    """Stands in for ``ragbot.answer.ask``. Outcomes are keyed by question; an Exception is raised."""

    def __init__(self, outcomes: dict[str, Any]) -> None:
        self.outcomes = outcomes
        self.calls: list[str] = []

    def __call__(self, question: str, settings: Settings | None = None, **_: Any) -> Answer:
        self.calls.append(question)
        outcome = self.outcomes[question]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class FakeJudgeLLM:
    """Stands in for the legacy completions client used by unit tests. Replies are consumed in order;
    each reply is (content, reasoning_content) or an Exception to raise."""

    def __init__(self, replies: Any) -> None:
        self.replies = list(replies)
        self.calls: list[dict[str, Any]] = []
        self.chat = SimpleNamespace(completions=self)

    def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        if not self.replies:
            raise AssertionError("the judge was called more times than the test scripted")
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        content, reasoning = reply
        message = SimpleNamespace(role="assistant", content=content, reasoning_content=reasoning)
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="stop", message=message)])


def run(items: Any, outcomes: dict[str, Any], replies: Any = (), **overrides: Any) -> dict[str, Any]:
    return run_eval(
        items,
        settings=settings(**overrides),
        ask_fn=ScriptedAsk(outcomes),
        llm=FakeJudgeLLM(replies),
    )


def rows_by_id(summary: dict[str, Any]) -> dict[str, dict[str, Any]]:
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
    assert data["provider"] == "lithosai"
    assert data["answer_model"] == DEFAULT_ANSWER_MODEL
    assert data["judge_model"] == DEFAULT_ANSWER_MODEL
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


def test_the_grounding_judge_call_is_traced_via_pydantic_ai_agent(capfire, monkeypatch):
    """With no injected llm, the judge runs through ``eval_grounding_judge_agent`` (never the raw
    ``lithosai_client``), emitting instrumented Pydantic AI spans carrying the model."""
    instrument_pydantic_ai()
    monkeypatch.setattr("ragbot.llm.OpenAI", lambda *a, **k: pytest.fail("raw OpenAI client must not be built"))
    items = [item("g01", expected=[cid(1)], question="What is survivor bias?")]
    outcomes = {items[0].question: Answer(text="It is a sampling error.", chunks=[chunk(1)])}
    requests: list[httpx2.Request] = []

    async def handle(self: httpx2.AsyncHTTPTransport, request: httpx2.Request) -> httpx2.Response:
        requests.append(request)
        body = _final_result_completion(
            DEFAULT_ANSWER_MODEL,
            {"grounded": True, "reason": "Supported by excerpt 1."},
        )
        return httpx2.Response(200, json=body)

    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", handle)

    summary = run_eval(items, settings=settings(), ask_fn=ScriptedAsk(outcomes))

    assert summary["items"][0]["grounded"] is True
    assert summary["errors"] == 0
    assert len(requests) == 1
    assert requests[0].url.host == "api.lithosai.cloud"
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    judged = [span for span in spans if span["attributes"].get("gen_ai.request.model") == DEFAULT_ANSWER_MODEL]
    assert judged, "the judge agent's LLM request should be an instrumented Pydantic AI span"
    assert any(span["attributes"].get("gen_ai.agent.name") == "eval_grounding_judge_agent" for span in spans)


def test_live_eval_uses_agent_judge_on_vercel_and_reuses_one_model_pool(monkeypatch):
    """Live runs with ``llm=None`` route through Vercel AI Gateway on ``eval_grounding_judge_agent``
    and reuse a single pooled ``httpx2.AsyncClient`` across all items, closing it on exit."""
    monkeypatch.setattr("ragbot.llm.OpenAI", lambda *a, **k: pytest.fail("raw OpenAI client must not be built"))
    created_clients: list[httpx2.AsyncClient] = []
    real_factory = provider_mod.create_async_httpx2_client

    def spy_client(*args: Any, **kwargs: Any) -> httpx2.AsyncClient:
        client = real_factory(*args, **kwargs)
        created_clients.append(client)
        return client

    monkeypatch.setattr(provider_mod, "create_async_httpx2_client", spy_client)

    seen_hosts: list[str] = []
    seen_models: list[str] = []

    async def handle(self: httpx2.AsyncHTTPTransport, request: httpx2.Request) -> httpx2.Response:
        seen_hosts.append(request.url.host)
        payload = json.loads(request.content)
        seen_models.append(payload["model"])
        body_text = json.dumps(payload["messages"])
        if "Invented claim." in body_text:
            verdict = {"grounded": False, "reason": "Adds an unsupported claim."}
        else:
            verdict = {"grounded": True, "reason": "Matches excerpt 1."}
        return httpx2.Response(
            200,
            json=_final_result_completion(payload["model"], verdict, call_id=f"call_{len(seen_models)}"),
        )

    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", handle)

    vercel_settings = Settings.from_env(
        {
            **VERCEL_KEYS,
            "RAGBOT_TUTOR_MODEL": "deepseek/deepseek-v4.1-flash",
            "RAGBOT_JUDGE_MODEL": "anthropic/claude-haiku-4.5",
        }
    )
    items = [
        item("g01", expected=[cid(1)]),
        item("g02", expected=[cid(2)]),
        item("g19", out=True),
    ]
    outcomes = {
        items[0].question: Answer(text="Supported sampling claim.", chunks=[chunk(1)]),
        items[1].question: Answer(text="Invented claim.", chunks=[chunk(2)]),
        items[2].question: Answer(text=REFUSAL),
    }

    summary = run_eval(items, settings=vercel_settings, ask_fn=ScriptedAsk(outcomes))

    assert len(created_clients) == 1, "all items must share one ModelPool HTTP client"
    assert created_clients[0].is_closed
    assert created_clients[0].timeout.read == 60.0
    assert created_clients[0].timeout.connect == 10.0
    assert seen_hosts == [httpx2.URL(VERCEL_AI_GATEWAY_BASE_URL).host] * 2
    assert seen_models == ["anthropic/claude-haiku-4.5"] * 2
    assert summary["provider"] == "vercel"
    assert summary["answer_model"] == "deepseek/deepseek-v4.1-flash"
    assert summary["judge_model"] == "anthropic/claude-haiku-4.5"
    assert [row["grounded"] for row in summary["items"]] == [True, False, True]
    assert summary["grounded_count"] == 2
    assert summary["grounded_rate"] == pytest.approx(2 / 3)
    assert summary["errors"] == 0


def test_retriever_override_pairs_local_retriever_with_live_vercel_without_pinecone(make_corpus, monkeypatch):
    """Passing ``retriever`` runs against that retriever + live Vercel AI Gateway with no PINECONE_API_KEY
    and reuses the same ModelPool across both tutor and judge calls."""
    monkeypatch.setattr("ragbot.answer.Pinecone", lambda *a, **k: pytest.fail("Pinecone must not be built"))
    monkeypatch.setattr("ragbot.llm.OpenAI", lambda *a, **k: pytest.fail("raw OpenAI client must not be built"))

    created_clients: list[httpx2.AsyncClient] = []
    real_factory = provider_mod.create_async_httpx2_client

    def spy_client(*args: Any, **kwargs: Any) -> httpx2.AsyncClient:
        client = real_factory(*args, **kwargs)
        created_clients.append(client)
        return client

    monkeypatch.setattr(provider_mod, "create_async_httpx2_client", spy_client)

    slide = slide_record(
        1,
        text="Survivor bias happens when failed companies are dropped from a sample before testing.",
    )
    root = make_corpus(slides=[slide])
    retriever = LocalCorpusRetriever(root)

    seen_roles: list[str] = []

    async def handle(self: httpx2.AsyncHTTPTransport, request: httpx2.Request) -> httpx2.Response:
        assert request.url.host == httpx2.URL(VERCEL_AI_GATEWAY_BASE_URL).host
        payload = json.loads(request.content)
        final_tool = next(t for t in payload["tools"] if t["function"]["name"] == "final_result")
        tool_props = final_tool["function"]["parameters"]["properties"]
        if "answer_markdown" in tool_props:
            seen_roles.append("tutor")
            args = {
                "answer_markdown": "Survivor bias occurs when failed companies are dropped from a sample.",
                "used_excerpt_numbers": [1],
                "is_refusal": False,
                "key_takeaway": "Dropped failures distort sample averages.",
                "next_action_hint": "Ask another course question to keep exploring.",
                "ready_to_advance": False,
                "confusion_detected": False,
            }
        else:
            seen_roles.append("judge")
            args = {"grounded": True, "reason": "Directly stated in excerpt 1."}
        return httpx2.Response(
            200,
            json=_final_result_completion(payload["model"], args, call_id=f"call_{len(seen_roles)}"),
        )

    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", handle)

    # Note: NO PINECONE_API_KEY and NO LITHOSAI_API_KEY.
    live_vercel = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-only"})
    items = [
        item("g01", expected=[slide["id"]], question="What is survivor bias?"),
        item("g20", out=True, question="How do I configure a Kubernetes ingress controller?"),
    ]

    summary = run_eval(items, settings=live_vercel, retriever=retriever)

    assert len(created_clients) == 1
    assert created_clients[0].is_closed
    assert seen_roles == ["tutor", "judge"]
    assert summary["provider"] == "vercel"
    assert summary["answer_model"] == VERCEL_DEFAULT_MODEL
    assert summary["judge_model"] == VERCEL_DEFAULT_MODEL
    assert summary["errors"] == 0
    assert summary["recall_at_cutoff"] == 1.0
    assert summary["grounded_rate"] == 1.0
    by_id = rows_by_id(summary)
    assert by_id["g01"]["answer"] == "Survivor bias occurs when failed companies are dropped from a sample."
    assert by_id["g01"]["grounded"] is True
    assert by_id["g20"]["answer"] == REFUSAL
    assert by_id["g20"]["grounded"] is True
    assert by_id["g20"]["recall"] is None


def test_retriever_override_still_requires_active_llm_key_before_searching():
    class ExplodingRetriever:
        def search(self, *args: Any, **kwargs: Any) -> RetrievalResult:
            raise AssertionError("retriever.search ran before the key check")

    with pytest.raises(MissingKeyError, match=LITHOSAI_KEY):
        run_eval([item("g01")], settings=Settings(), retriever=ExplodingRetriever())

    with pytest.raises(MissingKeyError, match=AI_GATEWAY_KEY):
        run_eval(
            [item("g01")],
            settings=Settings.from_env({"RAGBOT_PROVIDER": "vercel", "LITHOSAI_API_KEY": "li-ignored"}),
            retriever=ExplodingRetriever(),
        )


@pytest.mark.parametrize(
    ("error", "expected_fragment"),
    [
        (ModelConnectionError("m", "connection reset"), "Vercel AI Gateway could not be reached"),
        (ModelRequestTimeout("m", 30.0), "Vercel AI Gateway could not be reached"),
        (ModelAPIError("m", "bad gateway payload"), "Vercel AI Gateway request failed"),
        (ModelHTTPError(503, "m", {"error": "overloaded"}), "Vercel AI Gateway returned 503."),
        (AgentRunError("output validation failed"), "grounding check failed: output validation failed"),
    ],
)
def test_agent_judge_errors_record_provider_label_and_continue(monkeypatch, error, expected_fragment):
    vercel_settings = Settings.from_env(VERCEL_KEYS)
    items = [item("g01", expected=[cid(1)]), item("g02", expected=[cid(2)])]
    outcomes = {
        items[0].question: Answer(text="a", chunks=[chunk(1)]),
        items[1].question: Answer(text="b", chunks=[chunk(2)]),
    }

    async def flaky_judge(deps: Any, *, settings: Settings, model: Any = None, model_override: Any = None) -> Any:
        if deps.question == items[0].question:
            raise error
        return SimpleNamespace(grounded=True, reason="ok")

    monkeypatch.setattr(agents, "arun_grounding_judge", flaky_judge)

    summary = run_eval(items, settings=vercel_settings, ask_fn=ScriptedAsk(outcomes))

    by_id = rows_by_id(summary)
    assert by_id["g01"]["grounded"] is None
    assert expected_fragment in by_id["g01"]["error"]
    assert by_id["g02"]["grounded"] is True
    assert summary["errors"] == 1


@pytest.mark.parametrize(
    ("error", "expected_fragment"),
    [
        (ModelConnectionError("m", "reset by peer"), "Vercel AI Gateway could not be reached"),
        (ModelHTTPError(502, "m", {"error": "bad gateway"}), "Vercel AI Gateway returned 502"),
        (ModelAPIError("m", "invalid response"), "Vercel AI Gateway request failed"),
        (OutputTokenLimitExceeded("cut off"), "ran out of output tokens"),
        (AgentRunError("validation retries exhausted"), "did not return a valid answer"),
    ],
)
def test_tutor_model_error_with_retriever_records_provider_label_and_continues(
    make_corpus, monkeypatch, error, expected_fragment
):
    slide = slide_record(1, text="Survivor bias affects return samples.")
    retriever = LocalCorpusRetriever(make_corpus(slides=[slide]))

    async def flaky_tutor(deps: Any, message: str, *, model: Any = None, **_: Any) -> Any:
        if message == "What is survivor bias?":
            raise error
        return SimpleNamespace(
            output=SimpleNamespace(answer_markdown=REFUSAL, is_refusal=True, used_excerpt_numbers=[]),
            model_name="deepseek/deepseek-v4.1-flash",
        )

    monkeypatch.setattr(agents, "arun_tutor_turn", flaky_tutor)

    live_vercel = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-only"})
    items = [
        item("g01", expected=[slide["id"]], question="What is survivor bias?"),
        item("g02", expected=[slide["id"]], question="How does survivor bias work?"),
    ]

    summary = run_eval(items, settings=live_vercel, retriever=retriever)

    by_id = rows_by_id(summary)
    assert expected_fragment in by_id["g01"]["error"]
    assert by_id["g02"]["answer"] == REFUSAL
    assert by_id["g02"]["grounded"] is True
    assert summary["errors"] == 1


def test_empty_local_corpus_with_retriever_records_index_error(tmp_path):
    empty_retriever = LocalCorpusRetriever(tmp_path / "empty-corpus")
    summary = run_eval(
        [item("g01", question="What is WACC?")], settings=Settings(offline=True), retriever=empty_retriever
    )

    assert summary["errors"] == 1
    assert "local corpus has no Chunks" in summary["items"][0]["error"]


def test_arun_eval_runs_natively_async():
    async def async_ask(question: str, settings: Settings | None = None) -> Answer:
        return Answer(text=REFUSAL)

    summary = asyncio.run(arun_eval([item("g19", out=True)], settings=Settings(offline=True), ask_fn=async_ask))

    assert summary["provider"] == "offline"
    assert summary["answer_model"] == "ragbot-offline-tutor"
    assert summary["judge_model"] == "ragbot-offline-judge"
    assert summary["errors"] == 0
    assert summary["items"][0]["grounded"] is True


def test_check_eval_thresholds():
    passing = {"cutoff": 8, "recall_at_cutoff": 0.85, "grounded_rate": 1.0, "errors": 0}
    assert check_eval_thresholds(passing, min_recall=0.80, min_grounded=1.0, max_errors=0) == []
    assert check_eval_thresholds(passing, min_recall=0.85, min_grounded=1.0, max_errors=0) == []
    assert check_eval_thresholds({"cutoff": 8, "recall_at_cutoff": None, "grounded_rate": None, "errors": 3}) == []

    missing_metrics = {"cutoff": 8, "recall_at_cutoff": None, "grounded_rate": None, "errors": 2}
    failures = check_eval_thresholds(missing_metrics, min_recall=0.80, min_grounded=0.95, max_errors=0)
    assert len(failures) == 3
    assert "recall@8 is n/a" in failures[0]
    assert "grounded_rate is n/a" in failures[1]
    assert "errors 2 > max_errors 0" in failures[2]

    low_metrics = {"cutoff": 8, "recall_at_cutoff": 0.75, "grounded_rate": 0.90, "errors": 1}
    low_failures = check_eval_thresholds(low_metrics, min_recall=0.80, min_grounded=1.0, max_errors=0)
    assert len(low_failures) == 3
    assert "recall@8 0.750 < min_recall 0.800" in low_failures[0]
    assert "grounded_rate 0.900 < min_grounded 1.000" in low_failures[1]
    assert "errors 1 > max_errors 0" in low_failures[2]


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


def test_live_eval_bounded_concurrency_preserves_order_and_handles_timeouts(monkeypatch, capsys):
    vercel_settings = Settings.from_env(VERCEL_KEYS)
    items = [
        item("g01", expected=[cid(1)], question="slow-ok"),
        item("g02", expected=[cid(2)], question="fast-ok"),
        item("g03", expected=[cid(3)], question="hang-ask"),
        item("g04", expected=[cid(4)], question="hang-judge"),
    ]

    with pytest.raises(ValueError, match="max_concurrency"):
        run_eval(items[:1], settings=vercel_settings, max_concurrency=0)
    with pytest.raises(ValueError, match="item_timeout_seconds"):
        run_eval(items[:1], settings=vercel_settings, item_timeout_seconds=0.0)

    in_flight = 0
    peak_in_flight = 0

    async def scripted_ask(question: str, settings: Settings | None = None) -> Answer:
        nonlocal in_flight, peak_in_flight
        in_flight += 1
        peak_in_flight = max(peak_in_flight, in_flight)
        try:
            if question == "slow-ok":
                await asyncio.sleep(0.03)
                return Answer(text="answer 1", chunks=[chunk(1)])
            if question == "fast-ok":
                await asyncio.sleep(0.005)
                return Answer(text="answer 2", chunks=[chunk(2)])
            if question == "hang-ask":
                await asyncio.sleep(5.0)
                return Answer(text="never", chunks=[chunk(3)])
            await asyncio.sleep(0.005)
            return Answer(text="answer 4", chunks=[chunk(4)])
        finally:
            in_flight -= 1

    async def scripted_judge(deps: Any, *, settings: Settings, model: Any = None, **_: Any) -> Any:
        if deps.question == "hang-judge":
            await asyncio.sleep(5.0)
        return SimpleNamespace(grounded=True, reason="ok")

    monkeypatch.setattr(agents, "arun_grounding_judge", scripted_judge)

    summary = run_eval(
        items,
        settings=vercel_settings,
        ask_fn=scripted_ask,
        max_concurrency=2,
        item_timeout_seconds=0.08,
    )

    assert peak_in_flight == 2
    assert [row["id"] for row in summary["items"]] == ["g01", "g02", "g03", "g04"]
    by_id = rows_by_id(summary)
    assert by_id["g01"]["error"] is None and by_id["g01"]["grounded"] is True
    assert by_id["g02"]["error"] is None and by_id["g02"]["grounded"] is True
    assert "answer timed out" in str(by_id["g03"]["error"])
    assert by_id["g03"]["recall"] is None
    assert "grounding check failed" in str(by_id["g04"]["error"])
    assert "timed out" in str(by_id["g04"]["error"])
    assert by_id["g04"]["recall"] == 1.0
    assert summary["errors"] == 2
    stderr = capsys.readouterr().err
    assert "[eval] 1/4" in stderr
    assert "[eval] 4/4" in stderr


def test_eval_passes_supplementary_tool_excerpts_to_judge_without_inflating_recall(make_corpus, monkeypatch):
    initial = slide_record(1, text="General overview of statistics.")
    extra = slide_record(2, text="The three biases are sampling bias, timing bias, and survivor bias.")
    retriever = LocalCorpusRetriever(make_corpus(slides=[initial, extra]))
    seen_judge_ids: list[str] = []

    async def tutor_with_lookup(deps: Any, message: str, *, model: Any = None, **_: Any) -> Any:
        extra_chunk = RetrievedChunk(
            id=extra["id"],
            text=extra["text"],
            source_kind="slide",
            module="02-Statistics-101",
        )
        return SimpleNamespace(
            output=SimpleNamespace(
                answer_markdown="The three biases are sampling, timing, and survivor bias.",
                is_refusal=False,
                used_excerpt_numbers=[],
            ),
            model_name="deepseek/deepseek-v4.1-flash",
            extra_chunks=(extra_chunk,),
        )

    async def recording_judge(deps: Any, *, settings: Settings, model: Any = None, **_: Any) -> Any:
        seen_judge_ids.extend(c.id for c in deps.excerpts)
        return SimpleNamespace(grounded=extra["id"] in seen_judge_ids, reason="ok")

    monkeypatch.setattr(agents, "arun_tutor_turn", tutor_with_lookup)
    monkeypatch.setattr(agents, "arun_grounding_judge", recording_judge)

    # Set top_n=1 so initial retrieval only gets one chunk; expected chunk is the second slide.
    live_vercel = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-only", "RAGBOT_TOP_N": "1"})
    items = [item("g01", expected=[extra["id"]], question="General overview of statistics?")]

    summary = run_eval(items, settings=live_vercel, retriever=retriever)

    row = summary["items"][0]
    assert row["retrieved_chunk_ids"] == [initial["id"]]
    assert row["recall"] == 0.0  # recall stays strictly based on initial top_n retrieval
    assert extra["id"] in seen_judge_ids  # grounding judge sees supplementary excerpt delivered to tutor
    assert row["grounded"] is True
    assert summary["errors"] == 0


def test_eval_default_aask_path_passes_trace_extra_chunks_to_judge_without_inflating_recall(monkeypatch):
    import ragbot.answer as answer_mod

    initial = chunk(1)
    extra = chunk(2)
    seen_judge_ids: list[str] = []

    async def fake_aask(question: str, *, settings: Settings, model: Any = None, **_: Any) -> AnswerTrace:
        return AnswerTrace(
            answer=Answer(text="Supported by supplementary excerpt.", chunks=[initial]),
            used_indices=(),
            usage=Usage(),
            search_query=question,
            extra_chunks=(extra,),
        )

    async def recording_judge(deps: Any, *, settings: Settings, model: Any = None, **_: Any) -> Any:
        seen_judge_ids.extend(c.id for c in deps.excerpts)
        return SimpleNamespace(grounded=extra.id in seen_judge_ids, reason="ok")

    monkeypatch.setattr(answer_mod, "aask_with_metadata", fake_aask)
    monkeypatch.setattr(agents, "arun_grounding_judge", recording_judge)

    summary = run_eval([item("g01", expected=[extra.id])], settings=Settings.from_env(VERCEL_KEYS))

    row = summary["items"][0]
    assert row["retrieved_chunk_ids"] == [initial.id]
    assert row["recall"] == 0.0
    assert seen_judge_ids == [initial.id, extra.id]
    assert row["grounded"] is True
    assert summary["errors"] == 0
