"""The web app's types are written from the backend's models, and the files on disk are up to date."""

from __future__ import annotations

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
