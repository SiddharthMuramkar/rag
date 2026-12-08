"""ingest() with slide images: image Chunks, description cache, failures, quota.

Pinecone is faked at the SDK boundary (fake_pinecone fixture). The vision model is
faked by injecting a describer: a plain function from PNG bytes to description text.
"""

import pytest

from ragbot.config import Settings
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import NO_SLEEP, add_slide_images, slide_record

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}
DOC_ID = "01-Accounting-101/postclass/session2Atest.md"
IMAGE_DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"
SERVED = f"{IMAGE_DIR}/session2Atest.pdf-0003-01.png"


def options(tmp_path, describe, **overrides) -> IngestOptions:
    return IngestOptions(
        settings=Settings.from_env(KEYS),
        sleep=NO_SLEEP,
        describe=describe,
        image_cache_path=tmp_path / "image-descriptions.jsonl",
        **overrides,
    )


def add_one_slide_image(root, data=b"PNG slide three"):
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs={"session2Atest.pdf-0003-01.png": data},
    )


def test_slide_image_is_indexed_as_one_image_chunk_whose_text_is_the_description(
    make_corpus, fake_pinecone, tmp_path
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)

    report = ingest(root, options(tmp_path, describe=lambda png: "A bar chart of sales by quarter."))

    stored = clients[0].store["course"][SERVED]
    assert stored["text"] == "A bar chart of sales by quarter."
    assert stored["source_kind"] == "image"
    assert stored["source"] == DOC_ID
    assert stored["image_path"] == SERVED
    assert stored["page"] == 3
    assert report.added == 2  # the slide text chunk and the image chunk


def test_unchanged_image_on_rerun_makes_no_vision_call(make_corpus, fake_pinecone, tmp_path):
    fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    calls: list[bytes] = []

    def describe(png: bytes) -> str:
        calls.append(png)
        return "A bar chart of sales by quarter."

    ingest(root, options(tmp_path, describe))
    report = ingest(root, options(tmp_path, describe))

    assert len(calls) == 1, "the second run must hit the description cache"
    assert (report.added, report.updated, report.unchanged) == (0, 0, 2)


def test_same_image_listed_by_two_manifest_rows_is_rejected_before_any_index_write(
    make_corpus, fake_pinecone, tmp_path
):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root)
    add_one_slide_image(root)  # a second manifest row for the same image_dir

    with pytest.raises(ValueError, match="duplicate chunk id"):
        ingest(root, options(tmp_path, lambda png: "described"))
    assert clients == [], "the duplicate check runs before any Pinecone client is built"


def test_changed_image_is_re_described_and_only_its_chunk_is_rewritten(make_corpus, fake_pinecone, tmp_path):
    clients = fake_pinecone(index_exists=True)
    root = make_corpus(slides=[slide_record(1)])
    add_one_slide_image(root, data=b"version A")
    ingest(root, options(tmp_path, lambda png: f"described {png.decode()}"))

    (root / SERVED).write_bytes(b"version B")  # same path, new bytes
    report = ingest(root, options(tmp_path, lambda png: f"described {png.decode()}"))

    assert clients[0].store["course"][SERVED]["text"] == "described version B"
    assert (report.added, report.updated, report.unchanged) == (0, 1, 1)
    rewritten = [doc["_id"] for _, docs in clients[0].upserts[1:] for doc in docs]
    assert rewritten == [SERVED]
