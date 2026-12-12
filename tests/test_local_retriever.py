"""M2: LocalCorpusRetriever, the zero-key BM25 retriever over the committed corpus (SPEC 1.5, 2.2).

Synthetic corpora come from the tests/conftest.py helpers (make_corpus, slide_record, transcript_record,
add_slide_images). The real-corpus section reads REPO_ROOT once per module. Nothing here touches the network:
the live pipeline is reached only through ingest() against the fake Pinecone client.

Sections: analyzer, BM25 scoring, chunks, slide-image chunks, filters, search results, read-only helpers, index
cache and threads, Logfire span, real corpus. Later milestones append their own sections at the end.

M2 wiring sections (after the real corpus): PineconeRetriever against the fake Pinecone of tests/test_answer.py,
build_retriever, the offline pipeline on the real corpus with zero keys (ask_with_metadata, the SSE chat stream,
`ragbot ask|eval|chat|serve`), and the offline app's wiring against fakes and a synthetic corpus.
"""

import gc
import hashlib
import json
import logging
import math
import os
import shutil
import statistics
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field, replace
from pathlib import Path
from types import SimpleNamespace

import logfire
import pytest
import uvicorn
from fastapi.testclient import TestClient
from pinecone import (
    ApiError,
    ForbiddenError,
    NotFoundError,
    PineconeConnectionError,
    PineconeTimeoutError,
    RateLimitError,
    ServiceError,
    UnauthorizedError,
)
from pydantic_ai.messages import ModelResponse, ToolCallPart, ToolReturnPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from ragbot import cli, server
from ragbot.a2ui_composer import validate_messages
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID
from ragbot.ai import agents
from ragbot.ai.deps import TutorDeps
from ragbot.answer import (
    REFUSAL,
    Answer,
    AnswerTrace,
    AskError,
    ImageRef,
    IndexNotReadyError,
    ProviderUnavailableError,
    RerankError,
    RetrievedChunk,
    Turn,
    Usage,
    _retrieved_chunk,
    ask,
    ask_with_metadata,
    metadata_filter,
    retrieval_query,
    supporting_images,
)
from ragbot.config import (
    DEFAULT_ANSWER_MODEL,
    DEFAULT_CANDIDATES,
    DEFAULT_TOP_N,
    MAX_RERANK_DOCUMENTS,
    REPO_ROOT,
    MissingKeyError,
    Settings,
)
from ragbot.eval import DEFAULT_GOLDEN_PATH
from ragbot.filters import MODULE_MAP, session_filters
from ragbot.images import PROMPT_VERSION, DescriptionCache
from ragbot.ingest import IngestOptions, ingest
from ragbot.retrieval import (
    PineconeRetriever,
    RetrievalResult,
    build_retriever,
    check_depth,
    local,
    module_names,
    scoped,
)
from ragbot.retrieval.local import (
    K1,
    SOURCE_KIND_TO_GLOSSARY,
    TITLE_BOOST,
    B,
    LocalCorpusRetriever,
    clear_index_cache,
    load_index,
    tokenize,
)
from ragbot.retrieval.pinecone import search_filter
from ragbot.server import create_app
from tests.conftest import NO_SLEEP, add_slide_images, slide_record, transcript_record
from tests.test_answer import (
    OTHER_SLIDE_ID,
    OTHER_SLIDE_TEXT,
    OTHER_TRANSCRIPT_ID,
    SLIDE_ID,
    TRANSCRIPT_ID,
    TRANSCRIPT_TEXT,
    ranked,
    slide_and_transcript_index,
    world,  # noqa: F401  (fixture: fakes Pinecone and LithosAI)
)
from tests.test_answer import settings as live_settings
from tests.test_server import FakeLLM, FakePipeline, answer_trace, component_names, sse_frames

EMPTY = RetrievalResult(chunks=[], backend="local")


def ids_of(result: RetrievalResult) -> list[str]:
    return [chunk.id for chunk in result.chunks]


def slides_corpus(make_corpus, *texts: str) -> tuple[LocalCorpusRetriever, list[str]]:
    """A retriever over one slide chunk per text, in order, and the chunk ids."""
    slides = [slide_record(i, text) for i, text in enumerate(texts, start=1)]
    return LocalCorpusRetriever(make_corpus(slides=slides)), [slide["id"] for slide in slides]


# ---------------------------------------------------------------------------------------------------
# Analyzer
# ---------------------------------------------------------------------------------------------------


def test_tokenize_lowercases_splits_on_anything_but_ascii_letters_and_digits_and_drops_stopwords():
    assert tokenize("The Hurdle-Rate of a FIRM, in 2024!") == ["hurdle", "rate", "firm", "2024"]
    # Curly quotes, dashes and accented letters separate words; the "s" of "Damodaran’s" is a stopword.
    assert tokenize("Damodaran’s “firm” – équity") == ["damodaran", "firm", "quity"]


def test_tokenize_drops_one_plural_s_from_words_longer_than_three_characters():
    assert tokenize("rates options betas bus gas") == ["rate", "option", "beta", "bus", "gas"]
    assert tokenize("classes") == ["classe"]  # light stemming: one s, nothing more


@pytest.mark.parametrize("text", ["", "   \n\t", "What is it, and why?", "?! -- ..."])
def test_text_without_content_words_has_no_terms(text):
    assert tokenize(text) == []


# ---------------------------------------------------------------------------------------------------
# BM25 scoring (K1 = 1.5, B = 0.75, idf = ln(1 + (N - df + 0.5) / (df + 0.5)))
# ---------------------------------------------------------------------------------------------------

LENGTHS_CORPUS = (
    "omega alpha",  # 2 terms
    "omega beta gamma delta epsilon zeta",  # 6
    "omega omega omega theta",  # 4
    "theta iota",  # 2
    "kappa lambda omega mu nu xi pi rho",  # 8
)


def reference_bm25(texts: list[str], query: list[str]) -> dict[int, float]:
    """Okapi BM25 with SPEC 2.2's k1 = 1.5 and b = 0.75, written out for texts that are already their analyzed
    terms, separated by spaces."""
    docs = [text.split() for text in texts]
    count = len(docs)
    average = sum(map(len, docs)) / count
    scores: dict[int, float] = {}
    for doc, words in enumerate(docs):
        score = 0.0
        for term in dict.fromkeys(query):
            tf = words.count(term)
            if tf:
                df = sum(term in other for other in docs)
                idf = math.log(1 + (count - df + 0.5) / (df + 0.5))
                score += idf * tf * (1.5 + 1) / (tf + 1.5 * (1 - 0.75 + 0.75 * len(words) / average))
        if score:
            scores[doc] = score
    return scores


def test_the_scoring_constants_are_the_spec_s():
    assert (K1, B, TITLE_BOOST) == (1.5, 0.75, 0.35)  # SPEC 2.2


def test_single_term_score_is_okapi_bm25_worked_by_hand(make_corpus):
    # N = 3 chunks of 2 terms each. "alpha" is in one of them (df = 1), once (tf = 1), at the average length, so
    # idf = ln(1 + (3 - 1 + 0.5) / (1 + 0.5)) = ln(8/3) and tf * (K1 + 1) / (tf + K1 * (1 - B + B * 2/2)) = 1:
    # the score is ln(8/3) = 0.98083.
    retriever, ids = slides_corpus(make_corpus, "alpha beta", "gamma delta", "beta gamma")
    [best] = retriever.ranked("alpha")
    assert best.chunk.id == ids[0]
    assert best.score == pytest.approx(math.log(8 / 3), rel=1e-12)
    assert best.score == pytest.approx(0.98083, abs=1e-5)


def test_scores_sum_over_the_distinct_query_terms_and_ties_keep_corpus_order(make_corpus):
    retriever, ids = slides_corpus(make_corpus, "alpha beta", "gamma delta", "beta gamma")
    idf = math.log(1 + 1.5 / 2.5)  # beta and gamma: df = 2 of N = 3
    ranked = retriever.ranked("beta gamma")
    assert [item.chunk.id for item in ranked] == [ids[2], ids[0], ids[1]]
    assert [item.score for item in ranked] == pytest.approx([2 * idf, idf, idf], rel=1e-12)
    assert retriever.ranked("beta beta gamma beta") == ranked  # a repeated query word counts once


@pytest.mark.parametrize("query", ["omega", "theta", "omega theta", "theta omega iota", "alpha kappa"])
def test_scores_match_a_reference_okapi_bm25(make_corpus, query):
    retriever, ids = slides_corpus(make_corpus, *LENGTHS_CORPUS)
    scores = {ids.index(item.chunk.id): item.score for item in retriever.ranked(query)}
    assert scores == pytest.approx(reference_bm25(list(LENGTHS_CORPUS), query.split()), rel=1e-12)


def test_term_frequency_saturates_and_longer_chunks_are_normalized_down(make_corpus):
    retriever, ids = slides_corpus(make_corpus, *LENGTHS_CORPUS)
    # tf 3 first; among tf 1, the 2-term chunk outranks the 6- and 8-term chunks (B = 0.75 normalizes length).
    assert [ids.index(item.chunk.id) for item in retriever.ranked("omega")] == [2, 0, 1, 4]


def test_scores_off_the_average_length_are_okapi_bm25_worked_by_hand(make_corpus):
    # "omega" in LENGTHS_CORPUS: N = 5 and df = 4, so idf = ln(1 + 1.5 / 4.5) = ln(4/3); the average length is
    # 22/5 = 4.4 terms. The 8-term chunk (tf 1): 2.5 / (1 + 1.5 * (0.25 + 0.75 * 8 / 4.4)) = 0.73090 of the idf.
    # The 4-term chunk (tf 3): 3 * 2.5 / (3 + 1.5 * (0.25 + 0.75 * 4 / 4.4)) = 1.70542 of it.
    retriever, ids = slides_corpus(make_corpus, *LENGTHS_CORPUS)
    scores = {ids.index(item.chunk.id): item.score for item in retriever.ranked("omega")}
    assert scores[4] == pytest.approx(math.log(4 / 3) * 2.5 / (1 + 1.5 * (0.25 + 0.75 * 8 / 4.4)), rel=1e-12)
    assert (scores[4], scores[2]) == pytest.approx((0.21027, 0.49062), abs=1e-5)


def test_a_chunk_s_length_counts_its_analyzed_words_so_stopwords_never_lengthen_it(make_corpus):
    # Both chunks are two analyzed words long, "omega alpha": "it is the ... of all" are stopwords.
    retriever, ids = slides_corpus(make_corpus, "omega alpha", "it is the omega of all alpha", "beta gamma")
    first, second = retriever.ranked("omega")
    assert (first.chunk.id, second.chunk.id) == (ids[0], ids[1])  # a tie keeps corpus order
    assert first.score == second.score


def test_a_rarer_term_weighs_more(make_corpus):
    retriever, ids = slides_corpus(make_corpus, *LENGTHS_CORPUS)
    ranked = retriever.ranked("omega theta")
    scores = {ids.index(item.chunk.id): item.score for item in ranked}
    # "theta iota" and "omega alpha" are both 2 terms long with one match: only the idf differs (df 2 vs 4 of 5).
    idf_theta, idf_omega = math.log(1 + 3.5 / 2.5), math.log(1 + 1.5 / 4.5)
    assert scores[3] / scores[0] == pytest.approx(idf_theta / idf_omega, rel=1e-12)
    assert [ids.index(item.chunk.id) for item in ranked] == [2, 3, 0, 1, 4]


def test_a_query_term_in_the_heading_or_title_adds_the_boost_once(make_corpus):
    plain = slide_record(1, "capital budgeting basics")
    in_heading = {**slide_record(2, "capital budgeting basics"), "heading": "Capital Budgeting"}
    heading_only = {**slide_record(3, "unrelated words"), "heading": "Capital Budgeting"}
    in_title = {**transcript_record(1, "capital budgeting basics"), "title": "Budgets and Capital"}
    retriever = LocalCorpusRetriever(make_corpus(slides=[plain, in_heading, heading_only], transcripts=[in_title]))

    scores = {item.chunk.id: item.score for item in retriever.ranked("capital budgeting")}
    boosted = pytest.approx(scores[plain["id"]] + TITLE_BOOST, rel=1e-12)
    assert scores[in_heading["id"]] == boosted  # both query terms are in the heading: the boost is added once
    assert scores[in_title["id"]] == boosted  # one query term in the title is enough
    assert heading_only["id"] not in scores  # the boost re-orders matches; it never makes one
    assert ids_of(retriever.search("capital budgeting")) == [in_heading["id"], in_title["id"], plain["id"]]


def test_heading_terms_are_analyzed_like_chunk_text(make_corpus):
    plain = slide_record(1, "the hurdle rate")
    plural = {**slide_record(2, "the hurdle rate"), "heading": "HURDLE RATES!"}
    retriever = LocalCorpusRetriever(make_corpus(slides=[plain, plural]))
    first, second = retriever.ranked("rates")
    assert (first.chunk.id, second.chunk.id) == (plural["id"], plain["id"])
    assert first.score - second.score == pytest.approx(TITLE_BOOST)


def test_plural_and_singular_words_match_each_other(make_corpus):
    retriever, ids = slides_corpus(make_corpus, "estimating betas for firms", "a single beta", "bus gas")
    assert {item.chunk.id for item in retriever.ranked("beta")} == {ids[0], ids[1]}
    assert {item.chunk.id for item in retriever.ranked("Betas")} == {ids[0], ids[1]}
    assert {item.chunk.id for item in retriever.ranked("firm")} == {ids[0]}
    assert retriever.ranked("bu") == []  # a three-letter word keeps its s


def test_equal_scores_keep_corpus_order_and_repeat_exactly(make_corpus):
    slides = [slide_record(i, "same words") for i in (1, 2)]
    transcripts = [transcript_record(i, "same words") for i in (1, 2)]
    retriever = LocalCorpusRetriever(make_corpus(slides=slides, transcripts=transcripts))
    expected = [record["id"] for record in [*slides, *transcripts]]  # the slide file, then the transcript file
    results = [retriever.search("words same", candidates=4, top_n=2) for _ in range(3)]
    assert all(result == results[0] for result in results)
    assert list(results[0].fused_ids) == expected
    assert ids_of(results[0]) == expected[:2]


# ---------------------------------------------------------------------------------------------------
# Chunks: the RetrievedChunk the live pipeline builds, normalized source kinds, skipped rows
# ---------------------------------------------------------------------------------------------------

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}  # for the fake Pinecone only
DOC_ID = "01-Accounting-101/postclass/session2Atest.md"
IMAGE_DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"
PNG_THREE, PNG_FOUR = "session2Atest.pdf-0003-01.png", "session2Atest.pdf-0004-01.png"
SERVED_THREE, SERVED_FOUR = f"{IMAGE_DIR}/{PNG_THREE}", f"{IMAGE_DIR}/{PNG_FOUR}"
DEFAULT_CACHE = Path(".ragbot-cache") / "image-descriptions.jsonl"  # under the corpus root


def with_slide_images(root: Path) -> Path:
    """Add two slide PNGs (pages 3 and 4 of DOC_ID) and their manifest row to the corpus at ``root``."""
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="test",
        image_dir=IMAGE_DIR,
        pngs={PNG_THREE: b"PNG slide three", PNG_FOUR: b"PNG slide four"},
    )
    return root


def describe(cache_path: Path, png: bytes, description: str, model: str = DEFAULT_ANSWER_MODEL) -> None:
    DescriptionCache(cache_path, model).put(hashlib.sha256(png).hexdigest(), description)


def test_source_kinds_are_normalized_to_the_glossary():
    assert SOURCE_KIND_TO_GLOSSARY == {"slides": "slide", "transcript": "transcript", "image": "image"}


def test_slides_and_transcript_rows_become_slide_and_transcript_chunks(make_corpus):
    slide = slide_record(1, "alpha")
    transcript = transcript_record(1, "beta", courses=["valuation", "corporate-finance"])
    retriever = LocalCorpusRetriever(make_corpus(slides=[slide], transcripts=[transcript]))

    assert retriever.get(slide["id"]) == RetrievedChunk(
        id="01-Accounting-101/postclass/session1.md#0000",
        text="alpha",
        source_kind="slide",
        module="01-Accounting-101",
        source="01-Accounting-101/postclass/session1.md",
        doc_type="soln",
        file="session1.md",
        source_url="https://example.com/session1.pdf",
        page_start=1,
        page_end=2,
        heading="Heading 1",
    )
    assert retriever.get(transcript["id"]) == RetrievedChunk(
        id="transcripts/01_foundations_of_finance/vid1#0000",
        text="beta",
        source_kind="transcript",
        module="01_foundations_of_finance",
        source="transcripts/01_foundations_of_finance/vid1",
        doc_type="session",
        file="01_intro.md",
        source_url="https://example.com/watch?v=vid1",
        title="Session 1",
        video_id="vid1",
        channel="Example",
        duration="1m 0s",
        chunk_no=0,
        chunk_count=1,
        courses="valuation, corporate-finance",  # comma-joined, as Pinecone stores it
    )


def test_every_chunk_equals_what_the_live_pipeline_builds_from_pinecone(make_corpus, fake_pinecone, tmp_path):
    """ingest() writes the corpus to the fake Pinecone. The live conversion of each stored document is exactly
    the chunk the local retriever returns for its id."""
    clients = fake_pinecone(index_exists=True)
    slides = [slide_record(1, "alpha"), {**slide_record(2, "beta"), "page_start": None, "session": "2"}]
    transcripts = [transcript_record(1, "gamma", courses=["valuation", "corporate-finance"])]
    root = with_slide_images(make_corpus(slides=slides, transcripts=transcripts))
    cache_path = tmp_path / "image-descriptions.jsonl"
    options = IngestOptions(
        settings=Settings.from_env(KEYS),
        sleep=NO_SLEEP,
        describe=lambda chunk_id, png: f"A chart on {chunk_id.rsplit('/', 1)[-1]}.",
        image_cache_path=cache_path,
    )
    ingest(root, options)

    stored = clients[0].store["course"]
    retriever = LocalCorpusRetriever(root, image_cache_path=cache_path)
    assert retriever.chunk_count() == len(stored) == 5  # 2 slides, 1 transcript, 2 slide images
    for chunk_id, document in stored.items():
        assert retriever.get(chunk_id) == _retrieved_chunk(SimpleNamespace(id=chunk_id, get=document.get))


def test_a_prepared_image_row_is_an_image_chunk(make_corpus):
    row = {
        "id": "assets/deck/slide-page0003.png",
        "text": "a waterfall chart",
        "source_kind": "image",
        "module": "05-Valuation-Online",
        "doc_type": "slides",
        "image_path": "assets/deck/slide-page0003.png",
        "page": 3,
    }
    retriever = LocalCorpusRetriever(make_corpus(slides=[row]))
    assert retriever.get(row["id"]) == RetrievedChunk(
        id=row["id"],
        text="a waterfall chart",
        source_kind="image",
        module="05-Valuation-Online",
        image_path=row["image_path"],
        source=row["id"],
        doc_type="slides",
        page=3,
    )


def test_rows_that_cannot_be_chunks_are_skipped_and_never_fail_the_load(tmp_path):
    good = slide_record(1, "alpha")
    rows = [
        good,
        {**slide_record(2, "alpha"), "source_kind": "video"},  # a kind with no glossary entry
        {key: value for key, value in slide_record(3, "alpha").items() if key != "source_kind"},
        {**slide_record(4, "alpha"), "source_kind": None},
        {**slide_record(5, "alpha"), "source_kind": ["slides"]},
        {key: value for key, value in slide_record(6, "alpha").items() if key != "text"},
        {**slide_record(7), "text": 42},  # text that is not a string
        {**slide_record(8, "alpha"), "id": "déjà-vu#0000"},  # an id that is not ASCII
        {**slide_record(9, "alpha"), "id": 9},
        {**slide_record(10, "alpha"), "module": {"raw": "01-Accounting-101"}},  # a module that is not text
        {key: value for key, value in slide_record(13, "alpha").items() if key != "id"},  # no id: ingest's KeyError
        good,  # a repeated id keeps its first row
    ]
    # An unpaired surrogate escape decodes to a string with no UTF-8 encoding: ingest cannot store it (it hashes
    # the text and the metadata) and no response could carry it, in the text or in any other field.
    unencodable = [{**slide_record(11), "text": "alpha \ud800"}, {**slide_record(12, "alpha"), "heading": "\udc00"}]
    lines = [json.dumps(row, ensure_ascii=False) for row in rows] + [json.dumps(row) for row in unencodable]
    lines += ["[1, 2, 3]", "not json", "", "   "]
    path = tmp_path / "corpus" / "prepared" / "chunks.jsonl"  # and no transcript file at all
    path.parent.mkdir(parents=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    retriever = LocalCorpusRetriever(tmp_path / "corpus")
    index = retriever.load()
    assert [chunk.id for chunk in index.chunks] == [good["id"]]
    assert index.skipped_rows == 15  # blank lines are not rows
    assert ids_of(retriever.search("alpha")) == [good["id"]]


def test_a_row_with_escaped_text_is_read_as_its_characters(make_corpus):
    row = slide_record(1, "Café “cost of capital” – \U0001f4c8")  # the emoji is escaped as a surrogate pair
    root = make_corpus(slides=[row])
    (root / "prepared" / "chunks.jsonl").write_text(json.dumps(row) + "\n", encoding="utf-8")  # every one escaped

    assert LocalCorpusRetriever(root).get(row["id"]).text == row["text"]


def test_bytes_that_are_not_utf8_do_not_fail_the_load(tmp_path):
    path = tmp_path / "corpus" / "prepared" / "chunks.jsonl"
    path.parent.mkdir(parents=True)
    row = json.dumps(slide_record(1, "alpha XbetaX")).encode("ascii").replace(b"X", b"\xff")
    path.write_bytes(row + b"\n")
    retriever = LocalCorpusRetriever(tmp_path / "corpus")
    assert ids_of(retriever.search("beta")) == [slide_record(1)["id"]]


def test_a_root_without_corpus_files_is_empty_and_every_search_returns_nothing(tmp_path):
    retriever = LocalCorpusRetriever(tmp_path / "nothing-here")
    assert retriever.chunk_count() == 0
    assert retriever.search("capital") == EMPTY
    assert retriever.source_kind_counts() == {"slide": 0, "transcript": 0, "image": 0}
    assert retriever.module_counts() == dict.fromkeys(MODULE_MAP, 0)


# ---------------------------------------------------------------------------------------------------
# Slide-image chunks: manifest + image-description cache
# ---------------------------------------------------------------------------------------------------


def test_described_slide_images_become_image_chunks_like_ingest_makes(make_corpus):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    describe(root / DEFAULT_CACHE, b"PNG slide three", "A bar chart of quarterly sales.")
    retriever = LocalCorpusRetriever(root)

    assert retriever.source_kind_counts() == {"slide": 1, "transcript": 0, "image": 1}  # page 4 is not described
    assert retriever.get(SERVED_THREE) == RetrievedChunk(
        id=SERVED_THREE,
        text="A bar chart of quarterly sales.",
        source_kind="image",
        module="01-Accounting-101",
        image_path=SERVED_THREE,
        source=DOC_ID,
        doc_type="test",
        page=3,
    )
    found = retriever.search("quarterly sales chart", session_filters={"source_kind": "image"})
    assert ids_of(found) == [SERVED_THREE]


def test_image_chunks_follow_the_text_chunks_in_corpus_order(make_corpus):
    slide, transcript = slide_record(1, "same words"), transcript_record(1, "same words")
    root = with_slide_images(make_corpus(slides=[slide], transcripts=[transcript]))
    describe(root / DEFAULT_CACHE, b"PNG slide three", "same words")
    result = LocalCorpusRetriever(root).search("same words")
    assert list(result.fused_ids) == [slide["id"], transcript["id"], SERVED_THREE]


def test_a_relative_image_cache_path_is_read_from_the_corpus_root(make_corpus, tmp_path, monkeypatch):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    custom = root / "custom" / "descriptions.jsonl"
    describe(custom, b"PNG slide four", "A pie chart.")
    monkeypatch.chdir(tmp_path)  # not the corpus root

    retriever = LocalCorpusRetriever(root, image_cache_path=Path("custom/descriptions.jsonl"))
    assert retriever.image_cache_path == custom.resolve()
    assert retriever.get(SERVED_FOUR).text == "A pie chart."
    assert LocalCorpusRetriever(root, image_cache_path=custom).load() is retriever.load()


def test_descriptions_are_read_for_the_description_model_only(make_corpus):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    describe(root / DEFAULT_CACHE, b"PNG slide three", "A bar chart.", model="another/vision-model")
    assert LocalCorpusRetriever(root).source_kind_counts()["image"] == 0
    assert LocalCorpusRetriever(root, description_model="another/vision-model").source_kind_counts()["image"] == 1


def test_an_image_whose_description_is_not_text_is_left_out(make_corpus):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    cache_path = root / DEFAULT_CACHE
    describe(cache_path, b"PNG slide four", "A pie chart.")
    entry = {
        "sha256": hashlib.sha256(b"PNG slide three").hexdigest(),
        "model": DEFAULT_ANSWER_MODEL,
        "prompt_version": PROMPT_VERSION,
        "description": 42,
    }
    with cache_path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry) + "\n")
    retriever = LocalCorpusRetriever(root)
    assert [chunk.id for chunk in retriever.load().chunks if chunk.source_kind == "image"] == [SERVED_FOUR]


def test_without_a_description_cache_no_slide_image_is_read(make_corpus, monkeypatch):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))

    def forbidden(*args):
        raise AssertionError("with nothing cached, no PNG may be discovered or hashed")

    monkeypatch.setattr(local, "discover_slide_images", forbidden)
    assert LocalCorpusRetriever(root).source_kind_counts() == {"slide": 1, "transcript": 0, "image": 0}
    (root / DEFAULT_CACHE).parent.mkdir(parents=True)
    (root / DEFAULT_CACHE).touch()  # an empty cache: the same
    clear_index_cache()
    assert LocalCorpusRetriever(root).source_kind_counts() == {"slide": 1, "transcript": 0, "image": 0}


@pytest.mark.parametrize("broken", ["image_dir", "cache_entry"])
def test_an_unreadable_manifest_or_cache_skips_image_chunks_but_keeps_the_text(make_corpus, capfire, broken):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    cache_path = root / DEFAULT_CACHE
    describe(cache_path, b"PNG slide three", "A bar chart.")
    if broken == "image_dir":  # the manifest names a folder that is not on disk
        shutil.rmtree(root / IMAGE_DIR)
    else:  # an entry for this model and prompt without its sha256
        entry = {"model": DEFAULT_ANSWER_MODEL, "prompt_version": PROMPT_VERSION, "description": "x"}
        with cache_path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")

    retriever = LocalCorpusRetriever(root)
    assert retriever.source_kind_counts() == {"slide": 1, "transcript": 0, "image": 0}
    assert ids_of(retriever.search("alpha")) == [slide_record(1)["id"]]
    messages = [span["attributes"].get("logfire.msg", "") for span in capfire.exporter.exported_spans_as_dict()]
    assert any(message.startswith("Slide image chunks skipped") for message in messages)


# ---------------------------------------------------------------------------------------------------
# Filters: module (slug, raw name, sequence), source_kind, doc_types, other keys
# ---------------------------------------------------------------------------------------------------

FILTER_SLIDES = [
    slide_record(1, "capital budgeting basics"),  # accounting (01-Accounting-101), doc_type soln
    {
        **slide_record(2, "capital for a young firm"),
        "id": "05-Valuation-Online/slides/session4.md#0001",
        "module": "05-Valuation-Online",
        "doc_type": "slides",
    },
    {
        **slide_record(3, "capital in an unlisted deck"),
        "id": "Unlisted/slides/deck.md#0000",
        "module": "Unlisted",
        "doc_type": "slides",
    },
]
FILTER_TRANSCRIPTS = [
    transcript_record(1, "capital markets overview"),  # foundations-of-finance, doc_type session
    {
        **transcript_record(2, "working capital accounts"),
        "id": "transcripts/02_accounting/vid2#0000",
        "module": "02_accounting",
    },
]
ACCOUNTING_SLIDE, VALUATION_SLIDE, UNLISTED_SLIDE = (record["id"] for record in FILTER_SLIDES)
FOUNDATIONS_TRANSCRIPT, ACCOUNTING_TRANSCRIPT = (record["id"] for record in FILTER_TRANSCRIPTS)
EVERY_ID = {ACCOUNTING_SLIDE, VALUATION_SLIDE, UNLISTED_SLIDE, FOUNDATIONS_TRANSCRIPT, ACCOUNTING_TRANSCRIPT}


@pytest.fixture
def courses(make_corpus) -> LocalCorpusRetriever:
    """Five chunks that all mention "capital", across three known modules and one MODULE_MAP does not list."""
    return LocalCorpusRetriever(make_corpus(slides=FILTER_SLIDES, transcripts=FILTER_TRANSCRIPTS))


def found(retriever: LocalCorpusRetriever, **filters) -> set[str]:
    return set(ids_of(retriever.search("capital", **filters)))


@pytest.mark.parametrize(
    ("module", "expected"),
    [
        ("accounting", {ACCOUNTING_SLIDE, ACCOUNTING_TRANSCRIPT}),  # a canonical slug: every raw module it maps
        ("01-Accounting-101", {ACCOUNTING_SLIDE}),  # one raw module name
        (("01-Accounting-101", "01_foundations_of_finance"), {ACCOUNTING_SLIDE, FOUNDATIONS_TRANSCRIPT}),
        (["valuation-online", "02_accounting"], {VALUATION_SLIDE, ACCOUNTING_TRANSCRIPT}),  # a slug among raws
        (MODULE_MAP["accounting"], {ACCOUNTING_SLIDE, ACCOUNTING_TRANSCRIPT}),  # what filters.session_filters builds
        ("Unlisted", {UNLISTED_SLIDE}),  # a raw name MODULE_MAP does not list still matches exactly
        ("no-such-module", set()),
        ((), set()),
    ],
)
def test_module_filter_takes_a_slug_a_raw_module_or_a_sequence(courses, module, expected):
    assert found(courses, session_filters={"module": module}) == expected


def test_an_unknown_module_is_an_empty_result_not_an_error(courses):
    assert courses.search("capital", session_filters={"module": "no-such-module"}) == EMPTY


@pytest.mark.parametrize(
    ("source_kind", "expected"),
    [
        ("slide", {ACCOUNTING_SLIDE, VALUATION_SLIDE, UNLISTED_SLIDE}),
        ("transcript", {FOUNDATIONS_TRANSCRIPT, ACCOUNTING_TRANSCRIPT}),
        (["slide", "transcript"], EVERY_ID),
        ("image", set()),
        ("slides", set()),  # the prepared kind is not a chunk kind
    ],
)
def test_source_kind_filter_is_exact_on_the_normalized_kind(courses, source_kind, expected):
    assert found(courses, session_filters={"source_kind": source_kind}) == expected


@pytest.mark.parametrize(
    ("doc_types", "expected"),
    [
        (None, EVERY_ID),
        (["session"], {FOUNDATIONS_TRANSCRIPT, ACCOUNTING_TRANSCRIPT}),
        (("soln", "slides"), {ACCOUNTING_SLIDE, VALUATION_SLIDE, UNLISTED_SLIDE}),
        ("soln", {ACCOUNTING_SLIDE}),  # one doc type as a string
        ((), set()),
        (("annual-report",), set()),
    ],
)
def test_doc_types_is_an_allowlist(courses, doc_types, expected):
    assert found(courses, doc_types=doc_types) == expected


def test_filters_combine_and_accept_what_filters_session_filters_builds(courses):
    assert found(courses, session_filters=session_filters(module="accounting")) == {
        ACCOUNTING_SLIDE,
        ACCOUNTING_TRANSCRIPT,
    }
    both = session_filters(source_kind="transcript", module="accounting")
    assert found(courses, session_filters=both) == {ACCOUNTING_TRANSCRIPT}
    assert found(courses, session_filters=both, doc_types=["soln"]) == set()


def test_other_filter_keys_match_the_chunk_field_of_that_name(courses):
    assert found(courses, session_filters={"doc_type": "soln"}) == {ACCOUNTING_SLIDE}
    assert found(courses, session_filters={"channel": "Example"}) == {FOUNDATIONS_TRANSCRIPT, ACCOUNTING_TRANSCRIPT}
    assert found(courses, session_filters={"no_such_field": "x"}) == set()  # as in Pinecone: no chunk has the field
    assert found(courses, session_filters={"module": None}) == EVERY_ID  # None sets no condition
    assert found(courses, session_filters={"module": 5}) == set()  # a value that is not text matches nothing
    assert found(courses, session_filters={"module": ["accounting", 5]}) == {ACCOUNTING_SLIDE, ACCOUNTING_TRANSCRIPT}


def test_filters_never_change_a_chunk_s_score(courses):
    everything = {item.chunk.id: item.score for item in courses.ranked("capital account")}
    filtered = courses.ranked("capital account", session_filters={"module": "accounting"})
    assert {item.chunk.id: item.score for item in filtered} == {
        chunk_id: everything[chunk_id] for chunk_id in (ACCOUNTING_SLIDE, ACCOUNTING_TRANSCRIPT)
    }


def test_a_scoped_local_retriever_keeps_its_scope_over_the_caller_s_filter(courses):
    held = scoped(courses, {"module": "accounting"})
    result = held.search("capital", session_filters={"module": "valuation-online"})
    assert set(ids_of(result)) == {ACCOUNTING_SLIDE, ACCOUNTING_TRANSCRIPT}


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("valuation-online", ("05-Valuation-Online", "06_valuation_online")),  # a slug: its raw names, in order
        ("05-Valuation-Online", ("05-Valuation-Online",)),
        ("Unlisted", ("Unlisted",)),
        (["accounting", "01-Accounting-101", "Unlisted"], ("01-Accounting-101", "02_accounting", "Unlisted")),
        (("02_accounting", "accounting"), ("02_accounting", "01-Accounting-101")),  # first seen first, no repeats
        ((), ()),
        (5, ()),
        (["accounting", 5], ("01-Accounting-101", "02_accounting")),
    ],
)
def test_module_names_are_the_stored_module_names_a_module_filter_stands_for(value, expected):
    """The one reading of a module filter both backends share (SPEC 2.2)."""
    assert module_names(value) == expected


# ---------------------------------------------------------------------------------------------------
# Search results: fields, defaults, validation, empty queries
# ---------------------------------------------------------------------------------------------------


def test_search_result_fields(courses):
    ranked = courses.ranked("capital account")
    result = courses.search("capital account", candidates=4, top_n=2)
    assert result.backend == "local"
    assert result.dense_ids == ()  # no dense search offline
    assert result.fused_ids == tuple(item.chunk.id for item in ranked[:4])  # the best `candidates`, in rank order
    assert result.sparse_ids == result.fused_ids  # the BM25 ranking is the sparse ranking
    assert result.reranked_ids == result.fused_ids[:2] == tuple(ids_of(result))  # no reranker: BM25 order stands
    assert result.chunks == [item.chunk for item in ranked[:2]]


def test_search_defaults_are_the_settings_defaults(make_corpus):
    retriever, ids = slides_corpus(make_corpus, *(f"alpha {i}" for i in range(60)))
    result = retriever.search("alpha")
    assert (len(result.fused_ids), len(result.chunks)) == (DEFAULT_CANDIDATES, DEFAULT_TOP_N) == (50, 8)
    assert list(result.fused_ids) == ids[:50]  # all tie: corpus order


@pytest.mark.parametrize(
    ("candidates", "top_n"), [(0, 1), (5, 0), (-1, -1), (3, 4), (MAX_RERANK_DOCUMENTS + 1, DEFAULT_TOP_N)]
)
def test_a_search_deeper_than_every_retriever_serves_is_refused(courses, candidates, top_n):
    """Positive depths, top_n at most candidates, candidates at most what the live reranker takes in one request:
    the local retriever has no reranker, but refuses what the live one refuses."""
    with pytest.raises(ValueError):
        courses.search("capital", candidates=candidates, top_n=top_n)


def test_the_deepest_search_every_retriever_serves_is_served(make_corpus):
    retriever, ids = slides_corpus(make_corpus, *(f"alpha {i}" for i in range(MAX_RERANK_DOCUMENTS + 5)))

    result = retriever.search("alpha", candidates=MAX_RERANK_DOCUMENTS, top_n=MAX_RERANK_DOCUMENTS)

    assert list(result.fused_ids) == ids_of(result) == ids[:MAX_RERANK_DOCUMENTS]  # all tie: corpus order


@pytest.mark.parametrize("query", ["", "   \n\t", "What is it, and why?", "?!", "zzyzx"])
def test_a_query_without_known_terms_is_an_empty_result(courses, query):
    assert courses.search(query) == EMPTY


# ---------------------------------------------------------------------------------------------------
# Read-only helpers
# ---------------------------------------------------------------------------------------------------


def test_read_only_helpers(courses):
    assert courses.chunk_count() == 5
    assert courses.source_kind_counts() == {"slide": 3, "transcript": 2, "image": 0}
    counts = courses.module_counts()
    assert list(counts) == list(MODULE_MAP)
    # "Unlisted" is in no MODULE_MAP slug, so it is not counted.
    assert counts == {
        **dict.fromkeys(MODULE_MAP, 0),
        "accounting": 2,
        "valuation-online": 1,
        "foundations-of-finance": 1,
    }
    assert courses.get(VALUATION_SLIDE).module == "05-Valuation-Online"
    assert courses.get("no/such/chunk#0000") is None
    assert courses.ranked("capital", limit=2) == courses.ranked("capital")[:2]
    assert repr(courses).startswith("LocalCorpusRetriever(corpus_root=")


# ---------------------------------------------------------------------------------------------------
# Index cache and threads
# ---------------------------------------------------------------------------------------------------


def test_one_index_per_resolved_root_whatever_its_spelling(make_corpus, tmp_path, monkeypatch):
    root = make_corpus(slides=[slide_record(1, "alpha")])  # tmp_path / "corpus"
    monkeypatch.chdir(tmp_path)
    first = LocalCorpusRetriever(root).load()
    for spelling in (str(root), Path("corpus"), "corpus", root / "prepared" / ".."):
        assert LocalCorpusRetriever(spelling).load() is first
    assert load_index("corpus") is first
    other = make_corpus(slides=[slide_record(1, "alpha")], root=tmp_path / "other")
    assert LocalCorpusRetriever(other).load() is not first
    assert local._cached_index.cache_info().maxsize == 2


def test_without_descriptions_every_retriever_of_a_root_shares_one_index_whatever_its_description_model(
    make_corpus,
):
    root = with_slide_images(make_corpus(slides=[slide_record(1, "alpha")]))
    another_model = Settings(offline=True, answer_model="example/another-model")  # RAGBOT_ANSWER_MODEL set
    misses = local._cached_index.cache_info().misses

    shared = build_retriever(another_model, root).load()

    assert LocalCorpusRetriever(root).load() is shared  # no description cache: the model changes nothing
    assert local._cached_index.cache_info().misses == misses + 1  # one build, one cache slot
    describe(root / DEFAULT_CACHE, b"PNG slide three", "A bar chart.")
    clear_index_cache()
    with_images = LocalCorpusRetriever(root).load()
    without_images = build_retriever(another_model, root).load()  # nothing is described for its model
    assert with_images is not without_images
    assert (with_images.source_kind_counts["image"], without_images.source_kind_counts["image"]) == (1, 0)


def test_a_retriever_keeps_its_index_when_the_cache_moves_on(make_corpus, tmp_path):
    roots = [make_corpus(slides=[slide_record(1, "alpha")], root=tmp_path / name) for name in ("a", "b", "c")]
    retriever = LocalCorpusRetriever(roots[0])
    index = retriever.load()
    for root in roots[1:]:
        LocalCorpusRetriever(root).load()  # two more roots: the cache (maxsize 2) lets the first go
    assert retriever.load() is index
    assert LocalCorpusRetriever(roots[0]).load() is not index  # a new retriever builds it again


def test_clear_index_cache_makes_the_next_retriever_read_the_corpus_again(make_corpus):
    root = make_corpus(slides=[slide_record(1, "alpha")])
    before = LocalCorpusRetriever(root)
    assert before.chunk_count() == 1
    make_corpus(slides=[slide_record(1, "alpha"), slide_record(2, "beta")], root=root)
    assert LocalCorpusRetriever(root).chunk_count() == 1  # the corpus is read once per process
    clear_index_cache()
    assert LocalCorpusRetriever(root).chunk_count() == 2
    assert before.chunk_count() == 1  # a retriever that has loaded keeps its index


def test_concurrent_first_searches_build_the_index_once(make_corpus, monkeypatch):
    root = make_corpus(slides=[slide_record(1, "alpha beta"), slide_record(2, "beta")])
    builds: list[Path] = []
    real_build = local._build_index

    def slow_build(corpus_root, *args):
        builds.append(corpus_root)
        time.sleep(0.05)  # hold the first build open while the other threads arrive
        return real_build(corpus_root, *args)

    monkeypatch.setattr(local, "_build_index", slow_build)
    start = threading.Barrier(8)
    results: list[RetrievalResult] = []

    def search() -> None:
        retriever = LocalCorpusRetriever(root)
        start.wait()
        results.append(retriever.search("beta"))

    threads = [threading.Thread(target=search) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    assert len(builds) == 1
    assert len(results) == 8
    assert all(result == results[0] for result in results)
    assert ids_of(results[0]) == [slide_record(2)["id"], slide_record(1)["id"]]


def test_a_build_pauses_the_garbage_collector_and_always_restores_the_caller_s_setting(
    make_corpus, tmp_path, monkeypatch
):
    """``ragbot serve`` builds the index in its warm-up thread: a collector left off would stay off for the life
    of the server, so cyclic garbage would never be collected."""
    roots = [make_corpus(slides=[slide_record(1, "alpha")], root=tmp_path / name) for name in ("a", "b", "c")]
    seen: list[bool] = []

    class RecordingBuilder(local._Builder):
        def add(self, chunk):
            seen.append(gc.isenabled())
            return super().add(chunk)

    assert gc.isenabled()
    monkeypatch.setattr(local, "_Builder", RecordingBuilder)
    LocalCorpusRetriever(roots[0]).load()
    assert seen == [False]  # off while the build ran
    assert gc.isenabled()  # and back on after it

    class FailingBuilder(local._Builder):
        def add(self, chunk):
            raise OSError("disk read failed")

    monkeypatch.setattr(local, "_Builder", FailingBuilder)
    with pytest.raises(OSError, match="disk read failed"):
        LocalCorpusRetriever(roots[1]).load()
    assert gc.isenabled()  # back on after a build that failed

    monkeypatch.setattr(local, "_Builder", RecordingBuilder)
    gc.disable()
    try:
        LocalCorpusRetriever(roots[2]).load()
        assert not gc.isenabled()  # a caller that turned it off keeps it off
    finally:
        gc.enable()
    assert seen == [False, False]


# ---------------------------------------------------------------------------------------------------
# Logfire: one "retrieval" span per search
# ---------------------------------------------------------------------------------------------------


def test_each_search_is_one_retrieval_span_with_unscrubbed_chunk_ids(make_corpus, capfire):
    slides = [slide_record(1, "alpha beta"), slide_record(2, "beta")]
    retriever = LocalCorpusRetriever(make_corpus(slides=slides))
    result = retriever.search(
        "beta", session_filters={"module": "accounting"}, doc_types=["soln"], candidates=5, top_n=1
    )
    with logfire.span("probe", note="a Session transcript"):
        pass

    spans = {span["name"]: span for span in capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)}
    attributes = spans["retrieval"]["attributes"]
    assert (attributes["backend"], attributes["fetch_k"], attributes["top_n"]) == ("local", 5, 1)
    # Chunk ids hold "session", a default scrubbing pattern; the chunk-id attributes keep them whole.
    assert list(attributes["fused_ids"]) == list(result.fused_ids) == [slides[1]["id"], slides[0]["id"]]
    assert list(attributes["reranked_ids"]) == list(result.reranked_ids) == [slides[1]["id"]]
    assert all("session" in chunk_id for chunk_id in attributes["fused_ids"])
    assert (attributes["matched"], list(attributes["terms"])) == (2, ["beta"])
    assert attributes["filters"] == {"module": "accounting"}
    assert list(attributes["doc_types"]) == ["soln"]
    assert "Scrubbed" in spans["probe"]["attributes"]["note"]  # the production scrubbing policy is in force


# ---------------------------------------------------------------------------------------------------
# Real corpus (REPO_ROOT): loaded once for the module
# ---------------------------------------------------------------------------------------------------

REAL_TEXT_CHUNKS = {"slide": 4_499, "transcript": 6_004}

# Per canonical module: a query a student of that course would ask, and words one of which every top result shows
# in its text, heading or title.
MODULE_QUERIES: dict[str, tuple[str, tuple[str, ...]]] = {
    "accounting": ("balance sheet assets liabilities equity", ("balance sheet",)),
    "statistics": ("standard deviation variance", ("standard deviation", "variance")),
    "foundations-of-finance": ("time value of money present value discounting", ("present value", "time value")),
    "corporate-finance-online": ("hurdle rate cost of capital", ("hurdle rate", "cost of capital")),
    "valuation-online": ("terminal value stable growth", ("terminal value",)),
    "investment-philosophies": ("market efficiency", ("efficien",)),
    "corporate-life-cycle": ("corporate life cycle aging", ("life cycle",)),
    "corporate-finance-mba-2025": ("debt equity tradeoff tax benefit", ("debt",)),
    "corporate-finance-ug-2016": ("corporate governance", ("governance",)),
    "valuation-mba-2025": ("equity risk premium", ("risk premium",)),
    "valuation-ug-2025": ("terminal value growth rate", ("terminal value",)),
    "corporate-finance-exec-2016": ("beta regression relative risk", ("beta",)),
    "standalone-videos": ("stories and numbers narrative", ("stor", "narrative")),
}

# ARCHITECTURE §10: course lessons search teaching material only (ragbot/course/models.py gets the constant in M3).
LESSON_DOC_TYPES = ("slides", "session", "overview", "quiz-review", "tools-webcast", "in-practice-webcast", "other")


@pytest.fixture(scope="module")
def real_corpus() -> LocalCorpusRetriever:
    retriever = LocalCorpusRetriever(REPO_ROOT)
    retriever.load()
    return retriever


def test_real_corpus_indexes_every_prepared_text_chunk(real_corpus):
    counts = real_corpus.source_kind_counts()
    assert {kind: counts[kind] for kind in REAL_TEXT_CHUNKS} == REAL_TEXT_CHUNKS
    assert sum(REAL_TEXT_CHUNKS.values()) == 10_503
    assert real_corpus.load().skipped_rows == 0
    if not (REPO_ROOT / DEFAULT_CACHE).is_file():  # image chunks need the description cache (and the slide PNGs)
        assert counts["image"] == 0
    assert real_corpus.chunk_count() == 10_503 + counts["image"]
    module_counts = real_corpus.module_counts()
    assert all(module_counts[slug] > 0 for slug in MODULE_MAP)
    assert sum(module_counts.values()) == real_corpus.chunk_count()  # every chunk is in a known module


# Run in a fresh interpreter, so nothing is cached or warm: the first build of the two prepared files, timed as
# _build_index times it; then the baseline on the same host: decoding every row of those files and counting the
# words of its text, with the collector paused as the build pauses it (the faster of two runs); then a second build
# under tracemalloc for the memory it takes.
BUILD_PROBE = """
import gc, json, sys, time, tracemalloc
from collections import Counter
from ragbot import ingest
from ragbot.retrieval import local
root = local._resolved_root(sys.argv[1])
first = local._build_index(root, None)
lines = [line for name in ingest.CORPUS_FILES for line in (root / name).read_text("utf-8").splitlines() if line.strip()]

def baseline():
    gc.disable()
    started = time.perf_counter()
    for line in lines:
        Counter(json.loads(line)["text"].lower().split())
    seconds = time.perf_counter() - started
    gc.enable()
    return seconds

fastest = min(baseline(), baseline())
tracemalloc.start()
second = local._build_index(root, None)
peak = tracemalloc.get_traced_memory()[1]
chunks = [len(first.chunks), len(second.chunks)]
print(json.dumps({"chunks": chunks, "seconds": first.build_seconds, "baseline": fastest, "peak": peak}))
"""
# SPEC 1.5 budgets the build at < 1.0 s and < 80 MB. Memory is checked as stated: tracemalloc does not depend on
# the host. Time does, and on the project VPS the build sits at the budget (ragbot/retrieval/local.py docstring),
# so a fixed bound would either flake there or let a slowdown through. The build is held to the baseline timed on
# the same host instead: on the VPS it takes 1.9-2.4 times the baseline (median 2.1), so BUILD_BASELINE_RATIO fails
# a build that gets about 1.4 times slower, on any host. BUILD_SECONDS_LIMIT is a backstop for a host slow at both.
BUILD_BASELINE_RATIO = 3.0
BUILD_SECONDS_LIMIT = 2.5
BUILD_BYTES_LIMIT = 80_000_000


def test_a_cold_build_of_the_prepared_files_keeps_the_memory_budget_and_its_time_relative_to_the_host():
    env = {name: value for name, value in os.environ.items() if not name.startswith(("COVERAGE_", "COV_CORE_"))}
    completed = subprocess.run(
        [sys.executable, "-c", BUILD_PROBE, str(REPO_ROOT)],
        env={**env, "LOGFIRE_IGNORE_NO_CONFIG": "1"},  # no coverage tracing to slow it, no Logfire warning
        capture_output=True,
        text=True,
        timeout=120,
        check=True,
    )
    measured = json.loads(completed.stdout.splitlines()[-1])
    assert measured["chunks"] == [10_503, 10_503]
    assert measured["peak"] < BUILD_BYTES_LIMIT
    assert measured["seconds"] < BUILD_SECONDS_LIMIT
    assert measured["seconds"] < BUILD_BASELINE_RATIO * measured["baseline"], measured


def test_module_queries_cover_every_module():
    assert set(MODULE_QUERIES) == set(MODULE_MAP)


@pytest.mark.parametrize("slug", list(MODULE_MAP))
def test_each_module_filter_finds_on_topic_chunks_in_the_real_corpus(real_corpus, slug):
    query, words = MODULE_QUERIES[slug]
    result = real_corpus.search(query, session_filters={"module": slug}, top_n=5)
    assert len(result.chunks) >= 3
    assert all(real_corpus.get(chunk_id).module in MODULE_MAP[slug] for chunk_id in result.fused_ids)
    for chunk in result.chunks[:3]:
        shown = f"{chunk.heading} {chunk.title} {chunk.text}".lower()
        assert any(word in shown for word in words), (slug, chunk.id)


def test_lesson_doc_types_keep_annual_reports_out_of_real_results(real_corpus):
    query = "revenues operating income"
    assert any(chunk.doc_type == "annual-report" for chunk in real_corpus.search(query, top_n=50).chunks)
    lesson = real_corpus.search(query, doc_types=LESSON_DOC_TYPES, top_n=50)
    assert lesson.chunks
    assert all(chunk.doc_type in LESSON_DOC_TYPES for chunk in lesson.chunks)


def test_real_chunk_ids_resolve(real_corpus):
    chunk = real_corpus.get("05-Valuation-Online/slides/session4.md#0001")
    assert chunk is not None
    assert (chunk.source_kind, chunk.module, chunk.source) == (
        "slide",
        "05-Valuation-Online",
        "05-Valuation-Online/slides/session4.md",
    )


def test_warm_real_corpus_queries_are_fast(real_corpus):
    """Every query, unfiltered or filtered as course lessons search (module, doc_types, both), within M2's 200 ms;
    their median within SPEC 2.2's 40 ms. Each is timed as the best of three runs, so a scheduler hiccup is not
    a slow query."""
    timings = []
    for slug, (query, _) in MODULE_QUERIES.items():
        for filters in (None, {"module": slug}):
            for doc_types in (None, LESSON_DOC_TYPES):
                real_corpus.search(query, session_filters=filters, doc_types=doc_types)  # warm
                runs = []
                for _ in range(3):
                    started = time.perf_counter()
                    real_corpus.search(query, session_filters=filters, doc_types=doc_types)
                    runs.append(time.perf_counter() - started)
                timings.append(min(runs))
    assert len(timings) == 4 * len(MODULE_MAP)
    assert max(timings) < 0.2
    assert statistics.median(timings) < 0.04


# ===================================================================================================
# M2 wiring: the live retriever, build_retriever, and the zero-key offline pipeline
# ===================================================================================================

QUESTION = "What is survivor bias?"
WACC_QUESTION = "What is the weighted average cost of capital?"
BUILDING_BLOCKS_QUESTION = (
    "In Session 1 of the Foundations of Finance course, how many building blocks does Damodaran say you need?"
)
OUT_OF_CORPUS_QUESTION = "What adult dose of ibuprofen should I take for lower back pain?"  # golden set g19
NO_MATCH_QUESTION = "Xyzzy plugh frobozz?"  # no term of it occurs anywhere in the corpus
OFFLINE_TUTOR = "ragbot-offline-tutor"
TURN_FRAMES = ["phase", "phase", "phase", "answer", "sources", "a2ui", "phase", "a2ui", "done"]
TURN_PHASES = ["retrieving", "reranking", "generating", "composing_ui"]
NO_KEYS = {"pinecone": False, "lithosai": False, "vercel": False}


def spans_named(capfire, name: str) -> list[dict]:
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)  # lists come back as lists
    return [span for span in spans if span["name"] == name]


# ---------------------------------------------------------------------------------------------------
# PineconeRetriever: the live pipeline behind Retriever (Pinecone faked by tests/test_answer.py's world)
# ---------------------------------------------------------------------------------------------------


def test_pinecone_retriever_returns_the_reranked_chunks_and_every_id_of_the_pipeline(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [OTHER_SLIDE_TEXT, TRANSCRIPT_TEXT]  # the reranker promotes OTHER_SLIDE

    retriever = PineconeRetriever(live_settings())
    result = retriever.search(QUESTION, candidates=50, top_n=2)

    assert result.backend == "pinecone"
    assert result.dense_ids == (SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    assert result.sparse_ids == (TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    # RRF (k=60): TRANSCRIPT 1/62+1/61 > SLIDE 1/61+1/63 > OTHER_TRANSCRIPT 1/62 > OTHER_SLIDE 1/63.
    assert result.fused_ids == (TRANSCRIPT_ID, SLIDE_ID, OTHER_TRANSCRIPT_ID, OTHER_SLIDE_ID)
    assert result.reranked_ids == tuple(ids_of(result)) == (OTHER_SLIDE_ID, TRANSCRIPT_ID)
    assert [chunk.text for chunk in result.chunks] == [OTHER_SLIDE_TEXT, TRANSCRIPT_TEXT]
    assert len(result.scores) == 2 and result.scores[0] >= result.scores[1] > 0
    # The client comes from ragbot.answer.Pinecone, looked up at search time, and is reused across searches.
    assert world.pinecone_keys == ["pc-test"]
    assert [(search.namespace, search.top_k) for search in world.searches] == [("course", 50), ("course", 50)]
    assert (world.rerank_calls[0].query, world.rerank_calls[0].top_n) == (QUESTION, 2)
    assert world.llm_inits == []  # retrieval only: no LithosAI client

    # A second search on the same retriever reuses the cached Pinecone client instead of rebuilding it.
    retriever.search(QUESTION, candidates=50, top_n=2)
    assert world.pinecone_keys == ["pc-test"]


def test_pinecone_retriever_sends_what_the_live_ask_sends_and_returns_the_chunks_it_generates_from(world, tmp_path):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [OTHER_SLIDE_TEXT, TRANSCRIPT_TEXT]
    live = live_settings(candidates=20, top_n=3)
    filters = session_filters(module="statistics", source_kind="slide")

    trace = ask_with_metadata(QUESTION, filters, settings=live)
    # Use an empty corpus_root so an optional local assets/ symlink does not attach slide PNGs that raw ask lacks.
    result = PineconeRetriever(live, corpus_root=tmp_path).search(
        QUESTION, session_filters=filters, candidates=live.candidates, top_n=live.top_n
    )

    assert result.chunks == trace.answer.chunks
    sent = [
        (type(search.clause), search.clause.query, search.top_k, search.include_fields, search.filter)
        for search in world.searches
    ]
    assert len(sent) == 4
    # Dense and sparse run in parallel, so compare each pair keyed by clause type (order-independent).
    assert {item[0]: item for item in sent[2:]} == {item[0]: item for item in sent[:2]}
    assert sent[0][4] == metadata_filter(filters)
    assert vars(world.rerank_calls[1]) == vars(world.rerank_calls[0])


# World fields set before both calls, and the AskError subclass the live ask raises for them.
PARITY_FAILURES = [
    pytest.param({}, IndexNotReadyError, id="empty-namespace"),
    pytest.param(
        {"index_error": NotFoundError("No index named 'ragbot-course'", 404)}, IndexNotReadyError, id="no-index"
    ),
    pytest.param({"search_error": RateLimitError("too many requests", 429)}, AskError, id="search-rate-limit"),
    pytest.param(
        {"search_error": ForbiddenError("quota exceeded", 403, body={"error": {"code": "QUOTA_EXCEEDED"}})},
        AskError,
        id="search-forbidden",
    ),
    pytest.param({"search_error": UnauthorizedError("bad key", 401)}, AskError, id="search-unauthorized"),
    pytest.param(
        {"search_error": PineconeConnectionError("connection reset")}, ProviderUnavailableError, id="connection"
    ),
    pytest.param({"search_error": PineconeTimeoutError("timed out")}, ProviderUnavailableError, id="timeout"),
    pytest.param({"search_error": ServiceError("internal error", 503)}, ProviderUnavailableError, id="service"),
    pytest.param({"rerank_error": RateLimitError("too many requests", 429)}, RerankError, id="rerank-rate-limit"),
    pytest.param(
        {"rerank_error": ForbiddenError("not authorized", 403, body={"error": {"code": "FORBIDDEN"}})},
        RerankError,
        id="rerank-forbidden",
    ),
    pytest.param({"rerank_error": NotFoundError("no such model", 404)}, RerankError, id="rerank-not-found"),
    pytest.param({"rerank_error": UnauthorizedError("bad key", 401)}, RerankError, id="rerank-unauthorized"),
    pytest.param({"rerank_error": ApiError("server error", 500)}, RerankError, id="rerank-server-error"),
]


@pytest.mark.parametrize(("failure", "expected"), PARITY_FAILURES)
def test_pinecone_retriever_raises_exactly_what_the_live_ask_raises(world, failure, expected):
    if "rerank_error" in failure:
        slide_and_transcript_index(world)  # the reranker runs only when the search found candidates
    for name, value in failure.items():
        setattr(world, name, value)

    with pytest.raises(AskError) as by_ask:
        ask_with_metadata(QUESTION, settings=live_settings())
    with pytest.raises(AskError) as by_retriever:
        PineconeRetriever(live_settings()).search(QUESTION)

    assert type(by_retriever.value) is type(by_ask.value) is expected
    assert str(by_retriever.value) == str(by_ask.value)
    assert world.llm_calls == []


def test_a_filter_that_matches_nothing_in_a_filled_namespace_is_an_empty_result_without_a_rerank(world):
    world.namespace_vectors = 1200  # the index has Chunks; this filter just matches none

    result = PineconeRetriever(live_settings()).search(QUESTION, session_filters={"module": "no-such-module"})

    assert result == RetrievalResult(chunks=[], backend="pinecone")
    assert world.rerank_calls == []


def test_doc_types_add_a_doc_type_allowlist_anded_with_the_session_filters(world):
    slide_and_transcript_index(world)
    filters = session_filters(module="statistics", source_kind="slide")

    PineconeRetriever(live_settings()).search(QUESTION, session_filters=filters, doc_types=LESSON_DOC_TYPES)

    expected = {"$and": [*metadata_filter(filters)["$and"], {"doc_type": {"$in": list(LESSON_DOC_TYPES)}}]}
    assert [search.filter for search in world.searches] == [expected, expected]


@pytest.mark.parametrize(
    ("filters", "doc_types", "expected"),
    [
        (None, None, None),
        ({}, None, None),
        ({"source_kind": "slide"}, None, {"source_kind": {"$eq": "slide"}}),
        ({"module": None, "source_kind": "slide"}, None, {"source_kind": {"$eq": "slide"}}),  # None: no condition
        (None, ["slides"], {"doc_type": {"$in": ["slides"]}}),
        (None, "slides", {"doc_type": {"$in": ["slides"]}}),  # one string is one doc type
        ({"module": "05-Valuation-Online"}, None, {"module": {"$eq": "05-Valuation-Online"}}),  # as ask sends it
        # Pinecone stores raw module names only: a canonical slug is sent as the names it stands for.
        ({"module": "valuation-online"}, None, {"module": {"$in": ["05-Valuation-Online", "06_valuation_online"]}}),
        (
            {"module": ["accounting", "Unlisted"]},
            None,
            {"module": {"$in": ["01-Accounting-101", "02_accounting", "Unlisted"]}},
        ),
        (
            {"module": "valuation-online", "source_kind": None},  # SPEC 5.2's CourseTurnRequest example
            None,
            {"module": {"$in": ["05-Valuation-Online", "06_valuation_online"]}},
        ),
        (
            {"module": ("05-Valuation-Online", "06_valuation_online")},
            ("session",),
            {
                "$and": [
                    {"module": {"$in": ["05-Valuation-Online", "06_valuation_online"]}},
                    {"doc_type": {"$in": ["session"]}},
                ]
            },
        ),
    ],
)
def test_search_filter_renders_session_filters_like_ask_and_doc_types_as_an_in_clause(filters, doc_types, expected):
    assert search_filter(filters, doc_types) == expected


def test_without_doc_types_the_filter_is_the_one_the_live_ask_sends():
    for filters in (None, {"source_kind": "slide"}, session_filters(module="statistics", source_kind="slide")):
        assert search_filter(filters) == metadata_filter(filters)


def pinecone_keeps(rendered: dict | None, chunk: RetrievedChunk) -> bool:
    """Whether a Pinecone metadata filter keeps a stored chunk: the $eq, $in and $and that search_filter sends."""
    if rendered is None:
        return True
    if "$and" in rendered:
        return all(pinecone_keeps(clause, chunk) for clause in rendered["$and"])
    [(name, condition)] = rendered.items()
    [(operator, operand)] = condition.items()
    return getattr(chunk, name) == operand if operator == "$eq" else getattr(chunk, name) in operand


@pytest.mark.parametrize(
    "filters",
    [
        {"module": "valuation-online"},
        {"module": "05-Valuation-Online"},
        {"module": ["accounting", "01_foundations_of_finance"]},  # a slug among raw names
        {"module": "valuation-online", "source_kind": None},
        {"module": "accounting", "source_kind": "transcript"},
        {"module": "Unlisted"},
        {"module": "no-such-module"},
        {"source_kind": ["slide", "transcript"]},
    ],
)
@pytest.mark.parametrize("doc_types", [None, ("slides", "session")])
def test_both_backends_select_the_same_chunks_for_the_same_filters(courses, filters, doc_types):
    rendered = search_filter(filters, doc_types)
    in_pinecone = {chunk.id for chunk in courses.load().chunks if pinecone_keeps(rendered, chunk)}
    assert found(courses, session_filters=filters, doc_types=doc_types) == in_pinecone


def test_a_canonical_module_slug_reaches_pinecone_as_its_stored_module_names(world):
    slide_and_transcript_index(world)

    result = PineconeRetriever(live_settings()).search(
        QUESTION, session_filters={"module": "valuation-online", "source_kind": None}
    )

    expected = {"module": {"$in": ["05-Valuation-Online", "06_valuation_online"]}}
    assert [search.filter for search in world.searches] == [expected, expected]
    assert set(ids_of(result)) == {SLIDE_ID, TRANSCRIPT_ID}


def test_an_empty_doc_type_allowlist_allows_nothing_and_builds_no_client(world):
    slide_and_transcript_index(world)

    result = PineconeRetriever(live_settings()).search(QUESTION, doc_types=())

    assert result == RetrievalResult(chunks=[], backend="pinecone")
    assert world.pinecone_keys == []
    assert world.searches == []


def test_a_search_without_the_pinecone_key_names_it_before_any_client_is_built(world):
    with pytest.raises(MissingKeyError, match="PINECONE_API_KEY"):
        PineconeRetriever(replace(live_settings(), pinecone_api_key=None)).search(QUESTION)
    assert world.pinecone_keys == []


def test_pinecone_retrieval_needs_no_lithosai_key(world):
    slide_and_transcript_index(world)

    result = PineconeRetriever(replace(live_settings(), lithosai_api_key=None)).search(QUESTION)

    assert set(ids_of(result)) == {SLIDE_ID, TRANSCRIPT_ID}


@pytest.mark.parametrize(("candidates", "top_n"), [(0, 1), (5, 0), (3, 4), (MAX_RERANK_DOCUMENTS + 1, DEFAULT_TOP_N)])
def test_pinecone_retriever_rejects_the_depths_local_rejects_with_the_same_message(
    world, real_corpus, candidates, top_n
):
    with pytest.raises(ValueError) as by_local:
        real_corpus.search(QUESTION, candidates=candidates, top_n=top_n)
    with pytest.raises(ValueError) as by_pinecone:
        PineconeRetriever(live_settings()).search(QUESTION, candidates=candidates, top_n=top_n)

    assert str(by_pinecone.value) == str(by_local.value)
    assert world.pinecone_keys == []


def test_pinecone_retriever_rejects_more_candidates_than_the_reranker_takes(world):
    with pytest.raises(ValueError, match=f"cannot exceed {MAX_RERANK_DOCUMENTS}"):
        PineconeRetriever(live_settings()).search(QUESTION, candidates=MAX_RERANK_DOCUMENTS + 1, top_n=8)
    assert world.pinecone_keys == []


def test_pinecone_retriever_spans_name_the_backend_and_the_live_ask_spans_are_unchanged(world, capfire):
    slide_and_transcript_index(world)

    PineconeRetriever(live_settings()).search(QUESTION)
    ask(QUESTION, settings=live_settings())

    by_retriever, by_ask = spans_named(capfire, "retrieval")
    assert by_retriever["attributes"]["backend"] == "pinecone"
    assert "backend" not in by_ask["attributes"]
    for name in ("dense_ids", "sparse_ids", "fused_ids", "namespace", "fetch_k"):
        assert by_retriever["attributes"][name] == by_ask["attributes"][name], name
    rerank_by_retriever, rerank_by_ask = spans_named(capfire, "rerank")
    for name in ("input_ids", "top_n", "reranked_ids"):
        assert rerank_by_retriever["attributes"][name] == rerank_by_ask["attributes"][name], name
    assert SLIDE_ID in by_retriever["attributes"]["fused_ids"]  # its "Session" survives the production scrubbing


# ---------------------------------------------------------------------------------------------------
# build_retriever: the run mode picks the backend
# ---------------------------------------------------------------------------------------------------


def test_build_retriever_offline_is_the_local_corpus_under_corpus_root_and_reads_no_file(tmp_path):
    offline = Settings(offline=True, answer_model="example/other-model")

    retriever = build_retriever(offline, tmp_path / "not-built-yet")

    assert isinstance(retriever, LocalCorpusRetriever)
    assert retriever.corpus_root == LocalCorpusRetriever(tmp_path / "not-built-yet").corpus_root
    assert retriever.description_model == "example/other-model"  # the model ingest describes slide images with
    assert build_retriever(Settings(offline=True)).corpus_root == LocalCorpusRetriever(REPO_ROOT).corpus_root


def test_build_retriever_live_is_pinecone_with_the_same_settings(tmp_path):
    live = Settings(pinecone_api_key="pc-test", lithosai_api_key="li-test")

    retriever = build_retriever(live, tmp_path / "never-read")

    assert isinstance(retriever, PineconeRetriever)
    assert retriever.settings is live


# ---------------------------------------------------------------------------------------------------
# Offline pipeline on the real corpus: RAGBOT_OFFLINE=1, no key, no live client
# ---------------------------------------------------------------------------------------------------


@dataclass
class RecordingRetriever:
    """A Retriever serving fixed chunks (the first ``top_n``) and recording each search."""

    chunks: tuple[RetrievedChunk, ...] = ()
    backend: str = "recording"
    calls: list = field(default_factory=list)

    def search(
        self, query, *, session_filters=None, doc_types=None, candidates=DEFAULT_CANDIDATES, top_n=DEFAULT_TOP_N
    ) -> RetrievalResult:
        self.calls.append(
            SimpleNamespace(
                query=query, session_filters=session_filters, doc_types=doc_types, candidates=candidates, top_n=top_n
            )
        )
        chunks = list(self.chunks[:top_n])
        ids = tuple(chunk.id for chunk in chunks)
        return RetrievalResult(chunks=chunks, fused_ids=ids, reranked_ids=ids, backend=self.backend)


@pytest.fixture
def offline_env(monkeypatch) -> list:
    """RAGBOT_OFFLINE=1 (conftest clears it and both keys), no .env file, and every live client forbidden.
    Returns the record of forbidden constructions, which must stay empty."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    for loader in ("ragbot.cli.load_env_file", "ragbot.server.load_env_file"):
        monkeypatch.setattr(loader, lambda *args, **kwargs: None)
    built: list = []

    def forbidden(*args, **kwargs):
        built.append(args)
        raise AssertionError("a live client was built in offline mode")

    for target in (
        "ragbot.answer.Pinecone",
        "ragbot.llm.OpenAI",
        "ragbot.llm.lithosai_client",
        "ragbot.ai.provider.OpenAICompatibleProvider",
        "ragbot.ai.provider.VercelProvider",
    ):
        monkeypatch.setattr(target, forbidden)
    return built


def test_offline_ask_runs_the_live_phases_on_the_retriever_with_the_settings_depths_and_filters(real_corpus):
    chunks = tuple(real_corpus.search(WACC_QUESTION).chunks)
    retriever = RecordingRetriever(chunks)
    offline = Settings(offline=True, candidates=30, top_n=5)
    filters = session_filters(module="corporate-finance-online")
    history = (Turn(question="What is a hurdle rate?", answer="The minimum acceptable return on an investment."),)
    phases: list[str] = []

    trace = ask_with_metadata(
        WACC_QUESTION, filters, settings=offline, history=history, on_phase=phases.append, retriever=retriever
    )

    assert phases == ["retrieving", "reranking", "generating"]
    first = retriever.calls[0]  # later calls, if any, are the tutor's own lookups
    assert (first.query, first.session_filters, first.doc_types, first.candidates, first.top_n) == (
        retrieval_query(WACC_QUESTION, history),
        filters,
        None,
        30,
        5,
    )
    assert trace.search_query == first.query
    assert trace.answer.chunks == list(chunks[:5])
    assert trace.answer.text != REFUSAL
    assert trace.used_indices
    assert trace.answer.model == OFFLINE_TUTOR  # the model that answered, not settings.answer_model
    assert trace.answer.images == supporting_images(trace.answer.chunks, trace.used_indices)


DEBT_RATIO_QUESTION = "How does the cost of capital change as the debt ratio rises?"
DEBT_RATIO_CHART = (
    "A line chart: the cost of capital falls as the debt ratio rises, reaches its minimum near 40 percent debt, "
    "then climbs as default risk grows."
)
TAX_BENEFIT_SLIDE = RetrievedChunk(
    id="05-Valuation-Online/slides/session9.md#0002",
    text="Debt brings a tax benefit, and too much debt brings expected bankruptcy costs.",
    source_kind="slide",
    module="05-Valuation-Online",
    source="05-Valuation-Online/slides/session9.md",
    doc_type="slides",
)
DEBT_RATIO_IMAGE = RetrievedChunk(
    id=SERVED_THREE,
    text=DEBT_RATIO_CHART,
    source_kind="image",
    module="01-Accounting-101",
    image_path=SERVED_THREE,
    source=DOC_ID,
    doc_type="slides",
    page=3,
)


def test_offline_ask_returns_the_slide_images_the_answer_used():
    chunks = (TAX_BENEFIT_SLIDE, DEBT_RATIO_IMAGE)

    trace = ask_with_metadata(
        DEBT_RATIO_QUESTION, settings=Settings(offline=True), retriever=RecordingRetriever(chunks)
    )

    assert 2 in trace.used_indices  # the offline tutor relied on the chart's description
    assert trace.answer.images == [ImageRef(id=SERVED_THREE, served_path=SERVED_THREE)]


def lookup_then_answer(tool_replies: list[str] | None = None) -> FunctionModel:
    """A tutor model that first asks fetch_additional_excerpts for "terminal value" in valuation-online, then
    answers from excerpt 1. ``tool_replies``, when given, collects what the tool replied."""

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        if not any(isinstance(message, ModelResponse) for message in messages):
            lookup = {"query": "terminal value", "module": "valuation-online"}
            return ModelResponse(parts=[ToolCallPart(agents.FETCH_TOOL_NAME, lookup)])
        if tool_replies is not None:
            tool_replies.extend(str(part.content) for part in messages[-1].parts if isinstance(part, ToolReturnPart))
        output = {"answer_markdown": "A grounded answer.", "used_excerpt_numbers": [1], "is_refusal": False}
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, output)])

    return FunctionModel(respond, model_name="lookup-then-answer")


def test_offline_ask_serves_the_tutor_s_lookups_from_its_retriever_held_to_the_turn_s_filters(real_corpus, monkeypatch):
    retriever = RecordingRetriever(tuple(real_corpus.search(WACC_QUESTION).chunks))
    filters = session_filters(module="corporate-finance-online")
    monkeypatch.setattr("ragbot.ai.provider.build_model", lambda settings, *, role: lookup_then_answer())

    trace = ask_with_metadata(WACC_QUESTION, filters, settings=Settings(offline=True), retriever=retriever)

    first, lookup = retriever.calls  # the turn's search, then the tutor's lookup on the same retriever
    assert first.session_filters == filters
    assert lookup.query == "terminal value"
    assert lookup.session_filters == filters  # the turn's course, over the module the tutor asked for
    assert (trace.answer.text, trace.answer.model) == ("A grounded answer.", "lookup-then-answer")


@pytest.mark.parametrize(
    ("top_n", "delivered", "candidates", "fetched"),
    [
        (DEFAULT_TOP_N, 0, DEFAULT_CANDIDATES, DEFAULT_TOP_N + agents.MAX_EXTRA_EXCERPTS),  # the default depth
        (48, 0, 52, 52),  # past the default candidates: the lookup goes deeper instead of being refused
        (48, 3, 52, 52),  # delivered excerpts are known too, and the budget left shrinks by as many
        (MAX_RERANK_DOCUMENTS, 0, MAX_RERANK_DOCUMENTS, MAX_RERANK_DOCUMENTS),  # never past what a Retriever serves
    ],
)
def test_the_tutor_s_lookup_asks_for_a_depth_every_retriever_serves(top_n, delivered, candidates, fetched):
    turn_chunks = tuple(replace(TAX_BENEFIT_SLIDE, id=f"turn-{number}") for number in range(top_n))
    retriever = RecordingRetriever()
    deps = TutorDeps(
        settings=Settings(offline=True, candidates=MAX_RERANK_DOCUMENTS, top_n=top_n),
        retriever=retriever,
        chunks=turn_chunks,
    )

    agents.additional_excerpts(deps, "terminal value", delivered=[f"delivered-{number}" for number in range(delivered)])

    [lookup] = retriever.calls
    assert (lookup.candidates, lookup.top_n) == (candidates, fetched)
    check_depth(lookup.candidates, lookup.top_n)  # raises for a depth either backend would refuse


def test_offline_ask_with_top_n_past_the_default_candidates_still_serves_the_tutor_s_lookups(real_corpus, monkeypatch):
    tool_replies: list[str] = []
    monkeypatch.setattr("ragbot.ai.provider.build_model", lambda settings, *, role: lookup_then_answer(tool_replies))
    settings = Settings(offline=True, candidates=MAX_RERANK_DOCUMENTS, top_n=48)  # RAGBOT_TOP_N=48 is allowed

    trace = ask_with_metadata(WACC_QUESTION, settings=settings, retriever=real_corpus)

    assert len(trace.answer.chunks) == 48
    [reply] = tool_replies
    assert reply.startswith(f"{agents.MAX_EXTRA_EXCERPTS} supplementary excerpt(s) for 'terminal value'"), reply


def test_offline_ask_reports_retrieving_then_generating(real_corpus):
    phases: list[str] = []

    answer = ask(WACC_QUESTION, settings=Settings(offline=True), on_phase=phases.append, retriever=real_corpus)

    assert phases == ["retrieving", "generating"]
    assert answer.text != REFUSAL


def test_offline_ask_refuses_right_after_retrieving_when_nothing_matches(real_corpus, monkeypatch):
    monkeypatch.setattr("ragbot.answer.generate_with_agent", lambda *args, **kwargs: pytest.fail("generation ran"))
    phases: list[str] = []

    trace = ask_with_metadata(
        NO_MATCH_QUESTION, settings=Settings(offline=True), on_phase=phases.append, retriever=real_corpus
    )

    assert phases == ["retrieving"]
    assert trace == AnswerTrace(
        answer=Answer(text=REFUSAL, model=OFFLINE_TUTOR), used_indices=(), usage=Usage(), search_query=NO_MATCH_QUESTION
    )


def test_offline_ask_without_settings_or_retriever_reads_the_environment_and_searches_the_committed_corpus(
    real_corpus, offline_env
):
    trace = ask_with_metadata(WACC_QUESTION)  # RAGBOT_OFFLINE=1 and no key in the environment

    assert [chunk.id for chunk in trace.answer.chunks] == ids_of(real_corpus.search(WACC_QUESTION))
    assert trace.answer.model == OFFLINE_TUTOR
    assert offline_env == []


def test_offline_ask_span_names_the_backend_and_the_model_that_answered(real_corpus, capfire):
    ask_with_metadata(WACC_QUESTION, settings=Settings(offline=True), retriever=real_corpus)
    ask_with_metadata(NO_MATCH_QUESTION, settings=Settings(offline=True), retriever=RecordingRetriever())

    answered, refused = spans_named(capfire, "ask")
    assert (answered["attributes"]["backend"], answered["attributes"]["model"]) == ("local", OFFLINE_TUTOR)
    assert refused["attributes"]["backend"] == "recording"  # whatever backend served the search
    ask_id = answered["context"]["span_id"]
    assert spans_named(capfire, "retrieval")[0]["parent"]["span_id"] == ask_id
    [generation] = spans_named(capfire, "generation")
    assert generation["parent"]["span_id"] == ask_id


def test_offline_chat_stream_runs_a_full_turn_on_the_real_corpus_with_zero_keys(offline_env, real_corpus, capfire):
    client = TestClient(create_app())  # settings from the environment: offline, no key; corpus under REPO_ROOT
    health = client.get("/health").json()
    assert (health["mode"], health["keys_configured"]) == ("offline", NO_KEYS)

    response = client.post("/api/chat/stream", json={"question": WACC_QUESTION})

    assert response.status_code == 200
    frames = sse_frames(response.text)
    assert [name for name, _ in frames] == TURN_FRAMES
    assert [data["phase"] for name, data in frames if name == "phase"] == TURN_PHASES
    answer, sources = frames[3][1], frames[4][1]
    assert (answer["refusal"], answer["model"]) == (False, OFFLINE_TUTOR)
    assert answer["text"].strip()
    assert answer["used_indices"]
    assert [chunk["id"] for chunk in sources["chunks"]] == ids_of(real_corpus.search(WACC_QUESTION))
    sources_surface, widgets_surface = (data for name, data in frames if name == "a2ui")
    assert (sources_surface["surfaceId"], widgets_surface["surfaceId"]) == (SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID)
    validate_messages(sources_surface["messages"])
    validate_messages(widgets_surface["messages"])  # STRICT, against the basic and the custom catalog
    assert component_names(widgets_surface["messages"])
    [compose] = spans_named(capfire, "compose_widgets")
    assert compose["attributes"]["outcome"] == "composed"  # the widget agent's surface, not the fallback panel
    assert compose["attributes"]["model"] == "ragbot-offline-widget"  # the model that composed it
    assert frames[-1] == ("done", {})
    assert offline_env == []


def test_offline_out_of_corpus_question_streams_the_refusal_and_the_refusal_card(offline_env, real_corpus, capfire):
    client = TestClient(create_app())

    frames = sse_frames(client.post("/api/chat/stream", json={"question": OUT_OF_CORPUS_QUESTION}).text)

    assert [name for name, _ in frames] == TURN_FRAMES
    answer = frames[3][1]
    assert (answer["refusal"], answer["text"], answer["used_indices"]) == (True, REFUSAL, [])
    widgets_surface = frames[7][1]
    assert widgets_surface["surfaceId"] == WIDGETS_SURFACE_ID
    validate_messages(widgets_surface["messages"])
    [compose] = spans_named(capfire, "compose_widgets")
    assert compose["attributes"]["outcome"] == "refusal"
    assert offline_env == []


def test_offline_question_that_matches_nothing_refuses_right_after_retrieving(offline_env, real_corpus):
    client = TestClient(create_app())

    frames = sse_frames(client.post("/api/chat/stream", json={"question": NO_MATCH_QUESTION}).text)

    assert [name for name, _ in frames] == ["phase", "answer", "sources", "a2ui", "phase", "a2ui", "done"]
    assert [data["phase"] for name, data in frames if name == "phase"] == ["retrieving", "composing_ui"]
    assert (frames[1][1]["refusal"], frames[2][1]["chunks"]) == (True, [])
    validate_messages(frames[5][1]["messages"])
    assert offline_env == []


@pytest.mark.parametrize(
    "filters",
    [{"module": "valuation-online"}, {"module": "statistics", "source_kind": "transcript"}],
    ids=["module", "module-and-source-kind"],
)
def test_offline_filtered_chat_turn_returns_only_matching_sources(offline_env, real_corpus, filters):
    client = TestClient(create_app())

    response = client.post(
        "/api/chat/stream", json={"question": "What is the cost of capital?", "session_filters": filters}
    )

    frames = sse_frames(response.text)
    assert [name for name, _ in frames] == TURN_FRAMES
    chunks = frames[4][1]["chunks"]
    assert len(chunks) == DEFAULT_TOP_N
    assert {chunk["module"] for chunk in chunks} == {filters["module"]}  # the DTO names the canonical module
    if "source_kind" in filters:
        assert {chunk["source_kind"] for chunk in chunks} == {filters["source_kind"]}
    assert offline_env == []


def test_offline_ragbot_ask_prints_a_grounded_answer_with_zero_keys(offline_env, real_corpus, capsys):
    cli.main(["ask", BUILDING_BLOCKS_QUESTION])
    answered = capsys.readouterr().out
    cli.main(["ask", OUT_OF_CORPUS_QUESTION])
    refused = capsys.readouterr().out

    assert "six" in answered  # "...six building blocks that you need no matter what finance class you take"
    assert "building blocks" in answered
    assert REFUSAL not in answered
    assert refused.strip() == REFUSAL
    assert offline_env == []


def test_offline_ragbot_eval_runs_the_golden_set_with_zero_keys(offline_env, real_corpus, tmp_path, capsys):
    out = tmp_path / "summary.json"

    cli.main(["eval", "--golden", str(DEFAULT_GOLDEN_PATH), "--out", str(out)])

    summary = json.loads(out.read_text(encoding="utf-8"))
    assert summary["answer_model"] == OFFLINE_TUTOR  # the model the answers came from, not settings.answer_model
    assert (summary["item_count"], summary["answered"], summary["errors"]) == (20, 20, 0)
    assert (summary["in_corpus_count"], summary["cutoff"]) == (18, DEFAULT_TOP_N)
    assert summary["recall_at_cutoff"] >= 0.75  # BM25 over the committed corpus: 15 of 18 at M2
    assert summary["grounded_count"] == summary["graded_count"] == 20
    refused = {row["id"]: row["answer"] == REFUSAL for row in summary["items"] if row["out_of_corpus"]}
    assert refused == {"g19": True, "g20": True}
    printed = capsys.readouterr().out
    assert "questions: 20 answered: 20 errors: 0" in printed
    assert f"recall@{DEFAULT_TOP_N}: " in printed
    assert offline_env == []


def test_offline_ragbot_chat_answers_a_follow_up_with_zero_keys(offline_env, real_corpus, monkeypatch, capsys):
    lines = iter(["What is the equity risk premium?", "Why does it matter?", "quit"])
    monkeypatch.setattr("builtins.input", lambda prompt="": next(lines))
    asked = []
    real_ask = ask

    def recording_ask(question, **kwargs):
        answer = real_ask(question, **kwargs)
        asked.append((question, kwargs["history"], answer.text))
        return answer

    monkeypatch.setattr("ragbot.chat.ask", recording_ask)

    cli.main(["chat"])

    out = capsys.readouterr().out
    assert [question for question, _, _ in asked] == ["What is the equity risk premium?", "Why does it matter?"]
    assert asked[1][1] == (Turn(question=asked[0][0], answer=asked[0][2]),)  # the follow-up carries the first turn
    assert all(text != REFUSAL and text in out for _, _, text in asked)
    assert offline_env == []


def test_offline_ragbot_serve_builds_the_offline_app(offline_env, monkeypatch):
    calls: list = []
    monkeypatch.setattr(uvicorn, "run", lambda *args, **kwargs: calls.append((args, kwargs)))

    cli.main(["serve"])

    ((args, kwargs),) = calls
    health = TestClient(args[0]).get("/health").json()
    assert (health["mode"], health["keys_configured"]) == ("offline", NO_KEYS)
    assert kwargs == {"host": "127.0.0.1", "port": 8000}


def test_the_reload_factory_builds_the_offline_app_from_the_environment(offline_env):
    health = TestClient(server.app_from_env()).get("/health").json()  # what `ragbot serve --reload` runs

    assert (health["mode"], health["keys_configured"]) == ("offline", NO_KEYS)


# ---------------------------------------------------------------------------------------------------
# Offline app wiring: /health mode, explicit arguments first, index warm-up, corpus_root
# ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("settings", "mode"),
    [(Settings(offline=True), "offline"), (Settings(pinecone_api_key="pc-test", lithosai_api_key="li-test"), "live")],
    ids=["offline", "live"],
)
def test_health_reports_the_run_mode(tmp_path, settings, mode):
    assert TestClient(create_app(settings, tmp_path)).get("/health").json()["mode"] == mode


def test_offline_app_uses_an_explicit_pipeline_and_llm_factory_as_given(tmp_path, capfire):
    pipeline = FakePipeline(trace=answer_trace())
    llm = FakeLLM()  # replies with non-JSON, so the composer falls back to the excerpt panel
    client = TestClient(create_app(Settings(offline=True), tmp_path, pipeline=pipeline, llm_factory=lambda _: llm))

    frames = sse_frames(client.post("/api/chat/stream", json={"question": QUESTION}).text)

    assert [name for name, _ in frames] == TURN_FRAMES
    assert len(pipeline.calls) == 1
    assert pipeline.calls[0].settings.offline
    assert len(llm.calls) == 1
    [compose] = spans_named(capfire, "compose_widgets")
    assert compose["attributes"]["model"] == DEFAULT_ANSWER_MODEL  # the given client is asked for the answer model


def test_offline_app_composes_widgets_with_the_agent_and_builds_no_lithosai_client(tmp_path, monkeypatch):
    composed = []
    real_composition = agents.arun_widget_composition

    async def recording_composition(deps, **kwargs):
        composed.append(deps)
        return await real_composition(deps, **kwargs)

    monkeypatch.setattr(agents, "arun_widget_composition", recording_composition)
    monkeypatch.setattr("ragbot.llm.OpenAI", lambda *args, **kwargs: pytest.fail("OpenAI client was built"))
    monkeypatch.setattr(
        "ragbot.ai.provider.OpenAICompatibleProvider",
        lambda *args, **kwargs: pytest.fail("OpenAICompatibleProvider was built"),
    )
    monkeypatch.setattr(
        "ragbot.ai.provider.VercelProvider",
        lambda *args, **kwargs: pytest.fail("VercelProvider was built"),
    )
    offline = Settings(offline=True)
    client = TestClient(create_app(offline, tmp_path, pipeline=FakePipeline(trace=answer_trace())))

    frames = sse_frames(client.post("/api/chat/stream", json={"question": QUESTION}).text)

    assert [name for name, _ in frames] == TURN_FRAMES
    validate_messages(frames[7][1]["messages"])
    assert [deps.settings for deps in composed] == [offline]


def test_offline_app_warms_its_index_in_a_background_thread_without_delaying_startup(tmp_path, monkeypatch):
    started, release, finished = threading.Event(), threading.Event(), threading.Event()
    seen = []

    def slow_load(self):
        seen.append((self.corpus_root, threading.current_thread().name))
        started.set()
        release.wait(5)
        finished.set()

    monkeypatch.setattr(LocalCorpusRetriever, "load", slow_load)
    with TestClient(create_app(Settings(offline=True), tmp_path)) as client:  # `with` runs the lifespan
        assert started.wait(5)
        assert client.get("/health").json()["mode"] == "offline"  # served while the index is still building
        assert not finished.is_set()
        release.set()
        assert finished.wait(5)

    assert seen == [(LocalCorpusRetriever(tmp_path).corpus_root, "ragbot-index-warmup")]


@pytest.mark.parametrize(
    "settings, pipeline",
    [
        (Settings(pinecone_api_key="pc-test", lithosai_api_key="li-test"), None),
        (Settings(offline=True), FakePipeline(trace=answer_trace())),
    ],
    ids=["live", "offline-explicit-pipeline"],
)
def test_no_index_is_warmed_live_or_for_an_explicit_pipeline(tmp_path, monkeypatch, settings, pipeline):
    loads = []
    monkeypatch.setattr(LocalCorpusRetriever, "load", lambda self: loads.append(self))

    with TestClient(create_app(settings, tmp_path, pipeline=pipeline)) as client:
        client.get("/health")

    # A started warm-up thread is either still alive or has already recorded its load.
    assert not any(thread.name == "ragbot-index-warmup" for thread in threading.enumerate())
    assert loads == []


def test_a_failed_index_warm_up_is_logged_and_never_raised(tmp_path, monkeypatch, caplog):
    def broken_load(self):
        raise OSError("prepared/chunks.jsonl is unreadable")

    monkeypatch.setattr(LocalCorpusRetriever, "load", broken_load)
    with caplog.at_level(logging.ERROR, logger="ragbot.server"):
        server._warm_index(LocalCorpusRetriever(tmp_path))
        server._warm_index(PineconeRetriever(Settings()))  # nothing to warm: no client, no error

    assert "Warming the local corpus index failed" in caplog.text
    assert "unreadable" in caplog.text  # the traceback stays in the server log


def test_offline_app_answers_from_the_corpus_under_its_corpus_root(make_corpus, offline_env):
    slide = slide_record(
        1, "Survivor bias: the delisted companies drop out of the sample, so past returns look better."
    )
    client = TestClient(create_app(Settings(offline=True), make_corpus(slides=[slide])))

    frames = sse_frames(
        client.post("/api/chat/stream", json={"question": "Why does survivor bias make past returns look better?"}).text
    )

    assert [name for name, _ in frames] == TURN_FRAMES
    assert [chunk["id"] for chunk in frames[4][1]["chunks"]] == [slide["id"]]
    assert frames[3][1]["refusal"] is False
    assert offline_env == []


def test_offline_chat_stream_sends_the_slide_images_the_answer_used(make_corpus, offline_env):
    root = make_corpus(slides=[slide_record(1, TAX_BENEFIT_SLIDE.text)])
    add_slide_images(
        root,
        doc_id=DOC_ID,
        module="01-Accounting-101",
        doc_type="slides",
        image_dir=IMAGE_DIR,
        pngs={PNG_THREE: b"PNG slide three"},
    )
    describe(root / DEFAULT_CACHE, b"PNG slide three", DEBT_RATIO_CHART)
    client = TestClient(create_app(Settings(offline=True), root))

    frames = sse_frames(client.post("/api/chat/stream", json={"question": DEBT_RATIO_QUESTION}).text)

    assert [name for name, _ in frames] == TURN_FRAMES
    answer, sources = frames[3][1], frames[4][1]
    assert SERVED_THREE in [chunk["id"] for chunk in sources["chunks"]]
    assert answer["refusal"] is False
    assert [(image["id"], image["served_path"]) for image in sources["images"]] == [(SERVED_THREE, SERVED_THREE)]
    assert offline_env == []


def test_offline_ask_over_a_corpus_with_no_chunk_says_so_instead_of_refusing(tmp_path):
    phases: list[str] = []

    with pytest.raises(IndexNotReadyError, match="local corpus has no Chunks"):
        ask_with_metadata(
            QUESTION, settings=Settings(offline=True), on_phase=phases.append, retriever=LocalCorpusRetriever(tmp_path)
        )

    assert phases == ["retrieving"]


def test_offline_chat_over_a_corpus_with_no_chunk_streams_index_not_ready(tmp_path, offline_env):
    client = TestClient(create_app(Settings(offline=True), tmp_path))

    frames = sse_frames(client.post("/api/chat/stream", json={"question": QUESTION}).text)

    assert [name for name, _ in frames] == ["phase", "error", "done"]
    error = frames[1][1]
    assert (error["kind"], error["retryable"]) == ("index_not_ready", False)
    assert str(tmp_path) not in error["message"]  # no server path reaches the client
    assert offline_env == []
