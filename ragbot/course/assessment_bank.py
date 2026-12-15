"""Deterministic multi-form Mastery Test bank backed by Python math and Damodaran post-class items.

Every numeric question computes its exact ``expected_numeric`` and arithmetic explanation from
``ragbot.finance.math_engine``. Each lesson provides distinct Form A and Form B assessments of
matching difficulty so failing a test never hands the learner the exact same questions on retake,
while preserving ``seen_question_ids`` tracking across attempts.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ragbot.ai.schemas import AssessmentOption, AssessmentQuestion, Difficulty, GeneratedAssessment
from ragbot.answer import RetrievedChunk
from ragbot.course.assessment_cases import ASSESSED_CASES
from ragbot.course.guided_cases import guided_case_for
from ragbot.course.models import LessonSpec, PostClassQuestionItem
from ragbot.finance.math_engine import (
    compute_accounting_ratios,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_income_statement,
    compute_lease_capitalization,
    compute_rd_capitalization,
)


@dataclass(frozen=True)
class _BankQuestionTemplate:
    id: str
    form: str  # "A" or "B"
    kind: str  # "mcq", "case_mcq", "numeric"
    topic_label: str
    difficulty: Difficulty
    step_order: int
    prompt: str
    hint: str
    explanation: str
    options: tuple[tuple[str, str], ...] = ()
    correct_option_id: str | None = None
    expected_numeric: float | None = None
    tolerance_pct: float = 1.5
    expected_unit: str = ""
    postclass_item_id: str | None = None  # optional verbatim Damodaran keyed item to prefer


def _postclass_question(
    item: PostClassQuestionItem,
    *,
    qid: str,
    topic_label: str,
    difficulty: Difficulty,
    remediation_step_id: str,
    hint: str,
) -> AssessmentQuestion:
    options = [AssessmentOption(id=opt.id, label=opt.id.upper(), text=opt.text) for opt in item.options]
    explanation = item.solution_text.strip() or (
        f"Option {str(item.correct_option_id).upper()} matches the session post-class solution."
    )
    return AssessmentQuestion(
        id=qid,
        kind="mcq",
        prompt=item.prompt,
        topic_label=topic_label,
        difficulty=difficulty,
        options=options,
        correct_option_id=item.correct_option_id,
        expected_numeric=None,
        tolerance_pct=1.0,
        expected_unit="",
        hint=hint,
        explanation=explanation[:450],
        remediation_step_id=remediation_step_id,
        source_chunk_id=item.source_chunk_id,
    )


def _step_chunk_id(
    step_order: int,
    lesson: LessonSpec,
    excerpts: Sequence[RetrievedChunk],
) -> str:
    if not excerpts:
        return f"course:{lesson.id}--s{min(step_order, len(lesson.steps))}"
    idx = (max(step_order, 1) - 1) % len(excerpts)
    return excerpts[idx].id


def _build_accounting_bank() -> dict[str, tuple[_BankQuestionTemplate, ...]]:
    # Precompute exact numeric question answers via math_engine (Form A & Form B use distinct values)
    inc_a = compute_income_statement(600.0, 360.0, sga=120.0, depreciation=30.0, interest_expense=15.0, tax_rate=0.25)
    inc_b = compute_income_statement(800.0, 480.0, sga=150.0, depreciation=40.0, interest_expense=10.0, tax_rate=0.25)

    bs_a = compute_balance_sheet(
        cash=40.0,
        accounts_receivable=55.0,
        inventory=45.0,
        ppe_net=200.0,
        accounts_payable=30.0,
        deferred_revenue=10.0,
        short_term_debt=20.0,
        long_term_debt=90.0,
        book_equity=None,
    )
    bs_b = compute_balance_sheet(
        cash=50.0,
        accounts_receivable=70.0,
        inventory=50.0,
        ppe_net=240.0,
        accounts_payable=45.0,
        deferred_revenue=15.0,
        short_term_debt=25.0,
        long_term_debt=105.0,
        book_equity=None,
    )

    cf_a = compute_cash_flow_statement(80.0, depreciation=25.0, delta_ncwc=15.0, capex=30.0)
    cf_b = compute_cash_flow_statement(110.0, depreciation=30.0, delta_ncwc=40.0, capex=25.0)

    rd_a = compute_rd_capitalization(120.0, (80.0, 90.0, 100.0), 3, stated_ebit=50.0, stated_book_equity=200.0)
    rd_b = compute_rd_capitalization(90.0, (50.0, 60.0, 70.0), 3, stated_ebit=40.0, stated_book_equity=150.0)

    lease_a = compute_lease_capitalization((40.0, 40.0, 40.0), 5.0, stated_debt=100.0, stated_ebit=75.0)
    lease_b = compute_lease_capitalization((60.0, 60.0, 60.0), 6.0, stated_debt=120.0, stated_ebit=90.0)

    rat_a = compute_accounting_ratios(
        revenue=500.0,
        ebit=60.0,
        net_income=42.0,
        depreciation=20.0,
        interest_expense=12.0,
        tax_rate=0.25,
        book_equity=200.0,
        total_debt=100.0,
        cash=60.0,
        current_assets=180.0,
        accounts_receivable=70.0,
        current_liabilities=90.0,
    )
    rat_b = compute_accounting_ratios(
        revenue=640.0,
        ebit=90.0,
        net_income=60.0,
        depreciation=25.0,
        interest_expense=15.0,
        tax_rate=0.25,
        book_equity=250.0,
        total_debt=150.0,
        cash=100.0,
        current_assets=240.0,
        accounts_receivable=90.0,
        current_liabilities=80.0,
    )

    return {
        # ---------------- Lesson 1 ----------------
        "acc-01-financial-statements-overview": (
            _BankQuestionTemplate(
                id="acc-01-a-q1",
                form="A",
                kind="mcq",
                topic_label="Accountant as Historian",
                difficulty="foundational",
                step_order=2,
                prompt="Why does Professor Damodaran describe an accountant as a historian?",
                hint="Think about whether financial statements look backward or predict future stock prices.",
                explanation="Accounting checks, records, and reports what has already happened under consistent rules; forecasting belongs to the analyst.",
                options=(
                    ("a", "Accountants predict next year's share prices before markets open."),
                    ("b", "Accountants check, record, and report past transactions under consistent rules."),
                    ("c", "Accountants only track cash bills inside small family shops."),
                    ("d", "Accountants invent brand values based on social media polls."),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-01-a-q2",
                form="A",
                kind="mcq",
                topic_label="Three Core Questions",
                difficulty="foundational",
                step_order=3,
                prompt="Which scorecard answers what a business owns and what it owes on one specific date?",
                hint="Think snapshot on a single day rather than activity over a whole year.",
                explanation="The Balance Sheet is a snapshot on one date showing assets (what the business owns) alongside liabilities and equity (claims on it).",
                options=(
                    ("a", "Income Statement"),
                    ("b", "Balance Sheet"),
                    ("c", "Cash Flow Statement"),
                    ("d", "Marketing Budget"),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-01-a-q3",
                form="A",
                kind="case_mcq",
                topic_label="Sorting Business Events",
                difficulty="applied",
                step_order=4,
                prompt="Maya buys a $12,000 commercial bakery oven with cash. Which statement records that oven as something she now owns?",
                hint="A long-lasting oven sits as a snapshot item rather than a single month's bread sale.",
                explanation="Equipment owned for multi-year use appears as an asset on the Balance Sheet (while cash paid appears in Cash Flows).",
                options=(
                    ("a", "It appears as an Asset on the Balance Sheet."),
                    ("b", "All $12,000 disappears cleanly inside today's utility bills."),
                    ("c", "It becomes a Loan Owed to suppliers."),
                    ("d", "It only exists on the Income Statement as revenue."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-01-a-q4",
                form="A",
                kind="numeric",
                topic_label="Shop Arithmetic",
                difficulty="applied",
                step_order=1,
                prompt="A small corner cafe sold $9,500 worth of coffee this month and spent $6,200 on beans, milk, wages, and rent. How much did it make this month (in $)?",
                hint="Subtract total costs from total sales.",
                explanation="$9,500 sales minus $6,200 costs leaves $3,300 earned.",
                expected_numeric=3300.0,
                expected_unit="$",
            ),
            # Form B (Fresh retake set)
            _BankQuestionTemplate(
                id="acc-01-b-q1",
                form="B",
                kind="mcq",
                topic_label="Income vs. Cash Statement",
                difficulty="foundational",
                step_order=3,
                prompt="Which scorecard tracks strictly how much real cash entered and left the company's bank account during the year?",
                hint="Notice the word 'cash'—this statement strips out timing promises.",
                explanation="The Cash Flow Statement reports actual cash inflows and outflows during a period.",
                options=(
                    ("a", "Income Statement"),
                    ("b", "Cash Flow Statement"),
                    ("c", "Balance Sheet"),
                    ("d", "Proxy Statement"),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-01-b-q2",
                form="B",
                kind="mcq",
                topic_label="Role of Accounting",
                difficulty="foundational",
                step_order=2,
                prompt="Which task belongs primarily to the financial analyst rather than the company's accountant?",
                hint="Separate backward measurement from forward valuation.",
                explanation="Accountants measure past performance and current financial position; analysts use those statements to forecast and value the business.",
                options=(
                    ("a", "Forecasting future earnings and estimating intrinsic value."),
                    ("b", "Checking receipts for last quarter's equipment purchases."),
                    ("c", "Applying accounting rules to classify last year's sales."),
                    ("d", "Listing unpaid supplier invoices at year-end."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-01-b-q3",
                form="B",
                kind="case_mcq",
                topic_label="Sorting Owes vs. Owns",
                difficulty="applied",
                step_order=4,
                prompt="A bike shop borrows $18,000 from a bank to expand its repair bay. Which side of the shop's scorecard captures that bank loan?",
                hint="The shop is obligated to pay that $18,000 back.",
                explanation="A bank loan is an obligation owed to lenders—a Liability on the Balance Sheet.",
                options=(
                    ("a", "Operating Revenue on the Income Statement"),
                    ("b", "A Liability (what the business owes) on the Balance Sheet"),
                    ("c", "A direct Customer Expense"),
                    ("d", "Goodwill on the Income Statement"),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-01-b-q4",
                form="B",
                kind="numeric",
                topic_label="Basic Ownership Balance",
                difficulty="applied",
                step_order=1,
                prompt="A small bookstore owns $42,000 in books and store gear, and owes $15,000 on a bank loan. How much belongs to the owner after paying what is owed (in $)?",
                hint="Subtract what the business owes from everything it owns.",
                explanation="$42,000 owned minus $15,000 owed leaves $27,000 belonging to the owner.",
                expected_numeric=27000.0,
                expected_unit="$",
            ),
        ),
        # ---------------- Lesson 2 ----------------
        "acc-02-cash-vs-profit": (
            _BankQuestionTemplate(
                id="acc-02-a-q1",
                form="A",
                kind="mcq",
                topic_label="Accrual Credit Sales",
                difficulty="foundational",
                step_order=1,
                prompt="In accrual accounting, you record transactions as they occur, not when payment is received or made. Assume you sell goods on credit today and collect cash next year.",
                hint="Consider when the sale happened versus when bank cash arrived.",
                explanation="Under accrual accounting, revenue is recorded when delivered (raising Accounts Receivable), while cash enters only next year.",
                options=(
                    ("a", "Record revenue today and increase Accounts Receivable until cash arrives next year."),
                    ("b", "Wait until next year to record revenue and show zero sales today."),
                    ("c", "Record the unpaid sale as a Liability."),
                    ("d", "Record it as Financing Cash Flow immediately."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:2:1",
            ),
            _BankQuestionTemplate(
                id="acc-02-a-q2",
                form="A",
                kind="case_mcq",
                topic_label="Gift Cards & Upfront Cash",
                difficulty="applied",
                step_order=3,
                prompt="A customer pays $1,200 cash today for a 12-month coffee subscription starting next month. How does accrual accounting treat the $1,200 today?",
                hint="Did the shop deliver the 12 months of coffee yet?",
                explanation="Cash increases by $1,200, but revenue is zero today—the obligation sits in Deferred Revenue (a Liability) until coffee is delivered each month.",
                options=(
                    ("a", "Records $1,200 as immediate profit on today's Income Statement."),
                    ("b", "Adds $1,200 cash and $1,200 Deferred Revenue (a Liability owed to the customer)."),
                    ("c", "Adds $1,200 to Accounts Receivable."),
                    ("d", "Records -$1,200 Operating Expense today."),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-02-a-q3",
                form="A",
                kind="numeric",
                topic_label="Equipment Depreciation Timing",
                difficulty="applied",
                step_order=2,
                prompt="Maya buys a $20,000 oven in cash today that will last 4 years with no resale value. Using straight-line depreciation, how much expense does the Income Statement record in Year 1 (in $)?",
                hint="Spread the $20,000 cost evenly over the 4 years she uses the oven.",
                explanation="$20,000 / 4 years = $5,000 annual depreciation expense (even though $20,000 cash left in Year 1).",
                expected_numeric=5000.0,
                expected_unit="$",
            ),
            _BankQuestionTemplate(
                id="acc-02-a-q4",
                form="A",
                kind="mcq",
                topic_label="Why Profit Diverges from Cash",
                difficulty="exam",
                step_order=4,
                prompt="Why can a fast-growing company show healthy accounting profit while its bank cash shrinks?",
                hint="Think about credit sales, rising inventory, and buying long-term equipment.",
                explanation="Accounting profit includes credit sales not yet collected in cash and spreads equipment purchases over years, while growing inventory and CapEx drain cash immediately.",
                options=(
                    (
                        "a",
                        "Because accrual profit ignores rising unpaid customer bills, inventory buildup, and upfront CapEx cash outlays.",
                    ),
                    ("b", "Because depreciation requires writing a cash check to the IRS every month."),
                    ("c", "Because Deferred Revenue subtracts from cash when gift cards are sold."),
                    ("d", "Profit and cash never diverge unless an accountant cheats."),
                ),
                correct_option_id="a",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-02-b-q1",
                form="B",
                kind="mcq",
                topic_label="Cash vs. Accrual Basis",
                difficulty="foundational",
                step_order=1,
                prompt="What is the core difference between Cash Accounting and Accrual Accounting?",
                hint="Compare checkbook timing versus when work/delivery happens.",
                explanation="Cash accounting tracks bank cash in/out; accrual accounting matches revenues and expenses to the period goods or services are actually delivered and used.",
                options=(
                    (
                        "a",
                        "Cash basis counts bank deposits/payments; accrual matches revenues when earned and costs when used.",
                    ),
                    ("b", "Cash basis is illegal everywhere; accrual ignores expenses."),
                    ("c", "Cash basis includes unpaid invoices; accrual only counts physical coins."),
                    ("d", "They produce identical numbers every month."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-02-b-q2",
                form="B",
                kind="case_mcq",
                topic_label="Deferred Revenue Recognition",
                difficulty="applied",
                step_order=3,
                prompt="Peloton or Netflix collects a full year of membership cash up front. When does that cash turn into Revenue on the Income Statement?",
                hint="Think month by month as service is provided.",
                explanation="Only month by month as the service is actually delivered (1/12th per month for a 12-month plan).",
                options=(
                    ("a", "All on Day 1 when the credit card clears."),
                    ("b", "Gradually over the year as each month of service is delivered."),
                    ("c", "Never—membership fees stay liabilities forever."),
                    ("d", "Only if the company buys back shares."),
                ),
                correct_option_id="b",
            ),
            _BankQuestionTemplate(
                id="acc-02-b-q3",
                form="B",
                kind="numeric",
                topic_label="Multi-Year Gear Cost",
                difficulty="applied",
                step_order=2,
                prompt="A roaster pays $30,000 cash for a machine expected to last 5 years ($0 salvage). How much non-cash depreciation is charged on Year 1's Income Statement (in $)?",
                hint="Divide the machine's cost equally across 5 years.",
                explanation="$30,000 / 5 years = $6,000 annual depreciation expense.",
                expected_numeric=6000.0,
                expected_unit="$",
            ),
            _BankQuestionTemplate(
                id="acc-02-b-q4",
                form="B",
                kind="numeric",
                topic_label="Credit Sale Cash Gap",
                difficulty="exam",
                step_order=4,
                prompt="A shop reports $14,000 revenue this month, of which $5,000 was sold on customer credit (unpaid so far). Assuming $6,000 in bills were all paid in cash, how much cash did operations collect net of bills (in $)?",
                hint="Start with cash collected from customers ($14,000 - $5,000 unpaid), then subtract $6,000 cash paid.",
                explanation="Cash collected = $9,000; minus $6,000 cash bills = $3,000 net cash (even though accounting profit is $8,000!).",
                expected_numeric=3000.0,
                expected_unit="$",
            ),
        ),
        # ---------------- Lesson 3 ----------------
        "acc-03-income-statement": (
            _BankQuestionTemplate(
                id="acc-03-a-q1",
                form="A",
                kind="mcq",
                topic_label="Operating vs. Financing",
                difficulty="foundational",
                step_order=3,
                prompt="Which pair separates Operating Expenses from Financing Expenses properly on an Income Statement?",
                hint="Does interest paid to lenders run the factory, or pay for how the firm raised money?",
                explanation="SG&A and R&D run day-to-day operations (before Operating Income); interest expense pays lenders (after Operating Income).",
                options=(
                    (
                        "a",
                        "Staff salaries and marketing are Operating Expenses; Interest paid to lenders is a Financing Expense.",
                    ),
                    ("b", "Interest expense is COGS; factory materials are Financing Expenses."),
                    ("c", "Income taxes come above Gross Profit."),
                    ("d", "Dividends reduce Gross Profit directly."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:2:3",
            ),
            _BankQuestionTemplate(
                id="acc-03-a-q2",
                form="A",
                kind="numeric",
                topic_label="Gross & Operating Profit",
                difficulty="applied",
                step_order=2,
                prompt=f"A firm has Revenue ${inc_a.revenue:.0f}M, Cost of Goods Sold ${inc_a.cogs:.0f}M, SG&A ${inc_a.sga:.0f}M, and Depreciation ${inc_a.depreciation:.0f}M. What is its Operating Income (in $M)?",
                hint="First find Gross Profit (Revenue - COGS), then subtract SG&A and Depreciation.",
                explanation=f"Gross Profit = ${inc_a.gross_profit:.0f}M; Operating Income = ${inc_a.gross_profit:.0f}M - ${inc_a.sga:.0f}M - ${inc_a.depreciation:.0f}M = ${inc_a.operating_income:.0f}M.",
                expected_numeric=inc_a.operating_income,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-03-a-q3",
                form="A",
                kind="numeric",
                topic_label="Gross Margin %",
                difficulty="applied",
                step_order=4,
                prompt=f"With Revenue ${inc_a.revenue:.0f}M and Gross Profit ${inc_a.gross_profit:.0f}M, what is Gross Margin in percent (%)?",
                hint="Divide Gross Profit by Revenue and multiply by 100.",
                explanation=f"Gross Margin = ${inc_a.gross_profit:.0f}M / ${inc_a.revenue:.0f}M * 100 = {inc_a.gross_margin_pct:.1f}%.",
                expected_numeric=inc_a.gross_margin_pct,
                expected_unit="%",
            ),
            _BankQuestionTemplate(
                id="acc-03-a-q4",
                form="A",
                kind="case_mcq",
                topic_label="Young Company Filing (Peloton)",
                difficulty="exam",
                step_order=5,
                prompt="In Peloton's 2019 prospectus, Revenue jumped from $218.6M (2017) to $915.0M (2019) with $383.6M Gross Profit, yet Net Loss was -$195.6M. What is an analyst's key takeaway?",
                hint="Separate unit product profitability from upfront scale-up marketing and R&D losses.",
                explanation="Strong revenue growth and positive gross profit alongside net losses is normal for a young company investing heavily in growth; watch recurring vs. one-time charges carefully.",
                options=(
                    (
                        "a",
                        "Healthy gross profit alongside net losses from growth spending is typical early in the life cycle—check whether expenses scale cleanly.",
                    ),
                    ("b", "Positive gross profit and negative net income means Peloton forged its revenue numbers."),
                    ("c", "Gross profit equals net income minus dividends."),
                    ("d", "Any company with a net loss should always be shut down immediately."),
                ),
                correct_option_id="a",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-03-b-q1",
                form="B",
                kind="mcq",
                topic_label="Recurring vs. One-Time Items",
                difficulty="applied",
                step_order=5,
                prompt="In Netflix's filings, foreign currency gains/losses appear every year while an unrealized investment gain showed up once. Which should an analyst treat as a genuine one-time item?",
                hint="Something labeled 'extraordinary' that happens every year is normal business volatility.",
                explanation="Items that recur year after year (even with fluctuating signs) are ongoing operating/business realities; only rare isolated events belong outside core earnings.",
                options=(
                    ("a", "Only the rare one-year unrealized investment gain, not recurring currency swings."),
                    ("b", "Recurring foreign currency translations every year should always be ignored."),
                    ("c", "Both Gross Profit and SG&A are one-time windfalls."),
                    ("d", "Cost of Goods Sold is an extraordinary item."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-03-b-q2",
                form="B",
                kind="numeric",
                topic_label="Net Income Calculation",
                difficulty="applied",
                step_order=4,
                prompt=f"A business earns Operating Income ${inc_b.operating_income:.0f}M, pays Interest Expense ${inc_b.interest_expense:.0f}M, and pays a 25% tax rate on taxable income. Compute Net Income (in $M).",
                hint="Subtract Interest from Operating Income first, then subtract 25% taxes.",
                explanation=f"Taxable Income = ${inc_b.operating_income:.0f}M - ${inc_b.interest_expense:.0f}M = ${inc_b.taxable_income:.0f}M; Taxes = ${inc_b.income_taxes:.0f}M; Net Income = ${inc_b.net_income:.0f}M.",
                expected_numeric=inc_b.net_income,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-03-b-q3",
                form="B",
                kind="numeric",
                topic_label="Operating Margin %",
                difficulty="applied",
                step_order=4,
                prompt=f"If Revenue is ${inc_b.revenue:.0f}M and Operating Income is ${inc_b.operating_income:.0f}M, calculate Operating Margin (%).",
                hint="Divide Operating Income by Revenue.",
                explanation=f"Operating Margin = ${inc_b.operating_income:.0f}M / ${inc_b.revenue:.0f}M = {inc_b.operating_margin_pct:.1f}%.",
                expected_numeric=inc_b.operating_margin_pct,
                expected_unit="%",
            ),
            _BankQuestionTemplate(
                id="acc-03-b-q4",
                form="B",
                kind="case_mcq",
                topic_label="Revenue Recognition",
                difficulty="foundational",
                step_order=1,
                prompt="Coca-Cola's 2019 Income Statement reports $37,266M Net Operating Revenues, $14,619M COGS, and $12,103M SG&A. Why is SG&A nearly as big as COGS?",
                hint="What is Coca-Cola selling—expensive syrup or global brand advertising?",
                explanation="Manufacturing concentrate (COGS) is cheap; building and defending Coca-Cola's brand requires massive marketing/distribution (SG&A).",
                options=(
                    ("a", "Making syrup is low-cost, while brand marketing and distribution sit inside SG&A."),
                    ("b", "Accountants accidentally placed factory bottles inside Interest Expense."),
                    ("c", "Coca-Cola forgot to record COGS."),
                    ("d", "SG&A includes cash dividends paid to shareowners."),
                ),
                correct_option_id="a",
            ),
        ),
        # ---------------- Lesson 4 ----------------
        "acc-04-balance-sheet": (
            _BankQuestionTemplate(
                id="acc-04-a-q1",
                form="A",
                kind="mcq",
                topic_label="Goodwill Meaning",
                difficulty="foundational",
                step_order=5,
                prompt="Goodwill often is the biggest intangible asset on a balance sheet. Which description best explains Goodwill?",
                hint="Does Goodwill come from internal branding or from buying another company?",
                explanation="Goodwill is the accounting plug created when acquiring another company for more than the fair value of its identifiable net assets.",
                options=(
                    ("a", "A plug reflecting the excess price paid above fair net asset value during acquisitions."),
                    ("b", "The market value of a company's home-grown brand reputation."),
                    ("c", "Emergency cash reserves held outside bank accounts."),
                    ("d", "Unpaid customer bills owed within 30 days."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:3:4",
            ),
            _BankQuestionTemplate(
                id="acc-04-a-q2",
                form="A",
                kind="numeric",
                topic_label="Balance Sheet Identity",
                difficulty="foundational",
                step_order=2,
                prompt=f"A firm holds Total Assets of ${bs_a.total_assets:.0f}M and Total Liabilities of ${bs_a.total_liabilities:.0f}M. What is its Book Equity (in $M)?",
                hint="Use Assets = Liabilities + Equity.",
                explanation=f"Book Equity = Total Assets (${bs_a.total_assets:.0f}M) - Total Liabilities (${bs_a.total_liabilities:.0f}M) = ${bs_a.book_equity:.0f}M.",
                expected_numeric=bs_a.book_equity,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-04-a-q3",
                form="A",
                kind="numeric",
                topic_label="Non-Cash Working Capital",
                difficulty="applied",
                step_order=3,
                prompt=(
                    f"Given Accounts Receivable ${bs_a.accounts_receivable:.0f}M, Inventory ${bs_a.inventory:.0f}M, "
                    f"Accounts Payable ${bs_a.accounts_payable:.0f}M, and Deferred Revenue ${bs_a.deferred_revenue:.0f}M "
                    f"(excluding Cash and Short-Term Debt), compute Non-Cash Working Capital (in $M)."
                ),
                hint="(AR + Inventory) minus (AP + Deferred Revenue). Exclude Cash and Debt!",
                explanation=f"(${bs_a.accounts_receivable:.0f}M + ${bs_a.inventory:.0f}M) - (${bs_a.accounts_payable:.0f}M + ${bs_a.deferred_revenue:.0f}M) = ${bs_a.non_cash_working_capital:.0f}M.",
                expected_numeric=bs_a.non_cash_working_capital,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-04-a-q4",
                form="A",
                kind="case_mcq",
                topic_label="Negative Book Equity",
                difficulty="exam",
                step_order=4,
                prompt="Peloton's 2019 pre-IPO Balance Sheet showed -$538.6M in stockholders' deficit (negative book equity), yet investors valued it at billions. Why doesn't negative book equity automatically mean worthless?",
                hint="Compare historical losses/buybacks on paper against forward cash expectations.",
                explanation="Book equity is historical capital plus cumulative profits minus dividends/buybacks; young growth firms with cumulative losses or mature firms doing big buybacks can have negative book equity alongside huge market value.",
                options=(
                    (
                        "a",
                        "Book equity reflects past historical losses/buybacks on paper, while market value prices future expected cash flows.",
                    ),
                    ("b", "Negative book equity always equals immediate bankruptcy."),
                    ("c", "Book equity excludes all liabilities."),
                    ("d", "Assets on a balance sheet must be lower than market cap only if bankrupt."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:3A:3",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-04-b-q1",
                form="B",
                kind="mcq",
                topic_label="Fixed Asset Accounting",
                difficulty="foundational",
                step_order=1,
                prompt="In conventional accounting, how are physical fixed assets (equipment, factories) normally recorded on the Balance Sheet?",
                hint="Does historical accounting re-price factories every day or keep original cost minus depreciation?",
                explanation="Under conventional historical cost accounting, fixed assets appear at original cost minus accumulated depreciation (not current liquidation or market value).",
                options=(
                    ("a", "At historical cost paid minus cumulative depreciation."),
                    ("b", "Updated daily to stock market trading prices."),
                    ("c", "Immediately written down to zero on Day 1."),
                    ("d", "Classified as a current liability."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:3:1",
            ),
            _BankQuestionTemplate(
                id="acc-04-b-q2",
                form="B",
                kind="numeric",
                topic_label="Solving Equity from L+E",
                difficulty="foundational",
                step_order=2,
                prompt=f"A business owns ${bs_b.total_assets:.0f}M in Total Assets and owes ${bs_b.total_liabilities:.0f}M in Total Liabilities. What must Book Equity equal (in $M)?",
                hint="Assets = Liabilities + Equity.",
                explanation=f"Book Equity = ${bs_b.total_assets:.0f}M - ${bs_b.total_liabilities:.0f}M = ${bs_b.book_equity:.0f}M.",
                expected_numeric=bs_b.book_equity,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-04-b-q3",
                form="B",
                kind="numeric",
                topic_label="NCWC Excludes Cash & Debt",
                difficulty="applied",
                step_order=3,
                prompt=(
                    f"Compute Non-Cash Working Capital (in $M): Cash ${bs_b.cash:.0f}M, AR ${bs_b.accounts_receivable:.0f}M, "
                    f"Inventory ${bs_b.inventory:.0f}M, AP ${bs_b.accounts_payable:.0f}M, Deferred Revenue ${bs_b.deferred_revenue:.0f}M, "
                    f"Short-Term Debt ${bs_b.short_term_debt:.0f}M."
                ),
                hint="Skip Cash ($50M) and Short-Term Debt ($25M); use only operating current assets minus non-debt current liabilities.",
                explanation=f"(${bs_b.accounts_receivable:.0f}M + ${bs_b.inventory:.0f}M) - (${bs_b.accounts_payable:.0f}M + ${bs_b.deferred_revenue:.0f}M) = ${bs_b.non_cash_working_capital:.0f}M.",
                expected_numeric=bs_b.non_cash_working_capital,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-04-b-q4",
                form="B",
                kind="case_mcq",
                topic_label="Treasury Stock Effect",
                difficulty="exam",
                step_order=4,
                prompt="Coca-Cola shows -$52,244M in Treasury Stock inside Shareholders' Equity because of historical stock buybacks. How do share buybacks affect Book Equity?",
                hint="Cash left the company to shrink equity capital.",
                explanation="Share buybacks reduce Book Equity directly (often sitting as negative Treasury Stock), explaining why mature companies buying back shares show compressed book equity and artificially higher ROE.",
                options=(
                    ("a", "Buybacks reduce Book Equity dollar-for-dollar with cash spent buying shares back."),
                    ("b", "Buybacks increase Goodwill on the asset side."),
                    ("c", "Buybacks count as Operating Revenue."),
                    ("d", "Treasury Stock adds to Current Assets."),
                ),
                correct_option_id="a",
            ),
        ),
        # ---------------- Lesson 5 ----------------
        "acc-05-cash-flow-statement": (
            _BankQuestionTemplate(
                id="acc-05-a-q1",
                form="A",
                kind="mcq",
                topic_label="Adding Back Depreciation",
                difficulty="foundational",
                step_order=2,
                prompt="Why does Operating Cash Flow start with Net Income and add back Depreciation?",
                hint="Did any cash actually leave the bank on this year's depreciation line?",
                explanation="Depreciation was subtracted to compute Net Income, yet no cash left the bank for it this year, so adding it back restores real operating cash.",
                options=(
                    ("a", "Depreciation reduced accounting profit without costing any cash this year."),
                    ("b", "Depreciation brings fresh cash into the bank from customers."),
                    ("c", "Accountants forget to subtract Depreciation on the Income Statement."),
                    ("d", "Depreciation is part of Financing Cash Flow."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:4:1",
            ),
            _BankQuestionTemplate(
                id="acc-05-a-q2",
                form="A",
                kind="numeric",
                topic_label="Operating Cash Flow Bridge",
                difficulty="applied",
                step_order=2,
                prompt=f"A firm earned ${cf_a.net_income:.0f}M Net Income, had ${cf_a.depreciation:.0f}M Depreciation, and saw Non-Cash Working Capital increase by ${cf_a.delta_ncwc:.0f}M. What is Operating Cash Flow (in $M)?",
                hint="CFO = Net Income + Depreciation - Increase in Non-Cash Working Capital.",
                explanation=f"CFO = ${cf_a.net_income:.0f}M + ${cf_a.depreciation:.0f}M - ${cf_a.delta_ncwc:.0f}M = ${cf_a.operating_cash_flow:.0f}M.",
                expected_numeric=cf_a.operating_cash_flow,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-05-a-q3",
                form="A",
                kind="numeric",
                topic_label="Free Cash Flow",
                difficulty="applied",
                step_order=3,
                prompt=f"Given Operating Cash Flow of ${cf_a.operating_cash_flow:.0f}M and Capital Expenditures (CapEx) of ${cf_a.capex:.0f}M, calculate Free Cash Flow (in $M).",
                hint="Free Cash Flow = Operating Cash Flow - CapEx.",
                explanation=f"FCF = ${cf_a.operating_cash_flow:.0f}M - ${cf_a.capex:.0f}M = ${cf_a.free_cash_flow:.0f}M.",
                expected_numeric=cf_a.free_cash_flow,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-05-a-q4",
                form="A",
                kind="case_mcq",
                topic_label="Netflix Cash Burn vs. Profit",
                difficulty="exam",
                step_order=4,
                prompt="In 2019, Netflix reported +$1,867M Net Income yet -$2,887M Operating Cash Flow while spending $13.9B on new streaming content. How did Netflix cover that cash gap?",
                hint="Check Netflix's Financing Cash Flow ($4,506M inflow).",
                explanation="Netflix funded negative Operating Cash Flow (-$2.89B) and Investing (-$0.39B) primarily by raising $4.47B in new debt inside Financing Cash Flow.",
                options=(
                    ("a", "By issuing new debt (+$4.5B Financing Cash Flow)."),
                    ("b", "By collecting negative interest from suppliers."),
                    ("c", "Because GAAP guarantees Net Income always becomes positive bank cash."),
                    ("d", "By selling all of its Balance Sheet Goodwill."),
                ),
                correct_option_id="a",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-05-b-q1",
                form="B",
                kind="mcq",
                topic_label="Working Capital Sign Rule",
                difficulty="foundational",
                step_order=2,
                prompt="When a company's Accounts Receivable and Inventory jump sharply during the year, what does that do to Operating Cash Flow?",
                hint="More unpaid IOUs and unsold boxes in the warehouse tie up cash.",
                explanation="An increase in non-cash current assets (AR or Inventory) is a cash drain (reduces CFO); an increase in Accounts Payable or Deferred Revenue provides cash.",
                options=(
                    ("a", "It drains cash and reduces Operating Cash Flow."),
                    ("b", "It automatically doubles cash in the bank."),
                    ("c", "It belongs strictly inside Investing Cash Flow."),
                    ("d", "It creates tax-free Goodwill."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:4:2",
            ),
            _BankQuestionTemplate(
                id="acc-05-b-q2",
                form="B",
                kind="numeric",
                topic_label="CFO with Working Capital Jump",
                difficulty="applied",
                step_order=2,
                prompt=f"Compute Operating Cash Flow (in $M): Net Income ${cf_b.net_income:.0f}M, Depreciation ${cf_b.depreciation:.0f}M, Non-Cash Working Capital jumped by ${cf_b.delta_ncwc:.0f}M.",
                hint="Net Income + Depreciation - Increase in Non-Cash Working Capital.",
                explanation=f"CFO = ${cf_b.net_income:.0f}M + ${cf_b.depreciation:.0f}M - ${cf_b.delta_ncwc:.0f}M = ${cf_b.operating_cash_flow:.0f}M.",
                expected_numeric=cf_b.operating_cash_flow,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-05-b-q3",
                form="B",
                kind="numeric",
                topic_label="Free Cash Flow After CapEx",
                difficulty="applied",
                step_order=3,
                prompt=f"If Operating Cash Flow is ${cf_b.operating_cash_flow:.0f}M and CapEx is ${cf_b.capex:.0f}M, what is Free Cash Flow (in $M)?",
                hint="Subtract CapEx from Operating Cash Flow.",
                explanation=f"FCF = ${cf_b.operating_cash_flow:.0f}M - ${cf_b.capex:.0f}M = ${cf_b.free_cash_flow:.0f}M.",
                expected_numeric=cf_b.free_cash_flow,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-05-b-q4",
                form="B",
                kind="case_mcq",
                topic_label="Young Company Cash Flow Signature",
                difficulty="exam",
                step_order=1,
                prompt="When reading Peloton's 2019 Cash Flow Statement (-$108.6M Operating, -$297.5M Investing, +$417.2M Financing), which financing source kept cash growing?",
                hint="Peloton went public / raised investor capital rather than relying on big bank loans.",
                explanation="Young, fast-growing firms typically run negative Operating and Investing cash flows funded by positive Financing cash flows from issuing equity ($539.1M preferred stock in Peloton's 2019 filing).",
                options=(
                    ("a", "Issuing new equity capital (+$539.1M proceeds) inside Financing Cash Flow."),
                    ("b", "Huge cash dividends collected from subsidiaries."),
                    ("c", "Cutting CapEx to zero."),
                    ("d", "Turning Deferred Revenue into negative Goodwill."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:4:5",
            ),
        ),
        # ---------------- Lesson 6 ----------------
        "acc-06-how-statements-connect": (
            _BankQuestionTemplate(
                id="acc-06-a-q1",
                form="A",
                kind="case_mcq",
                topic_label="Three-Statement Credit Sale Trace",
                difficulty="applied",
                step_order=1,
                prompt="A shop sells $1,000 of goods on credit (cost $600 already in inventory, ignore tax). What changes immediately across the three statements?",
                hint="Profit increases by $400, inventory drops, and receivables rise—but no cash moved!",
                explanation="Income Statement: +$400 profit. Cash Flow: +$400 Net Income offset by -$1,000 AR jump and +$600 Inventory drop = $0 cash. Balance Sheet: AR +$1,000, Inv -$600, Equity +$400.",
                options=(
                    (
                        "a",
                        "Income rises +$400, Operating Cash Flow changes $0, and Balance Sheet AR rises +$1,000 while Inventory drops -$600 and Equity rises +$400.",
                    ),
                    ("b", "Cash jumps immediately by +$1,000 while Equity stays flat."),
                    ("c", "Only the Cash Flow Statement updates."),
                    ("d", "Accounts Payable jumps +$1,000."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-06-a-q2",
                form="A",
                kind="numeric",
                topic_label="Retained Earnings Bridge",
                difficulty="applied",
                step_order=2,
                prompt="Beginning Book Equity is $200M. This year the company earns $50M Net Income and pays $15M in cash dividends. What is Ending Book Equity (in $M)?",
                hint="Ending Equity = Beginning Equity + Net Income - Dividends.",
                explanation="$200M + ($50M Net Income - $15M Dividends = $35M Retained Earnings) = $235M.",
                expected_numeric=235.0,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-06-a-q3",
                form="A",
                kind="numeric",
                topic_label="Ending Cash Verification",
                difficulty="applied",
                step_order=3,
                prompt="Beginning Cash is $45M. Over the year: CFO = +$32M, CFI = -$20M, CFF = -$4M. What must Cash on the Ending Balance Sheet equal (in $M)?",
                hint="Ending Cash = Beginning Cash + (CFO + CFI + CFF).",
                explanation="Net cash change = $32M - $20M - $4M = +$8M; Ending Cash = $45M + $8M = $53M.",
                expected_numeric=53.0,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-06-a-q4",
                form="A",
                kind="mcq",
                topic_label="Dividends & Share Buybacks in Financing CF",
                difficulty="exam",
                step_order=2,
                prompt="When a company distributes value through dividends or share buybacks, which items appear inside Financing Cash Flow?",
                hint="Only real cash leaving the company (not paper stock splits or stock dividends) shows up on the Cash Flow Statement.",
                explanation="Cash dividends and all cash share buybacks (whether held as treasury stock or retired) are real cash outflows under Financing.",
                options=(
                    ("a", "Cash dividends and all cash share buybacks."),
                    ("b", "Both cash and stock dividends, without buybacks."),
                    ("c", "Only share buybacks that permanently retire shares."),
                    ("d", "Cash dividends only; buybacks sit under Operating Cash Flow."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:4:4",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-06-b-q1",
                form="B",
                kind="case_mcq",
                topic_label="Buying Gear With Cash",
                difficulty="applied",
                step_order=1,
                prompt="A bakery pays $24,000 cash today for a new delivery van (before any depreciation). How do the three statements record this purchase on Day 1?",
                hint="Trading cash for a van swaps one asset for another—is any revenue or expense earned yet?",
                explanation="Income Statement: $0 immediate expense. Cash Flow Statement: -$24,000 under Investing (CapEx). Balance Sheet: Cash -$24,000 and Net PP&E +$24,000 (Assets unchanged!).",
                options=(
                    (
                        "a",
                        "Income Statement $0; Investing Cash Flow -$24,000; Balance Sheet Cash -$24,000 and PP&E +$24,000.",
                    ),
                    ("b", "Income Statement records -$24,000 COGS immediately."),
                    ("c", "Book Equity immediately drops by $24,000."),
                    ("d", "Only Financing Cash Flow updates."),
                ),
                correct_option_id="a",
            ),
            _BankQuestionTemplate(
                id="acc-06-b-q2",
                form="B",
                kind="numeric",
                topic_label="Equity Roll-Forward With Buyback",
                difficulty="applied",
                step_order=2,
                prompt="Beginning Book Equity is $300M. Net Income is $60M, Dividends are $10M, and Share Buybacks are $20M. What is Ending Book Equity (in $M)?",
                hint="Ending Equity = Beginning Equity + Net Income - Dividends - Buybacks.",
                explanation="$300M + $60M - $10M - $20M = $330M.",
                expected_numeric=330.0,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-06-b-q3",
                form="B",
                kind="numeric",
                topic_label="Cash Flow Closure",
                difficulty="applied",
                step_order=3,
                prompt="Beginning Cash is $60M. Over the year: CFO = +$28M, CFI = -$35M, CFF = +$15M. What is Ending Cash (in $M)?",
                hint="Add Beginning Cash to CFO + CFI + CFF.",
                explanation="Net cash change = $28M - $35M + $15M = +$8M; Ending Cash = $60M + $8M = $68M.",
                expected_numeric=68.0,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-06-b-q4",
                form="B",
                kind="mcq",
                topic_label="Closing Balance Check",
                difficulty="exam",
                step_order=4,
                prompt="If a company raises Net Income by $10M from extra credit sales (still uncollected in Accounts Receivable at year-end, ignore taxes), does its Ending Cash go up?",
                hint="Follow the extra $10M Net Income through +$10M Increase in Accounts Receivable.",
                explanation="No! +$10M Net Income is exactly offset by -$10M cash drag from higher Accounts Receivable in CFO, so Ending Cash stays flat while AR and Equity rise by $10M.",
                options=(
                    (
                        "a",
                        "No—cash stays unchanged because the +$10M credit sale sits in Accounts Receivable instead of cash.",
                    ),
                    ("b", "Yes—cash increases by $10M immediately."),
                    ("c", "Cash drops by $10M."),
                    ("d", "Assets decrease by $10M."),
                ),
                correct_option_id="a",
            ),
        ),
        # ---------------- Lesson 7 ----------------
        "acc-07-fixing-accounting": (
            _BankQuestionTemplate(
                id="acc-07-a-q1",
                form="A",
                kind="mcq",
                topic_label="Why Accountants Expense R&D",
                difficulty="foundational",
                step_order=1,
                prompt="In accounting, what is the primary reason R&D spending is treated as an operating expense rather than capitalized like a factory?",
                hint="Think about certainty vs. uncertainty of future payoff.",
                explanation="Accountants treat R&D as an operating expense because the future payoff is highly uncertain (even though economically it is multi-year CapEx).",
                options=(
                    ("a", "Future payoffs from R&D are too uncertain for conservative accounting asset rules."),
                    ("b", "R&D provides benefits strictly within the current week."),
                    ("c", "Pharmaceutical companies spend almost nothing on research."),
                    ("d", "R&D is a financing fee paid to bondholders."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:5:2",
            ),
            _BankQuestionTemplate(
                id="acc-07-a-q2",
                form="A",
                kind="numeric",
                topic_label="Capitalizing R&D EBIT Adjustment",
                difficulty="applied",
                step_order=2,
                prompt=(
                    f"A tech firm reports Operating Income (EBIT) of ${rd_a.stated_ebit:.0f}M after expensing ${rd_a.current_rd:.0f}M of current R&D. "
                    f"Prior 3 years' R&D (${rd_a.past_rd_by_year[0]:.0f}M, ${rd_a.past_rd_by_year[1]:.0f}M, ${rd_a.past_rd_by_year[2]:.0f}M) amortized over 3 years gives "
                    f"${rd_a.current_amortization:.0f}M R&D amortization this year. Compute Adjusted EBIT (in $M)."
                ),
                hint="Adjusted EBIT = Stated EBIT + Current R&D - Current R&D Amortization.",
                explanation=f"${rd_a.stated_ebit:.0f}M + ${rd_a.current_rd:.0f}M - ${rd_a.current_amortization:.0f}M = ${rd_a.adjusted_ebit:.0f}M.",
                expected_numeric=rd_a.adjusted_ebit,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-07-a-q3",
                form="A",
                kind="numeric",
                topic_label="Lease Conversion to Debt",
                difficulty="applied",
                step_order=3,
                prompt=(
                    f"A retailer has stated debt of ${lease_a.stated_debt:.0f}M and contractual lease commitments of "
                    f"$40M/year for Years 1, 2, and 3. At a {lease_a.pre_tax_cost_of_debt_pct:.0f}% pre-tax cost of debt, "
                    f"compute the Present Value of Leases added to Debt (in $M, rounded to 2 decimals)."
                ),
                hint="Discount each $40M lease payment back by (1.05)^1, (1.05)^2, and (1.05)^3 and sum.",
                explanation=f"40/1.05 + 40/1.05^2 + 40/1.05^3 = ${lease_a.pv_leases:.2f}M.",
                expected_numeric=lease_a.pv_leases,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-07-a-q4",
                form="A",
                kind="mcq",
                topic_label="Stock-Based Compensation Reality",
                difficulty="exam",
                step_order=4,
                prompt="Why shouldn't an analyst simply add back Stock-Based Compensation (SBC) to pretend free cash flow is higher?",
                hint="Who pays when employees receive valuable company shares instead of cash?",
                explanation="Although SBC uses no immediate bank cash, granting shares transfers real economic value and dilutes existing shareholders just like real compensation.",
                options=(
                    (
                        "a",
                        "Granting stock dilutes existing owners and acts as real economic pay even without immediate cash outflow.",
                    ),
                    ("b", "SBC reduces company revenue directly."),
                    ("c", "Shares given to workers always convert into bank debt."),
                    ("d", "Adding back SBC lowers Operating Cash Flow on the cash flow statement."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:4A:2",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-07-b-q1",
                form="B",
                kind="mcq",
                topic_label="Converting Leases to Debt",
                difficulty="foundational",
                step_order=3,
                prompt="When converting off-balance-sheet operating lease commitments to debt, which process does Damodaran follow?",
                hint="Discount future lease obligations at the firm's pre-tax borrowing cost.",
                explanation="Take the present value of future lease commitments discounted at the company's pre-tax cost of debt and add that amount to total debt (with a matching leased asset).",
                options=(
                    ("a", "Discount future lease commitments at the pre-tax cost of debt and treat the PV as Debt."),
                    ("b", "Multiply last year's rent by 100 and record it as Goodwill."),
                    ("c", "Add future lease commitments straight to Revenue."),
                    ("d", "Ignore future rent unless paid with equity shares."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:5:3",
            ),
            _BankQuestionTemplate(
                id="acc-07-b-q2",
                form="B",
                kind="numeric",
                topic_label="R&D Research Asset Addition",
                difficulty="applied",
                step_order=2,
                prompt=(
                    f"Given Current R&D ${rd_b.current_rd:.0f}M and prior 3-year R&D (${rd_b.past_rd_by_year[0]:.0f}M, "
                    f"${rd_b.past_rd_by_year[1]:.0f}M, ${rd_b.past_rd_by_year[2]:.0f}M amortized over 3 years -> "
                    f"${rd_b.current_amortization:.0f}M amortization), compute Adjusted Operating Income if Stated EBIT is ${rd_b.stated_ebit:.0f}M (in $M)."
                ),
                hint="Stated EBIT + Current R&D - Current Amortization.",
                explanation=f"${rd_b.stated_ebit:.0f}M + ${rd_b.current_rd:.0f}M - ${rd_b.current_amortization:.0f}M = ${rd_b.adjusted_ebit:.0f}M.",
                expected_numeric=rd_b.adjusted_ebit,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-07-b-q3",
                form="B",
                kind="numeric",
                topic_label="Lease Adjusted Total Debt",
                difficulty="applied",
                step_order=3,
                prompt=(
                    f"A firm has ${lease_b.stated_debt:.0f}M stated debt and 3 annual lease payments of $60M each. "
                    f"At a 6% pre-tax cost of debt (PV of leases = ${lease_b.pv_leases:.2f}M), what is Adjusted Total Debt (in $M)?"
                ),
                hint="Add Stated Debt plus the PV of operating lease commitments.",
                explanation=f"${lease_b.stated_debt:.0f}M + ${lease_b.pv_leases:.2f}M = ${lease_b.adjusted_debt:.2f}M.",
                expected_numeric=lease_b.adjusted_debt,
                expected_unit="$M",
            ),
            _BankQuestionTemplate(
                id="acc-07-b-q4",
                form="B",
                kind="mcq",
                topic_label="Adjusted Book Capital Distortion",
                difficulty="exam",
                step_order=2,
                prompt="When you capitalize R&D for a pharmaceutical company like Dr. Reddy's (where R&D is growing each year), what usually happens to Invested Capital and Adjusted EBIT?",
                hint="Unamortized R&D adds an asset (raising Invested Capital), while current R&D exceeds past amortization (raising EBIT).",
                explanation="Both Adjusted EBIT and Adjusted Book Equity / Invested Capital rise when R&D is growing—often changing ROIC dramatically versus distorted stated numbers.",
                options=(
                    (
                        "a",
                        "Unamortized R&D increases Book Equity/Invested Capital, and net capitalization increases EBIT when R&D grows.",
                    ),
                    ("b", "Both EBIT and Invested Capital become negative."),
                    ("c", "Only Inventory rises while Debt doubles."),
                    ("d", "Goodwill replaces Cash on the Cash Flow Statement."),
                ),
                correct_option_id="a",
            ),
        ),
        # ---------------- Lesson 8 ----------------
        "acc-08-ratios-and-real-filings": (
            _BankQuestionTemplate(
                id="acc-08-a-q1",
                form="A",
                kind="mcq",
                topic_label="ROE vs. ROIC",
                difficulty="foundational",
                step_order=2,
                prompt="How do Return on Equity (ROE) and Return on Invested Capital (ROIC) differ?",
                hint="Who owns Book Equity vs. who provides Invested Capital (Equity + Debt - Cash)?",
                explanation="ROE measures Net Income relative to shareholders' Book Equity (which can be skewed by leverage and buybacks); ROIC measures after-tax operating profit (EBIT*(1-t)) relative to all Debt + Equity capital net of cash.",
                options=(
                    (
                        "a",
                        "ROE measures equity profit over Book Equity; ROIC measures operating profit after tax over total Debt + Equity - Cash.",
                    ),
                    ("b", "ROIC divides Net Income by Cash only."),
                    ("c", "ROE excludes Net Income and divides by Revenue."),
                    ("d", "They are always identical regardless of debt."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:6:2",
            ),
            _BankQuestionTemplate(
                id="acc-08-a-q2",
                form="A",
                kind="numeric",
                topic_label="After-Tax ROIC",
                difficulty="applied",
                step_order=2,
                prompt="A company earns $60M EBIT with a 25% tax rate. Book Equity is $200M, Total Debt is $100M, and Cash is $60M. Compute after-tax ROIC (in %).",
                hint="NOPAT = EBIT * (1 - 0.25) = $45M; Invested Capital = Equity + Debt - Cash = $240M.",
                explanation=f"NOPAT = $45M; Invested Capital = $200M + $100M - $60M = $240M; ROIC = 45/240 = {rat_a.roic_after_tax_pct:.2f}%.",
                expected_numeric=rat_a.roic_after_tax_pct,
                expected_unit="%",
            ),
            _BankQuestionTemplate(
                id="acc-08-a-q3",
                form="A",
                kind="numeric",
                topic_label="Liquidity: Current Ratio",
                difficulty="applied",
                step_order=1,
                prompt="With Current Assets of $180M and Current Liabilities of $90M, what is the Current Ratio?",
                hint="Current Assets / Current Liabilities.",
                explanation=f"$180M / $90M = {rat_a.current_ratio:.2f}.",
                expected_numeric=rat_a.current_ratio,
                expected_unit="x",
            ),
            _BankQuestionTemplate(
                id="acc-08-a-q4",
                form="A",
                kind="case_mcq",
                topic_label="Reading Real Company Filings",
                difficulty="exam",
                step_order=4,
                prompt="Comparing Coca-Cola (low COGS, huge SG&A, flat revenues, positive cash flow, big buybacks) vs. Peloton (doubling revenues, net loss, negative CFO, +$539M equity raised), what story do the three statements tell?",
                hint="Match statement patterns to business maturity and economics.",
                explanation="Coca-Cola displays a mature cash-generating brand returning capital via buybacks and dividends; Peloton displays a young capital-hungry scaler funding growth via outside equity despite solid unit gross margins.",
                options=(
                    (
                        "a",
                        "Coca-Cola is a mature cash-returner funded internally; Peloton is a young high-growth firm burning cash early to scale.",
                    ),
                    ("b", "Peloton must be bankrupt and Coca-Cola is losing cash every year."),
                    ("c", "Both companies sit at the identical stage of the corporate life cycle."),
                    ("d", "Statements cannot reveal how a company funds its growth."),
                ),
                correct_option_id="a",
            ),
            # Form B
            _BankQuestionTemplate(
                id="acc-08-b-q1",
                form="B",
                kind="mcq",
                topic_label="Interest Coverage Safety",
                difficulty="foundational",
                step_order=1,
                prompt="Why does an analyst examine Interest Coverage (Operating Income / Interest Expense) alongside Total Debt?",
                hint="Can a profitable company still struggle if annual debt interest exceeds operating profit?",
                explanation="Interest coverage measures how comfortably ongoing operating profit pays annual interest bills—testing solvency and default cushion.",
                options=(
                    (
                        "a",
                        "It measures how many times ongoing operating profit covers required annual debt interest payments.",
                    ),
                    ("b", "It measures whether a firm has enough office supplies for next week."),
                    ("c", "It computes how much Goodwill came from acquisitions."),
                    ("d", "It replaces Revenue on the Income Statement."),
                ),
                correct_option_id="a",
                postclass_item_id="accounting:6:4",
            ),
            _BankQuestionTemplate(
                id="acc-08-b-q2",
                form="B",
                kind="numeric",
                topic_label="Return on Equity (ROE)",
                difficulty="applied",
                step_order=2,
                prompt="A firm generates $60M Net Income on $250M Book Equity. Compute Return on Equity (ROE, in %).",
                hint="ROE = Net Income / Book Equity * 100.",
                explanation=f"$60M / $250M * 100 = {rat_b.roe_pct:.1f}%.",
                expected_numeric=rat_b.roe_pct,
                expected_unit="%",
            ),
            _BankQuestionTemplate(
                id="acc-08-b-q3",
                form="B",
                kind="numeric",
                topic_label="Interest Coverage Ratio",
                difficulty="applied",
                step_order=1,
                prompt="A business earns $90M Operating Income (EBIT) and owes $15M in annual Interest Expense. What is its Interest Coverage ratio?",
                hint="Operating Income / Interest Expense.",
                explanation=f"$90M / $15M = {rat_b.interest_coverage:.1f}x.",
                expected_numeric=rat_b.interest_coverage,
                expected_unit="x",
            ),
            _BankQuestionTemplate(
                id="acc-08-b-q4",
                form="B",
                kind="mcq",
                topic_label="Margin vs. Turnover Paths",
                difficulty="exam",
                step_order=3,
                prompt="How can a high-volume grocery chain with thin 3% operating margins still earn a strong 18% return on invested capital?",
                hint="Think ROIC = After-tax Operating Margin x Capital Turnover.",
                explanation="By turning its inventory and invested capital very rapidly (high sales per dollar invested), high capital turnover multiplies thin margins into strong ROIC.",
                options=(
                    (
                        "a",
                        "High Capital Turnover (high Revenue generated per dollar of Invested Capital) multiplies thin margins.",
                    ),
                    ("b", "By ignoring Inventory when reporting Current Assets."),
                    ("c", "Thin margins force ROE to stay negative forever."),
                    ("d", "By counting Gross Profit inside Financing Cash Flow."),
                ),
                correct_option_id="a",
            ),
        ),
    }


ACCOUNTING_ASSESSMENT_BANK: Mapping[str, tuple[_BankQuestionTemplate, ...]] = _build_accounting_bank()


def has_verified_bank(lesson_id: str) -> bool:
    return lesson_id in ACCOUNTING_ASSESSMENT_BANK


def apply_guided_assessment_case(
    lesson: LessonSpec,
    generated: GeneratedAssessment,
    *,
    seen_question_ids: Sequence[str] = (),
    postclass_items: Sequence[PostClassQuestionItem] = (),
) -> GeneratedAssessment:
    """Replace an ordinary question with an unseen, authored version of the lesson's anchor skill."""
    forms = ASSESSED_CASES.get(lesson.id)
    step = next((step for step in lesson.steps if guided_case_for(step.id) is not None), None)
    if forms is None or step is None:
        return generated

    questions = generated.questions
    postclass_ids = {item.source_chunk_id for item in postclass_items}
    # Keep actual post-class questions and retain at least one existing numeric item.
    numeric_count = sum(question.kind == "numeric" for question in questions)
    replaceable = [
        (index, question)
        for index, question in enumerate(questions)
        if question.source_chunk_id not in postclass_ids and (question.kind != "numeric" or numeric_count > 1)
    ]
    if not replaceable:
        return generated
    index, _ = min(
        replaceable,
        key=lambda item: (
            item[1].remediation_step_id != step.id,
            item[1].kind == "numeric",
            sum(question.remediation_step_id == item[1].remediation_step_id for question in questions) == 1,
        ),
    )

    prefix = f"guided-{lesson.id}-"
    seen_unique = set(seen_question_ids)
    seen_ordinals = [
        int(suffix) for qid in seen_unique if qid.startswith(prefix) and (suffix := qid.removeprefix(prefix)).isdigit()
    ]
    next_form = max(
        max(seen_ordinals, default=0),
        sum(qid.startswith(prefix) for qid in seen_unique),
    )
    form = forms[next_form % len(forms)]
    letters = "abc"
    source_id = next(
        (question.source_chunk_id for question in questions if question.remediation_step_id == step.id), ""
    )
    authored = AssessmentQuestion(
        id=f"{prefix}{next_form + 1}",
        kind="case_mcq",
        prompt=form.prompt,
        topic_label=step.title,
        difficulty="applied",
        options=[
            AssessmentOption(id=letter, label=letter.upper(), text=choice)
            for letter, choice in zip(letters, form.options, strict=True)
        ],
        correct_option_id=letters[form.correct_index],
        hint="Think about which part of the situation changes the result.",
        explanation=form.explanation,
        remediation_step_id=step.id,
        source_chunk_id=source_id,
    )
    return generated.model_copy(update={"questions": [*questions[:index], authored, *questions[index + 1 :]]})


def _materialise_question(
    tmpl: _BankQuestionTemplate,
    lesson: LessonSpec,
    excerpts: Sequence[RetrievedChunk],
    postclass_by_id: Mapping[str, PostClassQuestionItem],
    *,
    variant_suffix: str = "",
) -> AssessmentQuestion:
    remediation_step_id = lesson.step_ids[min(tmpl.step_order, len(lesson.step_ids)) - 1]
    qid = f"{tmpl.id}{variant_suffix}"
    if tmpl.postclass_item_id and tmpl.postclass_item_id in postclass_by_id:
        return _postclass_question(
            postclass_by_id[tmpl.postclass_item_id],
            qid=qid,
            topic_label=tmpl.topic_label,
            difficulty=tmpl.difficulty,
            remediation_step_id=remediation_step_id,
            hint=tmpl.hint,
        )
    chunk_id = _step_chunk_id(tmpl.step_order, lesson, excerpts)
    if tmpl.kind == "numeric":
        return AssessmentQuestion(
            id=qid,
            kind="numeric",
            prompt=tmpl.prompt,
            topic_label=tmpl.topic_label,
            difficulty=tmpl.difficulty,
            options=[],
            correct_option_id=None,
            expected_numeric=tmpl.expected_numeric,
            tolerance_pct=tmpl.tolerance_pct,
            expected_unit=tmpl.expected_unit,
            hint=tmpl.hint,
            explanation=tmpl.explanation,
            remediation_step_id=remediation_step_id,
            source_chunk_id=chunk_id,
        )
    return AssessmentQuestion(
        id=qid,
        kind="case_mcq" if tmpl.kind == "case_mcq" else "mcq",
        prompt=tmpl.prompt,
        topic_label=tmpl.topic_label,
        difficulty=tmpl.difficulty,
        options=[AssessmentOption(id=oid, label=oid.upper(), text=text) for oid, text in tmpl.options],
        correct_option_id=tmpl.correct_option_id,
        expected_numeric=None,
        tolerance_pct=tmpl.tolerance_pct,
        expected_unit="",
        hint=tmpl.hint,
        explanation=tmpl.explanation,
        remediation_step_id=remediation_step_id,
        source_chunk_id=chunk_id,
    )


def build_verified_assessment(
    lesson: LessonSpec,
    excerpts: Sequence[RetrievedChunk],
    postclass_items: Sequence[PostClassQuestionItem] = (),
    *,
    seen_question_ids: Sequence[str] = (),
) -> GeneratedAssessment | None:
    """Select an unseen verified assessment form (Form A, else Form B) matching ``lesson.assessment.question_count``."""
    templates = ACCOUNTING_ASSESSMENT_BANK.get(lesson.id)
    if not templates:
        return None
    postclass_by_id = {item.id: item for item in postclass_items}
    seen = set(seen_question_ids)

    form_a = [t for t in templates if t.form == "A"]
    form_b = [t for t in templates if t.form == "B"]
    unseen_a = [t for t in form_a if t.id not in seen]
    unseen_b = [t for t in form_b if t.id not in seen]

    needed = lesson.assessment.question_count
    if len(unseen_a) >= min(needed, len(form_a)) and not any(t.id in seen for t in form_a):
        chosen = form_a
        suffix = ""
    elif len(unseen_b) >= min(needed, len(form_b)) and not any(t.id in seen for t in form_b):
        chosen = form_b
        suffix = ""
    elif unseen_b:
        chosen = [*unseen_b, *[t for t in unseen_a if t not in unseen_b]]
        suffix = ""
    elif unseen_a:
        chosen = unseen_a
        suffix = ""
    else:
        # Both Form A and Form B seen on earlier attempts: emit Form B with fresh suffix round ID
        round_no = (len(seen) // max(len(form_a), 1)) + 1
        chosen = form_b if round_no % 2 == 0 else form_a
        suffix = f"-r{round_no}"

    # Pad up to `needed` using remaining questions from the opposite form only if needed matches 5
    selected_templates = list(chosen[:needed])
    if len(selected_templates) < needed:
        selected_ids = {t.id for t in selected_templates}
        for extra in templates:
            if extra.id not in selected_ids and extra.id not in seen:
                selected_templates.append(extra)
                selected_ids.add(extra.id)
            if len(selected_templates) >= needed:
                break
        if len(selected_templates) < needed:
            for extra in templates:
                if extra.id not in selected_ids:
                    selected_templates.append(extra)
                    selected_ids.add(extra.id)
                if len(selected_templates) >= needed:
                    break

    questions = [
        _materialise_question(tmpl, lesson, excerpts, postclass_by_id, variant_suffix=suffix)
        for tmpl in selected_templates[:needed]
    ]
    return GeneratedAssessment(
        lesson_id=lesson.id,
        title=lesson.assessment.title,
        pass_threshold=lesson.assessment.pass_threshold,
        questions=questions,
    )
