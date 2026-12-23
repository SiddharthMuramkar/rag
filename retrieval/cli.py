"""Command line for the retrieval corpus: ingest, build the bundled index, evaluate, and search.

Usage:
    python -m retrieval.cli ingest --dry-run          # what would change, and how many embedding tokens
    python -m retrieval.cli ingest [--yes]            # --yes is needed above 200,000 tokens
    python -m retrieval.cli build-index               # local index for offline use and outages, no network
    python -m retrieval.cli eval [--live --sweep-floor --report-out eval/tier2_calibration.json]
    python -m retrieval.cli eval-beginner             # 120 beginner questions on the local index
    python -m retrieval.cli search "what is a risk-free rate" --concept concept.risk_free_rate
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from core.domain import Query, SourceKind
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, RetrievalAdapters, build_adapters
from retrieval.eval import DEFAULT_EVAL_PATH, DEFAULT_UNSEEN_PATH
from retrieval.eval_beginner import DEFAULT_BEGINNER_PATH, report_beginner_eval
from retrieval.eval_report import report_eval
from retrieval.fallback import build_local_retrieval
from retrieval.llm_rewrite import build_llm_rewriter
from retrieval.pipeline.runner import (
    DEFAULT_CONCEPT_TAGS_PATH,
    DEFAULT_PIPELINE_DIR,
    preview_chunks,
    run_pipeline,
)
from retrieval.pipeline.sync import ApprovalRequired, IndexSync
from retrieval.ports import SyncStorePort
from retrieval.service import RetrievalService


def _adapters(args: argparse.Namespace, *, ingest: bool = False) -> RetrievalAdapters:
    return build_adapters(
        vector_store=args.store,
        embedding_provider=args.embeddings,
        reranker_provider=args.reranker,
        index_path=Path(args.repo_root).resolve() / args.index_path,
        ingest=ingest,
    )


def _search_service(args: argparse.Namespace, *, live: bool = False) -> RetrievalService | None:
    """Return what the app would use: the hosted service, or the local index in memory mode."""
    adapters = _adapters(args)
    rewriter = build_llm_rewriter() if live else None
    floors: dict[str, Any] = {
        "relevance_floor": getattr(args, "relevance_floor", None),
        "cascade_widen_floor": getattr(args, "cascade_widen_floor", None),
    }
    if adapters.vector_store_kind == "memory":
        snapshot = Path(args.repo_root).resolve() / args.index_path
        service: RetrievalService | None = build_local_retrieval(snapshot, llm_rewriter=rewriter, **floors)
    else:
        service = RetrievalService(
            embeddings=adapters.embeddings,
            sparse_embeddings=adapters.sparse_embeddings,
            store=adapters.store,
            reranker=adapters.reranker,
            llm_rewriter=rewriter,
            **floors,
        )
    if service is None or service.count_chunks() == 0:
        print("Index empty — run `python -m retrieval.cli build-index` first.", file=sys.stderr)
        return None
    return service


def _dry_run_ingest(root: Path, tags_path: Path, adapters: RetrievalAdapters) -> int:
    chunks = preview_chunks(root, tags_path)
    if isinstance(adapters.store, SyncStorePort):
        print(f"Plan for {adapters.store.store_id}, {len(chunks)} passages in the corpus")
        sync = IndexSync(adapters.store, adapters.embeddings, adapters.sparse_embeddings)
        sync.announce(sync.plan(chunks))
        print("Dry run: nothing was embedded, written, or deleted.")
    else:
        print(f"Local index: {len(chunks)} passages would be rebuilt. No hosted embedding tokens are used.")
    return 0


def _cmd_ingest(args: argparse.Namespace) -> int:
    root = Path(args.repo_root).resolve()
    adapters = _adapters(args, ingest=True)
    if getattr(args, "dry_run", False):
        return _dry_run_ingest(root, root / args.concept_tags, adapters)
    try:
        result = run_pipeline(
            repo_root=root,
            out_dir=root / args.out_dir,
            concept_tags_path=root / args.concept_tags,
            snapshot_path=root / args.index_path,
            embeddings=adapters.embeddings,
            sparse_embeddings=adapters.sparse_embeddings,
            store=adapters.store,
            approved=bool(getattr(args, "yes", False)),
        )
    except ApprovalRequired as exc:
        print(f"STOPPED: {exc}", file=sys.stderr)
        return 2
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
    service = _search_service(args, live=bool(getattr(args, "live", False)))
    return 1 if service is None else report_eval(service, args, Path(args.repo_root).resolve())


@contextmanager
def _offline() -> Iterator[None]:
    """Force the zero-network adapters, whatever the environment is configured for."""
    previous = os.environ.get("RAGBOT_OFFLINE")
    os.environ["RAGBOT_OFFLINE"] = "1"
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("RAGBOT_OFFLINE", None)
        else:
            os.environ["RAGBOT_OFFLINE"] = previous


def _cmd_build_index(args: argparse.Namespace) -> int:
    """Always build the zero-network local index: the primary store in memory mode, the fallback for Pinecone."""
    with _offline():
        return _cmd_ingest(args) or _cmd_eval(args)


def _cmd_eval_beginner(args: argparse.Namespace) -> int:
    """Score the local index, because that is what answers learners when hosted search cannot."""
    with _offline():
        service = _search_service(args)
    if service is None:
        return 1
    root = Path(args.repo_root).resolve()
    return report_beginner_eval(service, root / args.questions, min_hit_rate=args.min_hit_rate)


def _cmd_search(args: argparse.Namespace) -> int:
    service = _search_service(args)
    if service is None:
        return 1
    kinds: list[SourceKind] | None = args.source_kind if args.source_kind else None
    trace = service.search_with_trace(
        Query(
            text=args.query,
            concepts=args.concept or [],
            session_ids=args.session or None,
            tracks=args.track or None,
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


def _add_pipeline_paths(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--out-dir", default=str(DEFAULT_PIPELINE_DIR))
    parser.add_argument("--concept-tags", default=str(DEFAULT_CONCEPT_TAGS_PATH))


def _add_eval_gates(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--eval-path", default=str(DEFAULT_EVAL_PATH))
    parser.add_argument("--unseen-path", default=str(DEFAULT_UNSEEN_PATH))
    parser.add_argument("--min-recall", type=float, default=0.85)
    parser.add_argument("--min-beginner-recall", type=float, default=0.80)
    parser.add_argument("--min-unseen-recall", type=float, default=0.70)


def build_parser() -> argparse.ArgumentParser:
    """Describe every command and option."""
    parser = argparse.ArgumentParser(description="Diversified retrieval CLI.")
    parser.add_argument("--repo-root", default=".", help="Repository root path.")
    parser.add_argument("--store", default=None, help="Override vector store adapter (memory|pinecone).")
    parser.add_argument("--embeddings", default=None, help="Override embedding adapter (local|openai|pinecone).")
    parser.add_argument("--reranker", default=None, help="Override reranker adapter (lexical|pinecone).")
    parser.add_argument("--index-path", default=str(DEFAULT_INDEX_PATH), help="Local vector snapshot path.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ingest = sub.add_parser("ingest", help="Update the index; a hosted one only embeds new or changed text.")
    _add_pipeline_paths(p_ingest)
    p_ingest.add_argument("--dry-run", action="store_true", help="Print the plan and its token cost; change nothing.")
    p_ingest.add_argument("--yes", action="store_true", help="Allow a run above 200,000 embedding tokens.")
    p_ingest.set_defaults(func=_cmd_ingest)

    p_eval = sub.add_parser("eval", help="Run the two-tier retrieval eval harness.")
    _add_eval_gates(p_eval)
    p_eval.add_argument("--no-unseen", action="store_true")
    p_eval.add_argument("--live", action="store_true")
    p_eval.add_argument("--sweep-floor", action="store_true")
    p_eval.add_argument("--report-out", default=None)
    p_eval.add_argument("--relevance-floor", type=float, default=None)
    p_eval.add_argument("--cascade-widen-floor", type=float, default=None)
    p_eval.set_defaults(func=_cmd_eval)

    p_beginner = sub.add_parser("eval-beginner", help="Score the local index on 120 beginner questions.")
    p_beginner.add_argument("--questions", default=str(DEFAULT_BEGINNER_PATH))
    p_beginner.add_argument("--min-hit-rate", type=float, default=0.90)
    p_beginner.set_defaults(func=_cmd_eval_beginner)

    p_build = sub.add_parser("build-index", help="Build the bundled local index (primary or fallback).")
    _add_pipeline_paths(p_build)
    _add_eval_gates(p_build)
    p_build.set_defaults(func=_cmd_build_index)

    p_search = sub.add_parser("search", help="Run a concept- or session-filtered search query.")
    p_search.add_argument("query")
    p_search.add_argument("--concept", action="append", default=[])
    p_search.add_argument("--session", action="append", default=[])
    p_search.add_argument("--track", action="append", default=[])
    p_search.add_argument("--max-difficulty", type=int, default=None)
    p_search.add_argument("--source-kind", action="append", choices=["lecture", "slide", "sheet", "post", "lab_guide"])
    p_search.add_argument("--preview-only", action="store_true")
    p_search.add_argument("--k", type=int, default=5)
    p_search.set_defaults(func=_cmd_search)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
