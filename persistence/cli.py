"""Database migration and idempotent content seeding CLI, and the content fingerprint both it and startup use.

Usage:
    uv run python -m persistence.cli seed
    uv run python -m persistence.cli seed --force
    uv run python -m persistence.cli seed --if-configured
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from core.loader import DEFAULT_CONTENT_DIR, CurriculumCatalog, load_curriculum
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows
from persistence.target import ProductionDatabaseRefused, choose_database

CURRICULUM_HASH_KEY = "curriculum_hash"


@dataclass(frozen=True)
class SeedSyncResult:
    """Whether the course was written to the database, or was already there."""

    curriculum_seeded: bool
    curriculum_hash: str


def compute_content_hash(content_dir: Path = DEFAULT_CONTENT_DIR) -> str:
    """One fingerprint for every JSON file of the course: the same files always give the same one."""
    digest = hashlib.sha256()
    for path in sorted(content_dir.rglob("*.json"), key=lambda p: p.relative_to(content_dir).as_posix()):
        digest.update(path.relative_to(content_dir).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def read_seed_metadata(db: Database) -> dict[str, str]:
    """Return stored seed_metadata key/value pairs."""
    with db.transaction() as conn:
        rows = conn.fetch_all("SELECT key, value FROM seed_metadata")
    return {str(row["key"]): str(row["value"]) for row in rows}


def write_seed_metadata(db: Database, key: str, value: str) -> None:
    """Upsert one fingerprint entry into seed_metadata."""
    now = datetime.now(UTC).isoformat()
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO seed_metadata (key, value, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            (key, value, now),
        )


def sync_seed_if_needed(
    db: Database, catalog: CurriculumCatalog, *, content_dir: Path = DEFAULT_CONTENT_DIR, force: bool = False
) -> SeedSyncResult:
    """Write the course to the database only when its fingerprint changed or force=True.

    Several instances can start at the same moment, so the check and the writes happen under one lock:
    the first one seeds, and the others then find nothing left to do.
    """
    wanted = compute_content_hash(content_dir)
    with db.one_at_a_time("seed"):
        stored = {} if force else read_seed_metadata(db)
        seeded = stored.get(CURRICULUM_HASH_KEY) != wanted
        if seeded:
            seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
            write_seed_metadata(db, CURRICULUM_HASH_KEY, wanted)
    return SeedSyncResult(curriculum_seeded=seeded, curriculum_hash=wanted)


def resolve_database_dsn(explicit_dsn: str | None = None, *, require_configured: bool = False) -> str | None:
    """Return the database for this environment; None when `require_configured` and there is none to use."""
    return choose_database(explicit_dsn, require_configured=require_configured).dsn


def _cmd_seed(args: argparse.Namespace) -> int:
    try:
        target = choose_database(args.dsn, require_configured=args.if_configured)
    except ProductionDatabaseRefused as exc:
        print(f"REFUSED: {exc}", file=sys.stderr)
        return 1
    if target.dsn is None:
        print(f"SKIPPED: {target.notice}")
        return 0
    if target.notice:
        print(f"NOTE: {target.notice}")
    db = Database(target.dsn)
    try:
        applied = apply_migrations(db)
        result = sync_seed_if_needed(db, load_curriculum(), force=args.force)
        print(f"OK: migrations={len(applied)} curriculum_seeded={result.curriculum_seeded} dialect={db.dialect}")
        return 0
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Diversified persistence migration & seed CLI.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_seed = sub.add_parser("seed", help="Apply SQL migrations and idempotently seed the curriculum.")
    p_seed.add_argument("--dsn", default=None, help="Explicit database DSN override.")
    p_seed.add_argument("--force", action="store_true", help="Re-run all upserts even if the fingerprint matches.")
    p_seed.add_argument(
        "--if-configured",
        action="store_true",
        help="Exit 0 without doing anything when this environment has no database it may write to (build hooks).",
    )
    p_seed.set_defaults(func=_cmd_seed)
    parsed = parser.parse_args(argv)
    return int(parsed.func(parsed))


if __name__ == "__main__":
    raise SystemExit(main())
