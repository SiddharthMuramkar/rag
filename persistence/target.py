"""Decides which database this process may use, so a preview deployment can never touch the production one."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urlsplit

PREVIEW_DSN_VARIABLE = "DIVERSIFIED_PREVIEW_DATABASE_URL"
PREVIEW_TEMPORARY_DSN = "sqlite:////tmp/diversified-preview.db"
LOCAL_DSN = "sqlite:///data/diversified.db"
# The Neon and Vercel integrations publish the same database under several names.
_SHARED_DSN_VARIABLES = (
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "POSTGRES_PRISMA_URL",
)
_HOW_TO_FIX = f"Set {PREVIEW_DSN_VARIABLE} to a Neon branch to give previews a database of their own."


class ProductionDatabaseRefused(RuntimeError):
    """A preview deployment was pointed at the production database."""


@dataclass(frozen=True)
class DatabaseTarget:
    """The database to use (None: none) and, when that needs explaining, one plain sentence why."""

    dsn: str | None
    notice: str | None = None


def is_preview() -> bool:
    """Return True on a Vercel preview deployment, at build time and at run time."""
    return os.getenv("VERCEL_ENV", "").strip() == "preview"


def _identity(dsn: str) -> tuple[str, ...]:
    """Reduce a DSN to what makes two of them the same database: server and name, not user, password, or pooling."""
    cleaned = dsn.strip()
    parts = urlsplit(cleaned)
    if parts.scheme.lower().split("+")[0] in ("postgres", "postgresql"):
        endpoint, dot, domain = (parts.hostname or "").lower().partition(".")
        host = endpoint.removesuffix("-pooler") + dot + domain
        name = unquote(parts.path.lstrip("/")) or parts.username or ""
        return "postgres", host, str(parts.port or 5432), name
    path = cleaned.removeprefix("sqlite:///").removeprefix("sqlite://")
    return "sqlite", str(Path(path).resolve())


def same_database(first: str, second: str) -> bool:
    """Return True when two DSNs open the same database, even with another user or through the pooler."""
    if ":memory:" in (first.strip(), second.strip()):
        return False
    return _identity(first) == _identity(second)


def points_at_production(dsn: str) -> bool:
    """Return True when a DSN opens the database that the shared, production-level variables name."""
    return any(same_database(dsn, shared) for name in _SHARED_DSN_VARIABLES if (shared := os.getenv(name, "").strip()))


def refuse_production_from_preview(dsn: str) -> None:
    """Raise when a preview is about to open the production database. Every connection passes this check."""
    if is_preview() and points_at_production(dsn):
        raise ProductionDatabaseRefused(
            f"This is a preview deployment and the database it was given is the production one. {_HOW_TO_FIX}"
        )


def choose_database(explicit_dsn: str | None = None, *, require_configured: bool = False) -> DatabaseTarget:
    """Pick the database for this environment; with `require_configured`, never invent a local one."""
    if explicit_dsn:
        refuse_production_from_preview(explicit_dsn)
        return DatabaseTarget(explicit_dsn)
    if is_preview():
        return _choose_for_preview(require_configured)
    configured = os.getenv("DATABASE_URL", "").strip()
    if configured:
        return DatabaseTarget(configured)
    if require_configured:
        return DatabaseTarget(None, "No DATABASE_URL is configured, so there is nothing to migrate or seed.")
    return DatabaseTarget(LOCAL_DSN)


def _choose_for_preview(require_configured: bool) -> DatabaseTarget:
    configured = os.getenv(PREVIEW_DSN_VARIABLE, "").strip()
    if configured and not points_at_production(configured):
        return DatabaseTarget(configured)
    if configured:
        reason = f"{PREVIEW_DSN_VARIABLE} is the production database, so this preview refuses to use it."
    elif any(os.getenv(name, "").strip() for name in _SHARED_DSN_VARIABLES):
        reason = "This preview has no database of its own and refuses to use DATABASE_URL, which production uses."
    else:
        reason = "This preview has no database of its own."
    if require_configured:
        return DatabaseTarget(None, f"{reason} No migrations, seeds, or writes were run. {_HOW_TO_FIX}")
    outcome = f"Progress is kept in a temporary file ({PREVIEW_TEMPORARY_DSN}) and will be lost."
    return DatabaseTarget(PREVIEW_TEMPORARY_DSN, f"{reason} {outcome} {_HOW_TO_FIX}")
