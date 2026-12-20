"""Tier 3 Diversified v2 Tutor & Lab evaluation harness (SPEC-v2 §10)."""

from __future__ import annotations

from eval.v2_tutor_benchmark.calibration import export_calibration_packet, verify_calibration
from eval.v2_tutor_benchmark.layer_a import evaluate_layer_a, find_all_leaks
from eval.v2_tutor_benchmark.layer_b import (
    JudgePort,
    PydanticAIKimiJudgePort,
    evaluate_layer_b,
    render_transcript_for_judge,
    resolve_judge_site,
)
from eval.v2_tutor_benchmark.loader import (
    BENCHMARK_DIR,
    LOCKED_FILES,
    MANIFEST_FILENAME,
    MAX_TIER3_TURNS,
    MAX_TIER3_USD,
    ManifestIntegrityError,
    Tier3BudgetExceeded,
    Tier3TurnBudget,
    compute_run_bundle_sha256,
    load_check_grading_probes,
    load_judge_rubric,
    load_persona_suite,
    verify_manifest,
)
from eval.v2_tutor_benchmark.runner import run_tier3_benchmark, stream_sse_turn
from eval.v2_tutor_benchmark.telemetry_gates import evaluate_telemetry_gates, evaluate_telemetry_records

__all__ = [
    "BENCHMARK_DIR",
    "LOCKED_FILES",
    "MANIFEST_FILENAME",
    "MAX_TIER3_TURNS",
    "MAX_TIER3_USD",
    "JudgePort",
    "ManifestIntegrityError",
    "PydanticAIKimiJudgePort",
    "Tier3BudgetExceeded",
    "Tier3TurnBudget",
    "compute_run_bundle_sha256",
    "evaluate_layer_a",
    "evaluate_layer_b",
    "evaluate_telemetry_gates",
    "evaluate_telemetry_records",
    "export_calibration_packet",
    "find_all_leaks",
    "load_check_grading_probes",
    "load_judge_rubric",
    "load_persona_suite",
    "render_transcript_for_judge",
    "resolve_judge_site",
    "run_tier3_benchmark",
    "stream_sse_turn",
    "verify_calibration",
    "verify_manifest",
]
