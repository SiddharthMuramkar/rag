"""Deterministic mastery decay schedule, DAG node classification, and re-surfacing selectors (§9.3)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.dag import MASTERY_RANK, ConceptGraph
from core.domain import (
    EXPANDING_DECAY_WINDOWS_DAYS,
    ConceptId,
    Mastery,
    MasteryLevel,
    Objective,
    Session,
    decay_window_days,
)
from core.domain import (
    max_review_stage as max_review_stage,
)

DecayStatus = Literal["unseen", "fresh", "aging", "due"]

DECAY_WINDOWS_DAYS: dict[MasteryLevel, int] = {
    level: windows[0] for level, windows in EXPANDING_DECAY_WINDOWS_DAYS.items()
}

HALF_LIFE_DAYS: dict[MasteryLevel, float] = {
    "unseen": 1.0,
    "introduced": 4.0,
    "working": 14.0,
    "solid": 30.0,
}

FLOOR_CONFIDENCE: dict[MasteryLevel, float] = {
    "unseen": 0.0,
    "introduced": 0.15,
    "working": 0.25,
    "solid": 0.35,
}

AGING_THRESHOLD_RATIO = 0.70


class EffectiveMastery(BaseModel):
    """Time-evaluated mastery confidence and resurfacing state for one Concept (§9.3)."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    level: MasteryLevel
    stored_confidence: float = Field(ge=0.0, le=1.0)
    effective_confidence: float = Field(ge=0.0, le=1.0)
    decay_status: DecayStatus
    days_since_seen: float | None = Field(default=None, ge=0.0)
    days_until_due: float | None = None
    needs_resurfacing: bool = False
    last_seen: datetime | None = None
    decay_due_at: datetime | None = None
    evidence_count: int = Field(default=0, ge=0)
    review_stage: int = Field(default=0, ge=0, le=5)


class ConceptNodeClassification(BaseModel):
    """DAG unlock/frontier state for one Concept derived from direct prerequisites (§3, §6.3)."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    is_frontier: bool
    is_locked: bool
    unmet_prerequisite_ids: list[ConceptId] = Field(default_factory=list)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def evaluate_decay(record: Mastery, *, now: datetime | None = None) -> EffectiveMastery:
    """Compute effective confidence and decay status without mutating certified Mastery level (§9.3)."""
    ref_now = _as_utc(now) if now is not None else datetime.now(UTC)
    if record.level == "unseen" or record.last_seen is None:
        return EffectiveMastery(
            concept_id=record.concept_id,
            level=record.level,
            stored_confidence=record.confidence,
            effective_confidence=0.0,
            decay_status="unseen",
            days_since_seen=None,
            days_until_due=None,
            needs_resurfacing=False,
            last_seen=None,
            decay_due_at=None,
            evidence_count=record.evidence_count,
            review_stage=record.review_stage,
        )

    last_seen = _as_utc(record.last_seen)
    default_window = float(decay_window_days(record.level, record.review_stage))
    due_at = (
        _as_utc(record.decay_due_at) if record.decay_due_at is not None else last_seen + timedelta(days=default_window)
    )
    window_days = max(0.5, (due_at - last_seen).total_seconds() / 86400.0)
    elapsed_days = max(0.0, (ref_now - last_seen).total_seconds() / 86400.0)
    days_until_due = (due_at - ref_now).total_seconds() / 86400.0

    floor = FLOOR_CONFIDENCE[record.level]
    if days_until_due <= 0.0:
        overdue_days = -days_until_due
        pre_due_conf = max(floor, record.confidence * 0.90)
        half_life = HALF_LIFE_DAYS[record.level]
        effective = floor + (pre_due_conf - floor) * (0.5 ** (overdue_days / half_life))
        status: DecayStatus = "due"
        needs_resurfacing = True
    elif (elapsed_days / window_days) >= AGING_THRESHOLD_RATIO:
        ratio = (elapsed_days / window_days - AGING_THRESHOLD_RATIO) / (1.0 - AGING_THRESHOLD_RATIO)
        progress = min(1.0, max(0.0, ratio))
        effective = max(floor, record.confidence * (1.0 - 0.10 * progress))
        status = "aging"
        needs_resurfacing = False
    else:
        effective = record.confidence
        status = "fresh"
        needs_resurfacing = False

    clamped = round(min(1.0, max(0.0, effective)), 4)
    return EffectiveMastery(
        concept_id=record.concept_id,
        level=record.level,
        stored_confidence=record.confidence,
        effective_confidence=clamped,
        decay_status=status,
        days_since_seen=round(elapsed_days, 2),
        days_until_due=round(days_until_due, 2),
        needs_resurfacing=needs_resurfacing,
        last_seen=last_seen,
        decay_due_at=due_at,
        evidence_count=record.evidence_count,
        review_stage=record.review_stage,
    )


def apply_decay(
    mastery_map: Mapping[ConceptId, Mastery],
    *,
    now: datetime | None = None,
) -> dict[ConceptId, Mastery]:
    """Return Mastery copies whose confidence reflects current time decay while preserving certified levels."""
    evaluated: dict[ConceptId, Mastery] = {}
    for cid, record in mastery_map.items():
        eff = evaluate_decay(record, now=now)
        evaluated[cid] = record.model_copy(update={"confidence": eff.effective_confidence})
    return evaluated


def classify_concept_nodes(
    graph: ConceptGraph,
    mastery_map: Mapping[ConceptId, Mastery],
) -> dict[ConceptId, ConceptNodeClassification]:
    """Classify each Concept in the DAG as frontier, locked, or already working/solid."""
    classifications: dict[ConceptId, ConceptNodeClassification] = {}
    for concept in graph.all_concepts():
        cid = concept.concept_id
        state = mastery_map.get(cid)
        level: MasteryLevel = state.level if state is not None else "unseen"
        unmet = [
            prereq_id
            for prereq_id in graph.direct_prerequisites(cid)
            if MASTERY_RANK[mastery_map[prereq_id].level if prereq_id in mastery_map else "unseen"]
            < MASTERY_RANK["working"]
        ]
        is_locked = level == "unseen" and len(unmet) > 0
        is_frontier = MASTERY_RANK[level] < MASTERY_RANK["working"] and len(unmet) == 0
        classifications[cid] = ConceptNodeClassification(
            concept_id=cid,
            is_frontier=is_frontier,
            is_locked=is_locked,
            unmet_prerequisite_ids=unmet,
        )
    return classifications


def _session_concepts_and_prereqs(
    graph: ConceptGraph,
    session: Session,
    objectives: Sequence[Objective],
) -> tuple[set[ConceptId], set[ConceptId], set[ConceptId]]:
    session_obj_ids = set(session.objective_ids)
    taught: set[ConceptId] = set()
    for obj in objectives:
        if obj.objective_id in session_obj_ids:
            taught.update(obj.concept_ids)
    lesson_prereqs: set[ConceptId] = set()
    for cid in taught:
        lesson_prereqs.update(graph.prerequisites_of(cid, recursive=True))
    lesson_prereqs.difference_update(taught)

    class_prereqs: set[ConceptId] = set(lesson_prereqs)
    for concept in graph.all_concepts():
        if concept.track_id == session.track_id:
            class_prereqs.update(graph.prerequisites_of(concept.concept_id, recursive=True))
    class_prereqs.difference_update(taught)
    return taught, lesson_prereqs, class_prereqs


def select_due_concepts_for_lesson(
    graph: ConceptGraph,
    session: Session,
    objectives: Sequence[Objective],
    mastery_map: Mapping[ConceptId, Mastery],
    *,
    now: datetime | None = None,
    max_extra: int = 1,
) -> list[ConceptId]:
    """Choose <= 1 overdue earlier Concept to resurface, preferring recursive prerequisites of the active Class."""
    if max_extra <= 0:
        return []
    taught, lesson_prereqs, class_prereqs = _session_concepts_and_prereqs(graph, session, objectives)
    excluded = taught | set(session.callbacks)
    candidates: list[tuple[int, int, float, float, ConceptId]] = []
    for cid, record in mastery_map.items():
        if cid in excluded or cid not in graph or record.level == "unseen":
            continue
        eff = evaluate_decay(record, now=now)
        if not eff.needs_resurfacing:
            continue
        concept = graph.get(cid)
        prereq_tier = 0 if cid in lesson_prereqs else (1 if cid in class_prereqs else 2)
        candidates.append(
            (
                prereq_tier,
                0 if concept.track_id != session.track_id else 1,
                eff.effective_confidence,
                eff.days_until_due if eff.days_until_due is not None else 0.0,
                cid,
            )
        )
    candidates.sort()
    return [entry[4] for entry in candidates[:max_extra]]


def select_due_concepts_for_assessment(
    graph: ConceptGraph,
    session: Session,
    objectives: Sequence[Objective],
    mastery_map: Mapping[ConceptId, Mastery],
    *,
    now: datetime | None = None,
    max_items: int = 1,
) -> list[ConceptId]:
    """Choose overdue previously-learned Concepts to interleave onto a later Assessment (§9.3)."""
    if max_items <= 0:
        return []
    taught, lesson_prereqs, class_prereqs = _session_concepts_and_prereqs(graph, session, objectives)
    candidates: list[tuple[int, int, float, float, ConceptId]] = []
    for cid, record in mastery_map.items():
        if cid in taught or cid not in graph or record.level == "unseen":
            continue
        eff = evaluate_decay(record, now=now)
        if not eff.needs_resurfacing:
            continue
        prereq_tier = 0 if cid in lesson_prereqs else (1 if cid in class_prereqs else 2)
        candidates.append(
            (
                0 if record.level in ("working", "solid") else 1,
                prereq_tier,
                eff.effective_confidence,
                eff.days_until_due if eff.days_until_due is not None else 0.0,
                cid,
            )
        )
    candidates.sort()
    return [entry[4] for entry in candidates[:max_items]]
