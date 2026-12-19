"""Frozen assessment sampler covering all Session Objectives with fresh retakes (§4.2, §4.3, §8.2)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from uuid import uuid4

from assessment.ports import EmptyItemPoolError
from core.domain import (
    Assessment,
    AssessmentItemRole,
    Attempt,
    ConceptId,
    Item,
    ItemId,
    Mastery,
    MasteryLevel,
    Objective,
    ObjectiveId,
    Session,
    UserId,
)

_THIN_MASTERY_WEIGHT: dict[MasteryLevel, float] = {
    "unseen": 3.0,
    "introduced": 2.0,
    "working": 1.0,
    "solid": 0.0,
}


def _thin_mastery_score(concept_ids: Sequence[ConceptId], mastery: Mapping[ConceptId, Mastery]) -> float:
    """Higher score prioritizes concepts where the learner's Mastery is thin (§8.2)."""
    if not concept_ids:
        return 0.0
    total = 0.0
    for cid in concept_ids:
        record = mastery.get(cid)
        if record is None:
            total += _THIN_MASTERY_WEIGHT["unseen"] + 1.0
        else:
            total += _THIN_MASTERY_WEIGHT[record.level] + (1.0 - record.confidence)
    return total / len(concept_ids)


def _target_count(objective: Objective, candidate_count: int, mastery: Mapping[ConceptId, Mastery]) -> int:
    """Serve complete post-class tests (up to 6 items), reserving headroom for fresh retakes when pool > 6."""
    if candidate_count <= 6:
        return candidate_count
    has_thin_concept = any(
        mastery.get(cid) is None or mastery[cid].level in ("unseen", "introduced") for cid in objective.concept_ids
    )
    return 6 if (objective.critical or has_thin_concept) else 5


def _ensure_fresh_combination(
    chosen_by_obj: dict[ObjectiveId, list[Item]],
    ranked_by_obj: dict[ObjectiveId, list[Item]],
    previous_sets: set[frozenset[ItemId]],
) -> None:
    """Swap one item for an alternate candidate if the combined set matches any previous frozen Assessment (§4.3)."""
    if not previous_sets:
        return

    def _current_ids() -> frozenset[ItemId]:
        return frozenset(item.item_id for items in chosen_by_obj.values() for item in items)

    if _current_ids() not in previous_sets:
        return

    for obj_id, ranked in ranked_by_obj.items():
        current = chosen_by_obj[obj_id]
        chosen_ids = {item.item_id for item in current}
        alternates = [cand for cand in ranked if cand.item_id not in chosen_ids]
        for alt in alternates:
            for idx in range(len(current) - 1, -1, -1):
                original = current[idx]
                current[idx] = alt
                if _current_ids() not in previous_sets:
                    return
                current[idx] = original


def _pick_interleaved_review_items(
    *,
    due_concept_ids: Sequence[ConceptId],
    interleave_candidates: Sequence[Item],
    already_chosen_ids: set[ItemId],
    seen_counts: Mapping[ItemId, int],
    max_items: int = 1,
) -> list[Item]:
    """Select fresh active, exhibit-ready pool items probing overdue concepts for interleaved review (§9.3)."""
    if not due_concept_ids or not interleave_candidates or max_items <= 0:
        return []
    due_rank = {cid: idx for idx, cid in enumerate(due_concept_ids)}
    eligible: list[tuple[int, int, int, ItemId, Item]] = []
    for item in interleave_candidates:
        if not item.active or not item.exhibit_ready or item.item_id in already_chosen_ids:
            continue
        matching_ranks = [due_rank[cid] for cid in item.concept_ids if cid in due_rank]
        if not matching_ranks:
            continue
        eligible.append(
            (
                min(matching_ranks),
                seen_counts.get(item.item_id, 0),
                0 if item.reviewed else 1,
                item.item_id,
                item,
            )
        )
    eligible.sort(key=lambda row: (row[0], row[1], row[2], row[3]))
    picked: list[Item] = []
    covered_due: set[ConceptId] = set()
    for _, _, _, _, item in eligible:
        if len(picked) >= max_items:
            break
        item_due = {cid for cid in item.concept_ids if cid in due_rank}
        if item_due.issubset(covered_due):
            continue
        picked.append(item)
        covered_due.update(item_due)
    return picked


def _select_form_candidates(
    candidates: Sequence[Item],
    previous_item_sets: Sequence[frozenset[ItemId]],
) -> list[Item]:
    """Serve disjoint Form A on attempt 1 and Form B on first retake before repeating either form (#100)."""
    form_a = [it for it in candidates if it.form_group == "A"]
    form_b = [it for it in candidates if it.form_group == "B"]
    if not form_a or not form_b:
        return list(candidates)

    form_a_ids = {it.item_id for it in form_a}
    form_b_ids = {it.item_id for it in form_b}
    a_attempts = sum(1 for prev in previous_item_sets if not form_a_ids.isdisjoint(prev))
    b_attempts = sum(1 for prev in previous_item_sets if not form_b_ids.isdisjoint(prev))

    if a_attempts == 0:
        return form_a
    if b_attempts == 0:
        return form_b
    return form_a if a_attempts <= b_attempts else form_b


def earlier_non_discarded_assessments(
    pairs: Sequence[tuple[Assessment, Attempt]],
    current_assessment: Assessment,
    current_attempt: Attempt,
) -> list[Assessment]:
    """Return non-discarded Assessments started before current_attempt for repeat detection."""
    earlier: list[Assessment] = []
    for other_asmt, other_att in pairs:
        if other_asmt.assessment_id == current_assessment.assessment_id or other_att.status == "discarded":
            continue
        if other_att.started_at < current_attempt.started_at or (
            other_att.started_at == current_attempt.started_at
            and (
                (current_attempt.status == "in_progress" and other_att.status == "submitted")
                or (
                    other_att.submitted_at is not None
                    and current_attempt.submitted_at is not None
                    and other_att.submitted_at < current_attempt.submitted_at
                )
            )
        ):
            earlier.append(other_asmt)
    return earlier


def compute_repeated_item_ids(
    *,
    assessment: Assessment,
    prior_assessments: Sequence[Assessment],
    pool_items: Sequence[Item] = (),
) -> set[ItemId]:
    """Return current-lesson item IDs that repeat prior non-discarded attempts (gating A/B pools until both forms seen)."""
    if not prior_assessments:
        return set()

    prior_current_ids: set[ItemId] = set()
    seen_forms_by_obj: dict[ObjectiveId, set[str]] = {}
    for prev in prior_assessments:
        for item in prev.items:
            if prev.role_for(item.item_id) != "current_lesson":
                continue
            prior_current_ids.add(item.item_id)
            seen_forms_by_obj.setdefault(item.objective_id, set()).add(item.form_group)

    available_forms_by_obj: dict[ObjectiveId, set[str]] = {}
    for item in (*pool_items, *assessment.items):
        if item.active and item.exhibit_ready:
            available_forms_by_obj.setdefault(item.objective_id, set()).add(item.form_group)
    for obj_id, forms in seen_forms_by_obj.items():
        available_forms_by_obj.setdefault(obj_id, set()).update(forms)

    repeated: set[ItemId] = set()
    for item in assessment.items:
        if assessment.role_for(item.item_id) != "current_lesson":
            continue
        if item.item_id not in prior_current_ids:
            continue
        avail = available_forms_by_obj.get(item.objective_id, set())
        if "A" in avail and "B" in avail:
            seen_forms = seen_forms_by_obj.get(item.objective_id, set())
            if "A" in seen_forms and "B" in seen_forms:
                repeated.add(item.item_id)
        else:
            repeated.add(item.item_id)
    return repeated


def sample_assessment(
    *,
    user_id: UserId,
    session: Session,
    objectives: Sequence[Objective],
    pool_items: Sequence[Item],
    mastery: Mapping[ConceptId, Mastery],
    previous_item_sets: Sequence[frozenset[ItemId]] = (),
    interleave_candidates: Sequence[Item] = (),
    due_concept_ids: Sequence[ConceptId] = (),
) -> Assessment:
    """Assemble and freeze a fresh Assessment covering every Session Objective before the test starts."""
    if not session.has_test:
        raise EmptyItemPoolError(
            f"Session {session.session_id!r} is an exercise-only lesson and has no post-class test."
        )
    if not objectives:
        raise EmptyItemPoolError(f"Session {session.session_id!r} has no Objectives defined.")

    active_by_obj: dict[ObjectiveId, list[Item]] = {obj.objective_id: [] for obj in objectives}
    for item in pool_items:
        if item.active and item.exhibit_ready and item.objective_id in active_by_obj:
            active_by_obj[item.objective_id].append(item)

    prior_sets = {frozenset(s) for s in previous_item_sets if s}
    seen_counts: dict[ItemId, int] = {}
    for prev_set in previous_item_sets:
        for item_id in prev_set:
            seen_counts[item_id] = seen_counts.get(item_id, 0) + 1

    ordered_objectives = sorted(objectives, key=lambda o: (0 if o.critical else 1, o.objective_id))
    ranked_by_obj: dict[ObjectiveId, list[Item]] = {}
    chosen_by_obj: dict[ObjectiveId, list[Item]] = {}

    for obj in ordered_objectives:
        candidates = active_by_obj[obj.objective_id]
        if not candidates:
            raise EmptyItemPoolError(
                f"Objective {obj.objective_id!r} in session {session.session_id!r} has no active exhibit-ready items."
            )
        form_candidates = _select_form_candidates(candidates, previous_item_sets)
        ranked = sorted(
            form_candidates,
            key=lambda it: (
                seen_counts.get(it.item_id, 0),
                0 if it.reviewed else 1,
                -_thin_mastery_score(it.concept_ids, mastery),
                it.item_id,
            ),
        )
        ranked_by_obj[obj.objective_id] = ranked
        take = _target_count(obj, len(ranked), mastery)
        chosen_by_obj[obj.objective_id] = list(ranked[:take])

    _ensure_fresh_combination(chosen_by_obj, ranked_by_obj, prior_sets)

    frozen_items: list[Item] = []
    item_roles: dict[ItemId, AssessmentItemRole] = {}
    for obj in ordered_objectives:
        for item in chosen_by_obj[obj.objective_id]:
            frozen_items.append(item)
            item_roles[item.item_id] = "current_lesson"

    interleaved = _pick_interleaved_review_items(
        due_concept_ids=due_concept_ids,
        interleave_candidates=interleave_candidates,
        already_chosen_ids={it.item_id for it in frozen_items},
        seen_counts=seen_counts,
        max_items=1,
    )
    for item in interleaved:
        frozen_items.append(item)
        item_roles[item.item_id] = "interleaved_review"

    return Assessment(
        assessment_id=f"asmt.{uuid4().hex[:16]}",
        user_id=user_id,
        session_id=session.session_id,
        items=frozen_items,
        item_roles=item_roles,
        created_at=datetime.now(UTC),
        frozen=True,
    )
