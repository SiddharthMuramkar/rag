"""Live ask() on a scratch index holding one real slide Chunk and one real transcript Chunk.

Marked `live`; skipped without keys. Budget: one scratch index (`ragbot-test-t6-*`), deleted in
`finally`; one reranker request and one LithosAI call per ask(). Never touches `ragbot-course`.
"""

import json
import os
import re
import secrets
import time
from dataclasses import replace

import openai as openai_sdk
import pytest
from dotenv import dotenv_values
from pinecone import EmbedQuery, NotFoundError, Pinecone

from ragbot.answer import ask
from ragbot.config import ENV_FILE, REPO_ROOT, Settings
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import write_jsonl

SLIDE_ID = "02-Statistics-101/slides/Session2A.md#0001"
TRANSCRIPT_ID = "transcripts/03_statistics/fEEcFFGxh7k#0008"
QUESTION = "What is survivor bias, and how can it creep into a sample of companies?"
POLL_SECONDS = 5
POLL_TIMEOUT_SECONDS = 240
CITATION = re.compile(r"\[\d+\]|\[\^|\bSources?\b|\bcitations?\b", re.IGNORECASE)


def live_settings() -> Settings:
    merged = {**dotenv_values(ENV_FILE), **os.environ} if ENV_FILE.exists() else dict(os.environ)
    return Settings.from_env(merged)


def prepared_record(relative_path: str, record_id: str) -> dict:
    with (REPO_ROOT / relative_path).open(encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                record = json.loads(line)
                if record["id"] == record_id:
                    return record
    raise AssertionError(f"{record_id} not found in {relative_path}")


@pytest.fixture(scope="module")
def scratch(tmp_path_factory):
    settings = live_settings()
    if not settings.pinecone_api_key or not settings.lithosai_api_key:
        pytest.skip("live test needs PINECONE_API_KEY and LITHOSAI_API_KEY")

    index_name = f"ragbot-test-t6-{secrets.token_hex(4)}"
    scratch_settings = replace(settings, index_name=index_name)
    root = tmp_path_factory.mktemp("corpus")
    write_jsonl(root / "prepared" / "chunks.jsonl", [prepared_record("prepared/chunks.jsonl", SLIDE_ID)])
    write_jsonl(
        root / "prepared" / "transcripts" / "chunks.jsonl",
        [prepared_record("prepared/transcripts/chunks.jsonl", TRANSCRIPT_ID)],
    )

    client = Pinecone(api_key=scratch_settings.pinecone_api_key)
    try:
        report = ingest(root, IngestOptions(settings=scratch_settings))
        assert report.added == 2
        _wait_until_searchable(client.index(name=index_name), scratch_settings.namespace)
        yield scratch_settings
    finally:
        try:
            client.indexes.delete(index_name)
        except NotFoundError:
            pass


@pytest.fixture
def llm_calls(monkeypatch):
    """Wrap the real OpenAI-compatible client so each request and response is recorded."""
    calls: list[dict] = []

    def factory(**kwargs):
        client = openai_sdk.OpenAI(**kwargs)
        completions = client.chat.completions
        original_create = completions.create

        def recorded_create(**request):
            response = original_create(**request)
            calls.append({"request": request, "response": response})
            return response

        completions.create = recorded_create
        return client

    monkeypatch.setattr("ragbot.answer.OpenAI", factory)
    return calls


def _wait_until_searchable(index, namespace: str) -> None:
    """Pinecone applies upserts asynchronously. Poll the dense search (no LithosAI call)."""
    deadline = time.monotonic() + POLL_TIMEOUT_SECONDS
    while True:
        matches = index.documents.search(
            namespace=namespace,
            score_by=[EmbedQuery(field="text", query="survivor bias")],
            top_k=10,
            include_fields=["source_kind"],
        ).matches
        if {SLIDE_ID, TRANSCRIPT_ID} <= {match.id for match in matches}:
            return
        if time.monotonic() > deadline:
            pytest.fail(f"scratch index did not return both Chunks within {POLL_TIMEOUT_SECONDS}s")
        time.sleep(POLL_SECONDS)


@pytest.mark.live
def test_on_corpus_question_is_answered_from_the_slide_and_the_transcript(scratch, llm_calls):
    answer = ask(QUESTION, settings=scratch)

    assert len(llm_calls) == 1, "expected exactly one LithosAI call"
    prompt = llm_calls[0]["request"]["messages"][1]["content"]
    message = llm_calls[0]["response"].choices[0].message
    assert 'source_kind="slide"' in prompt
    assert 'source_kind="transcript"' in prompt

    lowered = answer.text.lower()
    assert "survivor" in lowered
    assert "delist" in lowered or "bankrupt" in lowered
    assert CITATION.search(answer.text) is None
    assert answer.images == []

    reasoning = getattr(message, "reasoning_content", None)
    assert reasoning, "thinking should be on: reasoning_content came back empty"
    assert reasoning not in answer.text
    assert answer.text in message.content
    assert "Used excerpts" not in answer.text


@pytest.mark.live
def test_off_corpus_question_gets_the_refusal(scratch):
    answer = ask("What is the capital of France?", settings=scratch)

    assert "does not contain the answer" in answer.text.lower()
