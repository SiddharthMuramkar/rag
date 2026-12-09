"""The canonical course catalog (SPEC 4.1): 3 tracks, 13 courses and 52 lessons, the single source of truth.

Every MODULE_MAP module is one course of four lessons. A lesson has three or four concept steps, each pairing a
learning objective with a tuned retrieval query and an interactive widget, and ends with a mastery test. The web
curriculum (web/src/lib/curriculum/curriculum.ts) mirrors these ids.

Conventions (ARCHITECTURE 7a), applied by the small builders below so the data stays plain:
  - a lesson id is ``f"{prefix}-{NN}-{slug}"``, e.g. "val-online-01-dcf-wacc";
  - lessons and steps are numbered in the order written; a step id is ``f"{lesson_id}--s{n}"`` and the mastery
    test's step id is ``f"{lesson_id}--exam"``;
  - lesson n of a course requires lesson n - 1; the mastery test is titled ``f"{lesson title} Mastery Test"`` and
    passes at 75%.

Writing a step:
  - ``query`` is tuned against the real corpus: LocalCorpusRetriever, filtered to the course module and
    LESSON_DOC_TYPES, returns at least four passages on the step's topic in its top five. Re-check after editing.
  - ``source`` narrows retrieval to "slide" or "transcript" passages only where that kind is strong; transcript-only
    courses never prefer slides, and SlideDeckViewer steps leave it unset so slide images ("image") stay eligible.
  - ``widget`` is a WidgetName, never LessonAssessmentCard (that is the mastery test); a ValuationCalculator step
    names its ``preset`` (the experiment uses that preset's control labels, ragbot.ai.offline_models.PRESETS).
  - ``experiment`` is a concrete, hands-on prompt that works on what its widget shows: a SlideDeckViewer shows one
    slide, the one the experiment opens, which the step's own query retrieves; an ExcerptComparisonPanel's
    highlighted terms are the renderer's choice, so the experiment never relies on them. ``takeaway`` is one
    finance-accurate sentence.

A mastery test's ``sessions`` are canonical post-class session keys (ARCHITECTURE 7b) of the course's own post-class
tests whose questions match the lesson, and they hold at least one question with a stated answer (only those can be
graded; a test mixes one or two of them with questions generated from the lesson content). The one exception is
statistics-03-correlation-portfolio-risk: the course's correlation exercises (sessions 5 and 5A) are all open
questions, so its test is generated from the lesson content. Courses without post-class documents leave
``sessions`` empty: their tests are generated from the lesson content.

Importing this module builds the frozen models (a few milliseconds) and reads no file.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import NamedTuple

from ragbot.a2ui_contract import CALCULATOR_PRESET_NAMES, WIDGET_NAMES, CalculatorPreset, WidgetName
from ragbot.course.models import (
    CALCULATOR_WIDGET,
    TRACK_IDS,
    AssessmentBlueprint,
    ConceptStepSpec,
    CourseLevel,
    CourseSpec,
    CourseTrackSpec,
    LessonLevel,
    LessonSpec,
    TrackId,
    exam_step_id_for,
    step_id_for,
)
from ragbot.filters import MODULE_MAP, SourceKind

EXAM_WIDGET: WidgetName = "LessonAssessmentCard"  # the mastery test's widget; never a concept step's
NAMED_PRESETS: tuple[CalculatorPreset, ...] = tuple(name for name in CALCULATOR_PRESET_NAMES if name != "custom")


class CatalogError(ValueError):
    """The curriculum graph breaks a catalog rule; ``problems`` lists every rule broken."""

    def __init__(self, problems: Sequence[str]) -> None:
        self.problems = tuple(problems)
        super().__init__("invalid course catalog: " + "; ".join(self.problems))


# ---------------------------------------------------------------------------------------------------------------
# Builders: the data below is written with these; they number, link and validate it
# ---------------------------------------------------------------------------------------------------------------


class _Step(NamedTuple):
    title: str
    objective: str
    query: str
    widget: WidgetName
    experiment: str
    takeaway: str
    preset: CalculatorPreset | None
    source: SourceKind | None


class _Exam(NamedTuple):
    question_count: int
    sessions: tuple[str, ...]
    topics: tuple[str, ...]


class _Lesson(NamedTuple):
    id: str
    title: str
    summary: str
    minutes: int
    level: LessonLevel
    steps: tuple[_Step, ...]
    exam: _Exam


def _step(
    title: str,
    *,
    objective: str,
    query: str,
    widget: WidgetName,
    experiment: str,
    takeaway: str,
    preset: CalculatorPreset | None = None,
    source: SourceKind | None = None,
) -> _Step:
    return _Step(title, objective, query, widget, experiment, takeaway, preset, source)


def _exam(question_count: int, *, sessions: tuple[str, ...] = (), topics: tuple[str, ...]) -> _Exam:
    return _Exam(question_count, sessions, topics)


def _lesson(
    lesson_id: str, title: str, *, summary: str, minutes: int, level: LessonLevel, steps: tuple[_Step, ...], exam: _Exam
) -> _Lesson:
    return _Lesson(lesson_id, title, summary, minutes, level, steps, exam)


def _concept_step(lesson_id: str, order: int, step: _Step) -> ConceptStepSpec:
    return ConceptStepSpec(
        id=step_id_for(lesson_id, order),
        order=order,
        title=step.title,
        learning_objective=step.objective,
        retrieval_query=step.query,
        target_widget=step.widget,
        calculator_preset=step.preset,
        guided_experiment=step.experiment,
        key_takeaway=step.takeaway,
        preferred_source_kind=step.source,
    )


def _course(
    slug: str,
    code: str,
    *,
    track: TrackId,
    title: str,
    short_title: str,
    level: CourseLevel,
    hours: str,
    tagline: str,
    outcome: str,
    lessons: tuple[_Lesson, ...],
) -> CourseSpec:
    built: list[LessonSpec] = []
    for order, lesson in enumerate(lessons, start=1):
        built.append(
            LessonSpec(
                id=lesson.id,
                course_slug=slug,
                order=order,
                title=lesson.title,
                summary=lesson.summary,
                estimated_minutes=lesson.minutes,
                level=lesson.level,
                prerequisites=(built[-1].id,) if built else (),
                steps=tuple(_concept_step(lesson.id, n, step) for n, step in enumerate(lesson.steps, start=1)),
                assessment=AssessmentBlueprint(
                    step_id=exam_step_id_for(lesson.id),
                    title=f"{lesson.title} Mastery Test",
                    question_count=lesson.exam.question_count,
                    postclass_sessions=lesson.exam.sessions,
                    topics=lesson.exam.topics,
                ),
            )
        )
    return CourseSpec(
        slug=slug,
        code=code,
        title=title,
        short_title=short_title,
        track_id=track,
        tagline=tagline,
        outcome=outcome,
        level=level,
        estimated_hours=hours,
        lessons=tuple(built),
    )


# ---------------------------------------------------------------------------------------------------------------
# Tracks (labels, codes and descriptions as in the web COURSE_TRACKS)
# ---------------------------------------------------------------------------------------------------------------

TRACKS: tuple[CourseTrackSpec, ...] = (
    CourseTrackSpec(
        id="foundations",
        code="TRACK 01",
        label="Foundations",
        description=(
            "Financial statements, statistical tools, and time value of money that anchor every downstream model."
        ),
        course_slugs=("accounting", "statistics", "foundations-of-finance"),
    ),
    CourseTrackSpec(
        id="corporate-finance",
        code="TRACK 02",
        label="Corporate Finance",
        description=(
            "First principles of capital allocation: hurdle rates, investment returns, capital structure, and dividend "
            "policy."
        ),
        course_slugs=(
            "corporate-finance-online",
            "corporate-life-cycle",
            "corporate-finance-mba-2025",
            "corporate-finance-ug-2016",
            "corporate-finance-exec-2016",
        ),
    ),
    CourseTrackSpec(
        id="valuation-investing",
        code="TRACK 03",
        label="Valuation & Investing",
        description=(
            "Intrinsic DCF valuation, relative multiples, investment philosophies, and real-world corporate valuation "
            "sessions."
        ),
        course_slugs=(
            "valuation-online",
            "investment-philosophies",
            "valuation-mba-2025",
            "valuation-ug-2025",
            "standalone-videos",
        ),
    ),
)


# ---------------------------------------------------------------------------------------------------------------
# TRACK 01: Foundations
# ---------------------------------------------------------------------------------------------------------------

# ACC-101 accounting: Slides and lecture transcripts; post-class tests with solutions for sessions 2-6 and 2A-6A.
_ACCOUNTING = _course(
    "accounting",
    "ACC-101",
    track="foundations",
    title="Accounting 101",
    short_title="Accounting",
    level="Introductory",
    hours="6 hrs",
    tagline="Read balance sheets, income statements, and cash flows like a valuation analyst — not a bookkeeper.",
    outcome=(
        "Reconcile accrual earnings with cash flows, restate R&D and leases, and measure returns on invested capital."
    ),
    lessons=(
        _lesson(
            "accounting-01-balance-sheet-views",
            "Accounting vs. Financial Balance Sheet",
            summary=(
                "See what an accounting balance sheet really records: assets in place at what was paid for them, an "
                "acquisition plug called goodwill, and a book equity that cannot measure intrinsic value. Then "
                "contrast it with a financial view that also counts growth and the intangibles accounting leaves out."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Dueling Views: Capital Invested, Current Value or Liquidation Value",
                    objective=(
                        "Distinguish the three views of what a balance sheet should measure (the capital invested in "
                        "assets in place, their current value, and their liquidation value) and who holds each one."
                    ),
                    query="balance sheet dueling views record capital invested current value liquidation value",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Start with the Record of Capital Invested column, then read the Current Value and Liquidation "
                        "Value columns, and compare how each would carry a ten-year-old factory: at original cost net "
                        "of depreciation, at today's fair value, or at what it would fetch in a sale today."
                    ),
                    takeaway=(
                        "A balance sheet is most useful as a record of the capital invested in assets in place, but "
                        "the drift toward fair value has left most balance sheets measuring neither invested capital "
                        "nor current value cleanly."
                    ),
                ),
                _step(
                    "Goodwill: The Acquisition Plug",
                    objective=(
                        "Calculate goodwill as the price paid in an acquisition minus the target's asset value (a "
                        "dressed-up book value), and explain why it is a plug that records a premium paid rather than "
                        "an asset that earns cash flows."
                    ),
                    query="goodwill acquisition premium price paid book value plug intangible assets",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Price Paid chip and the Target Asset Value chip in the goodwill formula, then "
                        "rework the substitution with a price $1 billion higher and confirm that goodwill rises by "
                        "exactly $1 billion with no new cash flows behind it."
                    ),
                    takeaway=(
                        "Goodwill is the premium paid over an acquired company's dressed-up book value, a plug that "
                        "keeps the balance sheet balanced, so it tells you what was paid for past acquisitions, not "
                        "what any asset is worth, and an impairment is a delayed admission that the price was too high."
                    ),
                ),
                _step(
                    "Why Book Equity Is Not Intrinsic Value",
                    objective=(
                        "Explain why shareholders' equity on the balance sheet, shaped by company age, capitalization "
                        "rules and buybacks, cannot measure what the equity is worth and can even turn negative."
                    ),
                    query="shareholders equity book equity negative buybacks retained earnings measure value",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether a profitable company with negative book equity must be in "
                        "financial trouble before you check it, then open the hint to see how years of large buybacks "
                        "can push book equity below zero."
                    ),
                    takeaway=(
                        "Book equity is the cumulated history of equity raised and earnings retained, less dividends "
                        "and buybacks, so it is skewed by age, accounting rules and buybacks and is not a measure of "
                        "the intrinsic value of equity."
                    ),
                ),
                _step(
                    "What the Balance Sheet Leaves Out: Growth and Intangibles",
                    objective=(
                        "Identify the value a balance sheet misses, from a young company's future growth to a mature "
                        "company's brand name, and explain how a financial balance sheet adds growth assets."
                    ),
                    query="balance sheet future growth intangible assets not reflected brand name off books",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the Peloton, Coca-Cola and Dr. Reddy's columns in turn and stop at the Missing from the "
                        "Balance Sheet row: future growth for the young company, the brand name for the mature one, "
                        "and research-built intangibles for the drug maker."
                    ),
                    takeaway=(
                        "An accounting balance sheet records assets in place at what was paid for them, so the value "
                        "of future growth and of internally built intangibles never appears; a financial balance sheet "
                        "counts assets in place and growth assets at what they are worth."
                    ),
                ),
            ),
            exam=_exam(
                4,
                sessions=("3", "3A"),
                topics=("Balance sheet views", "Goodwill", "Book equity", "Growth and intangibles"),
            ),
        ),
        _lesson(
            "accounting-02-earnings-to-cash-flow",
            "Accrual Earnings to Cash Flow Bridge",
            summary=(
                "Walk accrual earnings down the income statement, then bridge net income to the cash a business "
                "actually generates and to the dividends it could have afforded to pay."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Accrual Earnings: Revenues Down to Net Income",
                    objective=(
                        "Trace how an income statement moves from revenues through cost of goods sold, operating "
                        "expenses, interest and taxes to net income, recording revenues when earned and expenses when "
                        "incurred rather than when cash changes hands."
                    ),
                    query="accrual income statement revenues gross profit operating profit net income",
                    source="slide",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click each bar from Revenues down to Net Income, pausing on the Gross Profit and Operating "
                        "Profit subtotals, and sort every deduction into an operating expense or a financing expense."
                    ),
                    takeaway=(
                        "Operating profit measures the profitability of the business before financing costs, while net "
                        "income is what is left for equity investors after interest and taxes, and both are accrual "
                        "measures, not cash flows."
                    ),
                ),
                _step(
                    "From Net Income to Cash Flow from Operations",
                    objective=(
                        "Convert net income into cash flow from operations by adding back non-cash charges such as "
                        "depreciation and adjusting for changes in non-cash working capital."
                    ),
                    query="operating cash flow net income depreciation non-cash working capital change",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the Depreciation add-back bar, then the Increase in Inventory and Increase in Accounts "
                        "Payable bars, and watch inventory tie up cash while payables free it up on the way to cash "
                        "flow from operations."
                    ),
                    takeaway=(
                        "Cash flow from operations starts with net income, adds back non-cash charges like "
                        "depreciation, and subtracts increases in non-cash working capital such as inventory and "
                        "receivables, which tie up cash."
                    ),
                ),
                _step(
                    "Three Sections of Cash Flow Across the Life Cycle",
                    objective=(
                        "Read the operating, investing and financing sections of a statement of cash flows and predict "
                        "their signs for a young growth company and for a mature company."
                    ),
                    query="statement cash flows operating investing financing young mature company",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Young Growth Company column with the Mature Company column and check the signs: "
                        "operating cash flow flips from negative to positive and financing cash flow flips from "
                        "capital raised to cash returned, while investing cash flow stays negative."
                    ),
                    takeaway=(
                        "A young growth company typically burns operating cash, invests heavily and raises new "
                        "capital, while a mature company generates operating cash, keeps reinvesting and returns cash "
                        "to investors through dividends and buybacks."
                    ),
                ),
                _step(
                    "Potential Dividends: Free Cash Flow to Equity",
                    objective=(
                        "Compute free cash flow to equity, the potential dividend, from cash flow from operations, "
                        "capital expenditures net of divestitures, cash acquisitions, and the net cash flow from debt."
                    ),
                    query="potential dividends free cash flow equity net income capital expenditures debt",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Capital Expenditures chip and the Net Debt Cash Flow chip, then rework the "
                        "substitution with $50 million more of capital expenditures and confirm that free cash flow to "
                        "equity drops by the same $50 million."
                    ),
                    takeaway=(
                        "Free cash flow to equity, cash flow from operations minus capital expenditures (net of "
                        "divestitures) and cash acquisitions, plus debt raised and minus debt repaid, is the potential "
                        "dividend: what a company could have returned to shareholders, whether or not it did."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2", "2A", "4", "4A"),
                topics=(
                    "Accrual accounting",
                    "Income statement",
                    "Cash flow from operations",
                    "Free cash flow to equity",
                ),
            ),
        ),
        _lesson(
            "accounting-03-capitalizing-rd-leases",
            "Capitalizing R&D & Leases",
            summary=(
                "Classify expenses the way a financial analyst would, then restate R&D as a capital expense and leases "
                "as debt, and see what those corrections do to operating income, debt and invested capital."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Operating, Financing or Capital Expense?",
                    objective=(
                        "Classify an expense as operating, financing or capital by asking whether its benefits arrive "
                        "this period or over many years, and spot the two big misclassifications: R&D and leases."
                    ),
                    query="classifying expenses operating financing capital expenses benefits many years",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Look down the Capital Expense column and check which rows belong there by their economics but "
                        "are expensed by accountants: R&D, brand-building advertising, recruiting and training, and "
                        "customer acquisition costs."
                    ),
                    takeaway=(
                        "An expense whose benefits last many years is a capital expense whatever accountants call it, "
                        "so R&D and similar long-lived investments belong on the balance sheet, and lease commitments "
                        "belong with debt."
                    ),
                ),
                _step(
                    "Capitalizing R&D: Amgen's Research Asset",
                    objective=(
                        "Capitalize R&D by choosing an amortizable life, amortizing past R&D, and adjusting operating "
                        "income by adding back current R&D and subtracting the amortization."
                    ),
                    query="capitalizing R&D amortizable life amortization unamortized research asset operating income",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the R&D Add-Back bar ($3.03 billion) and the Amortization of Past R&D bar ($1.694 "
                        "billion) to see why Amgen's operating income rises by about $1.34 billion, and why the gap "
                        "would shrink to nothing if its R&D had stopped growing."
                    ),
                    takeaway=(
                        "Capitalizing R&D adds current R&D back to operating income and subtracts the amortization of "
                        "past R&D, so a company with growing R&D looks more profitable, and its unamortized R&D "
                        "becomes an asset that also raises book equity and invested capital."
                    ),
                ),
                _step(
                    "Leases Are Debt",
                    objective=(
                        "Convert lease commitments into debt by discounting them at the pre-tax cost of debt, and "
                        "record the matching lease asset, its depreciation and the interest expense."
                    ),
                    query="lease commitments debt present value pre-tax cost debt lease asset",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Pre-Tax Cost of Debt chip and the Lease Commitment chips, then follow the "
                        "substitution that discounts ten years of Nordstrom's lease payments at 4.7% into about $2.12 "
                        "billion of lease debt."
                    ),
                    takeaway=(
                        "Lease commitments are contractual obligations just like debt, so their present value at the "
                        "pre-tax cost of debt counts as debt, and since 2019 both GAAP and IFRS bring them onto the "
                        "balance sheet."
                    ),
                ),
                _step(
                    "What Capitalizing Changes",
                    objective=(
                        "Predict how capitalizing R&D and leases changes operating income, net income, taxes, debt, "
                        "invested capital and book equity."
                    ),
                    query="capitalize R&D leases operating income goes up net income unchanged taxes",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Capitalize Leases column with the Capitalize R&D column and track the Operating "
                        "Income, Net Income, Debt and Invested Capital rows: leases add debt and assets while net "
                        "income barely moves, and R&D adds invested capital and book equity."
                    ),
                    takeaway=(
                        "Capitalizing leases raises debt, assets and usually operating income while leaving net income "
                        "and taxes roughly unchanged, and capitalizing R&D raises invested capital and book equity, so "
                        "returns on capital and debt ratios must be recomputed after both."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "5A"),
                topics=("Expense classification", "Capitalizing R&D", "Lease debt", "Restated financials"),
            ),
        ),
        _lesson(
            "accounting-04-ratios-roic",
            "Ratios, ROIC & Statement Analysis",
            summary=(
                "Turn financial statements into the ratios that matter: profit margins, invested capital, returns on "
                "equity and on capital that respect the consistency rule, and the ratios that signal default risk."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Profit Margins: Gross, Operating, EBITDA and Net",
                    objective=(
                        "Compute gross, operating, EBITDA and net margins, and read what the gaps between them say "
                        "about a company's cost structure and its stage in the life cycle."
                    ),
                    query="operating margin gross margin net margin EBITDA margin profitability ratios",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Young Company column with the Mature Company column on the Gross Margin and "
                        "Operating Margin rows: a high gross margin with a negative operating margin can improve "
                        "quickly once revenues outgrow fixed operating costs."
                    ),
                    takeaway=(
                        "The gap between gross and operating margins reflects operating costs beyond production, so a "
                        "young company with high gross margins but negative operating margins can see profits improve "
                        "rapidly as revenues grow and economies of scale kick in."
                    ),
                ),
                _step(
                    "Building Invested Capital",
                    objective=(
                        "Build invested capital from book equity plus debt, including lease debt, minus cash, and "
                        "explain why cash is netted out."
                    ),
                    query="invested capital book equity debt minus cash return invested capital",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the Book Equity, Debt, Lease Debt and Cash bars in turn, and watch cash come out "
                        "because cash and marketable securities are not invested in the company's operations, leaving "
                        "the capital that is."
                    ),
                    takeaway=(
                        "Invested capital, book equity plus debt (including lease debt) minus cash, measures the "
                        "capital tied up in operating assets, which makes it the right denominator for a return on "
                        "capital."
                    ),
                ),
                _step(
                    "ROE, ROIC and the Consistency Rule",
                    objective=(
                        "Compute return on equity and return on invested capital, match each numerator to its "
                        "denominator, and decompose pre-tax return on capital into operating margin times "
                        "sales-to-capital turnover."
                    ),
                    query="accounting returns return equity return invested capital consistency rule",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Operating Margin chip and the Sales to Invested Capital chip, then follow the "
                        "substitution and confirm that a 10% operating margin times a turnover of 1.5 gives a 15% "
                        "pre-tax return on invested capital."
                    ),
                    takeaway=(
                        "Return on equity divides net income by book equity and return on invested capital divides "
                        "after-tax operating income by invested capital; pairing an equity numerator with a firm "
                        "denominator breaks the consistency rule and produces a meaningless return."
                    ),
                ),
                _step(
                    "Debt Ratios, Coverage and Default Risk",
                    objective=(
                        "Assess default risk with interest coverage and debt-to-EBITDA ratios, and recognize that "
                        "book-value debt ratios can differ sharply from market-value ones."
                    ),
                    query="debt ratio interest coverage ratio default risk liquidity EBITDA",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on what an interest coverage ratio of 1.5 tells a lender before you check "
                        "it, then open the hint to see that a one-third drop in operating income would leave just "
                        "enough to cover the interest bill."
                    ),
                    takeaway=(
                        "Interest coverage (operating income divided by interest expense) and debt to EBITDA measure "
                        "the cushion a company has for its debt payments, and the thinner that cushion, the greater "
                        "the default risk."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6", "6A"),
                topics=("Profit margins", "Invested capital", "ROE and ROIC", "Default risk ratios"),
            ),
        ),
    ),
)


# STAT-102 statistics: Slides and lecture transcripts; post-class tests with solutions for sessions 1-6 and 2A-6B.
_STATISTICS = _course(
    "statistics",
    "STAT-102",
    track="foundations",
    title="Statistics 101",
    short_title="Statistics",
    level="Introductory",
    hours="5 hrs",
    tagline="Distributions, correlations, and regressions built for noisy financial data and beta estimation.",
    outcome="Estimate regressions, test significance, and read skewed market distributions.",
    lessons=(
        _lesson(
            "statistics-01-return-distributions",
            "Return Distributions, Skewness & Fat Tails",
            summary=(
                "Describe historical returns on stocks, bonds and bills with means, medians and standard deviations, "
                "then measure the skewness and fat tails that make financial returns depart from the normal "
                "distribution."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Describing Returns: Stocks, Bonds and Bills",
                    objective=(
                        "Compare the mean, median, standard deviation and skewness of annual returns on US stocks, "
                        "Treasury bonds and Treasury bills from 1928 to 2020."
                    ),
                    query="historical returns stocks bills bonds mean median standard deviation skewness",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Start with the Stocks column and compare its mean of 11.64% with its median of 14.22%, then "
                        "do the same for T. Bonds (5.21% versus 3.29%), and connect each gap to the sign of the "
                        "Skewness row."
                    ),
                    takeaway=(
                        "When the mean sits below the median, as it does for stocks (11.64% versus 14.22%, skewness of "
                        "-0.42), a tail of bad years is pulling the average down; when the mean sits above the median, "
                        "as for Treasury bonds, the long tail runs to the right."
                    ),
                ),
                _step(
                    "Shapes of Distributions: Skewed and Fat-Tailed",
                    objective=(
                        "Recognize negatively skewed, positively skewed (lognormal) and fat-tailed distributions by "
                        "their shapes, and explain why data bounded on one side tends to be skewed."
                    ),
                    query="distribution shapes negative skew lognormal positive skew bounded data fat tails",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled Positive Skew: Log Normal Distribution, find the long right tail where "
                        "the extreme values sit, and explain why data with a floor of zero but no ceiling, such as "
                        "stock prices, is skewed this way."
                    ),
                    takeaway=(
                        "Data bounded on one side, like stock prices that cannot fall below zero, tends to be skewed, "
                        "and distributions with frequent extreme values have fat tails that a normal distribution "
                        "understates."
                    ),
                ),
                _step(
                    "Measuring Skewness and Kurtosis",
                    objective=(
                        "Interpret skewness as a measure of asymmetry and kurtosis as a measure of how often extreme "
                        "values occur, judging kurtosis against the normal distribution's value of 3."
                    ),
                    query="skewness kurtosis asymmetry extreme values fat tails leptokurtic excess kurtosis",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Skewness chip and then the Kurtosis chip, and use the worked example to confirm "
                        "that the Treasury bond kurtosis of 4.52 is an excess kurtosis of 1.52, a sign of fatter tails "
                        "than a normal distribution, while stocks, at 3.005, sit almost exactly on normal."
                    ),
                    takeaway=(
                        "Skewness measures whether extreme deviations fall above or below the mean, and kurtosis "
                        "measures how often extreme values occur; a normal distribution has kurtosis of 3, so excess "
                        "kurtosis above zero signals fat tails."
                    ),
                ),
                _step(
                    "Testing for Normality: Disney, Apple and the S&P 500",
                    objective=(
                        "Read normality test results, from Shapiro-Wilk p-values to Q-Q plots, to decide whether a "
                        "return series can be treated as normally distributed."
                    ),
                    query="testing normality stock returns normal distribution fat tails daily returns",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Start with the Disney Annual column and read its Shapiro-Wilk p-value (0.218, so normality "
                        "cannot be rejected), then move to the Apple Annual column (0.028, rejected at 5%) and the S&P "
                        "500 Daily column, where normality is rejected outright."
                    ),
                    takeaway=(
                        "Normality is a hypothesis to test, not a default: Disney's annual returns pass, but Apple's "
                        "annual returns and the S&P 500's daily returns fail, so a model that assumes normality can "
                        "understate the odds of extreme moves."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("3", "3A", "4", "4A"),
                topics=("Descriptive statistics", "Skewness", "Kurtosis and fat tails", "Normality tests"),
            ),
        ),
        _lesson(
            "statistics-02-linear-regression",
            "Linear Regression, Slope & R-Squared",
            summary=(
                "Fit a best-fit line through a scatter plot, read its intercept, slope and R-squared, judge which "
                "coefficients are statistically significant, and use a regression to make, and question, a prediction."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "The Best-Fit Line: Intercept and Slope",
                    objective=(
                        "Explain how ordinary least squares picks the line that minimizes squared distances, and "
                        "interpret the intercept and slope of Disney's monthly returns regressed on S&P 500 returns."
                    ),
                    query="best fit line ordinary least squares intercept slope scatter plot",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Intercept chip (0.0071) and the Slope chip (1.2517) in Return on Disney = 0.0071 + "
                        "1.2517 × Return on Market, then use the worked example to predict Disney's return in a month "
                        "when the market rises 2% (about 3.2%)."
                    ),
                    takeaway=(
                        "In an OLS regression the slope measures how much the dependent variable moves for each unit "
                        "change in the independent variable, so Disney's slope of 1.25 says it has moved about 1.25% "
                        "for every 1% move in the S&P 500."
                    ),
                ),
                _step(
                    "Reading the Output: R-Squared, t-Statistics and p-Values",
                    objective=(
                        "Read a regression's R-squared, coefficient t-statistics and p-values to judge how well it "
                        "fits and whether each independent variable is statistically significant."
                    ),
                    query="Disney regression output R squared correlation t statistic p value",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "In the Disney regression column, compare the R-squared of 0.734 with the square of the 0.857 "
                        "correlation, then read the t-statistic row: anything above about 2 means the coefficient is "
                        "significantly different from zero."
                    ),
                    takeaway=(
                        "R-squared, the square of the correlation in a simple regression, measures how much of the "
                        "variation the line explains, while a t-statistic above about 2 (a p-value below 5%) says a "
                        "coefficient is significantly different from zero."
                    ),
                ),
                _step(
                    "Regression and Prediction: Earnings Yields and T-Bond Rates",
                    objective=(
                        "Use a regression of the earnings-to-price ratio on the T-bond rate to predict the earnings "
                        "yield, and compare the prediction with the actual value to judge whether stocks look cheap or "
                        "expensive."
                    ),
                    query="predicted earnings yield T.Bond rate regression stocks overvalued",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Intercept (3.457%) and Slope (0.530) chips in Predicted E/P = 3.457% + 0.530 × "
                        "T.Bond Rate, then rework the substitution at a 2% T-bond rate (4.517%) and at 3% (5.047%), "
                        "and compare both with the actual 3.68% earnings yield."
                    ),
                    takeaway=(
                        "With the T-bond rate at 2%, the regression predicted an earnings yield of 4.52%, well above "
                        "the actual 3.68%, so stocks were priced richly relative to the historical relationship, a "
                        "verdict only as reliable as the regression behind it."
                    ),
                ),
                _step(
                    "Multiple Regression and Multicollinearity",
                    objective=(
                        "Recognize multicollinearity when independent variables are correlated with each other, and "
                        "explain why it blurs the coefficients without hurting the regression's predictions."
                    ),
                    query=(
                        "multicollinearity independent variables correlated multiple regression coefficients "
                        "predictions"
                    ),
                    source="slide",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on what happens to a multiple regression's predictions when two of its "
                        "independent variables are highly correlated before you check it, then open the hint on "
                        "variance inflation factors above 5."
                    ),
                    takeaway=(
                        "Multicollinearity reduces the precision of individual coefficients but generally does not "
                        "hurt the regression's predictions, so a variance inflation factor above 5 is a warning not to "
                        "over-read any single coefficient."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "5A", "5B"),
                topics=(
                    "Best-fit line",
                    "R-squared",
                    "Statistical significance",
                    "Regression prediction",
                    "Multicollinearity",
                ),
            ),
        ),
        _lesson(
            "statistics-03-correlation-portfolio-risk",
            "Covariance, Correlation & Portfolio Risk",
            summary=(
                "Measure how two variables move together with covariance and correlation, resist reading causation "
                "into correlation, and use a stock's co-movement with the market to measure the risk it adds to a "
                "diversified portfolio."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Covariance: Do Two Variables Move Together?",
                    objective=(
                        "Interpret the sign of a covariance and explain why its size, such as 0.00337 for Disney and "
                        "the S&P 500, cannot by itself tell you whether the co-movement is strong."
                    ),
                    query="covariance two variables move together positive negative not bounded",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the deviation chips (each return minus its average) in the covariance formula, then "
                        "follow the worked example for Disney and the S&P 500 and note that a positive 0.00337 gives "
                        "the direction of the co-movement but not its strength."
                    ),
                    takeaway=(
                        "A positive covariance says two variables tend to move in the same direction, but because "
                        "covariance is not standardized, its size cannot tell you whether the relationship is strong "
                        "or weak."
                    ),
                ),
                _step(
                    "Correlation: Covariance on a Common Scale",
                    objective=(
                        "Standardize a covariance by dividing it by both standard deviations to get a correlation "
                        "coefficient, and interpret values between -1 and +1."
                    ),
                    query="correlation coefficient bounded covariance standardized Disney S&P 500",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Correlation column with the Covariance column for Disney and the S&P 500 (0.857 "
                        "versus 0.00337, bounded versus unbounded), then read the 12.65 t-statistic that makes the "
                        "correlation significant."
                    ),
                    takeaway=(
                        "Correlation divides covariance by the product of the two standard deviations, so it is "
                        "bounded between -1 and +1 and comparable across pairs, and Disney's 0.857 with the S&P 500, "
                        "with a t-statistic of 12.65, is both strong and statistically significant."
                    ),
                ),
                _step(
                    "Correlation Is Not Causation",
                    objective=(
                        "Explain why two correlated variables may both be driven by a third factor, and why "
                        "correlations estimated from past data may not hold in the future."
                    ),
                    query="correlation causation spurious past versus future correlations",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether a strong correlation between two variables proves that one "
                        "causes the other before you check it, then open the hint on third variables and on past "
                        "correlations that fail to persist."
                    ),
                    takeaway=(
                        "Correlation measures co-movement, not causation, and correlations estimated from the past can "
                        "shift, so a strong historical correlation needs an economic story and a stability check "
                        "before you rely on it."
                    ),
                ),
                _step(
                    "Portfolio Risk: Co-Movement with the Market",
                    objective=(
                        "Explain why, for a diversified investor, a stock's risk is the risk it adds to the market "
                        "portfolio, and measure it with the slope of a regression of its returns on market returns."
                    ),
                    query="risk investment moves market portfolio regression Disney returns S&P 500 slope",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Covariance with the Market chip and the Variance of the Market chip in Slope = "
                        "Cov(Stock, Market) / Var(Market), then use the worked example to see why Disney's slope of "
                        "1.25 marks it as riskier than the average stock, whose slope is 1."
                    ),
                    takeaway=(
                        "To an investor who holds the diversified market portfolio, a stock's risk is how much it "
                        "moves with the market, which a regression captures in its slope: the stock's covariance with "
                        "the market divided by the market's variance."
                    ),
                ),
            ),
            exam=_exam(
                4,
                sessions=("5", "5A"),
                topics=("Covariance", "Correlation", "Correlation versus causation", "Market risk"),
            ),
        ),
        _lesson(
            "statistics-04-market-noise",
            "Statistical Noise in Market Data",
            summary=(
                "Separate sampling bias from sampling noise, measure noise with standard errors, see how the choice of "
                "time period can create or erase a finding, and test whether the market's up days are just a coin toss."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Bias Versus Noise in Samples",
                    objective=(
                        "Distinguish sampling bias (exclusion, self-selection, non-response and survivorship) from "
                        "sampling noise, the random error that shrinks as a sample grows."
                    ),
                    query="sampling bias sampling noise survivorship bias coin toss sample size",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether a study of hedge fund returns that starts with the funds still "
                        "operating in 2020 suffers from bias or from noise before you check it, then open the hint on "
                        "survivorship bias."
                    ),
                    takeaway=(
                        "Bias pushes results in one direction and does not go away with more data, while noise is "
                        "random error that shrinks as the sample grows, so a large biased sample is still wrong."
                    ),
                ),
                _step(
                    "Standard Errors: How Noise Shrinks with Sample Size",
                    objective=(
                        "Compute the standard error of a mean as the standard deviation divided by the square root of "
                        "the sample size, and use plus or minus two standard errors as a 95% range."
                    ),
                    query="standard error average return range two standard errors confidence stocks",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the cell for a 20% standard deviation and 25 years of data (a 4% standard error), then "
                        "move along the row to 100 years (2%) and down to a 10% standard deviation, and notice that "
                        "quadrupling the sample only halves the noise."
                    ),
                    takeaway=(
                        "The standard error of a mean is the standard deviation divided by the square root of the "
                        "number of observations, so even 93 years of stock returns with a 19.49% standard deviation "
                        "leave a standard error of about 2% on the 11.64% average."
                    ),
                ),
                _step(
                    "Time-Period Bias: The Vanishing Small-Cap Premium",
                    objective=(
                        "Show how the choice of time period can create or erase a finding, using the small-cap premium "
                        "measured from 1927 to 1980, since 1980, and over 1927 to 2020."
                    ),
                    query="time sampling bias small cap premium period",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Start with the 1927 to 1980 column (small caps beat the market by 6.56% a year after "
                        "adjusting for risk), then the post-1980 column (0.53% a year worse), and compare both with "
                        "the 3.54% headline premium for 1927 to 2020."
                    ),
                    takeaway=(
                        "A finding that depends on the period you sample is fragile: small caps beat the market by "
                        "6.56% a year from 1927 to 1980 but have lagged it by 0.53% a year since, so the 3.54% "
                        "full-period premium is mostly history."
                    ),
                ),
                _step(
                    "Is the Market a Coin Toss? Testing Up Days",
                    objective=(
                        "Test whether the share of up days in the S&P 500 differs from 50% using the standard error of "
                        "a proportion, and explain why the result need not hold in future periods."
                    ),
                    query="random walk up days down days probability standard error market",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the p chip (0.5) and the n chip (1,257 trading days) in Standard Error = √(p × (1 - p) "
                        "/ n), confirm the 1.41% result, and check that the 55.69% share of up days sits about four "
                        "standard errors above 50%."
                    ),
                    takeaway=(
                        "With 700 up days out of 1,257 (55.69%) and a standard error of 1.41%, the 95% range of 52.87% "
                        "to 58.51% excludes 50%, so the 50:50 hypothesis is rejected for 2016 to 2020, but that does "
                        "not make future up days more likely."
                    ),
                ),
            ),
            exam=_exam(
                5,
                # Sessions 6 and 6A ask about random walks without an answer key; their keyed items are off-topic.
                sessions=("2", "2A"),
                topics=("Sampling bias", "Sampling noise", "Standard error", "Time-period bias", "Random walk test"),
            ),
        ),
    ),
)


# FIN-103 foundations-of-finance: Slides and lecture transcripts; post-class tests with solutions for sessions 2-12.
_FOUNDATIONS_OF_FINANCE = _course(
    "foundations-of-finance",
    "FIN-103",
    track="foundations",
    title="Foundations of Finance",
    short_title="Foundations",
    level="Introductory",
    hours="7 hrs",
    tagline="Time value of money, bond pricing, diversification, and the CAPM from first principles.",
    outcome="Price cash flows across time and link risk premia to expected returns.",
    lessons=(
        _lesson(
            "foundations-01-time-value-discounting",
            "Time Value of Money & Discounting",
            summary=(
                "Learn why a dollar today is worth more than a dollar tomorrow, then discount and compound single cash "
                "flows, adjust for compounding frequency, and value annuities and growing perpetuities."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Cash Flows on a Time Line",
                    objective=(
                        "Lay out cash flows on a time line and discount each one back to today, explaining the three "
                        "reasons a dollar tomorrow is worth less than a dollar today."
                    ),
                    query="time line cash flows present value discounting discount rate future value compounding",
                    source="slide",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "On the time line of $100 received at the end of each of the next four years, slide Discount "
                        "Rate (%) from 4% to 12% and watch the year-4 present value bar shrink from $85.48 to $63.55 "
                        "while the year-1 bar falls only from $96.15 to $89.29."
                    ),
                    takeaway=(
                        "A dollar tomorrow is worth less than a dollar today because people prefer current "
                        "consumption, inflation erodes purchasing power and future cash flows are uncertain, so each "
                        "future cash flow is divided by (1 + r) once for every period it waits."
                    ),
                ),
                _step(
                    "Present Value and Future Value of a Single Cash Flow",
                    objective=(
                        "Compute the present value and future value of a single cash flow, and see how sharply both "
                        "respond to the rate over long horizons."
                    ),
                    query="present value simple cash flow future value compounding discounting power",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="tvm_pv_fv",
                    experiment=(
                        "Keep Cash flow at $100 and Years at 10, then slide Discount rate from 4% to 12% and watch the "
                        "present value fall from $67.56 to $32.20 while the future value climbs from $148.02 to "
                        "$310.58."
                    ),
                    takeaway=(
                        "Present value, CF/(1 + r)^n, and future value, CF × (1 + r)^n, are mirror images, and over "
                        "long horizons small changes in the rate produce large changes in value, which is why the "
                        "power of compounding and discounting is so often underestimated."
                    ),
                ),
                _step(
                    "Compounding Frequency and the Effective Annual Rate",
                    objective=(
                        "Convert a stated annual rate into an effective annual rate for semiannual, monthly, daily and "
                        "continuous compounding."
                    ),
                    query="effective annual rate compounding frequency semiannual monthly daily continuous",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the compounding periods chip (m) in Effective Annual Rate = (1 + r/m)^m - 1, then "
                        "follow the worked substitution for a 10% stated rate as m goes from 1 to 2, 12 and 365, and "
                        "watch the effective rate climb from 10.00% to 10.25%, 10.47% and 10.5156%."
                    ),
                    takeaway=(
                        "The more often a stated rate compounds, the higher the effective annual rate, so a 10% rate "
                        "compounded monthly is really 10.47%, and continuous compounding caps the effect at e^r - 1, "
                        "or 10.5171%."
                    ),
                ),
                _step(
                    "Annuities and Growing Perpetuities",
                    objective=(
                        "Value a level annuity and a growing perpetuity, and explain why the growth rate in a "
                        "perpetuity must stay below the discount rate."
                    ),
                    query="annuity perpetuity growing perpetuity cash flow next year growth rate forever",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="tvm_pv_fv",
                    experiment=(
                        "Set Cash flow to $100, Discount rate to 8% and Years to 10, note the $671.01 annuity present "
                        "value, then slide Growth rate from 0% to 6% and watch the growing perpetuity value rise from "
                        "$1,250 to $5,000, and vanish once growth reaches 8%."
                    ),
                    takeaway=(
                        "A growing perpetuity is worth next year's cash flow divided by (r - g), so its value explodes "
                        "as g approaches r, which is why a growth rate that lasts forever must stay below the discount "
                        "rate and, in practice, at or below the risk-free rate."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6",),
                topics=("Present value", "Future value", "Compounding frequency", "Annuities", "Growing perpetuities"),
            ),
        ),
        _lesson(
            "foundations-02-bond-pricing",
            "Bond Pricing, Yield & Duration",
            summary=(
                "Price a bond as the present value of its coupons and face value, connect its price to its yield to "
                "maturity, see why longer and lower-coupon bonds swing more with interest rates, and add a default "
                "spread for credit risk."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "A Bond as a Time Line of Promised Cash Flows",
                    objective=(
                        "Value a default-free, fixed-rate bond by discounting its coupons and face value at the "
                        "risk-free rate."
                    ),
                    query="fixed rate riskfree bond coupons face value discount riskfree rate",
                    source="slide",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "On the time line of a 10-year Treasury bond paying a 3% coupon ($30 a year plus $1,000 at "
                        "maturity), slide Discount Rate (%) from 2% to 4% and watch the total present value fall from "
                        "$1,089.83 to $918.89, with the final $1,030 bar losing the most."
                    ),
                    takeaway=(
                        "A bond's price is the present value of its coupons and face value, so a 3% coupon Treasury "
                        "trades above par when the market rate is 2% and below par once the rate rises above 3%."
                    ),
                ),
                _step(
                    "Price, Yield to Maturity and Current Yield",
                    objective=(
                        "Relate a bond's price to its yield to maturity, the discount rate that makes the present "
                        "value of its cash flows equal its price, and distinguish it from the current yield."
                    ),
                    query="yield to maturity current yield coupon bond price above par below par",
                    widget="ValuationCalculator",
                    preset="bond_valuation",
                    experiment=(
                        "Set Coupon rate to 5% and Years to maturity to 10, then slide Yield to maturity from 3% to 8% "
                        "and watch the bond price fall from about $1,170.60 through exactly $1,000 at 5% to about "
                        "$798.70, while the current yield climbs from 4.27% to 6.26%."
                    ),
                    takeaway=(
                        "Bond prices move inversely to yields: a bond trades at a premium when its yield to maturity "
                        "is below its coupon rate, at par when the two match, and at a discount when the yield is "
                        "above the coupon rate."
                    ),
                ),
                _step(
                    "Interest Rate Risk: Maturity, Coupon and Duration",
                    objective=(
                        "Explain why longer-maturity and lower-coupon bonds are more sensitive to interest rate "
                        "changes, the idea that duration measures, and why price changes are asymmetric (convexity)."
                    ),
                    query="interest rate risk bond prices longer maturity lower coupon more sensitive",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="bond_valuation",
                    experiment=(
                        "Set Coupon rate to 5% and Yield to maturity to 5%, then raise Yield to maturity to 6% once "
                        "with Years to maturity at 5 and once at 30: the 5-year bond drops about 4.2% (to $957.88) "
                        "while the 30-year bond drops about 13.8% (to $862.35). Next set Coupon rate to 2%, keep 30 "
                        "years, and repeat the move from 5% to 6%: the price falls about 16.6%, from $538.83 to "
                        "$449.41. Finally rebuild the lecture's bond (Coupon rate 3%, Years to maturity 10, Yield to "
                        "maturity 2.5%: $1,043.76) and move Yield to maturity to 3.5% ($958.42, down 8.18%) and then "
                        "to 1.5% ($1,138.33, up 9.06%): the price gains more than it loses, which is convexity."
                    ),
                    takeaway=(
                        "The longer a bond's maturity and the lower its coupon, the further away its cash flows sit "
                        "and the more its price moves when rates change, which is what duration, the "
                        "present-value-weighted average time to a bond's cash flows, measures."
                    ),
                ),
                _step(
                    "Default Risk and the Default Spread",
                    objective=(
                        "Price a corporate bond by discounting its promised cash flows at the risk-free rate plus a "
                        "default spread that widens as the bond rating falls."
                    ),
                    query="default spread bond rating riskfree rate corporate bond default risk",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Risk-Free Rate chip (2.5%) and the Default Spread chip (1.75% for a BBB rating in "
                        "January 2017), then follow the substitution that discounts a 3% coupon, 10-year bond at 4.25% "
                        "to a price of $899.87."
                    ),
                    takeaway=(
                        "A bond with default risk is priced by discounting its promised cash flows at the risk-free "
                        "rate plus a default spread, so a downgrade that widens the spread lowers the bond's price "
                        "even if market interest rates do not move."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7",),
                topics=("Bond pricing", "Yield to maturity", "Interest rate risk", "Duration", "Default spreads"),
            ),
        ),
        _lesson(
            "foundations-03-diversification-market-risk",
            "Risk, Diversification & Market Risk",
            summary=(
                "See why risk-averse investors demand a premium for bearing risk, how diversifying across imperfectly "
                "correlated investments cuts portfolio risk, and why only market risk, the risk a diversified marginal "
                "investor cannot shed, earns a reward."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Risk Aversion and the Risk Premium",
                    objective=(
                        "Explain risk aversion through certainty equivalents, and why risk-averse investors pay less "
                        "than the expected value for a risky bet."
                    ),
                    query="risk averse certainty equivalent gamble expected value pay risk premium",
                    source="slide",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to a price you would pay to play Bernoulli's coin-flip game, whose prize doubles with "
                        "every tail and whose expected value is infinite, before you check it, then open the hint on "
                        "why the people Bernoulli asked paid, on average, only about $2 to play."
                    ),
                    takeaway=(
                        "Because investors are risk averse, they pay less than the expected value for an uncertain "
                        "payoff (its certainty equivalent), and that gap is the risk premium they demand for bearing "
                        "the risk."
                    ),
                ),
                _step(
                    "The Mean-Variance View of Two Stocks and a Portfolio",
                    objective=(
                        "Compare investments on expected return and standard deviation, and show that a 50/50 "
                        "portfolio of two stocks can be less volatile than either stock."
                    ),
                    query="mean variance expected return standard deviation two stocks portfolio diversification",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the 50/50 Portfolio column with Stock 1 (1.50% average monthly return, 10% standard "
                        "deviation) and Stock 2 (2.50%, 15%), and confirm that the portfolio earns 2.00% a month with "
                        "a standard deviation of only 9.81%, lower than either stock."
                    ),
                    takeaway=(
                        "In the mean-variance framework investors weigh expected return against standard deviation, "
                        "and combining two stocks with a correlation of 0.20 produces a portfolio that is less "
                        "volatile than either stock on its own."
                    ),
                ),
                _step(
                    "Why Diversification Works: The Portfolio Variance Formula",
                    objective=(
                        "Calculate a two-stock portfolio's variance from the weights, standard deviations and "
                        "correlation, and explain why a lower correlation means a bigger diversification benefit."
                    ),
                    query="portfolio variance two stocks correlation diversification benefit standard deviation",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the correlation chip (0.20) in the portfolio variance formula, then rework the "
                        "substitution with a correlation of 1.0 (a 12.50% standard deviation) and of 0 (9.01%) to see "
                        "the diversification benefit grow as correlation falls."
                    ),
                    takeaway=(
                        "Unless two investments are perfectly correlated, combining them cuts risk below the weighted "
                        "average of their standard deviations, and the lower the correlation, the bigger the cut."
                    ),
                ),
                _step(
                    "Firm-Specific Versus Market Risk and the Marginal Investor",
                    objective=(
                        "Separate firm-specific risk, which diversification averages away, from market risk, which it "
                        "cannot, and explain why prices reflect the risk seen by a diversified marginal investor."
                    ),
                    query="firm specific risk market risk diversified marginal investor",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read down the Diversifiable? column, from a failed project or a lost lawsuit to an "
                        "exchange-rate shock and a rise in interest rates, and mark which risks a diversified marginal "
                        "investor would still demand a premium for."
                    ),
                    takeaway=(
                        "Diversification averages away firm-specific risk but not market-wide risk, and because the "
                        "marginal investors who set prices are diversified, only market risk is priced into expected "
                        "returns."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5"),
                topics=("Risk aversion", "Mean-variance", "Diversification", "Market risk", "Marginal investor"),
            ),
        ),
        _lesson(
            "foundations-04-capm-riskfree-erp",
            "CAPM, Risk-Free Rate & ERP",
            summary=(
                "Build the CAPM cost of equity from its three inputs: a risk-free rate that is default-free and in the "
                "right currency, a beta that measures market risk, and an equity risk premium for an average-risk "
                "investment, then compare the CAPM with its alternatives."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "What Makes a Rate Risk-Free",
                    objective=(
                        "Explain why a risk-free rate must come from a default-free entity in the currency of the cash "
                        "flows, and use expected inflation (the Fisher equation) to see why risk-free rates differ "
                        "across currencies."
                    ),
                    query="riskfree rate currency expected inflation real interest rate Fisher equation",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the US Dollar Risk-Free Rate chip (2.27%) and the two Expected Inflation chips (9.70% "
                        "in Egypt, 1.50% in the US), then follow the substitution 1.0227 × (1.097 / 1.015) - 1 that "
                        "turns them into a 10.53% Egyptian pound risk-free rate."
                    ),
                    takeaway=(
                        "A risk-free rate must come from a default-free entity in the same currency as the cash flows, "
                        "and because nominal rates build in expected inflation, a high-inflation currency carries a "
                        "much higher risk-free rate than a low-inflation one."
                    ),
                ),
                _step(
                    "Beta and the CAPM Cost of Equity",
                    objective=(
                        "Estimate a cost of equity with the CAPM, the risk-free rate plus beta times the equity risk "
                        "premium, and explain beta as an asset's covariance with the market divided by the market's "
                        "variance."
                    ),
                    query="beta standardized covariance asset market variance non-diversifiable risk required return",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Set Debt to equity, D/E, to 0% so the beta you choose is the beta you get, keep Risk-free "
                        "rate at 4% and Equity risk premium at 5%, then slide Unlevered beta from 0.5 to 1.5 and watch "
                        "the cost of equity rise from 6.5% to 11.5%."
                    ),
                    takeaway=(
                        "In the CAPM, beta measures the market risk an asset adds to a diversified portfolio, and the "
                        "cost of equity rises in a straight line with it, by one equity risk premium for each unit of "
                        "beta."
                    ),
                ),
                _step(
                    "The Equity Risk Premium",
                    objective=(
                        "Interpret the equity risk premium as the extra return investors demand over the risk-free "
                        "rate for an average-risk investment, and measure how the premium and the risk-free rate move "
                        "the cost of equity."
                    ),
                    query="risk premium average risk investment riskfree rate beta expected return",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "With Debt to equity, D/E, at 0% and Unlevered beta at 0.9, slide Equity risk premium from 4% "
                        "to 6% and watch the cost of equity rise from 7.6% to 9.4%, then move Risk-free rate from 3% "
                        "to 5% and watch it climb point for point, from 8.4% to 10.4%."
                    ),
                    takeaway=(
                        "The equity risk premium is the price of market risk, the extra return investors demand to "
                        "hold an average-risk investment with a beta of 1, so a higher premium raises every cost of "
                        "equity by beta times the change."
                    ),
                ),
                _step(
                    "Beyond the CAPM: Multifactor and Proxy Models",
                    objective=(
                        "Compare the CAPM with its modified versions, the arbitrage pricing model, multifactor models "
                        "and proxy models, and identify how each one captures market risk."
                    ),
                    query="CAPM assumptions arbitrage pricing model multifactor proxy models market risk",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Arbitrage Pricing Model column with the Proxy Models column on the Risk Measure "
                        "row: unnamed statistical factors in one, company characteristics such as small market "
                        "capitalization standing in for risk in the other."
                    ),
                    takeaway=(
                        "Mainstream risk and return models all reward only the market risk that diversification cannot "
                        "remove; they differ in whether that risk is captured by one beta (CAPM), several factor betas "
                        "(arbitrage pricing and multifactor models), or company characteristics that proxy for risk."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "11", "12"),
                topics=("Risk-free rate", "Beta", "Equity risk premium", "CAPM alternatives"),
            ),
        ),
    ),
)


# ---------------------------------------------------------------------------------------------------------------
# TRACK 02: Corporate Finance
# ---------------------------------------------------------------------------------------------------------------

# CF-201 corporate-finance-online: Slides and lecture transcripts; post-class tests (answers inline) for sessions 1-35.
_CORPORATE_FINANCE_ONLINE = _course(
    "corporate-finance-online",
    "CF-201",
    track="corporate-finance",
    title="Corporate Finance (Online)",
    short_title="Corp Fin Online",
    level="Core",
    hours="14 hrs",
    tagline="The complete big picture of corporate finance: Investment, Financing, and Dividend principles.",
    outcome="Compute hurdle rates, price debt from synthetic ratings, and evaluate projects with NPV and IRR.",
    lessons=(
        _lesson(
            "cf-online-01-objective",
            "First Principles & Objective Function",
            summary=(
                "Corporate finance comes down to three decisions (where to invest, how to fund the investments, and "
                "how much cash to return), all judged by one objective: maximizing the value of the business. See why "
                "that objective is usually stated as maximizing the stock price, and what can break the link."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Three Decisions, One Objective",
                    objective=(
                        "Identify the investment, financing and dividend decisions and explain how each one is judged "
                        "against the objective of maximizing the value of the business."
                    ),
                    query=(
                        "first principles maximize value business investment decision financing decision dividend "
                        "decision"
                    ),
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the First Principles slide and match each rule to its decision: the hurdle rate to the "
                        "investment decision, the mix of debt and equity to the financing decision, and returning cash "
                        "you cannot invest well to the dividend decision."
                    ),
                    takeaway=(
                        "Every corporate finance choice is an investment, financing or dividend decision, and each one "
                        "is judged by whether it increases the value of the business."
                    ),
                ),
                _step(
                    "The Classical Objective and Its Linkages",
                    objective=(
                        "Explain why maximizing the stock price can stand in for maximizing firm value, and list the "
                        "four linkages that must hold for that shortcut to work."
                    ),
                    query=(
                        "classical objective maximize stock price linkages stockholders managers lenders financial "
                        "markets society"
                    ),
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read across the four linkage rows (stockholders and managers, stockholders and lenders, the "
                        "firm and financial markets, the firm and society) and, for each, write down the assumption "
                        "that must hold for a higher stock price to signal a more valuable firm."
                    ),
                    takeaway=(
                        "Maximizing the stock price is a valid stand-in for maximizing firm value only when managers "
                        "act for stockholders, lenders are protected, markets receive timely and honest information, "
                        "and social costs are traced back to the firm."
                    ),
                ),
                _step(
                    "Stockholders Versus Managers",
                    objective=(
                        "Recognize how greenmail, golden parachutes and boards captured by insiders let managers "
                        "protect themselves at the expense of stockholders."
                    ),
                    query=(
                        "managerial interests stockholder interests greenmail golden parachutes Disney board insiders "
                        "Eisner"
                    ),
                    widget="ConceptQuizCard",
                    experiment=(
                        "Pick the answer that explains why paying greenmail to a hostile bidder hurts the remaining "
                        "stockholders, check it, and open the hint if your first choice misses."
                    ),
                    takeaway=(
                        "When a board is captured by insiders, managers can pay greenmail, adopt golden parachutes and "
                        "fend off takeovers in ways that protect their jobs while reducing stockholder value."
                    ),
                ),
                _step(
                    "When Reality Intrudes: Alternatives and Fixes",
                    objective=(
                        "Evaluate the three responses to a broken objective: change the governance system, adopt an "
                        "alternative objective such as market share, or keep value maximization and fix the linkages."
                    ),
                    query=(
                        "alternative objectives maximize market share revenues Japanese German corporate governance "
                        "market-based solution"
                    ),
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Compare the excerpt on the German and Japanese governance systems with the excerpt on "
                        "alternative objectives, and note what went wrong in each case: insiders who would not admit "
                        "their mistakes, and Japanese firms that chased market share at any cost and lost money."
                    ),
                    takeaway=(
                        "Insider-run governance systems and alternative objectives such as earnings or market share "
                        "bring problems of their own, so the better fix is to keep value maximization and repair the "
                        "linkages with market-based checks on managers."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2", "3"),
                topics=(
                    "Three corporate finance decisions",
                    "Value maximization objective",
                    "Stockholder-manager conflicts",
                    "Corporate governance",
                    "Alternative objectives",
                ),
            ),
        ),
        _lesson(
            "cf-online-02-hurdle-wacc",
            "Hurdle Rates & WACC",
            summary=(
                "Build a hurdle rate step by step: a cost of equity from a risk-free rate, an equity risk premium and "
                "a bottom-up beta, blended with the after-tax cost of debt using market-value weights."
            ),
            minutes=35,
            level="Core",
            steps=(
                _step(
                    "Risk That Gets Priced",
                    objective=(
                        "Explain why only market risk, the risk that a diversified marginal investor cannot eliminate, "
                        "belongs in the cost of equity, and how beta measures it."
                    ),
                    query="marginal investor diversified market risk firm-specific risk diversification beta CAPM",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide which risk a diversified marginal investor would demand a premium for, a failed "
                        "product launch at one company or a rise in interest rates across the economy, check your "
                        "answer, and use the hint to connect it to beta."
                    ),
                    takeaway=(
                        "Because the marginal investor is diversified, firm-specific risk washes out in a portfolio "
                        "and only exposure to market-wide risk, measured by beta, earns a premium in the cost of "
                        "equity."
                    ),
                ),
                _step(
                    "Risk-Free Rates and Equity Risk Premiums",
                    objective=(
                        "Choose a risk-free rate that matches the currency of the cash flows, and compare historical, "
                        "survey and implied estimates of the equity risk premium."
                    ),
                    query="riskfree rate currency default-free government bond equity risk premium historical implied",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the historical, survey and implied equity risk premium rows, and mark which estimate "
                        "looks forward from today's stock prices and which ones depend on the period or the people you "
                        "choose."
                    ),
                    takeaway=(
                        "The risk-free rate must be free of default risk and in the same currency as the cash flows, "
                        "and the implied equity risk premium, backed out of current stock prices, is forward-looking "
                        "in a way that historical and survey premiums are not."
                    ),
                ),
                _step(
                    "Bottom-Up Betas and Financial Leverage",
                    objective=(
                        "Use the levered beta equation to show how borrowing raises the beta of equity, starting from "
                        "an unlevered beta that reflects the business the firm is in."
                    ),
                    query="levered beta unlevered beta tax rate debt equity ratio financial leverage",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the D/E chip and work the substitution box: an unlevered beta of 0.90 with a "
                        "debt-to-equity ratio of 30% and a 25% tax rate gives a levered beta of 0.90 × (1 + (1 - 0.25) "
                        "× 0.30), or about 1.10."
                    ),
                    takeaway=(
                        "A bottom-up beta starts from the unlevered beta of the business and relevers it with levered "
                        "beta = unlevered beta × (1 + (1 - tax rate) × D/E), so more debt means a higher equity beta."
                    ),
                ),
                _step(
                    "Market-Value Weights and the Cost of Capital",
                    objective=(
                        "Compute a cost of capital by weighting the cost of equity and the after-tax cost of debt by "
                        "their market values."
                    ),
                    query="cost of capital market value weights after-tax cost of debt",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Set Debt ratio, D/(D+E), to 12%, close to Disney's market-value debt weight of 11.58%, and "
                        "read WACC; then slide Marginal tax rate from 25% down to 0% and watch the after-tax cost of "
                        "debt rise to the full pre-tax rate and WACC rise with it."
                    ),
                    takeaway=(
                        "WACC weights the cost of equity and the cost of debt by market values, because it measures "
                        "what it costs to raise capital today, and it uses the after-tax cost of debt, pre-tax cost × "
                        "(1 - marginal tax rate), because interest expense is tax-deductible."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5", "6", "9", "10", "13"),
                topics=(
                    "Diversifiable versus market risk",
                    "Risk-free rate",
                    "Equity risk premium",
                    "Bottom-up betas",
                    "Market-value weights",
                ),
            ),
        ),
        _lesson(
            "cf-online-03-ratings-spreads",
            "Synthetic Ratings & Default Spreads",
            summary=(
                "Estimate a cost of debt even for a company without a bond rating: compute its interest coverage "
                "ratio, map it to a synthetic rating and a default spread, and allow for country default risk. Then "
                "see how borrowing more changes the rating and the cost of capital."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "From Interest Coverage to a Synthetic Rating",
                    objective=(
                        "Compute an interest coverage ratio, EBIT divided by interest expense, and map it to a "
                        "synthetic rating and default spread with a ratings lookup table."
                    ),
                    query="interest coverage ratio synthetic rating default spread ratings table",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the coverage ratios in the table (Disney 22.57, Vale 11.67, Bookscape 5.16, Tata "
                        "Motors 4.51) with the synthetic ratings they earn (AAA, AA, A- and A-), and confirm that "
                        "lower coverage never earns a better rating or a narrower default spread."
                    ),
                    takeaway=(
                        "A synthetic rating uses the interest coverage ratio as a proxy for default risk, so a firm "
                        "without a bond rating can still be assigned a default spread and a cost of debt."
                    ),
                ),
                _step(
                    "Default Spreads and the Cost of Debt",
                    objective=(
                        "Build the pre-tax cost of debt as the risk-free rate plus a default spread, and convert it to "
                        "an after-tax cost with the marginal tax rate."
                    ),
                    query="pre-tax cost of debt riskfree rate default spread after-tax marginal tax rate",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Default spread and Tax rate chips and rework Bookscape's numbers: 2.75% + 1.30% = "
                        "4.05% before taxes, and 4.05% × (1 - 0.40) = 2.43% after taxes."
                    ),
                    takeaway=(
                        "The pre-tax cost of debt is the risk-free rate plus the default spread for the firm's actual "
                        "or synthetic rating, and the after-tax cost is that rate times (1 - marginal tax rate)."
                    ),
                ),
                _step(
                    "Sovereign Default Spreads and Country Risk",
                    objective=(
                        "Estimate a sovereign default spread from dollar-denominated government bonds, CDS spreads or "
                        "a sovereign rating, and net it out of a local-currency bond rate to get a risk-free rate."
                    ),
                    query="country default spread sovereign rating government bond riskfree rate local currency",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the sovereign default spread slide and find the three ways to estimate the spread (a "
                        "government bond issued in dollars or euros, a CDS spread, or a rating lookup table); then net "
                        "it out as the lecture does for November 2013: a 4.30% renminbi bond rate minus China's 0.8% "
                        "default spread is a 3.50% risk-free rate."
                    ),
                    takeaway=(
                        "When a government can default, its local-currency bond rate carries a default spread that "
                        "must be removed to get a risk-free rate, and the same country risk can raise borrowing costs "
                        "for companies based there."
                    ),
                ),
                _step(
                    "When Borrowing Changes the Rating",
                    objective=(
                        "Trace how borrowing more lowers interest coverage, drops the rating, and raises both the cost "
                        "of debt and the cost of equity."
                    ),
                    query="borrow more interest coverage drops rating falls cost of debt rises",
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Hold Debt ratio, D/(D+E), at 30% and raise Pre-tax cost of debt from 5% (a 4% risk-free rate "
                        "plus the 1.00% spread of an A rating) to 10.5% (plus the 6.50% spread of a B rating); then "
                        "raise Equity beta from 1.2 to 1.5 and watch WACC climb on both fronts."
                    ),
                    takeaway=(
                        "Debt is not free: as borrowing rises, coverage falls, the rating drops, and both the cost of "
                        "debt and the cost of equity climb, which is why the cost of capital eventually turns up as "
                        "debt increases."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("12", "18"),
                topics=(
                    "Interest coverage ratio",
                    "Synthetic ratings",
                    "Default spreads",
                    "After-tax cost of debt",
                    "Country default risk",
                ),
            ),
        ),
        _lesson(
            "cf-online-04-npv-irr",
            "Project Returns: NPV & IRR",
            summary=(
                "Turn a project's accounting earnings into incremental cash flows, time-weight them into a net present "
                "value, and compare the NPV and IRR decision rules on Disney's Rio theme park. Then stress-test the "
                "answer with sensitivity analysis and simulation."
            ),
            minutes=35,
            level="Core",
            steps=(
                _step(
                    "From Accounting Earnings to Incremental Cash Flows",
                    objective=(
                        "Convert a project's accounting earnings into incremental cash flows by adding back "
                        "depreciation and subtracting capital expenditures and the change in working capital."
                    ),
                    query=(
                        "accounting earnings cash flows depreciation capital expenditures working capital incremental"
                    ),
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click each bar from after-tax operating income to the project cash flow (add back "
                        "depreciation, subtract capital expenditures, subtract the change in working capital) and read "
                        "the explanation card for the item that moves the total most."
                    ),
                    takeaway=(
                        "Project analysis runs on incremental cash flows, not accounting earnings: add back non-cash "
                        "depreciation, subtract capital expenditures and the investment in working capital, and count "
                        "only what changes because of the project."
                    ),
                ),
                _step(
                    "Time-Weighting Cash Flows: Net Present Value",
                    objective=(
                        "Discount a project's cash flows at its cost of capital, including a terminal value for cash "
                        "flows that continue growing, to compute its net present value."
                    ),
                    query="net present value time-weighted cash flows cost of capital theme park",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Discount Rate (%) from 8% to 12% and watch the later-year and terminal bars shrink far "
                        "more than the early ones; then set Terminal Growth (%) to 2%, the growth rate Disney assumed "
                        "for the Rio theme park's cash flows after year 10."
                    ),
                    takeaway=(
                        "NPV adds up every cash flow discounted at the cost of capital, and a positive NPV, about $3.3 "
                        "billion for the Rio theme park at 8.46%, is the amount by which the project adds to the value "
                        "of the firm."
                    ),
                ),
                _step(
                    "NPV Versus IRR as Decision Rules",
                    objective=(
                        "Compare the NPV and IRR decision rules and explain when they can rank projects differently."
                    ),
                    query="NPV IRR internal rate of return decision rule hurdle rate project",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="npv_irr",
                    experiment=(
                        "Raise Discount rate (hurdle rate) from 5% to 25% and watch Net present value (NPV) cross zero "
                        "where the discount rate equals the Internal rate of return (IRR); then double Initial "
                        "investment and Annual cash flow together and see NPV double while IRR stays the same."
                    ),
                    takeaway=(
                        "Accept a project when its NPV is positive or its IRR beats the hurdle rate; the rules agree "
                        "on a single project but can disagree when projects differ in scale or cash flows change sign "
                        "more than once, and then NPV is the safer guide to value."
                    ),
                ),
                _step(
                    "Living With Uncertainty: Sensitivity and Simulation",
                    objective=(
                        "Use sensitivity analysis and simulation to see how much a project's NPV depends on key "
                        "assumptions and how often it could turn negative."
                    ),
                    query=(
                        "uncertainty project analysis payback sensitivity what-if simulation hedge exchange rate risk"
                    ),
                    source="slide",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell, then move one cell at a time toward lower revenues and higher "
                        "discount rates, and note the first cell where NPV turns negative."
                    ),
                    takeaway=(
                        "Sensitivity analysis shows which assumptions drive the decision, and a simulation turns point "
                        "estimates into a distribution: the Rio theme park's NPV averaged about $3.40 billion but was "
                        "negative 12% of the time."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("14", "15", "16"),
                topics=(
                    "Incremental cash flows",
                    "Net present value",
                    "Internal rate of return",
                    "NPV versus IRR",
                    "Sensitivity and simulation",
                ),
            ),
        ),
    ),
)


# CF-202 corporate-life-cycle: Slides and lecture transcripts; no post-class tests (its tests come from the lessons).
_CORPORATE_LIFE_CYCLE = _course(
    "corporate-life-cycle",
    "CF-202",
    track="corporate-finance",
    title="The Corporate Life Cycle",
    short_title="Life Cycle",
    level="Core",
    hours="8 hrs",
    tagline="How corporate finance, valuation drivers, and narrative shift from start-up through decline.",
    outcome="Match financing mix, dividend policy, and valuation levers to company age.",
    lessons=(
        _lesson(
            "lifecycle-01-six-stages",
            "Six Stages of the Corporate Life Cycle",
            summary=(
                "Walk through the six stages, from start-up to decline, and see how revenues, earnings and cash flows "
                "rise and fall as a business ages. Learn how to measure a company's corporate age and why some "
                "businesses age much faster than others."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "From Start-up to Decline",
                    objective=(
                        "Name the six stages of the corporate life cycle and describe how revenues and earnings behave "
                        "in each one."
                    ),
                    query="corporate life cycle six stages start-up young high mature stable decline",
                    source="slide",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click through the map from Startup to Decline and note the stage where earnings first turn "
                        "positive and the stage where revenues begin to shrink."
                    ),
                    takeaway=(
                        "Revenues lead and earnings lag: start-ups and young firms lose money while revenues climb, "
                        "mature firms harvest earnings, and declining firms see both shrink."
                    ),
                ),
                _step(
                    "Measuring Corporate Age",
                    objective=(
                        "Compare chronological age, industry grouping and operating metrics such as revenue growth and "
                        "operating margins as ways to place a company in the life cycle."
                    ),
                    query=(
                        "measure corporate age revenue growth operating margins reinvestment industry chronological age"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the youngest and oldest company groups in the table on revenue growth and operating "
                        "margin, and decide which metric separates them most clearly."
                    ),
                    takeaway=(
                        "Corporate age is best read from operating metrics: young companies show high revenue growth "
                        "with thin or negative margins, while older companies grow slowly with established margins."
                    ),
                ),
                _step(
                    "Why Some Companies Age Faster",
                    objective=(
                        "Explain how capital intensity, customer inertia, network effects and competitive advantages "
                        "shape how long and how high a company's life cycle runs."
                    ),
                    query="life cycle length capital intensity customer inertia competitive advantages tech dog years",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Pick the business that should age fastest, a software company that scales with little capital "
                        "and faces fickle customers or a capital-heavy utility, check your answer, and read the hint "
                        "on why tech companies age in dog years."
                    ),
                    takeaway=(
                        "Businesses that need little capital to scale and face little customer inertia can grow "
                        "quickly but also age quickly, which is why technology companies tend to have compressed life "
                        "cycles."
                    ),
                ),
                _step(
                    "Corporate Finance Across the Stages",
                    objective=(
                        "Describe how the investment, financing and dividend decisions shift in importance as a "
                        "company moves from youth through maturity to decline."
                    ),
                    query="investing financing dividend policy across life cycle stages debt capacity cash return",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Select the Young growth, Mature stable and Decline stages in turn, and at each one note which "
                        "corporate finance decision (investing, financing or dividend) matters most."
                    ),
                    takeaway=(
                        "For young companies the investment decision dominates, as companies mature the financing "
                        "decision gains weight with their growing debt capacity, and in decline the key decision is "
                        "how much cash to return."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Six life cycle stages",
                    "Measuring corporate age",
                    "Life cycle determinants",
                    "Corporate finance by stage",
                ),
            ),
        ),
        _lesson(
            "lifecycle-02-young-growth",
            "Young Growth Firms & Narrative Risk",
            summary=(
                "Young companies are valued on stories rather than history, so learn how a story becomes valuation "
                "inputs, how venture capitalists price young firms, and why most of a young firm's value sits in its "
                "terminal value. Then test stories for narrative risk with the 3P test: possible, plausible, probable."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Story Drives the Numbers",
                    objective=(
                        "Connect each part of a young company's story, such as market size, competitive advantages, "
                        "growth efficiency and risk, to the valuation input it changes."
                    ),
                    query=(
                        "story valuation inputs big market revenues competitive advantages margins reinvestment risk "
                        "failure"
                    ),
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read down the story column (total market, competitive advantages, growth efficiency, "
                        "operating risk, survival) and match each row to the input it moves: revenue growth, target "
                        "operating margin, reinvestment, cost of capital or probability of failure."
                    ),
                    takeaway=(
                        "Every part of a young company's story should show up in one place in the valuation: market "
                        "size in revenues, competitive advantages in margins, growth efficiency in reinvestment, and "
                        "risk in the cost of capital and the probability of failure."
                    ),
                ),
                _step(
                    "Pricing Young Companies: The Venture Capital Method",
                    objective=(
                        "Price a young company the way venture capitalists do, by applying a multiple to future "
                        "revenues and discounting the exit price at a target rate, and tell pre-money from post-money "
                        "pricing."
                    ),
                    query=(
                        "venture capital pricing exit revenue multiple target rate start-up stage pre-money post-money"
                    ),
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Target rate chip and rework the example in the substitution box: year-5 revenues of "
                        "$100 million at five times revenues give a $500 million exit price, worth about $135 million "
                        "today at a 30% target rate, $66 million at 50% and $35 million at 70%."
                    ),
                    takeaway=(
                        "Venture capital pricing applies a multiple to future revenues and discounts the exit price at "
                        "a negotiated target rate, often 30% to 70%, so it is a pricing rather than an intrinsic "
                        "valuation, and the new capital is the gap between post-money and pre-money pricing."
                    ),
                ),
                _step(
                    "Valuing a Young Firm: Where the Value Sits",
                    objective=(
                        "Explain why a young firm's early cash flows are often negative, why most of its value comes "
                        "from the terminal value, and why failure risk is handled apart from the discount rate."
                    ),
                    query="young company terminal value negative cash flows early years failure risk",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Keep Terminal Growth (%) at or below the risk-free rate, then slide Discount Rate (%) from 9% "
                        "to 13% and watch the terminal value bar shrink and its share of total value stay very high, "
                        "while the early negative cash flows change much less."
                    ),
                    takeaway=(
                        "Young firms often burn cash up front and get 90% or more of their value from the terminal "
                        "value, and the chance that the firm fails is captured as a probability of failure rather than "
                        "by inflating the discount rate."
                    ),
                ),
                _step(
                    "Narrative Risk and the 3P Test",
                    objective=(
                        "Apply the 3P test, asking whether a story is possible, plausible and probable, to judge how "
                        "much of a young company's value rests on a narrative that could break."
                    ),
                    query="3p test possible plausible probable founder story young company venture capitalists",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "For the founder story in the question, pick the first test it fails (possible, plausible or "
                        "probable), check your answer, and use the hint to see what evidence would carry it to the "
                        "next level."
                    ),
                    takeaway=(
                        "Because young-company value rests on stories, investors disagree widely and prices swing as "
                        "stories change, so a story should be possible, plausible and probable before it earns a place "
                        "in the valuation."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Story to valuation inputs",
                    "Venture capital pricing",
                    "Pre-money and post-money",
                    "Terminal value and failure risk",
                    "The 3P test",
                ),
            ),
        ),
        _lesson(
            "lifecycle-03-mature-payout",
            "Mature Cash Cows & Payout Policy",
            summary=(
                "Mature companies generate more cash than they can reinvest well, so their value depends heavily on "
                "what they do with it. Measure potential dividends as free cash flow to equity, compare dividends with "
                "buybacks, value a firm in stable growth, and see how activists push mature firms to change."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Potential Dividends: Free Cash Flow to Equity",
                    objective=(
                        "Compute free cash flow to equity by starting with net income, adding back depreciation, "
                        "subtracting capital expenditures and the change in working capital, and adjusting for net "
                        "debt."
                    ),
                    query="potential dividends free cash flow equity net income depreciation capex working capital",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click each bar from Net income to FCFE for Adobe in 2021, where $4,822 million of net income "
                        "becomes about $3,322 million of free cash flow to equity, and find the bar that takes away "
                        "the most cash."
                    ),
                    takeaway=(
                        "Free cash flow to equity is the cash left after reinvestment and debt payments, so it "
                        "measures what a company could return to shareholders; it is typically negative for young "
                        "firms and largest for mature ones."
                    ),
                ),
                _step(
                    "Dividends, Buybacks and Trust in Managers",
                    objective=(
                        "Compare dividends and buybacks as ways to return cash, and explain why shareholders tolerate "
                        "cash buildups at young firms but push mature firms to pay out."
                    ),
                    query="dividends buybacks cash return young mature declining companies trust managers cash",
                    source="transcript",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click from Young growth to Mature stable to Decline, noting where regular dividends fit best "
                        "and where flexible buybacks make more sense."
                    ),
                    takeaway=(
                        "Dividends are sticky, so they suit mature firms with steady free cash flow to equity, while "
                        "buybacks are flexible and fit young or declining firms with uncertain cash flows; how much "
                        "cash investors let a firm hold depends on how much they trust its managers."
                    ),
                ),
                _step(
                    "Valuing a Mature Firm in Stable Growth",
                    objective=(
                        "Value a mature firm with a terminal value whose growth rate stays at or below the risk-free "
                        "rate and whose reinvestment is consistent with that growth."
                    ),
                    query="stable growth terminal value cost of capital reinvestment mature firm",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Terminal Growth (%) from 1% to 2%, keeping it at or below the risk-free rate, and watch "
                        "the terminal value's share of total value rise; then raise Discount Rate (%) from 8% to 10% "
                        "and see how sensitive a mature firm's value is to the discount rate."
                    ),
                    takeaway=(
                        "A mature firm in stable growth should carry close-to-average risk, grow no faster than the "
                        "risk-free rate, and reinvest consistently with that growth (g = reinvestment rate × return on "
                        "capital), and locking in a poorly run firm's current inefficiencies forever undervalues it."
                    ),
                ),
                _step(
                    "Status Quo or Restructured: Activists and Mature Firms",
                    objective=(
                        "Compare a mature firm's status quo value with its value under better management, and explain "
                        "why that gap attracts activist investors."
                    ),
                    query="status quo value restructured value activist mature company management change Unilever",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare Unilever's status quo and restructured columns row by row (revenue growth, pre-tax "
                        "operating margin, sales-to-capital ratio and cost of capital) and connect each change to its "
                        "rationale; together they lift value per share from €24.20 to €36.72."
                    ),
                    takeaway=(
                        "A mature firm's value depends heavily on its financing and cash return choices, so when its "
                        "status quo value falls well short of its restructured value, activists such as Nelson Peltz "
                        "at Unilever have reason to push for change."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Free cash flow to equity",
                    "Dividends versus buybacks",
                    "Stable growth valuation",
                    "Activist investors",
                ),
            ),
        ),
        _lesson(
            "lifecycle-04-decline",
            "Managing Corporate Decline Gracefully",
            summary=(
                "Decline is a stage to manage, not a failure to deny. Learn to recognize declining firms, compare how "
                "managers respond, value a shrinking business with a real chance of failure, and see why acceptance "
                "usually beats long-shot bets on rebirth."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Recognizing Decline",
                    objective=(
                        "Identify the signs of a declining business: stagnant or shrinking revenues, falling margins, "
                        "asset divestitures, big cash payouts and a growing debt burden."
                    ),
                    query="declining company signs shrinking revenues margins divestitures large dividends debt load",
                    source="slide",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Select the Mature stable stage and then the Decline stage, and compare what happens to "
                        "revenue growth, margins, reinvestment and cash returned to shareholders as you cross over."
                    ),
                    takeaway=(
                        "Declining firms show stagnant or shrinking revenues and margins, sell assets rather than "
                        "build them, and may pay out more than they earn, while debt taken on in better times becomes "
                        "harder to carry."
                    ),
                ),
                _step(
                    "Denial, Desperation, Acceptance or Reinvention",
                    objective=(
                        "Compare the four ways managers respond to decline and how each one shows up in revenue "
                        "growth, profitability, reinvestment and risk."
                    ),
                    query=(
                        "management response declining business denial desperation acceptance reinvention revenue "
                        "growth reinvestment"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Denial and Acceptance columns row by row: revenues shrink under both, so find the "
                        "rows where they differ (reinvestment and failure risk) and decide which response leaves "
                        "shareholders better off."
                    ),
                    takeaway=(
                        "Denial keeps reinvesting in a shrinking business and raises failure risk, desperation gambles "
                        "on acquisitions and long shots, and acceptance shrinks the firm through divestitures with "
                        "stable risk, the healthiest path for most declining firms."
                    ),
                ),
                _step(
                    "Valuing a Shrinking Business",
                    objective=(
                        "Value a declining firm with falling revenues, cash from divestitures and a real chance of "
                        "failure, and explain why its end game may be liquidation rather than growth forever."
                    ),
                    query="declining firm valuation Bed Bath Beyond revenue drops divestitures distress failure",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Terminal Growth (%) from 2% down to 0% and watch the terminal value and its share of "
                        "total value shrink; then raise Discount Rate (%) from 9% to 12% to see how rising distress "
                        "erodes what remains of a shrinking firm's value."
                    ),
                    takeaway=(
                        "A declining firm's value rests on near-term cash flows, including divestiture proceeds, so "
                        "assuming healthy growth forever or ignoring the chance of failure, about 24% for Bed Bath & "
                        "Beyond, overstates what it is worth."
                    ),
                ),
                _step(
                    "Aging Gracefully: Acceptance, Renewal and the Odds of Rebirth",
                    objective=(
                        "Distinguish acceptance, renewal, revamp and rebirth from the downside paths of steep falls "
                        "and zombieland, and explain why acceptance is the healthiest choice for most aging companies."
                    ),
                    query="aging grace acceptance narrative fits renewal revamp rebirth reincarnation exceptions luck",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Read the case in the question, a steel company that sells its low-margin foreign operations "
                        "and shrinks back to its most profitable home market even as revenues fall by half, choose the "
                        "pathway it is following, check your answer, and use the hint to compare it with a rebirth "
                        "story such as Apple or Microsoft."
                    ),
                    takeaway=(
                        "Rebirths such as IBM, Apple and Microsoft are rare exceptions helped by luck, so for most "
                        "aging companies the graceful path is acceptance: a story that fits their stage, disciplined "
                        "investment, and cash returned rather than spent chasing lost youth."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Signs of decline",
                    "Management responses to decline",
                    "Valuing declining firms",
                    "Failure and distress risk",
                    "Aging gracefully",
                ),
            ),
        ),
    ),
)


# CF-301 corporate-finance-mba-2025: Lecture transcripts only; no post-class tests.
_CORPORATE_FINANCE_MBA_2025 = _course(
    "corporate-finance-mba-2025",
    "CF-301",
    track="corporate-finance",
    title="Corporate Finance (MBA Spring 2025)",
    short_title="Corp Fin MBA '25",
    level="Advanced",
    hours="18 hrs",
    tagline="Full NYU Stern MBA lecture sequence applying hurdle rates, optimal capital structure, and payout policy.",
    outcome="Apply MBA-level capital structure trade-offs and cash return frameworks.",
    lessons=(
        _lesson(
            "cf-mba-01-debt-tradeoff",
            "Debt vs. Equity Trade-Off",
            summary=(
                "Weigh what borrowing gives a company, a tax deduction and added discipline on managers, against what "
                "it costs: expected bankruptcy costs, agency costs, and lost flexibility."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "What Separates Debt From Equity",
                    objective=(
                        "Classify a financing claim as debt or equity by its type of claim, tax treatment, priority in "
                        "distress, maturity, and role in management."
                    ),
                    query="separates debt from equity contractual claim residual claim tax deductible",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the Debt and Equity columns row by row (type of claim, tax treatment, priority in "
                        "distress, maturity, role in management), then test a security designed to look like equity "
                        "against those rows and ask whether it would still pass the tax test for debt."
                    ),
                    takeaway=(
                        "Debt is a contractual claim with tax-deductible interest, first priority in distress, and a "
                        "finite maturity, while equity is a residual claim paid out of after-tax cash flows and last "
                        "in line, so what a security promises, not what the balance sheet calls it, decides which one "
                        "it is."
                    ),
                ),
                _step(
                    "The Tax Benefit of Borrowing",
                    objective=(
                        "Calculate how the interest tax deduction adds value to a firm as it borrows more at a given "
                        "marginal tax rate."
                    ),
                    query="tax benefit debt interest tax deductible higher marginal tax rate",
                    source="transcript",
                    widget="ValuationCalculator",
                    preset="debt_tradeoff",
                    experiment=(
                        "Hold Unlevered firm value at $1,000M and Cost of debt at 5%, slide Debt from 0 to $500M with "
                        "the Marginal tax rate at 25%, then raise the Marginal tax rate to 35% and watch the Annual "
                        "interest tax shield and Levered firm value climb faster."
                    ),
                    takeaway=(
                        "Because interest is tax deductible, a permanent amount of debt adds roughly the marginal tax "
                        "rate times that debt to firm value (V_L = V_U + t × D), so the higher the marginal tax rate, "
                        "the larger the tax benefit of borrowing."
                    ),
                ),
                _step(
                    "Added Discipline Versus the Costs of Debt",
                    objective=(
                        "Explain how debt can discipline the managers of cash-rich firms and why expected bankruptcy "
                        "costs, agency costs, and lost flexibility push back."
                    ),
                    query="added discipline managers expected bankruptcy cost agency cost loss flexibility",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Press Watch lecture on the trade-off clip, write down the two benefits and three costs of "
                        "debt as Damodaran lists them, and for each cost name a kind of company where it is large, "
                        "such as an aircraft maker for indirect bankruptcy costs."
                    ),
                    takeaway=(
                        "Debt's benefits are the tax deduction and the discipline that fixed payments impose on "
                        "managers of cash-rich firms, while its costs are expected bankruptcy costs (the probability "
                        "of default times the direct and indirect cost of distress), agency costs between stockholders "
                        "and lenders, and the loss of flexibility to borrow later."
                    ),
                ),
                _step(
                    "Reading the Trade-Off for a Company",
                    objective=(
                        "Judge whether a company should lean toward more or less debt by weighing its tax rate, the "
                        "stability of its cash flows, its need for discipline, and its need for flexibility."
                    ),
                    query="which companies should borrow more debt tax rate young firm agency costs",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which of two companies should borrow more, then open the hint and "
                        "check that your reasoning weighed the tax rate, the volatility of operating income, and the "
                        "need for future flexibility, as the lecture does for Baidu, Disney, and Vale."
                    ),
                    takeaway=(
                        "The qualitative trade-off gives a direction rather than a number: firms with high marginal "
                        "tax rates, stable cash flows, low indirect bankruptcy costs, and managers in need of "
                        "discipline should borrow more, while young, volatile firms that prize flexibility should "
                        "borrow less."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Debt vs. equity claims",
                    "Tax benefit of debt",
                    "Added discipline",
                    "Bankruptcy and agency costs",
                    "Financial flexibility",
                ),
            ),
        ),
        _lesson(
            "cf-mba-02-optimal-mix",
            "Cost-of-Capital Optimal Mix",
            summary=(
                "Find the debt ratio that minimizes the cost of capital by re-estimating the cost of equity and the "
                "cost of debt at every debt ratio, and see why that mix maximizes firm value when operating cash flows "
                "stay fixed."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Why the Lowest Cost of Capital Maximizes Value",
                    objective=(
                        "Explain why, with operating cash flows held fixed, the debt ratio that minimizes the cost of "
                        "capital also maximizes firm value."
                    ),
                    query="minimize cost of capital maximize firm value optimal debt ratio",
                    source="transcript",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Drag the Debt Ratio slider from 0% to 90% in 10-point steps, stop at the star where the WACC "
                        "curve bottoms out, and confirm that the Firm Value bars peak at that same debt ratio while "
                        "the credit rating keeps sliding."
                    ),
                    takeaway=(
                        "When operating cash flows do not change with leverage, firm value is the present value of "
                        "those cash flows at the cost of capital, so the debt ratio that minimizes the cost of capital "
                        "is the one that maximizes firm value."
                    ),
                ),
                _step(
                    "Cost of Equity Climbs With Leverage",
                    objective=(
                        "Compute the levered beta and the cost of equity at each debt ratio from the firm's unlevered "
                        "beta."
                    ),
                    query="levered beta cost of equity rises debt ratio increases unlevered beta",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the D/E chip in the levered beta formula and trace how moving from a 40% to a 90% "
                        "debt-to-capital ratio lifts D/E from 66.7% to 900%, so the levered beta and the cost of "
                        "equity rise faster than the debt ratio does."
                    ),
                    takeaway=(
                        "With β_L = β_U × [1 + (1 - t) × D/E], the unlevered beta stays fixed while D/E climbs more "
                        "than proportionately as the debt ratio rises, so the cost of equity increases at an "
                        "accelerating pace."
                    ),
                ),
                _step(
                    "Cost of Debt From Synthetic Ratings",
                    objective=(
                        "Estimate the pre-tax cost of debt at each debt ratio from the interest coverage ratio, the "
                        "synthetic rating, and its default spread."
                    ),
                    query="interest coverage ratio synthetic rating default spread cost of debt debt ratio",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Scan the rows from a 0% to a 90% debt ratio, mark where the interest coverage ratio crosses "
                        "into a lower rating, and notice that the cost of debt jumps only at those rows; then find the "
                        "row where interest expense first exceeds operating income and the tax rate on interest starts "
                        "to fall."
                    ),
                    takeaway=(
                        "As borrowing rises, interest coverage falls, the synthetic rating drops, and the default "
                        "spread widens, so the pre-tax cost of debt rises in steps, and once interest expense exceeds "
                        "operating income the tax benefit shrinks and the after-tax cost of debt rises."
                    ),
                ),
                _step(
                    "From the Optimal Mix to a Value Change",
                    objective=(
                        "Estimate the change in firm value from moving to the optimal debt ratio and recognize what "
                        "the cost-of-capital approach assumes about operating income."
                    ),
                    query="change in firm value moving to optimal debt ratio cost of capital savings",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Press Watch lecture, note how the annual savings from a lower cost of capital become a change "
                        "in firm value, and then predict what would happen to the optimal debt ratio if the marginal "
                        "tax rate were set to zero."
                    ),
                    takeaway=(
                        "The annual saving from moving to the optimal is (WACC before - WACC after) × current firm "
                        "value, and its present value (divided by the new WACC, or by the new WACC minus g when the "
                        "saving grows) is the gain in firm value, assuming operating income does not fall as the "
                        "rating drops."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Cost of capital and firm value",
                    "Levered beta at each debt ratio",
                    "Synthetic ratings and cost of debt",
                    "Value of moving to the optimal",
                ),
            ),
        ),
        _lesson(
            "cf-mba-03-debt-design",
            "Designing Debt Maturity & Currency",
            summary=(
                "Design the right kind of debt by matching its duration, currency, and fixed or floating rate to the "
                "cash flows of the assets it funds, and use macro regressions to find those characteristics."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Match Debt to Assets",
                    objective=(
                        "Explain why matching the cash flows on debt to the cash flows on assets lowers default risk "
                        "and lets a firm carry more debt."
                    ),
                    query="design debt match debt up to assets cash flows reduce default risk",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a firm whose debt payments stay fixed while its asset cash flows "
                        "swing, then open the hint and explain how debt whose payments fall when firm value falls "
                        "keeps the firm out of default in bad years."
                    ),
                    takeaway=(
                        "When debt payments move with the cash flows of the assets they fund, a drop in operating cash "
                        "flows is matched by a drop in debt service, so default risk falls and the firm can carry more "
                        "debt."
                    ),
                ),
                _step(
                    "Maturity: Matching Duration",
                    objective=(
                        "Solve for the duration a new debt issue needs so that the weighted duration of all debt "
                        "matches the duration of the firm's assets."
                    ),
                    query="duration of debt match duration of assets new debt issue weighted average",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips in the weighted-duration equation and redo the lecture's example: 100 of "
                        "existing debt with a 2-year duration plus 150 of new debt must average the 5-year duration of "
                        "the assets, so the new debt needs a duration of 7 years."
                    ),
                    takeaway=(
                        "Debt duration should match asset duration, and because coupons arrive before maturity, a "
                        "bond's duration is shorter than its maturity (Disney's 7.9-year maturity is a duration of "
                        "roughly 6 years against the 4.3 years its assets call for)."
                    ),
                ),
                _step(
                    "Currency and Fixed Versus Floating Rates",
                    objective=(
                        "Choose the currency mix and the fixed or floating rate structure of debt from where the cash "
                        "flows come from and how they respond to inflation."
                    ),
                    query="currency of debt cash flows fixed rate floating rate inflation pricing power",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Press Watch lecture on the debt design clip and compare the two firms in it: Coca-Cola, with "
                        "cash flows in some 70 currencies, and Boeing, whose currency mix shifts with every aircraft "
                        "contract; then say what pricing power implies for the choice between fixed and floating rates."
                    ),
                    takeaway=(
                        "Debt should be in the currencies the firm's cash flows come in, and a firm with pricing "
                        "power, whose cash flows rise with inflation, can use more floating-rate debt, while one "
                        "without pricing power should lock in fixed rates."
                    ),
                ),
                _step(
                    "Reading the Macro Regressions",
                    objective=(
                        "Interpret regressions of firm value and operating income on interest rates, GDP, inflation, "
                        "and the dollar as guides to debt duration, cyclicality, rate type, and currency."
                    ),
                    query="regression firm value operating income interest rates GDP inflation dollar coefficient",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read each row (long-term rates, real GDP, inflation, a weighted dollar) and fill in the debt "
                        "feature it implies; then flag any coefficient with a t-statistic below 2 as too noisy to act "
                        "on and replace it with the sector average, as the lecture does."
                    ),
                    takeaway=(
                        "A negative coefficient on long-term rates measures asset duration, a large positive GDP "
                        "coefficient signals a cyclical firm, a positive inflation coefficient signals pricing power "
                        "that suits floating-rate debt, and the currency coefficient shows which currencies to borrow "
                        "in, but noisy single-firm estimates are better replaced by sector averages."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Matching debt to assets",
                    "Duration matching",
                    "Currency and floating-rate choices",
                    "Macro regressions",
                ),
            ),
        ),
        _lesson(
            "cf-mba-04-cash-return",
            "Dividends, Buybacks & Cash Returned",
            summary=(
                "Measure how much cash a firm could return with free cash flow to equity, compare it with what the "
                "firm actually pays out in dividends and buybacks, and judge the gap by the quality of its projects."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "How Companies Return Cash",
                    objective=(
                        "Describe how dividends behave, sticky and following earnings, and why companies have shifted "
                        "from dividends to buybacks."
                    ),
                    query="dividends sticky follow earnings companies shifted from dividends to buybacks",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Press Watch lecture on the dividend facts clip, list the facts about how dividends behave, "
                        "and note the reason given for the shift to buybacks; then decide which tool fits a company "
                        "whose earnings swing widely from year to year."
                    ),
                    takeaway=(
                        "Dividends are sticky and follow earnings, so firms raise them only when they can sustain "
                        "them, while buybacks can be scaled back without the penalty of a dividend cut, which is why "
                        "cash return has shifted toward buybacks."
                    ),
                ),
                _step(
                    "The Dividend Trade-Off: Taxes, Clienteles, and Signals",
                    objective=(
                        "Evaluate when dividends are irrelevant, when taxes make them costly, and when clienteles and "
                        "signaling make them valuable."
                    ),
                    query="dividends taxed capital gains ex-dividend clientele signaling",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on the stock price drop on the ex-dividend day, then open the hint and "
                        "connect the size of the drop to how heavily the marginal investor's dividends are taxed "
                        "compared with capital gains."
                    ),
                    takeaway=(
                        "Without taxes or transaction costs dividends would not change value, but when dividends are "
                        "taxed more heavily than capital gains they cost investors, while a clientele that wants cash "
                        "and the signal a dividend change sends can make them valuable, so the answer depends on who "
                        "the firm's stockholders are."
                    ),
                ),
                _step(
                    "Free Cash Flow to Equity: What Could Be Returned",
                    objective=(
                        "Build free cash flow to equity from net income by adjusting for net capital expenditures, "
                        "working capital, and net debt issued."
                    ),
                    query="free cash flow to equity net income depreciation capex working capital debt",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click each bar of the bridge from Net Income through Depreciation, Capital Expenditures, "
                        "Change in Non-Cash Working Capital, and Net Debt Issued to FCFE, and find the line that makes "
                        "FCFE swing most from year to year."
                    ),
                    takeaway=(
                        "Free cash flow to equity is net income plus depreciation, minus capital expenditures, minus "
                        "the change in non-cash working capital, plus new debt issued minus debt repaid, and it "
                        "measures the potential dividend: what could be returned after reinvestment and debt payments."
                    ),
                ),
                _step(
                    "Judging Cash Return: Trust, Projects, and Cash",
                    objective=(
                        "Assess whether a firm returns too little or too much cash by comparing cash returned with "
                        "FCFE and the quality of its projects."
                    ),
                    query="cash returned free cash flow to equity good projects bad projects trust",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Place the company in the grid by comparing cash returned with FCFE (columns) and its project "
                        "returns with its hurdle rate (rows), then read the response in that cell, from trusting "
                        "management with the cash to pushing it to return more."
                    ),
                    takeaway=(
                        "Returning less than FCFE is defensible only with good projects and managers investors trust, "
                        "as with Apple; a firm with bad projects that hoards cash should face pressure to return it, "
                        "and one paying too much while investing badly has an investment problem to fix first."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Dividend facts and buybacks",
                    "Dividend trade-offs",
                    "Free cash flow to equity",
                    "Assessing cash return",
                ),
            ),
        ),
    ),
)


# CF-204 corporate-finance-ug-2016: Lecture transcripts only; no post-class tests.
_CORPORATE_FINANCE_UG_2016 = _course(
    "corporate-finance-ug-2016",
    "CF-204",
    track="corporate-finance",
    title="Corporate Finance (UG Spring 2016)",
    short_title="Corp Fin UG",
    level="Core",
    hours="16 hrs",
    tagline="Undergraduate NYU Stern lecture archive covering risk models, project analysis, and capital structure.",
    outcome="Build intuition on beta, project cash flows, and financing choices from lectures.",
    lessons=(
        _lesson(
            "cf-ug-01-bottom-up-beta",
            "Bottom-Up Betas & Operating Leverage",
            summary=(
                "See why regression betas are noisy, what really drives a beta (the business, its operating leverage, "
                "and its financial leverage), and how to build a bottom-up beta and a cost of equity."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Why Regression Betas Mislead",
                    objective=(
                        "Interpret the standard error of a regression beta and explain why one company's historical "
                        "beta is a noisy estimate."
                    ),
                    query="regression beta standard error range confidence estimate noisy",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on Disney's 1.25 regression beta with a 0.10 standard error, then use "
                        "the hint to build the 67% and 95% ranges from one and two standard errors."
                    ),
                    takeaway=(
                        "A regression beta is an estimate, not a fact: with a 0.10 standard error, Disney's true beta "
                        "lies between 1.05 and 1.45 with 95% confidence, and young or changing companies have much "
                        "wider ranges."
                    ),
                ),
                _step(
                    "What Drives Beta: Business and Operating Leverage",
                    objective=(
                        "Explain how the discretionary nature of a product and a firm's operating leverage, its share "
                        "of fixed costs, push its beta up or down."
                    ),
                    query=(
                        "determinants of beta discretionary product fixed costs operating leverage financial leverage"
                    ),
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the rows for a luxury retailer, a department store, and a discount retailer, then a "
                        "high-fixed-cost and a high-variable-cost version of the same business, and say which features "
                        "raise beta and which lower it."
                    ),
                    takeaway=(
                        "Beta reflects the business a firm is in: more discretionary products and a higher share of "
                        "fixed costs (operating leverage) make operating income more sensitive to the economy and push "
                        "beta up, before financial leverage adds more."
                    ),
                ),
                _step(
                    "Building a Bottom-Up Beta",
                    objective=(
                        "Estimate a bottom-up unlevered beta by averaging comparable firms' betas, correcting for "
                        "cash, and weighting each business by its estimated value."
                    ),
                    query="bottom up beta comparable companies unlevered beta business weighted average",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips of the unlevering formula (average regression beta, average D/E, tax rate, "
                        "cash share), then explain why averaging across many comparable firms gives a far more precise "
                        "estimate than any single regression."
                    ),
                    takeaway=(
                        "A bottom-up beta averages regression betas across comparable firms, unlevers them with their "
                        "average debt-to-equity ratio, corrects for cash (which has a beta of zero), and weights each "
                        "business by its estimated value, so its standard error shrinks as the sample grows."
                    ),
                ),
                _step(
                    "Relevering Beta for the Cost of Equity",
                    objective=(
                        "Relever a bottom-up unlevered beta at the firm's market debt-to-equity ratio and turn it into "
                        "a CAPM cost of equity."
                    ),
                    query="levered beta debt to equity ratio market value unlevered beta cost of equity",
                    source="transcript",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Set Unlevered beta to 0.90, close to Disney's bottom-up 0.9239 in the lecture, then slide "
                        "Debt to equity, D/E, from 0% to 100% with the Marginal tax rate at 40% and watch Levered beta "
                        "and Cost of equity (CAPM) rise; finally lower the Marginal tax rate and see the levered beta "
                        "climb further."
                    ),
                    takeaway=(
                        "Relevering uses the market debt-to-equity ratio, β_L = β_U × [1 + (1 - t) × D/E], and the "
                        "CAPM turns it into a cost of equity, r_f + β_L × ERP, so more debt raises the levered beta "
                        "and the cost of equity even though the business risk is unchanged."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Regression beta noise",
                    "Determinants of beta",
                    "Operating leverage",
                    "Bottom-up beta",
                    "Levered beta and cost of equity",
                ),
            ),
        ),
        _lesson(
            "cf-ug-02-incremental-cash-flows",
            "Incremental Cash Flows & Side Costs",
            summary=(
                "Convert accounting earnings into cash flows, keep only the cash flows a project actually changes, and "
                "bring in side costs such as cannibalization and side benefits such as synergy."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "From Earnings to Cash Flows",
                    objective=(
                        "Convert a project's after-tax operating income into a cash flow by adding back depreciation "
                        "and subtracting capital expenditures and the change in working capital."
                    ),
                    query="earnings to cash flows add back depreciation subtract capex change working capital",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the bars from After-Tax Operating Income through Depreciation, Capital Expenditures, "
                        "and Change in Working Capital to the cash flow, and explain how a project can report positive "
                        "earnings yet negative cash flows in its early years."
                    ),
                    takeaway=(
                        "Cash flow is after-tax operating income plus depreciation and amortization, minus capital "
                        "expenditures, minus the change in (not the level of) non-cash working capital, because you "
                        "can spend cash flows, not earnings."
                    ),
                ),
                _step(
                    "Incremental Thinking: Sunk and Allocated Costs",
                    objective=(
                        "Separate incremental cash flows from sunk costs and allocated overhead by asking what changes "
                        "if the project is taken versus rejected."
                    ),
                    query="incremental cash flows sunk costs ignore allocated costs project",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a test-marketing study that is already paid for and an allocated G&A "
                        "charge, then open the hint and apply the two questions: what happens if I take this project, "
                        "and what happens if I don't?"
                    ),
                    takeaway=(
                        "Only cash flows that change because of the decision belong in the analysis: sunk costs are "
                        "ignored because they are spent either way, and allocated overhead counts only to the extent "
                        "the project actually adds to it."
                    ),
                ),
                _step(
                    "Side Costs and Side Benefits",
                    objective=(
                        "Value side costs such as product cannibalization and side benefits such as synergy as "
                        "incremental cash flows of the project."
                    ),
                    query="side costs product cannibalization excess capacity side benefits synergy",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the café's NPV standing alone (about -88,000) with its NPV once the present value of "
                        "its side benefits (about 135,000) is added, and explain why the decision flips only when "
                        "synergy is counted as a cash flow."
                    ),
                    takeaway=(
                        "Side costs such as cannibalized sales and the use of excess capacity, and side benefits such "
                        "as synergy with existing businesses, are real incremental cash flows that should be projected "
                        "and discounted at a rate that reflects their risk, not added as an afterthought."
                    ),
                ),
                _step(
                    "Options Embedded in Projects",
                    objective=(
                        "Recognize the options to delay, expand, and abandon a project and explain how they can make a "
                        "project with a negative NPV worth taking."
                    ),
                    query="option to delay expand abandon project negative net present value",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Press Watch lecture on the options-in-projects clip, list the three options, and for each "
                        "name a case from the lecture, such as continuing or shutting down a theme park, where the "
                        "option changes the decision."
                    ),
                    takeaway=(
                        "The options to delay, expand, and abandon can add value beyond a project's static NPV, but "
                        "only when there is real uncertainty the firm can act on, so they should not be used to rescue "
                        "every project that fails on its own cash flows."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Earnings to cash flows",
                    "Sunk and allocated costs",
                    "Cannibalization and synergy",
                    "Real options in projects",
                ),
            ),
        ),
        _lesson(
            "cf-ug-03-financing-choices",
            "Financing Choices & Hybrids",
            summary=(
                "Tell debt from equity by the nature of the claim, see how preferred stock and convertible bonds blend "
                "the two, and connect a firm's financing choices to its life cycle and to managers' financing "
                "hierarchy."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Debt Versus Equity: The Defining Test",
                    objective=(
                        "Classify a claim as debt when it is a contractual, tax-deductible commitment whose "
                        "non-payment causes default, and as equity when it is a residual claim."
                    ),
                    query="debt contractual commitment tax deductible equity residual claim lease",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Work down the rows (contractual payment, tax deductibility, consequence of missing a payment, "
                        "claim on cash flows), then test a store lease against them to see why the lecture counts "
                        "lease commitments as debt."
                    ),
                    takeaway=(
                        "Any contractual commitment that is tax deductible and gets you into trouble if you miss it is "
                        "debt, which is why lease commitments count as debt, while equity is a residual claim on "
                        "whatever cash flows are left."
                    ),
                ),
                _step(
                    "Hybrids: Preferred Stock and Convertible Debt",
                    objective=(
                        "Break a convertible bond into a straight bond and an equity option, and explain why preferred "
                        "stock behaves partly like debt and partly like equity."
                    ),
                    query="hybrid preferred stock convertible debt option convert shares equity",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips for the straight-bond value and the conversion option in the convertible "
                        "decomposition, then explain why Tesla could borrow at a coupon of about 1%: lenders are paid "
                        "partly with the option to convert into shares."
                    ),
                    takeaway=(
                        "A convertible bond is a straight bond plus an option to convert into shares, so its debt "
                        "portion is the present value of its coupons and face value at the pre-tax cost of debt and "
                        "the rest is equity, while preferred stock pays a fixed dividend like debt but gets no tax "
                        "deduction, so its cost falls between the costs of debt and equity."
                    ),
                ),
                _step(
                    "Financing Across the Life Cycle",
                    objective=(
                        "Match the typical mix of debt and equity to a firm's stage in the life cycle, from "
                        "equity-funded startups to mature firms that can carry debt."
                    ),
                    query="young growth companies equity mature companies borrow more debt life cycle",
                    source="transcript",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click through the stages from Startup to Mature stable and Decline, and at each stage say "
                        "whether the firm's cash flows could cover interest payments and whether it should raise "
                        "equity or debt."
                    ),
                    takeaway=(
                        "Early in the life cycle a firm has little cash flow to service debt and should be funded "
                        "almost entirely with equity, while mature firms with stable cash flows can borrow more, so "
                        "debt ratios should rise as a company matures."
                    ),
                ),
                _step(
                    "The Financing Hierarchy",
                    objective=(
                        "Rank the financing choices managers prefer, from retained earnings to preferred stock, and "
                        "explain the roles of flexibility and control."
                    ),
                    query="financing hierarchy retained earnings straight debt convertible new stock preferred",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on why managers rank preferred stock below straight debt, then reveal "
                        "the hint and tie the whole ranking to the two things managers value most: flexibility and "
                        "control."
                    ),
                    takeaway=(
                        "Managers prefer retained earnings, then straight debt, then convertible debt, then new stock, "
                        "with preferred stock last, because they value flexibility and control, and preferred stock "
                        "carries fixed payments without the tax deduction that debt gets."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Debt vs. equity test",
                    "Preferred stock and convertibles",
                    "Life-cycle financing",
                    "Financing hierarchy",
                ),
            ),
        ),
        _lesson(
            "cf-ug-04-roe-roc",
            "Measuring Return on Equity & Capital",
            summary=(
                "Measure accounting returns the way the course does: return on invested capital against the cost of "
                "capital, return on equity against the cost of equity, and the excess return that shows whether a firm "
                "creates value."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Invested Capital From the Balance Sheet",
                    objective=(
                        "Build invested capital from book values by adding book debt to book equity and netting out "
                        "cash."
                    ),
                    query="money invested in projects book value of capital operating income return",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the bars from Book Value of Equity through Book Value of Debt and Cash to Invested "
                        "Capital, and explain why cash is netted out before measuring the return on capital."
                    ),
                    takeaway=(
                        "Invested capital is the book value of debt plus the book value of equity minus cash, with "
                        "cash netted out because it earns no operating income, and because it rests on book values it "
                        "inherits every accounting choice behind them."
                    ),
                ),
                _step(
                    "Return on Capital Versus the Cost of Capital",
                    objective=(
                        "Compute return on invested capital as after-tax operating income divided by invested capital "
                        "and compare it with the cost of capital."
                    ),
                    query="return on invested capital after tax operating income compare cost of capital",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips for after-tax operating income and invested capital in the formula, "
                        "substitute Disney's 2013 figures from the lecture ($6.92 billion over about $55 billion), and "
                        "check that the result is about 12.61%."
                    ),
                    takeaway=(
                        "Return on invested capital is after-tax operating income divided by invested capital (book "
                        "debt plus book equity minus cash), and a firm's existing investments create value only when "
                        "that return exceeds its cost of capital."
                    ),
                ),
                _step(
                    "Return on Equity Versus the Cost of Equity",
                    objective=(
                        "Compute return on equity as net income divided by book equity and judge it against the cost "
                        "of equity, not the cost of capital."
                    ),
                    query="equity route return on equity net income book equity cost of equity",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Return on Capital and Return on Equity columns on income measure, capital "
                        "measure, and hurdle rate, then explain what goes wrong if a return on equity is compared with "
                        "the cost of capital."
                    ),
                    takeaway=(
                        "Return on equity is net income divided by the book value of equity and must be compared with "
                        "the cost of equity, just as return on capital is compared with the cost of capital; mixing "
                        "the equity and firm perspectives gives a misleading verdict."
                    ),
                ),
                _step(
                    "Excess Returns, EVA, and Competitive Advantage",
                    objective=(
                        "Convert an excess return into a dollar value with economic value added and connect lasting "
                        "excess returns to competitive advantages."
                    ),
                    query="excess return economic value added competitive advantage return on capital",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a firm that earns exactly its cost of capital and doubles its "
                        "invested capital, then open the hint and explain why Baidu's protected market let it earn far "
                        "more than its cost of capital."
                    ),
                    takeaway=(
                        "Economic value added is (return on capital - cost of capital) × invested capital, so growth "
                        "adds value only when return on capital beats the cost of capital, and excess returns last "
                        "only where competitive advantages keep competitors out."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=("Invested capital", "Return on capital", "Return on equity", "Excess returns and EVA"),
            ),
        ),
    ),
)


# CF-305 corporate-finance-exec-2016: Lecture transcripts only; no post-class tests.
_CORPORATE_FINANCE_EXEC_2016 = _course(
    "corporate-finance-exec-2016",
    "CF-305",
    track="corporate-finance",
    title="Corporate Finance (Executive 2016)",
    short_title="Corp Fin Exec",
    level="Seminar",
    hours="8 hrs",
    tagline="Condensed executive seminar distilling capital allocation, hurdle rates, and value creation for leaders.",
    outcome="Synthesize investment, financing, and payout decisions at the board level.",
    lessons=(
        _lesson(
            "cf-exec-01-roic-wacc",
            "Excess Returns: ROIC vs. WACC",
            summary=(
                "Set the hurdle rate with a market-weighted cost of capital, measure what existing investments earn "
                "with return on invested capital, and read the gap between the two as the source of value creation."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "The Hurdle Rate: A Market-Value Cost of Capital",
                    objective=(
                        "Compute a cost of capital that weights the cost of equity and the after-tax cost of debt by "
                        "market values rather than book values."
                    ),
                    query="cost of capital market value weights equity debt book value",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Book Value and Market Value columns for Disney's equity and debt, then explain "
                        "why the market-value weights put more weight on equity and produce a higher, and more honest, "
                        "cost of capital."
                    ),
                    takeaway=(
                        "The cost of capital weights the cost of equity and the after-tax cost of debt by market "
                        "values, because the hurdle rate should reflect what it would cost to buy the firm's equity "
                        "and debt today, not what accountants recorded."
                    ),
                ),
                _step(
                    "Return on Invested Capital",
                    objective=(
                        "Measure the return on a firm's existing investments as after-tax operating income divided by "
                        "invested capital."
                    ),
                    query="return on capital after tax operating income invested capital book value",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips for after-tax operating income ($6.92 billion) and invested capital ($54.9 "
                        "billion) in the ROIC formula, confirm Disney's 12.61% return, and set it against the 7.81% "
                        "cost of capital."
                    ),
                    takeaway=(
                        "Return on invested capital is after-tax operating income divided by book debt plus book "
                        "equity minus cash; Disney's 12.61% against a 7.81% cost of capital says its existing "
                        "investments earn an excess return of about 4.8%."
                    ),
                ),
                _step(
                    "Excess Return and Economic Value Added",
                    objective=(
                        "Translate the spread between return on capital and cost of capital into a dollar value with "
                        "economic value added."
                    ),
                    query="economic value added excess return times capital invested",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "In the EVA grid (return on capital on the rows, cost of capital on the columns), start at the "
                        "base cell of 12.61% against 7.81%, move to the cells where the two are equal and confirm EVA "
                        "is zero, then step return on capital down to watch the value created fade."
                    ),
                    takeaway=(
                        "Economic value added is (return on capital - cost of capital) × invested capital, which turns "
                        "the excess return into dollars: earning more than the cost of capital is good, and earning it "
                        "on more capital is better."
                    ),
                ),
                _step(
                    "Competitive Advantage and Accounting Caveats",
                    objective=(
                        "Trace a firm's excess return to its competitive advantages and spot accounting choices, such "
                        "as write-offs, that inflate return on capital."
                    ),
                    query=(
                        "excess returns competitive advantages barriers to entry return on capital accounting write "
                        "offs"
                    ),
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a company that has written off $16 billion of past mistakes, then "
                        "open the hint and explain why write-offs make its return on capital look better than its "
                        "investment record deserves."
                    ),
                    takeaway=(
                        "Lasting excess returns come from competitive advantages and barriers to entry, but because "
                        "return on capital rests on book values, write-offs of past mistakes and old assets carried at "
                        "historical cost can overstate it, so treat it as an approximation."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Market-value cost of capital",
                    "Return on invested capital",
                    "Excess return and EVA",
                    "Competitive advantage",
                ),
            ),
        ),
        _lesson(
            "cf-exec-02-agency-governance",
            "Agency Costs & Governance",
            summary=(
                "Test the four assumptions behind stock price maximization, see where conflicts among managers, "
                "stockholders, lenders, and markets break them, and judge the mechanisms meant to restore the balance."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "The Four Assumptions Behind Stock Price Maximization",
                    objective=(
                        "List the four assumptions that make maximizing the stock price equivalent to maximizing "
                        "stockholder wealth and the relationship each one governs."
                    ),
                    query="assumptions maximize stock price stockholders power managers bondholders protect markets",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the four rows (stockholders and managers, stockholders and lenders, the firm and "
                        "financial markets, the firm and society) and, for each, mark what has to be true and what "
                        "breaks when it fails."
                    ),
                    takeaway=(
                        "Stock price maximization works only if stockholders can hire and fire managers, lenders are "
                        "protected, markets get honest and timely information, and the firm bears its social costs; "
                        "when a link breaks, one group gains at another's expense."
                    ),
                ),
                _step(
                    "When Annual Meetings and Boards Fall Asleep",
                    objective=(
                        "Explain why annual meetings and captured boards fail to discipline managers and what activist "
                        "investors add."
                    ),
                    query="annual meeting proxy votes board of directors protect stockholders managers",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on what happens to the votes of stockholders who throw their proxies "
                        "away, then open the hint and explain how a board chosen by the CEO, as at Disney under "
                        "Eisner, stops protecting stockholders."
                    ),
                    takeaway=(
                        "Most stockholders skip annual meetings and unreturned proxies go to management, and boards "
                        "are often picked by the CEO, so the formal checks on managers are weak, which is why activist "
                        "investors who buy stakes and push for change matter."
                    ),
                ),
                _step(
                    "Takeover Defenses and Greenmail",
                    objective=(
                        "Evaluate how poison pills and greenmail protect incumbent managers at the expense of the "
                        "stockholders they are meant to serve."
                    ),
                    query="poison pill rights plan takeover greenmail premium stockholders managers",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the rows for a poison pill and greenmail, and for each say who pays, who benefits, "
                        "and what happens to the takeover premium stockholders would otherwise have received."
                    ),
                    takeaway=(
                        "Greenmail spends stockholders' money to buy out a hostile bidder and a poison pill makes a "
                        "takeover prohibitively expensive, so both deny stockholders the premium a bidder would pay "
                        "and protect incumbent managers rather than the owners they claim to serve."
                    ),
                ),
                _step(
                    "Lenders, Markets, and Society",
                    objective=(
                        "Recognize how stockholders can expropriate lenders, how managers delay bad news to markets, "
                        "and why ignoring social costs undermines the objective."
                    ),
                    query="bondholders lend money protect themselves loopholes bad news markets",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a firm that takes on much riskier projects after borrowing at a low "
                        "rate, then open the hint and explain how that moves wealth from lenders to stockholders and "
                        "why lenders respond with covenants."
                    ),
                    takeaway=(
                        "Lenders who do not protect themselves lose wealth when stockholders take riskier projects or "
                        "borrow more, markets are misled when managers delay or spin bad news, and firms that push "
                        "costs onto society invite backlash, so each link needs its own protection."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Stock price maximization assumptions",
                    "Managers vs. stockholders",
                    "Takeover defenses",
                    "Lenders and markets",
                ),
            ),
        ),
        _lesson(
            "cf-exec-03-uncertainty",
            "Capital Allocation Under Uncertainty",
            summary=(
                "Make the investment decision with net present value at a hurdle rate that fits the project, then "
                "confront uncertainty with payback, what-if analysis, scenarios, and simulations."
            ),
            minutes=30,
            level="Seminar",
            steps=(
                _step(
                    "The Decision Rule: NPV and IRR",
                    objective=(
                        "Apply the net present value rule and the internal rate of return to a project and explain why "
                        "NPVs add up across projects."
                    ),
                    query="decision rule net present value internal rate of return time weighted return",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips for the cash flow, the discount rate, and the year in the NPV formula, use "
                        "the worked substitution to check the sign of the NPV, and say what the IRR is: the discount "
                        "rate at which NPV equals zero."
                    ),
                    takeaway=(
                        "Take a project when its NPV, with cash flows discounted at a hurdle rate that reflects the "
                        "project's risk, is positive; the IRR is the rate that sets NPV to zero, and because NPVs are "
                        "additive, a positive-NPV project raises firm value by its NPV."
                    ),
                ),
                _step(
                    "A Hurdle Rate That Fits the Project",
                    objective=(
                        "Adjust a project's hurdle rate for the project's own risk, including country risk, instead of "
                        "using one company-wide rate."
                    ),
                    query="project hurdle rate country risk premium Brazil theme park cost of capital",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare Disney's company-wide cost of capital with the hurdle rate for the Rio theme park, "
                        "which adds Brazil's country risk premium, then list the projects that one rate for everything "
                        "would wrongly accept or reject."
                    ),
                    takeaway=(
                        "A hurdle rate should reflect the risk of the project, not of the company, so a theme park in "
                        "Brazil carries Brazil's country risk premium, and a single company-wide rate overinvests in "
                        "risky projects and underinvests in safe ones."
                    ),
                ),
                _step(
                    "Payback and What-If Analysis",
                    objective=(
                        "Use payback and what-if analysis to test how sensitive a project decision is to the inputs "
                        "you are unsure about."
                    ),
                    query="respond to uncertainty payback what if analysis scenarios net present value",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Start at the ringed base case of the NPV grid, with revenue on one axis and the discount rate "
                        "on the other, click outward until you find the cells where NPV turns negative, and ask "
                        "whether those inputs are plausible before letting them change the decision."
                    ),
                    takeaway=(
                        "Payback (about 10 years for the theme park, and about 17 once the 8.46% required return is "
                        "charged) and what-if questions help you live with uncertainty and find the inputs that could "
                        "flip the decision, but they supplement the NPV rule rather than replace it."
                    ),
                ),
                _step(
                    "From Scenarios to Simulations",
                    objective=(
                        "Explain why piling up scenarios can muddle a decision and how a simulation turns input "
                        "distributions into a distribution of NPVs."
                    ),
                    query="what if analysis scenarios net present value simulation distribution uncertainty",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a team that ran 105 scenarios and found 55 positive and 50 negative "
                        "NPVs, then open the hint and explain what a simulation adds when it draws each input from a "
                        "distribution 100,000 times and finds about a 10% chance that the project is a bad one."
                    ),
                    takeaway=(
                        "Scenarios help only when they are tied back to the decision, since 105 scenarios that split "
                        "55 to 50 tell a manager nothing, while a simulation turns input distributions into a "
                        "distribution of NPVs whose median sits near the base case and whose share below zero measures "
                        "the chance of a bad project."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "NPV and IRR",
                    "Project-specific hurdle rates",
                    "Payback and what-if analysis",
                    "Scenarios and simulations",
                ),
            ),
        ),
        _lesson(
            "cf-exec-04-value-levers",
            "Four Levers of Intrinsic Value",
            summary=(
                "Trace intrinsic value to four levers: cash flows from existing assets, growth earned through "
                "reinvestment, the length of the high-growth period, and the cost of capital, and see which ones "
                "management can pull."
            ),
            minutes=30,
            level="Seminar",
            steps=(
                _step(
                    "The Drivers of Value",
                    objective=(
                        "Identify the four drivers of a firm's intrinsic value and the management actions that move "
                        "each one."
                    ),
                    query="value driven cash flows existing assets growth discount rate cost of capital",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the four lever rows (cash flows from existing assets, expected growth, length of the "
                        "high-growth period, cost of capital) and, for each, pick a management action from the lecture "
                        "that would move it, such as changing the debt ratio or reinvesting better."
                    ),
                    takeaway=(
                        "Intrinsic value rises when a firm earns more cash flow from existing assets, grows faster "
                        "through efficient reinvestment, stretches the period of excess returns, or lowers its cost of "
                        "capital; an action that moves none of these levers cannot create value."
                    ),
                ),
                _step(
                    "Growth Has to Be Earned",
                    objective=(
                        "Calculate expected growth as the reinvestment rate times the return on capital and explain "
                        "why faster growth needs more or better reinvestment."
                    ),
                    query="expected growth reinvestment rate return on capital reinvest more better",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the chips for the reinvestment rate and the return on capital in g = Reinvestment Rate "
                        "× ROC, then work out what Disney's managers would have to change to lift expected growth from "
                        "about 6.8% to 9%."
                    ),
                    takeaway=(
                        "Expected growth in operating income equals the reinvestment rate times the return on capital, "
                        "so a firm can grow faster only by reinvesting more or reinvesting at higher returns, and "
                        "sustaining high growth means keeping both high."
                    ),
                ),
                _step(
                    "Stable Growth and the Terminal Value",
                    objective=(
                        "Apply the terminal value rules: cap stable growth at the risk-free rate, reinvest enough to "
                        "sustain it, and let excess returns fade."
                    ),
                    query="stable growth terminal value growth rate less than risk free rate mature company",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Hold the 8% cost-of-capital row and step across the stable growth columns: the present value "
                        "of the terminal value climbs from about $1,063 million at 1.5% to $1,565 million at 3.5%, but "
                        "3.5% is above the lecture's 2.75% US dollar risk-free rate, so only the 1.5% and 2.5% columns "
                        "respect the stable-growth cap."
                    ),
                    takeaway=(
                        "Terminal value is next year's cash flow divided by (r - g), so pushing g toward r inflates "
                        "value without limit; stable growth should not exceed the risk-free rate, must be funded by "
                        "reinvesting g ÷ ROC of operating income, and should come with a return on capital drifting "
                        "toward the cost of capital."
                    ),
                ),
                _step(
                    "Pulling the Levers",
                    objective=(
                        "Assess how changing the debt ratio, the reinvestment policy, or the operating strategy alters "
                        "a company's intrinsic value."
                    ),
                    query="run company differently change debt ratio reinvest revalue company",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which change would raise Disney's value, then open the hint and name "
                        "the lever the answer pulls: the cost of capital for a debt-ratio change, growth for a "
                        "reinvestment change."
                    ),
                    takeaway=(
                        "Restructuring creates value only through the levers: moving toward the optimal debt ratio "
                        "lowers the cost of capital, investing at returns above the cost of capital adds valuable "
                        "growth, and exiting investments that earn less than their cost of capital frees up cash flow."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Drivers of value",
                    "Growth from reinvestment",
                    "Terminal value discipline",
                    "Value enhancement",
                ),
            ),
        ),
    ),
)


# ---------------------------------------------------------------------------------------------------------------
# TRACK 03: Valuation & Investing
# ---------------------------------------------------------------------------------------------------------------

# VAL-301 valuation-online: Slides and lecture transcripts; post-class documents for sessions 1-24 and 19A.
_VALUATION_ONLINE = _course(
    "valuation-online",
    "VAL-301",
    track="valuation-investing",
    title="Valuation (Online)",
    short_title="Valuation Online",
    level="Core",
    hours="16 hrs",
    tagline=(
        "End-to-end intrinsic DCF valuation: the cost of capital, cash flows and reinvestment, terminal value "
        "mechanics, and relative pricing with multiples."
    ),
    outcome="Build and stress-test full DCF valuations and relative multiples.",
    lessons=(
        _lesson(
            "val-online-01-dcf-wacc",
            "DCF Architecture & WACC",
            summary=(
                "See how a discounted cash flow valuation is assembled, then build the discount rate that matches cash "
                "flows to the firm: a cost of capital that weights the cost of equity and the after-tax cost of debt "
                "by market values."
            ),
            minutes=35,
            level="Core",
            steps=(
                _step(
                    "The DCF Blueprint: Matching Cash Flows to Discount Rates",
                    objective=(
                        "Explain why intrinsic value is the present value of expected cash flows, and why cash flows "
                        "to the firm are discounted at the cost of capital while cash flows to equity are discounted "
                        "at the cost of equity."
                    ),
                    query="intrinsic valuation present value expected cash flows firm equity discount rate",
                    source="slide",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Discount Rate (%) from 8% to 12% and watch every present value bar shrink, with the "
                        "distant years and the terminal value losing a far larger share of their value than year 1."
                    ),
                    takeaway=(
                        "Value is the present value of expected cash flows, and the discount rate must match the cash "
                        "flow: free cash flow to the firm at the cost of capital, cash flow to equity at the cost of "
                        "equity."
                    ),
                ),
                _step(
                    "Risk-Free Rate and Equity Risk Premium",
                    objective=(
                        "Estimate the cost of equity from a default-free risk-free rate in the currency of the "
                        "valuation and a forward-looking equity risk premium."
                    ),
                    query="riskfree rate default free currency equity risk premium implied historical",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Risk-Free Rate, Beta and Equity Risk Premium chips in the CAPM formula, then use "
                        "the worked substitution to confirm that raising the premium by 1 percentage point lifts the "
                        "cost of equity by beta times 1%."
                    ),
                    takeaway=(
                        "The risk-free rate must be default-free and in the same currency as the cash flows, and an "
                        "implied premium backed out of today's stock prices is forward-looking, while a historical "
                        "average is noisy and backward-looking."
                    ),
                ),
                _step(
                    "Bottom-Up Betas",
                    objective=(
                        "Build a bottom-up beta by value-weighting the unlevered betas of the businesses a firm "
                        "operates in and relevering the result at the firm's own debt-to-equity ratio."
                    ),
                    query="bottom up beta SAP software consulting unlevered beta business weights",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "In the business-mix table, multiply each business's value weight (revenues times EV/Sales) by "
                        "its unlevered beta and add them up (SAP: 80% × 1.30 + 20% × 1.05 = 1.25), then relever at the "
                        "1.41% debt-to-equity ratio to reach the 1.26 levered beta."
                    ),
                    takeaway=(
                        "A bottom-up beta, the value-weighted average of the unlevered betas of a firm's businesses "
                        "relevered at its current debt-to-equity ratio, is more precise and more current than a single "
                        "regression beta."
                    ),
                ),
                _step(
                    "Cost of Debt and WACC at Market Value Weights",
                    objective=(
                        "Combine the cost of equity with an after-tax cost of debt, built from the risk-free rate plus "
                        "a default spread, using market-value weights to compute WACC."
                    ),
                    query="estimating market value debt book value debt cost of capital weights Embraer",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Set Debt ratio, D/(D+E), to 16%, Embraer's market-value weight, then to 37%, its book-value "
                        "weight, and watch WACC fall as cheaper debt is overweighted; then slide Marginal tax rate "
                        "from 20% to 40% to see the after-tax cost of debt drop."
                    ),
                    takeaway=(
                        "WACC weights the cost of equity and the after-tax cost of debt by market values, because book "
                        "values misstate what investors' claims are worth today and so misstate the cost of capital."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2", "3", "4", "5", "6"),
                topics=(
                    "DCF consistency",
                    "Risk-free rate and equity risk premium",
                    "Bottom-up betas",
                    "Cost of debt",
                    "Market-value WACC",
                ),
            ),
        ),
        _lesson(
            "val-online-02-cash-flows",
            "Cash Flows & Reinvestment",
            summary=(
                "Turn reported earnings into free cash flow to the firm, clean up operating income for leases and R&D, "
                "and tie expected growth to how much a firm reinvests and how well it reinvests."
            ),
            minutes=35,
            level="Core",
            steps=(
                _step(
                    "From EBIT to Free Cash Flow to the Firm",
                    objective=(
                        "Compute free cash flow to the firm by subtracting taxes, net capital expenditures and the "
                        "change in non-cash working capital from operating income."
                    ),
                    query="free cash flow firm after-tax operating income net capital expenditures working capital",
                    source="slide",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the Capital Expenditures, Depreciation and Change in Working Capital bars, then compare "
                        "the net reinvestment they add up to with the after-tax operating income (NOPAT) bar to see "
                        "how much of the earnings is plowed back into the business."
                    ),
                    takeaway=(
                        "Free cash flow to the firm is EBIT(1 - t) minus net capital expenditures minus the change in "
                        "non-cash working capital: the cash left for all claimholders after the firm reinvests for "
                        "growth."
                    ),
                ),
                _step(
                    "Getting Earnings Right: Leases and R&D",
                    objective=(
                        "Restate operating income and invested capital by treating operating leases as debt and R&D as "
                        "a capital expenditure."
                    ),
                    query=(
                        "operating leases debt research development expenses capitalize research asset operating income"
                    ),
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Conventional Accounting column with the Operating Leases Treated as Debt column "
                        "row by row: for The Gap, operating income rises from $1,012 million to $1,362 million and "
                        "debt to $6,367 million, while the return on capital falls from 12.90% to 9.30%."
                    ),
                    takeaway=(
                        "Treating operating leases as debt and R&D as a capital expenditure restates operating income, "
                        "invested capital and the return on capital, so the numbers reflect what the firm really earns "
                        "on all the capital it has invested."
                    ),
                ),
                _step(
                    "Fundamental Growth: Reinvestment Rate Times Return on Capital",
                    objective=(
                        "Estimate expected growth in operating income as the reinvestment rate multiplied by the "
                        "return on capital, and see the trade-off it creates with free cash flow."
                    ),
                    query="expected growth reinvestment rate return on capital efficiency growth",
                    source="transcript",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Hold Return on capital at 10% and slide Reinvestment rate from 20% to 60%: expected growth "
                        "rises from 2% to 6% while FCFF falls from 80% to 40% of NOPAT."
                    ),
                    takeaway=(
                        "Expected growth in operating income equals the reinvestment rate times the return on capital, "
                        "so growth has to be paid for with cash flow reinvested today."
                    ),
                ),
                _step(
                    "Growth Without Profits: Revenue Growth, Target Margins and Sales-to-Capital",
                    objective=(
                        "Forecast cash flows for a young, money-losing firm from revenue growth, a target operating "
                        "margin and the reinvestment implied by a sales-to-capital ratio."
                    ),
                    query="Sirius revenue growth target operating margin sales to capital ratio reinvestment",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Discount Rate (%) from 10% to 14% and watch the large positive cash flows of the later "
                        "years lose far more present value than the early negative ones, so a young firm's value falls "
                        "sharply."
                    ),
                    takeaway=(
                        "For a young firm, value comes from revenue growth, convergence to a target margin and the "
                        "reinvestment a sales-to-capital ratio demands, checked against a plausible return on capital."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7", "8"),
                topics=(
                    "Free cash flow to the firm",
                    "Leases and R&D adjustments",
                    "Net capital expenditures and working capital",
                    "Fundamental growth",
                    "Revenue growth and margins",
                ),
            ),
        ),
        _lesson(
            "val-online-03-terminal-value",
            "Terminal Value & Sensitivity",
            summary=(
                "Close a DCF with a terminal value that respects the growth cap, the reinvestment stable growth "
                "requires and the excess returns it assumes, then stress-test how much value moves with WACC and "
                "terminal growth."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Closing the Valuation: Liquidation or Going Concern",
                    objective=(
                        "Distinguish liquidation value and going-concern value as legitimate ways to close a DCF, and "
                        "explain why an exit multiple turns it into a relative valuation."
                    ),
                    query="terminal value liquidation value going concern perpetual growth exit multiple",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Choose an answer before you open the hint, check it, then sort the three ways to close a "
                        "valuation (liquidation value, a growing perpetuity and an exit multiple) into intrinsic and "
                        "relative."
                    ),
                    takeaway=(
                        "A terminal value should come from liquidation value or a growing perpetuity; an exit multiple "
                        "turns the DCF into a forward relative valuation."
                    ),
                ),
                _step(
                    "The Growth Cap: Terminal Growth at or Below the Risk-Free Rate",
                    objective=(
                        "Compute a growing-perpetuity terminal value and explain why the stable growth rate should not "
                        "exceed the risk-free rate."
                    ),
                    query="stable growth rate cannot exceed growth rate economy riskfree rate cap",
                    source="slide",
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "Hold Cost of capital (WACC) at 8% and slide Stable growth rate from 1% to 4%: the terminal "
                        "value climbs from about 14 to 26 times the final-year cash flow, because the gap between WACC "
                        "and growth shrinks."
                    ),
                    takeaway=(
                        "No firm can grow faster than the economy forever, and capping stable growth at the risk-free "
                        "rate keeps terminal growth consistent with the discount rate."
                    ),
                ),
                _step(
                    "Reinvestment and Excess Returns in Stable Growth",
                    objective=(
                        "Set the stable-growth reinvestment rate equal to growth divided by the return on capital, and "
                        "explain why growth adds no value when that return equals the cost of capital."
                    ),
                    query="stable growth reinvestment rate return on capital excess returns cost of capital",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the g, ROC and WACC chips in the terminal value formula, then rework the example with "
                        "the return on capital set equal to WACC: the growth terms cancel and the terminal value "
                        "becomes next year's EBIT(1 - t) divided by WACC."
                    ),
                    takeaway=(
                        "In stable growth the reinvestment rate must equal g divided by the return on capital, and "
                        "when that return equals the cost of capital, growth leaves the terminal value unchanged."
                    ),
                ),
                _step(
                    "Stress-Testing Value: WACC Against Terminal Growth",
                    objective=(
                        "Read a two-way sensitivity grid to see how much value moves with WACC and terminal growth, "
                        "and where the estimate is most fragile."
                    ),
                    query="terminal value growth rate cost of capital assumptions valuation rules check",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell, then its neighbors with one notch higher terminal growth and one "
                        "notch higher WACC, and compare how far value moves; then check the corner where growth sits "
                        "closest to WACC."
                    ),
                    takeaway=(
                        "Because the terminal value is usually the largest piece of a DCF, value is highly sensitive "
                        "to WACC and terminal growth, and most fragile where growth approaches the discount rate."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("9",),
                topics=(
                    "Closure approaches",
                    "Stable growth cap",
                    "Stable-growth reinvestment",
                    "Excess returns",
                    "WACC and growth sensitivity",
                ),
            ),
        ),
        _lesson(
            "val-online-04-multiples",
            "Relative Valuation & Multiples",
            summary=(
                "Price an asset against comparable assets with multiples, using the discipline of defining, "
                "describing, analyzing and applying each multiple, and controlling for the fundamentals that drive it."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "The Four Steps to Understanding Multiples",
                    objective=(
                        "Apply the define, describe, analyze and apply steps to check that a multiple is consistent, "
                        "well understood and compared across truly similar firms."
                    ),
                    query="relative valuation four steps multiples define describe analyze apply comparable",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Choose an answer before you open the hint, check it, then name which of the four steps "
                        "(define, describe, analyze, apply) the question was testing."
                    ),
                    takeaway=(
                        "Use a multiple only after you define it consistently, describe its distribution, analyze the "
                        "fundamentals that drive it, and apply it to firms that are truly comparable."
                    ),
                ),
                _step(
                    "PE Ratios and Their Fundamentals",
                    objective=(
                        "Derive the PE ratio of a stable-growth firm from its payout ratio, expected growth and cost "
                        "of equity, and use it to judge whether a low PE signals a bargain."
                    ),
                    query="PE ratio payout ratio expected growth cost of equity fundamentals",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Payout Ratio, Expected Growth and Cost of Equity chips in PE = Payout × (1 + g) / "
                        "(r - g), then use the worked substitution to check that a higher cost of equity lowers the PE "
                        "when payout and growth are held fixed."
                    ),
                    takeaway=(
                        "A stable firm's PE equals its payout ratio times (1 + g) divided by (r - g), so a low PE is a "
                        "bargain only when it is not explained by high risk or low growth."
                    ),
                ),
                _step(
                    "Enterprise Value and EV/EBITDA",
                    objective=(
                        "Build enterprise value from the market values of equity and debt net of cash, and identify "
                        "the fundamentals that drive EV/EBITDA: the tax rate, reinvestment needs, cost of capital and "
                        "growth."
                    ),
                    query="enterprise value EBITDA multiple determinants cost capital tax rate reinvestment growth",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click the Debt bar and then the Cash bar to see why enterprise value adds debt and nets out "
                        "cash, so that EV/EBITDA compares the value of operating assets with the cash flow those "
                        "assets generate."
                    ),
                    takeaway=(
                        "Enterprise value, equity plus debt minus cash, measures the operating assets, so it pairs "
                        "with EBITDA, and a low EV/EBITDA can simply reflect high taxes, heavy reinvestment needs, "
                        "high risk or low growth."
                    ),
                ),
                _step(
                    "Companion Variables: Price-to-Book and EV/Sales",
                    objective=(
                        "Pair price-to-book with return on equity and EV/Sales with operating margin to separate cheap "
                        "firms from firms that deserve low multiples."
                    ),
                    query="price book ratio return on equity revenue multiples operating margin companion variable",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Scan the price-to-book and return-on-equity columns together and pick the firm with a low "
                        "price-to-book ratio and a high return on equity: that mismatch, not a low multiple alone, is "
                        "what signals a bargain."
                    ),
                    takeaway=(
                        "Every multiple has a companion variable, return on equity for price-to-book and operating "
                        "margin for EV/Sales, and a low multiple signals a bargain only when its companion is strong."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("14", "15", "16", "17", "18"),
                topics=(
                    "Four steps for multiples",
                    "PE fundamentals",
                    "Enterprise value and EV/EBITDA",
                    "Price-to-book and ROE",
                    "Revenue multiples and margins",
                ),
            ),
        ),
    ),
)


# INV-302 investment-philosophies: Slides and lecture transcripts; post-class tests with solutions for sessions 1-42N.
_INVESTMENT_PHILOSOPHIES = _course(
    "investment-philosophies",
    "INV-302",
    track="valuation-investing",
    title="Investment Philosophies",
    short_title="Inv. Philosophies",
    level="Core",
    hours="12 hrs",
    tagline=(
        "Market efficiency, value, growth, momentum, arbitrage, and indexing: how each philosophy wins, how it fails, "
        "and which one fits you."
    ),
    outcome="Contrast major investing strategies, required edges, and empirical evidence.",
    lessons=(
        _lesson(
            "inv-phil-01-efficiency-costs",
            "Market Efficiency & Trading Costs",
            summary=(
                "Start with what an investment philosophy is, then learn what market efficiency does and does not "
                "imply, how to test a market-beating strategy, and how trading costs turn paper profits into real "
                "returns."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "An Investment Philosophy Is a Bet on Market Mistakes",
                    objective=(
                        "Distinguish an investment philosophy, a coherent view of how markets work and where they err, "
                        "from the strategies that put it into practice."
                    ),
                    query="investment philosophy versus strategy market mistakes investor behavior beliefs",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the excerpts side by side and sort the examples they give into philosophies (beliefs "
                        "about market mistakes) and strategies (rules such as buying low PE stocks)."
                    ),
                    takeaway=(
                        "An investment philosophy is a coherent belief about how markets work and which mistakes "
                        "investors make consistently; strategies such as buying low PE stocks are ways to put it into "
                        "practice."
                    ),
                ),
                _step(
                    "What Market Efficiency Does and Does Not Imply",
                    objective=(
                        "Explain that an efficient market price is an unbiased estimate of value with random errors, "
                        "and what that implies for active investors."
                    ),
                    query="efficient market price unbiased estimate value active investing inefficiencies",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Choose an answer on what an efficient market rules out before you open the hint, then check "
                        "whether your choice confuses random pricing errors with no pricing errors at all."
                    ),
                    takeaway=(
                        "In an efficient market the price is an unbiased estimate of value: prices still deviate from "
                        "value, but the errors are random, so no strategy can be expected to earn excess returns "
                        "consistently after risk and costs."
                    ),
                ),
                _step(
                    "Testing Market-Beating Strategies",
                    objective=(
                        "Evaluate a claimed market-beating strategy by adjusting for risk, recognizing that every test "
                        "is a joint test of market efficiency and the risk model."
                    ),
                    query="testing market efficiency joint test risk adjusted returns Sharpe ratio Jensen alpha",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Sharpe ratio, information ratio and Jensen's alpha rows, and read each one's "
                        "Biases cell to see which kinds of strategies it flatters or penalizes."
                    ),
                    takeaway=(
                        "Every test of market efficiency is a joint test of the market and the risk model, so apparent "
                        "excess returns may reflect a flawed risk adjustment, data mining or survivor bias rather than "
                        "a true inefficiency."
                    ),
                ),
                _step(
                    "Trading Costs: From Paper Profits to Real Returns",
                    objective=(
                        "Identify the components of trading costs, brokerage, the bid-ask spread, price impact and the "
                        "opportunity cost of waiting, and judge which strategies they hurt most."
                    ),
                    query="trading costs brokerage bid ask spread price impact opportunity cost waiting",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read down the four cost rows and mark which ones rise when you must trade quickly or in large "
                        "size: price impact grows with both, waiting trades it for an opportunity cost, and brokerage, "
                        "the most visible cost, is usually the smallest."
                    ),
                    takeaway=(
                        "Brokerage is usually the smallest trading cost; the bid-ask spread and price impact are "
                        "largest for illiquid, low-priced stocks, large portfolios and strategies that need speed, and "
                        "they can erase a strategy's paper profits."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "6", "7", "8"),
                topics=("Philosophy versus strategy", "Market efficiency", "Testing strategies", "Trading costs"),
            ),
        ),
        _lesson(
            "inv-phil-02-value-traps",
            "Value Investing & Value Traps",
            summary=(
                "Meet the three kinds of value investors, passive screeners, contrarians and activists, and learn why "
                "stocks that look cheap on PE or price-to-book can turn into value traps."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Who Is a Value Investor?",
                    objective=(
                        "Contrast the simplistic and too-broad definitions of value investing with the three kinds of "
                        "value investors, from screeners in Ben Graham's tradition to contrarians and activists."
                    ),
                    query="value investor Graham screens Buffett lessons definition types",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the excerpts side by side and sort what they describe into the three kinds of value "
                        "investors (Graham-style passive screeners, contrarians and activists), noting the market "
                        "mistake each one expects to exploit."
                    ),
                    takeaway=(
                        "Value investors look for bargains among assets in place, through Graham-style screens, "
                        "contrarian bets that markets overreact, or activism that changes how a company is run."
                    ),
                ),
                _step(
                    "Passive Screens: Low PE, Low Price-to-Book and High Dividends",
                    objective=(
                        "Explain what low PE, low price-to-book and high dividend yield screens look for, and why each "
                        "can flag firms that deserve to be cheap."
                    ),
                    query="screening trifecta low PE low price book high dividend yield stocks",
                    source="slide",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the ROE and Cost of Equity chips in PBV = (ROE - g) / (Cost of Equity - g) and use the "
                        "worked substitution to confirm that a firm earning exactly its cost of equity trades at one "
                        "times book, so a firm earning less deserves a price below book."
                    ),
                    takeaway=(
                        "Low PE, low price-to-book and high dividend yield screens find cheap stocks, but a firm with "
                        "a low return on equity, high risk or poor growth deserves a low multiple."
                    ),
                ),
                _step(
                    "Avoiding the Value Trap",
                    objective=(
                        "Define a value trap and layer screens for low risk, growth and high-quality growth on top of "
                        "cheapness to avoid one."
                    ),
                    query="value trap looks cheap stays cheap screen low risk high quality growth",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the four screen rows in order, cheapness, low risk, growth and quality of growth, and "
                        "note which trap each one removes: cheap but risky, cheap but not growing, or cheap but "
                        "reinvesting at poor returns."
                    ),
                    takeaway=(
                        "A value trap is a stock that looks cheap and stays cheap or gets cheaper, so screen for low "
                        "risk, some growth and high-quality growth, not for cheapness alone."
                    ),
                ),
                _step(
                    "Contrarians, Activists and the Evidence on Value",
                    objective=(
                        "Assess the evidence on contrarian loser portfolios, activist value investing and the fading "
                        "payoff to value screens, and what it takes to profit from them."
                    ),
                    query="contrarian loser stocks overreaction long time horizon activist value evidence",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on DeBondt and Thaler's loser portfolios and find the two caveats attached to "
                        "the result: loser portfolios are full of low-priced stocks with high transaction costs, and "
                        "you need a long time horizon for them to win out."
                    ),
                    takeaway=(
                        "Contrarian and activist value strategies have paid off mainly for patient investors with long "
                        "horizons, low trading costs or the capital to force change, and the classic value screens "
                        "have lost much of their edge in recent decades."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("12", "13", "14", "15", "16"),
                topics=(
                    "Defining value investing",
                    "Passive value screens",
                    "Value traps",
                    "Contrarian investing",
                    "Activist value investing",
                ),
            ),
        ),
        _lesson(
            "inv-phil-03-growth-momentum",
            "Growth, GARP & Momentum Evidence",
            summary=(
                "Examine what growth investors believe, how GARP screens such as the PEG ratio look for growth at a "
                "reasonable price, and what the evidence says about growth stocks, price momentum and reversal."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "What Growth Investors Believe",
                    objective=(
                        "Explain the growth investor's bet that markets misprice growth assets, and the forms it "
                        "takes: small-cap, IPO, passive growth screening and activist growth investing."
                    ),
                    query="growth investor value growth assets underestimated small cap IPO",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the growth and value excerpts side by side and find the belief each one depends on: that "
                        "markets misprice growth assets, or that they misprice assets in place."
                    ),
                    takeaway=(
                        "Growth investors care about value as much as value investors do, but bet that their edge lies "
                        "in valuing growth assets that the market is underestimating."
                    ),
                ),
                _step(
                    "Growth at a Reasonable Price: PEG Ratios",
                    objective=(
                        "Compute a PEG ratio and explain why low-PEG screens tend to favor riskier firms unless you "
                        "control for risk."
                    ),
                    query="growth reasonable price PEG ratio PE divided expected growth rate screens",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the PE and Expected Growth chips in PEG = PE / g and redo the worked example for a "
                        "stock with a PE of 20 and expected growth of 10% (a PEG of 2), then reason why a riskier "
                        "stock with the same growth deserves a lower PEG."
                    ),
                    takeaway=(
                        "The PEG ratio divides PE by expected growth, but riskier firms deserve lower PEG ratios, so a "
                        "low PEG signals a bargain only after you control for risk and the quality of growth."
                    ),
                ),
                _step(
                    "Price Momentum and Long-Term Reversal",
                    objective=(
                        "Summarize the evidence on serial correlation in returns: little or negative over very short "
                        "periods, positive momentum over months, and reversal over several years."
                    ),
                    query="random walk serial correlation price momentum reversal winners losers",
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read across the short-term, medium-term and long-term rows and match each horizon with the "
                        "strategy it supports: trade with the trend over months and against it over years."
                    ),
                    takeaway=(
                        "Returns show momentum over several months, with past-year winners beating losers by about "
                        "16.5% a year between 1945 and 2010, but they reverse over longer horizons, and both patterns "
                        "are strongest in smaller, less liquid stocks."
                    ),
                ),
                _step(
                    "The Evidence on Growth Investing",
                    objective=(
                        "Weigh the evidence that low-PE stocks have outperformed high-PE stocks against the reasons "
                        "active growth investing can still pay off."
                    ),
                    query="lowest PE highest PE stocks returns active growth funds value funds Malkiel",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide that ranks returns by PE class and compare the Lowest PE and Highest PE rows "
                        "across the 1952-2018 and 1999-2018 columns: the value edge shrinks from 6.14% to 1.68% a year."
                    ),
                    takeaway=(
                        "Low-PE stocks have outperformed high-PE stocks over long periods, but that edge has narrowed, "
                        "and active growth managers seem to add more against their index than active value managers."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("9", "17", "19", "21"),
                topics=(
                    "Growth investing beliefs",
                    "PEG ratio screens",
                    "Price momentum and reversal",
                    "Growth versus value evidence",
                ),
            ),
        ),
        _lesson(
            "inv-phil-04-arbitrage-indexing",
            "Arbitrage, Indexing & Choosing a Philosophy",
            summary=(
                "Separate pure, near and speculative arbitrage by the risk they carry, weigh the evidence that makes "
                "indexing the default for most investors, and match a philosophy to your own horizon and beliefs."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Pure, Near and Speculative Arbitrage",
                    objective=(
                        "Classify arbitrage strategies as pure, near or speculative by whether the assets are "
                        "identical and whether their prices are guaranteed to converge."
                    ),
                    query="pure arbitrage near arbitrage speculative arbitrage identical assets riskless profit",
                    source="slide",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Choose an answer before you open the hint, then test your choice against the two questions "
                        "that define pure arbitrage: are the assets identical, and is price convergence guaranteed?"
                    ),
                    takeaway=(
                        "Pure arbitrage needs identical assets priced differently with guaranteed convergence, so it "
                        "is rare and found mostly in derivatives and fixed income markets; near and speculative "
                        "arbitrage give up those guarantees and carry real risk."
                    ),
                ),
                _step(
                    "Where Arbitrage Risk Hides",
                    objective=(
                        "Explain how near and speculative arbitrage, such as closed-end fund discounts, paired trading "
                        "and merger arbitrage, expose investors to losses when prices fail to converge."
                    ),
                    query="merger arbitrage spread target takeover paired trading closed end funds risk",
                    source="slide",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the excerpts side by side and, for each strategy they describe (closed-end fund "
                        "discounts, paired trading or merger arbitrage), find the risk that can turn the trade into a "
                        "loss: no forced convergence, a pair that stops moving together, or a deal that fails."
                    ),
                    takeaway=(
                        "Near and speculative arbitrage can earn excess returns, but convergence is not guaranteed, "
                        "and strategies like merger arbitrage earn modest gains most of the time and large losses when "
                        "they fail."
                    ),
                ),
                _step(
                    "The Case for Indexing",
                    objective=(
                        "Use the evidence on individual and professional active investors and on the persistence of "
                        "fund performance to decide when passive investing wins."
                    ),
                    query=(
                        "individual investors investment clubs net return index fund money managers continuity "
                        "performance"
                    ),
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on individual investors and compare the net annual returns from 1991 to 1996: "
                        "17.8% for an S&P 500 index fund, 16.4% for the average individual investor and 14.1% for "
                        "investment clubs."
                    ),
                    takeaway=(
                        "Most active investors, individual and professional, fail to beat the market after costs, and "
                        "past winners rarely repeat, which makes a low-cost index fund the default choice."
                    ),
                ),
                _step(
                    "Choosing a Philosophy That Fits You",
                    objective=(
                        "Match an investment philosophy to your time horizon, patience, risk aversion and beliefs "
                        "about how markets fail."
                    ),
                    query=(
                        "choosing investment philosophy time horizon momentum contrarian opportunistic short term long "
                        "term"
                    ),
                    source="slide",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Find the row for your own time horizon (short, medium or long term) and read across the "
                        "Momentum, Contrarian and Opportunistic columns to list the philosophies that fit it."
                    ),
                    takeaway=(
                        "There is no single best philosophy: the right one matches your time horizon, patience and "
                        "risk aversion and rests on a belief about market mistakes that the evidence supports."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("27", "28", "29", "35", "36", "37", "42N"),
                topics=(
                    "Pure arbitrage",
                    "Near and speculative arbitrage",
                    "Active versus passive evidence",
                    "Choosing a philosophy",
                ),
            ),
        ),
    ),
)


# VAL-401 valuation-mba-2025: Lecture transcripts only; no post-class tests.
_VALUATION_MBA_2025 = _course(
    "valuation-mba-2025",
    "VAL-401",
    track="valuation-investing",
    title="Valuation (MBA Spring 2025)",
    short_title="Valuation MBA '25",
    level="Advanced",
    hours="20 hrs",
    tagline=(
        "NYU Stern MBA 2025 valuation lectures covering narrative-and-numbers, country risk, and hard-to-value firms."
    ),
    outcome=(
        "Connect company stories to DCF numbers, price country risk, bridge operating value to value per share, and "
        "value the options inside hard-to-value firms."
    ),
    lessons=(
        _lesson(
            "val-mba-01-narrative-numbers",
            "Narrative & Numbers Discipline",
            summary=(
                "Value a business as a bridge between a story and its numbers: test the story before you trust it, "
                "turn it into value drivers, and keep listening as the evidence changes."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Valuation as a Bridge Between Stories and Numbers",
                    objective=(
                        "Explain why a valuation built only on a story or only on numbers is fragile, and why good "
                        "valuation connects the two."
                    ),
                    query="storytellers number crunchers bridge between stories numbers valuation",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Session 13 clip and pause at the storyteller-versus-number-cruncher show of hands; "
                        "note which side you lean toward and one habit you will borrow from the other side."
                    ),
                    takeaway=(
                        "Good valuation is a bridge between stories and numbers: every number should trace back to the "
                        "story, and every part of the story should show up in a number."
                    ),
                ),
                _step(
                    "The 3P Test: Possible, Plausible, Probable",
                    objective=(
                        "Classify the claims in a company story as possible, plausible, or probable before letting "
                        "them drive the valuation."
                    ),
                    query="story claim test possible plausible probable evidence threshold",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which 3P bar a founder's claim clears; if you miss it, open the "
                        "patient hint and compare 'it can be done' (possible), 'someone has done something like it' "
                        "(plausible), and 'there is evidence it is working' (probable)."
                    ),
                    takeaway=(
                        "The 3P test raises the bar in three steps, from possible to plausible to probable, and the "
                        "more evidence a story claim has, the more weight it deserves in your numbers."
                    ),
                ),
                _step(
                    "From Story to Value Drivers",
                    objective=(
                        "Translate a company story into revenue growth and target operating margin, and read a "
                        "break-even grid of the two to see what story the market price requires."
                    ),
                    query="story revenue growth target operating margin Amazon break even value",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell (42% compounded revenue growth, 10% target operating margin), then "
                        "click cells toward 60% growth and higher margins until value per share clears the market "
                        "price; ask whether the story those cells require is plausible."
                    ),
                    takeaway=(
                        "For a young company, revenue growth and target operating margin are the two biggest drivers "
                        "of value, so every break-even combination of the two is a story you must be willing to defend."
                    ),
                ),
                _step(
                    "Keeping the Feedback Loop Open",
                    objective=(
                        "Compare two competing narratives for the same company and identify which inputs change when "
                        "the narrative changes."
                    ),
                    query="Uber story total market market share Gurley logistics networking benefits",
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read Damodaran's urban car service story beside Bill Gurley's logistics story, find where "
                        "each one sizes the total market and the market share, and list how each input moved (a $100 "
                        "billion market became $300 billion, and a 10% market share became 40%)."
                    ),
                    takeaway=(
                        "Stories break, change, and shift as evidence arrives, so listening to critics and revising "
                        "the inputs is part of valuation, not a sign of weakness."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=("Stories and numbers", "The 3P test", "Value drivers from a story", "Narrative feedback loop"),
            ),
        ),
        _lesson(
            "val-mba-02-erp-country-risk",
            "Implied ERP & Country Risk Premia",
            summary=(
                "Replace backward-looking historical premiums with a forward-looking implied equity risk premium, then "
                "build country risk premiums from sovereign default spreads and apply them where a company actually "
                "does business."
            ),
            minutes=35,
            level="Advanced",
            steps=(
                _step(
                    "Why Historical Premiums Mislead",
                    objective=(
                        "Explain why historical equity risk premiums are noisy, backward-looking, and move in the "
                        "wrong direction during a crisis."
                    ),
                    query="historical equity risk premium standard error backward looking wrong direction",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the 'Historical premium' and 'Implied premium' columns row by row, then mark which one "
                        "rises and which one falls when the index drops 3% on bad news."
                    ),
                    takeaway=(
                        "Historical premiums carry large standard errors and rise after bull markets and fall after "
                        "crises, the opposite of how the price of risk should move."
                    ),
                ),
                _step(
                    "Backing Out an Implied Equity Risk Premium",
                    objective=(
                        "Compute an implied equity risk premium as the expected return that equates the price paid to "
                        "expected cash flows, minus the risk-free rate."
                    ),
                    query="implied equity risk premium pay expected cash flows internal rate return",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell ($13 paid for $1 a year forever with a 5% risk-free rate: an "
                        "expected return of 1/13, about 7.7%, so a premium of about 2.7%), then click across to $10 (a "
                        "5% premium) and to $20 (no premium at all)."
                    ),
                    takeaway=(
                        "An implied equity risk premium is the internal rate of return on stocks minus the risk-free "
                        "rate, so it is forward-looking and rises when prices fall for the same expected cash flows."
                    ),
                ),
                _step(
                    "Country Risk Premiums from Default Spreads",
                    objective=(
                        "Compute a country's equity risk premium by scaling its sovereign default spread for the extra "
                        "volatility of equities and adding it to the mature market premium."
                    ),
                    query=(
                        "country risk premium default spread relative standard deviation equity government bond Brazil"
                    ),
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the default-spread and volatility-ratio chips in turn and recompute Brazil's premium: "
                        "4.33% + 2.83% × 1.5 = 8.58%, then with the 1.35 emerging-market ratio (about 8.15%) to see "
                        "how much the scaling choice matters."
                    ),
                    takeaway=(
                        "A country risk premium starts with the sovereign default spread and scales it up, because a "
                        "country's equities are riskier than its government bonds."
                    ),
                ),
                _step(
                    "Exposure Follows Operations, Not Incorporation",
                    objective=(
                        "Estimate a company's equity risk premium as a weighted average of the premiums of the "
                        "countries where it does business."
                    ),
                    query="country risk exposure where company does business revenues weighted equity risk premium",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the 'Revenue share' and 'Weighted premium' columns, then recompute the company's "
                        "premium as the emerging-market revenue share rises from 10% to 50%."
                    ),
                    takeaway=(
                        "Country risk follows operations, not the country of incorporation, so a company's equity risk "
                        "premium should be weighted by where it earns its revenues (or, for a natural resource firm, "
                        "where it produces)."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Historical vs. implied premiums",
                    "Implied ERP mechanics",
                    "Sovereign default spreads",
                    "Relative volatility scaling",
                    "Operating exposure",
                ),
            ),
        ),
        _lesson(
            "val-mba-03-loose-ends",
            "Loose Ends: Cash, Debt & Options",
            summary=(
                "Walk from the value of operating assets to value per share: add cash and cross-holdings with care, "
                "subtract every claim that is debt, and value employee options as options before dividing by the share "
                "count."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "From Operating Assets to Value per Share",
                    objective=(
                        "Trace the bridge from the value of operating assets to equity value per share, naming which "
                        "items are added and which are subtracted."
                    ),
                    query="operating assets add cash cross holdings subtract debt minority interests equity value",
                    source="transcript",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click each bar of the bridge in order, from Value of Operating Assets through Cash, "
                        "Cross-Holdings, Debt, Minority Interests, and Employee Options to Value per Share, and say "
                        "whether each one adds or subtracts and why."
                    ),
                    takeaway=(
                        "Equity value is the value of operating assets plus cash and non-operating assets minus debt "
                        "and other non-equity claims, and only then is it divided by the shares outstanding."
                    ),
                ),
                _step(
                    "When a Dollar of Cash Is Not Worth a Dollar",
                    objective=(
                        "Judge when a cash balance should be counted at face value and when it deserves a discount "
                        "because of who controls it."
                    ),
                    query="cash balance discount trust management bad acquisitions investments",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint that compares three companies' cash balances, then open the hint to see "
                        "why a market values a dollar of cash at about 69 cents in mature firms that earn less than "
                        "their cost of capital."
                    ),
                    takeaway=(
                        "Cash in riskless, liquid investments earns a fair return and is neutral to value; the right "
                        "reason to discount it is distrust of managers with a record of bad investments, not its low "
                        "rate of return."
                    ),
                ),
                _step(
                    "What Counts as Debt",
                    objective=(
                        "Decide which claims to subtract as debt, including leases and debt-like obligations, and when "
                        "book value of debt beats market value for a distressed firm."
                    ),
                    query="subtract debt leases distressed book value market value pension lawsuits",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Session 12 clip on the distressed telecom whose $1 billion of debt trades at half of "
                        "book value, pause at the question, and decide whether a passive investor and an acquirer "
                        "should subtract $500 million or $1 billion."
                    ),
                    takeaway=(
                        "Subtract all interest-bearing debt and lease liabilities, consider unfunded pension "
                        "obligations and likely lawsuit payouts, and use book value of debt when you would take "
                        "control of a distressed firm, since the discount on its debt disappears."
                    ),
                ),
                _step(
                    "Employee Options and Stock-Based Compensation",
                    objective=(
                        "Value outstanding employee options as options, subtract them from equity value, and treat "
                        "future stock-based compensation as an operating expense."
                    ),
                    query="employee options value subtract equity divide shares outstanding restricted stock",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the option-value chip and redo the Session 13 example: $1,000 million of equity minus "
                        "$54.2 million of options is $945.8 million, divided by 100 million shares (not 110 million) "
                        "for about $9.46 per share."
                    ),
                    takeaway=(
                        "Value options already granted as options and subtract them before dividing by the actual "
                        "shares outstanding, and treat future stock-based compensation as an expense that lowers "
                        "margins and cash flows."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Operating value to equity bridge",
                    "Cash and management trust",
                    "Debt and debt-like claims",
                    "Employee options",
                    "Stock-based compensation",
                ),
            ),
        ),
        _lesson(
            "val-mba-04-real-options",
            "Real Options & Hard-to-Value Firms",
            summary=(
                "Take on the firms that break simple DCF habits: young companies with little history, patents and "
                "reserves that behave like options to delay, and equity in deeply distressed firms that behaves like a "
                "call option."
            ),
            minutes=35,
            level="Advanced",
            steps=(
                _step(
                    "Hard, Not Impossible: Young Firms",
                    objective=(
                        "Explain how estimation challenges shift across the corporate life cycle and why uncertainty "
                        "is a reason to estimate carefully rather than to stop valuing."
                    ),
                    query="young companies hard value uncertainty excuse venture capitalists life cycle",
                    source="transcript",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click the Startup, Young growth, and Mature stable stages in turn and note which of the four "
                        "questions (existing assets, growth, risk, timing of maturity) gets hard to answer at each "
                        "stage."
                    ),
                    takeaway=(
                        "Young companies are hard to value because existing assets, growth, risk, and the path to "
                        "maturity are all uncertain, but uncertainty widens the range of value rather than making "
                        "valuation impossible."
                    ),
                ),
                _step(
                    "When Real Options Have Value",
                    objective=(
                        "Identify the options to delay, expand, and abandon embedded in investments, and test whether "
                        "exclusivity makes them worth valuing as options."
                    ),
                    query="real options delay expand abandon exclusive rights put call capital budgeting",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which embedded option is a put, then open the hint and match each "
                        "option (delay, expand, abandon) to the decision it lets you postpone or reverse."
                    ),
                    takeaway=(
                        "A real option is worth valuing when you hold an exclusive right to act on information that "
                        "arrives later; the option to abandon is a put, while the options to delay and expand are "
                        "calls."
                    ),
                ),
                _step(
                    "Patents and Undeveloped Reserves as Options to Delay",
                    objective=(
                        "Map a patent or an undeveloped reserve onto option inputs: underlying value, strike, life, "
                        "variance, and the cost of delay."
                    ),
                    query="patent option delay present value cash flows development cost remaining life",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the S, K, t, and cost-of-delay chips for the review-session example of exclusive "
                        "15-year rights to a new technology: S = $1,130 million, K = $1,500 million, 30% volatility; "
                        "the option is worth $38 million at a 10% cost of delay and close to zero at 17.7%."
                    ),
                    takeaway=(
                        "A patent or undeveloped reserve is a call option whose value rises with the volatility of the "
                        "underlying value and the time left, and falls with the cost of delaying development."
                    ),
                ),
                _step(
                    "Equity in Distressed Firms as a Call Option",
                    objective=(
                        "Explain why equity in a firm whose debt exceeds its asset value can still have value, using "
                        "firm value, face value of debt, time, and volatility."
                    ),
                    query="equity distressed firm call option value firm face value debt volatility",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell (firm value at 80% of the face value of debt, 40% volatility), then "
                        "move across the volatility columns from 20% to 60% and down the firm-value rows; equity keeps "
                        "value even while the firm is underwater."
                    ),
                    takeaway=(
                        "Limited liability makes equity a call option on the firm's assets, so equity in a distressed "
                        "firm keeps value while there is time and volatility, even when firm value is below the face "
                        "value of debt."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Young-company uncertainty",
                    "Types of real options",
                    "Patents as options to delay",
                    "Natural resource options",
                    "Distressed equity as a call",
                ),
            ),
        ),
    ),
)


# VAL-304 valuation-ug-2025: Lecture transcripts only; no post-class tests.
_VALUATION_UG_2025 = _course(
    "valuation-ug-2025",
    "VAL-304",
    track="valuation-investing",
    title="Valuation (UG Spring 2025)",
    short_title="Valuation UG '25",
    level="Core",
    hours="18 hrs",
    tagline="NYU Stern Undergraduate 2025 valuation lectures with crisp worked examples across DCF and pricing.",
    outcome=(
        "Distinguish intrinsic value from market price, tie growth to reinvestment, and adjust valuations for business "
        "cycles and failure risk."
    ),
    lessons=(
        _lesson(
            "val-ug-01-value-vs-price",
            "Intrinsic Value vs. Market Price",
            summary=(
                "Separate the two games investors play: valuing a business from its cash flows, growth, and risk, and "
                "pricing it from what others pay for similar companies."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Two Processes: Value and Price",
                    objective=(
                        "Distinguish the drivers of intrinsic value (cash flows, growth, risk) from the drivers of "
                        "price (demand and supply, mood, momentum)."
                    ),
                    query="value versus price stock split liquidity demand supply mood momentum",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Read the 'Value' and 'Price' columns row by row, then place three events in the right column: "
                        "a stock split, a jump in liquidity, and an increase in expected cash flows."
                    ),
                    takeaway=(
                        "Value is driven by cash flows, growth, and risk, while price is set by demand and supply, "
                        "mood, and momentum, so the two can diverge for long stretches."
                    ),
                ),
                _step(
                    "Intrinsic Value as Present Value",
                    objective=(
                        "Compute intrinsic value as the present value of expected cash flows, matching each kind of "
                        "cash flow to the right discount rate."
                    ),
                    query="discounted cash flow ingredients cash flows growth discount rate firm equity",
                    source="transcript",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Discount Rate (%) from 8% to 12% and watch every present-value bar shrink, then slide "
                        "Terminal Growth (%) from 1% to 3% and note how much of the total value sits in the terminal "
                        "year."
                    ),
                    takeaway=(
                        "Intrinsic value is the present value of expected cash flows at a risk-appropriate rate: cash "
                        "flows to the firm at the cost of capital, cash flows to equity at the cost of equity."
                    ),
                ),
                _step(
                    "Pricing with Multiples and Peer Groups",
                    objective=(
                        "Recognize when an analyst is pricing rather than valuing a company, and what a multiple drawn "
                        "from peers can and cannot tell you."
                    ),
                    query="pricing multiples PE ratios comparable companies peer group paying",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on whether applying a peer-group multiple is valuation or pricing, then "
                        "open the hint to see why a terminal value set with a multiple turns a DCF into a pricing."
                    ),
                    takeaway=(
                        "A multiple applied to a peer group prices a company relative to what others are paying, which "
                        "is useful for trading but is not an estimate of intrinsic value."
                    ),
                ),
                _step(
                    "When Value and Price Disagree",
                    objective=(
                        "Explain how an investor profits only when price moves toward value, and why a catalyst "
                        "matters."
                    ),
                    query="make money price adjusts value catalyst intrinsic value overvalued underpriced",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Session 22 clip on the sum-of-the-parts United Technologies position, pause when the "
                        "catalyst is named, and write down what event could close the gap for a company you are "
                        "valuing."
                    ),
                    takeaway=(
                        "An intrinsic-value investor makes money only when the price adjusts toward value, so a gap "
                        "without a plausible catalyst can persist for a long time."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Value and price drivers",
                    "Present value of cash flows",
                    "Multiples and peer groups",
                    "Closing the price-value gap",
                ),
            ),
        ),
        _lesson(
            "val-ug-02-fundamental-growth",
            "Fundamental Growth & Reinvestment",
            summary=(
                "Build free cash flow to the firm from after-tax operating income and reinvestment, and tie expected "
                "growth to how much a company reinvests and how well it reinvests."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "From EBIT to Free Cash Flow to the Firm",
                    objective=(
                        "Compute free cash flow to the firm as after-tax operating income minus reinvestment in net "
                        "capital expenditures and working capital."
                    ),
                    query="free cash flow firm operating income taxes net cap ex working capital",
                    source="transcript",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Set Operating income (EBIT) to $1,000 million and Marginal tax rate to 25%, then slide "
                        "Reinvestment rate from 20% to 60% and watch Free cash flow to the firm (FCFF) fall from $600 "
                        "million to $300 million while Expected growth rises."
                    ),
                    takeaway=(
                        "Free cash flow to the firm is after-tax operating income minus reinvestment, so every dollar "
                        "reinvested today is a dollar of cash flow traded for future growth."
                    ),
                ),
                _step(
                    "Growth = Reinvestment Rate × Return on Capital",
                    objective=(
                        "Derive expected growth in operating income as the reinvestment rate multiplied by the return "
                        "on capital."
                    ),
                    query="expected growth operating income reinvestment rate return on capital",
                    source="transcript",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Hold Reinvestment rate at 40% and slide Return on capital from 5% to 25%; Expected growth "
                        "climbs from 2% to 10% while Free cash flow to the firm (FCFF) does not change."
                    ),
                    takeaway=(
                        "Expected growth in operating income equals the reinvestment rate times the return on capital, "
                        "so a high-return business can grow as fast while reinvesting less."
                    ),
                ),
                _step(
                    "When Growth Adds, Destroys, or Does Nothing for Value",
                    objective=(
                        "Determine whether growth adds value by comparing the return on capital with the cost of "
                        "capital."
                    ),
                    query="growth add destroy value return on capital cost of capital",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint comparing three companies with a 10% cost of capital (a 50% return on "
                        "capital, a return equal to 10%, and a return below 10%), then use the hint to see why only "
                        "the first company's growth adds value."
                    ),
                    takeaway=(
                        "Growth adds value only when the return on capital exceeds the cost of capital; at a return "
                        "equal to the cost of capital it is neutral, and below it growth destroys value."
                    ),
                ),
                _step(
                    "Sales-to-Capital: Reinvestment for Growing Revenues",
                    objective=(
                        "Estimate reinvestment for a growing company by dividing the change in revenues by a "
                        "sales-to-capital ratio."
                    ),
                    query="sales to capital ratio reinvestment change revenues invested capital",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the sales-to-capital chip and recompute reinvestment for a $1 billion increase in "
                        "revenues at ratios of 1, 2, and 4: reinvestment falls from $1 billion to $500 million to $250 "
                        "million."
                    ),
                    takeaway=(
                        "When current returns are not meaningful, tie reinvestment to revenue growth with a "
                        "sales-to-capital ratio that reflects how capital-intensive the business is."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Building FCFF",
                    "Reinvestment rate",
                    "Growth from reinvestment and ROIC",
                    "ROIC vs. cost of capital",
                    "Sales-to-capital ratio",
                ),
            ),
        ),
        _lesson(
            "val-ug-03-cyclical-commodity",
            "Cyclical & Commodity Normalization",
            summary=(
                "Avoid valuing a cyclical or commodity company off a single boom or bust year: diagnose why earnings "
                "are depressed, normalize margins over the cycle, and stay consistent when pricing peers."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Why One Year Misleads",
                    objective=(
                        "Explain why a single year of earnings is a poor base for valuing cyclical and commodity "
                        "companies."
                    ),
                    query="commodity cyclical companies earnings oil prices losses normalize cycles",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Session 8 clip on 2020, when almost every oil company reported a loss at $30 a "
                        "barrel, and pause to answer: did those losses mean the companies were worthless?"
                    ),
                    takeaway=(
                        "Commodity prices and economies move in cycles, so earnings from a single boom or bust year "
                        "are a poor base for forecasting future cash flows."
                    ),
                ),
                _step(
                    "Diagnose the Loss Before You Fix It",
                    objective=(
                        "Classify a company's losses as one-time, cyclical, young-company, or structural, and match "
                        "each cause to its fix."
                    ),
                    query="money losing company one time charge cyclical recession young structural",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on an automaker that loses money in a recession, then use the hint to "
                        "contrast its fix (revert to its typical 7% margin) with the fix for a young company such as "
                        "DraftKings."
                    ),
                    takeaway=(
                        "Normalizing fixes losses caused by one-time charges or the economic cycle, but a young "
                        "company needs a target margin it grows into over time, and a company with structural problems "
                        "needs an explicit judgment on whether, and at what cost, they can be fixed."
                    ),
                ),
                _step(
                    "Normalize Margins, Not Dollar Earnings",
                    objective=(
                        "Compute normalized operating income by applying an average margin over the cycle to current "
                        "revenues, and state the assumptions behind it."
                    ),
                    query="normalize income average last five years mean reversion size",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the margin chip and compute normalized operating income for $100 billion of current "
                        "revenue at a 7% average margin ($7 billion), then compare it with averaging five years of "
                        "dollar earnings for a company whose revenues have doubled."
                    ),
                    takeaway=(
                        "Averaging five years of dollar earnings quietly assumes the loss was a one-time event, there "
                        "is no structural problem, and the company has not changed in size, so applying a normal "
                        "margin to current revenues is the safer normalization."
                    ),
                ),
                _step(
                    "Commodity Exposure and Consistent Pricing",
                    objective=(
                        "Recognize the macro bet inside a commodity company's value and normalize earnings the same "
                        "way for every company in a peer group."
                    ),
                    query="commodity companies oil price macro normalized earnings all companies group",
                    source="transcript",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare each peer's PE on last year's earnings with its PE on five-year normalized earnings, "
                        "then rank the peers both ways and check whether the 'cheapest' company changes."
                    ),
                    takeaway=(
                        "If you normalize earnings for one commodity company, normalize them for every company in its "
                        "peer group, because a multiple is comparable only when the earnings behind it are measured "
                        "the same way."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=("Cycle-driven earnings", "Diagnosing losses", "Normalized margins", "Consistent peer pricing"),
            ),
        ),
        _lesson(
            "val-ug-04-distressed-firms",
            "Distressed Firms & Failure Risk",
            summary=(
                "Value declining and distressed companies honestly: let revenues shrink when the business is "
                "shrinking, estimate the chance the firm will not survive, and blend going-concern and distress values."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Declining Firms: Let Revenues Shrink",
                    objective=(
                        "Value a declining business with negative revenue growth and explain why good management in "
                        "decline shrinks the company rather than reinventing it."
                    ),
                    query="declining company shrinking revenues negative growth rate Bed Bath Beyond",
                    source="transcript",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click the Mature stable stage and then the Decline stage, compare the growth, margins, and "
                        "reinvestment you would expect, and note why the Bed Bath & Beyond story lets revenues shrink "
                        "10% next year and keep shrinking until the company is about half its size, with negative "
                        "reinvestment."
                    ),
                    takeaway=(
                        "In a declining business, letting revenues shrink and closing the least profitable stores is "
                        "often the value-maximizing path, and a manager who shrinks the firm toward its profitable "
                        "core usually beats a visionary who spends heavily to reinvent it."
                    ),
                ),
                _step(
                    "Why Discount Rates Miss Failure Risk",
                    objective=(
                        "Explain why raising the discount rate does not capture the chance that a distressed firm "
                        "never reaches its terminal value."
                    ),
                    query="cost of capital going concern distress company overvalue failure separately",
                    source="transcript",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide Discount Rate (%) from 9% to 15% and watch the terminal value bar shrink but never "
                        "vanish; a firm that may not survive to year 10 needs a separate probability of failure, not "
                        "just a higher rate."
                    ),
                    takeaway=(
                        "Costs of capital are built for going concerns, so a DCF that fixes a distressed firm on the "
                        "spreadsheet will overvalue it unless the chance of failure is brought in separately."
                    ),
                ),
                _step(
                    "Estimating the Probability of Failure",
                    objective=(
                        "Estimate the probability of failure from a bond rating or from the price of the company's "
                        "bonds."
                    ),
                    query="probability default bond rating bond price distress Las Vegas Sands",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on what Las Vegas Sands bonds trading at $529 per $1,000 of face value "
                        "imply, then use the hint to compound a 13.5% annual default probability into roughly a 23% "
                        "chance of surviving ten years."
                    ),
                    takeaway=(
                        "Ratings-based default tables and bond prices both yield a probability of failure, and even an "
                        "annual default probability that sounds manageable compounds into a large chance of never "
                        "reaching the terminal year."
                    ),
                ),
                _step(
                    "Blending Going-Concern and Distress Values",
                    objective=(
                        "Compute an expected value per share as a probability-weighted blend of the going-concern DCF "
                        "value and the distress sale value."
                    ),
                    query="probability failure expected value per share distress sale buyers equity worth nothing",
                    source="transcript",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the failure-probability chip and recompute Las Vegas Sands: $8.12 × (1 - 0.2825) + $0 × "
                        "0.2825 is about $5.83 per share with the rating-based probability, versus about $1.92 with "
                        "the bond-implied probability."
                    ),
                    takeaway=(
                        "A distressed firm's value is a probability-weighted blend of its going-concern value and its "
                        "distress sale value, and distress proceeds are often far below fair value because forced "
                        "sellers face few buyers."
                    ),
                ),
            ),
            exam=_exam(
                5,
                topics=(
                    "Valuing decline",
                    "Going-concern discount rates",
                    "Probability of failure",
                    "Distress sale value",
                    "Expected value blending",
                ),
            ),
        ),
    ),
)


# SEM-405 standalone-videos: Talks and webcasts (transcripts only); no post-class tests.
_STANDALONE_VIDEOS = _course(
    "standalone-videos",
    "SEM-405",
    track="valuation-investing",
    title="Standalone Lectures & Case Studies",
    short_title="Standalone Cases",
    level="Seminar",
    hours="9 hrs",
    tagline=(
        "Focused talks and webcasts on inflation, acquisitions, competitive moats, and market regimes, applied to "
        "real-time case studies."
    ),
    outcome="Apply valuation frameworks to macro shocks, M&A, and live market stories.",
    lessons=(
        _lesson(
            "standalone-01-inflation-rates",
            "Inflation, Rates & Pricing Power",
            summary=(
                "See how inflation flows into valuation: high inflation hurts because it is unstable, pricing power "
                "protects margins, and inflation sets both the discount rate and the ceiling on stable growth."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "High Inflation Is Unstable Inflation",
                    objective=(
                        "Explain why high inflation damages businesses and investors mainly because it becomes "
                        "unstable and shortens planning horizons."
                    ),
                    query="inflation high stable unstable cash short term holdings household protect",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Face2Face clip where a steady 10% inflation is contrasted with one year at 14% and "
                        "the next at 6%, and pause to note how a 30-year plant decision changes when inflation is that "
                        "unpredictable."
                    ),
                    takeaway=(
                        "High inflation does its damage less by being high than by being volatile, which pushes "
                        "businesses and investors toward short-term decisions."
                    ),
                ),
                _step(
                    "Pricing Power Shows Up in Margins",
                    objective=(
                        "Compare companies with and without pricing power and explain why inflation, like any claimed "
                        "competitive advantage, is tested in operating margins."
                    ),
                    query="pricing power inflation margins brand name competition sector competitive advantage",
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the inflation excerpt on airlines and big tech beside the brand-name excerpt, find where "
                        "each one talks about pricing power, and list which valuation inputs you would change for an "
                        "airline and for a brand-name company if inflation rose from 3% to 8%."
                    ),
                    takeaway=(
                        "Inflation enters a valuation through margins: companies with pricing power, such as strong "
                        "brand names, pass rising costs through, while businesses in fiercely competitive markets, "
                        "such as airlines, see their margins squeezed."
                    ),
                ),
                _step(
                    "Currency-Consistent Discount Rates",
                    objective=(
                        "Convert a US-dollar cost of capital into another currency by adjusting for the difference in "
                        "expected inflation."
                    ),
                    query="cost of capital US dollars convert currency inflation rate",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell (a 7% US-dollar cost of capital with 1.9% US inflation), then move "
                        "across the local-inflation columns from 2% to 6%; the local-currency cost of capital rises by "
                        "roughly the inflation gap, to about 11.3%."
                    ),
                    takeaway=(
                        "A discount rate must be in the same currency, and carry the same expected inflation, as the "
                        "cash flows it discounts, so higher local inflation raises the local-currency cost of capital "
                        "by roughly the inflation differential."
                    ),
                ),
                _step(
                    "Rates Cap Stable Growth",
                    objective=(
                        "Explain why a perpetual growth rate should not exceed the risk-free rate in the currency of "
                        "the valuation."
                    ),
                    query="growth rate above risk free rate terminal value steady state perpetuity cap",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a valuation that pairs a 0.85% risk-free rate with 3% growth "
                        "forever, then use the hint to connect the risk-free rate to expected inflation plus real "
                        "growth."
                    ),
                    takeaway=(
                        "The nominal risk-free rate reflects expected inflation plus expected real growth, so a "
                        "perpetual growth rate above it implies the company eventually outgrows the economy; cap "
                        "stable growth at the risk-free rate."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Unstable inflation",
                    "Pricing power and margins",
                    "Currency-consistent discount rates",
                    "Growth capped by the risk-free rate",
                ),
            ),
        ),
        _lesson(
            "standalone-02-acquisitions",
            "Valuing Acquisitions, Control & Synergy",
            summary=(
                "Strip the buzzwords out of deal valuation: control and synergy have value only when they change cash "
                "flows or risk, deal processes lean toward yes, and discipline means being willing to walk away."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "Weapons of Mass Distraction",
                    objective=(
                        "Recognize how words such as control, synergy, brand name, and strategic inflate the price "
                        "paid for a target."
                    ),
                    query="envelope control synergy magical words acquisition premium target pay",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Talks at Google envelope auction and track the bid as each card goes in: $20 for the "
                        "cash, $24 with 'control', about $26 with 'synergy', and $32 with 'brand name', although "
                        "nothing in the envelope changed."
                    ),
                    takeaway=(
                        "Words like control, synergy, and strategic add nothing to value by themselves; they tend to "
                        "appear when the numbers do not justify the price."
                    ),
                ),
                _step(
                    "The It Proposition: Make Control and Synergy Specific",
                    objective=(
                        "Value control and synergy by naming the cash flows, growth, or risk they will change, and "
                        "compare that value with the premium paid."
                    ),
                    query="control synergy specifics cash flows risk acquisition target pay premium buzzwords",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell (a 20% premium over a $20 standalone value with no deliverable "
                        "synergy), then move right across the synergy columns from $0 to $6 and find where the "
                        "acquirer stops losing value."
                    ),
                    takeaway=(
                        "If control or synergy does not change cash flows, growth, or risk, it cannot change value, so "
                        "a premium is justified only by the present value of specific, deliverable changes."
                    ),
                ),
                _step(
                    "Bias in the Deal Process",
                    objective=(
                        "Identify how incentives bias the valuations that bankers and advisors produce on both sides "
                        "of a deal."
                    ),
                    query="M&A analyst bias deal go through acquiring target banker",
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the friendly-takeover excerpt beside the hostile-takeover excerpt, find where each one "
                        "says who wants the deal to go through, and write down who is paid if the deal closes and what "
                        "number each side needs the valuation to show."
                    ),
                    takeaway=(
                        "Deal valuations lean toward getting the deal done because advisors are paid on completion, so "
                        "knowing the direction of the bias is the first defense against it."
                    ),
                ),
                _step(
                    "Price Discipline: Be Willing to Walk Away",
                    objective=(
                        "Explain why the price paid, not the quality of the target, decides whether an acquisition "
                        "creates value for the acquirer's shareholders."
                    ),
                    query="acquisition right price target walk away table overpay",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on whether a great target bought at too high a price can still create "
                        "value, then open the hint and connect the answer to the warning about buyers who make up "
                        "their minds before they reach the bargaining table."
                    ),
                    takeaway=(
                        "At the right price even a weak target can create value, while at the wrong price the best "
                        "target destroys it, so an acquirer must be willing to walk away."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=("Buzzword premiums", "Valuing control and synergy", "Deal-process bias", "Price discipline"),
            ),
        ),
        _lesson(
            "standalone-03-moats-fade",
            "Competitive Moats & Terminal Fade",
            summary=(
                "Test claimed competitive advantages against the numbers and decide how long excess returns can last, "
                "because the stable-growth return on capital decides how much growth adds to terminal value."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "Show Me the Moat in the Numbers",
                    objective=(
                        "Test a claimed competitive advantage by finding the metric where it should show up, such as "
                        "margins, returns on capital, or employee turnover."
                    ),
                    query="competitive advantage show up numbers margins return capital barriers entry",
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Compare the Severstal excerpt with the Boeing excerpt, find where each one claims barriers to "
                        "entry, and name the metric, such as operating margin or return on capital relative to the "
                        "sector, that would confirm or refute each advantage."
                    ),
                    takeaway=(
                        "A real competitive advantage shows up in the numbers, as margins and returns on capital above "
                        "the sector's or in operating metrics such as lower employee turnover."
                    ),
                ),
                _step(
                    "Terminal Fade: Returns Converge on the Cost of Capital",
                    objective=(
                        "Show how the stable-growth return on capital determines whether growth in the terminal value "
                        "adds value."
                    ),
                    query="stable growth return on capital converge cost of capital terminal value",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click across the row where the stable return on capital equals the 8% cost of capital as "
                        "growth rises from 1% to 3%: terminal value does not change; then move to the 16% return row "
                        "and watch growth add value."
                    ),
                    takeaway=(
                        "Terminal value is next year's after-tax operating income times (1 - g/ROC) divided by (cost "
                        "of capital - g), so when the return on capital equals the cost of capital, faster growth adds "
                        "nothing."
                    ),
                ),
                _step(
                    "When Barriers to Entry Justify Excess Returns",
                    objective=(
                        "Decide when barriers to entry justify a stable-growth return on capital above the cost of "
                        "capital."
                    ),
                    query="strong barriers entry override return capital higher cost capital Boeing",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the spreadsheet webcast clip on Boeing, pause where the default is overridden, and note "
                        "how high the return on capital climbs before year 10 and what happens to it after year 10."
                    ),
                    takeaway=(
                        "The default in stable growth is a return on capital equal to the cost of capital, and only "
                        "strong, durable barriers to entry justify keeping it above that forever."
                    ),
                ),
                _step(
                    "Sanity Checks on Forever",
                    objective=(
                        "Spot perpetuity assumptions that fail a first-principles test, such as an 80% return on "
                        "capital forever or growth above the risk-free rate."
                    ),
                    query="80 return capital forever first principles competitive advantage",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a valuation that assumes an 80% return on capital forever, then use "
                        "the hint to ask whether any company has ever pulled that off and what advantage it would take."
                    ),
                    takeaway=(
                        "Perpetuity assumptions must pass a first-principles test: no company earns extreme excess "
                        "returns forever, and none grows faster than the economy forever."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=("Evidence of a moat", "Excess returns", "Terminal value and ROC", "Perpetuity sanity checks"),
            ),
        ),
        _lesson(
            "standalone-04-bubbles-regimes",
            "Market Bubbles & Macro Regimes",
            summary=(
                "Judge an overheated market without lazy shortcuts: weigh mean reversion against structural change, "
                "notice how booms erode discipline, and see how a macro shock reprices risk."
            ),
            minutes=25,
            level="Seminar",
            steps=(
                _step(
                    "Mean Reversion Versus Structural Change",
                    objective=(
                        "Contrast the mean-reversion and structural-change views of a market that looks expensive "
                        "relative to history."
                    ),
                    query="lazy mean reversion structural change PE ratios metrics market value investors",
                    source="transcript",
                    widget="ExcerptComparisonPanel",
                    experiment=(
                        "Read the lazy-mean-reversion excerpt beside the 'markets now run on different metrics' "
                        "excerpt, find where each one argues for mean reversion or for structural change, and write "
                        "down one piece of data that would tell you which view fits today's AI-driven market."
                    ),
                    takeaway=(
                        "High multiples relative to history do not prove a bubble and a new world order does not prove "
                        "fair pricing; mean reversion is powerful until a structural change breaks it."
                    ),
                ),
                _step(
                    "Booms Erode Discipline",
                    objective=(
                        "Explain how long stretches of rising prices weaken discipline and why markets eventually "
                        "demand a path to profits."
                    ),
                    query="discipline good times happy ending users monetize market",
                    source="transcript",
                    widget="LectureVideoCard",
                    experiment=(
                        "Open the Face2Face clip on growth stories built on users, pause where the market asks how the "
                        "users will be monetized, and list two signs that a story has stopped being rewarded."
                    ),
                    takeaway=(
                        "In good times investors assume a happy ending and discipline fades, until the market asks "
                        "when users and revenues will become profits and punishes stories that cannot answer."
                    ),
                ),
                _step(
                    "Macro Shocks Reprice Risk",
                    objective=(
                        "Trace how a macro shock raises equity risk premiums, default spreads, and failure "
                        "probabilities, and how each change moves value."
                    ),
                    query="virus equity risk premium default spreads doubled chance failure going concern Boeing",
                    source="transcript",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Click the base-case cell (a 5% equity risk premium and no chance of failure), move down to "
                        "the 6.8% row (the premium used early in the COVID crisis), then right to the 20% "
                        "failure-probability column assigned to Boeing, and compare which move cuts value more."
                    ),
                    takeaway=(
                        "A macro crisis reprices risk through higher equity risk premiums and default spreads and, for "
                        "fragile firms, a real chance of failure, so valuations must be updated as those inputs move."
                    ),
                ),
                _step(
                    "Facing Uncertainty with Ranges",
                    objective=(
                        "Respond to macro uncertainty by valuing a range of outcomes instead of adding false precision "
                        "or waiting for certainty."
                    ),
                    query="uncertainty distribution simulation range outcomes point estimates",
                    source="transcript",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on handling uncertain revenue growth, then use the hint to replace a "
                        "single 6% estimate with a range from 3% to 9% and describe what a simulation would show."
                    ),
                    takeaway=(
                        "Uncertainty cannot be modeled away, so the honest response is a distribution of values built "
                        "from ranges of inputs, not extra decimals on a point estimate."
                    ),
                ),
            ),
            exam=_exam(
                4,
                topics=(
                    "Mean reversion vs. structural change",
                    "Discipline in booms",
                    "Crisis repricing of risk",
                    "Valuing ranges",
                ),
            ),
        ),
    ),
)

COURSES: tuple[CourseSpec, ...] = (
    _ACCOUNTING,
    _STATISTICS,
    _FOUNDATIONS_OF_FINANCE,
    _CORPORATE_FINANCE_ONLINE,
    _CORPORATE_LIFE_CYCLE,
    _CORPORATE_FINANCE_MBA_2025,
    _CORPORATE_FINANCE_UG_2016,
    _CORPORATE_FINANCE_EXEC_2016,
    _VALUATION_ONLINE,
    _INVESTMENT_PHILOSOPHIES,
    _VALUATION_MBA_2025,
    _VALUATION_UG_2025,
    _STANDALONE_VIDEOS,
)

# ---------------------------------------------------------------------------------------------------------------
# Indexes and lookups
# ---------------------------------------------------------------------------------------------------------------

LESSONS: Mapping[str, LessonSpec] = MappingProxyType(
    {lesson.id: lesson for course in COURSES for lesson in course.lessons}
)  # read-only, in catalog order: track, then course, then lesson

_TRACK_BY_ID: dict[str, CourseTrackSpec] = {track.id: track for track in TRACKS}
_COURSE_BY_SLUG: dict[str, CourseSpec] = {course.slug: course for course in COURSES}
_TRACK_BY_COURSE: dict[str, CourseTrackSpec] = {slug: track for track in TRACKS for slug in track.course_slugs}
_COURSE_BY_LESSON: dict[str, CourseSpec] = {lesson.id: course for course in COURSES for lesson in course.lessons}
_LESSON_IDS: tuple[str, ...] = tuple(LESSONS)
_LESSON_POSITION: dict[str, int] = {lesson_id: index for index, lesson_id in enumerate(_LESSON_IDS)}
_STEP_BY_ID: dict[str, tuple[LessonSpec, ConceptStepSpec]] = {
    step.id: (lesson, step) for lesson in LESSONS.values() for step in lesson.steps
}
_LESSON_BY_EXAM: dict[str, LessonSpec] = {lesson.assessment.step_id: lesson for lesson in LESSONS.values()}


def find_track(track_id: str) -> CourseTrackSpec | None:
    """The track with this id, or None."""
    return _TRACK_BY_ID.get(track_id)


def get_track(track_id: str) -> CourseTrackSpec:
    """The track with this id. Raises KeyError for an unknown id."""
    track = _TRACK_BY_ID.get(track_id)
    if track is None:
        raise KeyError(f"unknown track {track_id!r}; the tracks are {', '.join(_TRACK_BY_ID)}")
    return track


def find_course(slug: str) -> CourseSpec | None:
    """The course with this MODULE_MAP slug, or None."""
    return _COURSE_BY_SLUG.get(slug)


def get_course(slug: str) -> CourseSpec:
    """The course with this MODULE_MAP slug. Raises KeyError for an unknown slug."""
    course = _COURSE_BY_SLUG.get(slug)
    if course is None:
        raise KeyError(f"unknown course {slug!r}; a course slug is a MODULE_MAP module such as 'valuation-online'")
    return course


def find_lesson(lesson_id: str) -> LessonSpec | None:
    """The lesson with this id, or None."""
    return LESSONS.get(lesson_id)


def get_lesson(lesson_id: str) -> LessonSpec:
    """The lesson with this id. Raises KeyError for an unknown id."""
    lesson = LESSONS.get(lesson_id)
    if lesson is None:
        raise KeyError(f"unknown lesson {lesson_id!r}; a lesson id looks like 'val-online-01-dcf-wacc'")
    return lesson


def courses_for_track(track_id: str) -> tuple[CourseSpec, ...]:
    """The track's courses, in catalog order. Raises KeyError for an unknown track."""
    return tuple(_COURSE_BY_SLUG[slug] for slug in get_track(track_id).course_slugs)


def lessons_for_course(slug: str) -> tuple[LessonSpec, ...]:
    """The course's four lessons, in order. Raises KeyError for an unknown course."""
    return get_course(slug).lessons


def course_for_lesson(lesson_id: str) -> CourseSpec:
    """The course a lesson belongs to. Raises KeyError for an unknown lesson."""
    return _COURSE_BY_LESSON[get_lesson(lesson_id).id]


def track_for_course(slug: str) -> CourseTrackSpec:
    """The track a course belongs to. Raises KeyError for an unknown course."""
    return _TRACK_BY_COURSE[get_course(slug).slug]


def ordered_lesson_ids() -> tuple[str, ...]:
    """Every lesson id in catalog order: the tracks in order, each track's courses in order, then the lessons."""
    return _LESSON_IDS


def next_lesson_id(lesson_id: str) -> str | None:
    """The lesson after this one: the next lesson of its course, else the first lesson of the next course in
    catalog order, else None (the last lesson). Raises KeyError for an unknown lesson."""
    position = _LESSON_POSITION[get_lesson(lesson_id).id] + 1
    return _LESSON_IDS[position] if position < len(_LESSON_IDS) else None


def previous_lesson_id(lesson_id: str) -> str | None:
    """The lesson before this one in catalog order, or None for the first. Raises KeyError for an unknown lesson."""
    position = _LESSON_POSITION[get_lesson(lesson_id).id] - 1
    return _LESSON_IDS[position] if position >= 0 else None


def find_step(step_id: str) -> ConceptStepSpec | None:
    """The concept step with this id (``f"{lesson_id}--s{n}"``), or None."""
    found = _STEP_BY_ID.get(step_id)
    return None if found is None else found[1]


def get_step(step_id: str) -> ConceptStepSpec:
    """The concept step with this id. Raises KeyError for an unknown id (an exam step id is not a concept step)."""
    step = find_step(step_id)
    if step is None:
        raise KeyError(f"unknown concept step {step_id!r}; a step id looks like 'val-online-01-dcf-wacc--s1'")
    return step


def lesson_for_step(step_id: str) -> LessonSpec:
    """The lesson that owns a concept step id or a mastery test (exam) step id. Raises KeyError for an unknown id."""
    found = _STEP_BY_ID.get(step_id)
    if found is not None:
        return found[0]
    lesson = _LESSON_BY_EXAM.get(step_id)
    if lesson is None:
        raise KeyError(f"unknown step {step_id!r}; a step id looks like 'val-online-01-dcf-wacc--s1' or '...--exam'")
    return lesson


def total_lessons() -> int:
    """How many lessons the catalog has (52)."""
    return len(LESSONS)


def total_steps() -> int:
    """How many concept steps the catalog has, across every lesson (the mastery tests are not counted)."""
    return len(_STEP_BY_ID)


# ---------------------------------------------------------------------------------------------------------------
# Graph checks
# ---------------------------------------------------------------------------------------------------------------


def validate_catalog(tracks: Sequence[CourseTrackSpec] = TRACKS, courses: Sequence[CourseSpec] = COURSES) -> None:
    """Check the curriculum graph beyond what each model validates on its own; raise CatalogError listing every
    problem. The rules: the three tracks in order; every MODULE_MAP module in exactly one track, the courses in
    track order; unique course codes and ids; prerequisites that are earlier lessons of the same course or track;
    concept-step widgets (never the exam's) and named presets, a preset exactly on ValuationCalculator steps."""
    problems = _track_problems(tracks, courses)
    track_of = {slug: track.id for track in tracks for slug in track.course_slugs}
    seen: set[str] = set()
    earlier: dict[str, str] = {}  # lesson id -> course slug, for the lessons before the current one
    for course in courses:
        for lesson in course.lessons:
            if lesson.course_slug != course.slug:
                problems.append(f"lesson {lesson.id} is in course {course.slug} but names {lesson.course_slug}")
            for item in (lesson.id, *lesson.step_ids, lesson.assessment.step_id):
                if item in seen:
                    problems.append(f"id {item!r} is used twice")
                seen.add(item)
            for prerequisite in lesson.prerequisites:
                owner = earlier.get(prerequisite)
                if owner is None:
                    problems.append(f"lesson {lesson.id}: prerequisite {prerequisite!r} is not an earlier lesson")
                elif owner != course.slug and track_of.get(owner) != track_of.get(course.slug):
                    problems.append(f"lesson {lesson.id}: prerequisite {prerequisite!r} is outside its track")
            earlier[lesson.id] = course.slug
            problems += [problem for step in lesson.steps for problem in _step_problems(step)]
    if problems:
        raise CatalogError(problems)


def _track_problems(tracks: Sequence[CourseTrackSpec], courses: Sequence[CourseSpec]) -> list[str]:
    problems: list[str] = []
    track_ids = [track.id for track in tracks]
    if track_ids != list(TRACK_IDS):
        problems.append(f"the tracks must be {list(TRACK_IDS)} in order, got {track_ids}")
    listed = [slug for track in tracks for slug in track.course_slugs]
    repeated = sorted({slug for slug in listed if listed.count(slug) > 1})
    if repeated:
        problems.append(f"courses in more than one track: {repeated}")
    missing = [slug for slug in MODULE_MAP if slug not in listed]
    if missing:
        problems.append(f"MODULE_MAP modules in no track: {missing}")
    if [course.slug for course in courses] != listed:
        problems.append(f"the courses must follow the tracks' order: {listed}")
    track_of = {slug: track.id for track in tracks for slug in track.course_slugs}
    for course in courses:
        listed_by = track_of.get(course.slug)
        if listed_by is not None and listed_by != course.track_id:
            problems.append(f"course {course.slug} names track {course.track_id} but track {listed_by} lists it")
    codes = [course.code for course in courses]
    repeated_codes = sorted({code for code in codes if codes.count(code) > 1})
    if repeated_codes:
        problems.append(f"course codes repeat: {repeated_codes}")
    return problems


def _step_problems(step: ConceptStepSpec) -> list[str]:
    problems: list[str] = []
    if step.target_widget not in WIDGET_NAMES or step.target_widget == EXAM_WIDGET:
        problems.append(f"step {step.id}: {step.target_widget!r} is not a concept-step widget")
    if step.calculator_preset is not None and step.calculator_preset not in NAMED_PRESETS:
        problems.append(f"step {step.id}: {step.calculator_preset!r} is not a named calculator preset")
    if (step.target_widget == CALCULATOR_WIDGET) != (step.calculator_preset is not None):
        problems.append(f"step {step.id}: a calculator preset goes with a ValuationCalculator step, and only there")
    return problems


validate_catalog()
