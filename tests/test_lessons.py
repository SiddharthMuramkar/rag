"""The lessons: each one follows the rules, its pictures work at every stop, and the website has the latest version."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import pytest

from core.domain.steps import StepLesson
from core.lesson_checks import (
    CourseFacts,
    WordMeaning,
    check_course,
    check_data,
    check_file,
    load_course_facts,
    load_lesson_words,
)
from core.lesson_checks.play import positions_of
from core.lessons import DEFAULT_LESSONS_DIR, load_lesson_file
from core.scene.state import describe_scene
from scripts.lesson_files import render_lesson_files
from scripts.publish_lessons import find_changes
from tests._lesson_helpers import NAME, a_lesson, example_step, with_change

ROOT = Path(__file__).resolve().parents[1]
PUBLISHED = sorted(DEFAULT_LESSONS_DIR.glob("*.json"))
each_lesson = pytest.mark.parametrize("path", PUBLISHED, ids=lambda path: path.stem)


@pytest.fixture(scope="module")
def facts() -> CourseFacts:
    return load_course_facts()


# The published lessons


@each_lesson
def test_a_published_lesson_follows_every_rule(path: Path, facts: CourseFacts) -> None:
    assert check_file(path, facts).report.errors == []


@each_lesson
def test_the_tutor_can_read_every_picture_at_every_stop(path: Path) -> None:
    for step in load_lesson_file(path).steps:
        for at in positions_of(step.scene):
            assert "\nCaption: " in describe_scene(step.scene, at), (step.step, at)


def test_the_website_has_the_latest_version_of_every_lesson(facts: CourseFacts) -> None:
    assert PUBLISHED, "content/lessons is empty"
    written = {path.stem: path for path in PUBLISHED}
    lessons = {name: load_lesson_file(written[name]) for name in facts.lessons if name in written}
    words = load_lesson_words(ROOT / "content" / "lesson_words.json")
    out_of_date = list(find_changes(ROOT, render_lesson_files(lessons, words)))
    assert out_of_date == [], "Run: uv run python scripts/publish_lessons.py"


# Mistakes


def test_the_example_in_the_guide_follows_every_rule(facts: CourseFacts) -> None:
    report = check_data(NAME, a_lesson(), facts).report
    assert report.errors == []
    assert [warning for warning in report.warnings if warning.startswith("step")] == []


RAMBLING = "You buy" + " one more coat and" * 9 + " a hat."
YEARS_AXIS = {"label": "Years", "lo": "0", "hi": "10"}
CARDS = {"kind": "cards", "cards": [{"title": "Buy it", "icon": "unicorn"}, {"title": "Rent it"}]}
CURVE = {
    "kind": "curve",
    "x": YEARS_AXIS,
    "y": YEARS_AXIS,
    "lines": [{"label": "Cost", "y": "x"}],
    "dots": [{"x": "years", "line": 1, "label": "Now"}],
}
TWO_BARS = {"kind": "timeline", "count": "2", "value": "pick(i,1,9,2,9)"}
MISTAKES: dict[str, tuple[str, object, str]] = {
    "banned word": ("steps.0.goal", "You can simply share a cost.", "step 1: banned word “simply”"),
    "abbreviation": ("steps.0.scene.view.total_label", "EBITDA", "step 1: abbreviation “EBITDA”"),
    "British word": ("test.4.choices.1.reply", "Its colour doesn't matter.", "test 5: British word “colour”"),
    "words in a number": ("steps.0.scene.say.2.text", '{if(years>1,"Wow!","")|s}', "step 1: exclamation mark"),
    "long sentence": ("steps.0.simpler", RAMBLING, "step 1: simpler has a 40-word sentence (max 26)"),
    "long opening": ("steps.0.opening.0", "You pay for it today. " * 9, "step 1: opening is"),
    "hard words": ("steps.0.simpler", "Institutions necessitate documentation.", "step 1: simpler reads at school"),
    "unknown name": ("steps.1.scene.view.value", "9/yeers", "step 2: formula error at years=1: Unknown name 'yeers'"),
    "fails at one stop": ("steps.1.scene.view.count", "pick(years,1,1,2,2)", "step 2: formula error at years=3:"),
    "fails at one bar": ("steps.1.scene.view.value", "pick(i,1,9,2,9,3,9)", "step 2: formula error at years=4:"),
    "fails in the web test": ("steps.1.scene.view", TWO_BARS, "step 2: formula error at years=1: pick() has no case"),
    "words for a number": ("steps.1.scene.view.value", '"a lot"', 'step 2: formula error at years=1: “"a lot"” gives'),
    "number in a title": ("steps.1.scene.title", "It lasts {years|yr}", "step 2: a number in {...} isn't filled in"),
    "number in a reply": ("test.0.choices.0.reply", "Right. {years}.", "test 1: a number in {...} isn't filled in"),
    "number format": ("steps.1.scene.view.fmt", "dollars", "step 2: unknown number format 'dollars'"),
    "unknown icon": ("steps.1.scene.view", CARDS, "step 2: unknown icon 'unicorn'"),
    "dot without a line": ("steps.1.scene.view", CURVE, "step 2: a dot sits on line 1"),
    "nothing to try": ("steps.2.scene.task", None, "step 3: the picture has a control but nothing to try"),
    "done at the start": ("steps.2.scene.task.done", "years>1", "step 3: the thing to try is already done"),
    "can't be done": ("steps.2.scene.task.done", "years>10", "step 3: the thing to try can never be done"),
    "line never shows": ("steps.2.scene.say.0.when", "years>10", "step 3: this takeaway can never show"),
    "two right answers": ("steps.0.question.choices.0.correct", True, "step 1: question: a step question needs"),
    "misspelled field": ("steps.0.scene.view.colour", "red", "step 1: scene.view.timeline.colour: Extra inputs"),
    "unknown concept": ("steps.0.concept_ids.0", "concept.magic", "step 1: unknown concept concept.magic"),
    "stale extra in notes": (
        "steps.0.notes",
        "Depreciation spreads asset cost across its useful life (see the extras).",
        "step 1: references removed video clip or extra",
    ),
    "stale clip in prose": (
        "steps.0.goal",
        "You can watch the clip to see how costs spread.",
        "step 1: references removed video clip or extra",
    ),
    "step not tested": ("test.4.step", 1, "the test must cover all three steps"),
}


@pytest.mark.parametrize(("place", "value", "message"), MISTAKES.values(), ids=MISTAKES.keys())
def test_a_mistake_is_caught(place: str, value: object, message: str, facts: CourseFacts) -> None:
    errors = check_data(NAME, with_change(place, value), facts).report.errors
    assert any(error.startswith(message) for error in errors), errors


def test_the_right_answer_may_not_always_sit_in_the_same_place(facts: CourseFacts) -> None:
    lesson = a_lesson()
    for question in [*(step["question"] for step in lesson["steps"]), *lesson["test"]]:
        question["choices"].sort(key=lambda choice: not choice["correct"])
    assert check_data(NAME, lesson, facts).report.errors == [
        "the right answer is always choice 1: put it in a different place each time"
    ]


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ('{"steps": [}', "not valid JSON: Expecting value: line 1 column 12"),
        ('{"steps": [], "steps": []}', 'not valid JSON: "steps" is there twice'),
        ("[]", "the lesson: Input should be a valid dictionary"),
    ],
)
def test_a_file_that_isnt_a_lesson_is_reported(text: str, message: str, tmp_path: Path, facts: CourseFacts) -> None:
    (tmp_path / f"{NAME}.json").write_text(text, encoding="utf-8")
    checked = check_file(tmp_path / f"{NAME}.json", facts)
    assert checked.lesson is None
    assert checked.report.errors[0].startswith(message)


def test_the_file_name_and_the_lesson_must_match(facts: CourseFacts) -> None:
    assert check_data("1_99_new", a_lesson(), facts).report.errors == [
        'the file is called 1_99_new.json, so session_id must be "session.1_99_new"',
        "the course has no lesson called 1_99_new (see content/sessions)",
    ]


# All lessons together


def test_two_lessons_may_not_repeat_each_other(facts: CourseFacts) -> None:
    names = (NAME, "1_03_balance_sheets")
    errors = check_course({name: StepLesson.model_validate(a_lesson(name)) for name in names}, {}, facts).errors
    pair = "1_02_income_statements step 1 and 1_03_balance_sheets step 1"
    assert f"same title in {pair}: “{example_step()['title']}”" in errors
    assert f"{pair} use nearly the same everyday example (simpler)" in errors
    assert f"{pair} ask nearly the same question" in errors


def test_a_missing_lesson_and_an_unexplained_word_are_reported(facts: CourseFacts) -> None:
    course = replace(facts, lessons=(NAME, "1_03_balance_sheets"))
    words = {word: WordMeaning(also=[], say="Something plain.") for word in ("depreciation", "goodwill")}
    gaps = check_course({NAME: StepLesson.model_validate(a_lesson())}, words, course).gaps
    assert gaps[0] == "1 of the course's 2 lessons aren't in content/lessons: 1_03_balance_sheets"
    assert gaps[1].endswith("so nobody can tap them: goodwill")


def test_one_spelling_belongs_to_one_word(facts: CourseFacts) -> None:
    words = {"profit": WordMeaning(also=["Earnings"], say="What's left."), "earnings": WordMeaning(also=[], say="Pay.")}
    assert "the word “earnings”: “earnings” is already listed under “profit”" in check_course({}, words, facts).errors


# Formula Vault, Progressive Acronym Allowlist & Real-Scenario Pilot Checks (§7)


def test_progressive_acronym_and_permanently_banned_checks(facts: CourseFacts) -> None:
    # Step 1 prose strictly forbids all acronyms (including newly added EBIT, CFO, WACC, and bare tickers)
    for bad in ("EBIT", "CFO", "WACC", "COST", "FY2026", "10-K", "PP&E"):
        errs = check_data(
            NAME, with_change("steps.0.opening.0", f"The company reports {bad} each year."), facts
        ).report.errors
        assert any(bad in e or "abbreviation" in e for e in errs), (bad, errs)

    # `simpler` stays plain-English (`frozenset()`) even on step 2 where a formula introduces EBIT
    with_ebit = a_lesson()
    with_ebit["steps"][1]["formula"] = {
        "id": "formula.operating_income",
        "symbol": "EBIT",
        "plain_name": "Operating Income",
        "expression_display": "EBIT = Revenue − COGS − Operating Expenses",
        "plain_intuition": "Profit left from running the core business before debt and tax.",
        "variables": [
            {"symbol": "Revenue", "meaning": "Total sales earned during the period."},
            {"symbol": "COGS", "meaning": "Direct cost of making what was sold."},
        ],
        "when_to_use": "Use EBIT to compare operating earning power across companies.",
        "common_trap": "Do not include interest or taxes inside EBIT.",
        "concept_id": "concept.depreciation_amortization",
        "introduced_abbreviations": ["EBIT"],
        "calc_binding": {
            "finance_module": "basics",
            "finance_fn": "operating_margin",
            "canonical_expr": "revenue - cogs - opex",
            "display_fmt": "$",
        },
    }
    with_ebit["steps"][1]["simpler"] = "Think of EBIT as what the shop keeps before paying the bank."
    errs_simpler = check_data(NAME, with_ebit, facts).report.errors
    assert any("EBIT" in e for e in errs_simpler), errs_simpler

    # Unexpanded new abbreviation in opening[-1] is rejected
    unexpanded = a_lesson()
    unexpanded["steps"][1]["formula"] = with_ebit["steps"][1]["formula"]
    unexpanded["steps"][1]["opening"][-1] = "Here EBIT tracks profit from running the core shop."
    errs_unexp = check_data(NAME, unexpanded, facts).report.errors
    assert any("without expanding it" in e for e in errs_unexp), errs_unexp

    # Step 1 collapsed StepFormula.plain_intuition forbids abbreviations
    collapsed_bad = a_lesson()
    collapsed_bad["steps"][0]["formula"] = {
        **with_ebit["steps"][1]["formula"],
        "reveal_mode": "collapsed_until_answered",
        "plain_intuition": "EBIT measures core operating profit before debt.",
    }
    errs_collapsed = check_data(NAME, collapsed_bad, facts).report.errors
    assert any("EBIT" in e for e in errs_collapsed), errs_collapsed


def test_real_scenario_rules_and_pilot_coverage(facts: CourseFacts) -> None:
    from core.lesson_checks.formulas import PILOT_V4_SLUGS

    total_q, real_q = 0, 0
    for slug in sorted(PILOT_V4_SLUGS):
        lesson = load_lesson_file(DEFAULT_LESSONS_DIR / f"{slug}.json")
        count = sum(1 for q in lesson.test if q.scenario is not None)
        assert count >= 3, f"{slug} has only {count}/5 real-company scenarios"
        total_q += len(lesson.test)
        real_q += count
    assert (real_q, total_q) == (41, 65)

    # Banned legacy company and >3 numbers in a real-scenario prompt are rejected
    bad_company = a_lesson()
    bad_company["test"][0]["prompt"] = "Navistar reported negative equity in 2019. What does that mean?"
    bad_company["test"][0]["scenario"] = {
        "company_name": "Navistar",
        "fiscal_period": "2019",
        "dataset": "damodaran_slides",
    }
    assert any("Navistar" in e for e in check_data(NAME, bad_company, facts).report.errors)

    too_many_nums = a_lesson()
    too_many_nums["test"][0]["prompt"] = (
        "Costco had $100 billion sales, $80 billion cost, $10 billion expenses, and $5 billion profit."
    )
    too_many_nums["test"][0]["scenario"] = {
        "company_name": "Costco",
        "ticker": "COST",
        "fiscal_period": "2025",
        "dataset": "core8_10k",
    }
    assert any("numbers" in e for e in check_data(NAME, too_many_nums, facts).report.errors)


def test_pilot_formula_catalog_and_wacc_invariants() -> None:
    from core.formulas import WACC_FORMULA_ID, load_formula_catalog, validate_catalog_entry
    from core.lessons import load_lesson_library
    from core.scene.state import describe_scene

    catalog = load_formula_catalog()
    assert len(catalog) == 19
    library = load_lesson_library()
    by_fid = {s.formula.id: s.formula for lesson in library.lessons.values() for s in lesson.steps if s.formula}
    assert set(by_fid) == set(catalog)
    for fid, entry in catalog.items():
        assert validate_catalog_entry(entry, formula=by_fid[fid]) == [], fid

    wacc = catalog[WACC_FORMULA_ID]
    assert len(wacc.trap_prompts) == 3
    assert {t.misconception_tag for t in wacc.trap_prompts} == {
        "wacc_trap_book_weights",
        "wacc_trap_tax_shield",
        "wacc_trap_effective_tax",
    }
    assert wacc.parsons_prompts[0].tiles == [
        "Market E/(D+E)",
        "Market D/(D+E)",
        "Kd × (1 − t)",
        "Pre-Tax Kd",
        "Book E/(D+E)",
    ]
    assert all(len(tile) <= 14 for tile in wacc.parsons_prompts[0].tiles)
    dis_scene = wacc.transfer_widgets[0].scene
    assert "7.81%" in describe_scene(dis_scene, {"t": 0.361})
    assert "7.87%" in describe_scene(dis_scene, {"t": 0.211})


def test_invalid_calc_binding_and_step_sync_are_caught(facts: CourseFacts) -> None:
    bad = a_lesson()
    bad["steps"][1]["formula"] = {
        "id": "formula.bad_sync",
        "symbol": "TEST",
        "plain_name": "Broken Sync",
        "expression_display": "TEST = A / B",
        "plain_intuition": "Checks that bad finance functions and formulas are caught.",
        "variables": [{"symbol": "A", "meaning": "Numerator value."}],
        "when_to_use": "Only in unit tests.",
        "common_trap": "Do not point at a missing module.",
        "concept_id": "concept.depreciation_amortization",
        "calc_binding": {
            "finance_module": "basics",
            "finance_fn": "nonexistent_fn",
            "canonical_expr": "a / b",
            "display_fmt": "$",
            "step_sync": {"expr": "10 / unknown_var", "fmt": "$", "label": "Broken"},
        },
    }
    errs = check_data(NAME, bad, facts).report.errors
    assert any("missing callable" in e for e in errs), errs
    assert any("step_sync failed" in e for e in errs), errs
