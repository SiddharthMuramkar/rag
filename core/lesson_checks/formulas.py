"""Progressive acronym allowlist, StepFormula binding/sync verification, and course-wide formula DAG checks."""

from __future__ import annotations

import importlib
import math
import re
from collections.abc import Mapping

from core.domain.formulas import FormulaCatalogEntry, StepFormula
from core.domain.ids import FormulaId
from core.domain.steps import LessonStep, StepLesson
from core.formulas import WACC_FORMULA_ID, load_formula_catalog, validate_catalog_entry
from core.lesson_checks.facts import CourseFacts
from core.lesson_checks.glossary import WordMeaning
from core.lesson_checks.parts import words_in
from core.lesson_checks.play import positions_of
from core.lesson_checks.report import Notes, Report
from core.lesson_checks.wording import check_wording, is_permanently_banned_abbreviation, words
from core.scene.expr import FormulaError, evaluate, parse_formula
from core.scene.functions import FUNCTIONS
from core.scene.state import scene_scope
from core.scene.text import format_value

PILOT_V4_LESSONS: frozenset[str] = frozenset({
    "session.1_00_preview", "session.1_01_financial_statements_overview",
    "session.1_02_income_statements", "session.1_02a_income_statements_illustrations",
    "session.1_03_balance_sheets", "session.1_03a_balance_sheets_illustrations",
    "session.1_04_cashflow_statements", "session.1_04a_cashflow_statements_illustrations",
    "session.1_05_accounting_inconsistencies", "session.1_05a_accounting_inconsistencies_illustrations",
    "session.1_06_financial_ratios", "session.1_06a_financial_ratios_illustrations",
    "session.4_13_hurdle_rates_weights_and_wacc",
})  # fmt: skip
PILOT_V4_SLUGS: frozenset[str] = frozenset(sid.removeprefix("session.") for sid in PILOT_V4_LESSONS)
MAX_PLAIN_INTUITION_WORDS = 22
_UNDERSCORE_WEIGHT_RE = re.compile(r"\bw_[ed]\b", re.IGNORECASE)


def check_step_progressive_wording(
    step: LessonStep, notes: Notes, *, prior_abbreviations: frozenset[str] = frozenset()
) -> None:
    """Enforce §7.2 surface-specific progressive acronym rules across one step."""
    q_texts = [step.question.prompt, *(c.text for c in step.question.choices), *(c.reply for c in step.question.choices)]  # fmt: skip
    if step.step == 1:
        check_wording([step.title, *step.opening, step.simpler, *q_texts, step.goal, *words_in(step.scene)], notes, allowed_abbreviations=frozenset())  # fmt: skip
        return
    new_abbrevs = frozenset(step.formula.introduced_abbreviations) if step.formula else frozenset()
    check_wording([step.simpler], notes, allowed_abbreviations=frozenset())
    check_wording([step.title, *step.opening[:-1], *words_in(step.scene)], notes, allowed_abbreviations=prior_abbreviations)  # fmt: skip
    check_wording([step.opening[-1], *q_texts, step.goal], notes, allowed_abbreviations=prior_abbreviations | new_abbrevs)  # fmt: skip
    for abbr in sorted(new_abbrevs):
        esc = re.escape(abbr)
        if re.search(rf"\b{esc}\b", step.opening[-1]) and not re.search(rf"\([^)]*\b{esc}\b[^)]*\)|\b{esc}\s*\([^)]+\)", step.opening[-1]):  # fmt: skip
            notes.error(f"opening[-1] uses new abbreviation “{abbr}” without expanding it in plain English")


def check_step_formula(
    step: LessonStep, notes: Notes, *, prior_abbreviations: frozenset[str] = frozenset(),
    catalog: Mapping[FormulaId, FormulaCatalogEntry] | None = None,
) -> None:  # fmt: skip
    """Validate one step's optional StepFormula (plain intuition, bindings, step_sync, and catalog)."""
    formula = step.formula
    if formula is None:
        return
    if len(words(formula.plain_intuition)) > MAX_PLAIN_INTUITION_WORDS:
        notes.error(f"formula {formula.id} plain_intuition exceeds {MAX_PLAIN_INTUITION_WORDS} words")
    check_wording([formula.plain_intuition], notes, allowed_abbreviations=frozenset())
    for abbr in formula.introduced_abbreviations:
        if is_permanently_banned_abbreviation(abbr):
            notes.error(f"formula {formula.id} introduces permanently banned abbreviation “{abbr}”")
    allowed = (
        (frozenset() if step.step == 1 else prior_abbreviations)
        | frozenset(formula.introduced_abbreviations)
        | frozenset(v.symbol for v in formula.variables)
    )
    check_wording([formula.plain_name, formula.when_to_use, formula.common_trap, *(v.meaning for v in formula.variables)], notes, allowed_abbreviations=allowed)  # fmt: skip
    if formula.id == WACC_FORMULA_ID and _UNDERSCORE_WEIGHT_RE.search(
        f"{formula.expression_display} {formula.secondary_display or ''} {formula.when_to_use} {formula.common_trap}"
    ):
        notes.error(f"formula {formula.id} uses w_e/w_d instead of E/(D+E) and D/(D+E)")
    _check_calc_binding(step, formula, notes)
    if catalog is not None:
        entry = catalog.get(formula.id)
        for err in ([f"formula {formula.id} has no recall catalog entry"] if entry is None else validate_catalog_entry(entry, formula=formula)):  # fmt: skip
            notes.error(err)


def _check_calc_binding(step: LessonStep, formula: StepFormula, notes: Notes) -> None:
    b = formula.calc_binding
    mod_path = b.finance_module if b.finance_module.startswith("core.finance.") else f"core.finance.{b.finance_module}"
    try:
        module = importlib.import_module(mod_path)
    except Exception as exc:  # noqa: BLE001
        notes.error(f"formula {formula.id} calc_binding module {mod_path!r} failed to import: {exc}")
        return
    if not callable(getattr(module, b.finance_fn, None)):
        notes.error(f"formula {formula.id} calc_binding missing callable {mod_path}.{b.finance_fn}")
    if b.step_sync is None:
        return
    try:
        tree = parse_formula(b.step_sync.expr)
        for at in positions_of(step.scene):
            value = evaluate(tree, scene_scope(step.scene, at), FUNCTIONS)
            if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
                notes.error(f"formula {formula.id} step_sync did not yield a finite number at {at}")
                return
            format_value(float(value), b.step_sync.fmt)
    except (FormulaError, ValueError, TypeError) as exc:
        notes.error(f"formula {formula.id} step_sync failed: {exc}")


def check_lesson_formulas(
    lesson: StepLesson, report: Report, *, prior_abbreviations: frozenset[str] = frozenset(),
    require_pilot_coverage: bool = False,
) -> None:  # fmt: skip
    """Validate all StepFormula cards in one lesson, tracking intra-lesson cumulative acronyms."""
    catalog, earned = load_formula_catalog(), set(prior_abbreviations)
    for step in lesson.steps:
        check_step_formula(step, report.about(f"step {step.step}"), prior_abbreviations=frozenset(earned), catalog=catalog)  # fmt: skip
        if step.formula is not None:
            earned.update(step.formula.introduced_abbreviations)
    if require_pilot_coverage and lesson.session_id in PILOT_V4_LESSONS:
        if lesson.session_id == "session.4_13_hurdle_rates_weights_and_wacc" and lesson.steps[0].formula is not None:
            report.about("step 1").error("lesson 4_13 step 1 must have formula=None (WACC lives on step 2)")
        if not any(s.formula is not None or s.formula_refs for s in lesson.steps):
            report.errors.append(f"pilot lesson {lesson.session_id} must attach at least one formula or formula_ref")


def check_course_formulas(
    lessons: Mapping[str, StepLesson], words_map: Mapping[str, WordMeaning], facts: CourseFacts
) -> list[str]:
    """Enforce global FormulaId uniqueness, DAG ref ordering, glossary gloss coverage, and catalog parity."""
    errors, order = [], {slug: idx for idx, slug in enumerate(facts.lessons)}
    defined: dict[FormulaId, tuple[int, int, str, StepFormula]] = {}
    for slug, lesson in lessons.items():
        pos = order.get(slug, len(order))
        for step in lesson.steps:
            if step.formula is None:
                continue
            fid = step.formula.id
            if fid in defined:
                errors.append(f"duplicate formula_id {fid!r} in {defined[fid][2]} step {defined[fid][1]} and {slug} step {step.step}")  # fmt: skip
            else:
                defined[fid] = (pos, step.step, slug, step.formula)
            errors.extend(f"introduced abbreviation “{a}” ({fid}) is missing from content/lesson_words.json" for a in step.formula.introduced_abbreviations if a not in words_map)  # fmt: skip
    for slug, lesson in lessons.items():
        pos = order.get(slug, len(order))
        for step in lesson.steps:
            for ref in step.formula_refs:
                if ref not in defined:
                    errors.append(f"{slug} step {step.step}: formula_ref {ref!r} is not defined in any lesson")
                elif defined[ref][:2] >= (pos, step.step):
                    errors.append(f"{slug} step {step.step}: formula_ref {ref!r} points forward to {defined[ref][2]} step {defined[ref][1]}")  # fmt: skip
            if step.formula is not None:
                errors.extend(f"{slug} step {step.step}: confusable_with {c!r} is not defined in any lesson" for c in step.formula.confusable_with if c not in defined)  # fmt: skip
    if PILOT_V4_SLUGS.issubset(set(lessons)):
        catalog = load_formula_catalog()
        for fid, (_, _, _, formula) in defined.items():
            errors.extend(validate_catalog_entry(catalog[fid], formula=formula) if fid in catalog else [f"formula {fid!r} has no catalog entry"])  # fmt: skip
        errors.extend(f"catalog entry {fid!r} has no home StepFormula in content/lessons/" for fid in sorted(set(catalog) - set(defined)))  # fmt: skip
    return errors
