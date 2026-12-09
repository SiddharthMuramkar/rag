"""ingest(): key checks, quota guard, dry-run, index creation, batching, backoff, report.

Pinecone is faked at the SDK boundary through the ``fake_pinecone`` fixture.
"""

import hashlib
from dataclasses import replace

import pytest
from pinecone import ApiError, RateLimitError

from ragbot.config import MissingKeyError, Settings
from ragbot.ingest import IngestOptions, QuotaRefusedError, ingest
from tests.conftest import NO_SLEEP, slide_record, transcript_record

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


def test_quota_guard_refuses_above_budget_without_flag(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1, text="x" * 400)])  # 100 estimated tokens
    options = IngestOptions(settings=settings(monthly_embed_token_budget=50))
    with pytest.raises(QuotaRefusedError) as info:
        ingest(root, options)
    message = str(info.value)
    assert "owner must decide" in message
    assert "--confirm-quota" in message
    assert "100" in message and "50" in message
    assert clients[0].upserts == [] and clients[0].deletes == [], "a refused run writes nothing"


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


# --- Re-ingest: diff, delete, per-item failure, pending-only quota guard -----------


def no_sleep_options(**overrides) -> IngestOptions:
    return IngestOptions(settings=settings(), sleep=NO_SLEEP, **overrides)


def test_second_run_on_unchanged_corpus_makes_no_writes(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1), slide_record(2)], transcripts=[transcript_record(1)])

    first = ingest(root, no_sleep_options())
    second = ingest(root, no_sleep_options())

    assert first.added == 3
    assert (second.added, second.updated, second.unchanged, second.deleted, second.failed) == (0, 0, 3, 0, 0)
    assert len(clients[0].upserts) == 1, "only the first run may write"
    assert clients[0].deletes == []


def test_edited_chunk_is_the_only_one_rewritten(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    slides = [slide_record(1), slide_record(2), slide_record(3)]
    ingest(make_corpus(slides=slides), no_sleep_options())

    edited = [slide_record(1), slide_record(2, text="Edited body for slide two."), slide_record(3)]
    report = ingest(make_corpus(slides=edited), no_sleep_options())

    assert (report.added, report.updated, report.unchanged) == (0, 1, 2)
    rewritten = [doc["_id"] for _, docs in clients[0].upserts[1:] for doc in docs]
    assert rewritten == [edited[1]["id"]]
    assert clients[0].store["course"][edited[1]["id"]]["text"] == "Edited body for slide two."


def test_metadata_only_edit_rewrites_the_chunk(make_corpus, fake_pinecone):
    """The text is unchanged, but the module is reassigned: the Chunk must be rewritten."""
    clients = fake_pinecone(index_exists=True)
    original = slide_record(1)
    ingest(make_corpus(slides=[original]), no_sleep_options())

    moved = dict(original, module="02-Statistics-101")
    report = ingest(make_corpus(slides=[moved]), no_sleep_options())

    assert (report.added, report.updated, report.unchanged) == (0, 1, 0)
    assert clients[0].store["course"][moved["id"]]["module"] == "02-Statistics-101"


def test_chunk_removed_from_a_source_is_deleted(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    tail = slide_record(2)
    tail["id"] = "01-Accounting-101/postclass/session1.md#0001"  # same Source, second position
    ingest(make_corpus(slides=[slide_record(1), tail]), no_sleep_options())

    report = ingest(make_corpus(slides=[slide_record(1)]), no_sleep_options())

    assert (report.deleted, report.unchanged, report.added) == (1, 1, 0)
    assert clients[0].deletes == [("course", [tail["id"]])]


def test_removed_source_has_all_its_chunks_deleted(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    session2_head = slide_record(2)  # session2.md#0000
    session2_tail = slide_record(2, text="Second chunk of session two.")
    session2_tail["id"] = "01-Accounting-101/postclass/session2.md#0001"
    kept = [slide_record(1), transcript_record(1)]
    ingest(
        make_corpus(slides=[slide_record(1), session2_head, session2_tail], transcripts=[transcript_record(1)]),
        no_sleep_options(),
    )

    report = ingest(make_corpus(slides=[slide_record(1)], transcripts=[transcript_record(1)]), no_sleep_options())

    assert (report.deleted, report.unchanged, report.added, report.updated) == (2, 2, 0, 0)
    deleted_ids = {doc_id for _, ids in clients[0].deletes for doc_id in ids}
    assert deleted_ids == {session2_head["id"], session2_tail["id"]}
    assert clients[0].stored_ids() == {record["id"] for record in kept}


def test_rejected_item_is_listed_by_id_and_the_run_continues(make_corpus, fake_pinecone):
    slides = [slide_record(1), slide_record(2), slide_record(3)]
    clients = fake_pinecone(index_exists=True, reject_ids=[slides[1]["id"]])

    report = ingest(make_corpus(slides=slides), no_sleep_options(batch_size=1))

    assert report.failed == 1
    assert report.failed_ids == [slides[1]["id"]]
    assert report.added == 2
    assert clients[0].stored_ids() == {slides[0]["id"], slides[2]["id"]}


def test_failed_item_is_absent_and_retried_as_added_on_the_next_run(make_corpus, fake_pinecone):
    slides = [slide_record(1), slide_record(2)]
    clients = fake_pinecone(index_exists=True, reject_ids=[slides[1]["id"]])
    root = make_corpus(slides=slides)
    ingest(root, no_sleep_options(batch_size=1))

    clients[0].reject_ids.clear()
    report = ingest(root, no_sleep_options(batch_size=1))

    assert (report.added, report.unchanged, report.failed) == (1, 1, 0)
    assert clients[0].stored_ids() == {slides[0]["id"], slides[1]["id"]}


def test_batch_still_rate_limited_after_retries_is_marked_failed_not_raised(make_corpus, fake_pinecone):
    fake_pinecone(index_exists=True, upsert_errors=[RateLimitError("monthly limit")] * 20)
    slides = [slide_record(1), slide_record(2)]

    report = ingest(make_corpus(slides=slides), no_sleep_options())

    assert report.added == 0
    assert report.failed == 2
    assert sorted(report.failed_ids) == sorted(slide["id"] for slide in slides)


def test_failed_delete_is_listed_and_retried_on_the_next_run(make_corpus, fake_pinecone):
    gone = slide_record(2)
    clients = fake_pinecone(index_exists=True, delete_errors=[ApiError("delete refused", 400)])
    ingest(make_corpus(slides=[slide_record(1), gone]), no_sleep_options())

    report = ingest(make_corpus(slides=[slide_record(1)]), no_sleep_options())
    assert (report.deleted, report.failed, report.failed_ids) == (0, 1, [gone["id"]])
    assert gone["id"] in clients[0].stored_ids()

    retry = ingest(make_corpus(slides=[slide_record(1)]), no_sleep_options())
    assert (retry.deleted, retry.failed) == (1, 0)
    assert clients[0].stored_ids() == {slide_record(1)["id"]}


def test_quota_guard_estimates_only_pending_writes(make_corpus, fake_pinecone):
    fake_pinecone(index_exists=True)
    big = slide_record(1, text="x" * 4000)  # 1,000 estimated tokens, will stay unchanged
    ingest(make_corpus(slides=[big]), no_sleep_options())

    report = ingest(
        make_corpus(slides=[big, slide_record(2, text="y" * 40)]),  # 10 estimated tokens pending
        no_sleep_options(),
    )
    assert report.estimated_embed_tokens == 10
    assert report.over_budget is False


def test_quota_guard_refuses_when_pending_writes_exceed_budget_and_writes_nothing(make_corpus, fake_pinecone):
    clients = fake_pinecone(index_exists=True)
    ingest(make_corpus(slides=[slide_record(1)]), no_sleep_options())
    root = make_corpus(slides=[slide_record(1), slide_record(2, text="z" * 400)])  # pending: 100 tokens

    options = IngestOptions(settings=settings(monthly_embed_token_budget=50), sleep=NO_SLEEP)
    with pytest.raises(QuotaRefusedError, match="100"):
        ingest(root, options)
    assert len(clients[0].upserts) == 1, "the refused run must not upsert"


def test_dry_run_reports_all_chunks_as_an_upper_bound_because_it_cannot_diff(make_corpus, monkeypatch):
    forbid_client(monkeypatch)
    root = make_corpus(slides=[slide_record(1, text="a" * 400)])
    report = ingest(root, IngestOptions(settings=settings(), dry_run=True))
    assert report.estimated_embed_tokens == 100
