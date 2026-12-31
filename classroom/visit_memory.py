"""Reads learner recall memory and auto-adds earned StepFormula cards inside an open ClassroomVisit."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from core.domain import FORMULA_DECAY_WINDOWS_DAYS, ConceptId, FormulaRecallState, Mastery, MisconceptionEntry
from core.domain.steps import LessonStep, StepLesson
from persistence.classroom import ClassroomVisit
from persistence.formula_repo import FormulaRepository
from persistence.misconception_repo import MisconceptionRepository

_MASTERY_SQL = (
    "SELECT user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage "
    "FROM mastery WHERE user_id = ?"
)
_FORMULA_SQL = (
    "SELECT user_id, formula_id, concept_id, session_id, unlocked_at, pinned, review_stage, "
    "recall_cycle, last_recalled_at, next_due_at, recall_count, miss_count FROM formula_recall_state WHERE user_id = ?"
)
_MISC_SQL = (
    "SELECT misconception_id, user_id, concept_id, source_kind, source_id, summary, state, "
    "created_at, updated_at, resolved_at FROM misconception_ledger "
    "WHERE user_id = ? AND state = 'active' ORDER BY updated_at DESC, misconception_id DESC"
)
_INSERT_FORMULA_SQL = (
    "INSERT INTO formula_recall_state (user_id, formula_id, concept_id, session_id, unlocked_at, pinned, "
    "review_stage, recall_cycle, last_recalled_at, next_due_at, recall_count, miss_count) "
    "VALUES (?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, 0, 0) ON CONFLICT (user_id, formula_id) DO NOTHING"
)


@dataclass(frozen=True)
class VisitMemory:
    """Snapshot of mastery, unlocked formulas, and active misconceptions loaded on visit.conn."""

    mastery: dict[ConceptId, Mastery]
    formulas: list[FormulaRecallState]
    active_misconceptions: dict[ConceptId, MisconceptionEntry]


def _iso(raw: Any) -> datetime:
    dt = datetime.fromisoformat(str(raw))
    return dt.astimezone(UTC) if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _row_mastery(r: dict[str, Any]) -> Mastery:
    return Mastery(user_id=str(r["user_id"]), concept_id=str(r["concept_id"]), level=r["level"], confidence=float(r["confidence"]), last_seen=_iso(r["last_seen"]) if r["last_seen"] else None, decay_due_at=_iso(r["decay_due_at"]) if r["decay_due_at"] else None, evidence_count=int(r["evidence_count"]), review_stage=int(r.get("review_stage") or 0))  # fmt: skip


def _row_formula(r: dict[str, Any]) -> FormulaRecallState:
    return FormulaRecallState(user_id=str(r["user_id"]), formula_id=str(r["formula_id"]), concept_id=str(r["concept_id"]), session_id=str(r["session_id"]), unlocked_at=_iso(r["unlocked_at"]), pinned=bool(int(r["pinned"])), review_stage=int(r["review_stage"]), recall_cycle=int(r["recall_cycle"]), last_recalled_at=_iso(r["last_recalled_at"]) if r["last_recalled_at"] else None, next_due_at=_iso(r["next_due_at"]), recall_count=int(r["recall_count"]), miss_count=int(r["miss_count"]))  # fmt: skip


def _row_misc(r: dict[str, Any]) -> MisconceptionEntry:
    return MisconceptionEntry(misconception_id=str(r["misconception_id"]), user_id=str(r["user_id"]), concept_id=str(r["concept_id"]), source_kind=r["source_kind"], source_id=str(r["source_id"]), summary=str(r["summary"]), state=r["state"], created_at=_iso(r["created_at"]), updated_at=_iso(r["updated_at"]), resolved_at=_iso(r["resolved_at"]) if r["resolved_at"] else None)  # fmt: skip


def load_visit_memory(
    visit: ClassroomVisit, *, formula_repo: FormulaRepository | None = None,
    misconception_repo: MisconceptionRepository | None = None,
) -> VisitMemory:  # fmt: skip
    """Read mastery, formula_recall_state, and active misconceptions over visit.conn (zero extra connections)."""
    mastery = {str(r["concept_id"]): _row_mastery(r) for r in visit.conn.fetch_all(_MASTERY_SQL, (visit.user_id,))}
    formulas = (
        formula_repo.list_states(visit.user_id, connection=visit.conn)
        if formula_repo is not None
        else [_row_formula(r) for r in visit.conn.fetch_all(_FORMULA_SQL, (visit.user_id,))]
    )
    misc_entries = (
        misconception_repo.list_misconceptions(
            user_id=visit.user_id, states=["active"], limit=200, connection=visit.conn
        )  # fmt: skip
        if misconception_repo is not None
        else [_row_misc(r) for r in visit.conn.fetch_all(_MISC_SQL, (visit.user_id,))]
    )
    active_map: dict[ConceptId, MisconceptionEntry] = {}
    for entry in misc_entries:
        active_map.setdefault(entry.concept_id, entry)
    return VisitMemory(mastery=mastery, formulas=formulas, active_misconceptions=active_map)


def auto_add_step_formulas(
    visit: ClassroomVisit, lesson: StepLesson, steps: Sequence[LessonStep],
    *, now: datetime, formula_repo: FormulaRepository | None = None,
) -> int:  # fmt: skip
    """Auto-add earned StepFormula cards to formula_recall_state (ON CONFLICT DO NOTHING, due in 3 days)."""
    now_utc = now.astimezone(UTC) if now.tzinfo is not None else now.replace(tzinfo=UTC)
    due_at = now_utc + timedelta(days=FORMULA_DECAY_WINDOWS_DAYS[0])
    added = 0
    for step in steps:
        if step.formula is None:
            continue
        if formula_repo is not None:
            added += int(formula_repo.unlock_formula(user_id=visit.user_id, formula_id=step.formula.id, concept_id=step.formula.concept_id, session_id=lesson.session_id, unlocked_at=now_utc, next_due_at=due_at, connection=visit.conn))  # fmt: skip
        else:
            cur = visit.conn.execute(_INSERT_FORMULA_SQL, (visit.user_id, step.formula.id, step.formula.concept_id, lesson.session_id, now_utc.isoformat(), due_at.isoformat()))  # fmt: skip
            added += int(bool(cur.rowcount))
    return added


def auto_add_lesson_formulas(
    visit: ClassroomVisit, lesson: StepLesson, *, now: datetime, formula_repo: FormulaRepository | None = None
) -> int:
    """Auto-add all remaining StepFormula cards in a lesson when the learner finishes it."""
    return auto_add_step_formulas(visit, lesson, lesson.steps, now=now, formula_repo=formula_repo)
