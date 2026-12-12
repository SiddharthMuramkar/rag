"""Eval harness: run the golden set through the tutor, score recall and grounding, write a summary.

Seams: ``run_eval(items, *, settings, ask_fn=None, llm=None, retriever=None) -> dict``,
``arun_eval(...) -> dict``, ``write_summary``, ``load_golden_set``, and ``check_eval_thresholds``.

Per question:
  1. Answer generation runs through ``ask_fn`` when supplied, through ``retriever`` + ``finance_tutor_agent``
     when a ``Retriever`` override is supplied (allowing ``LocalCorpusRetriever`` to pair with live Vercel AI
     Gateway without Pinecone), or through the default pipeline. The answer's ``chunks`` are the top chunks
     that reached generation.
  2. Recall at the cutoff (``settings.top_n``, 8 by default): the share of expected Chunk IDs that are among
     those chunks. Out-of-corpus questions have no expected Chunks, so no recall.
  3. Grounded yes/no: a refusal is grounded by definition and makes no judge call. Any other answer is judged
     by ``eval_grounding_judge_agent`` (``ragbot.ai``) using the same excerpts the tutor saw — both offline
     (deterministic offline judge) and live (Vercel AI Gateway or LithosAI). Passing an explicit ``llm`` keeps
     the legacy completions seam for ``FakeJudgeLLM`` unit tests.

All items in one ``arun_eval`` / ``run_eval`` call share a single ``ModelPool`` so live runs reuse one
HTTP/2 client across every tutor and judge request and close it cleanly on exit. A failed question or judge
call is recorded on its row and the run continues. Failed rows are left out of the recall and grounding
averages and counted under ``errors``.
"""

from __future__ import annotations

import asyncio
import inspect
import json
import sys
from collections.abc import Awaitable, Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import httpx2
import logfire
import openai

from ragbot.answer import (
    EMPTY_LOCAL_CORPUS_MESSAGE,
    OUT_OF_OUTPUT_TOKENS,
    PROMPT_VERSION,
    REFUSAL,
    Answer,
    AskError,
    IndexNotReadyError,
    ProviderUnavailableError,
    RetrievedChunk,
    ask,
    supporting_images,
)
from ragbot.config import REPO_ROOT, Settings, provider_label, require_keys, resolve_provider

if TYPE_CHECKING:
    from pydantic_ai.models import Model

    from ragbot.retrieval.base import Retriever

DEFAULT_GOLDEN_PATH = REPO_ROOT / "eval" / "golden_set.json"
DEFAULT_SUMMARY_PATH = REPO_ROOT / "eval" / "summary.json"
JUDGE_MAX_TOKENS = 256  # one word of output for legacy FakeJudgeLLM seam
DEFAULT_LIVE_MAX_CONCURRENCY = 4
DEFAULT_HTTP_TIMEOUT_SECONDS = 60.0
DEFAULT_HTTP_CONNECT_TIMEOUT_SECONDS = 10.0
DEFAULT_ITEM_TIMEOUT_SECONDS = 90.0

JUDGE_SYSTEM_PROMPT = (
    "You check whether an answer is grounded in course excerpts. Reply with exactly one word: yes or no. "
    "Reply yes only if every factual claim in the answer is supported by the excerpts. Otherwise reply no."
)

# Retained so arun_eval detects when a test monkeypatches ``ragbot.eval.ask``.
_DEFAULT_ASK = ask


@dataclass(frozen=True)
class GoldenItem:
    id: str
    question: str
    expected_chunk_ids: list[str]
    out_of_corpus: bool
    source_kind: str  # the golden file's "kind" field: slide, transcript or image
    notes: str


def load_golden_set(path: Path = DEFAULT_GOLDEN_PATH) -> list[GoldenItem]:
    with Path(path).open(encoding="utf-8") as fh:
        raw = json.load(fh)
    return [
        GoldenItem(
            id=row["id"],
            question=row["question"],
            expected_chunk_ids=list(row["expected_chunk_ids"]),
            out_of_corpus=bool(row["out_of_corpus"]),
            source_kind=row["kind"],
            notes=row["notes"],
        )
        for row in raw
    ]


async def arun_eval(
    items: Sequence[GoldenItem],
    *,
    settings: Settings,
    ask_fn: Callable[..., Answer | Awaitable[Answer]] | None = None,
    llm: Any | None = None,
    retriever: Retriever | None = None,
    max_concurrency: int = DEFAULT_LIVE_MAX_CONCURRENCY,
    item_timeout_seconds: float = DEFAULT_ITEM_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Ask every item asynchronously, score it, and return the summary dict.

    Reuses a single ``ModelPool`` across all golden items (tutor and judge). Passing ``retriever``
    bypasses Pinecone so ``LocalCorpusRetriever`` can pair with live Vercel AI Gateway without
    ``PINECONE_API_KEY``. Raises ``MissingKeyError`` before any call.
    """
    if max_concurrency < 1:
        raise ValueError("max_concurrency must be >= 1")
    if item_timeout_seconds <= 0:
        raise ValueError("item_timeout_seconds must be > 0")
    _require_eval_keys(settings, retriever=retriever)
    from ragbot.ai.provider import ModelPool
    from ragbot.retrieval.local import LocalCorpusRetriever

    cutoff = settings.top_n
    custom_ask: Callable[..., Answer | Awaitable[Answer]] | None = (
        ask_fn if ask_fn is not None else (ask if ask is not _DEFAULT_ASK else None)
    )
    resolved_retriever = retriever
    if custom_ask is None and resolved_retriever is None and settings.offline:
        from ragbot.retrieval import build_retriever

        resolved_retriever = build_retriever(settings)
    if isinstance(resolved_retriever, LocalCorpusRetriever):
        resolved_retriever.load()

    async with ModelPool(settings) as pool:
        if pool.http_client is not None:
            pool.http_client.timeout = httpx2.Timeout(
                DEFAULT_HTTP_TIMEOUT_SECONDS,
                connect=DEFAULT_HTTP_CONNECT_TIMEOUT_SECONDS,
            )
        tutor_model = pool.model("tutor") if custom_ask is None else None
        judge_model = pool.model("judge") if llm is None else None
        if settings.offline:
            rows = [
                await _aevaluate_item(
                    item,
                    settings=settings,
                    custom_ask=custom_ask,
                    retriever=resolved_retriever,
                    tutor_model=tutor_model,
                    judge_model=judge_model,
                    llm=llm,
                    cutoff=cutoff,
                    item_timeout_seconds=item_timeout_seconds,
                )
                for item in items
            ]
        else:
            semaphore = asyncio.Semaphore(max_concurrency)
            total = len(items)
            completed = 0

            async def _eval_guarded(item: GoldenItem) -> dict[str, Any]:
                nonlocal completed
                async with semaphore:
                    row = await _aevaluate_item(
                        item,
                        settings=settings,
                        custom_ask=custom_ask,
                        retriever=resolved_retriever,
                        tutor_model=tutor_model,
                        judge_model=judge_model,
                        llm=llm,
                        cutoff=cutoff,
                        item_timeout_seconds=item_timeout_seconds,
                    )
                completed += 1
                err_suffix = f" err={str(row['error']).splitlines()[0][:80]}" if row["error"] is not None else ""
                print(
                    f"[eval] {completed}/{total} id={item.id} grounded={row['grounded']} "
                    f"ok={row['error'] is None}{err_suffix}",
                    file=sys.stderr,
                    flush=True,
                )
                return row

            rows = list(await asyncio.gather(*(_eval_guarded(item) for item in items)))
    return _summarize(rows, settings, cutoff)


def run_eval(
    items: Sequence[GoldenItem],
    *,
    settings: Settings,
    ask_fn: Callable[..., Answer | Awaitable[Answer]] | None = None,
    llm: Any | None = None,
    retriever: Retriever | None = None,
    max_concurrency: int = DEFAULT_LIVE_MAX_CONCURRENCY,
    item_timeout_seconds: float = DEFAULT_ITEM_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Ask every item, score it, and return the summary dict. Raises MissingKeyError before any call."""
    return asyncio.run(
        arun_eval(
            items,
            settings=settings,
            ask_fn=ask_fn,
            llm=llm,
            retriever=retriever,
            max_concurrency=max_concurrency,
            item_timeout_seconds=item_timeout_seconds,
        )
    )


def write_summary(summary: dict[str, Any], path: Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def recall_at_cutoff(expected_chunk_ids: Sequence[str], retrieved_chunk_ids: Sequence[str]) -> float | None:
    if not expected_chunk_ids:
        return None
    found = set(retrieved_chunk_ids)
    return sum(1 for chunk_id in expected_chunk_ids if chunk_id in found) / len(expected_chunk_ids)


def check_eval_thresholds(
    summary: Mapping[str, Any],
    *,
    min_recall: float = 0.0,
    min_grounded: float = 0.0,
    max_errors: int | None = None,
) -> list[str]:
    """Return human-readable failure strings for any threshold ``summary`` misses (empty when all pass)."""
    failures: list[str] = []
    cutoff = summary.get("cutoff")
    recall_label = f"recall@{cutoff}" if cutoff is not None else "recall"
    if min_recall > 0.0:
        recall = summary.get("recall_at_cutoff")
        if recall is None:
            failures.append(f"{recall_label} is n/a (required >= {min_recall:.3f})")
        elif float(recall) < min_recall:
            failures.append(f"{recall_label} {float(recall):.3f} < min_recall {min_recall:.3f}")
    if min_grounded > 0.0:
        grounded = summary.get("grounded_rate")
        if grounded is None:
            failures.append(f"grounded_rate is n/a (required >= {min_grounded:.3f})")
        elif float(grounded) < min_grounded:
            failures.append(f"grounded_rate {float(grounded):.3f} < min_grounded {min_grounded:.3f}")
    if max_errors is not None:
        errors = int(summary.get("errors", 0))
        if errors > max_errors:
            failures.append(f"errors {errors} > max_errors {max_errors}")
    return failures


def judge_grounded(
    llm: Any,
    settings: Settings,
    question: str,
    answer_text: str,
    chunks: Sequence[RetrievedChunk],
    *,
    model: Model | None = None,
) -> bool:
    """Ask the grounding judge for a yes/no verdict. Raises AskError when the reply is not yes or no.

    ``llm=None`` asks ``eval_grounding_judge_agent`` on ``build_model(settings, role="judge")`` (or
    ``model`` when provided). Explicit ``llm`` preserves the legacy ``FakeJudgeLLM`` test seam.
    """
    if llm is None:
        return _agent_judge_grounded(settings, question, answer_text, chunks, model=model)
    return _legacy_llm_judge_grounded(llm, settings, question, answer_text, chunks)


def _legacy_llm_judge_grounded(
    llm: Any, settings: Settings, question: str, answer_text: str, chunks: Sequence[RetrievedChunk]
) -> bool:
    excerpts = "\n\n".join(f"<excerpt>\n{chunk.text}\n</excerpt>" for chunk in chunks)
    user = f"Course excerpts:\n\n{excerpts}\n\nQuestion: {question}\n\nAnswer to check:\n{answer_text}"
    try:
        response = llm.chat.completions.create(
            model=settings.model_for_role("judge"),
            messages=[
                {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
                {"role": "user", "content": user},
            ],
            max_tokens=JUDGE_MAX_TOKENS,
            extra_body={"thinking": {"type": "disabled"}},
        )
    except openai.APIStatusError as err:
        raise AskError(f"grounding check failed: {provider_label(settings)} returned {err.status_code}.") from err
    # Only `content` is read, never `reasoning_content`.
    verdict = (response.choices[0].message.content or "").strip().lower().strip(".!")
    if verdict not in {"yes", "no"}:
        raise AskError(f"grounding judge replied {verdict!r}, not yes or no")
    return verdict == "yes"


@contextmanager
def _judge_agent_errors(settings: Settings) -> Iterator[None]:
    from pydantic_ai.exceptions import (
        AgentRunError,
        ModelAPIError,
        ModelConnectionError,
        ModelHTTPError,
        ModelRequestTimeout,
    )

    label = provider_label(settings)
    try:
        yield
    except (ModelConnectionError, ModelRequestTimeout) as err:
        raise AskError(f"grounding check failed: {label} could not be reached ({err.message}).") from err
    except ModelHTTPError as err:
        raise AskError(f"grounding check failed: {label} returned {err.status_code}.") from err
    except ModelAPIError as err:
        raise AskError(f"grounding check failed: {label} request failed ({err.message}).") from err
    except AgentRunError as err:
        raise AskError(f"grounding check failed: {err.message}") from err


def _agent_judge_grounded(
    settings: Settings,
    question: str,
    answer_text: str,
    chunks: Sequence[RetrievedChunk],
    *,
    model: Model | None = None,
) -> bool:
    """The grounding judge agent's synchronous verdict. Raises AskError when the run fails."""
    # Imported here: ragbot.ai imports ragbot.answer, and the agents are only needed for this path.
    from ragbot.ai.agents import run_grounding_judge
    from ragbot.ai.deps import JudgeDeps

    deps = JudgeDeps(question=question, answer_text=answer_text, excerpts=tuple(chunks))
    with _judge_agent_errors(settings):
        verdict = run_grounding_judge(deps, settings=settings, model=model)
    return verdict.grounded


async def _aagent_judge_grounded(
    settings: Settings,
    question: str,
    answer_text: str,
    chunks: Sequence[RetrievedChunk],
    *,
    model: Model | None = None,
) -> bool:
    """The grounding judge agent's asynchronous verdict. Raises AskError when the run fails."""
    from ragbot.ai.agents import arun_grounding_judge
    from ragbot.ai.deps import JudgeDeps

    deps = JudgeDeps(question=question, answer_text=answer_text, excerpts=tuple(chunks))
    with _judge_agent_errors(settings):
        verdict = await arun_grounding_judge(deps, settings=settings, model=model)
    return verdict.grounded


def _require_eval_keys(settings: Settings, *, retriever: Retriever | None) -> None:
    if retriever is None:
        require_keys(settings)
        return
    if settings.offline:
        return
    # An explicit retriever bypasses Pinecone, so only the active LLM provider key is required.
    from ragbot.ai.provider import build_model

    build_model(settings, role="tutor")


async def _aask_with_retriever(
    question: str,
    *,
    settings: Settings,
    retriever: Retriever,
    tutor_model: Model,
) -> tuple[Answer, tuple[RetrievedChunk, ...]]:
    """Answer ``question`` via ``retriever`` and ``finance_tutor_agent`` without touching Pinecone.

    Returns ``(answer, extra_chunks)`` where ``answer.chunks`` holds strictly the initial retrieved excerpts
    (for honest ``recall_at_cutoff``) and ``extra_chunks`` carries any supplementary excerpts returned by
    ``fetch_additional_excerpts`` (so the grounding judge sees all evidence the tutor actually relied on).
    """
    from pydantic_ai.exceptions import (
        AgentRunError,
        ModelAPIError,
        ModelConnectionError,
        ModelHTTPError,
        ModelRequestTimeout,
        OutputTokenLimitExceeded,
    )

    from ragbot.ai.agents import arun_tutor_turn
    from ragbot.ai.deps import TutorDeps
    from ragbot.retrieval.local import LocalCorpusRetriever

    label = provider_label(settings)
    with logfire.span(
        "ask",
        question=question,
        model=tutor_model.model_name,
        prompt_version=PROMPT_VERSION,
        filters={},
        turns=0,
    ) as span:
        result = await asyncio.to_thread(
            retriever.search,
            question,
            candidates=settings.candidates,
            top_n=settings.top_n,
        )
        span.set_attribute("backend", result.backend)
        if not result.chunks and isinstance(retriever, LocalCorpusRetriever) and not retriever.chunk_count():
            raise IndexNotReadyError(EMPTY_LOCAL_CORPUS_MESSAGE)
        if not result.chunks:
            return Answer(text=REFUSAL, prompt_version=PROMPT_VERSION, model=tutor_model.model_name), ()

        chunks = list(result.chunks)
        deps = TutorDeps(settings=settings, retriever=retriever, chunks=tuple(chunks))
        with logfire.span(
            "generation",
            model=tutor_model.model_name,
            prompt_version=PROMPT_VERSION,
            excerpts=len(chunks),
            turns=0,
        ):
            try:
                turn = await arun_tutor_turn(deps, question, model=tutor_model)
            except (ModelConnectionError, ModelRequestTimeout) as err:
                raise ProviderUnavailableError(
                    f"{label} could not be reached (connection failed or timed out). "
                    "Nothing was answered. Check the network, then retry."
                ) from err
            except ModelHTTPError as err:
                raise AskError(f"{label} returned {err.status_code}: {err.message}") from err
            except ModelAPIError as err:
                raise AskError(f"{label} request failed: {err.message}") from err
            except OutputTokenLimitExceeded as err:
                raise AskError(OUT_OF_OUTPUT_TOKENS) from err
            except AgentRunError as err:
                raise AskError(
                    f"The answer model did not return a valid answer ({err.message}). Ask the question again."
                ) from err
        output = turn.output
        used = () if output.is_refusal else tuple(output.used_excerpt_numbers)
        return (
            Answer(
                text=output.answer_markdown,
                images=supporting_images(chunks, used),
                prompt_version=PROMPT_VERSION,
                model=turn.model_name,
                chunks=chunks,
            ),
            tuple(getattr(turn, "extra_chunks", ())),
        )


async def _aask_item(
    question: str,
    *,
    settings: Settings,
    custom_ask: Callable[..., Answer | Awaitable[Answer]] | None,
    retriever: Retriever | None,
    tutor_model: Model | None,
) -> tuple[Answer, tuple[RetrievedChunk, ...]]:
    if custom_ask is not None:
        outcome = custom_ask(question, settings=settings)
        if inspect.isawaitable(outcome):
            return await outcome, ()
        return outcome, ()
    if retriever is not None:
        assert tutor_model is not None
        return await _aask_with_retriever(question, settings=settings, retriever=retriever, tutor_model=tutor_model)
    import ragbot.answer as answer_mod

    aask = getattr(answer_mod, "aask_with_metadata", None)
    if aask is not None:
        trace = await aask(question, settings=settings, model=tutor_model)
        return cast(Answer, trace.answer), tuple(getattr(trace, "extra_chunks", ()))
    return await asyncio.to_thread(ask, question, settings=settings), ()


async def _aevaluate_item(
    item: GoldenItem,
    *,
    settings: Settings,
    custom_ask: Callable[..., Answer | Awaitable[Answer]] | None,
    retriever: Retriever | None,
    tutor_model: Model | None,
    judge_model: Model | None,
    llm: Any,
    cutoff: int,
    item_timeout_seconds: float = DEFAULT_ITEM_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    from pydantic_ai.exceptions import (
        AgentRunError,
        ModelAPIError,
        ModelConnectionError,
        ModelHTTPError,
        ModelRequestTimeout,
    )

    row: dict[str, Any] = {
        "id": item.id,
        "source_kind": item.source_kind,
        "question": item.question,
        "out_of_corpus": item.out_of_corpus,
        "expected_chunk_ids": list(item.expected_chunk_ids),
        "retrieved_chunk_ids": [],
        "recall": None,
        "answer": None,
        "grounded": None,
        "error": None,
    }
    try:
        ask_coro = _aask_item(
            item.question,
            settings=settings,
            custom_ask=custom_ask,
            retriever=retriever,
            tutor_model=tutor_model,
        )
        answer, extra_chunks = await (
            ask_coro if settings.offline else asyncio.wait_for(ask_coro, timeout=item_timeout_seconds)
        )
    except TimeoutError:
        row["error"] = f"{provider_label(settings)} answer timed out after {item_timeout_seconds:g}s"
        return row
    except (AskError, openai.OpenAIError) as err:
        row["error"] = str(err)
        return row
    except (ModelConnectionError, ModelRequestTimeout, ModelHTTPError, ModelAPIError, AgentRunError) as err:
        row["error"] = f"{provider_label(settings)} answer error: {err.message}"
        return row

    chunks = list(answer.chunks)[:cutoff]
    judge_chunks = [*chunks, *(chunk for chunk in extra_chunks if chunk.id not in {c.id for c in chunks})]
    row["answer"] = answer.text
    row["retrieved_chunk_ids"] = [chunk.id for chunk in chunks]
    row["recall"] = recall_at_cutoff(item.expected_chunk_ids, row["retrieved_chunk_ids"])
    try:
        if answer.text == REFUSAL:
            row["grounded"] = True
        elif llm is None:
            judge_coro = _aagent_judge_grounded(settings, item.question, answer.text, judge_chunks, model=judge_model)
            row["grounded"] = await (
                judge_coro if settings.offline else asyncio.wait_for(judge_coro, timeout=item_timeout_seconds)
            )
        else:
            row["grounded"] = judge_grounded(llm, settings, item.question, answer.text, judge_chunks)
    except TimeoutError:
        row["error"] = f"grounding check failed: {provider_label(settings)} timed out after {item_timeout_seconds:g}s"
    except (AskError, openai.OpenAIError) as err:
        row["error"] = str(err)
    return row


def _answer_model(settings: Settings) -> str:
    """The model the answers come from: offline, the offline tutor model; live, the resolved tutor model."""
    if not settings.offline:
        return settings.model_for_role("tutor")
    # Imported here: ragbot.ai imports ragbot.answer, so a module-level import would be circular.
    from ragbot.ai.provider import build_model

    return build_model(settings, role="tutor").model_name


def _judge_model(settings: Settings) -> str:
    """The model the grounding judge runs on: offline, the offline judge model; live, the resolved judge model."""
    if not settings.offline:
        return settings.model_for_role("judge")
    from ragbot.ai.provider import build_model

    return build_model(settings, role="judge").model_name


def _provider(settings: Settings) -> str:
    """The active provider recorded in the summary: 'offline', 'vercel', or 'lithosai'."""
    return "offline" if settings.offline else resolve_provider(settings)


def _summarize(rows: list[dict[str, Any]], settings: Settings, cutoff: int) -> dict[str, Any]:
    recalls = [row["recall"] for row in rows if row["recall"] is not None]
    graded = [row["grounded"] for row in rows if row["grounded"] is not None]
    grounded_count = sum(1 for verdict in graded if verdict)
    return {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "prompt_version": PROMPT_VERSION,
        "provider": _provider(settings),
        "answer_model": _answer_model(settings),
        "judge_model": _judge_model(settings),
        "candidates": settings.candidates,
        "cutoff": cutoff,
        "item_count": len(rows),
        "answered": sum(1 for row in rows if row["answer"] is not None),
        "errors": sum(1 for row in rows if row["error"] is not None),
        "in_corpus_count": len(recalls),
        "recall_at_cutoff": sum(recalls) / len(recalls) if recalls else None,
        "graded_count": len(graded),
        "grounded_count": grounded_count,
        "grounded_rate": grounded_count / len(graded) if graded else None,
        "items": rows,
    }
