"""Live check that the answer model follows the ``Used excerpts`` rule for image Chunks.

Marked `live`; skipped without LITHOSAI_API_KEY. Budget: one LithosAI call. No Pinecone: the
retrieved Chunks are fixed here, so the scratch index is not touched.
"""

import os

import openai
import pytest
from dotenv import dotenv_values

from ragbot.answer import ImageRef, RetrievedChunk, generate, supporting_images
from ragbot.config import ENV_FILE, LITHOSAI_BASE_URL, Settings


def live_settings() -> Settings:
    merged = {**dotenv_values(ENV_FILE), **os.environ} if ENV_FILE.exists() else dict(os.environ)
    return Settings.from_env(merged)


IMAGE_PATH = "assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
CHUNKS = [
    RetrievedChunk(
        id="02-Statistics-101/slides/Session2A.md#0001",
        text="Survivor bias: did you start with all listed companies, and what happened to the delisted ones?",
        source_kind="slide",
        module="02-Statistics-101",
    ),
    RetrievedChunk(
        id=IMAGE_PATH,
        text=(
            "Slide diagram: three bars labelled Alpha, Beta and Gamma. Beta is marked as delisted. "
            "Alpha and Gamma are still listed."
        ),
        source_kind="image",
        module="02-Statistics-101",
        image_path=IMAGE_PATH,
    ),
]
QUESTION = "In the diagram on the slide, which company is marked as delisted?"


@pytest.mark.live
def test_model_declares_the_image_excerpt_it_relied_on_and_the_line_stays_out_of_the_text():
    settings = live_settings()
    if not settings.lithosai_api_key:
        pytest.skip("live test needs LITHOSAI_API_KEY")
    llm = openai.OpenAI(api_key=settings.lithosai_api_key, base_url=LITHOSAI_BASE_URL)

    text, used = generate(llm, settings, QUESTION, CHUNKS)

    assert 2 in used, f"the image excerpt (2) was not declared used; declared {used}"
    assert "Used excerpts" not in text
    assert "beta" in text.lower()
    assert supporting_images(CHUNKS, used) == [ImageRef(id=IMAGE_PATH, served_path=IMAGE_PATH)]
