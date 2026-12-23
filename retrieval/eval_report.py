"""Runs the two-tier retrieval eval for the CLI: prints every case, the summary, the floor sweep, and gates."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from retrieval.eval import DEFAULT_UNSEEN_PATH, run_retrieval_eval_with_traces
from retrieval.eval_calibration import (
    build_calibration_summary,
    check_eval_gates,
    recommend_floors,
    sweep_relevance_floors,
)
from retrieval.service import RetrievalService


def report_eval(service: RetrievalService, args: argparse.Namespace, root: Path) -> int:
    """Evaluate one search service and return the process exit code: 0 when every gate passes."""
    unseen_arg = getattr(args, "unseen_path", str(DEFAULT_UNSEEN_PATH))
    unseen_path: Path | None = None
    if unseen_arg and not getattr(args, "no_unseen", False):
        candidate = root / unseen_arg
        if candidate.is_file():
            unseen_path = candidate

    report, cases, traces = run_retrieval_eval_with_traces(
        service,
        eval_path=root / args.eval_path,
        unseen_path=unseen_path,
    )
    for case in report.cases:
        ok = case.hit_expected and case.concept_filter_precision == 1.0 and case.difficulty_compliant
        ok = ok and not (case.postclass_leak or case.lab_guide_leak or case.lab_library_leak)
        flag = "PASS" if ok else "MISS"
        top = case.returned_chunk_ids[0] if case.returned_chunk_ids else "-"
        score_s = f"{case.top_score:.3f}" if case.top_score is not None else "  -  "
        print(
            f"  {flag}  {case.case_id:6s} [{case.tier[:7]:7s}] rr={case.reciprocal_rank:.2f}  "
            f"s={score_s}  tier={case.cascade_tier:15s}  top={top}"
        )

    print(
        f"EVAL SUMMARY: total={report.total_cases} (in={report.in_corpus_cases}, neg={report.negative_cases})  "
        f"recall@k={report.recall_at_k:.4f}  mrr={report.mrr:.4f}\n"
        f"  tiers: expert({report.expert_cases})={report.expert_recall_at_k:.4f}/mrr={report.expert_mrr:.4f}  "
        f"beg_reg({report.beginner_regression_cases})={report.beginner_regression_recall_at_k:.4f}/mrr={report.beginner_regression_mrr:.4f}  "
        f"beg_unseen({report.beginner_unseen_cases})={report.beginner_unseen_recall_at_k:.4f}/mrr={report.beginner_unseen_mrr:.4f}  "
        f"class1({report.class1_unseen_cases})={report.class1_unseen_recall_at_k:.4f}\n"
        f"  invariants: filter={report.concept_filter_precision:.4f}  diff={report.difficulty_compliance:.4f}  "
        f"neg_rej={report.negative_rejection_rate:.4f}  zero_hit={report.zero_hit_rate:.4f}  "
        f"leaks(post={report.postclass_leaks},lg={report.lab_guide_leaks},lab={report.lab_library_leaks})  "
        f"exhibit_top3({report.exhibit_cases})={report.exhibit_top3_hit_rate:.4f}\n"
        f"  llm_rewrite: routine={report.routine_llm_rewrite_rate:.4f}  "
        f"tangent={report.tangent_llm_rewrite_rate:.4f}  p95={report.llm_rewrite_p95_ms:.1f}ms"
    )

    sweep = []
    rec_rel: float | None = None
    rec_widen: float | None = None
    if getattr(args, "sweep_floor", False):
        sweep = sweep_relevance_floors(cases, traces)
        rec_rel, rec_widen = recommend_floors(sweep, cases, traces)
        print("FLOOR SWEEP (0.05..0.40 step 0.02):")
        for pt in sweep:
            print(
                f"  floor={pt.floor:.2f}  rec={pt.recall_at_k:.4f}  exp={pt.expert_recall_at_k:.4f}  "
                f"reg={pt.beginner_regression_recall_at_k:.4f}  uns={pt.beginner_unseen_recall_at_k:.4f}  "
                f"c1={pt.class1_unseen_recall_at_k:.4f}  neg={pt.negative_rejection_rate:.4f}  zero={pt.zero_hit_rate:.4f}"
            )
        print(f"RECOMMENDED FLOORS: relevance_floor={rec_rel:.2f}  cascade_widen_floor={rec_widen:.2f}")

    failures = check_eval_gates(
        report,
        live=bool(getattr(args, "live", False)),
        min_expert_recall=args.min_recall,
        min_beginner_recall=args.min_beginner_recall,
        min_unseen_recall=getattr(args, "min_unseen_recall", 0.70),
    )
    report_out = getattr(args, "report_out", None)
    if report_out:
        summary = build_calibration_summary(
            service,
            report,
            live=bool(getattr(args, "live", False)),
            sweep=sweep,
            recommended_relevance_floor=rec_rel,
            recommended_cascade_widen_floor=rec_widen,
            gate_failures=failures,
        )
        out_path = Path(report_out)
        if not out_path.is_absolute():
            out_path = root / out_path
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(summary.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(f"Wrote calibration summary -> {out_path}")

    if failures:
        for msg in failures:
            print(f"GATE FAIL: {msg}", file=sys.stderr)
        return 1
    return 0
