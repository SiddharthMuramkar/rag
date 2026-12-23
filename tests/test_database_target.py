"""A preview deployment must never migrate, seed, or write to the production database, however it is configured."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest

from api.app import create_app
from persistence.cli import main as persistence_main
from persistence.db import Database
from persistence.target import (
    PREVIEW_TEMPORARY_DSN,
    ProductionDatabaseRefused,
    choose_database,
    points_at_production,
    same_database,
)

NEON = "postgresql://owner:secret@ep-cool-sun-123456.us-east-2.aws.neon.tech/neondb?sslmode=require"
NEON_POOLED = "postgres://app_user:other@ep-cool-sun-123456-pooler.us-east-2.aws.neon.tech:5432/neondb"
NEON_BRANCH = "postgresql://owner:secret@ep-quiet-moon-654321.us-east-2.aws.neon.tech/neondb?sslmode=require"


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for name in (
        "VERCEL_ENV",
        "DATABASE_URL",
        "DATABASE_URL_UNPOOLED",
        "POSTGRES_URL",
        "POSTGRES_URL_NON_POOLING",
        "POSTGRES_PRISMA_URL",
        "DIVERSIFIED_PREVIEW_DATABASE_URL",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setattr("persistence.target.PREVIEW_TEMPORARY_DSN", f"sqlite:///{tmp_path / 'temporary.db'}")


@pytest.mark.parametrize(
    ("first", "second", "same"),
    [
        (NEON, NEON, True),
        (NEON, NEON_POOLED, True),  # other user, other password, pooled endpoint, explicit port
        (NEON, NEON_BRANCH, False),
        (NEON, NEON.replace("/neondb", "/staging"), False),
        (NEON, NEON.replace(".tech/", ".tech:6543/"), False),
        (NEON, "sqlite:///data/diversified.db", False),
        ("sqlite:///data/a.db", "sqlite:///data/../data/a.db", True),
        (":memory:", ":memory:", False),
    ],
)
def test_same_database(first: str, second: str, same: bool) -> None:
    assert same_database(first, second) is same
    assert same_database(second, first) is same


def test_generic_preview_with_only_the_production_url_keeps_away_from_it(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    production = tmp_path / "production.db"
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{production}")

    assert persistence_main(["seed", "--if-configured"]) == 0
    printed = capsys.readouterr().out
    assert printed.startswith("SKIPPED:")
    assert "refuses to use DATABASE_URL" in printed
    assert "No migrations, seeds, or writes were run" in printed
    assert "DIVERSIFIED_PREVIEW_DATABASE_URL" in printed

    with caplog.at_level(logging.WARNING, logger="api.app"):
        app = create_app()
    app.state.db.close()
    assert "refuses to use DATABASE_URL" in caplog.text
    assert "will be lost" in caplog.text
    assert app.state.db.dsn != f"sqlite:///{production}"
    assert not production.exists()


def test_preview_url_that_is_really_production_is_refused_in_app_and_build(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    production = tmp_path / "production.db"
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{production}")
    monkeypatch.setenv("DIVERSIFIED_PREVIEW_DATABASE_URL", f"sqlite:///{production}")

    assert persistence_main(["seed", "--if-configured"]) == 0
    assert "is the production database" in capsys.readouterr().out
    with caplog.at_level(logging.WARNING, logger="api.app"):
        app = create_app()
    app.state.db.close()
    assert "is the production database" in caplog.text
    assert not production.exists()


def test_naming_production_explicitly_from_a_preview_fails_loudly(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    production = f"sqlite:///{tmp_path / 'production.db'}"
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("DATABASE_URL", production)
    assert persistence_main(["seed", "--dsn", production]) == 1
    assert "REFUSED" in capsys.readouterr().err
    with pytest.raises(ProductionDatabaseRefused):
        create_app(production)
    with pytest.raises(ProductionDatabaseRefused):
        Database(production)
    assert not (tmp_path / "production.db").exists()


def test_every_shared_variable_name_counts_as_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("POSTGRES_URL_NON_POOLING", NEON)
    assert points_at_production(NEON_POOLED)
    with pytest.raises(ProductionDatabaseRefused) as refusal:
        Database(NEON_POOLED)
    assert "secret" not in str(refusal.value) and "neon.tech" not in str(refusal.value)
    assert not points_at_production(NEON_BRANCH)


def test_a_preview_with_its_own_branch_is_migrated_and_seeded(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    production, branch = tmp_path / "production.db", tmp_path / "branch.db"
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{production}")
    monkeypatch.setenv("DIVERSIFIED_PREVIEW_DATABASE_URL", f"sqlite:///{branch}")
    assert persistence_main(["seed", "--if-configured"]) == 0
    assert "OK: migrations=" in capsys.readouterr().out
    assert branch.is_file()
    assert not production.exists()


def test_production_and_local_choices_are_unchanged(monkeypatch: pytest.MonkeyPatch) -> None:
    assert choose_database().dsn == "sqlite:///data/diversified.db"
    nothing = choose_database(require_configured=True)
    assert nothing.dsn is None and nothing.notice is not None
    monkeypatch.setenv("DATABASE_URL", NEON)
    assert choose_database() == choose_database(require_configured=True)
    assert choose_database().dsn == NEON
    monkeypatch.setenv("VERCEL_ENV", "production")
    assert choose_database().dsn == NEON
    assert Database(NEON).dialect == "postgres"  # production itself may of course open it


def test_a_preview_without_any_database_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL_ENV", "preview")
    target = choose_database()
    assert target.notice is not None and "no database of its own" in target.notice
    assert target.dsn is not None and target.dsn.startswith("sqlite:///")
    assert PREVIEW_TEMPORARY_DSN == "sqlite:////tmp/diversified-preview.db"
