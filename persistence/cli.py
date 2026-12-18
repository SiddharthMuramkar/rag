"""Database migration and idempotent content seeding CLI + cold-start fingerprint sync.

Usage:
    uv run python -m persistence.cli seed
    uv run python -m persistence.cli seed --force
    uv run python -m persistence.cli seed --if-configured
"""

from __future__ import annotations

import argparse
import hashlib
import os
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from assessment.item_bank import load_seed_items
from core.domain import Item
from core.loader import DEFAULT_CONTENT_DIR, CurriculumCatalog, load_curriculum
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows

CURRICULUM_HASH_KEY = "curriculum_hash"
ITEMS_HASH_KEY = "items_hash"


@dataclass(frozen=True)
class SeedSyncResult:
    """Summary of which seed passes executed vs. skipped on fingerprint match."""

    curriculum_seeded: bool
    items_seeded: bool
    curriculum_hash: str
    items_hash: str


def _hash_files(base_dir: Path, paths: list[Path]) -> str:
    digest = hashlib.sha256()
    for path in sorted(paths, key=lambda p: p.relative_to(base_dir).as_posix()):
        digest.update(path.relative_to(base_dir).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def compute_content_hashes(content_dir: Path = DEFAULT_CONTENT_DIR) -> tuple[str, str]:
    """Compute deterministic SHA-256 hashes for curriculum JSON files and item-pool JSON files."""
    items_dir = content_dir / "items"
    all_json = sorted(content_dir.rglob("*.json"))
    item_files = [p for p in all_json if items_dir in p.parents]
    curriculum_files = [p for p in all_json if items_dir not in p.parents]
    return _hash_files(content_dir, curriculum_files), _hash_files(content_dir, item_files)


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
    db: Database,
    catalog: CurriculumCatalog,
    assessment_repo: AssessmentRepository,
    *,
    content_dir: Path = DEFAULT_CONTENT_DIR,
    force: bool = False,
    item_loader: Callable[[CurriculumCatalog], list[Item]] | None = None,
) -> SeedSyncResult:
    """Seed baseline rows and item pool only when content fingerprints changed or force=True."""
    curriculum_hash, items_hash = compute_content_hashes(content_dir)
    stored = {} if force else read_seed_metadata(db)

    curriculum_seeded = False
    if force or stored.get(CURRICULUM_HASH_KEY) != curriculum_hash:
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        write_seed_metadata(db, CURRICULUM_HASH_KEY, curriculum_hash)
        curriculum_seeded = True

    items_seeded = False
    if force or stored.get(ITEMS_HASH_KEY) != items_hash:
        loader = item_loader or load_seed_items
        assessment_repo.seed_item_pool(loader(catalog))
        write_seed_metadata(db, ITEMS_HASH_KEY, items_hash)
        items_seeded = True

    return SeedSyncResult(
        curriculum_seeded=curriculum_seeded,
        items_seeded=items_seeded,
        curriculum_hash=curriculum_hash,
        items_hash=items_hash,
    )


def resolve_database_dsn(explicit_dsn: str | None = None, *, require_configured: bool = False) -> str | None:
    """Resolve DB DSN matching api/app.py precedence; return None when require_configured and unset."""
    if explicit_dsn:
        return explicit_dsn
    vercel_env = os.getenv("VERCEL_ENV")
    if vercel_env == "preview":
        configured = os.getenv("DIVERSIFIED_PREVIEW_DATABASE_URL")
        if configured:
            return configured
        return None if require_configured else "sqlite:////tmp/diversified-preview.db"
    configured = os.getenv("DATABASE_URL")
    if configured:
        return configured
    return None if require_configured else "sqlite:///data/diversified.db"


def _cmd_seed(args: argparse.Namespace) -> int:
    dsn = resolve_database_dsn(args.dsn, require_configured=args.if_configured)
    if dsn is None:
        print("Skipping build-time seed: no DATABASE_URL configured.")
        return 0
    db = Database(dsn)
    try:
        applied = apply_migrations(db)
        catalog = load_curriculum()
        repo = AssessmentRepository(db)
        result = sync_seed_if_needed(db, catalog, repo, force=args.force)
        print(
            f"OK: migrations={len(applied)} curriculum_seeded={result.curriculum_seeded} "
            f"items_seeded={result.items_seeded} dialect={db.dialect}"
        )
        return 0
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Diversified persistence migration & seed CLI.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_seed = sub.add_parser("seed", help="Apply SQL migrations and idempotently seed curriculum + item pool.")
    p_seed.add_argument("--dsn", default=None, help="Explicit database DSN override.")
    p_seed.add_argument("--force", action="store_true", help="Re-run all upserts even if hashes match.")
    p_seed.add_argument(
        "--if-configured",
        action="store_true",
        help="No-op with exit code 0 when no DATABASE_URL is configured (safe for CI/Vercel build hooks).",
    )
    p_seed.set_defaults(func=_cmd_seed)
    parsed = parser.parse_args(argv)
    return int(parsed.func(parsed))


if __name__ == "__main__":
    raise SystemExit(main())
