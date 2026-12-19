"""Deterministic model_task grading and static A2UI surface validation (§4.2, §7.5, §8.1)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from assessment.legacy_model_metrics import recompute_model_metrics
from core.domain import ItemGrade, ModelTaskItem, RemediationTarget, Response
from core.domain.visuals import ConceptSorter, ControlGroup, VisualSurfaceSnapshot
from visuals.calculators import FINANCE_PARAM_MODELS, dispatch_finance_calculation
from visuals.validator import validate_snapshot


def append_explanation(justification: str, explanation: str | None) -> str:
    """Append Damodaran's official worked solution explanation to a post-submit ItemGrade justification."""
    if explanation and explanation.strip():
        return f"{justification}\n\nOfficial solution: {explanation.strip()}"
    return justification


def _metric_text(metric: str, value: float | None) -> str:
    """Plain words for one recomputed number, e.g. '/computed/wacc_pct' 7.5 -> 'WACC 7.5%'."""
    clean = metric.removeprefix("/computed/").removeprefix("/inputs/").replace("/", " ")
    label = clean.removesuffix("_pct").replace("_", " ").replace("wacc", "WACC")
    if value is None or not math.isfinite(value):
        return f"{label} could not be worked out"
    return f"{label} {value:g}{'%' if clean.endswith('_pct') else ''}"


def extract_validated_visual_snapshot(initial_props: Mapping[str, Any]) -> VisualSurfaceSnapshot | None:
    """Parse and validate a static assessment-mode A2UI VisualSurfaceSnapshot from ModelTaskItem.initial_props."""
    raw_surface = initial_props.get("surface")
    if raw_surface is None:
        return None
    snapshot = VisualSurfaceSnapshot.model_validate(raw_surface)
    if snapshot.mode != "assessment":
        raise ValueError(f"Assessment model_task visual_snapshot must use mode='assessment', got {snapshot.mode!r}")
    validate_snapshot(snapshot, require_bound_paths=True)
    return snapshot


def sanitize_model_task_initial_props(
    initial_props: Mapping[str, Any],
) -> tuple[dict[str, Any] | None, VisualSurfaceSnapshot | None]:
    """Return leak-free (initial_props, visual_snapshot), stripping raw surface and server calculator config."""
    snapshot = extract_validated_visual_snapshot(initial_props)
    if snapshot is None:
        return dict(initial_props), None
    safe_props = {k: v for k, v in initial_props.items() if k not in {"surface", "calculator"}}
    return (safe_props or None), snapshot


def _declared_input_paths(snapshot: VisualSurfaceSnapshot) -> set[str]:
    paths = {entry.path for entry in snapshot.data_model if entry.path.startswith("/inputs/")}
    for comp in snapshot.components:
        if isinstance(comp, ControlGroup):
            paths.update(ctrl.binding.path for ctrl in comp.controls)
        elif isinstance(comp, ConceptSorter):
            paths.update(card.binding.path for card in comp.cards)
    return paths


def _collect_sanitized_inputs(snapshot: VisualSurfaceSnapshot, answer: Mapping[str, Any]) -> dict[str, Any]:
    """Merge initial surface /inputs/* with learner-submitted /inputs/*, discarding any spoofed /computed/* keys."""
    merged: dict[str, Any] = {
        entry.path: entry.value for entry in snapshot.data_model if entry.path.startswith("/inputs/")
    }
    raw_inputs = answer.get("inputs")
    submitted: Mapping[str, Any] = raw_inputs if isinstance(raw_inputs, Mapping) else answer
    allowed = _declared_input_paths(snapshot)
    for raw_key, value in submitted.items():
        if raw_key in {"outputs", "computed", "annotations"} or raw_key.startswith(("/computed/", "/annotations/")):
            continue
        if raw_key.startswith("/inputs/"):
            path = raw_key
        elif f"/inputs/{raw_key}" in allowed:
            path = f"/inputs/{raw_key}"
        else:
            continue
        if allowed and path not in allowed:
            continue
        merged[path] = value
    return merged


def _recompute_static_a2ui_metrics(item: ModelTaskItem, answer: Mapping[str, Any]) -> dict[str, float]:
    """Deterministically recompute finance outputs from static A2UI /inputs/* via visuals.calculators."""
    snapshot = extract_validated_visual_snapshot(item.initial_props)
    if snapshot is None:
        raise ValueError("Missing A2UI surface snapshot in model_task initial_props.")
    merged_inputs = _collect_sanitized_inputs(snapshot, answer)
    metrics: dict[str, float] = {}
    for path, val in merged_inputs.items():
        if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val)):
            metrics[path] = float(val)
            metrics.setdefault(path.removeprefix("/inputs/"), float(val))

    calc_cfg = item.initial_props.get("calculator")
    if calc_cfg is None:
        return metrics
    if not isinstance(calc_cfg, Mapping) or "operation" not in calc_cfg:
        raise ValueError("Invalid calculator configuration on static A2UI model_task.")
    operation = str(calc_cfg["operation"])
    param_model = FINANCE_PARAM_MODELS.get(operation)
    if param_model is None:
        raise ValueError(f"Unsupported finance operation {operation!r} on static A2UI model_task.")
    base_params = calc_cfg.get("base_params")
    params: dict[str, Any] = dict(base_params) if isinstance(base_params, Mapping) else {}
    input_map = calc_cfg.get("input_param_map")
    if isinstance(input_map, Mapping) and input_map:
        for input_path, param_name in input_map.items():
            if input_path in merged_inputs:
                params[str(param_name)] = merged_inputs[input_path]
    else:
        for input_path, val in merged_inputs.items():
            short = input_path.removeprefix("/inputs/")
            if short in param_model.model_fields:
                params[short] = val
    unit_scale = calc_cfg.get("unit_scale")
    calc_result = dispatch_finance_calculation(
        operation,
        params,
        unit_scale=str(unit_scale) if isinstance(unit_scale, str) else None,
    )
    for entry in calc_result.computed_entries:
        if (
            isinstance(entry.value, (int, float))
            and not isinstance(entry.value, bool)
            and math.isfinite(float(entry.value))
        ):
            metrics[entry.path] = float(entry.value)
            metrics[entry.path.removeprefix("/computed/")] = float(entry.value)
    return metrics


def grade_model_task(item: ModelTaskItem, response: Response | None) -> ItemGrade:
    """Recompute finance outputs from submitted controls (A2UI or legacy widget) and check expected_assertions."""
    if response is None or not response.answer:
        reason = "No numbers were entered for this question."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    try:
        if item.initial_props.get("surface") is not None:
            computed = _recompute_static_a2ui_metrics(item, response.answer)
        else:
            widget_name = str(item.initial_props.get("widget", ""))
            raw_inputs = response.answer.get("inputs")
            submitted: dict[str, Any] = raw_inputs if isinstance(raw_inputs, dict) else response.answer
            computed = recompute_model_metrics(widget_name, {**item.initial_props, **submitted})
    except (KeyError, TypeError, ValueError):
        reason = "Some of the numbers entered could not be used, so this answer could not be checked."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    failures: list[str] = []
    for metric, expected in item.expected_assertions.items():
        actual = computed.get(metric)
        if actual is None or not math.isfinite(actual) or abs(actual - expected) > item.tolerance:
            clean = metric.removeprefix("/computed/").removeprefix("/inputs/")
            margin = f"{item.tolerance:g}{'%' if clean.endswith('_pct') else ''}"
            failures.append(
                f"{_metric_text(metric, actual)} (it should be {_metric_text(metric, expected)}, give or take {margin})"
            )

    if not failures:
        summary = ", ".join(_metric_text(k, computed[k]) for k in item.expected_assertions)
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=True,
            justification=append_explanation(f"Your numbers check out: {summary}.", item.explanation),
        )

    reason = "; ".join(failures)
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=False,
        justification=append_explanation(f"Your numbers don't match yet: {reason}.", item.explanation),
        remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
    )


__all__ = [
    "append_explanation",
    "extract_validated_visual_snapshot",
    "grade_model_task",
    "recompute_model_metrics",
    "sanitize_model_task_initial_props",
]
