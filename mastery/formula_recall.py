"""Deterministic 4-stage tap-only Formula Vault recall prompt builder and grader (zero LLM calls)."""

from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from core.domain import (
    FORMULA_DECAY_WINDOWS_DAYS,
    FormulaCatalogEntry,
    FormulaId,
    FormulaRecallPrompt,
    FormulaRecallResult,
    FormulaRecallStage,
    FormulaRecallState,
    FormulaRecallSubmitRequest,
    StepFormula,
    UserId,
)
from core.domain.formulas import RecallChoice
from core.formulas import get_formula_entry, index_lesson_formulas
from core.lessons import LessonLibrary
from persistence.db import Database
from persistence.formula_repo import CycleAlreadyCompletedError, FormulaRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository

RequestedStage = Literal["auto", "cloze", "parsons", "trap", "transfer", "discriminate"]
_STAGES: tuple[FormulaRecallStage, ...] = ("cloze", "cloze", "parsons", "trap", "transfer", "transfer")
_EXPR_TOK_RE = re.compile(r"\s*(?:(T\d+)|([+\-×*/()\[\]]))")


class FormulaNotUnlockedError(Exception):
    """Raised when a learner tries to recall a formula not yet unlocked in their vault."""


class PromptStaleError(Exception):
    """Raised when a submitted prompt_id no longer matches the active catalog entry."""


class CycleConflictError(Exception):
    """Raised when recall_cycle does not match current formula_recall_state (stale second tab)."""


class InvalidRecallSubmissionError(Exception):
    """Raised when a recall submission is missing the required stage-specific answer fields."""


def _canonical_ast(expr: str) -> tuple[Any, ...]:
    """Parse a symbolic Parsons expression and normalize commutative + and × operands."""
    rhs = expr.replace("−", "-").replace("[", "(").replace("]", ")").split("=", 1)[-1]
    toks, pos = [(m.group(1) or m.group(2)) for m in _EXPR_TOK_RE.finditer(rhs)], [0]
    peek = lambda: toks[pos[0]] if pos[0] < len(toks) else None  # noqa: E731

    def fold(op: str, left: tuple[Any, ...], right: tuple[Any, ...]) -> tuple[Any, ...]:
        parts = [*(left[1] if left[0] == op else (left,)), *(right[1] if right[0] == op else (right,))]
        return (op, tuple(sorted(parts, key=repr)))

    def add() -> tuple[Any, ...]:
        node = mul()
        while (op := peek()) in ("+", "-"):
            pos[0] += 1
            right = mul()
            node = fold("+", node, right) if op == "+" else ("-", node, right)
        return node

    def mul() -> tuple[Any, ...]:
        node = atom()
        while (op := peek()) in ("*", "×", "/"):
            pos[0] += 1
            right = atom()
            node = fold("*", node, right) if op in ("*", "×") else ("/", node, right)
        return node

    def atom() -> tuple[Any, ...]:
        if peek() == "(":
            pos[0] += 1
            node = add()
            pos[0] += int(peek() == ")")
            return node
        tok = peek() or ""
        pos[0] += 1
        return ("tok", tok)

    return add()


def _parsons_matches(submitted: list[str], accepted: list[list[str]], frame: str) -> bool:
    if submitted in accepted:
        return True
    if not accepted or len(submitted) != len(accepted[0]):
        return False
    tmap: dict[str, str] = {}
    for seq in (submitted, *accepted):
        for tile in seq:
            tmap.setdefault(tile, f"T{len(tmap)}")

    def fill(seq: list[str]) -> str:
        out = frame
        for tile in seq:
            out = out.replace("[___]", tmap[tile], 1)
        return out

    sub_ast = _canonical_ast(fill(submitted))
    return any(sub_ast == _canonical_ast(fill(exp)) for exp in accepted)


def stage_for_state(
    state: FormulaRecallState, formula: StepFormula, entry: FormulaCatalogEntry, *,
    unlocked_ids: set[FormulaId], due_count: int, has_active_misconception: bool,
    requested: RequestedStage = "auto",
) -> FormulaRecallStage:  # fmt: skip
    """Deterministically choose the recall stage for one unlocked formula."""
    if requested != "auto":
        if requested == "discriminate" and not entry.discrimination_prompts:
            raise PromptStaleError(f"Formula {state.formula_id!r} has no discrimination prompts.")
        return requested
    if has_active_misconception:
        return "trap"
    if due_count >= 2 and (unlocked_ids & set(formula.confusable_with)) and entry.discrimination_prompts and state.recall_cycle == 0:  # fmt: skip
        return "discriminate"
    return _STAGES[min(state.review_stage, 5)]


def build_recall_prompt(
    lessons: LessonLibrary, formula_repo: FormulaRepository, misconception_repo: MisconceptionRepository,
    user_id: UserId, formula_id: FormulaId, *, requested_stage: RequestedStage = "auto", now: datetime | None = None,
) -> FormulaRecallPrompt:  # fmt: skip
    """Build an answer-stripped tap-only FormulaRecallPrompt for an unlocked formula."""
    now = now or datetime.now(UTC)
    f_index, entry, state = index_lesson_formulas(lessons), get_formula_entry(formula_id), formula_repo.get_state(user_id, formula_id)  # fmt: skip
    if state is None or formula_id not in f_index or entry is None:
        raise FormulaNotUnlockedError(f"Formula {formula_id!r} is not unlocked.")
    _, _, formula = f_index[formula_id]
    all_states = formula_repo.list_states(user_id)
    active = misconception_repo.list_misconceptions(user_id=user_id, states=["active"], concept_ids=[state.concept_id])
    stage = stage_for_state(state, formula, entry, unlocked_ids={s.formula_id for s in all_states}, due_count=sum(1 for s in all_states if s.next_due_at <= now), has_active_misconception=bool(active), requested=requested_stage)  # fmt: skip
    idx = state.recall_cycle
    if stage == "cloze":
        p = entry.cloze_prompts[idx % len(entry.cloze_prompts)]
        return FormulaRecallPrompt(formula_id=formula_id, recall_cycle=idx, stage=stage, prompt_id=p.prompt_id, prompt_text=p.prompt_text, formula_frame=p.formula_frame, choices=list(p.choices))  # fmt: skip
    if stage == "parsons":
        pa = entry.parsons_prompts[idx % len(entry.parsons_prompts)]
        return FormulaRecallPrompt(formula_id=formula_id, recall_cycle=idx, stage=stage, prompt_id=pa.prompt_id, prompt_text=pa.prompt_text, formula_frame=pa.formula_frame, tiles=list(pa.tiles), slot_count=pa.slot_count)  # fmt: skip
    if stage == "trap":
        tr = next((t for t in entry.trap_prompts if any(t.misconception_tag in m.source_id for m in active)), entry.trap_prompts[idx % len(entry.trap_prompts)])  # fmt: skip
        return FormulaRecallPrompt(formula_id=formula_id, recall_cycle=idx, stage=stage, prompt_id=tr.prompt_id, prompt_text=tr.prompt_text, segments=list(tr.segments), fix_choices=list(tr.fix_choices))  # fmt: skip
    if stage == "discriminate":
        di = entry.discrimination_prompts[idx % len(entry.discrimination_prompts)]
        choices = [RecallChoice(id=c, label=f"{f_index[c][2].plain_name} ({f_index[c][2].symbol})" if c in f_index else c) for c in di.candidate_formula_ids]  # fmt: skip
        return FormulaRecallPrompt(formula_id=formula_id, recall_cycle=idx, stage=stage, prompt_id=di.prompt_id, prompt_text=di.prompt_text, choices=choices)  # fmt: skip
    anchor = formula_repo.get_anchor_ticker(user_id)
    tw = next((w for w in entry.transfer_widgets if anchor and w.ticker == anchor), None) or next((w for w in entry.transfer_widgets if formula.default_ticker and w.ticker == formula.default_ticker), entry.transfer_widgets[idx % len(entry.transfer_widgets)])  # fmt: skip
    return FormulaRecallPrompt(formula_id=formula_id, recall_cycle=idx, stage=stage, prompt_id=tw.prompt_id, prompt_text=tw.prompt_text, choices=list(tw.choices), transfer_scene=tw.scene, ticker=tw.ticker, fiscal_period=tw.fiscal_period)  # fmt: skip


def _grade(entry: FormulaCatalogEntry, formula: StepFormula, req: FormulaRecallSubmitRequest) -> tuple[bool, str, str | None]:  # fmt: skip
    decks: dict[FormulaRecallStage, Sequence[Any]] = {"cloze": entry.cloze_prompts, "parsons": entry.parsons_prompts, "trap": entry.trap_prompts, "transfer": entry.transfer_widgets, "discriminate": entry.discrimination_prompts}  # fmt: skip
    item: Any = next((p for p in decks[req.stage] if p.prompt_id == req.prompt_id), None)
    if item is None:
        raise PromptStaleError(f"Unknown {req.stage} prompt_id {req.prompt_id!r}.")
    if req.reveal:
        return False, f"{formula.expression_display}. {formula.plain_intuition}", item.misconception_tag
    if req.stage in ("cloze", "transfer"):
        if not req.choice_id or req.choice_id not in {c.id for c in item.choices}:
            raise InvalidRecallSubmissionError(f"Valid choice_id is required for {req.stage}.")
        ok = req.choice_id == item.correct_choice_id
        return ok, item.right_feedback if ok else item.wrong_feedback.get(req.choice_id, formula.common_trap), None if ok else item.misconception_tag  # fmt: skip
    if req.stage == "parsons":
        if not req.slot_tiles or len(req.slot_tiles) != item.slot_count:
            raise InvalidRecallSubmissionError(f"Exactly {item.slot_count} slot_tiles required.")
        ok = _parsons_matches(req.slot_tiles, item.accepted_orders, item.formula_frame)
        return ok, item.right_feedback if ok else item.wrong_feedback, None if ok else item.misconception_tag
    if req.stage == "trap":
        if not req.flawed_segment_id or not req.fix_id:
            raise InvalidRecallSubmissionError("flawed_segment_id and fix_id are required.")
        ok = req.flawed_segment_id == item.flawed_segment_id and req.fix_id == item.correct_fix_id
        return ok, item.right_feedback if ok else item.wrong_feedback, None if ok else item.misconception_tag
    chosen = req.discriminate_formula_id or req.choice_id
    if not chosen or chosen not in item.candidate_formula_ids:
        raise InvalidRecallSubmissionError("Valid discriminate_formula_id is required.")
    ok = chosen == item.correct_formula_id
    return ok, item.right_feedback if ok else item.wrong_feedback.get(chosen, formula.when_to_use), None if ok else item.misconception_tag  # fmt: skip


def submit_recall_attempt(
    db: Database, lessons: LessonLibrary, formula_repo: FormulaRepository, mastery_repo: MasteryRepository,
    misconception_repo: MisconceptionRepository, user_id: UserId, formula_id: FormulaId,
    req: FormulaRecallSubmitRequest, *, now: datetime | None = None,
) -> FormulaRecallResult:  # fmt: skip
    """Deterministically grade one tap-only recall submission and update schedule, mastery, and misconceptions."""
    now = now or datetime.now(UTC)
    indexed, entry, state = index_lesson_formulas(lessons).get(formula_id), get_formula_entry(formula_id), formula_repo.get_state(user_id, formula_id)  # fmt: skip
    if state is None or indexed is None or entry is None:
        raise FormulaNotUnlockedError(f"Formula {formula_id!r} is not unlocked.")
    _, _, formula = indexed
    passed, feedback, tag = _grade(entry, formula, req)
    next_stage = min(state.review_stage + 1, len(FORMULA_DECAY_WINDOWS_DAYS) - 1) if passed else 0
    next_due, resolved = now + timedelta(days=FORMULA_DECAY_WINDOWS_DAYS[next_stage]), False
    with db.transaction() as conn:
        try:
            updated, attempt, deduped = formula_repo.record_attempt_in_tx(conn, user_id=user_id, formula_id=formula_id, expected_cycle=req.recall_cycle, client_attempt_id=req.client_attempt_id, stage=req.stage, prompt_id=req.prompt_id, passed=passed, revealed_first=req.reveal, misconception_tag=tag, ticker=req.ticker, next_review_stage=next_stage, next_due_at=next_due, submitted_at=now)  # fmt: skip
        except CycleAlreadyCompletedError as exc:
            raise CycleConflictError(str(exc)) from exc
        if not deduped:
            mastery_repo.record_active_recall(user_id=user_id, concept_id=formula.concept_id, source_id=f"formula_recall:{formula_id}:{req.stage}", summary=f"{'Recalled' if passed else 'Missed'} {formula.plain_name} ({req.stage}).", passed=passed, recorded_at=now, connection=conn)  # fmt: skip
            if passed:
                resolved = misconception_repo.resolve_for_concept(user_id=user_id, concept_id=formula.concept_id, resolved_at=now, connection=conn) > 0  # fmt: skip
            elif tag or not req.reveal:
                misconception_repo.record_misconception(user_id=user_id, concept_id=formula.concept_id, source_kind="lesson_check", source_id=f"formula_recall:{formula_id}:{tag or req.stage}", summary=formula.common_trap, recorded_at=now, connection=conn)  # fmt: skip
    return FormulaRecallResult(passed=attempt.passed, revealed_first=attempt.revealed_first, feedback=feedback[:320], misconception_tag=attempt.misconception_tag, resolved_misconception=resolved, next_review_stage=updated.review_stage, next_due_at=updated.next_due_at, recall_cycle=updated.recall_cycle)  # fmt: skip
