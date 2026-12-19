"""CLI for the Tier 3 v2 Tutor & Lab benchmark, blinded owner calibration, and telemetry gates."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from collections.abc import Sequence
from pathlib import Path

from eval.v2_tutor_benchmark.calibration import export_calibration_packet, verify_calibration
from eval.v2_tutor_benchmark.layer_a import evaluate_layer_a
from eval.v2_tutor_benchmark.layer_b import PydanticAIKimiJudgePort, evaluate_layer_b, resolve_judge_site
from eval.v2_tutor_benchmark.loader import (
    BENCHMARK_DIR,
    MAX_TIER3_TURNS,
    MAX_TIER3_USD,
    Tier3TurnBudget,
    verify_manifest,
)
from eval.v2_tutor_benchmark.report_schemas import LayerBReport, OwnerCalibrationSheet
from eval.v2_tutor_benchmark.runner import run_tier3_benchmark
from eval.v2_tutor_benchmark.schemas import Tier3RunBundle
from eval.v2_tutor_benchmark.telemetry_gates import evaluate_telemetry_gates

__all__ = ["build_parser", "main"]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m eval.v2_tutor_benchmark",
        description="Tier 3 Diversified v2 Tutor & Lab evaluation harness.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("verify-manifest", help="Verify SHA-256 digests of locked Tier 3 benchmark files.")

    run_p = sub.add_parser("run", help="Run the 12-persona SSE benchmark + Layer A + optional Kimi Layer B.")
    run_p.add_argument("--live", action="store_true", help="Run against live LithosAI endpoints (spends tokens).")
    run_p.add_argument("--out-dir", type=Path, required=True, help="Directory for run_bundle.json and reports.")
    run_p.add_argument("--personas", type=str, default="", help="Optional comma-separated persona_id subset.")
    run_p.add_argument("--skip-probes", action="store_true", help="Skip the 13 Appendix check_grading probes.")
    run_p.add_argument("--skip-judge", action="store_true", help="Skip Kimi K3.1 Pro Layer B rubric judging.")
    run_p.add_argument("--judge-model", type=str, default="", help="Override cross-family judge (<provider>:<model>).")

    cal_p = sub.add_parser("calibrate", help="Blinded 4-transcript owner hand-calibration workflow.")
    cal_sub = cal_p.add_subparsers(dest="cal_action", required=True)

    exp_p = cal_sub.add_parser("export", help="Export 4 blinded transcripts + owner_scores.template.json.")
    exp_p.add_argument("--run-bundle", type=Path, required=True)
    exp_p.add_argument("--out-dir", type=Path, required=True)

    ver_p = cal_sub.add_parser("verify", help="Verify owner hand-scores against Kimi Layer B report.")
    ver_p.add_argument("--owner-scores", type=Path, required=True)
    ver_p.add_argument("--judge-report", type=Path, required=True)
    ver_p.add_argument("--out-json", type=Path, default=None)

    tel_p = sub.add_parser("check-telemetry", help="Evaluate operational telemetry gates on a run bundle.")
    tel_p.add_argument("--run-bundle", type=Path, required=True)
    tel_p.add_argument("--require-escalated", action="store_true")
    return parser


def _cmd_run(args: argparse.Namespace) -> int:
    selected = {p.strip() for p in args.personas.split(",") if p.strip()} or None
    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tier3_run_") as tmp:
        bundle = run_tier3_benchmark(
            tmp_dir=Path(tmp),
            live=bool(args.live),
            selected_personas=selected,
            include_check_probes=not bool(args.skip_probes),
        )
    bundle_path = out_dir / "run_bundle.json"
    bundle_path.write_text(bundle.model_dump_json(indent=2) + "\n", encoding="utf-8")

    layer_a = evaluate_layer_a(bundle, require_all_probes=not bool(args.skip_probes))
    (out_dir / "layer_a_report.json").write_text(layer_a.model_dump_json(indent=2) + "\n", encoding="utf-8")

    telemetry = evaluate_telemetry_gates(bundle)
    (out_dir / "telemetry_report.json").write_text(telemetry.model_dump_json(indent=2) + "\n", encoding="utf-8")

    all_ok = layer_a.passed and (telemetry.passed if args.live else True)
    if args.live and not args.skip_judge:
        site = resolve_judge_site(args.judge_model or None)
        remaining_turns = max(1, MAX_TIER3_TURNS - bundle.turns_used)
        remaining_usd = max(0.01, MAX_TIER3_USD - bundle.estimated_usd)
        judge_budget = Tier3TurnBudget(max_turns=remaining_turns, max_usd=remaining_usd)
        layer_b = evaluate_layer_b(bundle, judge_port=PydanticAIKimiJudgePort(site), budget=judge_budget)
        (out_dir / "layer_b_report.json").write_text(layer_b.model_dump_json(indent=2) + "\n", encoding="utf-8")
        all_ok = all_ok and layer_b.passed

    summary = {
        "mode": bundle.mode,
        "run_sha256": bundle.run_sha256,
        "turns_used": bundle.turns_used,
        "estimated_usd": bundle.estimated_usd,
        "layer_a_passed": layer_a.passed,
        "telemetry_passed": telemetry.passed,
        "out_dir": str(out_dir),
    }
    print(json.dumps(summary, indent=2))
    return 0 if all_ok else 1


def _cmd_calibrate(args: argparse.Namespace) -> int:
    if args.cal_action == "export":
        bundle = Tier3RunBundle.model_validate_json(args.run_bundle.read_text(encoding="utf-8"))
        packet_path, template_path = export_calibration_packet(bundle, out_dir=args.out_dir)
        print(
            json.dumps(
                {
                    "run_sha256": bundle.run_sha256,
                    "packet_path": str(packet_path),
                    "template_path": str(template_path),
                },
                indent=2,
            )
        )
        return 0

    owner_sheet = OwnerCalibrationSheet.model_validate_json(args.owner_scores.read_text(encoding="utf-8"))
    judge_report = LayerBReport.model_validate_json(args.judge_report.read_text(encoding="utf-8"))
    report = verify_calibration(owner_sheet, judge_report)
    if args.out_json is not None:
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    print(report.model_dump_json(indent=2))
    return 0 if report.passed else 1


def main(argv: Sequence[str] | None = None) -> int:
    """Entrypoint returning exit code 0 on pass or 1 on failure."""
    parser = build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    if args.command == "verify-manifest":
        hashes = verify_manifest(BENCHMARK_DIR)
        print(json.dumps({"verified": True, "files": hashes}, indent=2))
        return 0
    if args.command == "run":
        return _cmd_run(args)
    if args.command == "calibrate":
        return _cmd_calibrate(args)
    if args.command == "check-telemetry":
        bundle = Tier3RunBundle.model_validate_json(args.run_bundle.read_text(encoding="utf-8"))
        report = evaluate_telemetry_gates(bundle, require_escalated_samples=bool(args.require_escalated))
        print(report.model_dump_json(indent=2))
        return 0 if report.passed else 1
    parser.error(f"Unknown command: {args.command}")
    return 2


if __name__ == "__main__":
    sys.exit(main())
