"""Fixed retrieval eval harness measuring recall@k, MRR, and concept-filter precision (§7.6)."""

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ChunkId, ConceptId, Query, SessionId, SourceKind, TrackId
from retrieval.service import RetrievalService

DEFAULT_EVAL_PATH = Path("eval/retrieval_eval.json")


class EvalCase(BaseModel):
    """One benchmark question with hard concept filters and expected ground-truth chunks."""

    model_config = ConfigDict(extra="forbid")

    case_id: str = Field(min_length=1)
    tier: Literal["expert", "beginner"] = "expert"
    query: str = Field(min_length=1)
    concepts: list[ConceptId] = Field(default_factory=list)
    session_ids: list[SessionId] | None = None
    tracks: list[TrackId] | None = None
    max_difficulty: int | None = Field(default=None, ge=1, le=5)
    source_kinds: list[SourceKind] | None = None
    k: int = Field(default=5, ge=1, le=20)
    expected_chunk_ids: list[ChunkId] = Field(min_length=1)
    notes: str = ""


class EvalCaseResult(BaseModel):
    """Per-query benchmark result including rank, concept precision, and difficulty check."""

    model_config = ConfigDict(extra="forbid")

    case_id: str
    tier: Literal["expert", "beginner"] = "expert"
    query: str
    hit_expected: bool
    reciprocal_rank: float
    returned_chunk_ids: list[ChunkId]
    top_score: float | None
    concept_filter_precision: float
    difficulty_compliant: bool


class EvalReport(BaseModel):
    """Aggregate benchmark report emitted by `uv run python -m retrieval.cli eval`."""

    model_config = ConfigDict(extra="forbid")

    total_cases: int
    recall_at_k: float
    expert_cases: int = 0
    expert_recall_at_k: float = 0.0
    beginner_cases: int = 0
    beginner_recall_at_k: float = 0.0
    mrr: float
    concept_filter_precision: float
    difficulty_compliance: float
    cases: list[EvalCaseResult]


def load_eval_cases(path: Path = DEFAULT_EVAL_PATH) -> list[EvalCase]:
    """Load and validate fixed retrieval eval cases from JSON."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list) or not raw:
        raise ValueError(f"Expected non-empty JSON list in {path}")
    return [EvalCase.model_validate(item) for item in raw]


def run_retrieval_eval(
    service: RetrievalService,
    eval_path: Path = DEFAULT_EVAL_PATH,
) -> EvalReport:
    """Run all fixed benchmark queries and compute recall@k, MRR, and filter compliance."""
    cases = load_eval_cases(eval_path)
    results: list[EvalCaseResult] = []
    total_hits_checked = 0
    total_concept_valid = 0

    for case in cases:
        q = Query(
            text=case.query,
            concepts=case.concepts,
            session_ids=case.session_ids,
            tracks=case.tracks,
            max_difficulty=case.max_difficulty,
            k=case.k,
            source_kinds=case.source_kinds,
        )
        hits = service.search(q)
        returned_ids = [h.chunk.chunk_id for h in hits]
        expected_set = set(case.expected_chunk_ids)

        rank = next((idx for idx, cid in enumerate(returned_ids, start=1) if cid in expected_set), None)
        rr = (1.0 / rank) if rank is not None else 0.0

        req_concepts = set(case.concepts)
        req_sessions = set(case.session_ids) if case.session_ids else None
        if hits:
            valid_c = sum(
                1
                for h in hits
                if (not req_concepts or req_concepts.intersection(h.chunk.concept_ids))
                and (req_sessions is None or bool(req_sessions.intersection(h.chunk.session_ids)))
            )
            c_precision = valid_c / len(hits)
            total_hits_checked += len(hits)
            total_concept_valid += valid_c
            diff_ok = (
                all(h.chunk.difficulty <= case.max_difficulty for h in hits)
                if case.max_difficulty is not None
                else True
            )
        else:
            c_precision = 1.0
            diff_ok = True

        results.append(
            EvalCaseResult(
                case_id=case.case_id,
                tier=case.tier,
                query=case.query,
                hit_expected=rank is not None,
                reciprocal_rank=round(rr, 4),
                returned_chunk_ids=returned_ids,
                top_score=hits[0].score if hits else None,
                concept_filter_precision=round(c_precision, 4),
                difficulty_compliant=diff_ok,
            )
        )

    n = len(results)
    recall = sum(1 for r in results if r.hit_expected) / n
    expert_rows = [r for r in results if r.tier == "expert"]
    beginner_rows = [r for r in results if r.tier == "beginner"]
    expert_recall = (sum(1 for r in expert_rows if r.hit_expected) / len(expert_rows)) if expert_rows else 1.0
    beginner_recall = (sum(1 for r in beginner_rows if r.hit_expected) / len(beginner_rows)) if beginner_rows else 1.0
    mrr = sum(r.reciprocal_rank for r in results) / n
    overall_c_prec = (total_concept_valid / total_hits_checked) if total_hits_checked else 1.0
    diff_comp = sum(1 for r in results if r.difficulty_compliant) / n

    return EvalReport(
        total_cases=n,
        recall_at_k=round(recall, 4),
        expert_cases=len(expert_rows),
        expert_recall_at_k=round(expert_recall, 4),
        beginner_cases=len(beginner_rows),
        beginner_recall_at_k=round(beginner_recall, 4),
        mrr=round(mrr, 4),
        concept_filter_precision=round(overall_c_prec, 4),
        difficulty_compliance=round(diff_comp, 4),
        cases=results,
    )
