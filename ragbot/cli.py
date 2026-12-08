"""Command-line entry point: `ragbot ingest [--corpus-root PATH] [--dry-run] [--confirm-quota]`."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

from pinecone import PineconeError, RateLimitError

from ragbot.config import IMAGE_CACHE_PATH, REPO_ROOT, MissingKeyError, Settings, load_env_file
from ragbot.images import VisionAccessError
from ragbot.ingest import IngestOptions, IngestReport, QuotaRefusedError, ingest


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

    args = parser.parse_args(argv)
    load_env_file()
    settings = Settings.from_env(os.environ)
    if args.command == "ingest":
        _run_ingest(args, settings)


def _run_ingest(args: argparse.Namespace, settings: Settings) -> None:
    options = IngestOptions(
        settings=settings,
        dry_run=args.dry_run,
        confirm_quota=args.confirm_quota,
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
        if report.dry_run:
            lines.append(
                f"images: {report.images} (from cache {report.images_from_cache}, "
                f"to describe {report.images_to_describe})"
            )
        else:
            lines.append(
                f"images: {report.images} (from cache {report.images_from_cache}, "
                f"described {report.images_described}, "
                f"description failed {len(report.description_failed_ids)})"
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
