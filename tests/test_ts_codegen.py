"""Contract tests for Pydantic -> TypeScript & Zod 3 v2 codegen (#87)."""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

from scripts.generate_ts_types import render_domain_ts, render_targets
from visuals.catalog import PRIMITIVE_RULES

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_render_targets_includes_visuals_ts_and_existing_outputs() -> None:
    targets = render_targets()
    rel_names = {path.relative_to(REPO_ROOT).as_posix() for path in targets}
    assert rel_names == {
        "web/src/generated/domain.ts",
        "web/src/generated/api.ts",
        "web/src/generated/widgets.ts",
        "web/src/generated/widgetRegistry.ts",
        "web/src/generated/courseOutline.ts",
        "web/src/generated/visuals.ts",
    }


def test_generated_visuals_ts_quotes_at_path_and_emits_strict_zod_validators() -> None:
    targets = render_targets()
    visuals_path = REPO_ROOT / "web" / "src" / "generated" / "visuals.ts"
    assert visuals_path in targets
    text = targets[visuals_path]

    # "@path" must always be quoted in both TypeScript interfaces and Zod object literals.
    assert '"@path": string;' in text
    assert '"@path": z.string()' in text
    assert re.search(r"(?<!\")@path\s*:", text) is None

    # RFC 6901 /computed/* and /inputs/* regex patterns must be enforced in Zod 3 schemas.
    assert ".regex(new RegExp(" in text
    assert "^/computed/" in text
    assert "^/inputs/" in text
    assert "^/annotations/" in text

    # All 10 primitives and wire envelope validators must be exported with discriminated unions.
    for primitive_name in PRIMITIVE_RULES:
        assert f"export interface {primitive_name} {{" in text
        assert f'"{primitive_name}"' in text

    for symbol in (
        "export const VISUAL_PRIMITIVE_NAMES",
        "export type VisualComponent =",
        "export type VisualEnvelope =",
        "export const VisualComponentSchema",
        "export const VisualEnvelopeSchema",
        "export const VisualActionSchema",
        "export const VisualSurfaceSnapshotSchema",
        "export function isVisualPrimitiveName(",
        "export function validateVisualEnvelope(",
        "export function validateVisualSurfaceSnapshot(",
        "export function validateVisualAction(",
    ):
        assert symbol in text

    assert 'z.discriminatedUnion("component",' in text
    assert 'z.discriminatedUnion("kind",' in text


def test_generated_domain_ts_includes_v2_contracts_and_hides_server_only_trap_cards() -> None:
    text = render_domain_ts()

    assert '"lab_guide"' in text
    for type_name in (
        "PedagogicalRung",
        "ReasoningEffort",
        "PedagogyVersion",
        "RungNumber",
        "GoalEvidenceStatus",
        "ItemProvenance",
        "FormGroup",
        "AssessmentItemRole",
        "MisconceptionState",
        "MisconceptionSourceKind",
        "LabPhase",
        "LabSessionStatus",
        "TrapCardSeverity",
        "TrapOutcomeStatus",
        "ClassNumber",
    ):
        assert f"export type {type_name} =" in text

    for iface_name in (
        "PracticeQuestion",
        "LadderRung",
        "LearningGoal",
        "GoalEvidenceUpdate",
        "TutorReply",
        "AssessmentItem",
        "MisconceptionEntry",
        "AnchorCompanySelection",
        "LabClientView",
        "EvidencePill",
        "LabVerdict",
        "TrapOutcome",
        "DecisionBrief",
        "LabSessionState",
    ):
        assert f"export interface {iface_name} {{" in text

    # Server-only TrapCard and LabDefinition must never be exposed in client domain.ts.
    assert "export interface TrapCard" not in text
    assert "export interface LabDefinition" not in text


def test_generate_ts_types_check_mode_matches_disk() -> None:
    res = subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "generate_ts_types.py"), "--check"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Generated TS files out of sync:\n{res.stdout}\n{res.stderr}"
