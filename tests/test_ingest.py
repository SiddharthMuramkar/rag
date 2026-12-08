"""ingest(): key checks, quota guard, dry-run, index creation, batching, backoff, report.

Pinecone is faked at the SDK boundary through the ``fake_pinecone`` fixture.
"""

import hashlib
from dataclasses import replace

import pytest
from pinecone import RateLimitError

from ragbot.config import MissingKeyError, Settings
from ragbot.ingest import IngestOptions, QuotaRefusedError, ingest
from tests.conftest import slide_record, transcript_record

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}


def settings(**overrides) -> Settings:
    return replace(Settings.from_env(KEYS), **overrides)


def forbid_client(monkeypatch):
    def boom(*args, **kwargs):
        raise AssertionError("a Pinecone client must not be constructed here")

    monkeypatch.setattr("ragbot.ingest.Pinecone", boom)


def test_missing_key_is_raised_before_any_client_is_built(make_corpus, monkeypatch):
    forbid_client(monkeypatch)
    root = make_corpus(slides=[slide_record(1)])
    with pytest.raises(MissingKeyError, match="PINECONE_API_KEY"):
        ingest(root, IngestOptions(settings=Settings.from_env({"LITHOSAI_API_KEY": "l"})))


def test_quota_guard_refuses_above_budget_without_flag(make_corpus, monkeypatch):
    forbid_client(monkeypatch)
    root = make_corpus(slides=[slide_record(1, text="x" * 400)])  # 100 estimated tokens
    options = IngestOptions(settings=settings(monthly_embed_token_budget=50))
    with pytest.raises(QuotaRefusedError) as info:
        ingest(root, options)
    message = str(info.value)
    assert "owner must decide" in message
    assert "--confirm-quota" in message
    assert "100" in message and "50" in message


def test_quota_guard_passes_above_budget_with_flag(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1, text="x" * 400)])
    options = IngestOptions(settings=settings(monthly_embed_token_budget=50), confirm_quota=True)
    report = ingest(root, options)
    assert report.over_budget is True
    assert report.added == 1
    assert len(clients) == 1


def test_quota_guard_passes_within_budget_without_flag(make_corpus, fake_pinecone):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    report = ingest(root, IngestOptions(settings=settings(monthly_embed_token_budget=10_000)))
    assert report.over_budget is False
    assert report.added == 1


def test_dry_run_makes_no_network_call_and_reports_counts(make_corpus, monkeypatch):
    forbid_client(monkeypatch)
    root = make_corpus(
        slides=[slide_record(1, text="a" * 400), slide_record(2, text="b" * 40)],
        transcripts=[transcript_record(1, text="c" * 80)],
    )
    report = ingest(root, IngestOptions(settings=settings(monthly_embed_token_budget=10), dry_run=True))
    assert report.dry_run is True
    assert report.total_chunks == 3
    assert report.chunks_by_source_kind == {"slide": 2, "transcript": 1}
    assert report.estimated_embed_tokens == 100 + 10 + 20
    assert report.over_budget is True
    assert report.added == 0


def test_corpus_files_are_byte_identical_after_a_run(make_corpus, fake_pinecone):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1), slide_record(2)], transcripts=[transcript_record(1)])
    files = [root / "prepared" / "chunks.jsonl", root / "prepared" / "transcripts" / "chunks.jsonl"]
    before = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in files}
    ingest(root, IngestOptions(settings=settings()))
    after = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in files}
    assert before == after


def test_creates_index_when_missing_then_upserts_every_chunk_in_batches(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=False)
    slides = [slide_record(i) for i in range(1, 201)]
    root = make_corpus(slides=slides)
    report = ingest(root, IngestOptions(settings=settings(), batch_size=96))

    client = clients[0]
    assert len(client.created) == 1
    created = client.created[0]
    assert created["name"] == "ragbot-course"
    assert created["deployment"] == {"deployment_type": "managed", "cloud": "aws", "region": "us-east-1"}
    fields = created["schema"]["fields"]
    assert set(fields) == {"text"}, "metadata must not be declared; the server rejects it"
    assert fields["text"]["embed"]["model"] == "llama-text-embed-v2"
    assert fields["text"]["sparse_embed"]["model"] == "pinecone-sparse-english-v0"

    batch_sizes = [len(docs) for _, docs in client.upserts]
    assert batch_sizes == [96, 96, 8]
    assert {ns for ns, _ in client.upserts} == {"course"}
    upserted_ids = [doc["_id"] for _, docs in client.upserts for doc in docs]
    assert upserted_ids == [slide["id"] for slide in slides]
    assert report.added == 200
    assert (report.updated, report.unchanged, report.deleted, report.failed) == (0, 0, 0, 0)
    assert report.failed_ids == []


def test_does_not_create_index_when_it_exists(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    ingest(root, IngestOptions(settings=settings()))
    assert clients[0].created == []


def test_rate_limited_upsert_backs_off_and_retries(make_corpus, fake_pinecone):
    clients = fake_pinecone(
        index_exists=True,
        upsert_errors=[RateLimitError("slow down", retry_after=3)],
    )
    waits: list[float] = []
    root = make_corpus(slides=[slide_record(1)])
    report = ingest(root, IngestOptions(settings=settings(), sleep=waits.append))
    assert waits == [3]
    assert len(clients[0].upserts) == 1
    assert report.added == 1


def test_rate_limit_without_retry_after_uses_exponential_backoff(make_corpus, fake_pinecone):
    fake_pinecone(
        index_exists=True,
        upsert_errors=[RateLimitError("slow"), RateLimitError("slow")],
    )
    waits: list[float] = []
    root = make_corpus(slides=[slide_record(1)])
    ingest(root, IngestOptions(settings=settings(), sleep=waits.append))
    assert waits == [2, 4]
