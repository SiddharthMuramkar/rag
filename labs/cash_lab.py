"""The first lab, "Follow the cash": find the cash behind a real profit, see why they differ, and where the cash went."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.scene import BridgeMove, BridgeView, Part, Tower, TowersView
from core.domain.scene_cards import CompareCard, ReceiptLine, ReceiptView, Scene, SceneTask
from core.domain.scene_controls import PickControl, PickOption, SayRule, SliderControl
from core.domain.steps import LessonStep, StepChoice, StepQuestion
from core.scene.expr import Value
from labs.figures import figures_of, fill, last_day_of, read_words, year_of
from labs.library import list_all_companies
from labs.library_models import Core8CompanyEntry
from labs.parts import (
    as_printed,
    by_page,
    decision_question,
    dollars,
    named,
    notes,
    number,
    pay_slider,
    question,
    recap,
    report_lines,
    turned,
)
from labs.practice import Decision, Idea, Practice

LAB_ID = "lab.1_1"


def build_cash_lab(company: Core8CompanyEntry) -> Practice:
    """Put the lab together from one company's figures and words."""
    known = figures_of(company.ticker)
    written = read_words("follow_the_cash")
    words = fill({**written, "companies": written["companies"][company.ticker]}, known)
    own = words["companies"]
    return Practice(
        lab_id=LAB_ID,
        ticker=company.ticker,
        company=str(known["name"]),
        year=year_of(company),
        report_url=company.filing.edgar_url,
        steps=[
            _find(company, known, words["find"]),
            _why(company, known, words["why"], own["why"]),
            _use(company, known, words["use"], own["use"]),
        ],
        decision=_decide(known, words["decide"], own["decide"]),
        can_do=words["can_do"],
        find_it=report_lines(known, words["find_it"]),
    )


def _find(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any) -> LessonStep:
    """Three pages of the report. Each one is a sum: one thing, minus another, leaves a third."""
    year = year_of(company).removeprefix("the ")
    pages = {"earned": "What it earned", "owns": "What it owns", "cash": "Where cash moved"}
    headings = {
        "earned": f"Income statement, {year}",
        "owns": f"Balance sheet, {last_day_of(company)}",
        "cash": f"Cash flow statement, {year}",
    }

    # Nobody quotes these two, so they're worked out from the amounts beside them, as printed. Then the page adds up.
    shown = {
        **known,
        "costs": as_printed(known, "sales") - as_printed(known, "profit"),
        "debts": as_printed(known, "assets") - as_printed(known, "equity"),
    }

    def line(role: Any, labels: tuple[str, str, str], figures: tuple[str, str, str]) -> ReceiptLine:
        amounts = ",".join(f'"{page}",{number(shown[name])}' for page, name in zip(pages, figures, strict=True))
        words_on_line = dict(zip(pages, labels, strict=True))
        return ReceiptLine(label=by_page("page", words_on_line), value=f"pick(page,{amounts})", role=role)

    scene = Scene(
        title=f"Three pages from {known['name']}'s yearly report",
        controls=[
            PickControl(
                id="page",
                label="Which page?",
                options=[PickOption(value=page, label=label) for page, label in pages.items()],
                start="earned",
            )
        ],
        view=ReceiptView(
            heading=by_page("page", headings),
            fmt="$b" if min(dollars(shown, name) for name in _ON_THE_PAGES) >= 1e9 else "$big",
            lines=[
                line("plus", ("What it sold", "What it owns", "Cash that came in"), ("sales", "assets", "cash_in")),
                line("minus", ("Costs and tax", "What it owes", "Spent on equipment"), ("costs", "debts", "equipment")),
                line("total", ("Profit", "Its owners' part", "Cash left over"), ("profit", "equity", "left")),
            ],
        ),
        say=[
            SayRule(when='page=="earned"', text=words["says"]["earned"]),
            SayRule(when='page=="owns"', text=words["says"]["owns"]),
            SayRule(text=words["says"]["cash"]),
        ],
        task=SceneTask(text="Turn to the page that shows its cash moving.", done='page=="cash"'),
    )
    answers = words["answers"]
    right = answers["cash_in"][_direction(known)]
    choices = [
        StepChoice(text=right["text"], reply=right["reply"], correct=True),
        StepChoice(**answers["profit"]),
        StepChoice(**answers["left"]),
    ]
    place = 2 - [c.ticker for c in list_all_companies()].index(company.ticker) % 3
    return LessonStep(
        step=1,
        title=words["title"],
        concept_ids=["concept.cash_flow_statement", "concept.three_statement_links"],
        opening=words["opening"],
        simpler=words["simpler"],
        scene=scene,
        question=StepQuestion(prompt=words["question"], choices=turned(choices, place)),
        goal=words["goal"],
        notes=notes(
            company,
            LAB_ID,
            {name: known[key] for name, key in _FOUND.items()},
            "Costs and tax is sales minus profit, so any gains on investments are already in it.",
        ),
    )


_ON_THE_PAGES = ("sales", "costs", "profit", "assets", "debts", "equity", "cash_in", "equipment", "left")

_FOUND = {
    "sales": "sales",
    "profit": "profit",
    "cash from operations": "cash_in",
    "equipment": "equipment",
    "cash left": "left",
    "assets": "assets",
    "liabilities": "debts",
    "owners' equity": "equity",
}


def _why(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any, own: Any) -> LessonStep:
    """The walk from profit to cash, one reason at a time."""
    reasons = own["reasons"]
    amounts = _reason_amounts(known, [reason["figure"] for reason in reasons])
    said = fill([reason.get("say", words.get(reason["figure"])) for reason in reasons], {**known, "rest": amounts[-1]})
    last = len(reasons)
    scene = Scene(
        title=f"From {known['name']}'s profit to its cash",
        controls=[SliderControl(id="n", label="Reasons added", min=0, max=last, step=1, start=0)],
        view=BridgeView(
            start=BridgeMove(label="Profit", value=number(known["profit"])),
            moves=[
                BridgeMove(label=reason["label"], value=f"if(n>={i},{number(amount)},0)")
                for i, (reason, amount) in enumerate(zip(reasons, amounts, strict=True), start=1)
            ],
            end_label="Adds up to",
            fmt="$big",
        ),
        say=[
            SayRule(when="n==0", text=words["start"]),
            *(SayRule(when=f"n=={i}", text=text) for i, text in enumerate(said[:-1], start=1)),
            SayRule(text=said[-1]),
        ],
        task=SceneTask(
            text=fill("Add the reasons until you reach the cash, {cash_in|$big}.", known), done=f"n=={last}"
        ),
    )
    listed = {reason["label"].lower(): amount for reason, amount in zip(reasons, amounts, strict=True)}
    return LessonStep(
        step=2,
        title=words[_direction(known)],
        concept_ids=["concept.accrual_vs_cash", "concept.depreciation_amortization", "concept.working_capital"],
        opening=own["opening"],
        simpler=words["simpler"],
        scene=scene,
        question=question(own["question"], own["choices"]),
        goal=words["goal"],
        notes=notes(
            company,
            LAB_ID,
            {"profit": known["profit"], **listed, "cash from operations": known["cash_in"]},
            "The last reason is whatever the others leave: bills, stock, taxes put off and small items.",
        ),
    )


def _reason_amounts(known: Mapping[str, Value], figures: list[str]) -> list[float]:
    """How much each reason adds. Gains on paper come off, and the last reason is whatever is left to explain."""
    amounts = [-dollars(known, name) if name == "gains" else dollars(known, name) for name in figures[:-1]]
    return [*amounts, dollars(known, "cash_in") - dollars(known, "profit") - sum(amounts)]


def _use(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any, own: Any) -> LessonStep:
    """What the cash was spent on, and how much could go to the owners."""
    left, paid = dollars(known, "left"), dollars(known, "paid")
    scene = Scene(
        title=f"What {known['name']} did with its cash",
        controls=[pay_slider(left, paid)],
        values=named(known, "equipment", "left"),
        view=TowersView(
            towers=[
                Tower(
                    label="Cash that came in",
                    parts=[
                        Part(label=own["spent_on"], value="equipment", tone="slate"),
                        Part(label="Left over", value="left", tone="green"),
                    ],
                ),
                Tower(
                    label="Paid to its owners",
                    parts=[
                        Part(label="From what was left", value="min(pay,left)", tone="blue"),
                        Part(label="From savings or loans", value="max(pay-left,0)", tone="red"),
                    ],
                ),
            ],
            fmt="$big",
        ),
        say=[
            SayRule(when=f"pay=={number(paid)}", text=own["really"]),
            SayRule(when="pay>left", text=words["says"]["over"]),
            SayRule(when="pay==0", text=words["says"]["none"]),
            SayRule(text=words["says"]["fits"]),
        ],
        task=SceneTask(text=fill("Slide to what {name} really paid, {paid|$big}.", known), done=f"pay=={number(paid)}"),
    )
    choices = [
        {"text": text, "reply": own["replies"][key], "right": key == own["right"]}
        for key, text in words["choices"].items()
    ]
    listed = {
        "cash from operations": "cash_in",
        "equipment": "equipment",
        "cash left": "left",
        "paid to owners": "paid",
    }
    split = company.latest_cash_flow
    return LessonStep(
        step=3,
        title=words["title"],
        concept_ids=["concept.capex_and_reinvestment", "concept.cash_flow_statement"],
        opening=[own["opening"], words["opening"]],
        simpler=words["simpler"],
        scene=scene,
        question=question(words["question"], choices),
        goal=words["goal"],
        notes=notes(
            company,
            LAB_ID,
            {
                **{name: known[key] for name, key in listed.items()},
                "of that dividends": split.dividends_paid * 1e6,
                "and shares bought back": split.buybacks * 1e6,
            },
            "Cash left is the cash from operations minus equipment. Loans taken or repaid are not in it.",
        ),
    )


def _decide(known: Mapping[str, Value], words: Any, own: Any) -> Decision:
    ideas = words["ideas"]
    chosen = [
        ideas["less_cash" if _direction(known) == "more" else "bigger_gap"],
        ideas["slow_payers"],
        ideas["overpays" if dollars(known, "short") <= 0 else "keeps_overpaying"],
    ]
    cards = [
        CompareCard(title="Profit", big="{profit|$big}", lines=["What it says it earned"], tone="slate", icon="chart"),
        CompareCard(
            title="Cash that came in",
            big="{cash_in|$big}",
            lines=["{per_dollar|$2} for every $1 of profit"],
            icon="cash",
        ),
        CompareCard(
            title="Cash left over",
            big="{left|$big}",
            lines=["It paid its owners {paid|$big}"],
            tone="green",
            icon="people",
        ),
    ]
    return Decision(
        title=words["title"],
        intro=words["intro"],
        recap=recap(known, words["found"], cards),
        questions=[decision_question(words["prompt"], words["calls"], own, words["openers"], words["then"])],
        ideas=[Idea(**idea) for idea in chosen],
        away=words["away"],
    )


def _direction(known: Mapping[str, Value]) -> str:
    return "more" if dollars(known, "cash_in") > dollars(known, "profit") else "less"
