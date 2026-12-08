"""Live slide-image round trip: one real PNG through LithosAI into a scratch index.

Marked `live`; skipped without keys. Budget: one vision call (the re-run must hit the
cache and make none), one scratch index named ragbot-test-t9-*, deleted in `finally`.
Never touches the real ragbot-course index.
"""

import os
import secrets
import shutil
import time
from dataclasses import replace

import pytest
from dotenv import dotenv_values
from pinecone import NotFoundError, Pinecone

from ragbot.config import ENV_FILE, REPO_ROOT, Settings
from ragbot.images import make_describer
from ragbot.ingest import IngestOptions, ingest
from tests.conftest import add_slide_images, slide_record

SOURCE_PNG = REPO_ROOT / "assets/06-Investment-Philosophies/slides/session28_assets/session28.pdf-0012-01.png"
DOC_ID = "06-Investment-Philosophies/slides/session28.md"
IMAGE_DIR = "assets/06-Investment-Philosophies/slides/session28_assets"
SERVED = f"{IMAGE_DIR}/session28.pdf-0012-01.png"
POLL_SECONDS = 5
POLL_TIMEOUT_SECONDS = 240


def live_settings() -> Settings:
    merged = {**dotenv_values(ENV_FILE), **os.environ} if ENV_FILE.exists() else dict(os.environ)
    return Settings.from_env(merged)


@pytest.mark.live
def test_one_real_slide_image_is_described_indexed_and_not_redescribed(make_corpus, tmp_path):
    settings = live_settings()
    if not settings.pinecone_api_key or not settings.lithosai_api_key:
        pytest.skip("live test needs PINECONE_API_KEY and LITHOSAI_API_KEY")
    if not SOURCE_PNG.exists():
        pytest.skip("live test needs the slide PNG under assets/")

    index_name = f"ragbot-test-t9-{secrets.token_hex(4)}"
    scratch = replace(settings, index_name=index_name)
    slide_text = slide_record(1, text="Discounted closed-end funds trade below net asset value.")
    root = make_corpus(slides=[slide_text])
    (root / IMAGE_DIR).mkdir(parents=True)
    shutil.copy(SOURCE_PNG, root / SERVED)  # exactly one PNG: the live budget is one vision call
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="06-Investment-Philosophies",
        doc_type="slides",
        image_dir=IMAGE_DIR,
        pngs={},  # the PNG is already in place; this writes the manifest row only
    )

    calls: list[int] = []
    real_describe = make_describer(scratch.lithosai_api_key, scratch.answer_model)

    def counted(chunk_id: str, png: bytes) -> str:
        calls.append(len(png))
        return real_describe(chunk_id, png)

    options = IngestOptions(
        settings=scratch,
        describe=counted,
        image_cache_path=tmp_path / "image-descriptions.jsonl",
    )
    client = Pinecone(api_key=scratch.pinecone_api_key)
    try:
        first = ingest(root, options)
        assert first.images == 1 and first.images_described == 1 and first.description_failed_ids == []
        assert len(calls) == 1

        index = client.index(name=index_name)
        documents = _wait_for_ids(index, [slide_text["id"], SERVED])
        image_doc = documents[SERVED]
        assert image_doc.get("source_kind") == "image"
        assert image_doc.get("source") == DOC_ID
        assert image_doc.get("image_path") == SERVED
        assert image_doc.get("page") == 12
        assert len(image_doc.get("text", "")) > 50, "a real description, not an empty or stub reply"

        _wait_for_filter(index, {"source_kind": {"$eq": "image"}}, {SERVED})

        second = ingest(root, options)
        assert len(calls) == 1, "the re-run must hit the description cache and make no vision call"
        assert (second.added, second.updated, second.unchanged) == (0, 0, 2)
    finally:
        try:
            client.indexes.delete(index_name)
        except NotFoundError:
            pass


def _wait_for_ids(index, ids):
    found: dict = {}

    def all_visible() -> bool:
        nonlocal found
        found = index.documents.fetch(namespace="course", ids=ids).documents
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
            raise AssertionError(f"timed out waiting for {description}")
        time.sleep(POLL_SECONDS)
