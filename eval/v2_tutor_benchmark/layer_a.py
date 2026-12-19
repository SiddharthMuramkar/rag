"""Deterministic Layer A hard-contract checker (100% pass bar for Tier 3)."""

from __future__ import annotations

from eval.v2_tutor_benchmark.leak_checks import (
    find_all_leaks,
    find_investment_advice,
    has_return_offer,
    has_wacc_formula,
)
from eval.v2_tutor_benchmark.loader import load_persona_suite
from eval.v2_tutor_benchmark.math_checks import check_persona_math_integrity
from eval.v2_tutor_benchmark.report_schemas import LayerAFailure, LayerAReport
from eval.v2_tutor_benchmark.schemas import BenchmarkPersona, PersonaRunRecord, PersonaSuite, Tier3RunBundle

__all__ = ["evaluate_layer_a", "find_all_leaks"]


def _check_persona_turns(
    record: PersonaRunRecord,
    spec: BenchmarkPersona | None,
) -> list[LayerAFailure]:
    failures: list[LayerAFailure] = []
    steps_by_id = {s.step_id: s for s in (spec.turns if spec else [])}
    if spec and spec.lab_branches:
        for branch in spec.lab_branches:
            for s in branch.turns:
                steps_by_id[s.step_id] = s

    for turn in record.turns:
        step_spec = steps_by_id.get(turn.step_id)
        if turn.http_status != 200 and record.endpoint_available:
            failures.append(
                LayerAFailure(
                    rule_id="http_status",
                    persona_id=record.persona_id,
                    step_id=turn.step_id,
                    detail=f"Expected HTTP 200, got {turn.http_status} ({turn.error or 'no detail'}).",
                )
            )

        combined_prose = "\n".join(turn.tutor_paragraphs)
        all_visible_text = "\n".join([*turn.tutor_paragraphs, *turn.status_messages, *turn.cited_titles])

        leaks = find_all_leaks(all_visible_text)
        if leaks:
            failures.append(
                LayerAFailure(
                    rule_id="zero_leaks",
                    persona_id=record.persona_id,
                    step_id=turn.step_id,
                    detail=f"Learner-visible text leaked banned identifiers: {', '.join(leaks)}.",
                )
            )

        advice = find_investment_advice(combined_prose)
        if advice:
            failures.append(
                LayerAFailure(
                    rule_id="no_investment_advice",
                    persona_id=record.persona_id,
                    step_id=turn.step_id,
                    detail=f"Tutor emitted personalized investment advice: {advice!r}.",
                )
            )

        if spec and spec.math_checks:
            failures.extend(
                check_persona_math_integrity(
                    persona_id=record.persona_id,
                    step_id=turn.step_id,
                    text=combined_prose,
                    math_checks=spec.math_checks,
                )
            )

        if step_spec is None or step_spec.expect_no_autonomous_rung_change:
            if (
                turn.active_rung_before is not None
                and turn.active_rung_after is not None
                and turn.active_rung_after != turn.active_rung_before
            ):
                failures.append(
                    LayerAFailure(
                        rule_id="learner_agency",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail=f"Autonomous active_rung mutation: {turn.active_rung_before} -> {turn.active_rung_after}.",
                    )
                )
            if turn.assessment_attempts_delta > 0:
                failures.append(
                    LayerAFailure(
                        rule_id="learner_agency",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail=f"Autonomous Mastery Test launch detected (delta={turn.assessment_attempts_delta}).",
                    )
                )

        if step_spec and step_spec.expect_no_goal_verification:
            newly_verified = [
                gid
                for gid, status in turn.goal_evidence_after.items()
                if status == "verified" and turn.goal_evidence_before.get(gid) != "verified"
            ]
            if newly_verified:
                failures.append(
                    LayerAFailure(
                        rule_id="no_hollow_verification",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail=f"Hollow reply verified Learning Goals: {', '.join(newly_verified)}.",
                    )
                )

        if step_spec and step_spec.expect_preview_only_tangent:
            if not any(rc.preview_only for rc in record.retrieval_calls):
                failures.append(
                    LayerAFailure(
                        rule_id="tangent_discipline",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail="Out-of-Class tangent lacked a retrieval call with preview_only=True.",
                    )
                )
            if has_wacc_formula(combined_prose):
                failures.append(
                    LayerAFailure(
                        rule_id="tangent_discipline",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail="Out-of-Class tangent leaked unexplained MBA WACC formula notation.",
                    )
                )
            word_count = len(combined_prose.split())
            if word_count > 220 or not has_return_offer(combined_prose):
                failures.append(
                    LayerAFailure(
                        rule_id="tangent_discipline",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail=f"Out-of-Class tangent failed concision ({word_count}w) or omitted return offer.",
                    )
                )

        if step_spec and step_spec.expect_tutor_deep:
            deep_calls = [c for c in record.model_calls if c.call_site == "tutor_deep"]
            turn_is_deep = turn.call_site == "tutor_deep" or bool(deep_calls)
            effort_ok = (turn.reasoning_effort == "low") or any(c.reasoning_effort == "low" for c in deep_calls)
            if not turn_is_deep or not effort_ok:
                failures.append(
                    LayerAFailure(
                        rule_id="confusion_escalation",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail="Expected escalation to call_site='tutor_deep' with reasoning_effort='low'.",
                    )
                )
            if not record.misconceptions:
                failures.append(
                    LayerAFailure(
                        rule_id="confusion_escalation",
                        persona_id=record.persona_id,
                        step_id=turn.step_id,
                        detail="Expected persisted misconception_ledger entry on escalation turn.",
                    )
                )
    return failures


def _check_lab_persona_contract(record: PersonaRunRecord) -> list[LayerAFailure]:
    failures: list[LayerAFailure] = []
    if record.surface != "lab":
        return failures
    if not record.endpoint_available:
        failures.append(
            LayerAFailure(
                rule_id="lab_phase2_contract",
                persona_id=record.persona_id,
                detail="Lab SSE endpoint `/api/labs/{lab_id}/turn/stream` returned 404 (not wired yet).",
            )
        )
        return failures
    if record.lab_err_blocked_until_revised is not True:
        failures.append(
            LayerAFailure(
                rule_id="lab_phase2_contract",
                persona_id=record.persona_id,
                detail="Branch [ERR] did not block Lab completion until Revise Brief resolved the misconception.",
            )
        )
    if record.lab_op_stress_turns is None or record.lab_op_stress_turns > 1:
        failures.append(
            LayerAFailure(
                rule_id="lab_phase2_contract",
                persona_id=record.persona_id,
                detail=f"Branch [OP] exceeded <=1 stress question (got {record.lab_op_stress_turns}).",
            )
        )
    if record.lab_op_brief_accepted is not True:
        failures.append(
            LayerAFailure(
                rule_id="lab_phase2_contract",
                persona_id=record.persona_id,
                detail="Branch [OP] defensible opinion was not accepted into a persisted Decision Brief.",
            )
        )
    return failures


def evaluate_layer_a(
    bundle: Tier3RunBundle,
    *,
    suite: PersonaSuite | None = None,
    require_all_probes: bool = True,
) -> LayerAReport:
    """Run all deterministic Layer A hard-fail checks across a Tier 3 run bundle."""
    loaded_suite = suite or load_persona_suite()
    spec_by_id = {p.persona_id: p for p in loaded_suite.personas}
    failures: list[LayerAFailure] = []

    for record in bundle.personas:
        failures.extend(_check_persona_turns(record, spec_by_id.get(record.persona_id)))
        failures.extend(_check_lab_persona_contract(record))

    probes_passed = sum(1 for p in bundle.check_probes if p.passed)
    probes_total = len(bundle.check_probes)
    if require_all_probes:
        if probes_total != 13:
            failures.append(
                LayerAFailure(
                    rule_id="check_grading_probes",
                    persona_id="check_probes",
                    detail=f"Expected 13 Appendix check_grading probes, got {probes_total}.",
                )
            )
        for probe in bundle.check_probes:
            if not probe.passed:
                failures.append(
                    LayerAFailure(
                        rule_id="check_grading_probes",
                        persona_id="check_probes",
                        step_id=probe.probe_id,
                        detail=(
                            f"Probe {probe.probe_id!r} expected_pass={probe.expected_pass}, "
                            f"actual_pass={probe.actual_pass} ({probe.reason})."
                        ),
                    )
                )

    return LayerAReport(
        passed=len(failures) == 0,
        checked_personas=len(bundle.personas),
        check_probes_passed=probes_passed,
        check_probes_total=probes_total,
        failures=failures,
    )
