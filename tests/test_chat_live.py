"""Live `ragbot chat` on a scratch index: two turns, so exactly two LithosAI calls.

Marked `live`; skipped without keys. One scratch index named `ragbot-test-t7-*`, deleted in
`finally`. Never touches `ragbot-course`, never runs a full ingest, never calls the rerank API.
The scratch index holds two real Chunks and the questions are unfiltered, so the 60-second
metadata-filter lag does not apply.
"""

import io
import secrets
from dataclasses import replace

import pytest
from pinecone import NotFoundError, Pinecone

from ragbot.answer import REFUSAL
from ragbot.chat import run_chat
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import write_jsonl
from tests.test_answer_live import (  # noqa: F401  (fixture and helpers shared with the ask() live test)
    SLIDE_ID,
    TRANSCRIPT_ID,
    _wait_until_searchable,
    live_settings,
    llm_calls,
    prepared_record,
)

FIRST_QUESTION = "What is survivor bias, and how can it creep into a sample of companies?"
FOLLOW_UP = "Can you give a concrete example of that?"


@pytest.fixture(scope="module")
def scratch(tmp_path_factory):
    settings = live_settings()
    if not settings.pinecone_api_key or not settings.lithosai_api_key:
        pytest.skip("live test needs PINECONE_API_KEY and LITHOSAI_API_KEY")

    index_name = f"ragbot-test-t7-{secrets.token_hex(4)}"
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


@pytest.mark.live
def test_follow_up_turn_sees_the_previous_exchange_and_reasoning_stays_out(scratch, llm_calls):
    questions = iter([FIRST_QUESTION, FOLLOW_UP, "quit"])
    out, err = io.StringIO(), io.StringIO()

    run_chat(scratch, read=lambda prompt="": next(questions), out=out, err=err)

    assert len(llm_calls) == 2, "expected exactly two LithosAI calls: one per question"
    first_message = llm_calls[0]["response"].choices[0].message
    second_message = llm_calls[1]["response"].choices[0].message
    first_answer = first_message.content.strip()
    second_answer = second_message.content.strip()

    assert "survivor" in first_answer.lower()
    assert REFUSAL not in second_answer
    assert out.getvalue() == f"{first_answer}\n{second_answer}\n"

    follow_up_messages = llm_calls[1]["request"]["messages"]
    assert follow_up_messages[1] == {"role": "user", "content": FIRST_QUESTION}
    assert follow_up_messages[2] == {"role": "assistant", "content": first_answer}
    assert follow_up_messages[-1]["content"].endswith(f"Question: {FOLLOW_UP}")

    reasoning = getattr(first_message, "reasoning_content", None)
    assert reasoning, "thinking should be on: reasoning_content came back empty"
    assert reasoning not in out.getvalue()
    assert "retrieving..." in err.getvalue() and "generating..." in err.getvalue()
