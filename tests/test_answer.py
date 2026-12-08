"""ask(): hybrid retrieval, grounded text-only answer, owner-facing errors.

Pinecone and LithosAI are faked at the SDK boundary (the ``Pinecone`` and
``OpenAI`` constructors in ``ragbot.answer``), so these tests never touch the network.
"""

import re
from dataclasses import dataclass, field, replace
from types import SimpleNamespace

import httpx
import openai
import pytest
from pinecone import (
    EmbedQuery,
    ForbiddenError,
    NotFoundError,
    RateLimitError,
    SparseEmbedQuery,
)
from pinecone import ApiError, UnauthorizedError
from pinecone.models.documents.document import Document
from pinecone.models.inference.rerank import RankedDocument, RerankResult, RerankUsage

from ragbot.answer import REFUSAL, AskError, IndexNotReadyError, Turn, ask
from ragbot.config import MissingKeyError, Settings

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}

SLIDE_ID = "02-Statistics-101/slides/Session2A.md#0001"
SLIDE_TEXT = "Survivor bias: did you start with all listed companies, and what happened to the delisted ones?"
TRANSCRIPT_ID = "transcripts/03_statistics/fEEcFFGxh7k#0008"
TRANSCRIPT_TEXT = (
    "If you build the sample from companies still around in 2020 and work backwards, "
    "you create survivor bias."
)
OTHER_SLIDE_ID = "01-Accounting-101/postclass/session2Asoln.md#0000"
OTHER_SLIDE_TEXT = "Navistar has the highest COGS relative to revenue, and Google has the lowest."
OTHER_TRANSCRIPT_ID = "transcripts/01_foundations_of_finance/aK4qHbDkJ-s#0000"
OTHER_TRANSCRIPT_TEXT = "There are six building blocks that you need no matter what finance class you take."

DOCS = {
    SLIDE_ID: ("slide", "02-Statistics-101", SLIDE_TEXT),
    TRANSCRIPT_ID: ("transcript", "03_statistics", TRANSCRIPT_TEXT),
    OTHER_SLIDE_ID: ("slide", "01-Accounting-101", OTHER_SLIDE_TEXT),
    OTHER_TRANSCRIPT_ID: ("transcript", "01_foundations_of_finance", OTHER_TRANSCRIPT_TEXT),
}


def settings(**overrides) -> Settings:
    return replace(Settings.from_env(KEYS), **overrides)


def generated_ids(count: int) -> list[str]:
    """Register ``count`` more slide Chunks in DOCS and return their ids, for candidate-depth tests."""
    ids = []
    for i in range(count):
        doc_id = f"02-Statistics-101/slides/Generated{i:02d}.md#0000"
        DOCS.setdefault(doc_id, ("slide", "02-Statistics-101", f"generated excerpt {i:02d} on sampling"))
        ids.append(doc_id)
    return ids


def ranked(*ids: str, score_start: float = 0.9) -> list[Document]:
    """Real SDK Document objects, in the order given (best first)."""
    matches = []
    for offset, doc_id in enumerate(ids):
        source_kind, module, text = DOCS[doc_id]
        matches.append(
            Document(
                {
                    "_id": doc_id,
                    "_score": score_start - 0.01 * offset,
                    "text": text,
                    "source_kind": source_kind,
                    "module": module,
                    "source": doc_id.rsplit("#", 1)[0],
                }
            )
        )
    return matches


@dataclass
class World:
    """Everything the fakes record or serve for one test."""

    dense: list = field(default_factory=list)
    sparse: list = field(default_factory=list)
    searches: list = field(default_factory=list)
    search_error: Exception | None = None
    index_error: Exception | None = None
    pinecone_keys: list = field(default_factory=list)
    llm_inits: list = field(default_factory=list)
    llm_calls: list = field(default_factory=list)
    llm_error: Exception | None = None
    llm_content: str | None = "A grounded answer from the excerpts."
    llm_reasoning: str | None = "private chain of thought"
    llm_finish: str = "stop"
    rerank_calls: list = field(default_factory=list)
    rerank_order: list | None = None  # texts, best first; unlisted texts keep input order, after listed ones
    rerank_error: Exception | None = None


class FakeInference:
    """Stands in for ``pc.inference``. Mirrors the SDK's rerank contract: returns RankedDocument
    entries whose ``index`` points into ``documents``, best first, cut to ``top_n``."""

    def __init__(self, world: World):
        self._world = world

    def rerank(
        self,
        model,
        query,
        documents,
        rank_fields=("text",),
        return_documents=True,
        top_n=None,
        parameters=None,
    ):
        documents = list(documents)
        self._world.rerank_calls.append(
            SimpleNamespace(
                model=model,
                query=query,
                documents=documents,
                rank_fields=list(rank_fields),
                top_n=top_n,
                parameters=parameters,
                return_documents=return_documents,
            )
        )
        if self._world.rerank_error is not None:
            raise self._world.rerank_error
        texts = [document["text"] for document in documents]
        preferred = self._world.rerank_order or []
        position = {text: preferred.index(text) for text in preferred}
        order = sorted(range(len(texts)), key=lambda i: (position.get(texts[i], len(preferred)), i))
        kept = order if top_n is None else order[:top_n]
        data = [RankedDocument(index=i, score=1.0 - 0.01 * rank) for rank, i in enumerate(kept)]
        return RerankResult(model=model, data=data, usage=RerankUsage(rerank_units=len(documents)))


class FakeDocuments:
    def __init__(self, world: World):
        self._world = world

    def search(self, *, namespace, score_by, top_k, include_fields=None, filter=None, timeout=None):
        clause = score_by[0]
        self._world.searches.append(
            SimpleNamespace(namespace=namespace, clause=clause, top_k=top_k, include_fields=include_fields, filter=filter)
        )
        if self._world.search_error is not None:
            raise self._world.search_error
        matches = self._world.dense if isinstance(clause, EmbedQuery) else self._world.sparse
        return SimpleNamespace(matches=matches[:top_k])


class FakeIndex:
    def __init__(self, world: World):
        self.documents = FakeDocuments(world)


class FakePinecone:
    def __init__(self, world: World):
        self._world = world
        self.inference = FakeInference(world)

    def index(self, name="", **_):
        if self._world.index_error is not None:
            raise self._world.index_error
        return FakeIndex(self._world)


class FakeLLM:
    def __init__(self, world: World):
        self._world = world
        self.chat = SimpleNamespace(completions=self)

    def create(self, **kwargs):
        self._world.llm_calls.append(kwargs)
        if self._world.llm_error is not None:
            raise self._world.llm_error
        message = SimpleNamespace(
            role="assistant",
            content=self._world.llm_content,
            reasoning_content=self._world.llm_reasoning,
        )
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason=self._world.llm_finish, message=message)])


@pytest.fixture
def world(monkeypatch) -> World:
    state = World()

    def make_pinecone(api_key=None, **_):
        state.pinecone_keys.append(api_key)
        return FakePinecone(state)

    def make_openai(api_key=None, base_url=None, **_):
        state.llm_inits.append({"api_key": api_key, "base_url": base_url})
        return FakeLLM(state)

    monkeypatch.setattr("ragbot.answer.Pinecone", make_pinecone)
    monkeypatch.setattr("ragbot.answer.OpenAI", make_openai)
    return state


def user_message(world: World) -> str:
    return world.llm_calls[0]["messages"][1]["content"]


def excerpt_texts(world: World) -> list[str]:
    return re.findall(r"<excerpt[^>]*>\n(.*?)\n</excerpt>", user_message(world), flags=re.DOTALL)


def slide_and_transcript_index(world: World) -> None:
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, SLIDE_ID)


def test_answer_text_is_the_model_content_with_no_citations_or_source_list(world):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias means only the companies that lasted are in the sample."

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.text == world.llm_content
    assert not re.search(r"\[\d+\]|\[\^|\bSources?\b|\bcitations?\b", answer.text, flags=re.IGNORECASE)


def test_answer_exposes_empty_images_list_in_this_ticket(world):
    slide_and_transcript_index(world)

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.images == []


def test_reasoning_trace_never_appears_in_answer_text(world):
    slide_and_transcript_index(world)
    world.llm_reasoning = "SECRET-TRACE: the user wants survivor bias"
    world.llm_content = "Final answer only."

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.text == "Final answer only."
    assert "SECRET-TRACE" not in answer.text


def test_off_corpus_refusal_from_the_model_passes_through(world):
    slide_and_transcript_index(world)
    world.llm_content = REFUSAL

    answer = ask("What is the capital of France?", settings=settings())

    assert answer.text == REFUSAL
    assert "does not contain the answer" in answer.text
    assert user_message(world).count("<excerpt") == 2


def test_prompt_version_and_model_are_recorded_on_the_answer(world):
    slide_and_transcript_index(world)

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.prompt_version == "v1"
    assert answer.model == "deepseek-ai/DeepSeek-V4.1-Flash"


def test_answer_model_name_comes_from_config_and_thinking_is_on(world):
    slide_and_transcript_index(world)

    answer = ask("What is survivor bias?", settings=settings(answer_model="some/other-model"))

    call = world.llm_calls[0]
    assert call["model"] == "some/other-model"
    assert call["extra_body"] == {"thinking": {"type": "enabled"}}
    assert call["max_tokens"] > 0
    assert answer.model == "some/other-model"
    assert world.llm_inits == [{"api_key": "li-test", "base_url": "https://api.lithosai.cloud/v1"}]


def test_hybrid_search_runs_dense_and_sparse_with_same_filter_and_depth(world):
    slide_and_transcript_index(world)

    ask(
        "What is survivor bias?",
        session_filters={"module": "03_statistics"},
        settings=settings(candidates=7, top_n=5),
    )

    assert len(world.searches) == 2
    kinds = {type(search.clause) for search in world.searches}
    assert kinds == {EmbedQuery, SparseEmbedQuery}
    for search in world.searches:
        assert search.clause.query == "What is survivor bias?"
        assert search.top_k == 7
        assert search.filter == {"module": {"$eq": "03_statistics"}}
        assert "text" in search.include_fields
        assert "source_kind" in search.include_fields


def test_fifty_fused_candidates_are_reranked_to_the_top_eight_by_default(world):
    generated = generated_ids(50)
    world.dense = ranked(*generated)
    world.sparse = ranked(*reversed(generated))

    ask("What is survivor bias?", settings=settings())

    assert len(world.rerank_calls) == 1
    call = world.rerank_calls[0]
    assert call.model == "bge-reranker-v2-m3"
    assert call.rank_fields == ["text"]
    assert call.parameters == {"truncate": "END"}
    assert call.top_n == 8
    assert len(call.documents) == 50
    assert len(excerpt_texts(world)) == 8


def test_fused_candidates_reach_the_reranker_in_reciprocal_rank_order(world):
    # dense ranks: SLIDE, TRANSCRIPT, OTHER_SLIDE. sparse ranks: TRANSCRIPT, OTHER_TRANSCRIPT, SLIDE.
    # RRF (k=60) scores: TRANSCRIPT 1/62+1/61 > SLIDE 1/61+1/63 > OTHER_TRANSCRIPT 1/62 > OTHER_SLIDE 1/63.
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)

    ask("What is survivor bias?", settings=settings(candidates=50, top_n=4))

    sent = [document["text"] for document in world.rerank_calls[0].documents]
    assert sent == [TRANSCRIPT_TEXT, SLIDE_TEXT, OTHER_TRANSCRIPT_TEXT, OTHER_SLIDE_TEXT]


def test_generation_follows_the_reranker_order_not_the_fused_order(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [OTHER_SLIDE_TEXT, OTHER_TRANSCRIPT_TEXT, SLIDE_TEXT, TRANSCRIPT_TEXT]

    ask("What is survivor bias?", settings=settings(top_n=3))

    assert excerpt_texts(world) == [OTHER_SLIDE_TEXT, OTHER_TRANSCRIPT_TEXT, SLIDE_TEXT]


def test_answer_carries_the_reranked_chunks_that_reached_generation_in_rerank_order(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [OTHER_SLIDE_TEXT, OTHER_TRANSCRIPT_TEXT, SLIDE_TEXT, TRANSCRIPT_TEXT]

    answer = ask("What is survivor bias?", settings=settings(top_n=3))

    assert [chunk.id for chunk in answer.chunks] == [OTHER_SLIDE_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID]
    assert [chunk.text for chunk in answer.chunks] == excerpt_texts(world)


def test_refusal_without_a_model_call_carries_no_chunks(world):
    world.dense = []
    world.sparse = []

    answer = ask("What is the capital of France?", session_filters={"module": "no-such-module"}, settings=settings())

    assert answer.chunks == []


def test_candidates_and_top_n_control_how_many_reach_generation(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID, OTHER_TRANSCRIPT_ID)
    world.sparse = ranked(OTHER_TRANSCRIPT_ID, OTHER_SLIDE_ID, TRANSCRIPT_ID, SLIDE_ID)

    ask("What is survivor bias?", settings=settings(candidates=3, top_n=2))

    assert all(search.top_k == 3 for search in world.searches)
    assert len(world.rerank_calls[0].documents) == 3
    assert world.rerank_calls[0].top_n == 2
    assert len(excerpt_texts(world)) == 2


def test_candidate_and_top_n_depth_change_without_code_change(world):
    generated = generated_ids(20)
    world.dense = ranked(*generated)
    world.sparse = ranked(*reversed(generated))

    ask("What is survivor bias?", settings=settings(candidates=20, top_n=5))

    assert len(world.rerank_calls[0].documents) == 20
    assert world.rerank_calls[0].top_n == 5
    assert len(excerpt_texts(world)) == 5


def test_top_n_is_capped_at_the_number_of_candidates_found(world):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, SLIDE_ID)

    answer = ask("What is survivor bias?", settings=settings(top_n=8))

    assert world.rerank_calls[0].top_n == 2
    assert len(excerpt_texts(world)) == 2
    assert answer.text


def test_slide_and_transcript_chunks_both_reach_the_prompt_with_kind_and_module(world):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    message = user_message(world)
    assert 'source_kind="slide" module="02-Statistics-101"' in message
    assert 'source_kind="transcript" module="03_statistics"' in message
    assert SLIDE_TEXT in message
    assert TRANSCRIPT_TEXT in message


def test_system_prompt_is_sent_as_the_system_message(world):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    roles = [message["role"] for message in world.llm_calls[0]["messages"]]
    assert roles == ["system", "user"]
    assert world.llm_calls[0]["messages"][0]["content"].strip()


def test_filter_that_matches_nothing_refuses_without_calling_the_model(world):
    world.dense = []
    world.sparse = []

    answer = ask("What is survivor bias?", session_filters={"module": "no-such-module"}, settings=settings())

    assert answer.text == REFUSAL
    assert world.llm_calls == []
    assert world.rerank_calls == []


# --- errors: owner-facing messages, no retries of quota errors -------------------------

LITHOSAI_URL = "https://api.lithosai.cloud/v1/chat/completions"


def lithosai_error(cls, status: int, body: dict) -> Exception:
    response = httpx.Response(status, request=httpx.Request("POST", LITHOSAI_URL))
    return cls("lithosai error", response=response, body=body)


def test_missing_pinecone_key_is_named_before_any_client_is_built(world):
    with pytest.raises(MissingKeyError, match="PINECONE_API_KEY"):
        ask("q", settings=replace(settings(), pinecone_api_key=None))
    assert world.pinecone_keys == []
    assert world.llm_inits == []


def test_missing_lithosai_key_is_named_before_any_client_is_built(world):
    with pytest.raises(MissingKeyError, match="LITHOSAI_API_KEY"):
        ask("q", settings=replace(settings(), lithosai_api_key=None))
    assert world.pinecone_keys == []


def test_empty_index_says_run_ingest(world):
    world.dense = []
    world.sparse = []

    with pytest.raises(IndexNotReadyError, match="ragbot ingest"):
        ask("What is survivor bias?", settings=settings())
    assert world.llm_calls == []


def test_missing_index_says_run_ingest(world):
    world.index_error = NotFoundError("No index named 'ragbot-course'", 404)

    with pytest.raises(IndexNotReadyError, match="ragbot ingest"):
        ask("What is survivor bias?", settings=settings())


@pytest.mark.parametrize(
    ("status", "body", "expected"),
    [
        (429, {"error": {"type": "input_tokens", "code": "rate_limit_exceeded"}}, "input_tokens"),
        (429, {"error": {"type": "requests", "code": "rate_limit_exceeded"}}, "requests"),
        (429, {"error": {"code": "provider_overloaded"}}, "overloaded"),
        (402, {"error": {"code": "insufficient_quota"}}, "insufficient_quota"),
    ],
)
def test_lithosai_rate_limit_and_quota_errors_name_the_cause(world, status, body, expected):
    slide_and_transcript_index(world)
    cls = openai.RateLimitError if status == 429 else openai.APIStatusError
    world.llm_error = lithosai_error(cls, status, body)

    with pytest.raises(AskError, match=expected):
        ask("What is survivor bias?", settings=settings())
    assert len(world.llm_calls) == 1


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (RateLimitError("too many requests", 429), "rerank rate limit or monthly quota"),
        (ForbiddenError("not authorized", 403, body={"error": {"code": "FORBIDDEN"}}), "refused the rerank model"),
        (NotFoundError("no such model", 404), "does not serve the rerank model"),
        (UnauthorizedError("bad key", 401), "PINECONE_API_KEY"),
        (ApiError("server error", 500), r"rerank failed \(500\)"),
    ],
)
def test_reranker_failure_is_a_clear_error_and_nothing_is_generated(world, error, expected):
    slide_and_transcript_index(world)
    world.rerank_error = error

    with pytest.raises(AskError, match=expected) as info:
        ask("What is survivor bias?", settings=settings())

    assert type(info.value).__name__ == "RerankError"
    assert "ragbot ingest" not in str(info.value)
    assert world.llm_calls == []


def test_pinecone_rate_limit_names_the_cause(world):
    world.search_error = RateLimitError("too many requests", 429)

    with pytest.raises(AskError, match="rate limit or monthly quota"):
        ask("What is survivor bias?", settings=settings())


def test_pinecone_forbidden_names_the_cause(world):
    world.search_error = ForbiddenError("quota exceeded", 403, body={"error": {"code": "QUOTA_EXCEEDED"}})

    with pytest.raises(AskError, match="403"):
        ask("What is survivor bias?", settings=settings())


def test_length_finish_reason_is_a_clear_error_not_a_partial_answer(world):
    slide_and_transcript_index(world)
    world.llm_finish = "length"
    world.llm_content = ""
    world.llm_reasoning = "a very long chain of thought"

    with pytest.raises(AskError, match="ran out of output tokens"):
        ask("What is survivor bias?", settings=settings())


def test_prior_turns_are_sent_as_plain_question_and_answer_before_the_grounded_question(world):
    slide_and_transcript_index(world)
    history = [Turn(question="What is survivor bias?", answer="Survivor bias is a sampling error.")]

    ask("Give me an example of it.", settings=settings(), history=history)

    messages = world.llm_calls[0]["messages"]
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert messages[1]["content"] == "What is survivor bias?"
    assert messages[2]["content"] == "Survivor bias is a sampling error."
    grounded = messages[3]["content"]
    assert grounded.startswith("Course excerpts:")
    assert grounded.endswith("Question: Give me an example of it.")


def test_ask_reports_retrieving_then_generating_in_order(world):
    slide_and_transcript_index(world)
    phases: list[str] = []

    ask("What is survivor bias?", settings=settings(), on_phase=phases.append)

    assert phases == ["retrieving", "generating"]


# --- filters: a module list becomes $in, source kind and module combine with $and -------

SLIDE_STATS_RAW = "02-Statistics-101"
TRANSCRIPT_STATS_RAW = "03_statistics"


def test_module_filter_given_as_raw_names_becomes_an_in_clause(world):
    slide_and_transcript_index(world)

    ask(
        "What is survivor bias?",
        session_filters={"module": (SLIDE_STATS_RAW, TRANSCRIPT_STATS_RAW)},
        settings=settings(),
    )

    assert len(world.searches) == 2
    for search in world.searches:
        assert search.filter == {"module": {"$in": [SLIDE_STATS_RAW, TRANSCRIPT_STATS_RAW]}}


def test_source_kind_and_module_filters_combine_with_and(world):
    slide_and_transcript_index(world)

    ask(
        "What is survivor bias?",
        session_filters={"source_kind": "slide", "module": (SLIDE_STATS_RAW, TRANSCRIPT_STATS_RAW)},
        settings=settings(),
    )

    for search in world.searches:
        assert search.filter == {
            "$and": [
                {"source_kind": {"$eq": "slide"}},
                {"module": {"$in": [SLIDE_STATS_RAW, TRANSCRIPT_STATS_RAW]}},
            ]
        }


def test_source_kind_filter_alone_is_an_exact_match(world):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", session_filters={"source_kind": "transcript"}, settings=settings())

    assert all(search.filter == {"source_kind": {"$eq": "transcript"}} for search in world.searches)
