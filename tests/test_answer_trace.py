"""ask_with_metadata(): the AnswerTrace, its phases, the excerpts the model used, Usage, the refusal path,
and how ask() keeps its own phases. Also the mapping of Pinecone metadata onto RetrievedChunk.

The Pinecone and LithosAI fakes, and the ``world`` fixture, are the ones tests/test_answer.py uses,
so the SDK request and response shapes stay the same.
"""

import asyncio

import pytest
from pinecone.models.documents.document import Document

from ragbot.ai.provider import ModelPool
from ragbot.answer import (
    REFUSAL,
    RETRIEVAL_FIELDS,
    RICH_RETRIEVAL_FIELDS,
    RetrievedChunk,
    Turn,
    Usage,
    _retrieved_chunk,
    aask_with_metadata,
    ask,
    ask_with_metadata,
)
from ragbot.observability import instrument_pydantic_ai
from tests.test_answer import (
    OTHER_SLIDE_ID,
    OTHER_SLIDE_TEXT,
    SLIDE_ID,
    SLIDE_TEXT,
    TRANSCRIPT_ID,
    TRANSCRIPT_TEXT,
    ranked,
    settings,
    slide_and_transcript_index,
    world,  # noqa: F401  (the fixture: fakes for Pinecone and LithosAI)
)


def spans_named(capfire, name: str) -> list[dict]:
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    return [span for span in spans if span["name"] == name]


# --- phases ----------------------------------------------------------------------------


def test_phases_are_retrieving_then_reranking_then_generating(world):
    slide_and_transcript_index(world)
    phases: list[str] = []

    ask_with_metadata("What is survivor bias?", settings=settings(), on_phase=phases.append)

    assert phases == ["retrieving", "reranking", "generating"]


def test_reranking_is_reported_before_the_reranker_runs_and_generating_after_it(world):
    slide_and_transcript_index(world)
    seen: list[tuple[str, int, int]] = []

    def on_phase(phase: str) -> None:
        seen.append((phase, len(world.rerank_calls), len(world.llm_calls)))

    ask_with_metadata("What is survivor bias?", settings=settings(), on_phase=on_phase)

    # (phase, reranker calls so far, LithosAI calls so far) when each phase was reported
    assert seen == [("retrieving", 0, 0), ("reranking", 0, 0), ("generating", 1, 0)]


def test_a_refusal_from_an_empty_candidate_list_stops_after_retrieving(world):
    world.dense = []
    world.sparse = []
    world.namespace_vectors = 1200
    phases: list[str] = []

    ask_with_metadata(
        "What is the capital of France?",
        session_filters={"module": "no-such-module"},
        settings=settings(),
        on_phase=phases.append,
    )

    assert phases == ["retrieving"]


def test_ask_reports_only_retrieving_and_generating_even_though_the_pipeline_reranks(world):
    slide_and_transcript_index(world)
    phases: list[str] = []

    answer = ask("What is survivor bias?", settings=settings(), on_phase=phases.append)

    assert phases == ["retrieving", "generating"]
    assert answer.text == world.llm_content


def test_ask_refusal_from_an_empty_candidate_list_reports_only_retrieving(world):
    world.dense = []
    world.sparse = []
    world.namespace_vectors = 1200
    phases: list[str] = []

    answer = ask("What is the capital of France?", settings=settings(), on_phase=phases.append)

    assert phases == ["retrieving"]
    assert answer.text == REFUSAL


def test_ask_and_ask_with_metadata_return_the_same_answer(world):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = [1]

    plain = ask("What is survivor bias?", settings=settings())
    trace = ask_with_metadata("What is survivor bias?", settings=settings())

    assert trace.answer == plain


# --- used excerpts ---------------------------------------------------------------------


def test_used_indices_are_parsed_from_the_used_excerpts_line(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_SLIDE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, TRANSCRIPT_TEXT, OTHER_SLIDE_TEXT]
    # 3 is listed twice and out of order: check_tutor_output normalizes to (1, 3).
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = [3, 1, 3]

    trace = ask_with_metadata("What is survivor bias?", settings=settings(top_n=3))

    assert trace.used_indices == (1, 3)
    assert trace.answer.text == "Survivor bias is a sampling error."


def test_used_indices_are_empty_when_the_model_declares_none(world):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = []

    trace = ask_with_metadata("What is survivor bias?", settings=settings())

    assert trace.used_indices == ()


def test_a_refusal_from_the_model_declares_no_used_indices(world):
    slide_and_transcript_index(world)
    world.llm_content = REFUSAL
    world.llm_is_refusal = True
    world.llm_used_excerpts = []

    trace = ask_with_metadata("What is the capital of France?", settings=settings())

    assert trace.answer.text == REFUSAL
    assert trace.used_indices == ()
    assert trace.answer.images == []


def test_aask_with_metadata_uses_model_pool_and_traces_under_ask_span(world, capfire):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias distorts sample averages."
    world.llm_used_excerpts = [1]
    instrument_pydantic_ai()
    phases: list[str] = []

    async def _run():
        cfg = settings()
        async with ModelPool(cfg) as pool:
            return await aask_with_metadata(
                "What is survivor bias?",
                settings=cfg,
                on_phase=phases.append,
                model=pool.model("tutor"),
            )

    trace = asyncio.run(_run())

    assert phases == ["retrieving", "reranking", "generating"]
    assert trace.answer.text == "Survivor bias distorts sample averages."
    assert trace.used_indices == (1,)
    [ask_span] = spans_named(capfire, "ask")
    [generation] = spans_named(capfire, "generation")
    assert generation["parent"]["span_id"] == ask_span["context"]["span_id"]
    exported = capfire.exporter.exported_spans_as_dict()
    assert any(span["parent"] and span["parent"]["span_id"] == generation["context"]["span_id"] for span in exported), (
        "instrument_pydantic_ai should trace the async agent run under generation"
    )


# --- usage -----------------------------------------------------------------------------


def test_usage_carries_cached_and_reasoning_tokens_and_the_cost_for_a_rated_model(world):
    slide_and_transcript_index(world)
    world.llm_usage = {
        "prompt_tokens": 1000,
        "completion_tokens": 200,
        "total_tokens": 1200,
        "completion_tokens_details": {"reasoning_tokens": 150},
        "prompt_tokens_details": {"cached_tokens": 400},
    }

    trace = ask_with_metadata("What is survivor bias?", settings=settings())

    usage = trace.usage
    assert isinstance(usage, Usage)
    assert usage.input_tokens == 1000
    assert usage.cached_input_tokens == 400
    assert usage.output_tokens == 200
    assert usage.reasoning_tokens == 150
    # 600 uncached input x $0.15, 400 cached x $0.003, 200 output x $0.60, all per 1M tokens.
    assert usage.cost_usd == pytest.approx(0.0002112)


def test_usage_cost_is_none_for_a_model_outside_the_rate_table_and_tokens_are_still_counted(world):
    slide_and_transcript_index(world)

    trace = ask_with_metadata("What is survivor bias?", settings=settings(answer_model="some/other-model"))

    assert trace.usage.cost_usd is None
    assert trace.usage.input_tokens == 1200
    assert trace.usage.output_tokens == 340
    assert trace.usage.reasoning_tokens == 300
    assert trace.usage.cached_input_tokens == 0


def test_usage_is_the_same_numbers_the_generation_span_records(world, capfire):
    slide_and_transcript_index(world)
    world.llm_usage = {
        "prompt_tokens": 1000,
        "completion_tokens": 200,
        "total_tokens": 1200,
        "completion_tokens_details": {"reasoning_tokens": 150},
        "prompt_tokens_details": {"cached_tokens": 400},
    }

    trace = ask_with_metadata("What is survivor bias?", settings=settings())

    [generation] = spans_named(capfire, "generation")
    attributes = generation["attributes"]
    assert attributes["input_tokens"] == trace.usage.input_tokens
    assert attributes["cached_input_tokens"] == trace.usage.cached_input_tokens
    assert attributes["output_tokens"] == trace.usage.output_tokens
    assert attributes["reasoning_tokens"] == trace.usage.reasoning_tokens
    assert attributes["cost_usd"] == pytest.approx(trace.usage.cost_usd)


def test_a_response_without_usage_gives_zero_usage_and_records_no_usage_on_the_span(world, capfire):
    slide_and_transcript_index(world)
    world.llm_usage = None

    trace = ask_with_metadata("What is survivor bias?", settings=settings())

    assert trace.usage == Usage()
    [generation] = spans_named(capfire, "generation")
    assert "input_tokens" not in generation["attributes"]
    assert "cost_usd" not in generation["attributes"]


# --- the refusal path with no candidates ------------------------------------------------


def test_no_candidates_refusal_has_zero_usage_no_used_indices_and_the_search_query(world):
    world.dense = []
    world.sparse = []
    world.namespace_vectors = 1200

    trace = ask_with_metadata(
        "What is the capital of France?", session_filters={"module": "no-such-module"}, settings=settings()
    )

    assert trace.answer.text == REFUSAL
    assert trace.answer.chunks == []
    assert trace.used_indices == ()
    assert trace.usage == Usage()
    assert trace.search_query == "What is the capital of France?"
    assert world.llm_calls == [], "no candidates, so the model is not called"


def test_the_search_query_carries_the_previous_question_on_a_follow_up(world):
    slide_and_transcript_index(world)
    history = [Turn(question="What is survivor bias?", answer="Survivor bias is a sampling error.")]

    trace = ask_with_metadata("Give me an example of it.", settings=settings(), history=history)

    assert trace.search_query == "What is survivor bias?\nGive me an example of it."


# --- Pinecone metadata onto RetrievedChunk ---------------------------------------------


def match(**fields) -> Document:
    return Document({"_id": "chunk-1", "text": "body", "source_kind": "slide", "module": "01-Accounting-101", **fields})


def test_every_rich_field_is_requested_from_pinecone_with_the_chunk_fields():
    assert RETRIEVAL_FIELDS == ["text", "source_kind", "module", "image_path", *RICH_RETRIEVAL_FIELDS]
    assert "courses" in RICH_RETRIEVAL_FIELDS and "page" in RICH_RETRIEVAL_FIELDS


def test_rich_metadata_maps_onto_the_retrieved_chunk_fields():
    chunk = _retrieved_chunk(
        match(
            source="01-Accounting-101/postclass/session2Asoln.md",
            doc_type="soln",
            session="2A",
            file="session2Asoln.md",
            source_url="https://example.com/session2Asoln.pdf",
            page_start=1,
            page_end=2,
            heading="Post class test solutions",
            title="Session 2A",
            video_id="aK4qHbDkJ-s",
            channel="Aswath Damodaran",
            duration="11m 5s",
            chunk_no=0,
            chunk_count=3,
            courses="01_foundations_of_finance,02_accounting",
            page=4,
        )
    )

    assert chunk == RetrievedChunk(
        id="chunk-1",
        text="body",
        source_kind="slide",
        module="01-Accounting-101",
        source="01-Accounting-101/postclass/session2Asoln.md",
        doc_type="soln",
        session="2A",
        file="session2Asoln.md",
        source_url="https://example.com/session2Asoln.pdf",
        page_start=1,
        page_end=2,
        heading="Post class test solutions",
        title="Session 2A",
        video_id="aK4qHbDkJ-s",
        channel="Aswath Damodaran",
        duration="11m 5s",
        chunk_no=0,
        chunk_count=3,
        courses="01_foundations_of_finance,02_accounting",
        page=4,
    )
    assert type(chunk.page_start) is int
    assert chunk.courses == "01_foundations_of_finance,02_accounting", "courses stays the comma-joined string"


@pytest.mark.parametrize("field_name", ["page_start", "page_end", "chunk_no", "chunk_count", "page"])
def test_a_boolean_is_not_accepted_as_an_integer_field(field_name):
    chunk = _retrieved_chunk(match(**{field_name: True}))

    assert getattr(chunk, field_name) is None


@pytest.mark.parametrize("value", ["3", 3.0, None, [3]])
def test_a_non_integer_value_for_an_integer_field_becomes_none(value):
    chunk = _retrieved_chunk(match(page_start=value))

    assert chunk.page_start is None


@pytest.mark.parametrize("field_name", ["doc_type", "courses", "source_url", "heading"])
def test_a_non_string_value_for_a_string_field_becomes_the_empty_string(field_name):
    chunk = _retrieved_chunk(match(**{field_name: ["not", "a", "string"]}))

    assert getattr(chunk, field_name) == ""


def test_missing_rich_fields_take_their_defaults():
    chunk = _retrieved_chunk(match())

    assert chunk == RetrievedChunk(id="chunk-1", text="body", source_kind="slide", module="01-Accounting-101")
    assert chunk.source == "" and chunk.doc_type == "" and chunk.courses == "" and chunk.heading == ""
    assert chunk.page_start is None and chunk.page_end is None and chunk.chunk_no is None
    assert chunk.chunk_count is None and chunk.page is None
