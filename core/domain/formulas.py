"""Pure domain contracts for StepFormula cards, server-only recall decks, and Formula Vault API models."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from core.domain.ids import ConceptId, FormulaId, FormulaRecallAttemptId, SessionId, TickerSymbol, TrackId, UserId
from core.domain.scene_cards import Scene
from core.domain.scene_controls import _Model

FORMULA_DECAY_WINDOWS_DAYS: tuple[int, ...] = (3, 10, 21, 45, 90, 180)
FormulaDisplayFmt = Literal[
    "$", "$1", "$2", "+$", "+$1", "$big", "$m", "$b", "%", "%1", "+%", "+%1", "n", "n1", "n2", "x1", "x2", "yr"
]
FormulaRecallStage = Literal["cloze", "parsons", "trap", "transfer", "discriminate"]

_Str40 = Annotated[str, Field(min_length=1, max_length=40)]
_Str80 = Annotated[str, Field(min_length=1, max_length=80)]
_Str180 = Annotated[str, Field(min_length=1, max_length=180)]
_Str240 = Annotated[str, Field(min_length=1, max_length=240)]
_Str320 = Annotated[str, Field(min_length=1, max_length=320)]


class FormulaVariable(_Model):
    """One named variable explained inside an earned StepFormula card."""

    symbol: str = Field(min_length=1, max_length=24)
    meaning: str = Field(min_length=1, max_length=160)
    unit_hint: str | None = Field(default=None, max_length=40)


class StepSceneSync(_Model):
    """Live expression binding a StepFormula card pill to the current Lesson Widget state."""

    expr: str = Field(min_length=1, max_length=200)
    fmt: FormulaDisplayFmt
    label: _Str40 = "Right now"


class FormulaCalcBinding(_Model):
    """Deterministic Python finance function and optional live-widget sync for one formula."""

    finance_module: str = Field(min_length=1, max_length=64)
    finance_fn: str = Field(min_length=1, max_length=64)
    canonical_expr: _Str240
    display_fmt: FormulaDisplayFmt
    step_sync: StepSceneSync | None = None


class StepFormula(_Model):
    """One earned formula card attached to a Lesson Step and gathered into the learner's Formula Vault."""

    id: FormulaId
    symbol: str = Field(min_length=1, max_length=32)
    plain_name: _Str80
    expression_display: _Str180
    secondary_display: str | None = Field(default=None, max_length=180)
    variables: list[FormulaVariable] = Field(min_length=1, max_length=8)
    plain_intuition: str = Field(min_length=1, max_length=220)
    when_to_use: _Str240
    common_trap: _Str240
    introduced_abbreviations: list[str] = Field(default_factory=list, max_length=6)
    confusable_with: list[FormulaId] = Field(default_factory=list, max_length=6)
    concept_id: ConceptId
    calc_binding: FormulaCalcBinding
    default_ticker: TickerSymbol | None = None
    reveal_mode: Literal["inline", "collapsed_until_answered"] = "inline"


class RecallChoice(_Model):
    """One tap-only choice chip presented during Formula Vault active recall."""

    id: _Str40
    label: str = Field(min_length=1, max_length=120)


class TrapSegment(_Model):
    """One tappable formula segment in a single-flaw Broken-Formula Trap recall prompt."""

    id: _Str40
    text: _Str80


class _DeckItem(_Model):
    prompt_id: _Str80
    prompt_text: _Str240
    right_feedback: _Str320
    misconception_tag: str | None = Field(default=None, max_length=80)


class _ChoiceDeckItem(_DeckItem):
    choices: list[RecallChoice] = Field(min_length=2, max_length=4)
    correct_choice_id: _Str40
    wrong_feedback: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _check_choice(self) -> Self:
        if self.correct_choice_id not in {c.id for c in self.choices}:
            raise ValueError("correct_choice_id must match one of choices")
        return self


class ClozeDeckItem(_ChoiceDeckItem):
    """Server-only Stage 0/1 missing-term Cloze recall prompt and answer key."""

    formula_frame: _Str180


class ParsonsDeckItem(_DeckItem):
    """Server-only Stage 2 faded Parsons tile-assembly recall prompt and accepted orders."""

    formula_frame: _Str180
    slot_count: int = Field(ge=2, le=4)
    tiles: list[str] = Field(min_length=3, max_length=6)
    accepted_orders: list[list[str]] = Field(min_length=1)
    wrong_feedback: _Str320

    @model_validator(mode="after")
    def _check_orders(self) -> Self:
        tile_set = set(self.tiles)
        if any(len(o) != self.slot_count or any(t not in tile_set for t in o) for o in self.accepted_orders):
            raise ValueError("every accepted order must match slot_count using listed tiles")
        return self


class TrapDeckItem(_DeckItem):
    """Server-only Stage 3 single-flaw Broken-Formula Trap prompt and fix key."""

    segments: list[TrapSegment] = Field(min_length=2, max_length=6)
    flawed_segment_id: _Str40
    fix_choices: list[RecallChoice] = Field(min_length=2, max_length=4)
    correct_fix_id: _Str40
    wrong_feedback: _Str320
    misconception_tag: _Str80

    @model_validator(mode="after")
    def _check_trap(self) -> Self:
        if self.flawed_segment_id not in {s.id for s in self.segments}:
            raise ValueError("flawed_segment_id must match one of segments")
        if self.correct_fix_id not in {c.id for c in self.fix_choices}:
            raise ValueError("correct_fix_id must match one of fix_choices")
        return self


class TransferDeckItem(_ChoiceDeckItem):
    """Server-only Stage 4 paired real-company Micro-Widget prompt and directional check key."""

    ticker: TickerSymbol | None = None
    fiscal_period: str = Field(min_length=1, max_length=64)
    scene: Scene


class DiscriminateDeckItem(_DeckItem):
    """Server-only interleaved discrimination prompt choosing between confusable formulas."""

    candidate_formula_ids: list[FormulaId] = Field(min_length=2, max_length=3)
    correct_formula_id: FormulaId
    wrong_feedback: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _check_candidates(self) -> Self:
        if self.correct_formula_id not in self.candidate_formula_ids:
            raise ValueError("correct_formula_id must be listed in candidate_formula_ids")
        return self


class FormulaCatalogEntry(_Model):
    """Server-only recall deck for one formula across all active-recall stages."""

    formula_id: FormulaId
    cloze_prompts: list[ClozeDeckItem] = Field(min_length=1)
    parsons_prompts: list[ParsonsDeckItem] = Field(min_length=1)
    trap_prompts: list[TrapDeckItem] = Field(min_length=1)
    transfer_widgets: list[TransferDeckItem] = Field(min_length=1)
    discrimination_prompts: list[DiscriminateDeckItem] = Field(default_factory=list)


class FormulaRecallState(_Model):
    """Persisted spaced-recall schedule and pin state for one learner's unlocked formula."""

    user_id: UserId
    formula_id: FormulaId
    concept_id: ConceptId
    session_id: SessionId
    unlocked_at: datetime
    pinned: bool = False
    review_stage: int = Field(default=0, ge=0, le=5)
    recall_cycle: int = Field(default=0, ge=0)
    last_recalled_at: datetime | None = None
    next_due_at: datetime
    recall_count: int = Field(default=0, ge=0)
    miss_count: int = Field(default=0, ge=0)


class FormulaRecallAttempt(_Model):
    """Immutable audit record of one tap-only Formula Vault recall attempt."""

    attempt_id: FormulaRecallAttemptId
    client_attempt_id: str = Field(min_length=1, max_length=128)
    user_id: UserId
    formula_id: FormulaId
    recall_cycle: int = Field(ge=0)
    stage: FormulaRecallStage
    prompt_id: _Str80
    passed: bool
    revealed_first: bool = False
    misconception_tag: str | None = Field(default=None, max_length=80)
    ticker: TickerSymbol | None = None
    submitted_at: datetime


class FormulaVaultItem(_Model):
    """One unlocked formula combined with its recall schedule for the Formula Vault list."""

    formula: StepFormula
    state: FormulaRecallState
    is_due: bool
    has_active_misconception: bool
    session_title: str = Field(min_length=1)
    track_id: TrackId


class FormulaVaultResponse(_Model):
    """Response payload returned by GET /api/vault/formulas."""

    evaluated_at: datetime
    due_count: int = Field(ge=0)
    unlocked_count: int = Field(ge=0)
    items: list[FormulaVaultItem] = Field(default_factory=list)


class FormulaPinRequest(_Model):
    """Request body toggling whether one unlocked formula is pinned in the Formula Vault."""

    pinned: bool


class FormulaRecallPrompt(_Model):
    """Answer-stripped active recall prompt returned by GET /api/vault/formulas/{formula_id}/recall."""

    formula_id: FormulaId
    recall_cycle: int = Field(ge=0)
    stage: FormulaRecallStage
    prompt_id: _Str80
    prompt_text: _Str240
    formula_frame: str | None = None
    choices: list[RecallChoice] = Field(default_factory=list)
    tiles: list[str] = Field(default_factory=list)
    slot_count: int = Field(default=0, ge=0, le=6)
    segments: list[TrapSegment] = Field(default_factory=list)
    fix_choices: list[RecallChoice] = Field(default_factory=list)
    transfer_scene: Scene | None = None
    ticker: TickerSymbol | None = None
    fiscal_period: str | None = None


class FormulaRecallSubmitRequest(_Model):
    """Typed stage submission payload for POST /api/vault/formulas/{formula_id}/recall/submit."""

    client_attempt_id: str = Field(min_length=1, max_length=128)
    recall_cycle: int = Field(ge=0)
    stage: FormulaRecallStage
    prompt_id: _Str80
    choice_id: str | None = Field(default=None, max_length=40)
    slot_tiles: list[str] | None = Field(default=None, max_length=6)
    flawed_segment_id: str | None = Field(default=None, max_length=40)
    fix_id: str | None = Field(default=None, max_length=40)
    discriminate_formula_id: FormulaId | None = None
    reveal: bool = False
    ticker: TickerSymbol | None = None


class FormulaRecallResult(_Model):
    """Deterministic grading outcome and next spaced-recall schedule after one recall submission."""

    passed: bool
    revealed_first: bool
    feedback: _Str320
    misconception_tag: str | None = Field(default=None, max_length=80)
    resolved_misconception: bool = False
    next_review_stage: int = Field(ge=0, le=5)
    next_due_at: datetime
    recall_cycle: int = Field(ge=0)
