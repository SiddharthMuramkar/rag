"""Answer one question from indexed Chunks, text only.

Seam: ``ask(question, session_filters=None) -> Answer``. ``ask_with_metadata`` is the same
pipeline returning an ``AnswerTrace`` (used excerpts, token usage, the search query, and the
reranking phase that ``ask`` hides).

Pipeline:
  1. Hybrid retrieval: a dense search and a sparse search over the Namespace with the
     same metadata filter, each returning CANDIDATES results.
  2. Reciprocal Rank Fusion (k=60) over the two lists, keeping CANDIDATES fused results.
  3. Rerank seam: ``select_for_generation``. The hosted reranker (bge-reranker-v2-m3) orders
     the fused CANDIDATES by relevance to the question; the top TOP_N reach generation.
  4. Generation: the versioned grounded prompt, thinking on. The answer is read from
     ``content`` only, so reasoning can never reach ``Answer.text``. The model ends its
     content with a ``Used excerpts:`` line naming the excerpts it relied on. That line is
     removed from the text and decides ``Answer.images``: image Chunks among those excerpts.
     A refusal lists no images.

Tracing: each ``ask`` is one Logfire trace. Its children are ``retrieval`` (dense, sparse
and fused Chunk IDs), ``rerank`` (IDs in and out), and ``generation`` (model, token usage,
estimated cost), with the LithosAI HTTP call under ``generation``.

Agent seam: ``generate_with_agent`` generates through ``finance_tutor_agent`` (``ragbot.ai``) on the model
``build_model`` picks: the deterministic offline model when ``RAGBOT_OFFLINE=1``, else LithosAI. It returns
the same (text, used excerpts, Usage) triple as ``generate_with_usage`` under the same ``generation`` span.

Offline mode (``RAGBOT_OFFLINE=1``) runs the same steps on local stand-ins, with no key and no network call:
a ``Retriever`` (by default ``LocalCorpusRetriever`` over the committed corpus, BM25) gives the top
``settings.top_n`` of ``settings.candidates`` Chunks in place of hybrid search and the reranker, and
``generate_with_agent`` answers on the offline tutor model. The phases, the ``ask`` span (plus a ``backend``
attribute), the refusal for an empty result and the AnswerTrace are the live pipeline's.
"""

from __future__ import annotations

import os
import re
from collections.abc import Callable, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, cast

import logfire
import openai
from pinecone import (
    EmbedQuery,
    ForbiddenError,
    NotFoundError,
    Pinecone,
    PineconeConnectionError,
    PineconeError,
    PineconeTimeoutError,
    RateLimitError,
    ServiceError,
    SparseEmbedQuery,
    UnauthorizedError,
)

from ragbot.config import RERANK_MODEL, Settings, require_keys
from ragbot.filters import SourceKind
from ragbot.llm import lithosai_client
from ragbot.observability import estimate_cost_usd

if TYPE_CHECKING:
    from pydantic_ai.models import Model
    from pydantic_ai.usage import RunUsage

    from ragbot.ai.deps import LessonStepContext
    from ragbot.course.models import WidgetInteractionEvent
    from ragbot.retrieval.base import Retriever

PROMPT_VERSION = "v2"
RRF_K = 60
# Metadata keys fetched with each match, one per RetrievedChunk field below. Stored by ingest for
# slides, transcripts and images; a key a Chunk lacks comes back as its field's default.
RICH_RETRIEVAL_FIELDS = [
    "source",
    "doc_type",
    "session",
    "file",
    "source_url",
    "page_start",
    "page_end",
    "heading",
    "title",
    "video_id",
    "channel",
    "duration",
    "chunk_no",
    "chunk_count",
    "courses",
    "page",
]
RETRIEVAL_FIELDS = ["text", "source_kind", "module", "image_path", *RICH_RETRIEVAL_FIELDS]
# Reasoning and answer share max_tokens. This is the documented default when thinking is on.
MAX_OUTPUT_TOKENS = 65_536
REFUSAL = "The course material does not contain the answer to this question."
USED_EXCERPTS_LINE = re.compile(r"^[ \t]*Used excerpts:[ \t]*(?P<numbers>[^\n]*)$", re.IGNORECASE | re.MULTILINE)

SYSTEM_PROMPT = f"""You answer questions about one university course. Version {PROMPT_VERSION}.

Rules:
1. Answer only from the course excerpts in the user message. Do not use outside knowledge, even if you know the answer.
2. If the excerpts do not answer the question, reply with exactly this sentence and nothing else: "{REFUSAL}"
3. Write plain text. Do not add citations, bracketed markers, footnotes, or a list of sources. Do not name the excerpts.
4. Keep the answer short and direct.
5. If you give an answer (not the refusal sentence), end your reply with one more line, in exactly this form: "Used excerpts: 2, 5", listing the numbers (the n attribute) of the excerpts your answer relied on, or "Used excerpts: none" if you relied on none. A program reads this line and removes it before the answer is shown. Do not mention it in the answer."""


class AskError(RuntimeError):
    """An owner-facing failure. The message says what happened and what to do."""


class IndexNotReadyError(AskError):
    """The index or namespace is missing or holds no Chunks."""


class RerankError(AskError):
    """The hosted reranker failed. No answer was generated; the message says why."""


class ProviderUnavailableError(AskError):
    """A provider could not be reached, or failed on its side (connection, timeout, 5xx). Nothing was
    answered. Retry later."""


PINECONE_UNAVAILABLE_MESSAGE = (
    "Pinecone is unavailable (connection failed, timed out, or server error). Nothing was answered. Retry later."
)
LITHOSAI_UNAVAILABLE_MESSAGE = "LithosAI could not be reached (connection failed or timed out). Nothing was answered. Check the network, then retry."


EMPTY_INDEX_MESSAGE = "Pinecone index '{index}' has no Chunks in namespace '{namespace}'. Run `ragbot ingest` first."
MISSING_INDEX_MESSAGE = (
    "Pinecone index '{index}' or its namespace '{namespace}' does not exist. Run `ragbot ingest` first."
)
EMPTY_LOCAL_CORPUS_MESSAGE = (
    "The local corpus has no Chunks: prepared/chunks.jsonl and prepared/transcripts/chunks.jsonl are missing or "
    "empty under the corpus root. Nothing was answered."
)


@dataclass(frozen=True)
class ImageRef:
    """A slide image the answer relied on. ``id`` is the image Chunk's stable ID, which is its
    served path; ``served_path`` is that path relative to the corpus root. No citation fields."""

    id: str
    served_path: str


@dataclass(frozen=True)
class Answer:
    text: str
    images: list[ImageRef] = field(default_factory=list)
    prompt_version: str = PROMPT_VERSION
    model: str = ""
    # The reranked chunks that reached generation, best first. Empty when the model was not called.
    chunks: list[RetrievedChunk] = field(default_factory=list)


@dataclass(frozen=True)
class Turn:
    """One completed exchange from earlier in a chat. Only the question and answer text are kept."""

    question: str
    answer: str


@dataclass(frozen=True)
class RetrievedChunk:
    id: str
    text: str
    source_kind: SourceKind
    module: str
    image_path: str = ""  # set on image Chunks only: the slide image's served path
    source: str = ""  # the Source ID (GLOSSARY): the slide document or transcript video the Chunk is from
    doc_type: str = ""
    session: str = ""
    file: str = ""
    source_url: str = ""
    page_start: int | None = None
    page_end: int | None = None
    heading: str = ""
    title: str = ""
    video_id: str = ""
    channel: str = ""
    duration: str = ""
    chunk_no: int | None = None
    chunk_count: int | None = None
    courses: str = ""  # comma-joined as stored; the composer splits it
    page: int | None = None


@dataclass(frozen=True)
class Usage:
    """Token counts and estimated cost of one generation call. Zero (and ``cost_usd`` None) when the
    response carried no usage. The cost is None when the model's rates are not in the table."""

    input_tokens: int = 0
    cached_input_tokens: int = 0
    output_tokens: int = 0
    reasoning_tokens: int = 0
    cost_usd: float | None = None


@dataclass(frozen=True)
class AnswerTrace:
    """``ask`` plus what it took: the excerpts the model declared used (1-based, in excerpt order),
    the generation Usage, and the text that was searched for. ``used_indices`` is empty for a refusal."""

    answer: Answer
    used_indices: tuple[int, ...]
    usage: Usage
    search_query: str


def ask(
    question: str,
    session_filters: Mapping[str, str | Sequence[str]] | None = None,
    *,
    settings: Settings | None = None,
    history: Sequence[Turn] = (),
    on_phase: Callable[[str], None] | None = None,
    retriever: Retriever | None = None,
) -> Answer:
    """Answer ``question`` from the indexed Chunks only. Raises AskError or MissingKeyError.

    ``on_phase`` is told "retrieving" and then "generating" so a caller can show progress. The
    reranking phase is not reported here; ``ask_with_metadata`` reports it. ``retriever`` is
    ``ask_with_metadata``'s.
    """
    on_phase = on_phase or _no_phase

    def without_reranking(phase: str) -> None:
        if phase != "reranking":
            on_phase(phase)

    return ask_with_metadata(
        question, session_filters, settings=settings, history=history, on_phase=without_reranking, retriever=retriever
    ).answer


def ask_with_metadata(
    question: str,
    session_filters: Mapping[str, str | Sequence[str]] | None = None,
    *,
    settings: Settings | None = None,
    history: Sequence[Turn] = (),
    on_phase: Callable[[str], None] | None = None,
    retriever: Retriever | None = None,
) -> AnswerTrace:
    """Answer ``question`` like ``ask`` and return the AnswerTrace. Raises AskError or MissingKeyError.

    ``on_phase`` is told "retrieving", then "reranking" just before the reranker runs, then
    "generating". A refusal from an empty candidate list stops after "retrieving".

    ``retriever`` is for offline mode only, where it replaces hybrid search and the reranker and serves the
    tutor's lookups; None means ``LocalCorpusRetriever`` over the committed corpus. Live mode always runs the
    Pinecone pipeline.

    Live, ``session_filters`` reach Pinecone as ``metadata_filter`` renders them, so pass stored values, as
    ``filters.session_filters`` builds them: raw module names and glossary source kinds, and no None value (a
    canonical module slug would match nothing). Offline the retriever reads them, where a slug stands for its raw
    module names and a None value sets no condition (``ragbot.retrieval.base.module_names``); a search keyed by slug
    in both modes goes through ``ragbot.retrieval.build_retriever``.
    """
    if settings is None:
        settings = Settings.from_env(os.environ)
    require_keys(settings)
    on_phase = on_phase or _no_phase
    if settings.offline:  # never reach Pinecone or LithosAI in offline mode
        return _ask_offline(question, session_filters, settings, history, on_phase, retriever)

    with logfire.span(
        "ask",
        question=question,
        model=settings.answer_model,
        prompt_version=PROMPT_VERSION,
        filters=dict(session_filters or {}),
        turns=len(history),
    ):
        on_phase("retrieving")
        search_query = retrieval_query(question, history)
        with _pinecone_errors(settings):
            client = Pinecone(api_key=settings.pinecone_api_key)
            index = client.index(name=settings.index_name)
            candidates = hybrid_candidates(
                index,
                namespace=settings.namespace,
                question=search_query,
                metadata_filter=metadata_filter(session_filters),
                fetch_k=settings.candidates,
            )
            # An empty namespace is reported as empty, with or without a filter. Only a filter that
            # matches nothing in a non-empty namespace is a refusal.
            if not candidates and not _namespace_has_chunks(index, settings.namespace):
                raise IndexNotReadyError(
                    EMPTY_INDEX_MESSAGE.format(index=settings.index_name, namespace=settings.namespace)
                )

        if not candidates:
            return AnswerTrace(
                answer=Answer(text=REFUSAL, prompt_version=PROMPT_VERSION, model=settings.answer_model),
                used_indices=(),
                usage=Usage(),
                search_query=search_query,
            )

        on_phase("reranking")
        with logfire.span(
            "rerank", input_ids=[candidate.id for candidate in candidates], top_n=settings.top_n
        ) as rerank_span:
            chunks = select_for_generation(client, search_query, candidates, settings.top_n)
            rerank_span.set_attribute("reranked_ids", [chunk.id for chunk in chunks])

        llm = lithosai_client(settings.lithosai_api_key)
        on_phase("generating")
        text, used, usage = generate_with_usage(llm, settings, question, chunks, history)
        # A refusal declares no excerpts: no images and no used indices, whatever the model listed.
        declared = () if text == REFUSAL else used
        answer = Answer(
            text=text,
            images=supporting_images(chunks, declared),
            prompt_version=PROMPT_VERSION,
            model=settings.answer_model,
            chunks=chunks,
        )
        return AnswerTrace(answer=answer, used_indices=declared, usage=usage, search_query=search_query)


def _ask_offline(
    question: str,
    session_filters: Mapping[str, str | Sequence[str]] | None,
    settings: Settings,
    history: Sequence[Turn],
    on_phase: Callable[[str], None],
    retriever: Retriever | None,
) -> AnswerTrace:
    """``ask_with_metadata`` in offline mode: the live pipeline's phases, ``ask`` span and refusal, with
    ``retriever`` (default: the local corpus) in place of Pinecone and the offline tutor model in place of
    LithosAI. ``Answer.model`` is the model that answers in this mode. Raises IndexNotReadyError when the local
    corpus holds no Chunk at all, as live ``ask`` does for an empty namespace."""
    # Imported here: ragbot.ai and ragbot.retrieval import this module, so a module-level import would be circular.
    from ragbot.ai.provider import build_model
    from ragbot.retrieval import LocalCorpusRetriever, build_retriever

    chosen = retriever if retriever is not None else build_retriever(settings)
    model = build_model(settings, role="tutor")
    with logfire.span(
        "ask",
        question=question,
        model=model.model_name,
        prompt_version=PROMPT_VERSION,
        filters=dict(session_filters or {}),
        turns=len(history),
    ) as span:
        on_phase("retrieving")
        search_query = retrieval_query(question, history)
        result = chosen.search(
            search_query, session_filters=session_filters, candidates=settings.candidates, top_n=settings.top_n
        )
        span.set_attribute("backend", result.backend)
        # As live: a corpus with no Chunks at all is reported as such; a search that matches nothing is a refusal.
        if not result.chunks and isinstance(chosen, LocalCorpusRetriever) and not chosen.chunk_count():
            raise IndexNotReadyError(EMPTY_LOCAL_CORPUS_MESSAGE)
        if not result.chunks:
            return AnswerTrace(
                answer=Answer(text=REFUSAL, prompt_version=PROMPT_VERSION, model=model.model_name),
                used_indices=(),
                usage=Usage(),
                search_query=search_query,
            )

        on_phase("reranking")  # the retriever's order is final: no hosted reranker offline
        chunks = list(result.chunks)
        on_phase("generating")
        text, used, usage = generate_with_agent(
            settings, question, chunks, history, retriever=chosen, session_filters=session_filters, model=model
        )
        declared = () if text == REFUSAL else used
        answer = Answer(
            text=text,
            images=supporting_images(chunks, declared),
            prompt_version=PROMPT_VERSION,
            model=model.model_name,
            chunks=chunks,
        )
        return AnswerTrace(answer=answer, used_indices=declared, usage=usage, search_query=search_query)


def _namespace_has_chunks(index: Any, namespace: str) -> bool:
    """True when the namespace holds at least one vector. Counts are eventually consistent."""
    summary = index.describe_index_stats().namespaces.get(namespace)
    return summary is not None and summary.vector_count > 0


def retrieval_query(question: str, history: Sequence[Turn]) -> str:
    """The text searched for. A follow-up is searched with the previous question in front, so a
    pronoun such as "it" resolves to the topic that was asked about. No extra model call."""
    if not history:
        return question
    return f"{history[-1].question}\n{question}"


def _no_phase(phase: str) -> None:
    """Default progress callback: report nothing."""


def rrf_fuse(rankings: list[list[str]], k: int = RRF_K) -> list[str]:
    """Reciprocal Rank Fusion: score = sum over lists of 1 / (k + rank), best first."""
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, chunk_id in enumerate(ranking, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=lambda chunk_id: scores[chunk_id], reverse=True)


@dataclass(frozen=True)
class HybridSearch:
    """One hybrid search: the dense and the sparse match ids as Pinecone ranked them, the RRF-fused ids (the
    top ``fetch_k``), and the fused Chunks in that order."""

    dense_ids: tuple[str, ...]
    sparse_ids: tuple[str, ...]
    fused_ids: tuple[str, ...]
    chunks: list[RetrievedChunk]


def hybrid_candidates(
    index: Any,
    *,
    namespace: str,
    question: str,
    metadata_filter: dict[str, Any] | None,
    fetch_k: int,
) -> list[RetrievedChunk]:
    """Dense and sparse searches with the same filter, fused by RRF, top ``fetch_k``."""
    return hybrid_search(
        index, namespace=namespace, question=question, metadata_filter=metadata_filter, fetch_k=fetch_k
    ).chunks


def hybrid_search(
    index: Any,
    *,
    namespace: str,
    question: str,
    metadata_filter: dict[str, Any] | None,
    fetch_k: int,
    backend: str | None = None,
) -> HybridSearch:
    """``hybrid_candidates`` with the ranked ids of each search kept. ``backend``, when given, is recorded on the
    ``retrieval`` span (``ragbot.retrieval.pinecone`` names itself; ``ask`` passes none)."""
    opened: dict[str, Any] = {"namespace": namespace, "fetch_k": fetch_k}
    if backend is not None:
        opened["backend"] = backend
    with logfire.span("retrieval", **opened) as span:
        dense = index.documents.search(
            namespace=namespace,
            score_by=[EmbedQuery(field="text", query=question)],
            top_k=fetch_k,
            include_fields=RETRIEVAL_FIELDS,
            filter=metadata_filter,
        ).matches
        sparse = index.documents.search(
            namespace=namespace,
            score_by=[SparseEmbedQuery(field="text", query=question)],
            top_k=fetch_k,
            include_fields=RETRIEVAL_FIELDS,
            filter=metadata_filter,
        ).matches

        by_id: dict[str, Any] = {}
        for match in [*dense, *sparse]:
            by_id.setdefault(match.id, match)
        fused = rrf_fuse([[match.id for match in dense], [match.id for match in sparse]])[:fetch_k]
        span.set_attributes(
            {
                "dense_ids": [match.id for match in dense],
                "sparse_ids": [match.id for match in sparse],
                "fused_ids": fused,
            }
        )
    return HybridSearch(
        dense_ids=tuple(match.id for match in dense),
        sparse_ids=tuple(match.id for match in sparse),
        fused_ids=tuple(fused),
        chunks=[_retrieved_chunk(by_id[chunk_id]) for chunk_id in fused],
    )


def select_for_generation(
    client: Any, question: str, candidates: list[RetrievedChunk], top_n: int
) -> list[RetrievedChunk]:
    """Rerank seam: the hosted reranker orders ``candidates``; the best ``top_n`` are returned.

    ``top_n`` is capped at the candidate count so the request never asks for more results than
    it sent documents.
    """
    with _rerank_errors():
        result = client.inference.rerank(
            model=RERANK_MODEL,
            query=question,
            documents=[{"text": chunk.text} for chunk in candidates],
            rank_fields=["text"],
            top_n=min(top_n, len(candidates)),
            return_documents=False,
            parameters={"truncate": "END"},
        )
    return [candidates[ranked.index] for ranked in result.data][:top_n]


def build_messages(question: str, chunks: list[RetrievedChunk], history: Sequence[Turn] = ()) -> list[dict[str, str]]:
    excerpts = "\n\n".join(
        f'<excerpt n="{number}" source_kind="{chunk.source_kind}" module="{chunk.module}">\n{chunk.text}\n</excerpt>'
        for number, chunk in enumerate(chunks, start=1)
    )
    user = f"Course excerpts:\n\n{excerpts}\n\nQuestion: {question}"
    earlier: list[dict[str, str]] = []
    for turn in history:
        earlier.append({"role": "user", "content": turn.question})
        earlier.append({"role": "assistant", "content": turn.answer})
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        *earlier,
        {"role": "user", "content": user},
    ]


def generate(
    llm: Any,
    settings: Settings,
    question: str,
    chunks: list[RetrievedChunk],
    history: Sequence[Turn] = (),
) -> tuple[str, tuple[int, ...]]:
    """Return the answer text and the 1-based numbers of the excerpts the model declared used."""
    text, used, _ = generate_with_usage(llm, settings, question, chunks, history)
    return text, used


def generate_with_usage(
    llm: Any,
    settings: Settings,
    question: str,
    chunks: list[RetrievedChunk],
    history: Sequence[Turn] = (),
) -> tuple[str, tuple[int, ...], Usage]:
    """``generate`` plus the Usage of that one model call. Usage is zero when the response had none."""
    with logfire.span(
        "generation",
        model=settings.answer_model,
        prompt_version=PROMPT_VERSION,
        excerpts=len(chunks),
        turns=len(history),
    ) as span:
        try:
            response = llm.chat.completions.create(
                model=settings.answer_model,
                messages=build_messages(question, chunks, history),
                max_tokens=MAX_OUTPUT_TOKENS,
                extra_body={"thinking": {"type": "enabled"}},
            )
        except openai.APIConnectionError as err:  # also covers APITimeoutError
            raise ProviderUnavailableError(LITHOSAI_UNAVAILABLE_MESSAGE) from err
        except openai.APIStatusError as err:
            raise _lithosai_error(err, settings) from err
        measured = _measure_usage(response.usage, settings.answer_model)
        if measured is not None:
            _record_usage(span, measured)
        usage = Usage() if measured is None else measured

        choice = response.choices[0]
        if choice.finish_reason == "length":
            raise AskError(OUT_OF_OUTPUT_TOKENS)
        # Only `content` is read. The reasoning in `reasoning_content` never reaches the answer text.
        text, used = split_declared_excerpts(choice.message.content or "", len(chunks))
        if not text:
            raise AskError("The answer model returned no answer text. Ask the question again.")
        return text, used, usage


# What a learner is told when a reply is cut off by the output token limit, on either generation path.
OUT_OF_OUTPUT_TOKENS = (
    "The answer model ran out of output tokens before it finished. Reasoning and the answer "
    "share max_tokens, so the answer was cut off. Ask a narrower question."
)


def generate_with_agent(
    settings: Settings,
    question: str,
    chunks: Sequence[RetrievedChunk],
    history: Sequence[Turn] = (),
    *,
    retriever: Retriever,
    session_filters: Mapping[str, str | Sequence[str]] | None = None,
    lesson_context: LessonStepContext | None = None,
    widget_interaction: WidgetInteractionEvent | None = None,
    model: Model | None = None,
    step_interaction_count: int | None = None,
    shown_widgets: Sequence[str] = (),
) -> tuple[str, tuple[int, ...], Usage]:
    """Generate with ``finance_tutor_agent``: the answer text, the 1-based excerpts it used, and the Usage
    of the run. ``model`` defaults to ``build_model(settings, role="tutor")``. A refusal uses no excerpts.

    ``retriever`` serves the agent's ``fetch_additional_excerpts`` tool, held to the turn's ``session_filters``
    (``ragbot.retrieval.base.scoped``): a chat filtered to one course or source kind never draws supplementary
    excerpts from another. ``lesson_context`` and ``widget_interaction`` make it a lesson-step turn; then
    ``step_interaction_count`` (the learner's widget interactions on the step, None when not tracked) and
    ``shown_widgets`` (the widgets already shown on the step, least recently shown first) are the tutor's
    (``TutorDeps``): a repeated question is noticed, and a confused learner gets a visual not seen yet. Raises
    AskError (ProviderUnavailableError when LithosAI cannot be reached) or MissingKeyError (live mode without
    LITHOSAI_API_KEY)."""
    # Imported here: ragbot.ai and ragbot.retrieval import this module, so a module-level import would be circular.
    from pydantic_ai.exceptions import (
        AgentRunError,
        ModelAPIError,
        ModelConnectionError,
        ModelHTTPError,
        ModelRequestTimeout,
        OutputTokenLimitExceeded,
    )

    from ragbot.ai.agents import run_tutor_turn
    from ragbot.ai.deps import TutorDeps
    from ragbot.ai.provider import build_model
    from ragbot.retrieval.base import scoped

    chosen = model if model is not None else build_model(settings, role="tutor")
    deps = TutorDeps(
        settings=settings,
        retriever=scoped(retriever, session_filters),
        chunks=tuple(chunks),
        lesson_context=lesson_context,
        widget_interaction=widget_interaction,
        history=tuple(history),
        step_interaction_count=step_interaction_count,
        shown_widgets=tuple(shown_widgets),
    )
    with logfire.span(
        "generation",
        model=chosen.model_name,
        prompt_version=PROMPT_VERSION,
        excerpts=len(chunks),
        turns=len(history),
    ) as span:
        try:
            turn = run_tutor_turn(deps, question, model=chosen)
        except (ModelConnectionError, ModelRequestTimeout) as err:
            raise ProviderUnavailableError(LITHOSAI_UNAVAILABLE_MESSAGE) from err
        except ModelHTTPError as err:
            raise _status_error(err.status_code, _error_dict(err.body), err.message, settings) from err
        except ModelAPIError as err:
            raise AskError(f"LithosAI request failed: {err.message}") from err
        except OutputTokenLimitExceeded as err:  # the output tool call was cut off: say so, as generate does
            raise AskError(OUT_OF_OUTPUT_TOKENS) from err
        except AgentRunError as err:
            raise AskError(
                f"The answer model did not return a valid answer ({err.message}). Ask the question again."
            ) from err
        usage = _agent_usage(turn.usage, turn.model_name)
        _record_usage(span, usage)
        output = turn.output
        used = () if output.is_refusal else tuple(output.used_excerpt_numbers)
        return output.answer_markdown, used, usage


def _agent_usage(run_usage: RunUsage, model: str) -> Usage:
    """The Usage of an agent run: its token counts, and an estimated cost when the model's rates are known
    (never for an offline model)."""
    reasoning = run_usage.output_reasoning_tokens or int(run_usage.details.get("reasoning_tokens", 0))
    return Usage(
        input_tokens=run_usage.input_tokens,
        cached_input_tokens=run_usage.cache_read_tokens,
        output_tokens=run_usage.output_tokens,
        reasoning_tokens=reasoning,
        cost_usd=estimate_cost_usd(
            model,
            input_tokens=run_usage.input_tokens,
            cached_input_tokens=run_usage.cache_read_tokens,
            output_tokens=run_usage.output_tokens,
        ),
    )


def split_declared_excerpts(content: str, excerpt_count: int) -> tuple[str, tuple[int, ...]]:
    """Split the model's content into the answer text and the excerpts it declared used.

    The last ``Used excerpts:`` line gives the numbers; numbers outside 1..excerpt_count are
    dropped. Every such line is removed from the text. With no line, the text is the whole
    content and nothing is declared used.
    """
    matches = list(USED_EXCERPTS_LINE.finditer(content))
    if not matches:
        return content.strip(), ()
    numbers = (int(number) for number in re.findall(r"\d+", matches[-1].group("numbers")))
    used = tuple(sorted({number for number in numbers if 1 <= number <= excerpt_count}))
    return USED_EXCERPTS_LINE.sub("", content).strip(), used


def supporting_images(chunks: Sequence[RetrievedChunk], used: Sequence[int]) -> list[ImageRef]:
    """ImageRefs for the Chunks with a picture among the declared-used excerpts, in excerpt order: an image
    Chunk, or a slide Chunk linked to its page's PNG (a non-empty ``image_path``). A transcript has none."""
    return [
        ImageRef(id=chunks[number - 1].id, served_path=chunks[number - 1].image_path)
        for number in used
        if chunks[number - 1].source_kind in ("slide", "image") and chunks[number - 1].image_path.strip()
    ]


def _measure_usage(response_usage: Any, model: str) -> Usage | None:
    """The Usage of one response: token counts, and an estimated cost when the model's rates are known.
    None when the response carried no usage. This is the only place the numbers are read."""
    if response_usage is None:
        return None
    details = response_usage.completion_tokens_details
    prompt_details = response_usage.prompt_tokens_details
    input_tokens = response_usage.prompt_tokens
    cached_input_tokens = (prompt_details.cached_tokens if prompt_details else 0) or 0
    output_tokens = response_usage.completion_tokens
    return Usage(
        input_tokens=input_tokens,
        cached_input_tokens=cached_input_tokens,
        output_tokens=output_tokens,
        reasoning_tokens=((details.reasoning_tokens if details else 0) or 0),
        cost_usd=estimate_cost_usd(
            model,
            input_tokens=input_tokens,
            cached_input_tokens=cached_input_tokens,
            output_tokens=output_tokens,
        ),
    )


def _record_usage(span: Any, usage: Usage) -> None:
    """Put a Usage on the generation span. The span and the returned Usage are the same object's fields."""
    attributes: dict[str, Any] = {
        "input_tokens": usage.input_tokens,
        "output_tokens": usage.output_tokens,
        "reasoning_tokens": usage.reasoning_tokens,
        "cached_input_tokens": usage.cached_input_tokens,
    }
    if usage.cost_usd is not None:
        attributes["cost_usd"] = usage.cost_usd
    span.set_attributes(attributes)


def metadata_filter(session_filters: Mapping[str, str | Sequence[str]] | None) -> dict[str, Any] | None:
    """Render session filters as a Pinecone metadata filter.

    A string is an exact match (``$eq``). A sequence of strings matches any of its
    values (``$in``). Several filters are combined with ``$and``.
    """
    if not session_filters:
        return None
    clauses = [_clause(name, value) for name, value in session_filters.items()]
    return clauses[0] if len(clauses) == 1 else {"$and": clauses}


def _clause(name: str, value: str | Sequence[str]) -> dict[str, Any]:
    if isinstance(value, str):
        return {name: {"$eq": value}}
    return {name: {"$in": list(value)}}


def _retrieved_chunk(match: Any) -> RetrievedChunk:
    return RetrievedChunk(
        id=match.id,
        text=match.get("text") or "",
        source_kind=cast(SourceKind, match.get("source_kind") or ""),
        module=match.get("module") or "",
        image_path=match.get("image_path") or "",
        source=_str_field(match, "source"),
        doc_type=_str_field(match, "doc_type"),
        session=_str_field(match, "session"),
        file=_str_field(match, "file"),
        source_url=_str_field(match, "source_url"),
        page_start=_int_field(match, "page_start"),
        page_end=_int_field(match, "page_end"),
        heading=_str_field(match, "heading"),
        title=_str_field(match, "title"),
        video_id=_str_field(match, "video_id"),
        channel=_str_field(match, "channel"),
        duration=_str_field(match, "duration"),
        chunk_no=_int_field(match, "chunk_no"),
        chunk_count=_int_field(match, "chunk_count"),
        courses=_str_field(match, "courses"),
        page=_int_field(match, "page"),
    )


def _str_field(match: Any, key: str) -> str:
    """A metadata string, or "" when it is missing or not a string."""
    value = match.get(key)
    return value if isinstance(value, str) else ""


def _int_field(match: Any, key: str) -> int | None:
    """A metadata integer, or None when it is missing or not an integer (a bool is not one)."""
    value = match.get(key)
    return value if isinstance(value, int) and not isinstance(value, bool) else None


@contextmanager
def _pinecone_errors(settings: Settings):
    index_name, namespace = settings.index_name, settings.namespace
    try:
        yield
    except NotFoundError as err:
        raise IndexNotReadyError(MISSING_INDEX_MESSAGE.format(index=index_name, namespace=namespace)) from err
    except RateLimitError as err:
        raise AskError(
            "Pinecone rate limit or monthly quota hit. Nothing was answered. Retry later, or check the "
            "Pinecone console usage."
        ) from err
    except ForbiddenError as err:
        raise AskError(
            "Pinecone refused the request (403). This is usually an object or plan limit on the account. "
            "Check the Pinecone console."
        ) from err
    except UnauthorizedError as err:
        raise AskError("Pinecone rejected PINECONE_API_KEY (401). Check the key.") from err
    except (PineconeConnectionError, PineconeTimeoutError, ServiceError) as err:
        raise ProviderUnavailableError(PINECONE_UNAVAILABLE_MESSAGE) from err


@contextmanager
def _rerank_errors():
    """Map reranker failures to RerankError. Kept apart from _pinecone_errors: there, a 404 means
    the index is missing; here it means the model name is not served."""
    try:
        yield
    except RateLimitError as err:
        raise RerankError(
            f"Pinecone rerank rate limit or monthly quota hit (model {RERANK_MODEL!r}). Nothing was "
            "answered. Retry later, or check the Pinecone console usage."
        ) from err
    except ForbiddenError as err:
        raise RerankError(
            f"Pinecone refused the rerank model {RERANK_MODEL!r} (403). The project may not be authorized "
            "for it, or the model may be deprecated. Check the Pinecone console."
        ) from err
    except NotFoundError as err:
        raise RerankError(
            f"Pinecone does not serve the rerank model {RERANK_MODEL!r} (404). Check the model name."
        ) from err
    except UnauthorizedError as err:
        raise RerankError("Pinecone rejected PINECONE_API_KEY on the rerank call (401). Check the key.") from err
    except PineconeError as err:
        status = getattr(err, "status_code", None)
        raise RerankError(
            f"Pinecone rerank failed ({status if status is not None else 'no status'}): {err}. "
            "Nothing was answered. Retry later."
        ) from err


def _lithosai_error(err: openai.APIStatusError, settings: Settings) -> AskError:
    return _status_error(err.status_code, _error_body(err), err.message, settings)


def _status_error(status_code: int, error: Mapping[str, Any], message: str, settings: Settings) -> AskError:
    """The owner-facing AskError for a LithosAI HTTP error, from either client: the OpenAI SDK's
    APIStatusError or Pydantic AI's ModelHTTPError."""
    code, kind = error.get("code"), error.get("type")
    if status_code == 402:
        return AskError(
            "LithosAI credit or quota is used up (insufficient_quota). Top up the LithosAI balance, then retry. "
            "This is not retried automatically."
        )
    if status_code == 429 and code == "provider_overloaded":
        return AskError("LithosAI model is overloaded (provider_overloaded). Retry in a few minutes.")
    if status_code == 429:
        return AskError(f"LithosAI rate limit hit ({kind or 'unknown'} limit, rate_limit_exceeded). Retry later.")
    if status_code == 401:
        return AskError("LithosAI rejected LITHOSAI_API_KEY (401). Check the key.")
    if status_code == 404 and code == "model_not_found":
        return AskError(f"LithosAI does not know model {settings.answer_model!r}. Check RAGBOT_ANSWER_MODEL.")
    return AskError(f"LithosAI request failed ({status_code}): {code or message}")


def _error_body(err: openai.APIStatusError) -> dict[str, Any]:
    return _error_dict(err.body)


def _error_dict(body: object) -> dict[str, Any]:
    """The provider's error object: the body's "error" member when it has one, else the body itself."""
    outer = body if isinstance(body, dict) else {}
    inner = outer.get("error", outer)
    return inner if isinstance(inner, dict) else {}


__all__ = [
    "Answer",
    "AnswerTrace",
    "AskError",
    "ImageRef",
    "IndexNotReadyError",
    "OUT_OF_OUTPUT_TOKENS",
    "PROMPT_VERSION",
    "ProviderUnavailableError",
    "REFUSAL",
    "Turn",
    "Usage",
    "ask",
    "ask_with_metadata",
    "generate_with_agent",
    "rrf_fuse",
]
