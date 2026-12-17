"""Live Source-kind and module filters on a scratch index. Marked `live`; skipped without keys.

Budget: one scratch index `ragbot-test-t8-*`, deleted in `finally`. Four real prepared
Chunks (two slides, two transcripts). Exactly one LithosAI call (the filtered ask). The
empty-combination check refuses before any model call. Never touches `ragbot-course`.

Pinecone metadata-filter queries lag writes by about a minute, so every filtered check
polls with a bounded timeout. Unfiltered search is checked first.
"""

import json
import os
import secrets
import time
from dataclasses import replace

import pytest
from dotenv import dotenv_values
from pinecone import EmbedQuery, NotFoundError, Pinecone

import ragbot.answer as answer_module
from ragbot.answer import REFUSAL, ask, hybrid_candidates, metadata_filter
from ragbot.config import ENV_FILE, REPO_ROOT, Settings
from ragbot.filters import session_filters
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import write_jsonl

SLIDE_STATS = "02-Statistics-101/slides/Session2A.md#0001"
SLIDE_ACCT = "01-Accounting-101/postclass/session2Asoln.md#0000"
TRANSCRIPT_STATS = "transcripts/03_statistics/fEEcFFGxh7k#0008"
TRANSCRIPT_FOF = "transcripts/01_foundations_of_finance/aK4qHbDkJ-s#0000"
ALL_IDS = {SLIDE_STATS, SLIDE_ACCT, TRANSCRIPT_STATS, TRANSCRIPT_FOF}
QUESTION = "What is survivor bias, and how can it creep into a sample of companies?"
POLL_SECONDS = 5
POLL_TIMEOUT_SECONDS = 240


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

    index_name = f"ragbot-test-t8-{secrets.token_hex(4)}"
    scratch_settings = replace(settings, index_name=index_name)
    root = tmp_path_factory.mktemp("corpus")
    write_jsonl(
        root / "prepared" / "chunks.jsonl",
        [
            prepared_record("prepared/chunks.jsonl", SLIDE_STATS),
            prepared_record("prepared/chunks.jsonl", SLIDE_ACCT),
        ],
    )
    write_jsonl(
        root / "prepared" / "transcripts" / "chunks.jsonl",
        [
            prepared_record("prepared/transcripts/chunks.jsonl", TRANSCRIPT_STATS),
            prepared_record("prepared/transcripts/chunks.jsonl", TRANSCRIPT_FOF),
        ],
    )

    client = Pinecone(api_key=scratch_settings.pinecone_api_key)
    try:
        report = ingest(root, IngestOptions(settings=scratch_settings))
        assert report.added == 4
        _wait_until_unfiltered(client.index(name=index_name), scratch_settings.namespace)
        yield scratch_settings
    finally:
        try:
            client.indexes.delete(index_name)
        except NotFoundError:
            pass


@pytest.fixture
def generate_spy(monkeypatch):
    """Record the Chunks that reach generation. The real generate still runs."""
    seen: list[list[str]] = []
    original = answer_module.generate_with_usage

    def spy(llm, settings, question, chunks, *rest, **kwargs):
        seen.append([chunk.id for chunk in chunks])
        return original(llm, settings, question, chunks, *rest, **kwargs)

    monkeypatch.setattr("ragbot.answer.generate_with_usage", spy)
    return seen


def _wait_until_unfiltered(index, namespace: str) -> None:
    deadline = time.monotonic() + POLL_TIMEOUT_SECONDS
    while True:
        matches = index.documents.search(
            namespace=namespace,
            score_by=[EmbedQuery(field="text", query="survivor bias")],
            top_k=10,
            include_fields=["source_kind"],
        ).matches
        if ALL_IDS <= {match.id for match in matches}:
            return
        if time.monotonic() > deadline:
            pytest.fail(f"scratch index did not return all 4 Chunks unfiltered within {POLL_TIMEOUT_SECONDS}s")
        time.sleep(POLL_SECONDS)


def wait_for_filtered_ids(settings: Settings, filters: dict, expected: set[str]) -> None:
    """Poll the filtered hybrid retrieval (no LithosAI call) until it returns exactly ``expected``."""
    client = Pinecone(api_key=settings.pinecone_api_key)
    index = client.index(name=settings.index_name)
    deadline = time.monotonic() + POLL_TIMEOUT_SECONDS
    while True:
        got = {
            chunk.id
            for chunk in hybrid_candidates(
                index,
                namespace=settings.namespace,
                question=QUESTION,
                metadata_filter=metadata_filter(filters),
                fetch_k=settings.candidates,
            )
        }
        if got == expected:
            return
        if time.monotonic() > deadline:
            pytest.fail(f"filter {filters} returned {sorted(got)}, expected {sorted(expected)}")
        time.sleep(POLL_SECONDS)


@pytest.mark.live
def test_source_kind_filter_returns_only_chunks_of_that_kind(scratch):
    wait_for_filtered_ids(scratch, session_filters(source_kind="slide"), {SLIDE_STATS, SLIDE_ACCT})
    wait_for_filtered_ids(scratch, session_filters(source_kind="transcript"), {TRANSCRIPT_STATS, TRANSCRIPT_FOF})


@pytest.mark.live
def test_module_filter_returns_that_modules_chunks_from_both_kinds(scratch):
    wait_for_filtered_ids(scratch, session_filters(module="statistics"), {SLIDE_STATS, TRANSCRIPT_STATS})
    wait_for_filtered_ids(scratch, session_filters(module="accounting"), {SLIDE_ACCT})


@pytest.mark.live
def test_both_filters_combine_and_an_empty_combination_refuses_without_a_model_call(scratch, generate_spy):
    wait_for_filtered_ids(scratch, session_filters(source_kind="slide", module="statistics"), {SLIDE_STATS})
    wait_for_filtered_ids(scratch, session_filters(source_kind="transcript", module="statistics"), {TRANSCRIPT_STATS})

    answer = ask(
        QUESTION, session_filters=session_filters(source_kind="transcript", module="accounting"), settings=scratch
    )

    assert answer.text == REFUSAL
    assert generate_spy == [], "no Chunks matched, so no model call was made"


@pytest.mark.live
def test_filtered_ask_answers_only_from_the_filtered_chunks(scratch, generate_spy):
    filters = session_filters(source_kind="slide", module="statistics")
    wait_for_filtered_ids(scratch, filters, {SLIDE_STATS})

    answer = ask(QUESTION, session_filters=filters, settings=scratch)

    assert generate_spy == [[SLIDE_STATS]], "exactly the slide Chunk reached generation"
    assert "survivor" in answer.text.lower()
