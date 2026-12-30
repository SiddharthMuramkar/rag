"""The web app's types are written from the backend's models, and the files on disk are up to date."""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

from scripts.generate_ts_types import render_domain_ts, render_targets

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_it_writes_these_files_and_no_others() -> None:
    targets = render_targets()
    rel_names = {path.relative_to(REPO_ROOT).as_posix() for path in targets}
    assert rel_names == {
        "web/src/generated/domain.ts",
        "web/src/generated/api.ts",
        "web/src/generated/courseOutline.ts",
        "web/src/generated/lesson-steps.ts",
        "web/src/generated/classroom.ts",
        "web/src/generated/labs.ts",
        "web/src/generated/saved-widgets.ts",
    }


def test_generated_domain_ts_holds_what_the_pages_use() -> None:
    text = render_domain_ts()

    assert '"lab_guide"' in text
    for iface_name in (
        "SourceRef",
        "ModelCallRecord",
        "RetrievalCallRecord",
        "Session",
        "Module",
        "Track",
        "ChoiceOption",
        "EvidencePill",
        "LabVerdict",
        "TrapOutcome",
        "DecisionBrief",
    ):
        assert f"export interface {iface_name} {{" in text


def test_generate_ts_types_check_mode_matches_disk() -> None:
    res = subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "generate_ts_types.py"), "--check"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Generated TS files out of sync:\n{res.stdout}\n{res.stderr}"


def test_generated_ts_has_zero_empty_interfaces_and_includes_v4_contracts() -> None:
    targets = render_targets()
    empty_iface = re.compile(r"export interface \w+\s*\{\s*\}")
    for path, content in targets.items():
        assert empty_iface.search(content) is None, f"Empty TS interface found in {path.name}"

    by_name = {path.name: content for path, content in targets.items()}
    assert "excerpt: string | null;" in by_name["domain.ts"]
    assert "export type FormulaDisplayFmt =" in by_name["lesson-steps.ts"]
    assert "export interface StepFormula {" in by_name["lesson-steps.ts"]
    assert "export interface RealScenarioRef {" in by_name["lesson-steps.ts"]
    assert "StepClip" not in by_name["lesson-steps.ts"]
    assert "LessonExtra" not in by_name["lesson-steps.ts"]
    assert "StepClip" not in by_name["classroom.ts"]
    assert 'import type { Scene, StepNumber } from "./lesson-steps";' in by_name["classroom.ts"]
    assert '"breakdown"' in by_name["classroom.ts"]
    assert "breakdown: Scene | null;" in by_name["classroom.ts"]
    assert "active_breakdown_turn_id?: string | null;" in by_name["classroom.ts"]
    assert "breakdown_positions?:" in by_name["classroom.ts"]
    assert 'import type { Scene, StepFormula } from "./lesson-steps";' in by_name["api.ts"]
    assert "export interface BreakdownTelemetry {" in by_name["api.ts"]
    assert "export interface TelemetryGateCheck {" in by_name["api.ts"]
    assert "breakdown: BreakdownTelemetry | null;" in by_name["api.ts"]
    assert "export interface RefreshChoice {" in by_name["api.ts"]
    assert "export interface RefreshStepQuestion {" in by_name["api.ts"]
    assert 'action_kind: "formula_recall" | "step_check";' in by_name["api.ts"]
    assert "export type FormulaRecallStage =" in by_name["api.ts"]
    assert "export interface RecallChoice {" in by_name["api.ts"]
    assert "export interface TrapSegment {" in by_name["api.ts"]
    assert "export interface FormulaVaultResponse {" in by_name["api.ts"]
    assert "export interface FormulaRecallPrompt {" in by_name["api.ts"]
    assert "export interface FormulaRecallSubmitRequest {" in by_name["api.ts"]
    assert 'import type { Scene, StepNumber } from "./lesson-steps";' in by_name["saved-widgets.ts"]
    assert "export type SavedWidgetSourceKind =" in by_name["saved-widgets.ts"]
    assert "export type ControlPositionValue = boolean | number | string;" in by_name["saved-widgets.ts"]
    assert "export interface SavedWidget {" in by_name["saved-widgets.ts"]
    assert "export interface SaveWidgetRequest {" in by_name["saved-widgets.ts"]
    assert "export interface UpdateSavedWidgetRequest {" in by_name["saved-widgets.ts"]
