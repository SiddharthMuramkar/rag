"""ask(): hybrid retrieval, grounded text-only answer, owner-facing errors.

Pinecone is faked at the SDK boundary (the ``Pinecone`` constructor in
``ragbot.answer``). Live generation routes through ``finance_tutor_agent``
(Pydantic AI), stubbed at the HTTP transport boundary
(``httpx2.AsyncHTTPTransport.handle_async_request`` returning ``final_result``
tool calls, with ``AsyncOpenAI`` wrapped to record init args and set
``max_retries=0``). The legacy ``ragbot.llm.OpenAI`` constructor is also
stubbed so backwards-compatible helpers can be tested without network calls.
"""

import dataclasses
import json
import re
from dataclasses import dataclass, field, replace
from types import SimpleNamespace

import httpx
import httpx2
import openai
import pytest
from pinecone import (
    ApiError,
    EmbedQuery,
    ForbiddenError,
    NotFoundError,
    PineconeConnectionError,
    PineconeTimeoutError,
    RateLimitError,
    ServiceError,
    SparseEmbedQuery,
    UnauthorizedError,
)
from pinecone.models.documents.document import Document
from pinecone.models.inference.rerank import RankedDocument, RerankResult, RerankUsage

from ragbot.answer import (
    REFUSAL,
    AskError,
    ImageRef,
    IndexNotReadyError,
    RerankError,
    Turn,
    ask,
    split_declared_excerpts,
)
from ragbot.config import VERCEL_DEFAULT_MODEL, MissingKeyError, Settings
from ragbot.observability import instrument_pydantic_ai

KEYS = {"PINECONE_API_KEY": "pc-test", "LITHOSAI_API_KEY": "li-test"}

SLIDE_ID = "02-Statistics-101/slides/Session2A.md#0001"
SLIDE_TEXT = "Survivor bias: did you start with all listed companies, and what happened to the delisted ones?"
TRANSCRIPT_ID = "transcripts/03_statistics/fEEcFFGxh7k#0008"
TRANSCRIPT_TEXT = (
    "If you build the sample from companies still around in 2020 and work backwards, you create survivor bias."
)
OTHER_SLIDE_ID = "01-Accounting-101/postclass/session2Asoln.md#0000"
OTHER_SLIDE_TEXT = "Navistar has the highest COGS relative to revenue, and Google has the lowest."
OTHER_TRANSCRIPT_ID = "transcripts/01_foundations_of_finance/aK4qHbDkJ-s#0000"
OTHER_TRANSCRIPT_TEXT = "There are six building blocks that you need no matter what finance class you take."

IMAGE_PATH = "assets/02-Statistics-101/slides/Session2A_assets/Session2A.pdf-0003-01.png"
IMAGE_ID = IMAGE_PATH  # an image Chunk's ID is its served path
IMAGE_TEXT = "Slide diagram: three bars labelled Alpha, Beta and Gamma. Beta is marked as delisted."
OTHER_IMAGE_PATH = "assets/01-Accounting-101/postclass/session2Atest_assets/Session2A.pdf-0001-02.png"
OTHER_IMAGE_ID = OTHER_IMAGE_PATH
OTHER_IMAGE_TEXT = "Slide table: COGS as a share of revenue for five companies."

DOCS = {
    SLIDE_ID: ("slide", "02-Statistics-101", SLIDE_TEXT),
    TRANSCRIPT_ID: ("transcript", "03_statistics", TRANSCRIPT_TEXT),
    OTHER_SLIDE_ID: ("slide", "01-Accounting-101", OTHER_SLIDE_TEXT),
    OTHER_TRANSCRIPT_ID: ("transcript", "01_foundations_of_finance", OTHER_TRANSCRIPT_TEXT),
    IMAGE_ID: ("image", "02-Statistics-101", IMAGE_TEXT),
    OTHER_IMAGE_ID: ("image", "01-Accounting-101", OTHER_IMAGE_TEXT),
}
IMAGE_PATHS = {IMAGE_ID: IMAGE_PATH, OTHER_IMAGE_ID: OTHER_IMAGE_PATH}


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
        fields = {
            "_id": doc_id,
            "_score": score_start - 0.01 * offset,
            "text": text,
            "source_kind": source_kind,
            "module": module,
            "source": doc_id.rsplit("#", 1)[0],
        }
        if doc_id in IMAGE_PATHS:
            fields["image_path"] = IMAGE_PATHS[doc_id]
        matches.append(Document(fields))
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
    llm_calls: list = field(default_factory=list)  # parsed JSON request bodies, as sent on the wire
    # Either an exception to raise out of the call (e.g. KeyboardInterrupt), or (HTTP status, JSON
    # error body) to return as an error response.
    llm_error: BaseException | tuple[int, dict] | None = None
    llm_content: str | None = "A grounded answer from the excerpts."
    llm_used_excerpts: list[int] | None = None
    llm_is_refusal: bool | None = None
    llm_reasoning: str | None = "private chain of thought"
    llm_finish: str = "stop"
    llm_usage: dict = field(
        default_factory=lambda: {
            "prompt_tokens": 1200,
            "completion_tokens": 340,
            "total_tokens": 1540,
            "completion_tokens_details": {"reasoning_tokens": 300},
        }
    )
    namespace_vectors: int = 0  # vectors in the namespace, as describe_index_stats reports them (0 = empty index)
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
            SimpleNamespace(
                namespace=namespace, clause=clause, top_k=top_k, include_fields=include_fields, filter=filter
            )
        )
        if self._world.search_error is not None:
            raise self._world.search_error
        matches = self._world.dense if isinstance(clause, EmbedQuery) else self._world.sparse
        return SimpleNamespace(matches=matches[:top_k])


class FakeIndex:
    def __init__(self, world: World):
        self._world = world
        self.documents = FakeDocuments(world)

    def describe_index_stats(self, **_):
        count = self._world.namespace_vectors
        return SimpleNamespace(namespaces={"course": SimpleNamespace(vector_count=count)} if count else {})


class FakePinecone:
    def __init__(self, world: World):
        self._world = world
        self.inference = FakeInference(world)

    def index(self, name="", **_):
        if self._world.index_error is not None:
            raise self._world.index_error
        return FakeIndex(self._world)


def lithosai_transport(world: World) -> httpx.MockTransport:
    """Answer POST /chat/completions the way LithosAI does, from the World's settings."""

    def reply(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        world.llm_calls.append(body)
        if isinstance(world.llm_error, BaseException):
            raise world.llm_error
        if world.llm_error is not None:
            status, error_body = world.llm_error
            return httpx.Response(status, json=error_body)
        message = {
            "role": "assistant",
            "content": world.llm_content,
            "reasoning_content": world.llm_reasoning,
        }
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-test",
                "object": "chat.completion",
                "created": 0,
                "model": body["model"],
                "choices": [{"index": 0, "finish_reason": world.llm_finish, "message": message}],
                "usage": world.llm_usage,
            },
        )

    return httpx.MockTransport(reply)


def _completion_for_agent(world: World, body: dict) -> dict:
    """Build an OpenAI chat completion carrying ``finance_tutor_agent``'s ``final_result`` tool call."""
    if world.llm_finish == "length":
        message: dict = {
            "role": "assistant",
            "content": world.llm_content or "",
            "reasoning_content": world.llm_reasoning,
        }
        finish_reason = "length"
    else:
        content = world.llm_content or ""
        used = list(world.llm_used_excerpts) if world.llm_used_excerpts is not None else []
        is_refusal = (content.strip() == REFUSAL) if world.llm_is_refusal is None else world.llm_is_refusal
        tool_args = {
            "answer_markdown": content,
            "used_excerpt_numbers": used,
            "is_refusal": is_refusal,
            "key_takeaway": "",
            "next_action_hint": "",
            "ready_to_advance": False,
            "confusion_detected": False,
        }
        message = {
            "role": "assistant",
            "content": None,
            "reasoning_content": world.llm_reasoning,
            "tool_calls": [
                {
                    "id": "call_final_1",
                    "type": "function",
                    "function": {"name": "final_result", "arguments": json.dumps(tool_args)},
                }
            ],
        }
        finish_reason = "tool_calls" if world.llm_finish == "stop" else world.llm_finish
    return {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "created": 0,
        "model": body["model"],
        "choices": [{"index": 0, "finish_reason": finish_reason, "message": message}],
        "usage": world.llm_usage,
    }


@pytest.fixture
def world(monkeypatch) -> World:
    state = World()

    def make_pinecone(api_key=None, **_):
        state.pinecone_keys.append(api_key)
        return FakePinecone(state)

    def make_openai(api_key=None, base_url=None, **_):
        state.llm_inits.append({"api_key": api_key, "base_url": base_url})
        # max_retries=0: a stubbed 429 or 5xx must surface at once, not sleep and retry.
        return openai.OpenAI(
            api_key=api_key,
            base_url=base_url,
            max_retries=0,
            http_client=httpx.Client(transport=lithosai_transport(state)),
        )

    real_async_openai = openai.AsyncOpenAI

    def make_async_openai(*args, api_key=None, base_url=None, **kwargs):
        state.llm_inits.append(
            {"api_key": api_key, "base_url": str(base_url).rstrip("/") if base_url is not None else None}
        )
        kwargs.setdefault("max_retries", 0)
        return real_async_openai(*args, api_key=api_key, base_url=base_url, **kwargs)

    prev_async_handle = httpx2.AsyncHTTPTransport.handle_async_request

    async def fake_async_handle(self, request: httpx2.Request) -> httpx2.Response:
        if request.url.host in ("api.lithosai.cloud", "ai-gateway.vercel.sh") and request.url.path.endswith(
            "/chat/completions"
        ):
            body = json.loads(request.content)
            state.llm_calls.append(body)
            if isinstance(state.llm_error, BaseException):
                if isinstance(state.llm_error, httpx.TimeoutException):
                    raise httpx2.ReadTimeout(str(state.llm_error))
                if isinstance(state.llm_error, httpx.ConnectError):
                    raise httpx2.ConnectError(str(state.llm_error))
                raise state.llm_error
            if state.llm_error is not None:
                status, error_body = state.llm_error
                return httpx2.Response(status, json=error_body, headers={"x-should-retry": "false"})
            return httpx2.Response(200, json=_completion_for_agent(state, body))
        return await prev_async_handle(self, request)

    monkeypatch.setattr("ragbot.answer.Pinecone", make_pinecone)
    monkeypatch.setattr("ragbot.llm.OpenAI", make_openai)
    monkeypatch.setattr("pydantic_ai.providers._openai_compatible.AsyncOpenAI", make_async_openai)
    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", fake_async_handle)
    return state


def user_message(world: World) -> str:
    return world.llm_calls[0]["messages"][1]["content"]


def excerpt_texts(world: World) -> list[str]:
    return re.findall(r"<excerpt [^>]*>\n(.*?)\n</excerpt>", user_message(world), flags=re.DOTALL)


def slide_and_transcript_index(world: World) -> None:
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, SLIDE_ID)


def test_answer_text_is_the_model_content_with_no_citations_or_source_list(world):
    slide_and_transcript_index(world)
    world.llm_content = "Survivor bias means only the companies that lasted are in the sample."

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.text == world.llm_content
    assert not re.search(r"\[\d+\]|\[\^|\bSources?\b|\bcitations?\b", answer.text, flags=re.IGNORECASE)


def test_answer_without_image_chunks_has_empty_images(world):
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
    assert user_message(world).count("<excerpt ") == 2


def test_prompt_version_and_model_are_recorded_on_the_answer(world):
    slide_and_transcript_index(world)

    answer = ask("What is survivor bias?", settings=settings())

    assert answer.prompt_version == "v2"
    assert answer.model == "deepseek-ai/DeepSeek-V4.1-Flash"


def test_answer_model_name_comes_from_config_and_thinking_is_on(world):
    slide_and_transcript_index(world)

    default_answer = ask("What is survivor bias?", settings=settings())
    custom_answer = ask("What is survivor bias?", settings=settings(answer_model="some/other-model"))

    default_call, custom_call = world.llm_calls[0], world.llm_calls[1]
    assert default_call["thinking"] == {"type": "enabled"}  # DeepSeek on LithosAI enables thinking
    assert default_call["max_tokens"] > 0
    assert default_answer.model == "deepseek-ai/DeepSeek-V4.1-Flash"
    assert custom_call["model"] == "some/other-model"
    assert "thinking" not in custom_call  # non-DeepSeek models omit DeepSeek extra_body
    assert custom_call["max_tokens"] > 0
    assert custom_answer.model == "some/other-model"
    assert world.llm_inits[-1] == {"api_key": "li-test", "base_url": "https://api.lithosai.cloud/v1"}


def test_vercel_ai_gateway_provider_routing_and_error_labels(world):
    slide_and_transcript_index(world)
    vercel = Settings.from_env({"PINECONE_API_KEY": "pc-test", "AI_GATEWAY_API_KEY": "vg-test"})

    answer = ask("What is survivor bias?", settings=vercel)

    assert answer.model == VERCEL_DEFAULT_MODEL
    assert world.llm_calls[0]["model"] == VERCEL_DEFAULT_MODEL
    assert "thinking" not in world.llm_calls[0]
    assert world.llm_inits == [{"api_key": "vg-test", "base_url": "https://ai-gateway.vercel.sh/v1"}]

    world.llm_error = (401, {"error": {"code": "invalid_api_key"}})
    with pytest.raises(AskError, match="Vercel AI Gateway rejected AI_GATEWAY_API_KEY"):
        ask("What is survivor bias?", settings=vercel)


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
    world.namespace_vectors = 1200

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


def test_retrieval_asks_for_the_served_path_of_image_chunks(world):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    assert all("image_path" in search.include_fields for search in world.searches)


def test_slide_image_the_answer_used_is_listed_with_its_stable_id_and_served_path(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]
    world.llm_content = "The delisted company is the one marked in the diagram."
    world.llm_used_excerpts = [2]

    answer = ask("Which company was delisted?", settings=settings(top_n=2))

    assert answer.images == [ImageRef(id=IMAGE_ID, served_path=IMAGE_PATH)]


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
    assert roles == ["system", "system", "user"]
    assert world.llm_calls[0]["messages"][0]["content"].strip()
    assert world.llm_calls[0]["messages"][1]["content"].strip()
    assert world.llm_calls[0]["messages"][2]["content"] == "What is survivor bias?"


def test_filter_that_matches_nothing_refuses_without_calling_the_model(world):
    world.dense = []
    world.sparse = []
    world.namespace_vectors = 1200  # the index has Chunks; this filter just matches none

    answer = ask("What is survivor bias?", session_filters={"module": "no-such-module"}, settings=settings())

    assert answer.text == REFUSAL
    assert world.llm_calls == []
    assert world.rerank_calls == []


# --- errors: owner-facing messages, no retries of quota errors -------------------------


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


def test_empty_index_with_a_session_filter_says_run_ingest_not_refusal(world):
    world.dense = []
    world.sparse = []
    world.namespace_vectors = 0

    with pytest.raises(IndexNotReadyError, match="ragbot ingest"):
        ask("What is survivor bias?", session_filters={"module": "statistics"}, settings=settings())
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
    world.llm_error = (status, body)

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


@pytest.mark.parametrize(
    "error",
    [
        PineconeConnectionError("connection reset"),
        PineconeTimeoutError("timed out"),
        ServiceError("internal error", 503),
    ],
)
def test_pinecone_connection_timeout_or_server_error_in_retrieval_is_an_ask_error(world, error):
    world.search_error = error

    with pytest.raises(AskError, match="Pinecone is unavailable") as info:
        ask("What is survivor bias?", settings=settings())

    assert type(info.value) is not AskError, "a named subclass, so callers can tell it apart"
    assert world.llm_calls == []


@pytest.mark.parametrize("error", [httpx2.ConnectError("connection refused"), httpx2.ReadTimeout("read timed out")])
def test_lithosai_connection_failure_or_timeout_is_an_ask_error_not_a_traceback(world, error):
    slide_and_transcript_index(world)
    world.llm_error = error

    with pytest.raises(AskError, match="LithosAI could not be reached") as info:
        ask("What is survivor bias?", settings=settings())

    assert type(info.value) is not AskError, "a named subclass, so callers can tell it apart"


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
    assert [m["role"] for m in messages] == ["system", "system", "user", "assistant", "user"]
    assert "<excerpts" in messages[1]["content"]
    assert "<conversation_history>" not in messages[1]["content"]
    assert messages[2]["content"] == "What is survivor bias?"
    assert messages[3]["content"] == "Survivor bias is a sampling error."
    assert messages[4]["content"] == "Give me an example of it."


def test_follow_up_retrieval_query_carries_the_previous_question_so_pronouns_resolve(world):
    slide_and_transcript_index(world)
    history = [Turn(question="What is survivor bias?", answer="Survivor bias is a sampling error.")]

    ask("Give me an example of it.", settings=settings(), history=history)

    queries = [search.clause.query for search in world.searches]
    assert queries == ["What is survivor bias?\nGive me an example of it."] * 2, "dense and sparse both"
    assert world.rerank_calls[0].query == "What is survivor bias?\nGive me an example of it."


def test_first_question_is_its_own_retrieval_query(world):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    assert [search.clause.query for search in world.searches] == ["What is survivor bias?"] * 2
    assert world.rerank_calls[0].query == "What is survivor bias?"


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


# --- tracing: one trace per ask, with retrieval, rerank and generation spans ------------


def spans_named(capfire, name: str) -> list[dict]:
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)  # lists come back as lists
    return [span for span in spans if span["name"] == name]


def test_each_ask_is_one_trace_rooted_at_an_ask_span(world, capfire):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    spans = capfire.exporter.exported_spans_as_dict()
    assert len({span["context"]["trace_id"] for span in spans}) == 1
    assert [span["name"] for span in spans if span["parent"] is None] == ["ask"]


def test_retrieval_rerank_and_generation_are_children_of_the_ask_span(world, capfire):
    slide_and_transcript_index(world)

    ask("What is survivor bias?", settings=settings())

    [ask_span] = spans_named(capfire, "ask")
    for name in ("retrieval", "rerank", "generation"):
        [stage] = spans_named(capfire, name)
        assert stage["parent"]["span_id"] == ask_span["context"]["span_id"], name


def test_retrieval_span_lists_dense_sparse_and_fused_chunk_ids(world, capfire):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_SLIDE_ID)

    ask("What is survivor bias?", settings=settings())

    [retrieval] = spans_named(capfire, "retrieval")
    assert list(retrieval["attributes"]["dense_ids"]) == [SLIDE_ID, TRANSCRIPT_ID]
    assert list(retrieval["attributes"]["sparse_ids"]) == [TRANSCRIPT_ID, OTHER_SLIDE_ID]
    # RRF (k=60) by hand: TRANSCRIPT = 1/62 (dense rank 2) + 1/61 (sparse rank 1) is the top score.
    # SLIDE = 1/61 (dense rank 1 only). OTHER_SLIDE = 1/62 (sparse rank 2 only).
    assert list(retrieval["attributes"]["fused_ids"]) == [TRANSCRIPT_ID, SLIDE_ID, OTHER_SLIDE_ID]


def test_rerank_span_shows_fused_ids_in_and_the_reranked_ids_that_reached_generation(world, capfire):
    world.dense = ranked(SLIDE_ID, TRANSCRIPT_ID, OTHER_SLIDE_ID)
    world.sparse = ranked(TRANSCRIPT_ID, OTHER_TRANSCRIPT_ID, SLIDE_ID)
    world.rerank_order = [OTHER_SLIDE_TEXT, TRANSCRIPT_TEXT]  # the reranker promotes OTHER_SLIDE

    ask("What is survivor bias?", settings=settings(candidates=50, top_n=2))

    [rerank] = spans_named(capfire, "rerank")
    assert list(rerank["attributes"]["input_ids"]) == [TRANSCRIPT_ID, SLIDE_ID, OTHER_TRANSCRIPT_ID, OTHER_SLIDE_ID]
    assert list(rerank["attributes"]["reranked_ids"]) == [OTHER_SLIDE_ID, TRANSCRIPT_ID]


def test_a_reranker_failure_marks_the_rerank_span_as_an_error(world, capfire):
    slide_and_transcript_index(world)
    world.rerank_error = NotFoundError("no such model", 404)

    with pytest.raises(RerankError):
        ask("What is survivor bias?", settings=settings())

    [rerank] = spans_named(capfire, "rerank")
    assert rerank["attributes"]["logfire.level_num"] >= 17  # error level
    assert spans_named(capfire, "generation") == []


def test_generation_span_has_model_token_usage_and_cost(world, capfire):
    slide_and_transcript_index(world)
    world.llm_usage = {
        "prompt_tokens": 1000,
        "completion_tokens": 200,
        "total_tokens": 1200,
        "completion_tokens_details": {"reasoning_tokens": 150},
        "prompt_tokens_details": {"cached_tokens": 400},
    }

    ask("What is survivor bias?", settings=settings())

    [generation] = spans_named(capfire, "generation")
    attributes = generation["attributes"]
    assert attributes["model"] == "deepseek-ai/DeepSeek-V4.1-Flash"
    assert attributes["input_tokens"] == 1000
    assert attributes["output_tokens"] == 200
    assert attributes["reasoning_tokens"] == 150
    assert attributes["cached_input_tokens"] == 400
    # Priced by hand from LithosAI's published Base rates per 1M tokens:
    # 600 uncached input x $0.15, 400 cached x $0.003, 200 output x $0.60.
    assert attributes["cost_usd"] == pytest.approx(600 * 0.15 / 1e6 + 400 * 0.003 / 1e6 + 200 * 0.60 / 1e6)
    assert attributes["cost_usd"] == pytest.approx(0.0002112)


def test_the_lithosai_request_is_traced_inside_the_generation_span(world, capfire):
    slide_and_transcript_index(world)
    instrument_pydantic_ai()

    ask("What is survivor bias?", settings=settings())

    [generation] = spans_named(capfire, "generation")
    exported = capfire.exporter.exported_spans_as_dict()
    children = [
        span for span in exported if span["parent"] and span["parent"]["span_id"] == generation["context"]["span_id"]
    ]
    assert children, "instrument_pydantic_ai should add the agent run span under generation"


def test_a_failed_lithosai_call_marks_the_generation_and_ask_spans_as_errors(world, capfire):
    slide_and_transcript_index(world)
    world.llm_error = (402, {"error": {"code": "insufficient_quota"}})

    with pytest.raises(AskError, match="insufficient_quota"):
        ask("What is survivor bias?", settings=settings())

    [generation] = spans_named(capfire, "generation")
    assert generation["attributes"]["logfire.level_num"] >= 17
    [ask_span] = spans_named(capfire, "ask")
    assert ask_span["attributes"]["logfire.level_num"] >= 17


def test_used_excerpts_line_is_removed_from_the_answer_text(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]
    world.llm_content = "The delisted company is the one marked in the diagram [2]."
    world.llm_used_excerpts = [2]

    answer = ask("Which company was delisted?", settings=settings(top_n=2))

    assert answer.text == "The delisted company is the one marked in the diagram."
    assert "[2]" not in answer.text
    # Legacy helper remains backwards compatible.
    assert split_declared_excerpts("Answer.\nUsed excerpts: 2", 2) == ("Answer.", (2,))


def test_image_in_context_that_the_answer_did_not_use_is_not_listed(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = [1]

    answer = ask("What is survivor bias?", settings=settings(top_n=2))

    assert len(excerpt_texts(world)) == 2
    assert answer.images == []


def test_answer_with_no_declared_image_has_empty_images(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]

    without_used = ask("What is survivor bias?", settings=settings(top_n=2))
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = []
    with_empty = ask("What is survivor bias?", settings=settings(top_n=2))

    assert without_used.images == []
    assert with_empty.images == []
    assert with_empty.text == "Survivor bias is a sampling error."


def test_reasoning_cannot_put_an_image_in_the_output(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]
    world.llm_reasoning = "I will rely on excerpt 2, the diagram. Used excerpts: 2"
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = []

    answer = ask("What is survivor bias?", settings=settings(top_n=2))

    assert answer.images == []
    assert "excerpt 2" not in answer.text


def test_refusal_lists_no_images_even_when_a_line_names_one(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT]
    world.llm_content = REFUSAL
    world.llm_is_refusal = True
    world.llm_used_excerpts = []

    answer = ask("What is the capital of France?", settings=settings(top_n=2))

    assert answer.text == REFUSAL
    assert answer.images == []

    # If a model refuses while claiming used excerpts, GroundingGuardrailCapability rejects it.
    world.llm_used_excerpts = [2]
    with pytest.raises(AskError, match="did not return a valid answer"):
        ask("What is the capital of France?", settings=settings(top_n=2))


def test_excerpt_numbers_outside_the_excerpts_and_text_excerpts_are_ignored(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [IMAGE_TEXT, SLIDE_TEXT]
    world.llm_content = "Survivor bias is a sampling error."
    world.llm_used_excerpts = [2]

    answer = ask("What is survivor bias?", settings=settings(top_n=2))

    assert answer.images == []
    # Out-of-range excerpt numbers are rejected by GroundingGuardrailCapability on the agent path.
    world.llm_used_excerpts = [2, 9]
    with pytest.raises(AskError, match="did not return a valid answer"):
        ask("What is survivor bias?", settings=settings(top_n=2))
    # Legacy parser ignores out-of-range numbers.
    assert split_declared_excerpts("Survivor bias is a sampling error.\nUsed excerpts: 2, 9", 2) == (
        "Survivor bias is a sampling error.",
        (2,),
    )


def test_several_declared_images_are_listed_once_each_in_excerpt_order(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID, OTHER_IMAGE_ID)
    world.sparse = ranked(OTHER_IMAGE_ID, IMAGE_ID, SLIDE_ID)
    world.rerank_order = [SLIDE_TEXT, IMAGE_TEXT, OTHER_IMAGE_TEXT]
    world.llm_content = "Both diagrams support this."
    world.llm_used_excerpts = [3, 2, 3]

    answer = ask("What is survivor bias?", settings=settings(top_n=3))

    assert answer.images == [
        ImageRef(id=IMAGE_ID, served_path=IMAGE_PATH),
        ImageRef(id=OTHER_IMAGE_ID, served_path=OTHER_IMAGE_PATH),
    ]


def test_excerpts_are_numbered_in_the_order_the_model_sees_them(world):
    world.dense = ranked(SLIDE_ID, IMAGE_ID)
    world.sparse = ranked(IMAGE_ID, SLIDE_ID)
    world.rerank_order = [IMAGE_TEXT, SLIDE_TEXT]

    ask("What is survivor bias?", settings=settings(top_n=2))

    assert re.findall(r'<excerpt n="(\d+)"', user_message(world)) == ["1", "2"]
    assert excerpt_texts(world) == [IMAGE_TEXT, SLIDE_TEXT]


def test_image_ref_has_only_an_id_and_a_served_path(world):
    fields = [field_.name for field_ in dataclasses.fields(ImageRef)]

    assert fields == ["id", "served_path"]
