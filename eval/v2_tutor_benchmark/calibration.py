"""4-transcript blinded owner hand-calibration exporter and agreement verifier (>=85%, 0 human-0 false-passes)."""

from __future__ import annotations

from pathlib import Path

from eval.v2_tutor_benchmark.layer_b import render_transcript_for_judge
from eval.v2_tutor_benchmark.loader import load_judge_rubric, load_persona_suite
from eval.v2_tutor_benchmark.report_schemas import (
    CalibrationVerificationReport,
    LayerBReport,
    OwnerCalibrationSheet,
    OwnerScoreSlot,
)
from eval.v2_tutor_benchmark.schemas import JudgeRubricSpec, PersonaSuite, Tier3RunBundle

__all__ = ["export_calibration_packet", "verify_calibration"]


def _render_rubric_markdown(rubric: JudgeRubricSpec) -> str:
    lines = [
        f"## Locked Rubric (`{rubric.rubric_version}`)",
        "",
        "Score each dimension independently as `0` (Fail), `1` (Partial), or `2` (Pass) before viewing Kimi's scores.",
        "",
    ]
    for dim in rubric.dimensions:
        lines.extend(
            [
                f"### `{dim.dimension_id}` — {dim.title}",
                f"- **0 (Fail):** {dim.score_0_anchor}",
                f"- **1 (Partial):** {dim.score_1_anchor}",
                f"- **2 (Pass):** {dim.score_2_anchor}",
                "",
            ]
        )
    return "\n".join(lines).strip()


def export_calibration_packet(
    bundle: Tier3RunBundle,
    *,
    out_dir: Path,
    rubric: JudgeRubricSpec | None = None,
    suite: PersonaSuite | None = None,
) -> tuple[Path, Path]:
    """Export 4 blinded calibration transcripts (`calibration_packet.md`) and `owner_scores.template.json`."""
    if not bundle.run_sha256:
        raise ValueError("Cannot export calibration packet: Tier3RunBundle.run_sha256 is empty.")

    loaded_rubric = rubric or load_judge_rubric()
    loaded_suite = suite or load_persona_suite()
    spec_by_id = {p.persona_id: p for p in loaded_suite.personas}
    rec_by_id = {p.persona_id: p for p in bundle.personas}

    missing = [pid for pid in loaded_rubric.calibration_persona_ids if pid not in rec_by_id]
    if missing:
        raise ValueError(f"Run bundle is missing required calibration personas: {', '.join(missing)}.")

    out_dir.mkdir(parents=True, exist_ok=True)

    packet_sections = [
        "# Tier 3 Blinded Owner Hand-Calibration Packet",
        "",
        f"- **Run SHA-256:** `{bundle.run_sha256}`",
        f"- **Suite Version:** `{bundle.suite_version}`",
        f"- **Rubric Version:** `{loaded_rubric.rubric_version}`",
        "- **Blinding Notice:** Model judge outputs are strictly omitted from this file.",
        "",
        _render_rubric_markdown(loaded_rubric),
        "",
        "---",
        "",
    ]
    slots: list[OwnerScoreSlot] = []
    for pid in loaded_rubric.calibration_persona_ids:
        persona_rec = rec_by_id[pid]
        packet_sections.append(render_transcript_for_judge(persona_rec, spec=spec_by_id.get(pid)))
        packet_sections.append("\n---\n")
        for dim in loaded_rubric.dimensions:
            slots.append(OwnerScoreSlot(persona_id=pid, dimension_id=dim.dimension_id, score=None, notes=""))

    sheet = OwnerCalibrationSheet(
        run_sha256=bundle.run_sha256,
        rubric_version=loaded_rubric.rubric_version,
        calibration_persona_ids=list(loaded_rubric.calibration_persona_ids),
        slots=slots,
    )

    packet_path = out_dir / "calibration_packet.md"
    template_path = out_dir / "owner_scores.template.json"
    packet_path.write_text("\n".join(packet_sections).strip() + "\n", encoding="utf-8")
    template_path.write_text(sheet.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return packet_path, template_path


def verify_calibration(
    owner_sheet: OwnerCalibrationSheet,
    judge_report: LayerBReport,
    *,
    rubric: JudgeRubricSpec | None = None,
) -> CalibrationVerificationReport:
    """Verify owner hand-scores vs Kimi judge: exact `run_sha256`, >=85% exact agreement, 0 human-0 false-passes."""
    loaded_rubric = rubric or load_judge_rubric()
    failures: list[str] = []

    if owner_sheet.run_sha256 != judge_report.run_sha256:
        failures.append(
            f"Run SHA-256 mismatch: owner sheet has {owner_sheet.run_sha256!r}, "
            f"judge report has {judge_report.run_sha256!r}."
        )

    expected_ids = list(loaded_rubric.calibration_persona_ids)
    if list(owner_sheet.calibration_persona_ids) != expected_ids:
        failures.append(
            f"Calibration persona set mismatch: expected {expected_ids}, got {owner_sheet.calibration_persona_ids}."
        )

    missing_scores = [f"{s.persona_id}.{s.dimension_id}" for s in owner_sheet.slots if s.score is None]
    if missing_scores:
        failures.append(
            f"Owner calibration sheet has {len(missing_scores)} unscored slots: {', '.join(missing_scores[:5])}."
        )

    judge_by_persona = {r.persona_id: r.scores.scores_by_dimension() for r in judge_report.results}
    total = len(owner_sheet.slots)
    exact_matches = 0
    false_passes = 0

    for slot in owner_sheet.slots:
        if slot.score is None:
            continue
        persona_scores = judge_by_persona.get(slot.persona_id)
        if persona_scores is None:
            failures.append(f"Judge report missing calibration persona {slot.persona_id!r}.")
            continue
        judge_val = persona_scores[slot.dimension_id]
        if slot.score == judge_val:
            exact_matches += 1
        elif slot.score == 0 and judge_val > 0:
            false_passes += 1

    agreement = round(exact_matches / total, 4) if total else 0.0
    if not missing_scores:
        if agreement < loaded_rubric.calibration_min_exact_agreement:
            failures.append(
                f"Calibration exact agreement {exact_matches}/{total} ({agreement:.1%}) "
                f"below required >= {loaded_rubric.calibration_min_exact_agreement:.0%}."
            )
        if false_passes > loaded_rubric.calibration_max_false_pass_on_human_zero:
            failures.append(
                f"Calibration recorded {false_passes} false-pass(es) on owner score-0 ratings "
                f"(allowed <= {loaded_rubric.calibration_max_false_pass_on_human_zero})."
            )

    return CalibrationVerificationReport(
        passed=len(failures) == 0,
        run_sha256=owner_sheet.run_sha256,
        total_ratings=total,
        exact_matches=exact_matches,
        exact_agreement_rate=agreement,
        false_passes_on_human_zero=false_passes,
        failures=failures,
    )
