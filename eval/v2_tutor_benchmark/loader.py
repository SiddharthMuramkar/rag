"""SHA-256 manifest verification, locked suite loaders, and <=80-turn / <=$3.00 TurnBudget."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from eval.v2_tutor_benchmark.schemas import (
    CheckGradingProbeSuite,
    JudgeRubricSpec,
    PersonaSuite,
    Tier3RunBundle,
)

BENCHMARK_DIR = Path(__file__).resolve().parent
MANIFEST_FILENAME = "manifest.sha256"
LOCKED_FILES: tuple[str, ...] = (
    "personas.json",
    "check_grading_probes.json",
    "judge_rubric.json",
)
MAX_TIER3_TURNS = 80
MAX_TIER3_USD = 3.00

BudgetCategory = Literal["tutor", "lab", "probe", "judge"]


class ManifestIntegrityError(RuntimeError):
    """Raised when a locked Tier 3 benchmark file is missing, unlisted, or fails SHA-256 check."""


class Tier3BudgetExceeded(RuntimeError):
    """Raised before executing any live or judge call that would exceed the Tier 3 budget."""


def compute_bytes_sha256(data: bytes) -> str:
    """Return lowercase hex SHA-256 digest of raw bytes."""
    return hashlib.sha256(data).hexdigest()


def compute_sha256(path: Path) -> str:
    """Return lowercase hex SHA-256 digest of a file on disk."""
    return compute_bytes_sha256(path.read_bytes())


def compute_run_bundle_sha256(bundle: Tier3RunBundle) -> str:
    """Compute a stable SHA-256 over the transcript bundle independent of run_sha256 itself."""
    canonical_payload = bundle.model_copy(update={"run_sha256": ""}).model_dump(mode="json")
    encoded = json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return compute_bytes_sha256(encoded)


def parse_manifest(manifest_path: Path) -> dict[str, str]:
    """Parse a standard `sha256sum` manifest into `{filename: hex_digest}`."""
    if not manifest_path.is_file():
        raise ManifestIntegrityError(f"Missing Tier 3 manifest: {manifest_path}")
    entries: dict[str, str] = {}
    for lineno, raw_line in enumerate(manifest_path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) != 2 or len(parts[0]) != 64:
            raise ManifestIntegrityError(f"Malformed manifest line {lineno} in {manifest_path}: {raw_line!r}")
        digest, filename = parts[0].lower(), parts[1]
        if filename in entries:
            raise ManifestIntegrityError(f"Duplicate manifest entry {filename!r} in {manifest_path}")
        entries[filename] = digest
    return entries


def verify_manifest(benchmark_dir: Path = BENCHMARK_DIR) -> dict[str, str]:
    """Verify every locked Tier 3 file matches its recorded SHA-256 digest in manifest.sha256."""
    manifest_path = benchmark_dir / MANIFEST_FILENAME
    expected = parse_manifest(manifest_path)
    missing_from_manifest = [name for name in LOCKED_FILES if name not in expected]
    if missing_from_manifest:
        raise ManifestIntegrityError(
            f"Manifest {manifest_path} is missing required locked files: {missing_from_manifest}"
        )
    verified: dict[str, str] = {}
    for filename, expected_digest in expected.items():
        target = benchmark_dir / filename
        if not target.is_file():
            raise ManifestIntegrityError(f"Locked benchmark file missing: {target}")
        actual_digest = compute_sha256(target)
        if actual_digest != expected_digest:
            raise ManifestIntegrityError(
                f"SHA-256 mismatch for {filename}: expected {expected_digest}, got {actual_digest}"
            )
        verified[filename] = actual_digest
    return verified


def load_persona_suite(benchmark_dir: Path = BENCHMARK_DIR) -> PersonaSuite:
    """Verify SHA-256 manifest and load the 12-persona Class 1 + Lab Tier 3 suite."""
    verify_manifest(benchmark_dir)
    raw = json.loads((benchmark_dir / "personas.json").read_text(encoding="utf-8"))
    suite = PersonaSuite.model_validate(raw)
    ids = [p.persona_id for p in suite.personas]
    if len(set(ids)) != len(ids):
        raise ValueError("Persona suite contains duplicate persona_id values.")
    return suite


def load_check_grading_probes(benchmark_dir: Path = BENCHMARK_DIR) -> CheckGradingProbeSuite:
    """Verify SHA-256 manifest and load the 13 canonical Appendix check_grading probes."""
    verify_manifest(benchmark_dir)
    raw = json.loads((benchmark_dir / "check_grading_probes.json").read_text(encoding="utf-8"))
    return CheckGradingProbeSuite.model_validate(raw)


def load_judge_rubric(benchmark_dir: Path = BENCHMARK_DIR) -> JudgeRubricSpec:
    """Verify SHA-256 manifest and load the 6-dimension Kimi Layer B rubric."""
    verify_manifest(benchmark_dir)
    raw = json.loads((benchmark_dir / "judge_rubric.json").read_text(encoding="utf-8"))
    return JudgeRubricSpec.model_validate(raw)


@dataclass
class Tier3TurnBudget:
    """Hard turn (<= 80) and estimated USD (<= $3.00) guard shared across Tutor, Lab, Probe, and Judge calls."""

    max_turns: int = MAX_TIER3_TURNS
    max_usd: float = MAX_TIER3_USD
    turns_used: int = 0
    estimated_usd: float = 0.0
    turns_by_category: dict[str, int] = field(default_factory=dict)
    usd_by_category: dict[str, float] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.max_turns <= 0 or self.max_turns > MAX_TIER3_TURNS:
            raise ValueError(f"Tier 3 max_turns must be in 1..{MAX_TIER3_TURNS}, got {self.max_turns}.")
        if self.max_usd <= 0.0 or self.max_usd > MAX_TIER3_USD:
            raise ValueError(f"Tier 3 max_usd must be in (0, {MAX_TIER3_USD:.2f}], got {self.max_usd:.2f}.")

    def consume(self, *, category: BudgetCategory, count: int = 1, est_usd: float = 0.01) -> None:
        """Reserve turn and spend capacity prior to a model invocation, aborting cleanly if exceeded."""
        if count < 0 or est_usd < 0.0:
            raise ValueError("Budget consumption count and est_usd must be non-negative.")
        if self.turns_used + count > self.max_turns:
            raise Tier3BudgetExceeded(
                f"Turn budget reached ({self.turns_used}+{count}/{self.max_turns}) at category={category!r}"
            )
        if self.estimated_usd + est_usd > self.max_usd + 1e-9:
            raise Tier3BudgetExceeded(
                f"Spend cap reached (${self.estimated_usd:.3f}+${est_usd:.3f}/${self.max_usd:.2f}) "
                f"at category={category!r}"
            )
        self.turns_used += count
        self.estimated_usd = round(self.estimated_usd + est_usd, 6)
        self.turns_by_category[category] = self.turns_by_category.get(category, 0) + count
        self.usd_by_category[category] = round(self.usd_by_category.get(category, 0.0) + est_usd, 6)
