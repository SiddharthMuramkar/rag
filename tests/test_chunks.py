"""Chunk mapping: IDs, source kind, flat metadata, content hash, and corpus loading."""

import hashlib
from pathlib import Path

import pytest

from ragbot.ingest import chunk_from_prepared_row, load_corpus
from tests.conftest import slide_record, transcript_record

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_slide_source_kind_maps_to_glossary_slide():
    chunk = chunk_from_prepared_row(slide_record(1))
    assert chunk.metadata["source_kind"] == "slide"


def test_transcript_source_kind_maps_to_glossary_transcript():
    chunk = chunk_from_prepared_row(transcript_record(1))
    assert chunk.metadata["source_kind"] == "transcript"


def test_unknown_source_kind_is_rejected():
    record = slide_record(1)
    record["source_kind"] = "image"
    with pytest.raises(ValueError, match="source_kind"):
        chunk_from_prepared_row(record)


def test_chunk_id_is_the_prepared_id_verbatim():
    record = slide_record(7)
    assert chunk_from_prepared_row(record).id == record["id"] == "01-Accounting-101/postclass/session7.md#0000"


def test_chunk_id_is_identical_across_separate_loads(make_corpus):
    root = make_corpus(
        slides=[slide_record(1), slide_record(2)],
        transcripts=[transcript_record(3)],
    )
    first = [chunk.id for chunk in load_corpus(root)]
    second = [chunk.id for chunk in load_corpus(root)]
    assert first == second
    assert first == [
        "01-Accounting-101/postclass/session1.md#0000",
        "01-Accounting-101/postclass/session2.md#0000",
        "transcripts/01_foundations_of_finance/vid3#0000",
    ]


def test_source_is_the_id_without_its_position_suffix():
    assert chunk_from_prepared_row(slide_record(4)).metadata["source"] == "01-Accounting-101/postclass/session4.md"
    assert (
        chunk_from_prepared_row(transcript_record(5)).metadata["source"] == "transcripts/01_foundations_of_finance/vid5"
    )


def test_content_hash_is_sha256_of_text():
    chunk = chunk_from_prepared_row(slide_record(1, text="exact text"))
    assert chunk.metadata["content_hash"] == hashlib.sha256(b"exact text").hexdigest()


def test_courses_list_is_stored_as_comma_joined_string():
    record = transcript_record(1, courses=["12_valuation_ug_spring_2025", "11_valuation_mba_spring_2025"])
    assert chunk_from_prepared_row(record).metadata["courses"] == (
        "12_valuation_ug_spring_2025, 11_valuation_mba_spring_2025"
    )


def test_metadata_is_flat_scalars_for_slides_and_transcripts():
    for record in (slide_record(1), transcript_record(1, courses=["a", "b"])):
        metadata = chunk_from_prepared_row(record).metadata
        assert metadata, "metadata must not be empty"
        for key, value in metadata.items():
            assert not key.startswith("$")
            assert isinstance(value, (str, int, float, bool)), f"{key} is {type(value).__name__}"


def test_text_and_id_are_not_duplicated_into_metadata():
    metadata = chunk_from_prepared_row(slide_record(1)).metadata
    assert "id" not in metadata
    assert "text" not in metadata


def test_metadata_hash_follows_metadata_and_content_hash_follows_text():
    record = slide_record(1)
    moved = dict(record, module="02-Statistics-101")  # same text, metadata reassigned

    before, after = chunk_from_prepared_row(record), chunk_from_prepared_row(moved)

    assert after.metadata["content_hash"] == before.metadata["content_hash"]
    assert after.metadata["metadata_hash"] != before.metadata["metadata_hash"]


def test_metadata_hash_is_stable_for_the_same_record():
    assert (
        chunk_from_prepared_row(slide_record(1)).metadata["metadata_hash"]
        == chunk_from_prepared_row(slide_record(1)).metadata["metadata_hash"]
    )


def test_duplicate_ids_across_the_corpus_are_rejected(make_corpus):
    root = make_corpus(slides=[slide_record(1), slide_record(1)])
    with pytest.raises(ValueError, match="duplicate"):
        load_corpus(root)


def test_full_prepared_corpus_fits_default_budget_without_flag():
    from ragbot.config import DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET
    from ragbot.ingest import estimate_embed_tokens

    estimate = estimate_embed_tokens(load_corpus(REPO_ROOT))
    assert 5_000_000 < estimate < DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET


def test_prepared_corpus_loads_every_chunk_with_unique_ascii_ids():
    chunks = load_corpus(REPO_ROOT)
    slide_lines = (REPO_ROOT / "prepared" / "chunks.jsonl").read_text(encoding="utf-8").splitlines()
    transcript_lines = (
        (REPO_ROOT / "prepared" / "transcripts" / "chunks.jsonl").read_text(encoding="utf-8").splitlines()
    )
    expected = sum(1 for line in slide_lines + transcript_lines if line.strip())
    assert len(chunks) == expected == 10503
    assert len({chunk.id for chunk in chunks}) == len(chunks)
    assert all(chunk.id.isascii() and len(chunk.id) <= 512 for chunk in chunks)
    for chunk in chunks:
        for key, value in chunk.metadata.items():
            assert isinstance(value, (str, int, float, bool)), (chunk.id, key)
