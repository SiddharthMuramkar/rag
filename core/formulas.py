"""Pure cached loader and validator for the server-only Formula Vault recall catalog."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from functools import lru_cache
from pathlib import Path

from core.domain.formulas import FormulaCatalogEntry, StepFormula
from core.domain.ids import FormulaId, SessionId
from core.domain.scene_cards import ReceiptView, Scene
from core.domain.steps import StepNumber
from core.lessons import LessonLibrary
from core.scene.state import reader, scene_scope
from core.scene.text import format_value
from core.scene.validate import ValidationIssue, iter_positions, validate_breakdown_runtime
from core.scene.validate_math import PERMANENTLY_BANNED_ABBREVIATIONS, _check_rounding_reconciliation

DEFAULT_FORMULAS_DIR: Path = Path(__file__).resolve().parents[1] / "content" / "formulas"
WACC_FORMULA_ID: FormulaId = "formula.wacc"
WACC_PARSONS_TILES: frozenset[str] = frozenset(
    {"Market E/(D+E)", "Market D/(D+E)", "Kd × (1 − t)", "Pre-Tax Kd", "Book E/(D+E)"}
)
WACC_TRAP_TAGS: frozenset[str] = frozenset(
    {"wacc_trap_book_weights", "wacc_trap_tax_shield", "wacc_trap_effective_tax"}
)
_UNDERSCORE_WEIGHT_RE = re.compile(r"\bw_[ed]\b", re.IGNORECASE)
_TOO_EXACT_FMT_RE = re.compile(r"\|\+?%[2-9]\}")
_VERDICT_RE = re.compile(r"\b(?:correct|incorrect|wrong|great job)\b", re.IGNORECASE)
_GAMIFICATION_RE = re.compile(r"\b(?:streak|badge|leaderboard|countdown|timer|points?)\b", re.IGNORECASE)
_BANNED_PROSE_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(tok) for tok in sorted(PERMANENTLY_BANNED_ABBREVIATIONS)) + r"|FY\d*)\b"
)


@lru_cache(maxsize=4)
def load_formula_catalog(formulas_dir: Path = DEFAULT_FORMULAS_DIR) -> dict[FormulaId, FormulaCatalogEntry]:
    """Load and validate all server-only recall catalog JSON files under content/formulas/."""
    entries: dict[FormulaId, FormulaCatalogEntry] = {}
    if not formulas_dir.is_dir():
        return entries
    for path in sorted(formulas_dir.glob("*.json")):
        raw = json.loads(path.read_text(encoding="utf-8"))
        items = raw.get("entries") if isinstance(raw, dict) else raw
        if not isinstance(items, list):
            raise ValueError(f"{path.name}: expected a list of FormulaCatalogEntry objects")
        for item in items:
            entry = FormulaCatalogEntry.model_validate(item)
            if entry.formula_id in entries:
                raise ValueError(f"Duplicate formula_id {entry.formula_id!r} in {path.name}")
            entries[entry.formula_id] = entry
    return entries


def get_formula_entry(formula_id: FormulaId, formulas_dir: Path = DEFAULT_FORMULAS_DIR) -> FormulaCatalogEntry | None:
    """Return one server-only recall catalog entry by formula_id, or None."""
    return load_formula_catalog(formulas_dir).get(formula_id)


def index_lesson_formulas(lessons: LessonLibrary) -> dict[FormulaId, tuple[SessionId, StepNumber, StepFormula]]:
    """Index every authored StepFormula across a LessonLibrary by FormulaId."""
    return {step.formula.id: (sid, step.step, step.formula) for sid, step in lessons.all_steps() if step.formula}


def validate_transfer_scene(scene: Scene, *, formula_id: FormulaId) -> list[str]:
    """Validate a Stage 4 Transfer micro-widget Scene (<=1 control, runtime sweep, §6.5 rounding, %2 rules)."""
    errors: list[str] = []
    if len(scene.controls) > 1:
        errors.append(f"{formula_id}: transfer scene has {len(scene.controls)} controls (max 1)")
    errors.extend(f"{formula_id}: transfer scene {i.code}: {i.message}" for i in validate_breakdown_runtime(scene))
    round_issues: list[ValidationIssue] = []
    _check_rounding_reconciliation(scene, iter_positions(scene), round_issues)
    errors.extend(f"{formula_id}: transfer scene {i.code}: {i.message}" for i in round_issues)
    if formula_id == WACC_FORMULA_ID:
        if not isinstance(scene.view, ReceiptView) or scene.view.fmt != "%2":
            errors.append(f"{formula_id}: transfer scene must use receipt view with fmt='%2'")
        else:
            for t_val, expected in ((0.361, ("7.53%", "0.28%", "7.81%")), (0.211, ("7.53%", "0.34%", "7.87%"))):
                read = reader(scene_scope(scene, {"t": t_val}))
                rendered = tuple(format_value(read(line.value), "%2") for line in scene.view.lines)
                if rendered != expected:
                    errors.append(f"{WACC_FORMULA_ID}: Disney stop t={t_val} printed {rendered}, expected {expected}")
    else:
        fmt = getattr(scene.view, "fmt", None)
        if isinstance(fmt, str) and re.match(r"^\+?%[2-9]$", fmt):
            errors.append(f"{formula_id}: transfer scene view fmt {fmt!r} exceeds 1 percentage decimal")
        if any(_TOO_EXACT_FMT_RE.search(rule.text) for rule in scene.say):
            errors.append(f"{formula_id}: transfer scene say uses >1 percentage decimal")
    return errors


def _deck_texts(entry: FormulaCatalogEntry) -> list[str]:
    out: list[str] = []
    for cl in entry.cloze_prompts:
        out += [cl.prompt_text, cl.right_feedback, *cl.wrong_feedback.values(), *(c.label for c in cl.choices)]
    for pa in entry.parsons_prompts:
        out += [pa.prompt_text, pa.right_feedback, pa.wrong_feedback, *pa.tiles]
    for tr in entry.trap_prompts:
        out += [tr.prompt_text, tr.right_feedback, tr.wrong_feedback, *(c.label for c in tr.fix_choices)]
    for tw in entry.transfer_widgets:
        out += [tw.prompt_text, tw.right_feedback, *tw.wrong_feedback.values(), *(c.label for c in tw.choices)]
    for di in entry.discrimination_prompts:
        out += [di.prompt_text, di.right_feedback, *di.wrong_feedback.values()]
    return out


def validate_catalog_entry(entry: FormulaCatalogEntry, *, formula: StepFormula | None = None) -> list[str]:
    """Validate one FormulaCatalogEntry for prompt IDs, copy hygiene, tile lengths, Stage 4 scenes, and WACC rules."""
    errors: list[str] = []
    all_ids = [
        *(p.prompt_id for p in entry.cloze_prompts),
        *(p.prompt_id for p in entry.parsons_prompts),
        *(p.prompt_id for p in entry.trap_prompts),
        *(p.prompt_id for p in entry.transfer_widgets),
        *(p.prompt_id for p in entry.discrimination_prompts),
    ]
    if len(all_ids) != len(set(all_ids)):
        errors.append(f"{entry.formula_id}: duplicate prompt_id inside catalog entry")
    max_tile = 14 if entry.formula_id == WACC_FORMULA_ID else 22
    for pa in entry.parsons_prompts:
        for tile in pa.tiles:
            if len(tile) > max_tile:
                errors.append(f"{entry.formula_id}: parsons tile {tile!r} is {len(tile)} chars (max {max_tile})")
    for text in _deck_texts(entry):
        if "!" in text:
            errors.append(f"{entry.formula_id}: exclamation mark in recall copy {text[:50]!r}")
        for regex, label in (
            (_VERDICT_RE, "verdict word"),
            (_GAMIFICATION_RE, "gamification word"),
            (_BANNED_PROSE_RE, "permanently banned abbreviation"),
        ):
            if m := regex.search(text):
                errors.append(f"{entry.formula_id}: {label} {m.group()!r} in recall copy")
    for tw in entry.transfer_widgets:
        errors.extend(validate_transfer_scene(tw.scene, formula_id=entry.formula_id))
    if entry.formula_id == WACC_FORMULA_ID:
        blob = "\n".join(
            [
                *_deck_texts(entry),
                *(cl.formula_frame for cl in entry.cloze_prompts),
                *(pa.formula_frame for pa in entry.parsons_prompts),
                *(s.text for tr in entry.trap_prompts for s in tr.segments),
                *([formula.expression_display, formula.when_to_use, formula.common_trap] if formula else []),
            ]
        )
        if _UNDERSCORE_WEIGHT_RE.search(blob):
            errors.append(f"{WACC_FORMULA_ID}: uses w_e/w_d instead of uniform E/(D+E) and D/(D+E)")
        if not any(set(pa.tiles) == WACC_PARSONS_TILES and len(pa.tiles) == 5 for pa in entry.parsons_prompts):
            errors.append(f"{WACC_FORMULA_ID}: parsons deck must include the 5 canonical <=14-char WACC tiles")
        if not WACC_TRAP_TAGS.issubset({tr.misconception_tag for tr in entry.trap_prompts}):
            errors.append(f"{WACC_FORMULA_ID}: trap deck must cover {sorted(WACC_TRAP_TAGS)}")
    return errors


def catalog_entry_map(formulas_dir: Path = DEFAULT_FORMULAS_DIR) -> Mapping[FormulaId, FormulaCatalogEntry]:
    """Read-only mapping view of the cached formula recall catalog."""
    return load_formula_catalog(formulas_dir)
