"""Bring the database up to date when the app starts: one cheap query when nothing has to be done."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Literal

from core.loader import DEFAULT_CONTENT_DIR, CurriculumCatalog
from persistence.cli import CURRICULUM_HASH_KEY, compute_content_hash, sync_seed_if_needed
from persistence.db import Database
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, apply_migrations

_LOGGER = logging.getLogger(__name__)

StartupOutcome = Literal["current", "updated", "unreachable", "failed"]

_WHAT_IS_INSTALLED = (
    "SELECT 'migration' AS kind, version AS name, '' AS value FROM schema_migrations "
    "UNION ALL SELECT 'seed' AS kind, key AS name, value FROM seed_metadata"
)


def _installed(db: Database) -> set[tuple[str, str, str]]:
    """Read in one round trip which migrations and which content version the database has."""
    try:
        with db.transaction() as conn:
            rows = conn.fetch_all(_WHAT_IS_INSTALLED)
    except Exception as exc:
        if db.is_unreachable(exc):
            raise
        return set()  # a new database has neither table yet
    return {(str(r["kind"]), str(r["name"]), str(r["value"])) for r in rows}


def prepare_database(
    db: Database,
    catalog: CurriculumCatalog,
    *,
    content_dir: Path = DEFAULT_CONTENT_DIR,
    migrations_dir: Path = DEFAULT_MIGRATIONS_DIR,
) -> StartupOutcome:
    """Apply missing migrations and content, or nothing at all when the build already did.

    An unreachable server does not stop the app: pages that need no database keep working, and
    the rest recovers by itself, because every request opens its own connection. A failed update
    does not stop a deployed app either: the build is where it must fail, and by the time learners
    are here, the database as the last version left it is better than no site. A developer gets the error.
    """
    wanted = {("migration", path.name, "") for path in migrations_dir.glob("*.sql")}
    wanted.add(("seed", CURRICULUM_HASH_KEY, compute_content_hash(content_dir)))
    try:
        if wanted <= _installed(db):
            return "current"
    except Exception as exc:
        _LOGGER.error(
            "DATABASE_UNREACHABLE at startup (%s); starting without checking migrations and content",
            exc.__class__.__name__,
        )
        return "unreachable"
    try:
        migrations = apply_migrations(db, migrations_dir)
        seeded = sync_seed_if_needed(db, catalog, content_dir=content_dir)
    except Exception:
        if not os.getenv("VERCEL_ENV", "").strip():
            raise
        _LOGGER.exception("DATABASE_UPDATE_FAILED at startup; starting with the database as it is")
        return "failed"
    _LOGGER.info("DATABASE_UPDATED: migrations=%d curriculum=%s", len(migrations), seeded.curriculum_seeded)
    return "updated"
