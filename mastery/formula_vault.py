"""Formula Vault listing, filtering, pin toggle, and anti-avalanche lazy backfill (zero LLM calls)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Literal

from core.domain import (
    ConceptId,
    FormulaId,
    FormulaRecallState,
    FormulaVaultItem,
    FormulaVaultResponse,
    Session,
    SessionId,
    StepFormula,
    TrackId,
    UserId,
)
from core.domain.steps import StepNumber
from core.formulas import index_lesson_formulas
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from core.progression import ordered_catalog_sessions
from persistence.formula_repo import FormulaRepository
from persistence.misconception_repo import MisconceptionRepository

VaultStatusFilter = Literal["all", "due", "pinned", "practiced"]
MAX_BACKFILL_IMMEDIATELY_DUE = 3
BACKFILL_STAGGER_DAYS = 3


def ensure_backfilled(
    lessons: LessonLibrary,
    formula_repo: FormulaRepository,
    user_id: UserId,
    *,
    session_order: Sequence[SessionId] | None = None,
    now: datetime | None = None,
) -> int:
    """Idempotently backfill formula_recall_state from completed lessons and reached steps (anti-avalanche)."""
    now = now or datetime.now(UTC)
    completed, progress = formula_repo.load_backfill_sources(user_id)
    if not completed and not progress:
        return 0
    order = list(session_order) if session_order is not None else sorted(set(completed) | set(progress))
    candidates: list[tuple[FormulaId, ConceptId, SessionId, datetime]] = []
    seen_fids: set[FormulaId] = set()
    for sid in order:
        if sid not in lessons or (sid not in completed and sid not in progress):
            continue
        finished_at, prog = completed.get(sid), progress.get(sid)
        reached = 3 if finished_at is not None else (prog[0] if prog is not None else 0)
        unlocked_at = finished_at if finished_at is not None else (prog[1] if prog is not None else now)
        for step in lessons.get(sid).steps:
            if step.step <= reached and step.formula is not None and step.formula.id not in seen_fids:
                candidates.append((step.formula.id, step.formula.concept_id, sid, unlocked_at))
                seen_fids.add(step.formula.id)
    return formula_repo.backfill_formulas(
        user_id=user_id, candidates=candidates, now=now,
        max_immediately_due=MAX_BACKFILL_IMMEDIATELY_DUE, stagger_days=BACKFILL_STAGGER_DAYS,
    )  # fmt: skip


def _build_item(
    state: FormulaRecallState, *, sessions_map: Mapping[SessionId, Session],
    formula_index: Mapping[FormulaId, tuple[SessionId, StepNumber, StepFormula]],
    active_concepts: set[ConceptId], now: datetime,
) -> FormulaVaultItem | None:  # fmt: skip
    indexed = formula_index.get(state.formula_id)
    if indexed is None:
        return None
    home_sid, _, formula = indexed
    session = sessions_map.get(home_sid)
    return FormulaVaultItem(
        formula=formula, state=state, is_due=state.next_due_at <= now,
        has_active_misconception=state.concept_id in active_concepts,
        session_title=session.title if session is not None else home_sid,
        track_id=session.track_id if session is not None else "track.1_accounting",
    )  # fmt: skip


def _matches_query(item: FormulaVaultItem, query: str) -> bool:
    needle = query.strip().lower()
    if not needle:
        return True
    f = item.formula
    blob = " ".join([f.plain_name, f.symbol, f.expression_display, f.plain_intuition, item.session_title, *f.introduced_abbreviations])  # fmt: skip
    return needle in blob.lower()


def list_vault_formulas(
    catalog: CurriculumCatalog, lessons: LessonLibrary, formula_repo: FormulaRepository,
    misconception_repo: MisconceptionRepository, user_id: UserId, *, track_id: TrackId | None = None,
    due_only: bool = False, status: VaultStatusFilter = "all", q: str | None = None, now: datetime | None = None,
) -> FormulaVaultResponse:  # fmt: skip
    """Backfill and list a learner's unlocked formulas with filtering and truthful vault counts."""
    now = now or datetime.now(UTC)
    ordered = ordered_catalog_sessions(catalog)
    sessions_map = {s.session_id: s for s in ordered}
    ensure_backfilled(lessons, formula_repo, user_id, session_order=[s.session_id for s in ordered], now=now)
    states = formula_repo.list_states(user_id)
    active = {e.concept_id for e in misconception_repo.list_misconceptions(user_id=user_id, states=["active"], limit=200)}  # fmt: skip
    f_index = index_lesson_formulas(lessons)
    all_items = [
        item for st in states
        if (item := _build_item(st, sessions_map=sessions_map, formula_index=f_index, active_concepts=active, now=now)) is not None
    ]  # fmt: skip
    filtered = [
        it for it in all_items
        if (track_id is None or it.track_id == track_id)
        and (not (due_only or status == "due") or it.is_due)
        and (status != "pinned" or it.state.pinned)
        and (status != "practiced" or it.state.recall_count > 0)
        and (not q or _matches_query(it, q))
    ]  # fmt: skip
    filtered.sort(
        key=lambda it: (
            not it.state.pinned,
            not it.has_active_misconception,
            not it.is_due,
            it.state.next_due_at,
            it.formula.id,
        )  # fmt: skip
    )
    return FormulaVaultResponse(
        evaluated_at=now,
        due_count=sum(1 for it in all_items if it.is_due),
        unlocked_count=len(all_items),
        items=filtered,  # fmt: skip
    )


def toggle_formula_pin(
    catalog: CurriculumCatalog, lessons: LessonLibrary, formula_repo: FormulaRepository,
    misconception_repo: MisconceptionRepository, user_id: UserId, formula_id: FormulaId,
    *, pinned: bool, now: datetime | None = None,
) -> FormulaVaultItem | None:  # fmt: skip
    """Toggle whether one unlocked formula is pinned in the learner's Formula Vault."""
    now = now or datetime.now(UTC)
    ordered = ordered_catalog_sessions(catalog)
    ensure_backfilled(lessons, formula_repo, user_id, session_order=[s.session_id for s in ordered], now=now)
    updated = formula_repo.set_pinned(user_id=user_id, formula_id=formula_id, pinned=pinned)
    if updated is None:
        return None
    active = {e.concept_id for e in misconception_repo.list_misconceptions(user_id=user_id, states=["active"], concept_ids=[updated.concept_id])}  # fmt: skip
    return _build_item(
        updated, sessions_map={s.session_id: s for s in ordered},
        formula_index=index_lesson_formulas(lessons), active_concepts=active, now=now,
    )  # fmt: skip
