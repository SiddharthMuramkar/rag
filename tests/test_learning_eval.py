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


def test_illustrative_business_statements_includes_world_baseline() -> None:
    from ragbot.course.real_statements import illustrative_business_statements

    tech = illustrative_business_statements(world_context="tech", scenario_key="credit_vs_cash")
    baseline = tech["scenarioBaseline"]
    assert baseline["revenue"] == 240.0
    assert baseline["capex"] == 36.0
    assert baseline["creditSalesUncollected"] == 30.0
    cf_rows = {row["key"]: row["values"][0] for row in tech["statements"][2]["rows"]}
    assert cf_rows["delta_ncwc"] == -24.0
    bs_rows = {row["key"]: row["values"][-1] for row in tech["statements"][0]["rows"]}
    assert bs_rows["cash"] == 36.8
