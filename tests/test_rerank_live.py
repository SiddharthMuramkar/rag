"""Live reranker check: one real bge-reranker-v2-m3 request through ``select_for_generation``.

Marked `live`; skipped without PINECONE_API_KEY. Budget: exactly one rerank request (Starter allows
500 a month). No index is created, written, or deleted, and `ragbot-course` is never touched.
"""

import os

import pytest
from dotenv import dotenv_values
from pinecone import Pinecone

from ragbot.answer import RetrievedChunk, select_for_generation
from ragbot.config import ENV_FILE, Settings

RELEVANT = RetrievedChunk(
    id="02-Statistics-101/slides/Session2A.md#0001",
    text="Survivor bias: did you start with all listed companies, and what happened to the delisted ones?",
    source_kind="slide",
    module="02-Statistics-101",
)
OFF_TOPIC_FIRST = RetrievedChunk(
    id="01-Accounting-101/postclass/session2Asoln.md#0000",
    text="Navistar has the highest COGS relative to revenue, and Google has the lowest.",
    source_kind="slide",
    module="01-Accounting-101",
)
OFF_TOPIC_SECOND = RetrievedChunk(
    id="transcripts/01_foundations_of_finance/aK4qHbDkJ-s#0000",
    text="There are six building blocks that you need no matter what finance class you take.",
    source_kind="transcript",
    module="01_foundations_of_finance",
)


def live_pinecone_key() -> str:
    merged = {**dotenv_values(ENV_FILE), **os.environ} if ENV_FILE.exists() else dict(os.environ)
    key = Settings.from_env(merged).pinecone_api_key
    if not key:
        pytest.skip("live rerank test needs PINECONE_API_KEY")
    return key


@pytest.mark.live
def test_reranker_moves_the_relevant_chunk_to_the_top_and_honours_top_n():
    client = Pinecone(api_key=live_pinecone_key())
    # Worst-first input: the relevant chunk is last, so only a real reordering can put it first.
    candidates = [OFF_TOPIC_FIRST, OFF_TOPIC_SECOND, RELEVANT]

    chosen = select_for_generation(client, "What is survivor bias?", candidates, top_n=2)

    assert len(chosen) == 2
    assert chosen[0] == RELEVANT
    assert chosen[1] in (OFF_TOPIC_FIRST, OFF_TOPIC_SECOND)
