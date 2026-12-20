"""Isolated interpretation rubric grading and model_task re-exports (§4.2, §7.5, §8.3)."""

from __future__ import annotations

from assessment.model_task_grader import append_explanation, grade_model_task, recompute_model_metrics
from assessment.ports import RubricGraderPort
from assessment.remediation import meets_pass_threshold
from core.domain import (
    CriterionScore,
    InterpretationItem,
    ItemGrade,
    RemediationTarget,
    Response,
    SessionId,
)


def grade_interpretation(
    item: InterpretationItem,
    response: Response | None,
    *,
    rubric_grader: RubricGraderPort,
    session_id: SessionId | None,
) -> ItemGrade:
    """Grade an open-ended filing interpretation strictly via RubricGraderPort (Item + Rubric + Response only)."""
    text = str(response.answer.get("text", "")).strip() if response else ""
    if not text:
        zero_scores = [
            CriterionScore(
                criterion_id=c.criterion_id,
                points_awarded=0,
                max_points=c.max_points,
                justification="No written answer was given for this part.",
            )
            for c in item.rubric
        ]
        reason = "No written answer was given."
        return ItemGrade(
            item_id=item.item_id,
            objective_id=item.objective_id,
            concept_ids=list(item.concept_ids),
            correct=False,
            justification=append_explanation(reason, item.explanation),
            criterion_scores=zero_scores,
            remediation=RemediationTarget(concept_id=item.remediation_concept_id, reason=reason),
        )

    graded = rubric_grader.grade_interpretation(item=item, response_text=text, session_id=session_id)
    scores_by_id = {cs.criterion_id: cs for cs in graded.criterion_scores}
    normalized_scores: list[CriterionScore] = []
    awarded = 0
    total_max = 0
    for crit in item.rubric:
        found = scores_by_id.get(crit.criterion_id)
        pts = min(max(found.points_awarded, 0), crit.max_points) if found else 0
        just = found.justification if found else "This part wasn't covered in your answer."
        normalized_scores.append(
            CriterionScore(
                criterion_id=crit.criterion_id,
                points_awarded=pts,
                max_points=crit.max_points,
                justification=just,
            )
        )
        awarded += pts
        total_max += crit.max_points

    passed = meets_pass_threshold(awarded, total_max)
    return ItemGrade(
        item_id=item.item_id,
        objective_id=item.objective_id,
        concept_ids=list(item.concept_ids),
        correct=passed,
        justification=append_explanation(graded.justification, item.explanation),
        criterion_scores=normalized_scores,
        remediation=(
            None if passed else RemediationTarget(concept_id=item.remediation_concept_id, reason=graded.justification)
        ),
    )


__all__ = [
    "append_explanation",
    "grade_interpretation",
    "grade_model_task",
    "recompute_model_metrics",
]
