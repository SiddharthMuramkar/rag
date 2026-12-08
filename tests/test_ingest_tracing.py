"""ingest() traces: one trace per run, a run span with counts, one item span per Chunk touched.

Pinecone is faked at the SDK boundary through ``fake_pinecone``. Spans come from ``capfire``.
"""

from dataclasses import replace

import pytest

from ragbot.config import Settings
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import slide_record

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}
ONE_SLIDE_ID = slide_record(1)["id"]
TWO_SLIDE_ID = slide_record(2)["id"]
THREE_SLIDE_ID = slide_record(3)["id"]


def settings() -> Settings:
    return replace(Settings.from_env(KEYS))


def spans(capfire, name: str) -> list[dict]:
    exported = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    return [span for span in exported if span["name"] == name]


def test_each_ingest_run_is_one_trace_rooted_at_an_ingest_span(make_corpus, fake_pinecone, capfire):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1), slide_record(2)])

    ingest(root, IngestOptions(settings=settings()))

    exported = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    assert len({span["context"]["trace_id"] for span in exported}) == 1
    assert [span["name"] for span in exported if span["parent"] is None] == ["ingest"]


def test_run_span_reports_counts_for_an_edit_a_removal_and_an_addition(make_corpus, fake_pinecone, capfire):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1), slide_record(2)])
    ingest(root, IngestOptions(settings=settings()))
    capfire.exporter.clear()

    make_corpus(slides=[slide_record(1, text="edited body"), slide_record(3)], root=root)
    ingest(root, IngestOptions(settings=settings()))

    [run] = spans(capfire, "ingest")
    attributes = run["attributes"]
    assert attributes["total_chunks"] == 2
    assert (attributes["added"], attributes["updated"], attributes["unchanged"]) == (1, 1, 0)
    assert (attributes["deleted"], attributes["failed"], attributes["dry_run"]) == (1, 0, False)


def test_each_chunk_written_or_deleted_gets_an_item_span_with_its_action_and_outcome(
    make_corpus, fake_pinecone, capfire
):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1), slide_record(2)])
    ingest(root, IngestOptions(settings=settings()))
    capfire.exporter.clear()

    make_corpus(slides=[slide_record(1, text="edited body"), slide_record(3)], root=root)
    ingest(root, IngestOptions(settings=settings()))

    items = {
        (span["attributes"]["chunk_id"], span["attributes"]["action"], span["attributes"]["outcome"])
        for span in spans(capfire, "ingest item")
    }
    assert items == {
        (ONE_SLIDE_ID, "updated", "ok"),
        (THREE_SLIDE_ID, "added", "ok"),
        (TWO_SLIDE_ID, "deleted", "ok"),
    }


def test_a_rejected_chunk_gets_a_failed_error_item_span(make_corpus, fake_pinecone, capfire):
    slide = slide_record(1)
    fake_pinecone(index_exists=True, reject_ids=[slide["id"]])
    root = make_corpus(slides=[slide])

    ingest(root, IngestOptions(settings=settings()))

    [item] = spans(capfire, "ingest item")
    assert item["attributes"]["chunk_id"] == ONE_SLIDE_ID
    assert (item["attributes"]["action"], item["attributes"]["outcome"]) == ("added", "failed")
    assert item["attributes"]["logfire.level_num"] >= 17  # error level
    [run] = spans(capfire, "ingest")
    assert run["attributes"]["failed"] == 1


def test_dry_run_is_a_trace_with_no_item_spans_and_no_client(make_corpus, monkeypatch, capfire):
    def boom(*args, **kwargs):
        raise AssertionError("a dry run must not construct a Pinecone client")

    monkeypatch.setattr("ragbot.ingest.Pinecone", boom)
    root = make_corpus(slides=[slide_record(1)])

    ingest(root, IngestOptions(settings=settings(), dry_run=True))

    [run] = spans(capfire, "ingest")
    assert run["attributes"]["dry_run"] is True
    assert spans(capfire, "ingest item") == []
