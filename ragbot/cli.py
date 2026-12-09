"""Command-line entry point: `ragbot ingest [...]`, `ragbot ask "<question>"`, `ragbot chat`, `ragbot eval [...]`, and `ragbot serve [...]`."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

from pinecone import PineconeError, RateLimitError

from ragbot.answer import AskError, ask
from ragbot.chat import run_chat
from ragbot.config import IMAGE_CACHE_PATH, REPO_ROOT, MissingKeyError, Settings, load_env_file
from ragbot.eval import DEFAULT_GOLDEN_PATH, DEFAULT_SUMMARY_PATH, load_golden_set, run_eval, write_summary
from ragbot.filters import SOURCE_KINDS, resolve_module, session_filters
from ragbot.images import VisionAccessError
from ragbot.ingest import IngestOptions, IngestReport, QuotaRefusedError, ingest
from ragbot.observability import configure_logfire


def main(argv: list[str] | None = None) -> None:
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

    serve_cmd = commands.add_parser(
        "serve", help="Run the HTTP bridge the web app calls: SSE chat, corpus facets, slide images, actions."
    )
    serve_cmd.add_argument("--host", default="127.0.0.1", help="Address to bind. Default 127.0.0.1.")
    serve_cmd.add_argument("--port", type=int, default=8000, help="Port to bind. Default 8000.")
    serve_cmd.add_argument("--reload", action="store_true", help="Restart the server when source files change.")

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
    elif args.command == "serve":
        _run_serve(args, settings)


def _run_eval(args: argparse.Namespace, settings: Settings) -> None:
    try:
        items = load_golden_set(args.golden)
        summary = run_eval(items, settings=settings)
    except MissingKeyError as exc:
        raise SystemExit(str(exc)) from exc
    summary["golden_set"] = str(args.golden)
    write_summary(summary, args.out)
    print(format_eval_report(summary, args.out))
    if summary["errors"]:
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
