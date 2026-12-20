"""CLI entrypoint for Phase 1/2 ingestion, two-tier retrieval eval, floor calibration, and search.

Usage:
    uv run python -m retrieval.cli ingest
    uv run python -m retrieval.cli eval
    uv run python -m retrieval.cli eval --live --sweep-floor --report-out eval/tier2_calibration.json
    uv run python -m retrieval.cli search "what is a risk-free rate" --concept concept.risk_free_rate
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from core.domain import Query, SourceKind
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, build_adapters
from retrieval.eval import (
    DEFAULT_EVAL_PATH,
    DEFAULT_UNSEEN_PATH,
    run_retrieval_eval_with_traces,
)
from retrieval.eval_calibration import (
    build_calibration_summary,
    check_eval_gates,
    recommend_floors,
    sweep_relevance_floors,
)
from retrieval.llm_rewrite import build_llm_rewriter
from retrieval.pipeline.runner import DEFAULT_CONCEPT_TAGS_PATH, DEFAULT_PIPELINE_DIR, run_pipeline
from retrieval.service import RetrievalService


def _cmd_ingest(args: argparse.Namespace) -> int:
    root = Path(args.repo_root).resolve()
    adapters = build_adapters(
        vector_store=args.store,
        embedding_provider=args.embeddings,
        index_path=root / args.index_path,
    )
    result = run_pipeline(
        repo_root=root,
        out_dir=root / args.out_dir,
        concept_tags_path=root / args.concept_tags,
        snapshot_path=root / args.index_path,
        embeddings=adapters.embeddings,
        sparse_embeddings=adapters.sparse_embeddings,
        store=adapters.store,
    )
    for stage in result.stages:
        print(
            f"[{stage.stage:7s}] in={stage.in_count:4d}  out={stage.out_count:4d}  "
            f"skipped={stage.skipped_count:3d}  -> {stage.artifact_path}"
        )
    print(
        f"OK: ingested {result.total_chunks} chunks across {result.unique_concepts_covered} concepts "
        f"(tags={result.concept_tags_path})"
    )
    return 0


def _cmd_eval(args: argparse.Namespace) -> int:
    root = Path(args.repo_root).resolve()
    adapters = build_adapters(
        vector_store=args.store,
        embedding_provider=args.embeddings,
        reranker_provider=args.reranker,
        index_path=root / args.index_path,
    )
    if adapters.store.count() == 0:
        print("Index empty — run `uv run python -m retrieval.cli ingest` first.", file=sys.stderr)
        return 1
    llm_rewriter = build_llm_rewriter() if getattr(args, "live", False) else None
    service = RetrievalService(
        embeddings=adapters.embeddings,
        sparse_embeddings=adapters.sparse_embeddings,
        store=adapters.store,
        reranker=adapters.reranker,
        llm_rewriter=llm_rewriter,
        relevance_floor=getattr(args, "relevance_floor", None),
        cascade_widen_floor=getattr(args, "cascade_widen_floor", None),
    )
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


def _cmd_build_index(args: argparse.Namespace) -> int:
    """Build local offline index only when using the in-memory store; skip in cloud vector-store deployments."""
    offline = os.getenv("RAGBOT_OFFLINE", "").strip() == "1"
    store_choice = (args.store or os.getenv("DIVERSIFIED_VECTOR_STORE") or "memory").strip().lower()
    if store_choice != "memory" and not offline:
        print(f"Skipping local hash index build for external vector store: {store_choice}")
        return 0
    prev_offline = os.environ.get("RAGBOT_OFFLINE")
    os.environ["RAGBOT_OFFLINE"] = "1"
    try:
        rc = _cmd_ingest(args)
        return rc if rc != 0 else _cmd_eval(args)
    finally:
        if prev_offline is None:
            os.environ.pop("RAGBOT_OFFLINE", None)
        else:
            os.environ["RAGBOT_OFFLINE"] = prev_offline


def _cmd_search(args: argparse.Namespace) -> int:
    root = Path(args.repo_root).resolve()
    adapters = build_adapters(
        vector_store=args.store,
        embedding_provider=args.embeddings,
        reranker_provider=args.reranker,
        index_path=root / args.index_path,
    )
    service = RetrievalService(
        embeddings=adapters.embeddings,
        sparse_embeddings=adapters.sparse_embeddings,
        store=adapters.store,
        reranker=adapters.reranker,
    )
    kinds: list[SourceKind] | None = args.source_kind if args.source_kind else None
    trace = service.search_with_trace(
        Query(
            text=args.query,
            concepts=args.concept or [],
            session_ids=args.session or None,
            max_difficulty=args.max_difficulty,
            k=args.k,
            source_kinds=kinds,
            preview_only=bool(args.preview_only),
        )
    )
    print(
        f"Query={args.query!r}  tier={trace.cascade_tier}  hybrid={trace.hybrid_used}  "
        f"candidates={trace.candidate_count}  hits={len(trace.hits)}  latency={trace.call_record.latency_ms}ms"
    )
    for idx, hit in enumerate(trace.hits, start=1):
        snippet = " ".join(hit.chunk.text.split())[:140]
        print(
            f"  {idx}. [{hit.score:.4f} {hit.chunk.source_kind:9s} d={hit.chunk.difficulty}] "
            f"{hit.chunk.chunk_id}  ({hit.chunk.locator})\n     {snippet}"
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Diversified retrieval CLI.")
    parser.add_argument("--repo-root", default=".", help="Repository root path.")
    parser.add_argument("--store", default=None, help="Override vector store adapter (memory|pinecone).")
    parser.add_argument("--embeddings", default=None, help="Override embedding adapter (local|openai|pinecone).")
    parser.add_argument("--reranker", default=None, help="Override reranker adapter (lexical|pinecone).")
    parser.add_argument("--index-path", default=str(DEFAULT_INDEX_PATH), help="Local vector snapshot path.")

    sub = parser.add_subparsers(dest="cmd", required=True)
    p_ingest = sub.add_parser("ingest", help="Run the 5-stage idempotent ingestion pipeline.")
    p_ingest.add_argument("--out-dir", default=str(DEFAULT_PIPELINE_DIR))
    p_ingest.add_argument("--concept-tags", default=str(DEFAULT_CONCEPT_TAGS_PATH))
    p_ingest.set_defaults(func=_cmd_ingest)

    p_eval = sub.add_parser("eval", help="Run the two-tier retrieval eval harness.")
    p_eval.add_argument("--eval-path", default=str(DEFAULT_EVAL_PATH))
    p_eval.add_argument("--unseen-path", default=str(DEFAULT_UNSEEN_PATH))
    p_eval.add_argument("--no-unseen", action="store_true")
    p_eval.add_argument("--live", action="store_true")
    p_eval.add_argument("--sweep-floor", action="store_true")
    p_eval.add_argument("--report-out", default=None)
    p_eval.add_argument("--relevance-floor", type=float, default=None)
    p_eval.add_argument("--cascade-widen-floor", type=float, default=None)
    p_eval.add_argument("--min-recall", type=float, default=0.85)
    p_eval.add_argument("--min-beginner-recall", type=float, default=0.80)
    p_eval.add_argument("--min-unseen-recall", type=float, default=0.70)
    p_eval.set_defaults(func=_cmd_eval)

    p_build = sub.add_parser("build-index", help="Build local index for in-memory deployments; no-op for Pinecone.")
    p_build.add_argument("--out-dir", default=str(DEFAULT_PIPELINE_DIR))
    p_build.add_argument("--concept-tags", default=str(DEFAULT_CONCEPT_TAGS_PATH))
    p_build.add_argument("--eval-path", default=str(DEFAULT_EVAL_PATH))
    p_build.add_argument("--unseen-path", default=str(DEFAULT_UNSEEN_PATH))
    p_build.add_argument("--min-recall", type=float, default=0.85)
    p_build.add_argument("--min-beginner-recall", type=float, default=0.80)
    p_build.add_argument("--min-unseen-recall", type=float, default=0.70)
    p_build.set_defaults(func=_cmd_build_index)

    p_search = sub.add_parser("search", help="Run a concept- or session-filtered search query.")
    p_search.add_argument("query")
    p_search.add_argument("--concept", action="append", default=[])
    p_search.add_argument("--session", action="append", default=[])
    p_search.add_argument("--max-difficulty", type=int, default=None)
    p_search.add_argument("--source-kind", action="append", choices=["lecture", "slide", "sheet", "post", "lab_guide"])
    p_search.add_argument("--preview-only", action="store_true")
    p_search.add_argument("--k", type=int, default=5)
    p_search.set_defaults(func=_cmd_search)

    parsed = parser.parse_args(argv)
    return int(parsed.func(parsed))


if __name__ == "__main__":
    raise SystemExit(main())
