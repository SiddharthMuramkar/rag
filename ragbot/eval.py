"""Eval harness: run the golden set through ``ask()``, score recall and grounding, write a summary.

Seam: ``run_eval(items, *, settings, ask_fn=None, llm=None) -> dict`` and ``write_summary``.

Per question:
  1. ``ask(question)`` runs the real query path. The answer's ``chunks`` are the reranked chunks
     that reached generation.
  2. Recall at the cutoff (``settings.top_n``, 8 by default): the share of expected Chunk IDs that
     are among those chunks. Out-of-corpus questions have no expected Chunks, so no recall.
  3. Grounded yes/no: a refusal is grounded by definition and makes no judge call. Any other
     answer goes to the LithosAI grounding judge with the same excerpts the model saw. The judge
     reads ``message.content`` only and runs with thinking off, so one word comes back. In offline
     mode (``RAGBOT_OFFLINE=1``) no LithosAI client is built: ``eval_grounding_judge_agent``
     (``ragbot.ai``) judges on the deterministic offline model instead, and the summary's
     ``answer_model`` names the offline tutor model the answers came from.

A failed question or judge call is recorded on its row and the run continues. Failed rows are
left out of the recall and grounding averages and counted under ``errors``.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import openai

from ragbot.answer import PROMPT_VERSION, REFUSAL, Answer, AskError, RetrievedChunk, ask
from ragbot.config import REPO_ROOT, Settings, require_keys
from ragbot.llm import lithosai_client

DEFAULT_GOLDEN_PATH = REPO_ROOT / "eval" / "golden_set.json"
DEFAULT_SUMMARY_PATH = REPO_ROOT / "eval" / "summary.json"
JUDGE_MAX_TOKENS = 256  # one word of output; thinking is off for the judge

JUDGE_SYSTEM_PROMPT = (
    "You check whether an answer is grounded in course excerpts. Reply with exactly one word: yes or no. "
    "Reply yes only if every factual claim in the answer is supported by the excerpts. Otherwise reply no."
)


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


def run_eval(
    items: Sequence[GoldenItem],
    *,
    settings: Settings,
    ask_fn: Callable[..., Answer] | None = None,
    llm: Any | None = None,
) -> dict[str, Any]:
    """Ask every item, score it, and return the summary dict. Raises MissingKeyError before any call."""
    require_keys(settings)
    ask_fn = ask_fn or ask
    if llm is None and not settings.offline:
        llm = lithosai_client(settings.lithosai_api_key)
    cutoff = settings.top_n
    rows = [_evaluate_item(item, settings, ask_fn, llm, cutoff) for item in items]
    return _summarize(rows, settings, cutoff)


def write_summary(summary: dict[str, Any], path: Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def recall_at_cutoff(expected_chunk_ids: Sequence[str], retrieved_chunk_ids: Sequence[str]) -> float | None:
    if not expected_chunk_ids:
        return None
    found = set(retrieved_chunk_ids)
    return sum(1 for chunk_id in expected_chunk_ids if chunk_id in found) / len(expected_chunk_ids)


def judge_grounded(
    llm: Any, settings: Settings, question: str, answer_text: str, chunks: Sequence[RetrievedChunk]
) -> bool:
    """Ask the grounding judge for a yes/no verdict. Raises AskError when the reply is not yes or no.
    ``llm=None`` asks ``eval_grounding_judge_agent`` on ``build_model(settings, role="judge")`` instead."""
    if llm is None:
        return _agent_judge_grounded(settings, question, answer_text, chunks)
    excerpts = "\n\n".join(f"<excerpt>\n{chunk.text}\n</excerpt>" for chunk in chunks)
    user = f"Course excerpts:\n\n{excerpts}\n\nQuestion: {question}\n\nAnswer to check:\n{answer_text}"
    try:
        response = llm.chat.completions.create(
            model=settings.answer_model,
            messages=[
                {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
                {"role": "user", "content": user},
            ],
            max_tokens=JUDGE_MAX_TOKENS,
            extra_body={"thinking": {"type": "disabled"}},
        )
    except openai.APIStatusError as err:
        raise AskError(f"grounding check failed: LithosAI returned {err.status_code}.") from err
    # Only `content` is read, never `reasoning_content`.
    verdict = (response.choices[0].message.content or "").strip().lower().strip(".!")
    if verdict not in {"yes", "no"}:
        raise AskError(f"grounding judge replied {verdict!r}, not yes or no")
    return verdict == "yes"


def _agent_judge_grounded(
    settings: Settings, question: str, answer_text: str, chunks: Sequence[RetrievedChunk]
) -> bool:
    """The grounding judge agent's verdict. Raises AskError when the run fails."""
    # Imported here: ragbot.ai imports ragbot.answer, and the agents are only needed for this path.
    from pydantic_ai.exceptions import AgentRunError, ModelHTTPError

    from ragbot.ai.agents import run_grounding_judge
    from ragbot.ai.deps import JudgeDeps

    deps = JudgeDeps(question=question, answer_text=answer_text, excerpts=tuple(chunks))
    try:
        verdict = run_grounding_judge(deps, settings=settings)
    except ModelHTTPError as err:
        raise AskError(f"grounding check failed: LithosAI returned {err.status_code}.") from err
    except AgentRunError as err:
        raise AskError(f"grounding check failed: {err.message}") from err
    return verdict.grounded


def _evaluate_item(
    item: GoldenItem,
    settings: Settings,
    ask_fn: Callable[..., Answer],
    llm: Any,
    cutoff: int,
) -> dict[str, Any]:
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
        answer = ask_fn(item.question, settings=settings)
    except (AskError, openai.OpenAIError) as err:
        row["error"] = str(err)
        return row

    chunks = list(answer.chunks)[:cutoff]
    row["answer"] = answer.text
    row["retrieved_chunk_ids"] = [chunk.id for chunk in chunks]
    row["recall"] = recall_at_cutoff(item.expected_chunk_ids, row["retrieved_chunk_ids"])
    try:
        if answer.text == REFUSAL:
            row["grounded"] = True
        else:
            row["grounded"] = judge_grounded(llm, settings, item.question, answer.text, chunks)
    except (AskError, openai.OpenAIError) as err:
        row["error"] = str(err)
    return row


def _answer_model(settings: Settings) -> str:
    """The model the answers come from: offline, the offline tutor model ``ask`` answers on; live, the configured
    answer model."""
    if not settings.offline:
        return settings.answer_model
    # Imported here: ragbot.ai imports ragbot.answer, so a module-level import would be circular.
    from ragbot.ai.provider import build_model

    return build_model(settings, role="tutor").model_name


def _summarize(rows: list[dict[str, Any]], settings: Settings, cutoff: int) -> dict[str, Any]:
    recalls = [row["recall"] for row in rows if row["recall"] is not None]
    graded = [row["grounded"] for row in rows if row["grounded"] is not None]
    grounded_count = sum(1 for verdict in graded if verdict)
    return {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "prompt_version": PROMPT_VERSION,
        "answer_model": _answer_model(settings),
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
