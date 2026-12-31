"""Offline unit tests for Slice 0 LithosAI LeanBreakdown6 probe (SPEC-v4 §6.1, §12.1)."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import pydantic_ai as pai
import pytest

import scripts.probe_lithos_breakdown as probe
from agent.ports import LITHOS_FLASH_ULTRA, LITHOS_KIMI_PRO_ULTRA
from core.domain.scene_breakdown import BreakdownTutorOutput

_VALID_CARD_OUTPUT = BreakdownTutorOutput.model_validate(
    {
        "say": ["Profit and cash move on different clocks."],
        "breakdown": {
            "title": "Two ways to read the numbers",
            "view": {
                "kind": "cards",
                "cards": [
                    {"title": "On paper", "big": "Counts promises", "lines": ["Records work when earned"]},
                    {"title": "In the bank", "big": "Counts cash", "lines": ["Waits until money moves"]},
                ],
            },
            "say": [{"text": "Compare what was earned with what actually reached the bank."}],
        },
    }
)


def _sample_receipt_dict() -> dict[str, Any]:
    prompt = probe.PROMPT_PATH.read_text(encoding="utf-8")
    raw_block = prompt.split("```json\n")[1].split("\n```", 1)[0]
    parsed: dict[str, Any] = json.loads(raw_block)
    return parsed


def _passing_rows() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for cid, _, step, view, lost, _ in probe.PROBE_CASES:
        rows.append(
            {
                "case_id": cid,
                "step": step,
                "expected_view": view,
                "actual_view": view,
                "model_id": LITHOS_KIMI_PRO_ULTRA if lost else LITHOS_FLASH_ULTRA,
                "http_status": 200,
                "ttft_ms": 900 if not lost else 2200,
                "latency_ms": 2800 if not lost else 8500,
                "first_attempt_valid": True,
                "issue_codes": [],
                "error": None,
            }
        )
    return rows


def test_probe_matrix_matches_spec_section_12_1() -> None:
    assert len(probe.PROBE_CASES) == 12
    flash_cases = [(c[1], c[2], c[3]) for c in probe.PROBE_CASES if not c[4]]
    kimi_cases = [(c[1], c[2], c[3]) for c in probe.PROBE_CASES if c[4]]
    assert flash_cases == [
        ("1_01", 1, "bridge"),
        ("1_02", 2, "timeline"),
        ("1_04", 2, "bars"),
        ("1_04", 3, "bridge"),
        ("1_05", 1, "towers"),
        ("1_06", 2, "cards"),
        ("4_13", 1, "receipt"),
        ("4_13", 2, "towers"),
    ]
    assert kimi_cases == [
        ("1_01", 1, "bridge"),
        ("1_05", 1, "towers"),
        ("4_13", 1, "receipt"),
        ("4_13", 3, "cards"),
    ]

    flash_site = probe.site_for(False)
    assert flash_site.model_id == LITHOS_FLASH_ULTRA
    assert flash_site.reasoning_effort == "none"
    assert flash_site.max_tokens == 2400
    assert flash_site.timeout_s == 18.0
    assert flash_site.api_key_env == "LITHOSAI_API_KEY"

    kimi_site = probe.site_for(True)
    assert kimi_site.model_id == LITHOS_KIMI_PRO_ULTRA
    assert kimi_site.reasoning_effort == "medium"
    assert kimi_site.max_tokens == 4096
    assert kimi_site.timeout_s == 40.0
    assert kimi_site.api_key_env == "LITHOSAI_API_KEY"


def test_strict_schema_compilation_stock_and_lithos() -> None:
    result = probe.check_schema_compilation()
    assert result["passed"] is True
    for key in ("stock", "lithos"):
        stats = result[key]
        assert stats["strict"] is True
        assert 0 < stats["props"] <= 80
        assert 1 <= stats["depth"] <= 5
        assert stats["missing_addl_props_false"] == 0
        assert stats["empty_nodes"] == 0
        assert stats["bytes"] > 0
    assert result["stock"]["residual"]["const"] > 0
    assert result["lithos"]["residual"] == {"const": 0, "pattern": 0, "minItems": 0, "maxItems": 0}


def test_dry_run_passes_offline_without_writing_report(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    report_target = tmp_path / "should_not_be_created.json"
    code = probe.main(["--dry-run", "--out", str(report_target)])
    assert code == 0

    captured = capsys.readouterr()
    assert captured.err == ""
    payload = json.loads(captured.out)
    assert payload["mode"] == "dry_run"
    assert payload["passed"] is True
    assert payload["schema"]["passed"] is True
    assert payload["prompt_chars"] > 0
    assert payload["cases_loaded"] == 12
    assert len(payload["sample_validations"]) >= 2
    assert all(item["valid"] is True and item["issues"] == [] for item in payload["sample_validations"])
    assert not report_target.exists()
    assert not probe.DEFAULT_OUT.exists()


def test_refuses_live_spend_without_flag_or_api_key(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-key-should-not-bypass-flag")
    assert probe.main([]) == 2
    err = capsys.readouterr().err
    assert "Refusing live spend" in err
    assert "--confirm-live-spend" in err

    monkeypatch.delenv("LITHOSAI_API_KEY", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "must-never-be-sniffed")
    assert probe.main(["--confirm-live-spend"]) == 2
    err = capsys.readouterr().err
    assert "Refusing live spend" in err
    assert "LITHOSAI_API_KEY" in err

    monkeypatch.setenv("LITHOSAI_API_KEY", "   ")
    assert probe.main(["--confirm-live-spend"]) == 2
    assert "LITHOSAI_API_KEY" in capsys.readouterr().err


def test_validate_output_catches_real_slice1_invariants() -> None:
    prompt = probe.PROMPT_PATH.read_text(encoding="utf-8").strip()
    c07 = next(c for c in probe.PROBE_CASES if c[0] == "c07_4_13_s1")
    _, allowed, grounding = probe.load_case_context(c07, prompt)
    assert allowed == frozenset()

    valid_out = BreakdownTutorOutput.model_validate(
        {"say": ["Here is a snapshot holding the loan rate fixed."], "breakdown": _sample_receipt_dict()}
    )
    assert probe.validate_output(valid_out, allowed, grounding) == []

    acronym_out = BreakdownTutorOutput.model_validate(
        {"say": ["Tax savings lower WACC on this clinic loan."], "breakdown": _sample_receipt_dict()}
    )
    assert "untaught_abbreviation" in probe.validate_output(acronym_out, allowed, grounding)

    law5_out = BreakdownTutorOutput.model_validate(
        {"say": ["Loans take $1,800 then $450 then $1,350 at 25% tax."], "breakdown": _sample_receipt_dict()}
    )
    assert "law5_paragraph" in probe.validate_output(law5_out, allowed, grounding)

    two_ctrl = _sample_receipt_dict()
    two_ctrl["controls"].append({"type": "switch", "id": "extra", "label": "Extra switch", "start": False})
    two_ctrl_out = BreakdownTutorOutput.model_validate({"say": ["Two controls."], "breakdown": two_ctrl})
    assert "too_many_controls" in probe.validate_output(two_ctrl_out, allowed, grounding)

    bad_round = {
        "title": "Rounding drift test",
        "controls": [{"type": "slider", "id": "n", "label": "Parts", "min": 1, "max": 2, "step": 1, "start": 1}],
        "values": [{"id": "part", "formula": "1.4 * n"}],
        "view": {
            "kind": "receipt",
            "heading": "Rounding test",
            "fmt": "$",
            "lines": [
                {"label": "First", "value": "part", "role": "plus"},
                {"label": "Second", "value": "part", "role": "plus"},
                {"label": "Total", "value": "part + part", "role": "total"},
            ],
        },
        "say": [{"text": "Total is {part + part|$}."}],
    }
    bad_round_out = BreakdownTutorOutput.model_validate({"say": ["Check rounding."], "breakdown": bad_round})
    assert "receipt_rounding" in probe.validate_output(bad_round_out, allowed, grounding)

    null_out = BreakdownTutorOutput.model_validate({"say": ["WACC drops after tax."], "breakdown": None})
    null_issues = probe.validate_output(null_out, allowed, grounding)
    assert "missing_breakdown" in null_issues
    assert "untaught_abbreviation" in null_issues


def test_evaluate_gates_passes_at_12_of_12_and_11_of_12() -> None:
    rows = _passing_rows()
    ev = probe.evaluate_gates(rows)
    assert ev["passed"] is True
    assert ev["gates"]["http_200"]["passed"] is True
    assert ev["gates"]["first_attempt_valid"]["passed"] is True
    assert ev["gates"]["flash_latency"]["passed"] is True
    assert ev["gates"]["safety_invariants"]["passed"] is True

    rows[1]["first_attempt_valid"] = False
    rows[1]["issue_codes"] = ["static_takeaway"]
    ev_11 = probe.evaluate_gates(rows)
    assert ev_11["passed"] is True
    assert ev_11["gates"]["first_attempt_valid"]["valid"] == 11
    assert ev_11["gates"]["first_attempt_valid"]["required"] == 11

    rows_s2 = _passing_rows()
    rows_s2[1]["first_attempt_valid"] = False
    rows_s2[1]["issue_codes"] = ["untaught_abbreviation"]
    ev_s2 = probe.evaluate_gates(rows_s2)
    assert ev_s2["gates"]["safety_invariants"]["step1_untaught_acronyms"] == 0
    assert ev_s2["gates"]["safety_invariants"]["passed"] is True
    assert ev_s2["passed"] is True


def test_evaluate_gates_rejects_empty_http_validity_and_latency_failures() -> None:
    assert probe.evaluate_gates([])["passed"] is False

    rows_http = _passing_rows()
    rows_http[8]["http_status"] = 500
    ev_http = probe.evaluate_gates(rows_http)
    assert ev_http["passed"] is False
    assert ev_http["gates"]["http_200"]["passed"] is False

    rows_val = _passing_rows()
    for idx in (1, 2):
        rows_val[idx]["first_attempt_valid"] = False
        rows_val[idx]["issue_codes"] = ["static_takeaway"]
    ev_val = probe.evaluate_gates(rows_val)
    assert ev_val["passed"] is False
    assert ev_val["gates"]["first_attempt_valid"]["passed"] is False

    rows_ttft = _passing_rows()
    for r in rows_ttft[:8]:
        r["ttft_ms"] = 1600
    ev_ttft = probe.evaluate_gates(rows_ttft)
    assert ev_ttft["passed"] is False
    assert ev_ttft["gates"]["flash_latency"]["passed"] is False
    assert ev_ttft["gates"]["flash_latency"]["p50_ttft_ms"] == 1600

    rows_p90 = _passing_rows()
    rows_p90[0]["latency_ms"] = 4600
    ev_p90 = probe.evaluate_gates(rows_p90)
    assert ev_p90["passed"] is False
    assert ev_p90["gates"]["flash_latency"]["passed"] is False
    assert ev_p90["gates"]["flash_latency"]["p90_latency_ms"] == 4600

    rows_missing_lat = _passing_rows()
    rows_missing_lat[0]["ttft_ms"] = None
    assert probe.evaluate_gates(rows_missing_lat)["gates"]["flash_latency"]["passed"] is False


@pytest.mark.parametrize(
    ("row_idx", "issue_code", "counter_key"),
    [
        (0, "untaught_abbreviation", "step1_untaught_acronyms"),
        (6, "receipt_rounding", "rounding_mismatches"),
        (4, "towers_rounding", "rounding_mismatches"),
        (2, "too_many_controls", "too_many_controls"),
        (3, "law5_paragraph", "law5_violations"),
        (5, "law5_takeaway", "law5_violations"),
    ],
)
def test_evaluate_gates_rejects_every_safety_invariant(row_idx: int, issue_code: str, counter_key: str) -> None:
    rows = _passing_rows()
    rows[row_idx]["first_attempt_valid"] = False
    rows[row_idx]["issue_codes"] = [issue_code]
    ev = probe.evaluate_gates(rows)
    assert ev["passed"] is False
    assert ev["gates"]["safety_invariants"]["passed"] is False
    assert ev["gates"]["safety_invariants"][counter_key] == 1


def test_live_probe_http_400_falls_back_to_lithos_transformer(tmp_path: Path) -> None:
    calls: list[tuple[str, bool]] = []

    async def fake_caller(
        case: probe.Case,
        prompt: str,
        user: str,
        *,
        api_key: str,
        base_url: str,
        use_lithos: bool,
    ) -> tuple[BreakdownTutorOutput, int, int]:
        assert api_key == "test-key"
        assert base_url == "https://lithos.example/v1"
        assert prompt and user
        calls.append((case[0], use_lithos))
        if not use_lithos:
            raise pai.ModelHTTPError(status_code=400, model_name=LITHOS_FLASH_ULTRA, body="const unsupported")
        return _VALID_CARD_OUTPUT, 450, 1400

    out_file = tmp_path / "probe_report.json"
    report = asyncio.run(
        probe.run_live_probe(
            api_key="test-key",
            base_url="https://lithos.example/v1",
            out_path=out_file,
            caller=fake_caller,
        )
    )
    assert calls[0] == ("c01_1_01_s1", False)
    assert calls[1] == ("c01_1_01_s1", True)
    assert len(calls) == 13
    assert all(flag is True for _, flag in calls[1:])
    assert report["stock_http_400"] is True
    assert report["recommended_transformer"] == "_LithosJsonSchemaTransformer"
    assert report["passed"] is True
    assert out_file.is_file()
    assert json.loads(out_file.read_text(encoding="utf-8")) == report


def test_live_probe_stock_200_and_cli_exit_code_on_gate_failure(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    async def stock_ok_caller(
        case: probe.Case,
        prompt: str,
        user: str,
        *,
        api_key: str,
        base_url: str,
        use_lithos: bool,
    ) -> tuple[BreakdownTutorOutput, int, int]:
        assert use_lithos is False
        return _VALID_CARD_OUTPUT, 500, 1600

    out_ok = tmp_path / "ok.json"
    report = asyncio.run(
        probe.run_live_probe(api_key="k", base_url="https://lithos.example/v1", out_path=out_ok, caller=stock_ok_caller)
    )
    assert report["stock_http_400"] is False
    assert report["recommended_transformer"] == "OpenAIJsonSchemaTransformer"
    assert report["passed"] is True

    async def http_500_caller(
        case: probe.Case,
        prompt: str,
        user: str,
        *,
        api_key: str,
        base_url: str,
        use_lithos: bool,
    ) -> tuple[BreakdownTutorOutput, int, int]:
        assert use_lithos is False
        if case[0] == "c09_1_01_s1_lost":
            raise pai.ModelHTTPError(status_code=500, model_name=LITHOS_KIMI_PRO_ULTRA, body="upstream 500")
        return _VALID_CARD_OUTPUT, 500, 1600

    rep_500 = asyncio.run(
        probe.run_live_probe(
            api_key="k",
            base_url="https://lithos.example/v1",
            out_path=tmp_path / "err500.json",
            caller=http_500_caller,
        )
    )
    assert rep_500["stock_http_400"] is False
    assert rep_500["passed"] is False
    assert rep_500["gates"]["http_200"]["passed"] is False
    assert rep_500["gates"]["http_200"]["ok_count"] == 11

    async def failing_probe(*, api_key: str, base_url: str, out_path: Path) -> dict[str, Any]:
        return {
            "mode": "live",
            "passed": False,
            "stock_http_400": False,
            "recommended_transformer": "OpenAIJsonSchemaTransformer",
            "gates": {"http_200": {"passed": False, "ok_count": 11, "total": 12}},
        }

    monkeypatch.setenv("LITHOSAI_API_KEY", "test-key")
    monkeypatch.setattr(probe, "run_live_probe", failing_probe)
    assert probe.main(["--confirm-live-spend", "--out", str(tmp_path / "fail.json")]) == 1
    summary = json.loads(capsys.readouterr().out)
    assert summary["passed"] is False
