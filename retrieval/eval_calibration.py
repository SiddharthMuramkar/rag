"""Floor calibration sweep, Tier 1/Tier 2 gate validation, and calibration summary builder (§7.7)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from retrieval.cascade import SearchTrace
from retrieval.eval import EvalCase, EvalReport
from retrieval.service import RetrievalService


class FloorSweepPoint(BaseModel):
    """Metrics simulated at one candidate relevance floor without re-querying live APIs."""

    model_config = ConfigDict(extra="forbid")

    floor: float
    recall_at_k: float
    mrr: float
    expert_recall_at_k: float
    beginner_regression_recall_at_k: float
    beginner_unseen_recall_at_k: float
    class1_unseen_recall_at_k: float
    negative_rejection_rate: float
    zero_hit_rate: float


class CalibrationSummary(BaseModel):
    """Committed summary artifact emitted by `retrieval.cli eval --report-out ...`."""

    model_config = ConfigDict(extra="forbid")

    generated_at: str
    mode: Literal["offline", "live"]
    vector_store: str
    embeddings: str
    sparse_embeddings: str | None = None
    reranker: str
    llm_rewriter: str | None = None
    active_relevance_floor: float
    active_cascade_widen_floor: float
    recommended_relevance_floor: float | None = None
    recommended_cascade_widen_floor: float | None = None
    total_cases: int
    in_corpus_cases: int
    negative_cases: int
    recall_at_k: float
    mrr: float
    expert_cases: int
    expert_recall_at_k: float
    expert_mrr: float
    beginner_regression_cases: int
    beginner_regression_recall_at_k: float
    beginner_regression_mrr: float
    beginner_unseen_cases: int
    beginner_unseen_recall_at_k: float
    beginner_unseen_mrr: float
    class1_unseen_cases: int
    class1_unseen_recall_at_k: float
    concept_filter_precision: float
    difficulty_compliance: float
    negative_rejection_rate: float
    zero_hit_rate: float
    postclass_leaks: int
    lab_guide_leaks: int
    lab_library_leaks: int
    exhibit_cases: int
    exhibit_top3_hit_rate: float
    routine_llm_rewrite_rate: float
    tangent_llm_rewrite_rate: float
    llm_rewrite_p95_ms: float
    gates_passed: bool
    gate_failures: list[str] = Field(default_factory=list)
    floor_sweep: list[FloorSweepPoint] = Field(default_factory=list)


def check_eval_gates(
    report: EvalReport,
    *,
    live: bool,
    min_expert_recall: float = 0.85,
    min_beginner_recall: float = 0.80,
    min_unseen_recall: float = 0.70,
) -> list[str]:
    """Validate Tier 1 (offline) or Tier 2 (live) release gates and return failure messages."""
    failures: list[str] = []
    if report.concept_filter_precision < 1.0:
        failures.append(f"concept_filter_precision={report.concept_filter_precision:.4f} < 1.0")
    if report.difficulty_compliance < 1.0:
        failures.append(f"difficulty_compliance={report.difficulty_compliance:.4f} < 1.0")
    if report.postclass_leaks > 0:
        failures.append(f"postclass_leaks={report.postclass_leaks} > 0")
    if report.lab_guide_leaks > 0:
        failures.append(f"lab_guide_leaks={report.lab_guide_leaks} > 0")
    if report.lab_library_leaks > 0:
        failures.append(f"lab_library_leaks={report.lab_library_leaks} > 0")
    if report.negative_cases > 0 and report.negative_rejection_rate < 1.0:
        failures.append(f"negative_rejection_rate={report.negative_rejection_rate:.4f} < 1.0")

    if live:
        if report.expert_cases > 0 and (report.expert_recall_at_k < 0.90 or report.expert_mrr < 0.75):
            failures.append(
                f"live expert recall={report.expert_recall_at_k:.4f} (<0.90) or mrr={report.expert_mrr:.4f} (<0.75)"
            )
        if report.beginner_regression_cases > 0 and (
            report.beginner_regression_recall_at_k < 0.90 or report.beginner_regression_mrr < 0.70
        ):
            failures.append(
                f"live beginner_regression recall={report.beginner_regression_recall_at_k:.4f} (<0.90) "
                f"or mrr={report.beginner_regression_mrr:.4f} (<0.70)"
            )
        if report.beginner_unseen_cases > 0 and (
            report.beginner_unseen_recall_at_k < 0.85 or report.beginner_unseen_mrr < 0.65
        ):
            failures.append(
                f"live beginner_unseen recall={report.beginner_unseen_recall_at_k:.4f} (<0.85) "
                f"or mrr={report.beginner_unseen_mrr:.4f} (<0.65)"
            )
        if report.class1_unseen_cases > 0 and report.class1_unseen_recall_at_k < 0.90:
            failures.append(f"live class1_unseen recall={report.class1_unseen_recall_at_k:.4f} < 0.90")
        if report.zero_hit_rate > 0.0:
            failures.append(f"live zero_hit_rate={report.zero_hit_rate:.4f} > 0.0")
        if report.exhibit_cases > 0 and report.exhibit_top3_hit_rate < 0.90:
            failures.append(f"live exhibit_top3_hit_rate={report.exhibit_top3_hit_rate:.4f} < 0.90")
        if report.routine_llm_rewrite_rate > 0.25:
            failures.append(f"live routine_llm_rewrite_rate={report.routine_llm_rewrite_rate:.4f} > 0.25")
        if report.llm_rewrite_p95_ms > 600.0:
            failures.append(f"live llm_rewrite_p95_ms={report.llm_rewrite_p95_ms:.1f} > 600.0")
    else:
        if report.expert_cases > 0 and report.expert_recall_at_k < min_expert_recall:
            failures.append(f"offline expert recall={report.expert_recall_at_k:.4f} < {min_expert_recall:.2f}")
        if report.beginner_regression_cases > 0 and report.beginner_regression_recall_at_k < min_beginner_recall:
            failures.append(
                f"offline beginner_regression recall={report.beginner_regression_recall_at_k:.4f} < {min_beginner_recall:.2f}"
            )
        if report.beginner_unseen_cases > 0 and report.beginner_unseen_recall_at_k < min_unseen_recall:
            failures.append(
                f"offline beginner_unseen recall={report.beginner_unseen_recall_at_k:.4f} < {min_unseen_recall:.2f}"
            )
    return failures


def sweep_relevance_floors(
    cases: Sequence[EvalCase],
    traces: Sequence[SearchTrace],
    *,
    start: float = 0.05,
    stop: float = 0.40,
    step: float = 0.02,
) -> list[FloorSweepPoint]:
    """Evaluate candidate relevance floors across captured reranked hits (0 extra API calls)."""
    points: list[FloorSweepPoint] = []
    steps = int(round((stop - start) / step)) + 1
    for i in range(steps):
        floor = round(start + i * step, 4)
        in_hits = in_total = zero_hits = neg_ok = neg_total = 0
        rr_sum = 0.0
        tier_stats: dict[str, list[int]] = {
            "expert": [0, 0],
            "beginner_regression": [0, 0],
            "beginner_unseen": [0, 0],
            "class1": [0, 0],
        }
        for case, trace in zip(cases, traces, strict=True):
            source = trace.reranked_hits or trace.hits
            passing = [h for h in source if h.score >= floor]
            if case.out_of_corpus:
                neg_total += 1
                neg_ok += int(len(passing) == 0)
                continue
            in_total += 1
            if not passing:
                zero_hits += 1
            expected = set(case.expected_chunk_ids)
            rank = next((idx for idx, h in enumerate(passing, start=1) if h.chunk.chunk_id in expected), None)
            hit = rank is not None
            in_hits += int(hit)
            rr_sum += (1.0 / rank) if rank is not None else 0.0
            tier_stats[case.tier][0] += int(hit)
            tier_stats[case.tier][1] += 1
            if case.tier == "beginner_unseen" and case.is_class_1:
                tier_stats["class1"][0] += int(hit)
                tier_stats["class1"][1] += 1

        def _rate(key: str, stats: dict[str, list[int]] = tier_stats) -> float:
            h, t = stats[key]
            return round(h / t, 4) if t else 1.0

        points.append(
            FloorSweepPoint(
                floor=floor,
                recall_at_k=round(in_hits / in_total, 4) if in_total else 1.0,
                mrr=round(rr_sum / in_total, 4) if in_total else 1.0,
                expert_recall_at_k=_rate("expert"),
                beginner_regression_recall_at_k=_rate("beginner_regression"),
                beginner_unseen_recall_at_k=_rate("beginner_unseen"),
                class1_unseen_recall_at_k=_rate("class1"),
                negative_rejection_rate=round(neg_ok / neg_total, 4) if neg_total else 1.0,
                zero_hit_rate=round(zero_hits / in_total, 4) if in_total else 0.0,
            )
        )
    return points


def recommend_floors(
    sweep: Sequence[FloorSweepPoint],
    cases: Sequence[EvalCase],
    traces: Sequence[SearchTrace],
) -> tuple[float, float]:
    """Select optimal relevance floor (100% negative rejection + max recall/min zero-hit) and widen floor."""
    viable = [p for p in sweep if p.negative_rejection_rate >= 1.0] or list(sweep)
    best = max(viable, key=lambda p: (p.recall_at_k, -p.zero_hit_rate, p.mrr, -p.floor))
    widen_scores = [
        t.lesson_top_score
        for c, t in zip(cases, traces, strict=True)
        if not c.out_of_corpus and c.category == "cross_lesson_widen" and t.lesson_top_score is not None
    ]
    lesson_hit_scores = [
        t.lesson_top_score
        for c, t in zip(cases, traces, strict=True)
        if not c.out_of_corpus
        and c.session_ids
        and c.category != "cross_lesson_widen"
        and t.lesson_top_score is not None
    ]
    if widen_scores and lesson_hit_scores:
        low_edge = max(widen_scores)
        high_edge = min(lesson_hit_scores)
        widen_rec = round(max(best.floor + 0.05, min(0.55, (low_edge + high_edge) / 2.0)), 2)
    else:
        widen_rec = round(min(0.45, max(0.25, best.floor + 0.15)), 2)
    return best.floor, widen_rec


def build_calibration_summary(
    service: RetrievalService,
    report: EvalReport,
    *,
    live: bool,
    sweep: Sequence[FloorSweepPoint],
    recommended_relevance_floor: float | None,
    recommended_cascade_widen_floor: float | None,
    gate_failures: Sequence[str],
) -> CalibrationSummary:
    """Build a serializable CalibrationSummary from an EvalReport and optional sweep curve."""
    llm_obj = service.llm_rewriter
    llm_label = getattr(llm_obj, "model_id", None) if llm_obj is not None else None
    return CalibrationSummary(
        generated_at=datetime.now(UTC).isoformat(),
        mode="live" if live else "offline",
        vector_store=service.store.store_id,
        embeddings=service.embeddings.model_id,
        sparse_embeddings=service.sparse_embeddings.model_id if service.sparse_embeddings else None,
        reranker=service.reranker.model_id,
        llm_rewriter=llm_label,
        active_relevance_floor=service.relevance_floor,
        active_cascade_widen_floor=service.cascade_widen_floor,
        recommended_relevance_floor=recommended_relevance_floor,
        recommended_cascade_widen_floor=recommended_cascade_widen_floor,
        total_cases=report.total_cases,
        in_corpus_cases=report.in_corpus_cases,
        negative_cases=report.negative_cases,
        recall_at_k=report.recall_at_k,
        mrr=report.mrr,
        expert_cases=report.expert_cases,
        expert_recall_at_k=report.expert_recall_at_k,
        expert_mrr=report.expert_mrr,
        beginner_regression_cases=report.beginner_regression_cases,
        beginner_regression_recall_at_k=report.beginner_regression_recall_at_k,
        beginner_regression_mrr=report.beginner_regression_mrr,
        beginner_unseen_cases=report.beginner_unseen_cases,
        beginner_unseen_recall_at_k=report.beginner_unseen_recall_at_k,
        beginner_unseen_mrr=report.beginner_unseen_mrr,
        class1_unseen_cases=report.class1_unseen_cases,
        class1_unseen_recall_at_k=report.class1_unseen_recall_at_k,
        concept_filter_precision=report.concept_filter_precision,
        difficulty_compliance=report.difficulty_compliance,
        negative_rejection_rate=report.negative_rejection_rate,
        zero_hit_rate=report.zero_hit_rate,
        postclass_leaks=report.postclass_leaks,
        lab_guide_leaks=report.lab_guide_leaks,
        lab_library_leaks=report.lab_library_leaks,
        exhibit_cases=report.exhibit_cases,
        exhibit_top3_hit_rate=report.exhibit_top3_hit_rate,
        routine_llm_rewrite_rate=report.routine_llm_rewrite_rate,
        tangent_llm_rewrite_rate=report.tangent_llm_rewrite_rate,
        llm_rewrite_p95_ms=report.llm_rewrite_p95_ms,
        gates_passed=not gate_failures,
        gate_failures=list(gate_failures),
        floor_sweep=list(sweep),
    )
