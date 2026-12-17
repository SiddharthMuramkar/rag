"""Command-line entry point: `ragbot ingest [...]`, `ragbot ask "<question>"`, `ragbot chat`, `ragbot eval [...]`, `ragbot eval-pedagogy [...]`, and `ragbot serve [...]`."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from typing import Literal, cast

from pinecone import PineconeError, RateLimitError

from ragbot.answer import AskError, ask
from ragbot.chat import run_chat
from ragbot.config import ENV_FILE, IMAGE_CACHE_PATH, PINECONE_KEY, REPO_ROOT, MissingKeyError, Settings, load_env_file
from ragbot.eval import (
    DEFAULT_GOLDEN_PATH,
    DEFAULT_SUMMARY_PATH,
    check_eval_thresholds,
    load_golden_set,
    run_eval,
    write_summary,
)
from ragbot.filters import SOURCE_KINDS, resolve_module, session_filters
from ragbot.images import VisionAccessError
from ragbot.ingest import IngestOptions, IngestReport, QuotaRefusedError, ingest
from ragbot.observability import configure_logfire
from ragbot.retrieval.base import Retriever

_DEFAULT_PEDAGOGY_MODELS = (
    "deepseek/deepseek-v4.1-flash,"
    "google/gemini-2.5-flash,"
    "google/gemini-2.5-flash-lite,"
    "openai/gpt-5-mini,"
    "anthropic/claude-haiku-4.5"
)
_DEFAULT_PEDAGOGY_JUDGE = "anthropic/claude-haiku-4.5"
_DEFAULT_PEDAGOGY_OUT = REPO_ROOT / "eval" / "pedagogy_report.json"
_DEFAULT_PEDAGOGY_MARKDOWN_OUT = REPO_ROOT / "eval" / "pedagogy_leaderboard.md"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ragbot", description="Terminal RAG chatbot over the course corpus.")
    commands = parser.add_subparsers(dest="command", required=True)

    ingest_cmd = commands.add_parser("ingest", help="Index prepared slide and transcript chunks into Pinecone.")
    ingest_cmd.add_argument("--corpus-root", type=Path, default=REPO_ROOT, help="Repo root holding prepared/.")
    ingest_cmd.add_argument("--dry-run", action="store_true", help="Print counts and estimates; no network calls.")
    ingest_cmd.add_argument(
        "--confirm-quota",
        action="store_true",
        help="Proceed even when the estimated tokens exceed the monthly embed budget.",
    )
    ingest_cmd.add_argument(
        "--skip-images",
        action="store_true",
        help="Make no vision calls. Index slide images already in the description cache; "
        "uncached images are left out of this run and keep their stored state.",
    )

    ask_cmd = commands.add_parser("ask", help="Ask one question. Prints the answer text only.")
    ask_cmd.add_argument("question", help="The question to answer from the indexed course corpus.")
    ask_cmd.add_argument(
        "--source-kind",
        choices=SOURCE_KINDS,
        help="Only answer from Chunks of this Source kind.",
    )
    ask_cmd.add_argument(
        "--module",
        type=_module_arg,
        help="Only answer from this module's Chunks, slides and transcripts. Canonical name, e.g. statistics.",
    )

    commands.add_parser(
        "chat",
        help="Chat over the course corpus. Earlier turns carry into later ones. 'quit' or Ctrl-C exits.",
    )

    eval_cmd = commands.add_parser(
        "eval", help="Run the golden set through ask(); write recall and grounding to a summary file."
    )
    eval_cmd.add_argument("--golden", type=Path, default=DEFAULT_GOLDEN_PATH, help="Golden question set (JSON).")
    eval_cmd.add_argument("--out", type=Path, default=DEFAULT_SUMMARY_PATH, help="Where to write the summary (JSON).")
    eval_cmd.add_argument(
        "--min-recall",
        type=float,
        default=0.0,
        help="Minimum recall@cutoff required to exit 0 (0 disables).",
    )
    eval_cmd.add_argument(
        "--min-grounded",
        type=float,
        default=0.0,
        help="Minimum grounded rate required to exit 0 (0 disables).",
    )
    eval_cmd.add_argument(
        "--max-errors",
        type=int,
        default=None,
        help="Maximum allowed question/judge errors before exiting 1 (default: 0).",
    )
    eval_cmd.add_argument(
        "--retriever",
        choices=("auto", "local", "pinecone"),
        default="auto",
        help="Retriever backend: auto (mode default), local (BM25, zero Pinecone spend), or pinecone.",
    )

    pedagogy_cmd = commands.add_parser(
        "eval-pedagogy",
        help="Run the 10-case live pedagogy benchmark through Vercel AI Gateway (blocks LithosAI).",
    )
    pedagogy_cmd.add_argument(
        "--models",
        default=_DEFAULT_PEDAGOGY_MODELS,
        help="Comma-separated Vercel AI Gateway candidate model IDs.",
    )
    pedagogy_cmd.add_argument(
        "--judge-model",
        default=_DEFAULT_PEDAGOGY_JUDGE,
        help="Cross-provider judge model ID (auto-switches when candidate == judge).",
    )
    pedagogy_cmd.add_argument(
        "--cases",
        default=None,
        help="Optional comma-separated subset of benchmark case IDs (default: all 10 cases).",
    )
    pedagogy_cmd.add_argument(
        "--retriever",
        choices=("local", "pinecone"),
        default="local",
        help="Retriever backend: local (default, zero Pinecone spend) or pinecone.",
    )
    pedagogy_cmd.add_argument(
        "--out",
        type=Path,
        default=_DEFAULT_PEDAGOGY_OUT,
        help="Where to write the full pedagogy benchmark JSON report.",
    )
    pedagogy_cmd.add_argument(
        "--markdown-out",
        type=Path,
        default=_DEFAULT_PEDAGOGY_MARKDOWN_OUT,
        help="Where to write the Markdown leaderboard report.",
    )
    pedagogy_cmd.add_argument(
        "--strict",
        action="store_true",
        help="Exit 1 if any evaluated model misses the Definition-of-Done targets.",
    )

    serve_cmd = commands.add_parser(
        "serve", help="Run the HTTP bridge the web app calls: SSE chat, corpus facets, slide images, actions."
    )
    serve_cmd.add_argument("--host", default="127.0.0.1", help="Address to bind. Default 127.0.0.1.")
    serve_cmd.add_argument("--port", type=int, default=8000, help="Port to bind. Default 8000.")
    serve_cmd.add_argument("--reload", action="store_true", help="Restart the server when source files change.")
    return parser


def main(argv: list[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    load_env_file()
    settings = Settings.from_env(os.environ)
    configure_logfire(settings)
    if args.command == "ingest":
        _run_ingest(args, settings)
    elif args.command == "ask":
        _run_ask(args, settings)
    elif args.command == "chat":
        _run_chat(settings)
    elif args.command == "eval":
        _run_eval(args, settings)
    elif args.command == "eval-pedagogy":
        _run_eval_pedagogy(args)
    elif args.command == "serve":
        _run_serve(args, settings)


def _eval_retriever(mode: str, settings: Settings) -> Retriever | None:
    if mode == "auto":
        return None
    if mode == "local":
        from ragbot.retrieval.local import LocalCorpusRetriever

        return LocalCorpusRetriever()
    if not settings.pinecone_api_key:
        raise MissingKeyError(f"Missing {PINECONE_KEY}. Set it in {ENV_FILE} or the environment, then re-run.")
    from ragbot.retrieval.pinecone import PineconeRetriever

    return PineconeRetriever(settings)


def _run_eval(args: argparse.Namespace, settings: Settings) -> None:
    try:
        items = load_golden_set(args.golden)
        retriever = _eval_retriever(args.retriever, settings)
        summary = run_eval(items, settings=settings, retriever=retriever)
    except MissingKeyError as exc:
        raise SystemExit(str(exc)) from exc
    summary["golden_set"] = str(args.golden)
    write_summary(summary, args.out)
    print(format_eval_report(summary, args.out))
    max_errors = 0 if args.max_errors is None else args.max_errors
    failures = check_eval_thresholds(
        summary,
        min_recall=args.min_recall,
        min_grounded=args.min_grounded,
        max_errors=max_errors,
    )
    if failures:
        for failure in failures:
            print(f"threshold failed: {failure}", file=sys.stderr)
        raise SystemExit(1)


def _csv_items(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [item.strip() for item in raw.split(",") if item.strip()]


def _run_eval_pedagogy(args: argparse.Namespace) -> None:
    from ragbot.eval_pedagogy import (
        LithosAIGuardError,
        format_markdown_leaderboard,
        run_pedagogy_benchmark,
    )

    models = _csv_items(args.models)
    if not models:
        raise SystemExit("--models must specify at least one Vercel AI Gateway model ID.")
    case_ids = _csv_items(args.cases) or None
    retriever_mode = cast(Literal["local", "pinecone"], args.retriever)
    try:
        report = run_pedagogy_benchmark(
            models=models,
            judge_model=args.judge_model,
            case_ids=case_ids,
            retriever_mode=retriever_mode,
            out_path=args.out,
            markdown_out=args.markdown_out,
        )
    except (MissingKeyError, LithosAIGuardError, ValueError) as exc:
        raise SystemExit(str(exc)) from exc
    print(format_markdown_leaderboard(report))
    print(f"report: {args.out}")
    if args.markdown_out is not None:
        print(f"leaderboard: {args.markdown_out}")
    if args.strict and not report.get("all_strict_passed"):
        raise SystemExit(1)


def format_eval_report(summary: dict, out: Path) -> str:
    cutoff = summary["cutoff"]
    recall = summary["recall_at_cutoff"]
    recall_text = (
        f"{recall:.2f} over {summary['in_corpus_count']} in-corpus questions"
        if recall is not None
        else "n/a (no in-corpus questions)"
    )
    return "\n".join(
        [
            f"questions: {summary['item_count']} answered: {summary['answered']} errors: {summary['errors']}",
            f"recall@{cutoff}: {recall_text}",
            f"grounded: {summary['grounded_count']}/{summary['graded_count']}",
            f"summary: {out}",
        ]
    )


def _module_arg(value: str) -> str:
    try:
        return resolve_module(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc


def _run_ask(args: argparse.Namespace, settings: Settings) -> None:
    filters = session_filters(source_kind=args.source_kind, module=args.module)
    try:
        answer = ask(args.question, session_filters=filters, settings=settings)
    except (MissingKeyError, AskError) as exc:
        raise SystemExit(str(exc)) from exc
    print(answer.text)


def _run_chat(settings: Settings) -> None:
    try:
        run_chat(settings)
    except MissingKeyError as exc:
        raise SystemExit(str(exc)) from exc


def _run_serve(args: argparse.Namespace, settings: Settings) -> None:
    # Imported here so the other commands do not load the web stack.
    import uvicorn

    if args.reload:
        # The reloader's child process builds the app itself, from the factory string.
        uvicorn.run("ragbot.server:app_from_env", factory=True, host=args.host, port=args.port, reload=True)
    else:
        from ragbot.server import create_app

        uvicorn.run(create_app(settings), host=args.host, port=args.port)


def _run_ingest(args: argparse.Namespace, settings: Settings) -> None:
    options = IngestOptions(
        settings=settings,
        dry_run=args.dry_run,
        confirm_quota=args.confirm_quota,
        skip_images=args.skip_images,
        image_cache_path=IMAGE_CACHE_PATH,
    )
    try:
        report = ingest(args.corpus_root, options)
    except MissingKeyError as exc:
        raise SystemExit(str(exc)) from exc
    except QuotaRefusedError as exc:
        raise SystemExit(str(exc)) from exc
    except VisionAccessError as exc:
        raise SystemExit(
            f"LithosAI refused the run: {exc}. Nothing was written this run. "
            "Fix the key, credit or model access, then re-run."
        ) from exc
    except RateLimitError as exc:
        raise SystemExit(
            "Pinecone rate limit or monthly quota hit while reading the index. Nothing was written this run. "
            f"Check usage in the Pinecone console and retry later. ({exc})"
        ) from exc
    except PineconeError as exc:
        raise SystemExit(
            f"Pinecone call failed while reading the index. Nothing was written this run. Retry later. ({exc})"
        ) from exc
    print(format_report(report))


def format_report(report: IngestReport) -> str:
    kinds = ", ".join(f"{kind} {count}" for kind, count in sorted(report.chunks_by_source_kind.items()))
    lines = [
        "dry run: no network calls made" if report.dry_run else "ingest report",
        f"chunks: {report.total_chunks} ({kinds})",
        f"estimated embed tokens per model: {report.estimated_embed_tokens:,} "
        f"(monthly budget {report.monthly_embed_token_budget:,})",
    ]
    if report.dry_run:
        lines.append(
            "upper bound: every text chunk, plus cached image descriptions. "
            "A real run estimates only added and updated chunks."
        )
    if report.images:
        skipped = f", skipped {report.images_skipped}" if report.images_skipped else ""
        if report.dry_run and report.images_skipped:  # skip mode: no vision estimate for skipped images
            lines.append(f"images: {report.images} (from cache {report.images_from_cache}{skipped})")
        elif report.dry_run:
            lines.append(
                f"images: {report.images} (from cache {report.images_from_cache}, "
                f"to describe {report.images_to_describe})"
            )
        else:
            lines.append(
                f"images: {report.images} (from cache {report.images_from_cache}, "
                f"described {report.images_described}, "
                f"description failed {len(report.description_failed_ids)}{skipped})"
            )
    if report.over_budget:
        lines.append("over budget: a real run needs --confirm-quota (the owner decides)")
    if not report.dry_run:
        lines.append(
            f"added: {report.added} updated: {report.updated} unchanged: {report.unchanged} "
            f"deleted: {report.deleted} failed: {report.failed} {report.failed_ids}"
        )
        if report.description_failed_ids:
            lines.append(f"description failed: {report.description_failed_ids}")
            lines.append(f"first description failure: {report.first_description_failure}")
        if report.failed:
            lines.append(f"first failure: {report.first_failure_reason}")
        if report.failed or report.description_failed_ids:
            lines.append("re-run ragbot ingest to retry the failed items")
    return "\n".join(lines)
