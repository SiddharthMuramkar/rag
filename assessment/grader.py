"""Deterministic closed/numeric/classification graders and unified assessment grading dispatch (§4.2, §8.3)."""

from __future__ import annotations

import math
from collections.abc import Sequence

from assessment.open_graders import append_explanation, grade_interpretation, grade_model_task
from assessment.ports import RubricGraderPort
from core.domain import (
    Assessment,
    ClassificationItem,
    Item,
    ItemGrade,
    ItemId,
    MultipleChoiceItem,
    NumericItem,
    RemediationTarget,
    Response,
    SessionId,
)

_UNIT_ALIASES: dict[str, str] = {
    "%": "%",
    "pct": "%",
    "percent": "%",
    "percentage": "%",
    "$": "$",
    "usd": "$",
    "dollars": "$",
    "$m": "$m",
    "$ m": "$m",
    "usd m": "$m",
    "usd millions": "$m",
    "millions": "$m",
    "$millions": "$m",
    "x": "x",
    "times": "x",
}


def normalize_unit(raw: str) -> str:
    """Normalize equivalent financial unit strings for deterministic unit checking (§8.1, §8.3)."""
    cleaned = " ".join(raw.strip().lower().split())
    return _UNIT_ALIASES.get(cleaned, cleaned)


def latest_responses_by_item(responses: Sequence[Response]) -> dict[ItemId, Response]:
    """Collapse append-only Response history to the latest submitted answer per Item."""
    latest: dict[ItemId, Response] = {}
    for resp in responses:
        latest[resp.item_id] = resp
    return latest


def _grade_multiple_choice(item: MultipleChoiceItem, response: Response | None) -> ItemGrade:
    selected = str(response.answer.get("selected_option_id", "")).strip() if response else ""
    if not selected:
        reason = "No answer option was selected."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=reason,
            remediation=RemediationTarget(concept_id=item.concept_ids[0], reason=reason),
        )
    if selected == item.correct_option_id:
        opt = next((o.label for o in item.options if o.option_id == selected), selected)
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=True,
            justification=f"Correct: {opt}",
        )
    distractor = next((d for d in item.distractors if d.option_id == selected), None)
    if distractor is not None:
        if distractor.misconception:
            justification = f"Incorrect — {distractor.misconception}"
            reason = distractor.misconception
        else:
            correct_opt = next(
                (o.label for o in item.options if o.option_id == item.correct_option_id),
                item.correct_option_id,
            )
            justification = f"Not quite. The right choice is: {correct_opt}"
            reason = "Review this concept in the lesson before trying again."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=justification,
            remediation=RemediationTarget(
                concept_id=distractor.remediation_concept_id,
                beat_id=distractor.remediation_beat_id,
                reason=reason,
            ),
        )
    reason = f"Selected option {selected!r} is not a valid choice for this item."
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=False,
        justification=reason,
        remediation=RemediationTarget(concept_id=item.concept_ids[0], reason=reason),
    )


def _numeric_fail(item: NumericItem, reason: str, work_note: str = "") -> ItemGrade:
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=False,
        justification=f"{reason}{work_note}",
        remediation=RemediationTarget(
            concept_id=item.remediation_concept_id,
            beat_id=item.remediation_beat_id,
            reason=reason,
        ),
    )


def _grade_numeric(item: NumericItem, response: Response | None) -> ItemGrade:
    raw_val = response.answer.get("value") if response else None
    raw_unit = str(response.answer.get("unit", "")).strip() if response else ""
    work_note = (
        " Work shown was recorded." if (response and response.work_shown and response.work_shown.strip()) else ""
    )

    if raw_val is None or str(raw_val).strip() == "":
        return _numeric_fail(item, f"No numeric value submitted (expected {item.expected_value:g} {item.unit}).")
    try:
        numeric_val = float(str(raw_val).replace(",", "").strip())
    except ValueError:
        return _numeric_fail(item, f"Could not parse numeric answer {raw_val!r}.")
    if not math.isfinite(numeric_val):
        return _numeric_fail(item, "Numeric answer must be a finite number.")
    if not raw_unit or normalize_unit(raw_unit) != normalize_unit(item.unit):
        return _numeric_fail(
            item,
            f"Unit mismatch: expected {item.unit!r}, received {raw_unit or '<missing>'!r}.",
            work_note,
        )
    if abs(numeric_val - item.expected_value) <= item.tolerance:
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=True,
            justification=(
                f"Correct: {numeric_val:g} {item.unit} is within ±{item.tolerance:g} "
                f"of {item.expected_value:g} {item.unit}.{work_note}"
            ),
        )
    return _numeric_fail(
        item,
        f"Received {numeric_val:g} {item.unit}, outside ±{item.tolerance:g} of expected "
        f"{item.expected_value:g} {item.unit}.",
        work_note,
    )


def _grade_classification(item: ClassificationItem, response: Response | None) -> ItemGrade:
    raw_map = response.answer.get("mapping") if response else None
    mapping = raw_map if isinstance(raw_map, dict) else {}
    misses: list[str] = []
    for prompt_item in item.prompt_items:
        expected = item.expected_mapping[prompt_item]
        got = str(mapping.get(prompt_item, "")).strip()
        if got != expected:
            expl = item.explanations.get(prompt_item, f"Belongs in {expected}.")
            misses.append(f"{prompt_item} -> {expected} ({expl})")

    if not misses:
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=True,
            justification=f"All {len(item.prompt_items)} items classified accurately.",
        )

    reason = "; ".join(misses)
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=False,
        justification=f"Misclassified {len(misses)} of {len(item.prompt_items)}: {reason}",
        remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=misses[0]),
    )


def grade_item(
    item: Item,
    response: Response | None,
    *,
    rubric_grader: RubricGraderPort,
    session_id: SessionId | None = None,
) -> ItemGrade:
    """Grade one Item deterministically (closed/numeric/classification/model_task) or via isolated rubric port."""
    if item.item_type == "multiple_choice":
        grade = _grade_multiple_choice(item, response)
        return grade.model_copy(update={"justification": append_explanation(grade.justification, item.explanation)})
    if item.item_type == "numeric":
        grade = _grade_numeric(item, response)
        return grade.model_copy(update={"justification": append_explanation(grade.justification, item.explanation)})
    if item.item_type == "classification":
        grade = _grade_classification(item, response)
        return grade.model_copy(update={"justification": append_explanation(grade.justification, item.explanation)})
    if item.item_type == "model_task":
        return grade_model_task(item, response)
    return grade_interpretation(item, response, rubric_grader=rubric_grader, session_id=session_id)


def grade_assessment(
    assessment: Assessment,
    responses: Sequence[Response],
    *,
    rubric_grader: RubricGraderPort,
) -> list[ItemGrade]:
    """Grade every frozen Item in an Assessment strictly from Item, rubric, and latest Response (§4.2)."""
    latest = latest_responses_by_item(responses)
    return [
        grade_item(
            item,
            latest.get(item.item_id),
            rubric_grader=rubric_grader,
            session_id=assessment.session_id,
        ).model_copy(update={"role": assessment.role_for(item.item_id)})
        for item in assessment.items
    ]
