"""Live round trip on a scratch Pinecone index. Marked `live`; skipped without keys.

Budget: one scratch index, three tiny records, deleted in `finally`.
Never touches the real `ragbot-course` index and never calls rerank or LithosAI.
"""

import hashlib
import os
import secrets
import time
from dataclasses import replace

import pytest
from dotenv import dotenv_values
from pinecone import NotFoundError, Pinecone

from ragbot.config import ENV_FILE, Settings
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import slide_record, transcript_record

FIELDS = ["text", "source_kind", "module", "source", "content_hash", "doc_type", "courses"]
POLL_SECONDS = 5
POLL_TIMEOUT_SECONDS = 240


def live_settings() -> Settings:
    merged = {**dotenv_values(ENV_FILE), **os.environ} if ENV_FILE.exists() else dict(os.environ)
    return Settings.from_env(merged)


@pytest.mark.live
def test_scratch_index_round_trip_ingests_three_records_with_expected_metadata(make_corpus):
    settings = live_settings()
    if not settings.pinecone_api_key or not settings.lithosai_api_key:
        pytest.skip("live test needs PINECONE_API_KEY and LITHOSAI_API_KEY")

    index_name = f"ragbot-test-t3-{secrets.token_hex(4)}"
    scratch = replace(settings, index_name=index_name)
    root = make_corpus(
        slides=[
            slide_record(1, text="Sampling bias, timing bias and survivor bias distort tests."),
            slide_record(2, text="Interest coverage ratio drives the default spread."),
        ],
        transcripts=[
            transcript_record(
                1,
                text="Damodaran explains why valuation and corporate finance differ.",
                courses=["11_valuation_mba_spring_2025", "12_valuation_ug_spring_2025"],
            )
        ],
    )
    expected_ids = [
        "01-Accounting-101/postclass/session1.md#0000",
        "01-Accounting-101/postclass/session2.md#0000",
        "transcripts/01_foundations_of_finance/vid1#0000",
    ]

    client = Pinecone(api_key=scratch.pinecone_api_key)
    try:
        report = ingest(root, IngestOptions(settings=scratch))
        assert report.added == 3

        index = client.index(name=index_name)
        documents = _wait_for_documents(index, expected_ids)

        slide = documents[expected_ids[0]]
        assert slide.get("source_kind") == "slide"
        assert slide.get("module") == "01-Accounting-101"
        assert slide.get("source") == "01-Accounting-101/postclass/session1.md"
        assert slide.get("text") == "Sampling bias, timing bias and survivor bias distort tests."
        assert slide.get("content_hash") == hashlib.sha256(slide.get("text").encode("utf-8")).hexdigest()

        transcript = documents[expected_ids[2]]
        assert transcript.get("source_kind") == "transcript"
        assert transcript.get("source") == "transcripts/01_foundations_of_finance/vid1"
        assert transcript.get("courses") == "11_valuation_mba_spring_2025, 12_valuation_ug_spring_2025"

        # Metadata-filter indexing lags writes (observed ~60s), so poll the filtered fetch too.
        _wait_for_filter(
            index,
            {"source_kind": {"$eq": "transcript"}},
            {expected_ids[2]},
        )
        _wait_for_filter(
            index,
            {"module": {"$eq": "01-Accounting-101"}},
            {expected_ids[0], expected_ids[1]},
        )
    finally:
        try:
            client.indexes.delete(index_name)
        except NotFoundError:
            pass


def _wait_for_documents(index, ids):
    """Pinecone applies upserts asynchronously, so poll fetch until every ID is visible."""
    found: dict = {}

    def all_visible() -> bool:
        nonlocal found
        found = index.documents.fetch(namespace="course", ids=ids, include_fields=FIELDS).documents
        return all(doc_id in found for doc_id in ids)

    _wait_until(all_visible, f"documents {ids}")
    return found


def _wait_for_filter(index, metadata_filter: dict, expected_ids: set[str]) -> None:
    def matches() -> bool:
        response = index.documents.fetch(namespace="course", filter=metadata_filter)
        return set(response.documents) == expected_ids

    _wait_until(matches, f"filter {metadata_filter} to match {sorted(expected_ids)}")


def _wait_until(predicate, description: str) -> None:
    deadline = time.monotonic() + POLL_TIMEOUT_SECONDS
    while not predicate():
        if time.monotonic() > deadline:
            pytest.fail(f"{description} not visible after {POLL_TIMEOUT_SECONDS}s")
        time.sleep(POLL_SECONDS)
