"""The practice labs' pages: every amount is the filed one, the sums on a page hold, and what is said about them is true."""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from core.domain.scene_cards import Scene
from core.domain.steps import StepQuestion
from core.lesson_checks import load_course_facts
from core.scene.expr import Value
from core.scene.state import reader, scene_scope, scene_takeaway, task_done
from labs.builder import LAB_IDS, build_practice
from labs.errors import UnknownLabError
from labs.figures import card_of, figures_of, fill, read_words
from labs.library import get_company, list_all_companies, verify_company_lab1_2
from scripts.publish_labs import check_practice, every_practice, find_changes, render_lab_files

ROOT = Path(__file__).resolve().parents[1]
CASH, LEND = LAB_IDS
TICKERS = [company.ticker for company in list_all_companies()]
MILLIONS = 1e6
TENTH = 1e8  # of a billion, the last digit a page shows
for_every_company = pytest.mark.parametrize("ticker", TICKERS)


def _amounts(scene: Scene, **at: Value | bool) -> Callable[[str], float]:
    """What the formulas in a picture come to, with its controls set like this."""
    value_of = reader(scene_scope(scene, at))
    return lambda formula: float(value_of(formula))  # type: ignore[arg-type]


def _right(question: StepQuestion) -> str:
    return next(choice.text for choice in question.choices if choice.correct)


def _texts(piece: Any, path: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(piece, str):
        yield path, piece
    for key, value in piece.items() if isinstance(piece, dict) else enumerate(piece) if isinstance(piece, list) else ():
        yield from _texts(value, f"{path}/{key}")


def _tower(scene: Scene, which: int, **at: Value | bool) -> float:
    """How tall a tower is."""
    assert scene.view.kind == "towers"
    amount = _amounts(scene, **at)
    return sum(amount(part.value) for part in scene.view.towers[which].parts)


# --- The files ----------------------------------------------------------------------------------------------------


def test_every_lab_follows_the_lesson_rules_and_the_website_has_the_latest() -> None:
    practices, facts = every_practice(), load_course_facts()
    assert {(p.lab_id, p.ticker) for p in practices} == {(lab, ticker) for lab in LAB_IDS for ticker in TICKERS}
    broken = {(p.lab_id, p.ticker): errors for p in practices if (errors := check_practice(p, facts).errors)}
    assert broken == {}
    assert find_changes(ROOT, render_lab_files(practices)) == {}


def test_every_company_has_a_picture_the_website_can_draw() -> None:
    companies = json.loads((ROOT / "content/labs/companies.json").read_text(encoding="utf-8"))
    assert {company["icon"] for company in companies} <= load_course_facts().icons


def test_the_website_never_gets_the_tutors_notes() -> None:
    files = render_lab_files(every_practice())
    assert len(files) == len(LAB_IDS) * len(TICKERS) + 1
    for name, text in files.items():
        for step in json.loads(text).get("steps", []):
            assert "notes" not in step, name


@for_every_company
@pytest.mark.parametrize("lab_id", LAB_IDS)
def test_it_says_which_lines_to_look_for_in_the_report(lab_id: str, ticker: str) -> None:
    lines = build_practice(lab_id, ticker).find_it
    assert len({line.says for line in lines}) == len(lines)
    assert not re.search(r"[{}]|\$0\b", " ".join(line.means for line in lines))
    if lab_id == LEND:
        # Nobody should go looking for loans a company doesn't have.
        assert ("Long-term debt" in {line.says for line in lines}) == bool(figures_of(ticker)["loans"])


def test_a_lab_or_company_we_dont_have_is_refused() -> None:
    for lab_id, ticker in (("lab.9_9", "COST"), (CASH, "KO")):
        with pytest.raises(UnknownLabError):
            build_practice(lab_id, ticker)


def test_a_decision_saved_by_the_first_version_still_has_its_words() -> None:
    """These are in the database. Take one away and someone's finished lab has nothing to show."""
    saved_before = {
        CASH: [{"Cash-Backed", "Mixed — Watch Closely", "Cash Mirage"}],
        LEND: [{"Safe Cushion", "Watch Leverage", "Fragile Credit"}, {"Watchlist", "Dig Deeper", "Pass"}],
    }
    for practice in every_practice():
        offered = [{call.value for call in question.calls} for question in practice.decision.questions]
        assert offered == saved_before[practice.lab_id], practice.ticker


def test_no_real_amount_is_typed_into_the_words() -> None:
    """Figures come from the filings. Words may only say $1, $10 and $100, as in "on every $100"."""
    for name in ("follow_the_cash", "lend_or_own"):
        for path, text in _texts(read_words(name)["companies"]):
            typed = re.sub(r"\{[^{}]*\}", "", text)
            assert set(re.findall(r"\$[\d,.]*\d", typed)) <= {"$1", "$10", "$100"}, (name, path)
            assert not re.search(r"\d\s*(million|billion|trillion)", typed), (name, path)


# --- The first lab: is this profit real? --------------------------------------------------------------------------


@for_every_company
def test_three_pages_show_the_filed_figures_and_each_adds_up(ticker: str) -> None:
    company, scene = get_company(ticker), build_practice(CASH, ticker).steps[0].scene
    inc, sheet, cash = company.latest_income_statement, company.latest_balance_sheet, company.latest_cash_flow
    filed = {
        "earned": (inc.revenue, inc.revenue - inc.net_income_consolidated, inc.net_income_consolidated),
        "owns": (sheet.total_assets, sheet.total_liabilities, sheet.book_equity),
        "cash": (cash.operating_cash_flow, cash.capex, cash.free_cash_flow),
    }
    assert scene.view.kind == "receipt"
    for page, expected in filed.items():
        amount = _amounts(scene, page=page)
        top, taken, left = (amount(line.value or "0") for line in scene.view.lines)
        assert (top, left) == pytest.approx((expected[0] * MILLIONS, expected[2] * MILLIONS))
        # The middle line may be nudged by less than a tenth of a billion, so the sum holds the way it's printed.
        assert taken == pytest.approx(expected[1] * MILLIONS, abs=TENTH)
        if page != "cash":
            assert round(top / TENTH) - round(taken / TENTH) == round(left / TENTH)


@for_every_company
def test_the_first_answer_is_the_cash_and_says_which_way_it_differs(ticker: str) -> None:
    company = get_company(ticker)
    more = company.latest_cash_flow.operating_cash_flow > company.latest_income_statement.net_income_consolidated
    written = read_words("follow_the_cash")["find"]["answers"]["cash_in"]["more" if more else "less"]["text"]
    assert _right(build_practice(CASH, ticker).steps[0].question) == fill(written, figures_of(ticker))


@for_every_company
def test_the_reasons_lead_from_the_filed_profit_to_the_filed_cash(ticker: str) -> None:
    company, scene = get_company(ticker), build_practice(CASH, ticker).steps[1].scene
    inc, cash = company.latest_income_statement, company.latest_cash_flow
    assert scene.view.kind == "bridge"
    reasons = len(scene.view.moves)
    at_the_start, at_the_end = _amounts(scene, n=0), _amounts(scene, n=reasons)
    moves = [at_the_end(move.value) for move in scene.view.moves]

    assert [at_the_start(move.value) for move in scene.view.moves] == [0] * reasons
    assert at_the_start(scene.view.start.value) == inc.net_income_consolidated * MILLIONS
    assert at_the_end(scene.view.start.value) + sum(moves) == pytest.approx(cash.operating_cash_flow * MILLIONS)
    assert task_done(scene, scene_scope(scene, {"n": reasons}))
    filed = {cash.depreciation_amortization, cash.stock_based_compensation, -inc.non_cash_investment_gains}
    assert {move / MILLIONS for move in moves[:-1]} <= filed  # the last one is whatever these leave to explain


@for_every_company
def test_what_the_owners_really_got_is_a_stop_on_the_slider(ticker: str) -> None:
    cash, step = get_company(ticker).latest_cash_flow, build_practice(CASH, ticker).steps[2]
    paid, left = (cash.dividends_paid + cash.buybacks) * MILLIONS, cash.free_cash_flow * MILLIONS
    slider = step.scene.controls[0]
    assert slider.type == "slider" and slider.stops is not None
    done = [stop for stop in slider.stops if task_done(step.scene, scene_scope(step.scene, {"pay": stop}))]
    assert done == pytest.approx([paid])
    assert slider.stops == sorted(slider.stops) and slider.stops[-1] > max(paid, left)  # past what was left, too
    assert _tower(step.scene, 0, pay=paid) == pytest.approx(cash.operating_cash_flow * MILLIONS)
    assert _tower(step.scene, 1, pay=paid) == pytest.approx(paid)

    answer = "no" if paid > left else "close" if paid > 0.9 * left else "yes"
    assert _right(step.question) == read_words("follow_the_cash")["use"]["choices"][answer]


# --- The second lab: lend, or own? --------------------------------------------------------------------------------


@for_every_company
def test_signed_rent_is_added_to_what_it_owes_once(ticker: str) -> None:
    company, scene = get_company(ticker), build_practice(LEND, ticker).steps[0].scene
    sheet = company.latest_balance_sheet
    assert _tower(scene, 0, count=False) == pytest.approx(sheet.headline_debt * MILLIONS)
    assert _tower(scene, 0, count=True) == pytest.approx(sheet.full_economic_debt * MILLIONS)
    assert _tower(scene, 1) == pytest.approx(sheet.cash_and_st_investments * MILLIONS)
    assert _tower(scene, 2) == pytest.approx(company.latest_cash_flow.free_cash_flow * MILLIONS)


@for_every_company
def test_a_bad_year_agrees_with_the_checked_sums(ticker: str) -> None:
    company, scene = get_company(ticker), build_practice(LEND, ticker).steps[1].scene
    interest = company.latest_income_statement.gross_interest_expense

    def left_over(drop: float) -> float:
        return (_tower(scene, 0, drop=drop) - _tower(scene, 1, drop=drop)) / MILLIONS + interest

    checked = verify_company_lab1_2(company, shock_pct=-20.0)
    assert left_over(0) == pytest.approx(company.latest_income_statement.ebit, abs=1)
    assert left_over(0.2) == pytest.approx(checked.stressed_ebit, abs=1)
    slider = scene.controls[0]
    assert slider.type == "slider"
    drops = [slider.min + slider.step * n for n in range(round((slider.max - slider.min) / slider.step) + 1)]
    short = [drop for drop in drops if task_done(scene, scene_scope(scene, {"drop": drop}))]
    limit = figures_of(ticker)["limit"]
    assert isinstance(limit, float)
    assert short == [drop for drop in drops if drop > limit]
    assert 0 < len(short) < len(drops)  # it can be found, and it isn't where the learner starts


@for_every_company
def test_the_five_companies_are_compared_by_their_own_figures(ticker: str) -> None:
    scene = build_practice(LEND, ticker).steps[2].scene
    ticker_of = {card_of(other)["name"]: other for other in TICKERS}
    assert scene.view.kind == "bars"
    names = [bar.label for bar in scene.view.items]
    assert len(set(names)) == 5 and names[0] == card_of(ticker)["name"]
    screens = [verify_company_lab1_2(ticker_of[name]) for name in names]
    for by, expected in (
        ("keeps", [screen.operating_margin_pct for screen in screens]),
        ("makes", [screen.basis_b_roic_after_tax_pct for screen in screens]),
    ):
        amount = _amounts(scene, by=by)
        shown = [amount(bar.value) for bar in scene.view.items]
        assert shown == pytest.approx(expected)
        said = scene_takeaway(scene, scene_scope(scene, {"by": by}))
        for claim, true_for in (("most of the five", max(shown)), ("least of the five", min(shown))):
            assert (claim in said) <= (shown[0] == true_for), (ticker, by, said)
