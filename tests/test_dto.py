"""The wire DTOs: chunk_dto, image_dto and usage_dto. Pure functions over plain dataclasses; no network."""

import json
from dataclasses import dataclass

import pytest

from ragbot.answer import ImageRef, RetrievedChunk
from ragbot.dto import chunk_dto, image_dto, split_courses, usage_dto

IMAGE_PATH = "assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
EXPECTED_KEYS = {
    "id",
    "source",
    "source_kind",
    "module",
    "module_label",
    "doc_type",
    "title",
    "heading",
    "session",
    "file",
    "source_url",
    "page_start",
    "page_end",
    "page",
    "video_id",
    "channel",
    "duration",
    "chunk_no",
    "chunk_count",
    "courses",
    "image_path",
    "asset_url",
    "text",
    "used_by_answer",
    "rank",
}


def slide_chunk(**overrides) -> RetrievedChunk:
    fields = dict(
        id="02-Statistics-101/slides/Session2A.md#0001",
        text="Survivor bias: did you start with all listed companies?",
        source_kind="slide",
        module="02-Statistics-101",
        source="Session2A.md",
        doc_type="slides",
        session="Session 2A",
        file="Session2A.md",
        source_url="https://example.test/Session2A.pdf",
        page_start=3,
        page_end=4,
        heading="Survivor bias",
    )
    fields.update(overrides)
    return RetrievedChunk(**fields)


def transcript_chunk(**overrides) -> RetrievedChunk:
    fields = dict(
        id="transcripts/03_statistics/fEEcFFGxh7k#0008",
        text="Transcript words about survivorship.",
        source_kind="transcript",
        module="03_statistics",
        source="fEEcFFGxh7k",
        title="Lecture 8: Survivor bias",
        video_id="fEEcFFGxh7k",
        channel="Aswath Damodaran",
        duration="00:54:10",
        source_url="https://www.youtube.com/watch?v=fEEcFFGxh7k",
        chunk_no=8,
        chunk_count=40,
        courses="Statistics 101, Valuation (Online)",
    )
    fields.update(overrides)
    return RetrievedChunk(**fields)


def image_chunk(**overrides) -> RetrievedChunk:
    fields = dict(
        id=IMAGE_PATH,
        text="Slide diagram: three bars labelled Alpha, Beta and Gamma.",
        source_kind="image",
        module="02-Statistics-101",
        image_path=IMAGE_PATH,
        source="Session2A.md",
        page=3,
    )
    fields.update(overrides)
    return RetrievedChunk(**fields)


# --- chunk_dto -------------------------------------------------------------------------


def test_slide_chunk_has_every_key_and_is_marked_used_at_its_rank():
    dto = chunk_dto(slide_chunk(), rank=2, used=True)

    assert set(dto) == EXPECTED_KEYS
    assert dto["id"] == "02-Statistics-101/slides/Session2A.md#0001"
    assert dto["source_kind"] == "slide"
    assert dto["source"] == "Session2A.md"
    assert dto["page_start"] == 3
    assert dto["page_end"] == 4
    assert dto["heading"] == "Survivor bias"
    assert dto["used_by_answer"] is True
    assert dto["rank"] == 2


def test_slide_chunk_is_not_marked_used_when_the_answer_did_not_rely_on_it():
    assert chunk_dto(slide_chunk(), rank=1, used=False)["used_by_answer"] is False


def test_slide_chunk_has_no_asset_url_even_when_it_carries_no_image():
    dto = chunk_dto(slide_chunk(), rank=1, used=False)

    assert dto["asset_url"] is None
    assert dto["image_path"] == ""


def test_module_is_canonical_and_the_label_comes_from_it():
    dto = chunk_dto(slide_chunk(module="02-Statistics-101"), rank=1, used=False)

    assert dto["module"] == "statistics"
    assert dto["module_label"] == "Statistics 101"


def test_transcript_chunk_keeps_video_fields_and_its_canonical_module():
    dto = chunk_dto(transcript_chunk(), rank=3, used=True)

    assert set(dto) == EXPECTED_KEYS
    assert dto["source_kind"] == "transcript"
    assert dto["video_id"] == "fEEcFFGxh7k"
    assert dto["title"] == "Lecture 8: Survivor bias"
    assert dto["channel"] == "Aswath Damodaran"
    assert dto["duration"] == "00:54:10"
    assert dto["chunk_no"] == 8
    assert dto["chunk_count"] == 40
    assert dto["module"] == "statistics"
    assert dto["module_label"] == "Statistics 101"
    assert dto["asset_url"] is None


def test_courses_split_on_commas_are_stripped_and_empties_dropped():
    dto = chunk_dto(transcript_chunk(courses=" Statistics 101 , ,Valuation (Online),  , "), rank=1, used=False)

    assert dto["courses"] == ["Statistics 101", "Valuation (Online)"]


@pytest.mark.parametrize("raw", ["", " ", ",", " , ,"])
def test_empty_or_blank_courses_give_an_empty_list(raw):
    assert chunk_dto(transcript_chunk(courses=raw), rank=1, used=False)["courses"] == []


def test_split_courses_keeps_order_and_duplicates():
    assert split_courses("B, A, B") == ["B", "A", "B"]


def test_image_chunk_gets_the_bff_asset_url_with_the_leading_assets_segment_stripped_and_encoded():
    dto = chunk_dto(image_chunk(), rank=1, used=True)

    assert dto["source_kind"] == "image"
    assert dto["image_path"] == IMAGE_PATH
    assert dto["asset_url"] == (
        "/api/rag/api/assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
    )
    assert dto["page"] == 3


def test_image_asset_url_percent_encodes_spaces_in_each_segment():
    path = "assets/01-Accounting-101/postclass/session2Atest_assets/Session 2A.pdf-0001-02.png"
    dto = chunk_dto(image_chunk(id=path, image_path=path), rank=1, used=False)

    assert dto["asset_url"] == (
        "/api/rag/api/assets/01-Accounting-101/postclass/session2Atest_assets/Session%202A.pdf-0001-02.png"
    )


def test_image_chunk_without_an_image_path_gets_no_asset_url():
    dto = chunk_dto(image_chunk(image_path=""), rank=1, used=False)

    assert dto["asset_url"] is None


def test_asset_url_is_set_only_for_image_chunks_even_when_a_slide_carries_an_image_path():
    dto = chunk_dto(slide_chunk(image_path=IMAGE_PATH), rank=1, used=False)

    assert dto["asset_url"] is None
    assert dto["image_path"] == IMAGE_PATH


def test_chunk_dto_output_is_json_serializable_with_no_tuples_or_paths():
    for chunk in (slide_chunk(), transcript_chunk(), image_chunk()):
        dto = chunk_dto(chunk, rank=1, used=True)

        encoded = json.dumps(dto)

        assert json.loads(encoded) == dto
        assert not any(isinstance(value, tuple) for value in dto.values())


# --- image_dto -------------------------------------------------------------------------


def test_image_dto_gives_id_served_path_and_asset_url():
    dto = image_dto(ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH))

    assert dto == {
        "id": IMAGE_PATH,
        "served_path": IMAGE_PATH,
        "asset_url": "/api/rag/api/assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png",
    }
    assert json.loads(json.dumps(dto)) == dto


def test_image_dto_with_no_served_path_has_no_asset_url():
    assert image_dto(ImageRef(id="x", served_path=""))["asset_url"] is None


# --- usage_dto -------------------------------------------------------------------------


@dataclass(frozen=True)
class FakeUsage:
    """Duck-typed like ragbot.answer.Usage: the five attributes, read by name."""

    input_tokens: int = 0
    cached_input_tokens: int = 0
    output_tokens: int = 0
    reasoning_tokens: int = 0
    cost_usd: float | None = None


def test_usage_dto_gives_the_five_fields():
    usage = FakeUsage(
        input_tokens=1200, cached_input_tokens=800, output_tokens=95, reasoning_tokens=40, cost_usd=0.00042
    )

    assert usage_dto(usage) == {
        "input_tokens": 1200,
        "cached_input_tokens": 800,
        "output_tokens": 95,
        "reasoning_tokens": 40,
        "cost_usd": 0.00042,
    }


def test_usage_dto_keeps_an_unknown_cost_as_null():
    dto = usage_dto(FakeUsage(input_tokens=5))

    assert dto["cost_usd"] is None
    assert json.loads(json.dumps(dto)) == dto
