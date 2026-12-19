"""Two-tier retrieval eval harness measuring recall@k, MRR, cascade filter compliance, and leaks (§7.7)."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from pathlib import Path

from core.domain import Hit, Query
from retrieval.cascade import SearchTrace
from retrieval.eval_models import EvalCase, EvalCaseResult, EvalReport, EvalTier
from retrieval.service import RetrievalService

DEFAULT_EVAL_PATH = Path("eval/retrieval_eval.json")
DEFAULT_UNSEEN_PATH = Path("eval/beginner_unseen.json")
DEFAULT_UNSEEN_SHA256_PATH = Path("eval/beginner_unseen.sha256")

__all__ = [
    "DEFAULT_EVAL_PATH",
    "DEFAULT_UNSEEN_PATH",
    "DEFAULT_UNSEEN_SHA256_PATH",
    "EvalCase",
    "EvalCaseResult",
    "EvalReport",
    "EvalTier",
    "load_eval_cases",
    "run_retrieval_eval",
    "run_retrieval_eval_with_traces",
    "verify_unseen_sha256",
]


def verify_unseen_sha256(
    unseen_path: Path = DEFAULT_UNSEEN_PATH,
    sha_path: Path = DEFAULT_UNSEEN_SHA256_PATH,
) -> tuple[bool, str, str]:
    """Compare SHA-256 of beginner_unseen.json against its committed lockfile."""
    expected = sha_path.read_text(encoding="utf-8").strip().split()[0].lower()
    actual = hashlib.sha256(unseen_path.read_bytes()).hexdigest().lower()
    return actual == expected, expected, actual


def load_eval_cases(path: Path = DEFAULT_EVAL_PATH, *, unseen_path: Path | None = None) -> list[EvalCase]:
    """Load and validate fixed retrieval eval cases from primary (and optional holdout) JSON files."""
    cases: list[EvalCase] = []
    for src in (path, unseen_path):
        if src is None:
            continue
        raw = json.loads(src.read_text(encoding="utf-8"))
        if not isinstance(raw, list) or not raw:
            raise ValueError(f"Expected non-empty JSON list in {src}")
        cases.extend(EvalCase.model_validate(item) for item in raw)
    return cases


def _hit_matches_scope(hit: Hit, case: EvalCase, cascade_tier: str) -> bool:
    if cascade_tier == "tangent_preview":
        return case.preview_only
    if case.source_kinds is not None and hit.chunk.source_kind not in set(case.source_kinds):
        return False
    if cascade_tier == "class_widen":
        allowed_tracks = set(case.widen_tracks or case.tracks or ())
        if allowed_tracks and hit.chunk.track_id not in allowed_tracks:
            return False
        allowed_concepts = set(case.widen_concepts or ())
        return not (allowed_concepts and not allowed_concepts.intersection(hit.chunk.concept_ids))
    if case.concepts and not set(case.concepts).intersection(hit.chunk.concept_ids):
        return False
    if case.session_ids and not set(case.session_ids).intersection(hit.chunk.session_ids):
        return False
    return not (case.tracks and hit.chunk.track_id not in set(case.tracks))


def _has_postclass(hit: Hit) -> bool:
    return any("postclass" in s.lower() for s in (hit.chunk.chunk_id, hit.chunk.source_id, hit.chunk.locator))


def _has_lab_library(hit: Hit) -> bool:
    return any(
        "real_world_lab_library" in s.lower() or "labs/" in s.lower()
        for s in (hit.chunk.chunk_id, hit.chunk.source_id, hit.chunk.locator)
    )


def _p95(values: Sequence[int]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    return float(ordered[min(len(ordered) - 1, max(0, int(0.95 * (len(ordered) - 1) + 0.9999)))])


def _tier_metrics(rows: Sequence[EvalCaseResult]) -> tuple[int, float, float]:
    in_c = [r for r in rows if not r.out_of_corpus]
    if not in_c:
        return 0, 1.0, 1.0
    return (
        len(in_c),
        round(sum(1 for r in in_c if r.hit_expected) / len(in_c), 4),
        round(sum(r.reciprocal_rank for r in in_c) / len(in_c), 4),
    )


def _dedupe_eval_case_result(
    case: EvalCase,
    trace: SearchTrace,
) -> tuple[EvalCaseResult, int, int]:
    hits = trace.hits
    returned_ids = [h.chunk.chunk_id for h in hits]
    expected_set = set(case.expected_chunk_ids)
    if case.out_of_corpus:
        hit_expected, rr = len(hits) == 0, 0.0
    else:
        rank = next((i for i, cid in enumerate(returned_ids, start=1) if cid in expected_set), None)
        hit_expected, rr = rank is not None, (1.0 / rank) if rank is not None else 0.0
    if hits:
        valid_c = sum(1 for h in hits if _hit_matches_scope(h, case, trace.cascade_tier))
        c_precision = valid_c / len(hits)
        diff_ok = (
            all(h.chunk.difficulty <= case.max_difficulty for h in hits) if case.max_difficulty is not None else True
        )
    else:
        valid_c, c_precision, diff_ok = 0, 1.0, True
    allow_lg = case.preview_only or (case.source_kinds is not None and "lab_guide" in case.source_kinds)
    exhibit_top3 = bool(
        case.expect_exhibit
        and any(h.chunk.chunk_id in expected_set or h.chunk.source_kind == "sheet" for h in hits[:3])
    )
    result = EvalCaseResult(
        case_id=case.case_id,
        tier=case.tier,
        category=case.category,
        query=case.query,
        out_of_corpus=case.out_of_corpus,
        preview_only=case.preview_only,
        expect_exhibit=case.expect_exhibit,
        is_class_1=case.is_class_1,
        hit_expected=hit_expected,
        reciprocal_rank=round(rr, 4),
        returned_chunk_ids=returned_ids,
        returned_scores=[round(h.score, 6) for h in hits],
        top_score=hits[0].score if hits else None,
        top_rerank_score=trace.top_rerank_score,
        lesson_top_score=trace.lesson_top_score,
        cascade_tier=trace.cascade_tier,
        llm_rewrite_used=trace.llm_rewrite_used,
        llm_rewrite_ms=trace.llm_rewrite_ms,
        concept_filter_precision=round(c_precision, 4),
        difficulty_compliant=diff_ok,
        postclass_leak=any(_has_postclass(h) for h in hits),
        lab_guide_leak=(not allow_lg) and any(h.chunk.source_kind == "lab_guide" for h in hits),
        lab_library_leak=any(_has_lab_library(h) for h in hits),
        exhibit_top3_hit=exhibit_top3,
    )
    return result, len(hits), valid_c


def run_retrieval_eval_with_traces(
    service: RetrievalService,
    eval_path: Path = DEFAULT_EVAL_PATH,
    *,
    unseen_path: Path | None = None,
    min_score: float | None = None,
) -> tuple[EvalReport, list[EvalCase], list[SearchTrace]]:
    """Run benchmark queries and return the aggregate report alongside raw cases and search traces."""
    cases = load_eval_cases(eval_path, unseen_path=unseen_path)
    results, traces = [], []
    total_hits_checked = total_scope_valid = 0
    for case in cases:
        q = Query(
            text=case.query,
            concepts=case.concepts,
            session_ids=case.session_ids,
            tracks=case.tracks,
            max_difficulty=case.max_difficulty,
            k=case.k,
            source_kinds=case.source_kinds,
            preview_only=case.preview_only,
        )
        trace = service.search_with_trace(
            q,
            min_score=min_score,
            widen_tracks=case.widen_tracks,
            widen_concepts=case.widen_concepts,
        )
        traces.append(trace)
        res, checked, valid = _dedupe_eval_case_result(case, trace)
        results.append(res)
        total_hits_checked += checked
        total_scope_valid += valid

    in_corpus = [r for r in results if not r.out_of_corpus]
    negatives = [r for r in results if r.out_of_corpus]
    exp_n, exp_rec, exp_mrr = _tier_metrics([r for r in results if r.tier == "expert"])
    reg_n, reg_rec, reg_mrr = _tier_metrics([r for r in results if r.tier == "beginner_regression"])
    uns_n, uns_rec, uns_mrr = _tier_metrics([r for r in results if r.tier == "beginner_unseen"])
    c1_rows = [r for r in results if r.tier == "beginner_unseen" and r.is_class_1 and not r.out_of_corpus]
    exhibit_rows = [r for r in results if r.expect_exhibit]
    routine_rows = [r for r in results if not r.preview_only]
    tangent_rows = [r for r in results if r.preview_only]
    report = EvalReport(
        total_cases=len(results),
        in_corpus_cases=len(in_corpus),
        negative_cases=len(negatives),
        recall_at_k=round((sum(1 for r in in_corpus if r.hit_expected) / len(in_corpus)) if in_corpus else 1.0, 4),
        expert_cases=exp_n,
        expert_recall_at_k=exp_rec,
        expert_mrr=exp_mrr,
        beginner_regression_cases=reg_n,
        beginner_regression_recall_at_k=reg_rec,
        beginner_regression_mrr=reg_mrr,
        beginner_unseen_cases=uns_n,
        beginner_unseen_recall_at_k=uns_rec,
        beginner_unseen_mrr=uns_mrr,
        class1_unseen_cases=len(c1_rows),
        class1_unseen_recall_at_k=round(
            (sum(1 for r in c1_rows if r.hit_expected) / len(c1_rows)) if c1_rows else 1.0, 4
        ),
        beginner_cases=reg_n,
        beginner_recall_at_k=reg_rec,
        mrr=round((sum(r.reciprocal_rank for r in in_corpus) / len(in_corpus)) if in_corpus else 1.0, 4),
        concept_filter_precision=round((total_scope_valid / total_hits_checked) if total_hits_checked else 1.0, 4),
        difficulty_compliance=round(sum(1 for r in results if r.difficulty_compliant) / len(results), 4),
        negative_rejection_rate=round(
            (sum(1 for r in negatives if r.hit_expected) / len(negatives)) if negatives else 1.0, 4
        ),
        zero_hit_rate=round(
            (sum(1 for r in in_corpus if not r.returned_chunk_ids) / len(in_corpus)) if in_corpus else 0.0, 4
        ),
        postclass_leaks=sum(1 for r in results if r.postclass_leak),
        lab_guide_leaks=sum(1 for r in results if r.lab_guide_leak),
        lab_library_leaks=sum(1 for r in results if r.lab_library_leak),
        exhibit_cases=len(exhibit_rows),
        exhibit_top3_hit_rate=round(
            (sum(1 for r in exhibit_rows if r.exhibit_top3_hit) / len(exhibit_rows)) if exhibit_rows else 1.0, 4
        ),
        routine_llm_rewrite_rate=round(
            (sum(1 for r in routine_rows if r.llm_rewrite_used) / len(routine_rows)) if routine_rows else 0.0, 4
        ),
        tangent_llm_rewrite_rate=round(
            (sum(1 for r in tangent_rows if r.llm_rewrite_used) / len(tangent_rows)) if tangent_rows else 0.0, 4
        ),
        llm_rewrite_p95_ms=round(_p95([r.llm_rewrite_ms for r in results if r.llm_rewrite_used]), 2),
        cases=results,
    )
    return report, cases, traces


def run_retrieval_eval(
    service: RetrievalService,
    eval_path: Path = DEFAULT_EVAL_PATH,
    *,
    unseen_path: Path | None = None,
    min_score: float | None = None,
) -> EvalReport:
    """Run benchmark queries and return aggregate EvalReport."""
    return run_retrieval_eval_with_traces(service, eval_path=eval_path, unseen_path=unseen_path, min_score=min_score)[0]
