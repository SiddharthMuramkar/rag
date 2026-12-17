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
from ragbot.ingest import IngestOptions, build_schema, ingest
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


@pytest.mark.live
def test_scratch_index_reingest_zero_writes_then_updates_then_deletes(make_corpus):
    """One scratch index, at most three records, deleted in `finally`.

    Phase a: pre-created index with no namespace yet; first run adds three; a second
    run on the same corpus must write nothing. Phase b: edit one record; only it is
    updated. Phase c: remove one record; it is deleted. Prints the observed
    visibility lag of fetch and list after writes (run with -s to see it).
    """
    settings = live_settings()
    if not settings.pinecone_api_key or not settings.lithosai_api_key:
        pytest.skip("live test needs PINECONE_API_KEY and LITHOSAI_API_KEY")

    index_name = f"ragbot-test-t4-{secrets.token_hex(4)}"
    scratch = replace(settings, index_name=index_name)
    client = Pinecone(api_key=scratch.pinecone_api_key)
    slide_a = slide_record(1, text="Sampling bias, timing bias and survivor bias distort tests.")
    slide_b = slide_record(2, text="Interest coverage ratio drives the default spread.")
    transcript = transcript_record(1, text="Damodaran explains why valuation and corporate finance differ.")
    ids = [slide_a["id"], slide_b["id"], transcript["id"]]
    try:
        client.indexes.create(
            name=index_name,
            schema=build_schema(),
            deployment={"deployment_type": "managed", "cloud": scratch.cloud, "region": scratch.region},
        )
        index = client.index(name=index_name)

        # Phase a: first run on an index with no namespace yet, then a no-op re-run.
        root = make_corpus(slides=[slide_a, slide_b], transcripts=[transcript])
        first = ingest(root, IngestOptions(settings=scratch))
        assert (first.added, first.updated, first.unchanged, first.deleted, first.failed) == (3, 0, 0, 0, 0)
        started = time.monotonic()
        _wait_for_documents(index, ids)
        print(f"\nfetch visible {time.monotonic() - started:.1f}s after first run returned")
        prefixed = {entry.id for entry in index.documents.list(namespace="course", prefix="transcripts/")}
        assert prefixed == {transcript["id"]}, "list with prefix must match only IDs under that prefix"

        second = ingest(root, IngestOptions(settings=scratch))
        assert (second.added, second.updated, second.unchanged, second.deleted, second.failed) == (0, 0, 3, 0, 0)
        assert second.failed_ids == []

        # Phase b: edit one record. Only that record is rewritten.
        edited = slide_record(2, text="Interest coverage ratio drives the default spread. Revised.")
        root = make_corpus(slides=[slide_a, edited], transcripts=[transcript])
        third = ingest(root, IngestOptions(settings=scratch))
        assert (third.added, third.updated, third.unchanged, third.deleted, third.failed) == (0, 1, 2, 0, 0)
        assert third.failed_ids == []
        started = time.monotonic()
        _wait_until(
            lambda: _stored_hash(index, edited["id"]) == _sha(edited["text"]),
            f"edited hash for {edited['id']}",
        )
        print(f"\nedited hash visible {time.monotonic() - started:.1f}s after update run returned")

        # Phase c: remove slide_a. Its record is deleted; the other two stay.
        root = make_corpus(slides=[edited], transcripts=[transcript])
        fourth = ingest(root, IngestOptions(settings=scratch))
        assert (fourth.added, fourth.updated, fourth.unchanged, fourth.deleted, fourth.failed) == (0, 0, 2, 1, 0)
        _wait_until(lambda: slide_a["id"] not in _listed_ids(index), f"{slide_a['id']} removed from list")
        _wait_until(lambda: _stored_hash(index, slide_a["id"]) is None, f"{slide_a['id']} absent from fetch")
    finally:
        try:
            client.indexes.delete(index_name)
        except NotFoundError:
            pass


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _stored_hash(index, doc_id: str):
    found = index.documents.fetch(namespace="course", ids=[doc_id], include_fields=["content_hash"]).documents
    return found[doc_id].get("content_hash") if doc_id in found else None


def _listed_ids(index) -> set[str]:
    return {entry.id for entry in index.documents.list(namespace="course")}
