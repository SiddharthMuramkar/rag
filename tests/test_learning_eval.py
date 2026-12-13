"""Tests for the frozen beginner learning benchmark and manifest integrity."""

from __future__ import annotations

import os
import subprocess
import sys

import pytest

from ragbot.eval_learning import (
    BENCHMARK_DIR,
    format_markdown_report,
    load_glossary,
    load_misconception_personas,
    load_transfer_pack,
    main,
    verify_benchmark_manifest,
)


def test_benchmark_manifest_checksums_match_exactly() -> None:
    ok, errors = verify_benchmark_manifest(BENCHMARK_DIR)
    assert ok, f"Frozen benchmark checksums failed: {errors}"


def test_benchmark_fixtures_are_well_formed() -> None:
    glossary = load_glossary()
    transfer = load_transfer_pack()
    personas = load_misconception_personas()

    assert len(glossary) >= 40
    assert len(transfer["companies"]) == 2
    assert len(transfer["questions"]) >= 12
    assert len(personas) == 6
    for company in transfer["companies"]:
        if "balance_sheet_y2" in company:
            bs = company["balance_sheet_y2"]
            assert bs["total_assets"] == bs["total_liabilities_and_equity"]


def test_live_flag_refused_in_offline_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    with pytest.raises(RuntimeError, match="Refusing --live"):
        main(["--course", "accounting", "--live"])


def test_markdown_formatter_renders_failures_cleanly() -> None:
    from ragbot.eval_learning import GateResult, LearningEvalReport

    report = LearningEvalReport(
        course_slug="accounting",
        mode="offline",
        benchmark_verified=True,
        passed=False,
        gates=(
            GateResult(
                name="demo_gate",
                passed=False,
                summary="failed demo",
                failures=("issue A",),
            ),
        ),
        limits=("limit 1",),
    )
    md = format_markdown_report(report)
    assert "FAIL" in md
    assert "issue A" in md
    assert "limit 1" in md


def test_cli_runs_against_current_repo_without_crash(tmp_path) -> None:
    out_json = tmp_path / "report.json"
    out_md = tmp_path / "report.md"
    env = {**os.environ, "RAGBOT_OFFLINE": "1", "AI_GATEWAY_API_KEY": "", "LITHOSAI_API_KEY": ""}
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "ragbot.eval_learning",
            "--course",
            "accounting",
            "--out",
            str(out_json),
            "--md",
            str(out_md),
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    assert out_json.is_file()
    assert out_md.is_file()
