"""The second lab, "Lend or own": what a company owes, how bad a year it could take, and what it makes on its money."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.scene import Bar, BarsView, Part, Tower, TowersView
from core.domain.scene_cards import CompareCard, Scene, SceneTask
from core.domain.scene_controls import PickControl, PickOption, SayRule, SceneValue, SliderControl, SwitchControl
from core.domain.steps import LessonStep
from core.scene.expr import Value
from labs.figures import card_of, figures_of, fill, read_words, year_of
from labs.library_models import Core8CompanyEntry
from labs.parts import decision_question, dollars, named, notes, number, question, recap, report_lines
from labs.practice import Decision, Idea, Practice

LAB_ID = "lab.1_2"
COMPARED = 5
_OFTEN_COMPARED = ("COST", "MSFT", "PG", "DAL", "XOM")


def build_lend_lab(company: Core8CompanyEntry) -> Practice:
    """Put the lab together from one company's figures and words."""
    known = figures_of(company.ticker)
    written = read_words("lend_or_own")
    words = fill({**written, "companies": written["companies"][company.ticker]}, known)
    own = words["companies"]
    return Practice(
        lab_id=LAB_ID,
        ticker=company.ticker,
        company=str(known["name"]),
        year=year_of(company),
        report_url=company.filing.edgar_url,
        steps=[
            _owes(company, known, words["owes"], own["owes"]),
            _bad_year(company, known, words["bad_year"], own["bad_year"]),
            _makes(company, known, words["makes"], own["makes"]),
        ],
        decision=_decide(known, words["decide"], own),
        can_do=words["can_do"],
        find_it=report_lines(known, words["find_it"]),
    )


def _owes(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any, own: Any) -> LessonStep:
    """Loans and signed rent, next to what there is to pay them with."""
    scene = Scene(
        title=f"What {known['name']} owes, and what it has",
        controls=[SwitchControl(id="count", label="Count the rent it has signed for")],
        values=named(known, "loans", "rent", "bank", "left"),
        view=TowersView(
            towers=[
                Tower(
                    label="What it owes",
                    parts=[
                        Part(label="Loans", value="loans", tone="amber"),
                        Part(label="Rent it has signed for", value="if(count,rent,0)", tone="violet"),
                    ],
                ),
                Tower(label="In the bank", parts=[Part(label="Cash", value="bank", tone="blue")]),
                Tower(label="Left over each year", parts=[Part(label="Spare cash", value="left", tone="green")]),
            ],
            fmt="$big",
        ),
        say=[
            SayRule(when="count", text=own["with_rent"]),
            SayRule(text=words["loans_only"] if dollars(known, "loans") else words["no_loans"]),
        ],
        task=SceneTask(text="Count the rent. How much does it owe now?", done="count"),
    )
    listed = {
        "loans": "loans",
        "signed rent": "rent",
        "owed in all": "owes",
        "cash and short-term savings": "bank",
        "cash left over in the year": "left",
        "rent signed for and not begun": "not_begun",
    }
    return LessonStep(
        step=1,
        title=words["title"],
        concept_ids=["concept.debt_vs_equity", "concept.rd_and_lease_capitalization"],
        opening=own["opening"],
        simpler=words["simpler"],
        scene=scene,
        question=question(words["question"], own["choices"]),
        goal=words["goal"],
        notes=notes(
            company,
            LAB_ID,
            {name: known[key] for name, key in listed.items()},
            "Signed rent is what the report counts as lease debt today. Rent not begun is not in the picture. "
            "Time to pay back is what it owes divided by the cash left over in one year.",
        ),
    )


def _bad_year(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any, own: Any) -> LessonStep:
    """Sales fall. One kind of cost shrinks with them and the other stays."""
    interest = [Part(label="Interest", value="interest", tone="amber")] if dollars(known, "interest") else []
    scene = Scene(
        title=f"{known['name']} in a bad year",
        controls=[SliderControl(id="drop", label="Sales fall by", min=0, max=0.9, step=0.05, start=0, fmt="%")],
        values=[
            *named(known, "sales", "shrinking", "staying", "interest"),
            SceneValue(id="over", formula="(sales-shrinking)*(1-drop)-staying-interest"),
        ],
        view=TowersView(
            towers=[
                Tower(label="Money from customers", parts=[Part(label="Sales", value="sales*(1-drop)", tone="green")]),
                Tower(
                    label="What it has to pay",
                    parts=[
                        Part(label="Costs that shrink", value="shrinking*(1-drop)", tone="slate"),
                        Part(label="Costs that stay", value="staying", tone="red"),
                        *interest,
                    ],
                ),
            ],
            fmt="$big",
        ),
        say=[
            SayRule(when="drop==0", text=words["says"]["usual"]),
            SayRule(when="over<0", text=words["says"]["short"]),
            SayRule(text=words["says"]["still"]),
        ],
        task=SceneTask(text="Find a fall in sales that leaves it short.", done="over<0"),
    )
    listed = {
        "sales": "sales",
        "costs that shrink with sales": "shrinking",
        "costs that stay": "staying",
        "interest": "interest",
        "left in a normal year, before tax": "usual",
    }
    return LessonStep(
        step=2,
        title=words["title"],
        concept_ids=["concept.accounting_ratios", "concept.operating_income_ebit"],
        opening=[own["opening"], words["opening"]],
        simpler=words["simpler"],
        scene=scene,
        question=question(own["question"], own["choices"]),
        goal=words["goal"],
        notes=notes(
            company,
            LAB_ID,
            {name: known[key] for name, key in listed.items()},
            f"The split is our assumption: {company.revenue_shock_split.methodology_note} "
            f"It runs short when sales fall by {dollars(known, 'limit'):.1%}.",
        ),
    )


def _makes(company: Core8CompanyEntry, known: Mapping[str, Value], words: Any, own: Any) -> LessonStep:
    """Kept from $100 of sales against made on $100 put in, next to companies people know."""
    others = [ticker for ticker in _OFTEN_COMPARED if ticker != company.ticker][: COMPARED - 1]
    scene = Scene(
        title=f"{known['name']} next to four others",
        controls=[
            PickControl(
                id="by",
                label="What are you comparing?",
                options=[
                    PickOption(value="keeps", label="Kept of $100 sold"),
                    PickOption(value="makes", label="Made on $100 put in"),
                ],
                start="keeps",
            )
        ],
        view=BarsView(
            items=[
                Bar(
                    label=card_of(ticker)["name"],
                    value=f'pick(by,"keeps",{number(known[f"{ticker}_keeps"])},"makes",{number(known[f"{ticker}_makes"])})',
                    tone="blue" if ticker == company.ticker else "slate",
                )
                for ticker in [company.ticker, *others]
            ],
            fmt="$",
        ),
        say=[SayRule(when='by=="keeps"', text=own["says"]["keeps"]), SayRule(text=own["says"]["makes"])],
        task=SceneTask(text="Switch to what it makes on every $100 put in.", done='by=="makes"'),
    )
    returns = {
        "Kept of every $100 sold, before interest and tax": "keeps",
        "made in a year on every $100 put in, after tax and with signed rent counted": "makes",
        "the same without the rent": "makes_no_rent",
        "the same with years of research counted": "makes_research",
        "sales for every $1 put in": "round",
    }
    told = "; ".join(f"{name} {dollars(known, key):.2f}" for name, key in returns.items() if key in known)
    return LessonStep(
        step=3,
        title=words["title"],
        concept_ids=["concept.roe_and_roic", "concept.accounting_ratios"],
        opening=[words["opening"], own["opening"]],
        simpler=words["simpler"],
        scene=scene,
        question=question(own["question"], own["choices"]),
        goal=words["goal"],
        notes=notes(company, LAB_ID, {"sales": known["sales"]}, f"By our sums: {told}."),
    )


def _decide(known: Mapping[str, Value], words: Any, own: Any) -> Decision:
    how_long = next(choice["text"] for choice in own["owes"]["choices"] if choice.get("right"))
    cards = [
        CompareCard(title="It owes", big="{owes|$big}", lines=[f"{how_long} to pay back"], tone="amber", icon="bank"),
        CompareCard(
            title="It runs short",
            big="{limit|%}",
            lines=["Fall in sales it takes to get there"],
            tone="red",
            icon="down",
        ),
        CompareCard(title="It makes", big="{makes|$}", lines=["A year, on every $100 put in"], tone="green", icon="up"),
    ]
    return Decision(
        title=words["title"],
        intro=words["intro"],
        recap=recap(known, words["found"], cards),
        questions=[
            decision_question(
                words[side]["prompt"], words[side]["calls"], own["decide"][side], words["openers"], words[side]["then"]
            )
            for side in ("lend", "own")
        ],
        ideas=[Idea(**idea) for idea in words["ideas"].values()],
        away=words["away"],
    )
