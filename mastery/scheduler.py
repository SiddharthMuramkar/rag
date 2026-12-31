"""Unified 5-tier spaced-recall priority scheduler shared by Worth Another Look and One from Earlier."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from core.domain import ConceptId, FormulaRecallState, Mastery, MisconceptionEntry, SessionId
from core.lessons import LessonLibrary
from mastery.decay import confidence_left, refresh_date
from persistence.classroom import LAST_STEP, SavedProgress

_MAX_DT = datetime(9999, 12, 31, tzinfo=UTC)


@dataclass(frozen=True)
class ScheduledRefreshCandidate:
    """One ranked item for Worth Another Look (Tier 0 misconception -> Tier 1 formula -> Tier 2 mastery)."""

    tier: int
    concept_id: ConceptId
    formula: FormulaRecallState | None
    misconception: MisconceptionEntry | None
    mastery_record: Mastery | None
    last_seen_at: datetime | None


def _best_formula(states: Sequence[FormulaRecallState], now: datetime) -> FormulaRecallState | None:
    overdue = [s for s in states if s.next_due_at <= now]
    pool = overdue or states
    return min(pool, key=lambda s: (s.next_due_at, s.formula_id)) if pool else None


def rank_refresh_items(
    *,
    known_concepts: set[ConceptId] | frozenset[ConceptId],
    mastery: Mapping[ConceptId, Mastery],
    formulas: Sequence[FormulaRecallState],
    active_misconceptions: Mapping[ConceptId, MisconceptionEntry],
    now: datetime,
) -> list[ScheduledRefreshCandidate]:
    """Rank due or flagged concepts deterministically: Tier 0 misconception -> Tier 1 formula -> Tier 2 mastery."""
    by_concept: dict[ConceptId, list[FormulaRecallState]] = {}
    for st in formulas:
        by_concept.setdefault(st.concept_id, []).append(st)

    candidate_ids = (
        set(active_misconceptions)
        | {st.concept_id for st in formulas if st.next_due_at <= now}
        | {cid for cid, rec in mastery.items() if (d := refresh_date(rec)) is not None and d <= now}
    ) & set(known_concepts)

    ranked: list[tuple[tuple[int, float, datetime, ConceptId], ScheduledRefreshCandidate]] = []
    for cid in candidate_ids:
        misc, rec, f_list = active_misconceptions.get(cid), mastery.get(cid), by_concept.get(cid, [])
        overdue_f = [s for s in f_list if s.next_due_at <= now]
        chosen_f = _best_formula(f_list, now) if (misc is not None or overdue_f) else None
        due_date = refresh_date(rec) if rec is not None else None
        if misc is not None:
            tier, sort_conf, sort_dt = 0, (confidence_left(rec, now=now) if rec else 0.0), misc.updated_at
        elif overdue_f and chosen_f is not None:
            tier, sort_conf, sort_dt = 1, 0.0, chosen_f.next_due_at
        elif rec is not None and due_date is not None and due_date <= now:
            tier, sort_conf, sort_dt = 2, confidence_left(rec, now=now), due_date
        else:
            continue
        seen_dts = [
            dt
            for dt in (
                chosen_f.last_recalled_at if chosen_f else None,
                rec.last_seen if rec else None,
                chosen_f.unlocked_at if chosen_f else None,
            )
            if dt is not None
        ]
        item = ScheduledRefreshCandidate(
            tier=tier,
            concept_id=cid,
            formula=chosen_f if (chosen_f is not None and (tier == 1 or misc is not None)) else None,
            misconception=misc,
            mastery_record=rec,
            last_seen_at=max(seen_dts) if seen_dts else None,
        )
        ranked.append(((tier, sort_conf, sort_dt, cid), item))
    ranked.sort(key=lambda pair: pair[0])
    return [item for _, item in ranked]


def pick_unified_warmup(
    *,
    earlier_sessions: Sequence[SessionId],
    lessons: LessonLibrary,
    progress: Mapping[SessionId, SavedProgress],
    completed: Mapping[SessionId, datetime],
    mastery: Mapping[ConceptId, Mastery] | None = None,
    formulas: Sequence[FormulaRecallState] | None = None,
    active_misconceptions: Mapping[ConceptId, MisconceptionEntry] | None = None,
    now: datetime | None = None,
) -> tuple[SessionId, int] | None:
    """Pick one earlier step using Tiers 0..4: misconception -> overdue formula -> overdue mastery -> shaky -> oldest."""
    now = now or datetime.now(UTC)
    mastery_map, misc_map = mastery or {}, active_misconceptions or {}
    overdue_f = {s.formula_id: s.next_due_at for s in (formulas or ()) if s.next_due_at <= now}
    ranked: list[tuple[int, float, datetime, int, int]] = []
    for at, sid in enumerate(earlier_sessions):
        if sid not in lessons:
            continue
        saved, finished_at = progress.get(sid), completed.get(sid)
        last_there = saved.updated_at if saved else finished_at
        if last_there is None or not (finished_at or (saved and saved.answers)):
            continue
        lesson = lessons.get(sid)
        reached = LAST_STEP if finished_at or saved is None else saved.step
        for number in range(1, min(reached, len(lesson.steps)) + 1):
            step = lesson.steps[number - 1]
            record = saved.answers.get(str(number)) if saved else None
            seen_at = record.seen_at if record else last_there
            concepts = step.concept_ids
            if any(cid in misc_map for cid in concepts):
                ranked.append(
                    (0, 0.0, min(misc_map[cid].updated_at for cid in concepts if cid in misc_map), at, number)
                )
            elif step.formula is not None and step.formula.id in overdue_f:
                ranked.append((1, 0.0, overdue_f[step.formula.id], at, number))
            else:
                overdue_m = [
                    (confidence_left(mastery_map[cid], now=now), d)
                    for cid in concepts
                    if cid in mastery_map and (d := refresh_date(mastery_map[cid])) is not None and d <= now
                ]
                if overdue_m:
                    conf, due_dt = min(overdue_m)
                    ranked.append((2, conf, due_dt, at, number))
                elif record is not None and record.shaky:
                    ranked.append((3, 0.0, seen_at, at, number))
                else:
                    ranked.append((4, 0.0, seen_at or _MAX_DT, at, number))
    if not ranked:
        return None
    _, _, _, at, number = min(ranked)
    return earlier_sessions[at], number
