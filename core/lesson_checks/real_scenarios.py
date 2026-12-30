"""Real-company Short Test scenario checks (PILOT_V4_LESSONS >= 60%, Law 5 <= 3 numbers, legacy company banlist)."""

from __future__ import annotations

import re

from core.company_data import get_core8_snapshot, load_damodaran_statements
from core.domain.steps import RealScenarioRef, StepLesson
from core.lesson_checks.formulas import PILOT_V4_LESSONS
from core.lesson_checks.report import Notes, Report
from core.lesson_checks.wording import PERMANENTLY_BANNED_ABBREVIATIONS, numbers

BANNED_LEGACY_COMPANIES: frozenset[str] = frozenset(
    {"Navistar", "Bed Bath & Beyond", "Sears", "Blockbuster", "Enron", "WorldCom", "Lehman Brothers"}
)
MIN_REAL_SCENARIO_COUNT = 3
MIN_REAL_SCENARIO_SHARE = 0.60
MAX_PROMPT_NUMBERS = 3

_BANNED_CO_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(name) for name in sorted(BANNED_LEGACY_COMPANIES, key=len, reverse=True)) + r")\b",
    re.IGNORECASE,
)
_BANNED_ABBREV_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(tok) for tok in sorted(PERMANENTLY_BANNED_ABBREVIATIONS)) + r"|FY\d*)\b"
)


def _check_scenario_ref(ref: RealScenarioRef, notes: Notes) -> None:
    if match := _BANNED_CO_RE.search(ref.company_name):
        notes.error(f"scenario references banned legacy company “{match.group()}”")
    if ref.dataset == "core8_10k":
        if not ref.ticker:
            notes.error(f"core8_10k scenario for {ref.company_name!r} must include a Core-8 ticker")
            return
        try:
            get_core8_snapshot(ref.ticker)
        except KeyError:
            notes.error(f"core8_10k scenario ticker {ref.ticker!r} is not in the Core-8 dataset")
    elif ref.dataset == "damodaran_statements":
        companies = load_damodaran_statements()
        known_tickers = {c.ticker.upper() for c in companies}
        known_names = {c.name.lower() for c in companies}
        matched = (ref.ticker is not None and ref.ticker.upper() in known_tickers) or (
            ref.company_name.lower() in known_names or any(ref.company_name.lower() in name for name in known_names)
        )
        if not matched:
            notes.error(f"damodaran_statements scenario {ref.company_name!r} ({ref.ticker!r}) not in real_statements")


def check_real_scenarios(lesson: StepLesson, report: Report, *, require_pilot_coverage: bool = True) -> None:
    """Enforce real-company Short Test provenance, legacy company banlist, and Law 5 number ceiling."""
    is_pilot = lesson.session_id in PILOT_V4_LESSONS
    scenario_count = 0
    for idx, question in enumerate(lesson.test, start=1):
        notes = report.about(f"test {idx}")
        texts = [question.prompt, *(c.text for c in question.choices), *(c.reply for c in question.choices)]
        enforce_item = is_pilot or question.scenario is not None
        if enforce_item:
            for text in texts:
                if match := _BANNED_CO_RE.search(text):
                    notes.error(f"banned legacy company “{match.group()}” in short test")
                if match := _BANNED_ABBREV_RE.search(text):
                    notes.error(f"permanently banned abbreviation “{match.group()}” in short test")
        if question.scenario is not None:
            scenario_count += 1
            _check_scenario_ref(question.scenario, notes)
            found_nums = numbers(question.prompt)
            if len(found_nums) > MAX_PROMPT_NUMBERS:
                notes.error(
                    f"real-scenario prompt has {len(found_nums)} numbers (max {MAX_PROMPT_NUMBERS}): "
                    f"{', '.join(found_nums)}"
                )
    if is_pilot and require_pilot_coverage and lesson.test:
        share = scenario_count / len(lesson.test)
        if scenario_count < MIN_REAL_SCENARIO_COUNT or share < MIN_REAL_SCENARIO_SHARE:
            report.errors.append(
                f"pilot lesson {lesson.session_id} has {scenario_count}/{len(lesson.test)} real-company short-test "
                f"questions (need >= {MIN_REAL_SCENARIO_COUNT} and >= {MIN_REAL_SCENARIO_SHARE:.0%})"
            )
