"""Idempotent ordered SQL migration runner for SQLite and PostgreSQL."""

from datetime import UTC, datetime
from pathlib import Path

from persistence.db import Connection, Database

DEFAULT_MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


def _split_sql_statements(sql_text: str) -> list[str]:
    """Split a migration file into non-empty statements, ignoring '--' comments."""
    cleaned_lines: list[str] = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        cleaned_lines.append(line)
    joined = "\n".join(cleaned_lines)
    return [stmt.strip() for stmt in joined.split(";") if stmt.strip()]


def _ensure_migrations_table(conn: Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL
        )
        """
    )


def _lock_migrations(conn: Connection) -> None:
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended('diversified.schema_migrations', 0))")
    else:
        conn.execute("BEGIN IMMEDIATE")


def _read_versions(conn: Connection) -> list[str]:
    _ensure_migrations_table(conn)
    rows = conn.fetch_all("SELECT version FROM schema_migrations ORDER BY version ASC")
    return [str(row["version"]) for row in rows]


def applied_versions(db: Database) -> list[str]:
    """Return sorted list of already-applied migration filenames."""
    with db.transaction() as conn:
        _lock_migrations(conn)
        return _read_versions(conn)


def apply_migrations(
    db: Database,
    migrations_dir: Path = DEFAULT_MIGRATIONS_DIR,
) -> list[str]:
    """Apply all unapplied numbered *.sql migrations in order; safe to run repeatedly."""
    sql_files = sorted(migrations_dir.glob("*.sql"))
    newly_applied: list[str] = []
    with db.transaction() as conn:
        _lock_migrations(conn)
        already_applied = set(_read_versions(conn))
        for path in sql_files:
            if path.name in already_applied:
                continue
            for statement in _split_sql_statements(path.read_text(encoding="utf-8")):
                conn.execute(statement)
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
                (path.name, datetime.now(UTC).isoformat()),
            )
            newly_applied.append(path.name)
    return newly_applied
