"""Per-Objective pass evaluation, critical-objective gating, and per-Concept remediation work orders (§4.3, §8.4)."""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping, Sequence

from pydantic import BaseModel, ConfigDict, Field

from core.domain import (
    BeatId,
    ConceptBreakdown,
    ConceptId,
    ItemGrade,
    Lesson,
    Objective,
    ObjectiveId,
    RemediationTarget,
    SessionId,
)
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression

#: Canonical pass mark across non-critical objectives and rubric grading (two-thirds, exact integer ratio).
PASS_THRESHOLD_FRACTION: tuple[int, int] = (2, 3)


def meets_pass_threshold(earned: int, total: int) -> bool:
    """Return True when ``earned / total`` meets the canonical two-thirds pass mark."""
    num, den = PASS_THRESHOLD_FRACTION
    return total > 0 and (earned * den >= total * num)


class ObjectiveOutcome(BaseModel):
    """Per-Objective pass status enforcing critical-objective blocking regardless of total score (§4.3)."""

    model_config = ConfigDict(extra="forbid")

    objective_id: ObjectiveId
    statement: str = Field(min_length=1)
    critical: bool
    passed: bool
    items_correct: int = Field(ge=0)
    items_total: int = Field(ge=0)


class AttemptEvaluation(BaseModel):
    """Structured per-Objective and per-Concept outcome of a submitted Assessment Attempt (§4.3, §8.4)."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    objective_outcomes: list[ObjectiveOutcome]
    failed_critical_objective_ids: list[ObjectiveId] = Field(default_factory=list)
    concept_breakdown: list[ConceptBreakdown]
    enriched_grades: list[ItemGrade]


def find_remediation_beats(
    concept_id: ConceptId,
    lesson: Lesson,
    explicit_beat_ids: Sequence[BeatId] = (),
    *,
    allow_fallback: bool = True,
) -> list[BeatId]:
    """Resolve concrete Lesson beats that teach one missed Concept so remediation skips the whole lesson (§4.3)."""
    valid_ids = {beat.beat_id for beat in lesson.beats}
    resolved: list[BeatId] = []
    for bid in explicit_beat_ids:
        if bid in valid_ids and bid not in resolved:
            resolved.append(bid)
    for beat in lesson.beats:
        if beat.concept_id == concept_id and beat.beat_id not in resolved:
            resolved.append(beat.beat_id)
    for beat in lesson.beats:
        mentioned = any(concept_id in p.terms for p in beat.paragraphs) or (
            beat.check is not None and beat.check.concept_id == concept_id
        )
        if mentioned and beat.beat_id not in resolved:
            resolved.append(beat.beat_id)
    if not resolved and allow_fallback and lesson.beats:
        resolved.append(lesson.beats[0].beat_id)
    return resolved


_RAW_GRADER_RE = re.compile(
    r"Misclassified | -> |Does not match Damodaran|Review this concept in the lesson"
    r"|outside ±|Could not parse|Unit mismatch:|No numeric value|No answer|Selected option|Received |Stub rubric"
)
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")
_RUBRIC_POINTS_RE = re.compile(
    r"\s*(?:\(\s*\d+\s*/\s*\d+(?:\s*(?:pts?|points?))?\s*\)|\b\d+\s*/\s*\d+\s*(?:pts?|points?)\b)",
    re.I,
)


def strip_rubric_points(raw: str) -> str:
    """Remove rubric point fractions like '(0/3 pts)' from learner-facing assessment text."""
    return " ".join(_RUBRIC_POINTS_RE.sub("", raw).split())


def _first_plain_sentence(raw: str) -> str | None:
    """Extract one concise plain-English sentence from a grader reason, rejecting raw telemetry dumps."""
    text = raw.split("Official solution:", 1)[0].strip()
    for prefix in ("Incorrect — ", "Incorrect - "):
        if text.startswith(prefix):
            text = text[len(prefix) :].strip()
    text = strip_rubric_points(text)
    if not text or _RAW_GRADER_RE.search(text):
        return None
    sentence = _SENTENCE_SPLIT.split(text, maxsplit=1)[0].strip()
    if len(sentence) > 140:
        clipped = sentence[:140].rsplit(" ", 1)[0].rstrip(" ,;:-")
        sentence = f"{clipped}."
    elif sentence[-1] not in ".!?":
        sentence = f"{sentence}."
    return sentence


def _synthesize_gap_summary(
    title: str,
    concept_reasons: Sequence[str],
    failed_justifications: Sequence[str],
    *,
    used_reasons: set[str],
) -> str:
    """Build one crisp, deduplicated plain-English gap sentence per missed concept."""
    for raw in concept_reasons:
        sentence = _first_plain_sentence(raw)
        if sentence is None:
            continue
        key = sentence.lower()
        if key not in used_reasons:
            used_reasons.add(key)
            return f"Review {title}: {sentence}"

    combined = " ".join((*concept_reasons, *failed_justifications))
    if "No answer" in combined or "No numeric value" in combined:
        return f"Review {title} — answer the question on this idea before moving on."
    if "Misclassified " in combined or " -> " in combined:
        return f"Review {title} — double-check which line items belong here."
    if "Unit mismatch:" in combined:
        return f"Review {title} — check both the number and its unit."
    if "outside ±" in combined or "Received " in combined:
        return f"Review {title} — walk through the numbers one step at a time."
    return f"Review {title} — revisit this idea in the lesson before trying again."


def evaluate_attempt_outcome(
    *,
    lesson: Lesson,
    objectives: Sequence[Objective],
    grades: Sequence[ItemGrade],
    concept_titles: Mapping[ConceptId, str],
) -> AttemptEvaluation:
    """Compute per-Objective certification, critical-objective gates, and per-Concept work order (§4.3, §8.4)."""
    session_concept_ids = {cid for obj in objectives for cid in obj.concept_ids}
    enriched_grades: list[ItemGrade] = []
    for grade in grades:
        if not grade.correct and grade.remediation is not None and grade.remediation.beat_id is None:
            beats = find_remediation_beats(
                grade.remediation.concept_id,
                lesson,
                allow_fallback=(grade.remediation.concept_id in session_concept_ids),
            )
            target = RemediationTarget(
                concept_id=grade.remediation.concept_id,
                beat_id=beats[0] if beats else None,
                reason=grade.remediation.reason,
            )
            enriched_grades.append(grade.model_copy(update={"remediation": target}))
        else:
            enriched_grades.append(grade)

    grades_by_obj: dict[ObjectiveId, list[ItemGrade]] = {}
    for grade in enriched_grades:
        if grade.role != "interleaved_review":
            grades_by_obj.setdefault(grade.objective_id, []).append(grade)

    objective_outcomes = [
        ObjectiveOutcome(
            objective_id=obj.objective_id,
            statement=obj.description,
            critical=obj.critical,
            passed=(
                (len(og) > 0 and sum(g.correct for g in og) == len(og))
                if obj.critical
                else meets_pass_threshold(sum(g.correct for g in og), len(og))
            ),
            items_correct=sum(g.correct for g in og),
            items_total=len(og),
        )
        for obj in objectives
        for og in (grades_by_obj.get(obj.objective_id, []),)
    ]

    failed_critical = [o.objective_id for o in objective_outcomes if o.critical and not o.passed]
    overall_passed = not failed_critical and all(o.passed for o in objective_outcomes)

    # Build per-Concept diagnostic work order (keep current_lesson concepts isolated from interleaved_review misses).
    ordered_concepts: list[ConceptId] = []
    cur_hits: dict[ConceptId, list[ItemGrade]] = {}
    rev_hits: dict[ConceptId, list[ItemGrade]] = {}
    cur_reasons: dict[ConceptId, list[str]] = {}
    rev_reasons: dict[ConceptId, list[str]] = {}
    explicit_beats_by_concept: dict[ConceptId, list[BeatId]] = {}

    for grade in enriched_grades:
        is_rev = grade.role == "interleaved_review"
        hits_map, reasons_map = (rev_hits, rev_reasons) if is_rev else (cur_hits, cur_reasons)
        touched = list(grade.concept_ids)
        if grade.remediation is not None and grade.remediation.concept_id not in touched:
            touched.append(grade.remediation.concept_id)
        for cid in touched:
            if cid not in ordered_concepts:
                ordered_concepts.append(cid)
            hits_map.setdefault(cid, []).append(grade)
        if not grade.correct and grade.remediation is not None:
            rcid = grade.remediation.concept_id
            if not is_rev and grade.remediation.beat_id is not None:
                explicit_beats_by_concept.setdefault(rcid, []).append(grade.remediation.beat_id)
            reasons_map.setdefault(rcid, []).append(grade.remediation.reason)

    failed_critical_set = set(failed_critical)
    used_reasons: set[str] = set()
    breakdown: list[ConceptBreakdown] = []
    for cid in ordered_concepts:
        title = concept_titles.get(cid, cid)
        has_current = bool(cur_hits.get(cid))
        hits = cur_hits[cid] if has_current else rev_hits.get(cid, [])
        reasons = cur_reasons.get(cid, []) if has_current else rev_reasons.get(cid, [])
        failed_hits = [g for g in hits if not g.correct]
        hit_failed_critical = has_current and any(g.objective_id in failed_critical_set for g in failed_hits)
        concept_passed = (not failed_hits and not reasons) or (
            not hit_failed_critical and meets_pass_threshold(len(hits) - len(failed_hits), len(hits))
        )
        if concept_passed:
            summary, beats = f"You have {title}.", []
        else:
            beats = find_remediation_beats(
                cid, lesson, explicit_beats_by_concept.get(cid, ()), allow_fallback=(cid in session_concept_ids)
            )
            summary = _synthesize_gap_summary(
                title, reasons, [g.justification for g in failed_hits], used_reasons=used_reasons
            )
        breakdown.append(
            ConceptBreakdown(
                concept_id=cid,
                status="solid" if concept_passed else "gap",
                summary=summary,
                remediation_beat_ids=beats,
            )
        )

    return AttemptEvaluation(
        passed=overall_passed,
        objective_outcomes=objective_outcomes,
        failed_critical_objective_ids=failed_critical,
        concept_breakdown=breakdown,
        enriched_grades=enriched_grades,
    )


def compute_dependent_session_gates(
    *,
    catalog: CurriculumCatalog,
    session_id: SessionId,
    completed_session_ids: set[SessionId],
    unlock_all: bool,
    attempt_passed: bool,
    completed_lab_ids: Collection[str] = (),
    enabled_lab_ids: Collection[str] | None = None,
) -> tuple[list[SessionId], list[SessionId], SessionId | None, str | None]:
    """Compute linear next-session unlock state after a submitted Assessment Attempt."""
    effective_completed = set(completed_session_ids)
    if attempt_passed:
        effective_completed.add(session_id)
    progression = compute_curriculum_progression(
        catalog,
        completed_session_ids=effective_completed,
        completed_lab_ids=completed_lab_ids,
        enabled_lab_ids=enabled_lab_ids,
        unlock_all=unlock_all,
    )
    current = progression.get_session(session_id)
    if current is None or current.next_session_id is None:
        return [], [], None, None
    next_id = current.next_session_id
    next_title = current.next_session_title
    next_prog = progression.get_session(next_id)
    if attempt_passed and next_prog is not None and next_prog.unlocked:
        return [next_id], [], next_id, next_title
    if next_prog is not None and not next_prog.unlocked:
        return [], [next_id], None, None
    return [], [], None, None
