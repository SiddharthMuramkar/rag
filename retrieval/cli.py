"""CLI entrypoint for Phase 1 ingestion, retrieval eval harness, and terminal search.

Usage:
    uv run python -m retrieval.cli ingest
    uv run python -m retrieval.cli eval
    uv run python -m retrieval.cli search "what is a risk-free rate" --concept concept.risk_free_rate
"""

import argparse
import os
import sys
from pathlib import Path

from core.domain import Query, SourceKind
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, build_adapters
from retrieval.eval import DEFAULT_EVAL_PATH, run_retrieval_eval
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
    service = RetrievalService(
        embeddings=adapters.embeddings,
        store=adapters.store,
        reranker=adapters.reranker,
    )
    report = run_retrieval_eval(service, eval_path=root / args.eval_path)
    for case in report.cases:
        flag = "PASS" if case.hit_expected and case.concept_filter_precision == 1.0 else "MISS"
        top = case.returned_chunk_ids[0] if case.returned_chunk_ids else "-"
        print(
            f"  {flag}  {case.case_id:6s}  rr={case.reciprocal_rank:.2f}  "
            f"c_prec={case.concept_filter_precision:.2f}  top={top}"
        )
    print(
        f"EVAL SUMMARY: cases={report.total_cases}  recall@k={report.recall_at_k:.4f}  "
        f"expert({report.expert_cases})={report.expert_recall_at_k:.4f}  "
        f"beginner({report.beginner_cases})={report.beginner_recall_at_k:.4f}  "
        f"mrr={report.mrr:.4f}  concept_precision={report.concept_filter_precision:.4f}  "
        f"difficulty_compliance={report.difficulty_compliance:.4f}"
    )
    if (
        report.recall_at_k < args.min_recall
        or (report.beginner_cases > 0 and report.beginner_recall_at_k < args.min_beginner_recall)
        or report.concept_filter_precision < 1.0
        or report.difficulty_compliance < 1.0
    ):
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
        if rc != 0:
            return rc
        return _cmd_eval(args)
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
        )
    )
    print(
        f"Query={args.query!r}  concepts={args.concept}  candidates={trace.candidate_count}  "
        f"hits={len(trace.hits)}  latency={trace.call_record.latency_ms}ms"
    )
    for idx, hit in enumerate(trace.hits, start=1):
        snippet = " ".join(hit.chunk.text.split())[:140]
        print(
            f"  {idx}. [{hit.score:.4f} {hit.chunk.source_kind:7s} d={hit.chunk.difficulty}] "
            f"{hit.chunk.chunk_id}  ({hit.chunk.locator})\n     {snippet}"
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Diversified Phase 1 retrieval CLI.")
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

    p_eval = sub.add_parser("eval", help="Run the fixed retrieval eval harness.")
    p_eval.add_argument("--eval-path", default=str(DEFAULT_EVAL_PATH))
    p_eval.add_argument("--min-recall", type=float, default=0.85)
    p_eval.add_argument("--min-beginner-recall", type=float, default=0.80)
    p_eval.set_defaults(func=_cmd_eval)

    p_build = sub.add_parser("build-index", help="Build local index for in-memory deployments; no-op for Pinecone.")
    p_build.add_argument("--out-dir", default=str(DEFAULT_PIPELINE_DIR))
    p_build.add_argument("--concept-tags", default=str(DEFAULT_CONCEPT_TAGS_PATH))
    p_build.add_argument("--eval-path", default=str(DEFAULT_EVAL_PATH))
    p_build.add_argument("--min-recall", type=float, default=0.85)
    p_build.add_argument("--min-beginner-recall", type=float, default=0.80)
    p_build.set_defaults(func=_cmd_build_index)

    p_search = sub.add_parser("search", help="Run a concept- or session-filtered search query.")
    p_search.add_argument("query")
    p_search.add_argument("--concept", action="append", default=[])
    p_search.add_argument("--session", action="append", default=[])
    p_search.add_argument("--max-difficulty", type=int, default=None)
    p_search.add_argument("--source-kind", action="append", choices=["lecture", "slide", "sheet", "post", "lab_guide"])
    p_search.add_argument("--k", type=int, default=5)
    p_search.set_defaults(func=_cmd_search)

    parsed = parser.parse_args(argv)
    return int(parsed.func(parsed))


if __name__ == "__main__":
    raise SystemExit(main())
