"""Deterministic spaced-repetition recall scheduler for Lesson 2+ warm-ups."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ragbot.course.catalog import COURSES
from ragbot.course.guided_cases import guided_case_for
from ragbot.course.models import LearnerCourseState, LessonSpec


@dataclass(frozen=True)
class WarmupItem:
    id: str
    lesson_id: str
    lesson_order: int
    source_lesson_label: str
    concept_id: str
    prompt: str
    options: tuple[dict[str, str], ...]
    correct_option_id: str
    explanation: str
    course_slug: str = "accounting"

    def to_payload(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "sourceLessonLabel": self.source_lesson_label,
            "conceptId": self.concept_id,
            "prompt": self.prompt,
            "options": [dict(opt) for opt in self.options],
            "correctOptionId": self.correct_option_id,
            "explanation": self.explanation,
        }


_ACCOUNTING_WARMUPS: tuple[WarmupItem, ...] = (
    WarmupItem(
        id="wu-acc-01-s1",
        lesson_id="acc-01-financial-statements-overview",
        lesson_order=1,
        source_lesson_label="From Lesson 1",
        concept_id="acc-01-financial-statements-overview--s1",
        prompt="Quick recall from Lesson 1: What are the three plain questions accounting tries to answer for any business?",
        options=(
            {"id": "a", "label": "A", "text": "What it owns, what it owes, and how much money it made."},
            {"id": "b", "label": "B", "text": "Stock tips, tax loopholes, and CEO bonuses."},
            {"id": "c", "label": "C", "text": "Only tomorrow's forecast share price."},
        ),
        correct_option_id="a",
        explanation="Accounting answers what a business owns (assets), owes (liabilities), and made (income/cash).",
    ),
    WarmupItem(
        id="wu-acc-01-s2",
        lesson_id="acc-01-financial-statements-overview",
        lesson_order=1,
        source_lesson_label="From Lesson 1",
        concept_id="acc-01-financial-statements-overview--s2",
        prompt="Quick recall from Lesson 1: Why is an accountant compared to a historian rather than a fortune teller?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "Because accounting records past transactions under consistent rules, leaving forecasts to the analyst.",
            },
            {"id": "b", "label": "B", "text": "Because accounting ignores the last 12 months."},
            {"id": "c", "label": "C", "text": "Because accountants guess next year's stock market return."},
        ),
        correct_option_id="a",
        explanation="An accountant is a historian recording what happened; predicting future value belongs to financial analysis.",
    ),
    WarmupItem(
        id="wu-acc-01-s3",
        lesson_id="acc-01-financial-statements-overview",
        lesson_order=1,
        source_lesson_label="From Lesson 1",
        concept_id="acc-01-financial-statements-overview--s3",
        prompt="Quick recall from Lesson 1: Which financial statement is a snapshot on one specific day showing assets, debt, and equity?",
        options=(
            {"id": "a", "label": "A", "text": "Balance Sheet"},
            {"id": "b", "label": "B", "text": "Income Statement"},
            {"id": "c", "label": "C", "text": "Cash Flow Statement"},
        ),
        correct_option_id="a",
        explanation="The Balance Sheet takes a snapshot on one day; Income and Cash Flow statements cover a period of time.",
    ),
    WarmupItem(
        id="wu-acc-02-s1",
        lesson_id="acc-02-cash-vs-profit",
        lesson_order=2,
        source_lesson_label="From Lesson 2",
        concept_id="acc-02-cash-vs-profit--s1",
        prompt="Quick recall from Lesson 2: You deliver $500 of coffee beans to a cafe on 30-day credit today. Under accrual rules, how much revenue does today's Income Statement show?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "$500 now, because the beans were delivered and earned even before cash arrives.",
            },
            {"id": "b", "label": "B", "text": "$0 now, until the cafe actually transfers the cash next month."},
            {"id": "c", "label": "C", "text": "-$500 loss until cash arrives."},
        ),
        correct_option_id="a",
        explanation="Under accrual accounting, earned sales create revenue and an Account Receivable right away.",
    ),
    WarmupItem(
        id="wu-acc-02-s3",
        lesson_id="acc-02-cash-vs-profit",
        lesson_order=2,
        source_lesson_label="From Lesson 2",
        concept_id="acc-02-cash-vs-profit--s3",
        prompt="Quick recall from Lesson 2: A customer buys a $100 bakery gift card today without picking up any cakes yet. What happens on today's scorecards?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "Cash rises $100 and Deferred Revenue (a Liability owed) rises $100—no revenue is earned yet.",
            },
            {"id": "b", "label": "B", "text": "You book $100 of profit immediately even before baking anything."},
            {"id": "c", "label": "C", "text": "Goodwill increases by $100."},
        ),
        correct_option_id="a",
        explanation="Cash collected up front is Deferred Revenue—you owe the cakes before counting it as revenue.",
    ),
    WarmupItem(
        id="wu-acc-03-s2",
        lesson_id="acc-03-income-statement",
        lesson_order=3,
        source_lesson_label="From Lesson 3",
        concept_id="acc-03-income-statement--s2",
        prompt="Quick recall from Lesson 3: On an Income Statement, what is Gross Profit equal to?",
        options=(
            {"id": "a", "label": "A", "text": "Revenues minus Cost of Goods Sold (direct item costs)."},
            {"id": "b", "label": "B", "text": "Operating Income minus Income Taxes."},
            {"id": "c", "label": "C", "text": "Bank Cash minus Long-Term Debt."},
        ),
        correct_option_id="a",
        explanation="Gross Profit = Revenue - COGS (before SG&A, interest, or taxes).",
    ),
    WarmupItem(
        id="wu-acc-04-s3",
        lesson_id="acc-04-balance-sheet",
        lesson_order=4,
        source_lesson_label="From Lesson 4",
        concept_id="acc-04-balance-sheet--s3",
        prompt="Quick recall from Lesson 4: Which two items do analysts EXCLUDE when calculating Non-Cash Working Capital?",
        options=(
            {"id": "a", "label": "A", "text": "Cash and Short-Term Debt."},
            {"id": "b", "label": "B", "text": "Inventory and Accounts Receivable."},
            {"id": "c", "label": "C", "text": "Accounts Payable and Deferred Revenue."},
        ),
        correct_option_id="a",
        explanation="Non-Cash Working Capital strips out Cash and Short-Term Debt to measure cash tied up in day-to-day operations.",
    ),
    WarmupItem(
        id="wu-acc-04-s5",
        lesson_id="acc-04-balance-sheet",
        lesson_order=4,
        source_lesson_label="From Lesson 4",
        concept_id="acc-04-balance-sheet--s5",
        prompt="Quick recall from Lesson 4: What does Goodwill on a real Balance Sheet actually measure?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "The extra price paid above fair net asset value when buying another company.",
            },
            {"id": "b", "label": "B", "text": "The market value of the company's home-grown brand name."},
            {"id": "c", "label": "C", "text": "Cash reserves saved for employee bonuses."},
        ),
        correct_option_id="a",
        explanation="Goodwill only appears from acquisitions—it never measures home-grown brand reputation.",
    ),
    WarmupItem(
        id="wu-acc-05-s2",
        lesson_id="acc-05-cash-flow-statement",
        lesson_order=5,
        source_lesson_label="From Lesson 5",
        concept_id="acc-05-cash-flow-statement--s2",
        prompt="Quick recall from Lesson 5: When Non-Cash Working Capital rises (more unpaid customer bills or unsold inventory), how does that affect Operating Cash Flow?",
        options=(
            {"id": "a", "label": "A", "text": "It uses up cash and lowers Operating Cash Flow."},
            {"id": "b", "label": "B", "text": "It adds extra cash into the bank account."},
            {"id": "c", "label": "C", "text": "It has zero cash effect."},
        ),
        correct_option_id="a",
        explanation="Tying up money in receivables or inventory drains cash, lowering Operating Cash Flow.",
    ),
    WarmupItem(
        id="wu-acc-06-s2",
        lesson_id="acc-06-how-statements-connect",
        lesson_order=6,
        source_lesson_label="From Lesson 6",
        concept_id="acc-06-how-statements-connect--s2",
        prompt="Quick recall from Lesson 6: How does Net Income flow from the Income Statement onto the Balance Sheet?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "Net Income minus Dividends flows into Retained Earnings inside Book Equity.",
            },
            {"id": "b", "label": "B", "text": "Net Income goes directly into Goodwill."},
            {"id": "c", "label": "C", "text": "Net Income becomes Short-Term Debt."},
        ),
        correct_option_id="a",
        explanation="Profit kept inside the business (Net Income - Dividends) increases Retained Earnings on the Balance Sheet.",
    ),
    WarmupItem(
        id="wu-acc-07-s2",
        lesson_id="acc-07-fixing-accounting",
        lesson_order=7,
        source_lesson_label="From Lesson 7",
        concept_id="acc-07-fixing-accounting--s2",
        prompt="Quick recall from Lesson 7: Why does Professor Damodaran capitalize R&D spending instead of leaving it expensed all at once?",
        options=(
            {
                "id": "a",
                "label": "A",
                "text": "R&D is meant to create multi-year products and value, just like capital equipment.",
            },
            {"id": "b", "label": "B", "text": "To make every company's Debt equal zero."},
            {"id": "c", "label": "C", "text": "Because R&D cash is refunded each December."},
        ),
        correct_option_id="a",
        explanation="Treating R&D as multi-year CapEx reveals an unamortized research asset and truer operating profits.",
    ),
)


def _guided_warmups() -> tuple[WarmupItem, ...]:
    """Recall a previous lesson's worked example, leaving new transfer examples for practice."""
    items: list[WarmupItem] = []
    for course in COURSES:
        if course.slug == "accounting":
            continue
        for lesson in course.lessons[:-1]:
            for step in lesson.steps:
                case = guided_case_for(step.id)
                if case is None:
                    continue
                question = case.practice
                options = tuple(
                    {"id": letter, "label": letter.upper(), "text": text}
                    for letter, text in zip("abc", question.options, strict=True)
                )
                items.append(
                    WarmupItem(
                        id=f"wu-{step.id}",
                        lesson_id=lesson.id,
                        lesson_order=lesson.order,
                        source_lesson_label=f"From Lesson {lesson.order}",
                        concept_id=step.id,
                        prompt=question.prompt,
                        options=options,
                        correct_option_id=options[question.correct_index]["id"],
                        explanation=question.explanation,
                        course_slug=course.slug,
                    )
                )
    return tuple(items)


_WARMUP_BANK = (*_ACCOUNTING_WARMUPS, *_guided_warmups())


def has_warmup_bank(course_slug: str) -> bool:
    """True when this course currently provides earlier-lesson spaced warm-up items."""
    return any(item.course_slug == course_slug for item in _WARMUP_BANK)


def select_warmup_questions(
    state: LearnerCourseState,
    lesson: LessonSpec,
    *,
    count: int = 2,
) -> list[dict[str, Any]]:
    """Pick ``count`` recall questions from earlier lessons, prioritizing revealed or missed ``weak_concepts``."""
    if lesson.order < 2:
        return []
    eligible = [
        item for item in _WARMUP_BANK if item.course_slug == lesson.course_slug and item.lesson_order < lesson.order
    ]
    if not eligible:
        return []

    weak_priority: list[WarmupItem] = []
    # 1. Exact weak concept step matches first, sorted by times_missed desc
    weak_sorted = sorted(
        (rec for rec in state.weak_concepts.values() if rec.next_review_lesson_order <= lesson.order),
        key=lambda rec: (rec.times_missed, 1 if rec.reason == "revealed" else 0),
        reverse=True,
    )
    for rec in weak_sorted:
        for item in eligible:
            if item.concept_id == rec.step_id and item not in weak_priority:
                weak_priority.append(item)
        if len(weak_priority) < count:
            for item in eligible:
                if item.lesson_id == rec.lesson_id and item not in weak_priority:
                    weak_priority.append(item)

    # 2. Expanding-interval prior lessons (+1, +2, +4 lessons back)
    selected: list[WarmupItem] = list(weak_priority[:count])
    spacing_orders = [lesson.order - delta for delta in (1, 2, 4) if lesson.order - delta >= 1]
    for target_order in spacing_orders:
        if len(selected) >= count:
            break
        for item in eligible:
            if item.lesson_order == target_order and item not in selected:
                selected.append(item)
                break

    for item in eligible:
        if len(selected) >= count:
            break
        if item not in selected:
            selected.append(item)

    return [item.to_payload() for item in selected[:count]]


def warmup_ids_for_course(course_slug: str) -> tuple[str, ...]:
    return tuple(item.id for item in _WARMUP_BANK if item.course_slug == course_slug)
