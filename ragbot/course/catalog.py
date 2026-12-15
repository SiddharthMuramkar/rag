"""The canonical course catalog (v2 SPEC 5): 3 tracks, the 7 unified beginner courses and their 45 lessons, the
single source of truth.

The courses run in order, Course 1 (Accounting) to Course 7 (The Corporate Life Cycle), and each course after the
first requires the one before it (``prerequisite_course_slug``). A course teaches from the corpus of every MODULE_MAP
module of its subject (``corpus_modules``, the modules ragbot.filters.COURSE_CORPUS_MODULES unifies under it):
Corporate Finance gathers the four corporate-finance offerings, Valuation the four valuation offerings, and each
other course is its own module. A course has five to eight lessons; a lesson has three or four concept steps, each
pairing a learning objective with a tuned retrieval query and an interactive widget, and ends with a five-question
mastery test. The web curriculum (web/src/lib/curriculum/curriculum.ts) mirrors these ids.

Conventions (ARCHITECTURE 7a), applied by the small builders below so the data stays plain:
  - a lesson id is ``f"{prefix}-{NN}-{slug}"``, e.g. "acc-01-financial-statements-overview";
  - lessons and steps are numbered in the order written; a step id is ``f"{lesson_id}--s{n}"`` and the mastery
    test's step id is ``f"{lesson_id}--exam"``;
  - lesson n of a course requires lesson n - 1; the mastery test is titled ``f"{lesson title} Mastery Test"`` and
    passes at 75%.

Writing a step:
  - ``query`` is tuned against the real corpus: LocalCorpusRetriever, filtered to the course's modules and
    LESSON_DOC_TYPES, returns at least three passages on the step's topic in its top five, also under the step's
    preferred source kind. Re-check after editing.
  - ``source`` narrows retrieval to "slide" or "transcript" passages only where that kind is strong; SlideDeckViewer
    steps leave it unset so slide images ("image") stay eligible, and LectureVideoCard steps never prefer slides.
  - ``widget`` is a WidgetName, never LessonAssessmentCard (that is the mastery test); a ValuationCalculator step
    names its ``preset`` (the experiment uses that preset's control labels, ragbot.ai.offline_models.PRESETS).
  - The beginner-first visuals of SPEC 8 (ConceptBreakdownMap, DistributionChart, CompoundGrowthVisualizer) teach
    the steps the SPEC table gives them, like any other widget.
  - ``experiment`` is a concrete, hands-on prompt that works on what its widget shows: a SlideDeckViewer shows one
    slide, the one the experiment opens, which the step's own query retrieves. ``takeaway`` is one finance-accurate
    sentence.

A mastery test's ``sessions`` are canonical post-class session keys (ARCHITECTURE 7b) of the course's own post-class
bank (Courses 1-6, ragbot.course.postclass_loader) whose questions match the lesson, and they hold at least one
question with a stated answer (only those can be graded; a test mixes them with questions generated from the lesson
content). The Corporate Life Cycle has no post-class documents: its capstone tests are generated from the lesson
content.

Importing this module builds the frozen models (a few milliseconds) and reads no file.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import NamedTuple

from ragbot.a2ui_contract import CALCULATOR_PRESET_NAMES, WIDGET_NAMES, CalculatorPreset, WidgetName
from ragbot.course.guided_cases import guided_case_for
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
    MisconceptionSpec,
    StepCheckSpec,
    TermDefinition,
    TrackId,
    exam_step_id_for,
    step_id_for,
)
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, SourceKind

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
    everyday_hook: str = ""
    remember_line: str = ""
    introduces_terms: tuple[TermDefinition, ...] = ()
    prerequisite_step_ids: tuple[str, ...] = ()
    misconceptions: tuple[MisconceptionSpec, ...] = ()
    check_spec: StepCheckSpec | None = None
    concept_tags: tuple[str, ...] = ()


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
    everyday_hook: str = "",
    remember_line: str = "",
    introduces_terms: tuple[TermDefinition, ...] = (),
    prerequisite_step_ids: tuple[str, ...] = (),
    misconceptions: tuple[MisconceptionSpec, ...] = (),
    check_spec: StepCheckSpec | None = None,
    concept_tags: tuple[str, ...] = (),
) -> _Step:
    return _Step(
        title,
        objective,
        query,
        widget,
        experiment,
        takeaway,
        preset,
        source,
        everyday_hook,
        remember_line,
        introduces_terms,
        prerequisite_step_ids,
        misconceptions,
        check_spec,
        concept_tags,
    )


def _exam(question_count: int, *, sessions: tuple[str, ...] = (), topics: tuple[str, ...]) -> _Exam:
    return _Exam(question_count, sessions, topics)


def _lesson(
    lesson_id: str, title: str, *, summary: str, minutes: int, level: LessonLevel, steps: tuple[_Step, ...], exam: _Exam
) -> _Lesson:
    return _Lesson(lesson_id, title, summary, minutes, level, steps, exam)


def _concept_step(lesson_id: str, order: int, step: _Step) -> ConceptStepSpec:
    step_id = step_id_for(lesson_id, order)
    case = guided_case_for(step_id)
    terms = step.introduces_terms
    prerequisites = step.prerequisite_step_ids
    if case is not None:
        terms = terms or (TermDefinition(term=case.term, plain_definition=case.definition),)
        prerequisites = prerequisites or ((case.prerequisite_step_id,) if case.prerequisite_step_id else ())
    return ConceptStepSpec(
        id=step_id,
        order=order,
        title=step.title,
        learning_objective=step.objective,
        retrieval_query=step.query,
        target_widget=step.widget,
        calculator_preset=step.preset,
        guided_experiment=step.experiment,
        key_takeaway=step.takeaway,
        preferred_source_kind=step.source,
        everyday_hook=step.everyday_hook or (case.hook if case is not None else ""),
        remember_line=step.remember_line,
        introduces_terms=terms,
        prerequisite_step_ids=prerequisites,
        misconceptions=step.misconceptions,
        check_spec=step.check_spec,
        concept_tags=step.concept_tags,
    )


def _corpus_modules(slug: str) -> tuple[str, ...]:
    """The MODULE_MAP modules a course teaches from, in MODULE_MAP order: those COURSE_CORPUS_MODULES unifies."""
    raw = set(COURSE_CORPUS_MODULES[slug])
    return tuple(module for module, names in MODULE_MAP.items() if set(names) <= raw)


def _course(
    slug: str,
    code: str,
    *,
    order: int,
    prerequisite: str | None,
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
    for lesson_order, lesson in enumerate(lessons, start=1):
        built.append(
            LessonSpec(
                id=lesson.id,
                course_slug=slug,
                order=lesson_order,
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
        order=order,
        prerequisite_course_slug=prerequisite,
        corpus_modules=_corpus_modules(slug),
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
        code="TRK-01",
        label="Foundations",
        description=(
            "Courses 1-3: financial statements, statistics, and the time value of money and risk that every later "
            "course builds on."
        ),
        course_slugs=("accounting", "statistics", "foundations-of-finance"),
    ),
    CourseTrackSpec(
        id="corporate-finance",
        code="TRK-02",
        label="Corporate Finance",
        description=(
            "Course 4: first principles of capital allocation: hurdle rates, investment returns, capital structure, "
            "and dividend policy."
        ),
        course_slugs=("corporate-finance",),
    ),
    CourseTrackSpec(
        id="valuation-investing",
        code="TRK-03",
        label="Valuation & Investing",
        description=(
            "Courses 5-7: intrinsic and relative valuation, investment philosophies, and the corporate life cycle "
            "that ties every class together."
        ),
        course_slugs=("valuation", "investment-philosophies", "corporate-life-cycle"),
    ),
)


# ---------------------------------------------------------------------------------------------------------------
# TRACK 01: Foundations (Courses 1-3)
# ---------------------------------------------------------------------------------------------------------------

# ACC-101 accounting (Course 1): Rebuilt beginner-first 8-lesson sequence (34 active steps); post-class tests for 2-6, 2A-6A.
_ACCOUNTING = _course(
    "accounting",
    "ACC-101",
    order=1,
    prerequisite=None,
    track="foundations",
    title="Accounting",
    short_title="Accounting",
    level="Introductory",
    hours="5 hrs",
    tagline="Read real financial scorecards in plain English — starting from what a shop owns, owes, and makes.",
    outcome=(
        "Separate paper profit from bank cash, read any company's three financial statements together, "
        "adjust distortions like R&D and leases, and judge financial health in your own words."
    ),
    lessons=(
        _lesson(
            "acc-01-financial-statements-overview",
            "First Look: What Accounting Actually Records",
            summary=(
                "Start from an everyday business with zero jargon. Learn why accountants look backward like historians, "
                "what the three plain business questions are (own, owe, made), and how to spot those numbers on Coca-Cola's filing."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Why Accountants Are Historians",
                    objective=(
                        "Understand that accounting looks backward at money moves that already happened under steady rules, "
                        "while guessing tomorrow belongs to analysts."
                    ),
                    query="accountant historian check record report transactions three questions own owe make",
                    widget="PredictCheckCard",
                    experiment="First guess whether accounting predicts tomorrow's stock price or records yesterday's facts.",
                    takeaway="An accountant is a historian: financial statements record what happened last year, not next year.",
                    everyday_hook="Imagine running a busy corner coffee shop and dumping every receipt into a shoebox.",
                    remember_line="an accountant is a historian",
                    introduces_terms=(
                        TermDefinition(
                            term="financial statement",
                            plain_definition="an official written scorecard summarizing a business's past money moves under steady rules",
                            aliases=("financial statements",),
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-01-s1",
                        kind="predict_mcq",
                        prompt="Before turning the page: is an accountant's main job guessing next year's stock price, or recording what already happened?",
                        expected_answer_summary="Recording past transactions accurately under consistent rules.",
                    ),
                ),
                _step(
                    "Three Plain Questions: Own, Owe, Made",
                    objective=(
                        "Map everyday shop items into the six plain building blocks answering what a business owns, "
                        "what it owes outsiders, what belongs to owners, and what it sold and spent."
                    ),
                    query="three questions what business owns owes made assets liabilities equity revenue expense profit",
                    widget="ClassifySortActivity",
                    experiment="Sort coffee-shop items (espresso machine, unpaid bean bill, customer latte sales, daily supplies) into the right bucket.",
                    takeaway="Every business number answers one of three questions: what you own, what you owe, or what you made.",
                    source="transcript",
                    everyday_hook="Your friend asks how your coffee shop is really doing. You only need three plain answers.",
                    remember_line="every business question comes down to own, owe, or made",
                    introduces_terms=(
                        TermDefinition(
                            term="asset",
                            plain_definition="something useful the business owns or has a right to collect, like cash or an espresso machine",
                            aliases=("assets", "current assets", "fixed assets", "long-term assets"),
                        ),
                        TermDefinition(
                            term="liability",
                            plain_definition="money the business owes to lenders, suppliers, or landlords",
                            aliases=("liabilities", "current liabilities", "long-term liabilities"),
                        ),
                        TermDefinition(
                            term="equity",
                            plain_definition="what belongs to the owners after paying off everything owed to outsiders",
                            aliases=("book equity", "shareholders' equity", "stockholders' equity", "owners' equity"),
                        ),
                        TermDefinition(
                            term="revenue",
                            plain_definition="total sales earned by delivering goods or services to customers",
                            aliases=("revenues",),
                        ),
                        TermDefinition(
                            term="expense",
                            plain_definition="the cost of ingredients, wages, rent, and supplies used up to earn those sales",
                            aliases=("expenses",),
                        ),
                        TermDefinition(
                            term="profit",
                            plain_definition="what is left over from revenues after subtracting expenses",
                            aliases=("profits", "earnings"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-01-financial-statements-overview--s1",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-01-s2",
                        kind="classify_sort",
                        prompt="Sort each everyday shop item into What You Own (Assets), What You Owe (Liabilities), Owners' Stake (Equity), Sales Earned (Revenue), or Costs Used (Expenses).",
                        expected_answer_summary="Machine->Asset, Unpaid Loan->Liability, Starter Cash Put In->Equity, Latte Sales->Revenue, Milk & Cups Used->Expense.",
                    ),
                ),
                _step(
                    "The Three Financial Scorecards",
                    objective=(
                        "Match the three core scorecards to the questions they answer: period revenues vs. expenses, "
                        "one-day assets vs. liabilities and equity, and real bank cash in and out."
                    ),
                    query="income statement balance sheet cash flow statement snapshot period",
                    widget="ClassifySortActivity",
                    experiment="Match each everyday business question to the single scorecard where an analyst looks first.",
                    takeaway="Three scorecards divide the story: one takes a one-day photo of what you own and owe, and two film sales and cash over a full year.",
                    source="transcript",
                    everyday_hook="Trying to cram what you own, what you sold, and bank deposits into one list creates a mess—so accountants split them into three scorecards.",
                    remember_line="one scorecard is a one-day photo; two are full-year movies",
                    introduces_terms=(
                        TermDefinition(
                            term="income statement",
                            plain_definition="a scorecard showing revenues, expenses, and profit over a stretch of time like a quarter or year",
                            aliases=("income statements",),
                        ),
                        TermDefinition(
                            term="balance sheet",
                            plain_definition="a snapshot on one specific calendar day listing what the business owns, what it owes, and what owners have left",
                            aliases=("balance sheets",),
                        ),
                        TermDefinition(
                            term="cash flow statement",
                            plain_definition="a scorecard tracking every actual dollar that flowed into or out of the bank account over a stretch of time",
                            aliases=("statement of cash flows", "cash flow statements"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-01-financial-statements-overview--s2",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-01-s3",
                        kind="classify_sort",
                        prompt="Sort each question onto the right scorecard: Income Statement, Balance Sheet, or Cash Flow Statement.",
                        expected_answer_summary="Revenues & Expenses over 2019 -> Income Statement; Assets & Liabilities on Dec 31 -> Balance Sheet; Bank Cash In/Out -> Cash Flow Statement.",
                    ),
                ),
                _step(
                    "Read Coca-Cola's First Real Filing",
                    objective=(
                        "Open a real multi-billion-dollar company's three scorecards and read Total Assets, Total Liabilities, "
                        "Revenues, and Profit cleanly without getting intimidated by big numbers."
                    ),
                    query="coca-cola financial statements balance sheet income statement total assets",
                    widget="FinancialStatementViewer",
                    experiment="Flip through Coca-Cola's Balance Sheet, Income Statement, and Cash Flow overview, then select 2019 Total Assets.",
                    takeaway="Real corporate filings answer the exact same own, owe, and made questions as a neighborhood shop—just with extra zeros.",
                    everyday_hook="Your corner coffee shop and Coca-Cola fill out the exact same three scorecards.",
                    remember_line="big companies use the exact same three scorecards as a corner shop",
                    prerequisite_step_ids=(
                        "acc-01-financial-statements-overview--s2",
                        "acc-01-financial-statements-overview--s3",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-01-s4",
                        kind="statement_spot",
                        prompt="Open Coca-Cola's 2019 Balance Sheet and click the Total Assets row.",
                        expected_answer_summary="Coca-Cola owned $86,381M of Total Assets at year-end 2019.",
                    ),
                ),
            ),
            exam=_exam(
                4,
                sessions=(),
                topics=(
                    "Accountant as historian",
                    "Three core questions: own, owe, made",
                    "Income Statement vs. Balance Sheet snapshot vs. Cash Flow Statement",
                    "Basic ownership balance on real filings",
                ),
            ),
        ),
        _lesson(
            "acc-02-cash-vs-profit",
            "Cash vs. Profit: Why Bank Cash and Profit Disagree",
            summary=(
                "Understand why a profitable business can run low on cash, and why cash in the till isn't always revenue. "
                "Master unpaid customer tabs, spreading big gear costs over years, upfront gift cards, and Netflix's cash burn."
            ),
            minutes=35,
            level="Introductory",
            steps=(
                _step(
                    "Credit Sales: Earned Today, Paid Later",
                    objective=(
                        "Distinguish tracking bank deposits from matching revenue when delivered, and recognize why "
                        "an unpaid customer invoice raises profit without adding bank cash yet."
                    ),
                    query="accrual accounting cash accounting accounts receivable timing credit sale",
                    widget="PredictCheckCard",
                    experiment="Predict what happens to this month's profit and bank cash if the clinic receives its $20,000 invoice payment.",
                    takeaway="Profit tracks when work is earned and delivered, while bank cash waits until money actually arrives.",
                    source="transcript",
                    everyday_hook="The clinic earned $18,000 this month, yet its bank balance fell from $100,000 to $83,000. A customer still owes $20,000 for care already delivered.",
                    remember_line="profit follows when you earn it; cash follows when money moves",
                    introduces_terms=(
                        TermDefinition(
                            term="cash accounting",
                            plain_definition="recording revenues and expenses only on the exact day cash enters or leaves the bank",
                            aliases=("cash basis",),
                        ),
                        TermDefinition(
                            term="accrual accounting",
                            plain_definition="recording revenues when earned and matching expenses when used, even before or after cash moves",
                            aliases=("accrual", "accruals"),
                        ),
                        TermDefinition(
                            term="accounts receivable",
                            plain_definition="money customers owe you right now for goods or services you already delivered",
                            aliases=("receivables",),
                        ),
                    ),
                    prerequisite_step_ids=("acc-01-financial-statements-overview--s3",),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="profit_equals_cash",
                            wrong_belief="Whenever the clinic makes a profit, its bank balance must rise by the same amount.",
                            counter_example="The clinic earns $18,000 while cash falls to $83,000. The unpaid invoice and equipment payment help explain why.",
                            remediation_focus="Trace what happened on the day the clinic earned the invoice and what changes on the day the cash arrives.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-02-s1",
                        kind="predict_mcq",
                        prompt="If the customer pays the $20,000 invoice this month, what changes?",
                        misconception_tags=("profit_equals_cash",),
                        expected_answer_summary="Closing bank cash rises from $83,000 to $103,000, the amount customers owe falls to zero, and profit stays at $18,000.",
                    ),
                    concept_tags=("profit_vs_cash", "revenue_recognition"),
                ),
                _step(
                    "Buying Gear vs. Using Gear Over Years",
                    objective=(
                        "Calculate straight-line annual wear on long-lived equipment and explain why buying an oven drains cash immediately "
                        "while only one slice hits each year's expenses."
                    ),
                    query="depreciation long term equipment spreading cost over useful life cash vs profit",
                    widget="PredictCheckCard",
                    experiment="Predict how much hits this year's expenses when Maya buys a $20,000 oven that bakes bread for 4 years.",
                    takeaway="Long-lasting gear drains cash on day one, while accrual rules spread its cost evenly across the years it works.",
                    source="transcript",
                    everyday_hook="A pizza oven costs $20,000 cash today, but it will bake pizzas for four full years—not just this Tuesday.",
                    remember_line="buying a tool drains cash once; using it splits the expense over years",
                    introduces_terms=(
                        TermDefinition(
                            term="depreciation",
                            plain_definition="spreading the cost of physical long-lasting gear like ovens or trucks across the years it works",
                            aliases=("depreciate",),
                        ),
                    ),
                    prerequisite_step_ids=("acc-02-cash-vs-profit--s1",),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="profit_equals_cash",
                            wrong_belief="All $20,000 paid for a 4-year oven reduces this year's accounting profit right away.",
                            counter_example="Paying $20,000 cash lowers bank cash by $20,000 today, but straight-line depreciation charges $5,000 per year across 4 years.",
                            remediation_focus="Separate the day-one equipment cash outflow from annual non-cash depreciation.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-02-s2",
                        kind="predict_numeric",
                        prompt="Maya pays $20,000 cash for an oven with a 4-year life ($0 resale). How much depreciation expense hits Year 1's Income Statement (in $)?",
                        misconception_tags=("profit_equals_cash",),
                        expected_answer_summary="$5,000 ($20,000 / 4 years).",
                    ),
                    concept_tags=("profit_vs_cash",),
                ),
                _step(
                    "Gift Cards, Stock on Shelves, and Bills You Owe",
                    objective=(
                        "Explain why upfront customer cash is an owed promise until delivery, why unsold shelf stock waits as an asset, "
                        "and why unpaid supplier bills delay cash outflow."
                    ),
                    query="deferred revenue revenue recognition inventory accounts payable gift cards",
                    widget="ClassifySortActivity",
                    experiment="Sort timing events like gift cards, unsold shelves, and unpaid bills into Today's Sales versus Balance Sheet Waitlist.",
                    takeaway="Collecting gift-card cash creates a promise owed to the customer, not instant revenue; revenue waits until delivery.",
                    source="transcript",
                    everyday_hook="A loyal customer pays $1,200 cash up front for a whole year of daily coffees starting next month.",
                    remember_line="cash before delivery is a promise owed, not earned revenue",
                    introduces_terms=(
                        TermDefinition(
                            term="revenue recognition",
                            plain_definition="the rule that a business counts sales only as goods or services are actually delivered",
                            aliases=(),
                        ),
                        TermDefinition(
                            term="deferred revenue",
                            plain_definition="cash collected in advance for a promise you still owe the customer, making it a liability until delivered",
                            aliases=("unearned revenue",),
                        ),
                        TermDefinition(
                            term="inventory",
                            plain_definition="unsold ingredients or products sitting on your shelves waiting to be sold",
                            aliases=("inventories",),
                        ),
                        TermDefinition(
                            term="accounts payable",
                            plain_definition="unpaid bills you owe to suppliers for goods or utilities already received",
                            aliases=("payables",),
                        ),
                    ),
                    prerequisite_step_ids=("acc-02-cash-vs-profit--s1",),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="upfront_cash_is_revenue",
                            wrong_belief="As soon as a customer pays $1,200 cash for a 12-month pass, you can count $1,200 as today's revenue.",
                            counter_example="On Day 1 you still owe 12 months of service, so the $1,200 sits in Deferred Revenue (a liability) and turns into $100/month of revenue as each month is delivered.",
                            remediation_focus="Contrast upfront cash collection with month-by-month revenue recognition.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-02-s3",
                        kind="classify_sort",
                        prompt="Sort these timing events between Counted as Revenue/Expense Now vs. Waits on the Balance Sheet.",
                        misconception_tags=("upfront_cash_is_revenue",),
                        expected_answer_summary="Delivered sale on credit -> Revenue Now; Gift card cash before service -> Deferred Revenue; Unsold coffee bags -> Inventory; Unpaid electricity bill -> Liability/Expense timing.",
                    ),
                    concept_tags=("revenue_recognition", "profit_vs_cash"),
                ),
                _step(
                    "Watch Profit and Cash Split at Netflix",
                    objective=(
                        "Inspect Netflix's real 2017–2019 figures to see how spreading show costs created rising profit "
                        "while heavy upfront show production drained billions in cash."
                    ),
                    query="netflix profit vs cash content additions amortization divergence",
                    widget="FinancialStatementViewer",
                    experiment="Inspect Netflix's two scorecards side-by-side and select the line showing real cash burned running streaming in 2019.",
                    takeaway="A fast-growing firm can report rising accounting profit for years while burning billions of cash up front.",
                    everyday_hook="Netflix spent cash today filming shows that audiences stream for years.",
                    remember_line="growing firms often show shiny profits while spending cash up front",
                    prerequisite_step_ids=(
                        "acc-02-cash-vs-profit--s1",
                        "acc-02-cash-vs-profit--s2",
                        "acc-02-cash-vs-profit--s3",
                    ),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="profit_equals_cash",
                            wrong_belief="If Netflix earned $1.87B of profit in 2019, its bank balance must have surged by roughly $1.87B too.",
                            counter_example="Netflix paid $13.9B cash up front producing new shows while spreading only $9.2B of prior show expense into 2019 profit, leaving -$2.89B real cash burn.",
                            remediation_focus="Compare upfront show cash outlays against spread-out multi-year expense on Netflix's books.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-02-s4",
                        kind="statement_spot",
                        prompt="Click the line on Netflix's 2019 Cash Reality statement showing actual cash burned running streaming.",
                        misconception_tags=("profit_equals_cash",),
                        expected_answer_summary="Actual cash generated (burned) running streaming was -$2,887,322K even though Accounting Profit was $1,866,916K.",
                    ),
                    concept_tags=("profit_vs_cash",),
                ),
            ),
            exam=_exam(
                4,
                sessions=("2",),
                topics=(
                    "Accrual credit sales and Accounts Receivable",
                    "Equipment depreciation timing vs. cash outflow",
                    "Gift cards and Deferred Revenue recognition",
                    "Why growing companies show profit while burning cash",
                ),
            ),
        ),
        _lesson(
            "acc-03-income-statement",
            "The Income Statement: How Profit Is Built Layer by Layer",
            summary=(
                "Walk down a real Income Statement from top-line sales through making costs, running expenses, "
                "lender interest, and bottom-line Net Income on Peloton and Coca-Cola filings."
            ),
            minutes=35,
            level="Introductory",
            steps=(
                _step(
                    "From Sales to Gross Profit (Peloton)",
                    objective=(
                        "Separate making/delivering the product from running the corporate office and compute Gross Profit "
                        "directly on Peloton's real IPO filing."
                    ),
                    query="cost of goods sold gross profit gross margin peloton revenue",
                    widget="FinancialStatementViewer",
                    experiment="Look at Peloton's 2019 Revenue ($915.0M) and Cost of Revenue ($531.4M), then fill in 2019 Gross Profit.",
                    takeaway="Cost of Goods Sold pays to build or deliver each unit sold; Gross Profit measures what is left before running headquarters.",
                    source="transcript",
                    everyday_hook="Every $3 latte needs $0.80 of beans, milk, and cup before you ever pay shop rent or advertising.",
                    remember_line="gross profit asks if making one more sale actually pays off",
                    introduces_terms=(
                        TermDefinition(
                            term="cost of goods sold",
                            plain_definition="what it directly costs to make or deliver the items customers bought, like ingredients or factory parts",
                            aliases=("cogs", "cost of revenue", "direct costs"),
                        ),
                        TermDefinition(
                            term="gross profit",
                            plain_definition="revenues minus cost of goods sold, showing profit before corporate office, marketing, and borrowing costs",
                            aliases=("gross margin",),
                        ),
                    ),
                    prerequisite_step_ids=("acc-02-cash-vs-profit--s3",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-03-s1",
                        kind="statement_fill",
                        prompt="Fill in Peloton's 2019 Gross Profit ($M) on the real IPO Income Statement ($915.0M Revenue minus $531.4M Cost of Revenue).",
                        expected_answer_summary="383.6 ($M), representing a 41.9% gross margin.",
                    ),
                    concept_tags=("gross_profit_cogs", "income_statement_structure"),
                ),
                _step(
                    "Running Costs and Operating Income",
                    objective=(
                        "Distinguish Cost of Goods Sold from ongoing Operating Expenses like rent, marketing, and salaries "
                        "to arrive at core business Operating Income."
                    ),
                    query="operating expense sg&a opex operating income ebit core business profit",
                    widget="ClassifySortActivity",
                    experiment="Sort coffee-shop and Peloton costs between direct product Cost of Goods Sold and ongoing Operating Expenses.",
                    takeaway="Operating Income shows how much the core business itself earns before choosing how much debt to carry or paying taxes.",
                    source="transcript",
                    everyday_hook="Your lattes cover their beans easily—now can those leftover dollars pay shop rent, manager pay, and flyers?",
                    remember_line="operating income tests whether the core business works on its own",
                    introduces_terms=(
                        TermDefinition(
                            term="operating expense",
                            plain_definition="ongoing costs to run the business like rent, marketing, management salaries, and office bills",
                            aliases=("operating expenses", "opex", "sg&a"),
                        ),
                        TermDefinition(
                            term="operating income",
                            plain_definition="gross profit minus operating expenses — core business profit before borrowing interest and income taxes",
                            aliases=("operating profit", "ebit", "operating margin"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-03-income-statement--s1",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-03-s2",
                        kind="classify_sort",
                        prompt="Sort these expenses into Cost of Goods Sold (making/delivering product) vs. Operating Expense (running the business).",
                        expected_answer_summary="Bike parts & warehouse shipping -> COGS; HQ salaries, rent & TV ads -> Operating Expense.",
                    ),
                    concept_tags=("operating_vs_financing", "income_statement_structure"),
                ),
                _step(
                    "Operations vs. Borrowing: Coca-Cola's Bottom Line",
                    objective=(
                        "Locate Interest Expense below Operating Income on Coca-Cola's filing to separate how well a business runs "
                        "from how it is financed, arriving at Net Income."
                    ),
                    query="financing expense interest expense net income coca-cola operating vs financing",
                    widget="FinancialStatementViewer",
                    experiment="Scan Coca-Cola's full Income Statement from Operating Income down to Consolidated Net Income and click Interest Expense.",
                    takeaway="Interest sits below Operating Income because how a company is borrowed is a financing choice, leaving Net Income for shareholders.",
                    source="transcript",
                    everyday_hook="Two identical corner cafes bake the same muffins—one owns its building debt-free, the other pays heavy bank interest.",
                    remember_line="how well a company runs comes above interest; how it borrows sits below",
                    introduces_terms=(
                        TermDefinition(
                            term="financing expense",
                            plain_definition="interest paid to banks and bondholders for borrowed money, reported below operating income",
                            aliases=("financing expenses", "interest expense"),
                        ),
                        TermDefinition(
                            term="net income",
                            plain_definition="final profit left for owners after operating expenses, interest, and income taxes",
                            aliases=("net profit", "net loss", "net margin", "bottom line"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-03-income-statement--s2",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-03-s3",
                        kind="statement_spot",
                        prompt="Click Coca-Cola's Interest expense line on the 2019 Income Statement to verify it sits below Operating Income.",
                        expected_answer_summary="Interest expense ($946M in 2019) reduces Operating Income ($10,086M) on the way to Net Income ($8,985M).",
                    ),
                    concept_tags=("operating_vs_financing", "income_statement_structure"),
                ),
                _step(
                    "Tracing Margins Down the Income Statement",
                    objective=(
                        "Watch Revenue flow step-by-step down to Gross Profit, Operating Income, and Net Income, "
                        "and turn dollar profits into comparable percentage margins."
                    ),
                    query="income statement bridge gross margin operating margin net margin waterfall",
                    widget="FinancialStatementBridge",
                    experiment="Walk down the waterfall from Sales to Net Income and compare how much out of each sales dollar stays at each layer.",
                    takeaway="Turning dollar profits into percentages—Gross Margin, Operating Margin, Net Margin—lets you compare big and small companies fairly.",
                    everyday_hook="Keeping $100k on $1M of sales is healthier than keeping $150k on $10M—cents kept per dollar sold tell the story.",
                    remember_line="margins turn raw dollar profits into cents kept per dollar sold",
                    prerequisite_step_ids=("acc-03-income-statement--s3",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-03-s4",
                        kind="concept_quiz",
                        prompt="Inspect how Revenue cascades through COGS, Operating Expense, Interest, and Taxes into Net Income on the bridge, then pick the step that removes borrowing costs.",
                        expected_answer_summary="Financing/interest expense and taxes turn Operating Income into Net Income.",
                    ),
                    concept_tags=("gross_profit_cogs", "income_statement_structure"),
                ),
                _step(
                    "One-Time Surprises vs. Young Growth Losses",
                    objective=(
                        "Separate normal repeating operating performance from one-off lawsuits or 'restructuring' charges, "
                        "and interpret why healthy young firms show positive Gross Profit but negative Operating Income."
                    ),
                    query="one-time extraordinary items restructuring young growth negative operating income",
                    widget="PredictCheckCard",
                    experiment="Decide which surprise gain or charge repeats next year, and why Peloton could boast healthy Gross Margin yet negative Net Income.",
                    takeaway="Never trust 'one-time' charges that show up every year, and separate healthy product margins from heavy startup marketing.",
                    source="transcript",
                    everyday_hook="If a shop claims an 'unexpected one-time flood repair' four years running, that cost is really part of doing business.",
                    remember_line="separate one-off noise from the repeating engine",
                    prerequisite_step_ids=("acc-03-income-statement--s2", "acc-03-income-statement--s3"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-03-s5",
                        kind="predict_mcq",
                        prompt="A young subscription business shows +42% Gross Margin but -21% Operating Margin. What is happening?",
                        expected_answer_summary="Unit economics cover direct product costs, while upfront marketing and product overhead exceed current sales as it scales.",
                    ),
                    concept_tags=("earnings_quality", "income_statement_structure"),
                ),
            ),
            exam=_exam(
                4,
                sessions=("2", "2A"),
                topics=(
                    "COGS vs. Operating Expenses",
                    "Gross Profit and Gross Margin %",
                    "Operating Income vs. Financing Interest Expense",
                    "Net Income, Margins, and One-Time Items",
                ),
            ),
        ),
        _lesson(
            "acc-04-balance-sheet",
            "The Balance Sheet: What a Company Owns, Owes, and Actually Built",
            summary=(
                "Read a Balance Sheet the way a financial analyst does: solve the accounting identity, isolate cash tied up "
                "in daily operations, see why strong companies like Peloton can have negative Book Equity, and decode Goodwill."
            ),
            minutes=40,
            level="Introductory",
            steps=(
                _step(
                    "Short-Term vs. Long-Term Items (Coca-Cola)",
                    objective=(
                        "Classify Coca-Cola's Balance Sheet rows into short-term assets/obligations settling within a year "
                        "versus multi-year equipment, buildings, and long-term debt."
                    ),
                    query="balance sheet current assets fixed assets current liabilities long term debt coca-cola",
                    widget="FinancialStatementViewer",
                    experiment="Scan Coca-Cola's 2019 Balance Sheet from Cash and Inventories down through Long-Term Debt and compute 2019 Total Equity.",
                    takeaway="Accountants order Balance Sheet lines by time: cash and short-term bills due within 12 months come first; multi-year factories and long loans follow.",
                    source="transcript",
                    everyday_hook="Your milk spoils this week while your espresso machine lasts six years—your Balance Sheet separates quick stuff from multi-year gear.",
                    remember_line="short-term items move within a year; long-term items stick for years",
                    prerequisite_step_ids=("acc-01-financial-statements-overview--s3",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-04-s1",
                        kind="statement_fill",
                        prompt="On Coca-Cola's 2019 Balance Sheet, Total Assets are $86,381M and Total Liabilities are $65,283M. Fill in Total Equity ($M).",
                        expected_answer_summary="21098 ($86,381M Assets - $65,283M Liabilities).",
                    ),
                    concept_tags=("balance_sheet_structure",),
                ),
                _step(
                    "The Balance Sheet Always Balances — On Book Value",
                    objective=(
                        "Use Assets = Liabilities + Equity to solve any missing side and recognize that accounting Equity "
                        "reflects historical recorded book cost rather than today's stock price."
                    ),
                    query="balance sheet identity assets liabilities equity book value historical cost",
                    widget="PredictCheckCard",
                    experiment="Solve Equity from $120M Assets and $75M Liabilities, and predict why two sides of the Balance Sheet can never disagree.",
                    takeaway="Because every asset was funded by either lenders or owners, Assets always equal Liabilities plus Book Value of Equity.",
                    source="transcript",
                    everyday_hook="If your food truck costs $120,000 and you owe the bank $75,000, the remaining $45,000 slice belongs to you—on paper at original purchase cost.",
                    remember_line="everything owned came from either lenders or owners, so both sides always match",
                    introduces_terms=(
                        TermDefinition(
                            term="book value",
                            plain_definition="the value of an asset or owner stake recorded in historical accounting ledgers rather than today's market price",
                            aliases=(),
                        ),
                    ),
                    prerequisite_step_ids=("acc-04-balance-sheet--s1",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-04-s2",
                        kind="predict_numeric",
                        prompt="A business holds $120M in Total Assets and owes $75M in Total Liabilities. What is its Equity Book Value ($M)?",
                        expected_answer_summary="$45M ($120M Assets - $75M Liabilities).",
                    ),
                    concept_tags=("balance_sheet_identity", "balance_sheet_structure"),
                ),
                _step(
                    "Non-Cash Working Capital: Cash Tied Up in Daily Operations",
                    objective=(
                        "Calculate Non-Cash Working Capital cleanly by stripping out Cash and Short-Term Debt so only "
                        "day-to-day operational cash tied up in receivables, inventory, and payables remains."
                    ),
                    query="non-cash working capital exclude cash short term debt accounts receivable inventory payable",
                    widget="PredictCheckCard",
                    experiment="Compute Non-Cash Working Capital from Current Assets ($60M including $15M Cash) minus Current Liabilities ($35M including $10M Short-Term Debt).",
                    takeaway="Analysts leave out Cash and Short-Term Debt to measure how much cash everyday operations trap in unpaid bills and unsold shelves.",
                    source="transcript",
                    everyday_hook="Your bakery has $15k sitting in the bank plus $20k of flour and unpaid tabs, while owing $15k to suppliers and $10k on a bank line.",
                    remember_line="strip out cash and bank loans to see cash trapped in daily operations",
                    introduces_terms=(
                        TermDefinition(
                            term="non-cash working capital",
                            plain_definition="day-to-day operating assets like accounts receivable and inventory minus operating payables (excluding cash and short-term debt)",
                            aliases=("working capital", "change in working capital"),
                        ),
                    ),
                    prerequisite_step_ids=(
                        "acc-02-cash-vs-profit--s1",
                        "acc-02-cash-vs-profit--s3",
                        "acc-04-balance-sheet--s1",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-04-s3",
                        kind="predict_numeric",
                        prompt="Current Assets = $60M (incl. $15M Cash). Current Liabilities = $35M (incl. $10M Short-Term Debt). What is Non-Cash Working Capital ($M)?",
                        expected_answer_summary="$20M (($60M - $15M Cash) - ($35M - $10M Short-Term Debt) = $45M - $25M = $20M).",
                    ),
                    concept_tags=("working_capital", "balance_sheet_structure"),
                ),
                _step(
                    "Why Negative Book Equity Isn't Bankruptcy (Peloton)",
                    objective=(
                        "Explain how Retained Earnings accumulate profits minus dividends, why buybacks or early losses "
                        "can push Book Equity below zero, and why Market Value prices future expectations instead."
                    ),
                    query="book value market value negative book equity retained earnings treasury stock peloton",
                    widget="FinancialStatementViewer",
                    experiment="Inspect Peloton's 2019 IPO Balance Sheet where Book Equity hit -$538.6M months before public investors valued Peloton at billions.",
                    takeaway="Accounting Book Value records past accumulated profits (Retained Earnings), buybacks, and losses—never what buyers will pay for future growth.",
                    source="transcript",
                    everyday_hook="Before going public, a fast-growing company or a share-buying cash cow can look negative on paper while shoppers line up out the door.",
                    remember_line="book equity records past accounting history; market value prices future cash",
                    introduces_terms=(
                        TermDefinition(
                            term="retained earnings",
                            plain_definition="all past net profits kept inside the business instead of paid out to owners as dividends",
                            aliases=(),
                        ),
                        TermDefinition(
                            term="market value",
                            plain_definition="what public buyers are willing to pay today for all of a company's shares combined",
                            aliases=("market capitalization", "market cap"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-04-balance-sheet--s2",),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="book_equity_is_market_worth",
                            wrong_belief="Negative Book Equity means a company is worthless or automatically going bankrupt.",
                            counter_example="Negative Book Equity reflects historical losses or heavy share buybacks under accountant rules; Peloton went public worth billions despite -$538.6M Book Equity.",
                            remediation_focus="Contrast historical ledger Retained Earnings/buybacks against forward-looking Market Value.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-04-s4",
                        kind="statement_spot",
                        prompt="Click Peloton's negative Total Stockholders' Deficit (Book Equity) line on its 2019 Balance Sheet.",
                        misconception_tags=("book_equity_is_market_worth",),
                        expected_answer_summary="Peloton reported -$538.6M Book Equity in 2019 simply from cumulative accounting losses and preferred structure—not insolvency.",
                    ),
                    concept_tags=("book_vs_market_value", "balance_sheet_structure"),
                ),
                _step(
                    "Intangibles, Amortization, and What Goodwill Really Is",
                    objective=(
                        "Recognize non-physical assets like patents and customer lists, see how limited-life intangibles lose value via amortization, "
                        "and debunk the myth that Goodwill measures home-grown brand fame."
                    ),
                    query="intangible assets amortization goodwill acquisition plug brand value",
                    widget="PredictCheckCard",
                    experiment="Predict why Coca-Cola carries Goodwill from buying bottlers while home-grown Apple or Nike brand fame barely shows up on a Balance Sheet.",
                    takeaway="Accountants only record Goodwill when one company buys another for more than its physical assets—never for a beloved brand built inside.",
                    source="transcript",
                    everyday_hook="You spend $800k buying a rival bakery whose ovens are only worth $300k—where does the extra $500k go so Assets still balance?",
                    remember_line="goodwill measures deal-day overpayment for a bought company, never organic brand value",
                    introduces_terms=(
                        TermDefinition(
                            term="intangible asset",
                            plain_definition="non-physical long-lasting business rights like patents, software, licenses, or acquired brand names",
                            aliases=("intangible assets", "intangibles"),
                        ),
                        TermDefinition(
                            term="amortization",
                            plain_definition="spreading the cost of a limited-life intangible asset (like a patent or film right) over its useful years",
                            aliases=("amortize",),
                        ),
                        TermDefinition(
                            term="goodwill",
                            plain_definition="an accounting plug recorded ONLY when buying another company above the fair value of its identifiable assets",
                            aliases=(),
                        ),
                    ),
                    prerequisite_step_ids=("acc-04-balance-sheet--s1", "acc-04-balance-sheet--s4"),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="goodwill_is_brand_value",
                            wrong_belief="Goodwill on a Balance Sheet measures how famous or loved a company's own brand is.",
                            counter_example="Home-grown brands like Coca-Cola's core trademark sit at tiny historical cost; Goodwill is an acquisition accounting plug equal to price paid minus bought net assets.",
                            remediation_focus="Contrast acquired M&A overpayment plug against self-built brand equity.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-04-s5",
                        kind="predict_mcq",
                        prompt="Firm A builds the world's most famous coffee brand in-house; Firm B buys a small rival for $50M above its net assets. Which shows $50M of Goodwill?",
                        misconception_tags=("goodwill_is_brand_value",),
                        expected_answer_summary="Only Firm B, because Goodwill records the excess price paid in an acquisition.",
                    ),
                    concept_tags=("goodwill_intangibles", "balance_sheet_structure"),
                ),
            ),
            exam=_exam(
                4,
                sessions=("3", "3A"),
                topics=(
                    "Balance Sheet identity and historical Book Value",
                    "Non-Cash Working Capital excluding cash and short-term debt",
                    "Negative Book Equity vs. Market Value",
                    "Intangibles, Amortization, and Acquisition Goodwill",
                ),
            ),
        ),
        _lesson(
            "acc-05-cash-flow-statement",
            "The Cash Flow Statement: Following Every Dollar",
            summary=(
                "Sort every bank movement into Operating, Investing, and Financing buckets, adjust Net Income for non-cash costs "
                "and Working Capital swings on Netflix, and distinguish Free Cash Flow from EBITDA."
            ),
            minutes=35,
            level="Introductory",
            steps=(
                _step(
                    "Three Cash Buckets: Operations, Investing, Financing",
                    objective=(
                        "Sort real cash inflows and outflows cleanly into daily Operating Cash Flow, long-term Investing Cash Flow, "
                        "and lender/owner Financing Cash Flow."
                    ),
                    query="cash flow statement operating investing financing cash flow three buckets",
                    widget="ClassifySortActivity",
                    experiment="Drop six bank transactions from your shop into Operations, Investing, or Financing buckets.",
                    takeaway="Every single dollar touching the bank account falls into one of three buckets: running the business, buying long-term tools, or dealing with lenders and owners.",
                    source="transcript",
                    everyday_hook="Open your business checking account statement—hundreds of transactions only do three basic jobs.",
                    remember_line="bank cash moves only from running, building, or funding the business",
                    introduces_terms=(
                        TermDefinition(
                            term="operating cash flow",
                            plain_definition="net cash generated or burned by everyday operations after adjusting profit for non-cash items and working capital shifts",
                            aliases=("cash flow from operations", "cfo"),
                        ),
                        TermDefinition(
                            term="investing cash flow",
                            plain_definition="cash spent buying or received selling long-term assets like equipment, buildings, or other businesses",
                            aliases=("cash flow from investing", "cfi"),
                        ),
                        TermDefinition(
                            term="financing cash flow",
                            plain_definition="cash raised from or returned to lenders and shareholders through debt, stock issues, dividends, or buybacks",
                            aliases=("cash flow from financing", "cff"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-01-financial-statements-overview--s3",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-05-s1",
                        kind="classify_sort",
                        prompt="Classify each cash transaction into Operating Cash Flow, Investing Cash Flow, or Financing Cash Flow.",
                        expected_answer_summary="Customer sales/rent -> Operating; Espresso machines/acquiring rival -> Investing; Bank loan/dividends/buybacks -> Financing.",
                    ),
                    concept_tags=("cash_flow_statement",),
                ),
                _step(
                    "From Profit to Operating Cash Flow and CapEx (Netflix)",
                    objective=(
                        "Bridge Net Income to Operating Cash Flow by adding back non-cash charges and subtracting working capital growth, "
                        "and locate Capital Expenditures on Netflix's 2019 Cash Flow Statement."
                    ),
                    query="operating cash flow depreciation add back working capital capex capital expenditure netflix",
                    widget="FinancialStatementViewer",
                    experiment="Inspect Netflix's 2019 Cash Flow Statement to see Net Income turn negative in Operating Cash Flow, then click it.",
                    takeaway="To turn Net Income into Operating Cash Flow, add back non-cash depreciation and amortization, subtract rising Working Capital, and track long-term Capital Expenditures separately.",
                    source="transcript",
                    everyday_hook="You showed $1.87B of accounting profit, yet paid billions more in upfront production cash—where does the bridge catch it?",
                    remember_line="add back non-cash charges, subtract rising working capital, track gear separately",
                    introduces_terms=(
                        TermDefinition(
                            term="capital expenditure",
                            plain_definition="cash spent buying or upgrading long-term physical equipment, buildings, or servers",
                            aliases=("capital expenditures", "capex"),
                        ),
                    ),
                    prerequisite_step_ids=(
                        "acc-02-cash-vs-profit--s4",
                        "acc-04-balance-sheet--s3",
                        "acc-05-cash-flow-statement--s1",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-05-s2",
                        kind="statement_spot",
                        prompt="Click Netflix's 2019 Operating Cash Flow row to inspect why it diverged from $1.87B Net Income while Borrowing soared.",
                        expected_answer_summary="Operating Cash Flow (-$2,887,322K) plus CapEx (-$253,035K) required $4,469,306K of Financing debt issuance.",
                    ),
                    concept_tags=("cash_flow_statement", "working_capital", "profit_vs_cash"),
                ),
                _step(
                    "Free Cash Flow vs. EBITDA",
                    objective=(
                        "Compute Free Cash Flow by subtracting essential Capital Expenditures from Operating Cash Flow, "
                        "and explain why EBITDA ignores real cash reinvestment and taxes."
                    ),
                    query="free cash flow fcff fcf ebitda reinvestment capex comparison",
                    widget="PredictCheckCard",
                    experiment="Compute Free Cash Flow when Operating Cash Flow is $42M and Capital Expenditures are $12M.",
                    takeaway="EBITDA strips out depreciation and taxes on paper, whereas Free Cash Flow shows real cash left after paying taxes and replacing worn-out gear.",
                    source="transcript",
                    everyday_hook="A trucking company boasts $50M before truck wear—yet it has to spend $20M replacing old trucks every single year to survive.",
                    remember_line="free cash flow counts only cash left after taxes and keeping gear running",
                    introduces_terms=(
                        TermDefinition(
                            term="free cash flow",
                            plain_definition="cash left over for lenders and owners after running operations and paying necessary capital expenditures",
                            aliases=("fcff", "fcf"),
                        ),
                        TermDefinition(
                            term="ebitda",
                            plain_definition="operating profit with non-cash depreciation and amortization added back — before taxes and capital expenditures",
                            aliases=(),
                        ),
                    ),
                    prerequisite_step_ids=("acc-05-cash-flow-statement--s2",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-05-s3",
                        kind="predict_numeric",
                        prompt="A business generates $42M Operating Cash Flow and spends $12M on Capital Expenditures to maintain capacity. What is its Free Cash Flow ($M)?",
                        expected_answer_summary="$30M ($42M Operating Cash Flow - $12M CapEx).",
                    ),
                    concept_tags=("free_cash_flow", "cash_flow_statement"),
                ),
                _step(
                    "Cash Flow Across a Company's Life",
                    objective=(
                        "Adjust credit sales and equipment spending on a live three-statement business model to compare "
                        "young cash burners (negative CFO/FCF, positive Financing) against mature cash cows."
                    ),
                    query="cash flow life cycle young growth negative free cash mature cash cow",
                    widget="FinancialStatementViewer",
                    experiment="Slide Uncollected Credit Sales and New Equipment Bought to watch bank cash shrink even when profit looks positive.",
                    takeaway="Healthy young builders burn Operating and Investing cash and fill the gap with Financing cash, while mature businesses return positive Free Cash Flow.",
                    everyday_hook="A brand-new coffee chain opening ten stores bleeds cash while thriving; one mature flagship prints spare cash every month.",
                    remember_line="cash flow signs flip naturally as a company grows up",
                    prerequisite_step_ids=("acc-05-cash-flow-statement--s2", "acc-05-cash-flow-statement--s3"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-05-s4",
                        kind="statement_what_if",
                        prompt="Increase Uncollected Credit Sales or Equipment Bought on the live shop model and watch Net Change in Bank Cash respond.",
                        expected_answer_summary="Higher unpaid receivables and CapEx reduce ending cash immediately without lowering accounting Net Income by the same dollar amount.",
                    ),
                    concept_tags=("cash_flow_statement", "free_cash_flow"),
                ),
            ),
            exam=_exam(
                4,
                sessions=("4",),
                topics=(
                    "Operating, Investing, and Financing Cash Flow buckets",
                    "Adding back Depreciation & Working Capital shifts",
                    "Free Cash Flow vs. EBITDA",
                    "Cash flow signatures of young vs. mature companies",
                ),
            ),
        ),
        _lesson(
            "acc-06-how-statements-connect",
            "How the Three Financial Statements Lock Together",
            summary=(
                "Watch every number ripple cleanly across the Income Statement, Balance Sheet, and Cash Flow Statement so "
                "Assets = Liabilities + Equity always holds to the exact penny."
            ),
            minutes=35,
            level="Introductory",
            steps=(
                _step(
                    "Trace One Sale and Machine Purchase Across All Three",
                    objective=(
                        "Modify uncollected credit sales and equipment spending on an interactive 3-statement shop ledger "
                        "to verify that every accounting entry touches at least two lines so Assets always match Liabilities plus Equity."
                    ),
                    query="three financial statements lock together credit sale capex balance sheet identity",
                    widget="FinancialStatementViewer",
                    experiment="Move the sliders in the shop lab to watch Retained Earnings, Cash, and Total Assets stay locked with Liabilities.",
                    takeaway="No line moves in isolation: profit increases Equity via Retained Earnings, unpaid sales enter Accounts Receivable, and real cash changes flow through the Cash Flow Statement.",
                    everyday_hook="Double-entry bookkeeping means every transaction is a closed circle—you never change cash or credit sales without moving another piece.",
                    remember_line="the three scorecards lock into one closed system that always balances",
                    prerequisite_step_ids=(
                        "acc-02-cash-vs-profit--s1",
                        "acc-04-balance-sheet--s2",
                        "acc-05-cash-flow-statement--s2",
                    ),
                    misconceptions=(
                        MisconceptionSpec(
                            tag="profit_equals_cash",
                            wrong_belief="Changing credit sales alters Net Income and Bank Cash by the exact same dollar.",
                            counter_example="In the live 3-statement lab, rising unpaid Credit Sales raises Accounts Receivable instead of Bank Cash while Net Income holds steady.",
                            remediation_focus="Trace how uncollected Revenue flows to Accounts Receivable and lowers Operating Cash Flow.",
                        ),
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-06-s1",
                        kind="statement_what_if",
                        prompt="Move either driver slider in the live 3-statement shop ledger to observe how Total Assets always stays equal to Total Liabilities & Equity.",
                        misconception_tags=("profit_equals_cash",),
                        expected_answer_summary="Income Statement Net Income flows to Equity; Balance Sheet Accounts Receivable/PP&E balance Cash changes from the Cash Flow Statement.",
                    ),
                    concept_tags=("three_statement_linkages", "profit_vs_cash"),
                ),
                _step(
                    "How Net Income Feeds Equity & Cash Closes (Coca-Cola)",
                    objective=(
                        "Follow Net Income minus Dividends into Retained Earnings and verify that Coca-Cola's "
                        "three cash buckets reconcile Beginning Cash to Ending Cash on its Balance Sheet."
                    ),
                    query="retained earnings bridge net income dividends ending cash closure coca-cola",
                    widget="FinancialStatementViewer",
                    experiment="Switch between Coca-Cola's Cash Flow, Balance Sheet, and Income tabs, then fill in 2019 Net Change in Cash ($M).",
                    takeaway="Kept profit (Net Income minus Dividends) grows Retained Earnings in Book Equity, while Operating, Investing, and Financing Cash Flows explain every dollar of cash change.",
                    everyday_hook="Just like your personal bank account, Ending Cash equals Yesterday's Cash plus every dollar that entered minus every dollar that left.",
                    remember_line="retained earnings bridge profit to equity; cash flows bridge cash start to end",
                    prerequisite_step_ids=(
                        "acc-03-income-statement--s3",
                        "acc-04-balance-sheet--s4",
                        "acc-05-cash-flow-statement--s2",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-06-s2",
                        kind="statement_fill",
                        prompt="On Coca-Cola's 2019 Cash Flow Statement, combine CFO ($10,471M), CFI (-$3,976M), CFF (-$9,004M), and FX (-$72M) to fill in Net Change in Cash ($M).",
                        expected_answer_summary="-2581 ($M), bridging Coca-Cola's 2018 cash ($9,318M) directly to 2019 cash ($6,737M).",
                    ),
                    concept_tags=("three_statement_linkages", "book_vs_market_value"),
                ),
                _step(
                    "The Working Capital Cash Trap",
                    objective=(
                        "Predict the sign of Operating Cash Flow changes when Accounts Receivable, Inventory, Accounts Payable, "
                        "or Deferred Revenue rise from one year to the next."
                    ),
                    query="change in non-cash working capital accounts receivable inventory payable operating cash flow sign",
                    widget="PredictCheckCard",
                    experiment="Predict what happens to Operating Cash Flow when a business grows Accounts Receivable by $20M with everything else flat.",
                    takeaway="When customers owe you more or shelves hold more unsold inventory, cash gets trapped; when suppliers or prepaid buyers wait longer, your bank holds more cash.",
                    everyday_hook="Letting twice as many customers walk out on 'pay next month' tabs eats real cash out of your register today.",
                    remember_line="rising non-cash current assets drain cash; rising payables preserve cash",
                    prerequisite_step_ids=("acc-04-balance-sheet--s3", "acc-05-cash-flow-statement--s2"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-06-s3",
                        kind="predict_mcq",
                        prompt="If Accounts Receivable jumps by $20M during the year (and nothing else changes), what happens to Operating Cash Flow?",
                        expected_answer_summary="Operating Cash Flow drops by $20M because $20M of billed sales hasn't been collected in cash yet.",
                    ),
                    concept_tags=("working_capital", "three_statement_linkages"),
                ),
                _step(
                    "The Equipment Roll-Forward Link",
                    objective=(
                        "Reconcile Beginning PP&E plus Capital Expenditures minus Depreciation into Ending PP&E, connecting all three scorecards."
                    ),
                    query="property plant equipment roll forward beginning ppe capex depreciation ending ppe",
                    widget="PredictCheckCard",
                    experiment="Calculate Ending PP&E from Beginning PP&E ($50M), New Equipment CapEx ($18M), and Annual Depreciation ($8M).",
                    takeaway="New gear raises PP&E today via Investing Cash Flow, then annual Depreciation slowly subtracts from both PP&E and Net Income over time.",
                    everyday_hook="Your bakery starts with $50k in ovens, buys a $18k mixer, and wears out $8k across the year—how much gear sits on the Dec 31 Balance Sheet?",
                    remember_line="ending equipment equals starting gear plus new purchases minus wear",
                    prerequisite_step_ids=("acc-02-cash-vs-profit--s2", "acc-05-cash-flow-statement--s2"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-06-s4",
                        kind="predict_numeric",
                        prompt="Beginning PP&E = $50M, Capital Expenditures = $18M, Annual Depreciation = $8M. What is Ending PP&E ($M)?",
                        expected_answer_summary="$60M ($50M + $18M - $8M).",
                    ),
                    concept_tags=("three_statement_linkages",),
                ),
            ),
            exam=_exam(
                4,
                sessions=("3", "4"),
                topics=(
                    "Three-statement transaction ripple effects",
                    "Retained Earnings and Ending Cash bridges",
                    "Working capital cash direction",
                    "PP&E roll-forward linkage",
                ),
            ),
        ),
        _lesson(
            "acc-07-fixing-accounting",
            "Fixing Accounting Distortions Like an Analyst",
            summary=(
                "Stop letting rigid accounting quirks fool your eye: capitalize R&D like real factories, "
                "treat multi-year operating leases like real debt, and weigh stock-based compensation on Peloton's books."
            ),
            minutes=35,
            level="Core",
            steps=(
                _step(
                    "Why Accountants Expense Research & Development Like Rent",
                    objective=(
                        "Explain why accounting rules expense Research & Development immediately like everyday supplies, "
                        "understating both profit and Book Capital at innovation-driven businesses."
                    ),
                    query="research and development r&d expensed vs capitalized accounting inconsistency",
                    widget="PredictCheckCard",
                    experiment="Compare a factory buying a $100M machine versus a lab spending $100M on R&D to predict Year-1 Operating Income.",
                    takeaway="Accounting treats multi-year Research & Development like one-day rent, hiding real long-term assets and understating profit at growing R&D firms.",
                    source="transcript",
                    everyday_hook="A steelmaker buys a 5-year machine (depreciated slowly); a drugmaker spends $100M inventing a 5-year cure—guess whose Year-1 profit looks worse?",
                    remember_line="r&d creates multi-year value even when accountants expense it on day one",
                    introduces_terms=(
                        TermDefinition(
                            term="research and development",
                            plain_definition="multi-year spending to invent new medicines, software, or technologies whose payoffs arrive over several future years",
                            aliases=("r&d",),
                        ),
                    ),
                    prerequisite_step_ids=("acc-03-income-statement--s2",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-07-s1",
                        kind="predict_mcq",
                        prompt="Two firms invest $100M for 5-year payoffs: Factory A buys equipment; Tech Firm B funds R&D. Which reports lower Year-1 Operating Income under standard rules?",
                        expected_answer_summary="Tech Firm B, because accountants expense 100% of R&D immediately instead of spreading it across 5 years.",
                    ),
                    concept_tags=("rd_capitalization",),
                ),
                _step(
                    "Capitalizing R&D Back Into Operating Income and Assets",
                    objective=(
                        "Adjust Stated Operating Income by adding back current R&D and subtracting R&D amortization, "
                        "and recognize that unamortized research value belongs inside Book Capital."
                    ),
                    query="capitalize r&d adjusted ebit amortization research asset book equity",
                    widget="PredictCheckCard",
                    experiment="Compute Adjusted Operating Income when Stated Operating Income is $60M, current R&D is $100M, and annual R&D amortization is $40M.",
                    takeaway="Analysts treat R&D like factory equipment: add back this year's R&D, subtract multi-year R&D amortization, and put the remaining research asset on the Balance Sheet.",
                    source="transcript",
                    everyday_hook="Once you treat lab spending like multi-year equipment, both true profit and true invested assets rise.",
                    remember_line="add back current r&d and subtract multi-year amortization to find true profit",
                    prerequisite_step_ids=("acc-07-fixing-accounting--s1", "acc-04-balance-sheet--s2"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-07-s2",
                        kind="predict_numeric",
                        prompt="CloudPulse reports $60M Operating Income after expensing $100M of R&D this year. Past R&D creates $40M annual amortization. What is Adjusted Operating Income ($M)?",
                        expected_answer_summary="$120M ($60M stated EBIT + $100M current R&D - $40M R&D amortization).",
                    ),
                    concept_tags=("rd_capitalization", "earnings_quality"),
                ),
                _step(
                    "Converting Operating Leases Into Real Debt",
                    objective=(
                        "Explain why signing multi-year non-cancelable store or plane leases creates debt-like obligations "
                        "that belong in Total Debt, raising both Debt and Operating Income cleanly."
                    ),
                    query="operating lease commitments debt adjustment imputed interest depreciation",
                    widget="PredictCheckCard",
                    experiment="Predict why an airline leasing planes for 10 years carries the same debt burden as borrowing to buy them.",
                    takeaway="Long-term Operating Leases are promises you cannot walk away from—analysts convert future lease commitments into debt on the Balance Sheet.",
                    source="transcript",
                    everyday_hook="Sign a 10-year non-cancelable bakery lease and you owe that rent just like a bank loan, whether bread sells or not.",
                    remember_line="a fixed multi-year lease is debt in a different uniform",
                    introduces_terms=(
                        TermDefinition(
                            term="operating lease",
                            plain_definition="a multi-year contractual rental agreement (like stores or planes) whose fixed future commitments act financially like debt",
                            aliases=("operating leases", "lease commitment", "lease commitments"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-04-balance-sheet--s1",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-07-s3",
                        kind="predict_mcq",
                        prompt="Why does Professor Damodaran treat long-term non-cancelable Operating Lease commitments like Debt?",
                        expected_answer_summary="Because the firm must make fixed multi-year payments just like bank loan principal and interest.",
                    ),
                    concept_tags=("operating_leases",),
                ),
                _step(
                    "Stock-Based Compensation Reality (Peloton)",
                    objective=(
                        "Locate non-cash Stock-Based Compensation added back to Peloton's Cash Flow Statement and explain why "
                        "paying employees in shares dilutes real owners even though no cash left the bank."
                    ),
                    query="stock based compensation sbc cash flow add back dilution real expense peloton",
                    widget="FinancialStatementViewer",
                    experiment="Inspect Peloton's 2019 Cash Flow Statement and click Stock-based compensation ($89.5M).",
                    takeaway="Paying staff in stock instead of cash keeps Cash Flow higher today only by giving away slices of the company to employees—making it a real economic expense.",
                    source="transcript",
                    everyday_hook="Paying your head baker with 5% ownership slices saves bank cash today—yet you just gave away part of your pie.",
                    remember_line="stock-based pay saves bank cash only by diluting real owners",
                    introduces_terms=(
                        TermDefinition(
                            term="stock-based compensation",
                            plain_definition="paying employees in company shares or stock options—non-cash to the bank today, yet real dilution cost to shareholders",
                            aliases=("stock based compensation", "sbc"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-05-cash-flow-statement--s2",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-07-s4",
                        kind="statement_spot",
                        prompt="Click Stock-based compensation ($89.5M) on Peloton's 2019 Cash Flow Statement to verify how accountants added it back.",
                        expected_answer_summary="$89.5M added back in Operating Cash Flow, though shareholders still bear real dilution.",
                    ),
                    concept_tags=("stock_based_compensation", "earnings_quality"),
                ),
            ),
            exam=_exam(
                4,
                sessions=("4A", "5"),
                topics=(
                    "Why GAAP expenses R&D",
                    "Capitalizing R&D EBIT & Book Capital adjustment",
                    "Operating Lease debt conversion",
                    "Stock-based compensation dilution",
                ),
            ),
        ),
        _lesson(
            "acc-08-ratios-and-real-filings",
            "Judging Any Real Company With Ratios and Filings",
            summary=(
                "Bring every skill together on real Coca-Cola and Netflix filings: check short-term Liquidity and debt Solvency, "
                "separate shareholder ROE from core business ROIC, decompose margins vs. turnover, and explain all three filings in plain words."
            ),
            minutes=40,
            level="Core",
            steps=(
                _step(
                    "Can They Pay Tomorrow's Bills? Liquidity (Coca-Cola)",
                    objective=(
                        "Compute short-term Liquidity (Current Ratio and Quick Ratio) directly on Coca-Cola's Balance Sheet "
                        "and understand why giant cash generators can run Current Ratios under 1.0 safely."
                    ),
                    query="liquidity current ratio quick ratio current assets current liabilities coca-cola",
                    widget="FinancialStatementViewer",
                    experiment="Check Coca-Cola's 2019 Current Assets ($20,411M) and Current Liabilities ($26,973M) and compute its Current Ratio.",
                    takeaway="Liquidity measures whether cash and fast current assets cover bills due in the next year, though fast-collecting giants need smaller buffers than fragile startups.",
                    source="transcript",
                    everyday_hook="Your wallet has $2,000 today while $2,500 in utility bills arrives this month—unless fresh cash pours in fast every morning, you face a squeeze.",
                    remember_line="liquidity checks tomorrow's bills against today's cash-ready assets",
                    introduces_terms=(
                        TermDefinition(
                            term="liquidity",
                            plain_definition="how easily short-term cash and assets like receivables cover bills coming due within the next 12 months",
                            aliases=("current ratio", "quick ratio"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-04-balance-sheet--s1",),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-08-s1",
                        kind="statement_fill",
                        prompt="Divide Coca-Cola's 2019 Current Assets ($20,411M) by Current Liabilities ($26,973M) to find its Current Ratio (round to 2 decimals).",
                        expected_answer_summary="0.76 (Current Assets $20,411M / Current Liabilities $26,973M).",
                    ),
                    concept_tags=("liquidity_solvency_ratios",),
                ),
                _step(
                    "Surviving Debt Over the Long Haul: Solvency (Netflix)",
                    objective=(
                        "Measure long-term Solvency using Interest Coverage (Operating Income divided by Interest Expense) "
                        "on Netflix's 2019 Income Statement."
                    ),
                    query="solvency interest coverage ratio operating income interest expense debt netflix",
                    widget="FinancialStatementViewer",
                    experiment="Compare Netflix's 2019 Operating Income ($2,604,254K) against its Interest Expense ($626,023K) and complete Net Income.",
                    takeaway="Solvency asks if multi-year operating profits comfortably cover lender interest so debt stays safe.",
                    source="transcript",
                    everyday_hook="Even if you can pay this week's electric bill, can your store's yearly profit pay your mortgage interest four times over?",
                    remember_line="solvency checks whether yearly operating profit comfortably pays loan interest",
                    introduces_terms=(
                        TermDefinition(
                            term="solvency",
                            plain_definition="whether a business's long-run profits and assets can safely support its total debt and recurring interest payments",
                            aliases=("interest coverage", "interest coverage ratio"),
                        ),
                    ),
                    prerequisite_step_ids=("acc-03-income-statement--s3", "acc-08-ratios-and-real-filings--s1"),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-08-s2",
                        kind="statement_fill",
                        prompt="Confirm Netflix's 2019 bottom line after Interest Expense: $2,062,231K Pre-Tax Income minus $195,315K Income Taxes = Net Income ($K).",
                        expected_answer_summary="1866916 ($K), with Operating Income covering Interest Expense 4.16x ($2,604M / $626M).",
                    ),
                    concept_tags=("liquidity_solvency_ratios", "operating_vs_financing"),
                ),
                _step(
                    "How Hard Each Dollar Works: ROE, ROIC, and Turnover",
                    objective=(
                        "Separate Return on Equity (which borrowing can boost) from pre-tax/after-tax Return on Invested Capital "
                        "(ROIC), and see how high margins OR fast Asset Turnover both create strong returns."
                    ),
                    query="invested capital roic roe return on equity return on invested capital margin asset turnover",
                    widget="PredictCheckCard",
                    experiment="Compute pre-tax ROIC = Operating Income / Invested Capital when Operating Income is $75M and Invested Capital is $300M.",
                    takeaway="ROE measures return to shareholders (pushed up by borrowing), whereas ROIC measures how hard ALL capital from lenders and owners works together.",
                    source="transcript",
                    everyday_hook="A fancy steakhouse earns big profit per plate with slow tables; a taco truck earns slim profit per taco at lightning speed—both earn huge returns on each dollar put in.",
                    remember_line="roic strips out debt tricks to grade how hard business capital truly works",
                    introduces_terms=(
                        TermDefinition(
                            term="invested capital",
                            plain_definition="all operating money put into the business by both lenders and owners (Debt + Book Equity - Cash), used to measure core return on capital (ROIC) alongside shareholder Return on Equity (ROE) and Asset Turnover",
                            aliases=("roe", "roic", "return on equity", "return on invested capital", "asset turnover"),
                        ),
                    ),
                    prerequisite_step_ids=(
                        "acc-03-income-statement--s3",
                        "acc-04-balance-sheet--s2",
                        "acc-07-fixing-accounting--s2",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-08-s3",
                        kind="predict_numeric",
                        prompt="A company earns $75M Operating Income (EBIT) on $300M of Invested Capital (Debt + Book Equity - Cash). What is its pre-tax ROIC (in %)?",
                        expected_answer_summary="25% ($75M / $300M = 25%).",
                    ),
                    concept_tags=("roe_roic_ratios", "operating_vs_financing"),
                ),
                _step(
                    "Capstone: Read Netflix's Full Three Filings Yourself",
                    objective=(
                        "Flip freely across Netflix's Income Statement, Balance Sheet, and Cash Flow Statement and explain in plain words "
                        "how profitable streaming, prepaid subscriptions, and heavy content investing fit together."
                    ),
                    query="real company filing capstone income balance sheet cash flow netflix deferred revenue",
                    widget="FinancialStatementViewer",
                    experiment="Open all three Netflix tabs together, inspect Revenues, Debt, and Cash Burn, then click Deferred Revenue on the Balance Sheet.",
                    takeaway="Put all three filings in front of you and tell the business story: where sales come from, how capital works, whether cash lags profit, and how the firm stays funded.",
                    everyday_hook="You started with zero finance words. Now open a real company's three filings and explain what the business is actually doing.",
                    remember_line="numbers tell a human story once you connect income, balance sheet, and cash",
                    prerequisite_step_ids=(
                        "acc-06-how-statements-connect--s2",
                        "acc-08-ratios-and-real-filings--s1",
                        "acc-08-ratios-and-real-filings--s2",
                        "acc-08-ratios-and-real-filings--s3",
                    ),
                    check_spec=StepCheckSpec(
                        check_id="chk-acc-08-s4",
                        kind="statement_spot",
                        prompt="Inspect Netflix's three filings together and click Deferred Revenue on the Balance Sheet ($924.7M of cash paid up front by subscribers).",
                        expected_answer_summary="Subscriber prepayments create a $924,745K Deferred Revenue liability until monthly streaming is delivered.",
                    ),
                    concept_tags=(
                        "roe_roic_ratios",
                        "liquidity_solvency_ratios",
                        "three_statement_linkages",
                        "revenue_recognition",
                    ),
                ),
            ),
            exam=_exam(
                4,
                sessions=("6",),
                topics=(
                    "Liquidity ratios: Current Ratio and Quick Ratio",
                    "Solvency and Interest Coverage",
                    "ROE vs. ROIC and Margin vs. Asset Turnover",
                    "Synthesizing all three real filings together",
                ),
            ),
        ),
    ),
)

# STAT-102 statistics (Course 2): Slides and lecture transcripts; post-class tests with solutions for 1-6 and 2A-6B.
_STATISTICS = _course(
    "statistics",
    "STAT-102",
    order=2,
    prerequisite="accounting",
    track="foundations",
    title="Statistics",
    short_title="Statistics",
    level="Introductory",
    hours="3 hrs",
    tagline="Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome=(
        "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of "
        "outcomes."
    ),
    lessons=(
        _lesson(
            "stat-01-data-and-sampling",
            "Data, Samples & Bias in Financial Markets",
            summary=(
                "Statistics turns raw, noisy data into information you can act on, but almost every data set in "
                "finance is a sample rather than the whole population. This lesson shows how samples are drawn, how "
                "bias creeps in through survivorship and selection, and how time-series data differ from "
                "cross-sectional data."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Population vs. Sample",
                    objective=(
                        "Distinguish a population, the universe of everything you want to study, from a sample, the "
                        "subset of data you actually collect, and explain why practicality, cost and time make "
                        "sampling the rule."
                    ),
                    query="population sample sampling statistics estimate population parameters random sample",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how a representative sample supports conclusions about a population, and see how a biased sample breaks that link."
                    ),
                    takeaway=(
                        "A sample supports conclusions about a population only if it is representative, and even an "
                        "unbiased sample carries sampling noise that shrinks as the sample size grows."
                    ),
                ),
                _step(
                    "Survivorship & Selection Bias",
                    objective=(
                        "Identify the sampling biases that distort financial studies, from exclusion and "
                        "self-selection to survivorship bias in databases that keep only the funds and companies "
                        "that survived."
                    ),
                    query="survivorship bias selection bias sampling bias hedge funds mutual funds database",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare Survivors Only against All Funds at the Start to see how dropping failed funds distorts measured performance."
                    ),
                    takeaway=(
                        "Starting a study with the funds or companies still around today and working backwards drops "
                        "the failures, so survivorship bias inflates measured performance unless the sample includes "
                        "everyone alive at the start."
                    ),
                ),
                _step(
                    "Cross-Sectional vs. Time-Series Data",
                    objective=(
                        "Distinguish time-series data, one subject observed over time, from cross-sectional data, "
                        "many subjects observed at one point in time, and recognize which kind a financial question "
                        "needs."
                    ),
                    query="time series versus cross section data observe over time across subjects point in time",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the Populations and Sample slide to contrast time-series returns over decades with a cross-sectional snapshot of companies."
                    ),
                    takeaway=(
                        "Time-series data follow one variable through time, such as a stock's annual returns, while "
                        "cross-sectional data compare many subjects at a point in time, such as PE ratios across "
                        "companies, and both are usually samples."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1",),
                topics=(
                    "Data and information",
                    "Population versus sample",
                    "Sampling bias and survivorship",
                    "Time series and cross sectional data",
                ),
            ),
        ),
        _lesson(
            "stat-02-descriptive-statistics",
            "Averages, Spread & What Typical Really Means",
            summary=(
                "A single number can summarize a whole data set, but only if you pick the right one. This lesson "
                "compares the mean and median when data are skewed, measures spread with the variance and standard "
                "deviation, shows why average returns overstate compounded growth, and deals with outliers."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Mean vs. Median in Skewed Markets",
                    objective=(
                        "Compare the mean and the median as measures of a typical value, and explain why skewness "
                        "pulls the mean toward the long tail, as with the 11.64% average and 14.22% median annual "
                        "return on US stocks."
                    ),
                    query="mean median central tendency skewed outliers stocks median return",
                    widget="DistributionChart",
                    experiment=(
                        "Drag skewness left and then right to watch how the mean and median trade places in skewed market returns."
                    ),
                    takeaway=(
                        "When outliers sit mostly on one side, the mean is pulled toward them and the median may "
                        "better describe a typical value, so negatively skewed stock returns have a median above "
                        "their mean."
                    ),
                ),
                _step(
                    "Variance & Standard Deviation",
                    objective=(
                        "Calculate the variance as the sum of squared deviations from the mean divided by n minus one "
                        "for a sample, take its square root for the standard deviation, and turn that into a standard "
                        "error."
                    ),
                    query="variance standard deviation squared differences mean standard error confidence",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect squared deviations and sample size to see how standard deviation measures spread while standard error shrinks with more years."
                    ),
                    takeaway=(
                        "The standard deviation measures how widely observations spread around the mean, while the "
                        "standard error of the sample mean, the standard deviation over the square root of the "
                        "sample size, shrinks as the sample grows."
                    ),
                ),
                _step(
                    "Arithmetic vs. Geometric Returns",
                    objective=(
                        "Explain why the arithmetic average of annual returns overstates the rate an investor "
                        "actually compounds when returns are volatile, using the 11.64% average and 19.49% standard "
                        "deviation of US stocks."
                    ),
                    query="average annual returns stocks T.Bills T.Bonds 1928 2020 standard deviation",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare an arithmetic stock return with a lower geometric rate over ten years to see how volatility drags compounded wealth."
                    ),
                    takeaway=(
                        "Volatility drags compounded growth below the simple average, by roughly half the variance, "
                        "so an 11.64% average return with a 19.49% standard deviation compounds at only about 9.7% a "
                        "year."
                    ),
                ),
                _step(
                    "Outliers & Robust Summary Stats",
                    objective=(
                        "Judge when outliers make an average misleading, using PE ratios across US companies in "
                        "January 2021, and choose robust summaries such as the median, percentiles and the "
                        "interquartile range."
                    ),
                    query="PE ratios average median outliers maximum percentiles cross sectional",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Pick whether the mean or median PE ratio better represents a typical US company before checking how outliers skew averages."
                    ),
                    takeaway=(
                        "A handful of extreme values can drag the average far from the typical observation, so for "
                        "skewed data with outliers the median, percentiles and interquartile range give a more honest "
                        "summary."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2",),
                topics=(
                    "Mean and median",
                    "Standard deviation and standard error",
                    "Average and compounded returns",
                    "Outliers and percentiles",
                ),
            ),
        ),
        _lesson(
            "stat-03-distributions-and-tails",
            "Distributions, Skewness & Fat Tails",
            summary=(
                "A distribution shows every value a variable can take and how likely each one is. This lesson covers "
                "the normal bell curve and its rules of thumb, how bounded data create skewness, why stock returns "
                "have fatter tails than the normal allows, and how to read a histogram of real returns."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "The Normal Bell Curve",
                    objective=(
                        "Describe the normal distribution, symmetric with no skew and a kurtosis of three, and use its "
                        "standard deviation to say that about two thirds of outcomes fall within one standard "
                        "deviation of the mean."
                    ),
                    query="normal distribution symmetric standard deviation probabilities kurtosis three",
                    widget="DistributionChart",
                    experiment=(
                        "Set US stock mean and spread symmetrically to inspect the normal bell curve and its one-standard-deviation range."
                    ),
                    takeaway=(
                        "A normal distribution is fully described by its mean and standard deviation, with roughly two "
                        "thirds of outcomes within one standard deviation and 95% within two, which is why finance "
                        "leans on it so heavily."
                    ),
                ),
                _step(
                    "Skewness & Asymmetric Payoffs",
                    objective=(
                        "Explain how a lower bound with no upper bound, such as a stock price that cannot fall below "
                        "zero, creates positive skewness, and contrast that lognormal shape with negatively skewed "
                        "data."
                    ),
                    query="bounded data lower bound upper bound asymmetry positive skew stock prices",
                    widget="DistributionChart",
                    experiment=(
                        "Drag skewness right for stock prices and left for annual returns to see how asymmetric tails pull mean from median."
                    ),
                    takeaway=(
                        "Data bounded on one side and unbounded on the other are almost always skewed, so stock prices "
                        "are positively skewed, closer to lognormal, with the mean pulled above the median by the long "
                        "right tail."
                    ),
                ),
                _step(
                    "Fat Tails & Market Crashes",
                    objective=(
                        "Explain fat tails, measured by kurtosis rather than variance, and why daily and "
                        "individual-stock returns deliver moves of four, five or six standard deviations that a normal "
                        "distribution says should almost never happen."
                    ),
                    query="fat tails daily returns S&P 500 normal distribution extreme outcomes standard deviations",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare S&P 500 Annual and Daily Returns to see why short-term fat tails break normality tests far more often."
                    ),
                    takeaway=(
                        "Kurtosis measures how often extreme values occur, and because short-term and individual-stock "
                        "returns have fat tails, a risk system built on the normal distribution will be blindsided by "
                        "crashes it treats as nearly impossible."
                    ),
                ),
                _step(
                    "Reading Financial Histograms",
                    objective=(
                        "Read a histogram of annual stock returns, from its bins and counts to the shape of its tails, "
                        "and connect it to normality tests that accept or reject the normal distribution."
                    ),
                    query="histogram annual returns Apple distribution testing normality",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect Apple's annual return histogram and normality tests to see why individual stock swings rarely fit a normal bell curve."
                    ),
                    takeaway=(
                        "A histogram turns raw returns into a picture of their distribution, and Apple's annual "
                        "returns, from years down 50% to 70% to years up over 200%, fit a normal distribution far "
                        "worse than the S&P 500's."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("3",),
                topics=(
                    "Normal distribution",
                    "Skewness and bounded data",
                    "Kurtosis and fat tails",
                    "Histograms and normality tests",
                ),
            ),
        ),
        _lesson(
            "stat-04-correlation-and-regression",
            "Covariance, Correlation & Linear Regression",
            summary=(
                "Finance keeps asking how two variables move together, such as a stock and the market or earnings "
                "yields and interest rates. This lesson measures co-movement with covariance and correlation, fits a "
                "best-fit line by ordinary least squares, and flags the traps that make regressions look better than "
                "they are."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Co-Movement & Diversification",
                    objective=(
                        "Explain how covariance and correlation capture whether two variables move together, "
                        "inversely or not at all, and why the risk that matters to a diversified investor is how an "
                        "investment moves with the market."
                    ),
                    query=(
                        "co-movement move together market portfolio diversified investor risk covariance correlation"
                    ),
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how co-movement between investments governs portfolio risk, and spot why relying blindly on past correlations can mislead you."
                    ),
                    takeaway=(
                        "Co-movement, measured by covariance and correlation, determines how much risk an investment "
                        "adds to a diversified portfolio, which is why the CAPM measures risk by how a stock moves "
                        "with the market."
                    ),
                ),
                _step(
                    "Correlation Coefficient & R-Squared",
                    objective=(
                        "Calculate the correlation coefficient by standardizing the covariance to a value between "
                        "minus one and plus one, and square it to get R squared, the share of the variation a "
                        "regression explains."
                    ),
                    query="correlation coefficient covariance R squared Disney S&P 500 bounded",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect covariance and standard deviations in Disney's market regression to see how correlation standardizes co-movement and yields R-squared."
                    ),
                    takeaway=(
                        "Covariance tells you only the direction of co-movement, the correlation standardizes it "
                        "between minus one and plus one, and R squared, the squared correlation, measures how well the "
                        "best-fit line explains the data."
                    ),
                ),
                _step(
                    "Ordinary Least Squares Slope & Intercept",
                    objective=(
                        "Interpret the intercept and slope of an ordinary least squares regression, the line that "
                        "minimizes the squared distances of the points from it, and use them to predict one variable "
                        "from another."
                    ),
                    query="regression slope intercept earnings yield T.Bond rate predicted value",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across T-Bond rates and regression slopes to see how predicted earnings yields shift relative to the actual market yield."
                    ),
                    takeaway=(
                        "The intercept is the predicted value when the independent variable is zero and the slope is "
                        "the change per unit, so the regression predicted a 4.52% earnings yield at a 2% T.Bond rate "
                        "against an actual 3.68%."
                    ),
                ),
                _step(
                    "Regression Pitfalls & Spurious Fits",
                    objective=(
                        "Recognize the traps in correlations and regressions, including spurious correlations driven "
                        "by a third variable, mistaking correlation for causation, and assuming past relationships "
                        "will hold in the future."
                    ),
                    query="correlation causation spurious third variable past future data mining",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide whether the correlation between organic food and wealth proves causation before checking the hidden direction of the link."
                    ),
                    takeaway=(
                        "Correlation is not causation: two variables can move together because a third variable drives "
                        "both, causation can run the other way, and correlations estimated from past data may not hold "
                        "in the future."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4",),
                topics=(
                    "Covariance and correlation",
                    "R squared",
                    "Regression slope and intercept",
                    "Correlation versus causation",
                ),
            ),
        ),
        _lesson(
            "stat-05-probability-expected-value",
            "Probability, Expected Value & Decision Trees",
            summary=(
                "Probabilities measure how likely an outcome is when you cannot predict it with certainty. This lesson "
                "combines probabilities across independent and dependent events, weighs outcomes into an expected "
                "value, and uses scenarios and decision trees to value choices whose payoffs depend on what happens."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Discrete & Conditional Probabilities",
                    objective=(
                        "Calculate cumulative and conditional probabilities from up and down days on the S&P 500, and "
                        "test whether its 55.69% share of up days is statistically significant or just the noise of a "
                        "50:50 coin toss."
                    ),
                    query="conditional probability cumulative probability up days down days S&P 500",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Trace how daily S&P 500 odds combine across independent days, and spot why multiplying dependent events breaks probability math."
                    ),
                    takeaway=(
                        "Probabilities multiply only across independent events, while a conditional probability is the "
                        "chance of an outcome given a prior event, just as a p value is the chance of a result this "
                        "extreme if up and down days were really 50:50."
                    ),
                ),
                _step(
                    "Expected Value vs. Realized Outcomes",
                    objective=(
                        "Calculate an expected value by weighting each outcome by its probability, and explain why the "
                        "outcome you actually realize will usually differ from that expected value."
                    ),
                    query="expected value scenario probabilities easyJet Brexit value per share",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect probability weights across easyJet's Brexit scenarios to see why expected value can differ from every realized outcome."
                    ),
                    takeaway=(
                        "An expected value weights every outcome by its probability, so it is the right number for "
                        "decisions under uncertainty, but any single realized outcome can land far from it."
                    ),
                ),
                _step(
                    "Risk-Adjusted Payoff Scenarios",
                    objective=(
                        "Compare best-case and worst-case analysis with probability-weighted plausible scenarios, and "
                        "see how the spread and skew of possible payoffs, not just their expected value, describe an "
                        "investment's risk."
                    ),
                    query="scenario analysis best case worst case plausible scenarios probabilities expected value",
                    widget="DistributionChart",
                    experiment=(
                        "Widen spread and pull skewness left around easyJet's expected value to see how downside scenarios reshape the payoff risk."
                    ),
                    takeaway=(
                        "Best-case and worst-case analyses rarely help a decision, while plausible scenarios with "
                        "probabilities that cover all outcomes yield both an expected value and a picture of how "
                        "widely payoffs can spread."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5B",),
                topics=(
                    "Conditional and cumulative probabilities",
                    "Expected value",
                    "Decision trees",
                    "Scenario analysis",
                ),
            ),
        ),
        _lesson(
            "stat-06-simulation-and-uncertainty",
            "Monte Carlo Simulation & Living With Uncertainty",
            summary=(
                "Most valuations rest on single best guesses, yet every input is uncertain. This lesson replaces "
                "point estimates with probability distributions, picks distributions for the few inputs that matter "
                "most, reads the distribution of simulated values, and warns against mistaking a precise-looking "
                "number for certainty."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Point Estimates vs. Ranges",
                    objective=(
                        "Explain why a valuation built on point estimates, such as 12% revenue growth and an 8% "
                        "margin, hides the range of possible outcomes, and how a Monte Carlo simulation replaces each "
                        "estimate with a distribution."
                    ),
                    query="point estimates distributions simulation expected value valuation uncertain",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how replacing fixed growth and margin guesses with distributions produces a range of values instead of false certainty."
                    ),
                    takeaway=(
                        "Every input in a valuation is really a distribution around an expected value, so a simulation "
                        "that draws from those distributions thousands of times shows the range of possible values, "
                        "not just the point estimate."
                    ),
                ),
                _step(
                    "Picking Input Distributions",
                    objective=(
                        "Choose which inputs deserve distributions, those with the biggest effect on the output and "
                        "the most uncertainty, and fit each one by asking whether it is discrete or continuous, "
                        "symmetric or skewed, and fat or thin tailed."
                    ),
                    query=(
                        "log normal triangular distribution upside surprises right skewed asymmetric fat thin tailed"
                    ),
                    widget="DistributionChart",
                    experiment=(
                        "Adjust skewness right and widen spread on Apple's revenue growth to see how upside uncertainty shapes a lognormal distribution."
                    ),
                    takeaway=(
                        "Simulate only the few inputs that matter most and are most uncertain, and fit each "
                        "distribution to the uncertainty, as with a right-skewed lognormal for Apple's revenue growth "
                        "and a capped triangular distribution for its margins."
                    ),
                ),
                _step(
                    "Interpreting Simulation Output",
                    objective=(
                        "Read the output of a simulation, the median and percentiles of the value distribution, and "
                        "compare it with the market price to judge how likely an investment is to be undervalued."
                    ),
                    query="Apple Monte Carlo simulations value per share median decile undervalued",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across Apple's revenue growth and operating margin to compare how wide value swings look against the market price."
                    ),
                    takeaway=(
                        "A simulated distribution of values, with Apple's median near $123 and its $93 price at about "
                        "the 7th percentile, shows how likely a stock is to be undervalued and replaces many what-if "
                        "and scenario analyses."
                    ),
                ),
                _step(
                    "Avoiding False Precision",
                    objective=(
                        "Recognize false precision, a single precise-looking value that hides wide uncertainty, and "
                        "explain why reporting a range of values makes a valuation more honest without making it less "
                        "useful."
                    ),
                    query="point estimate base case Apple value range percentiles uncertainty simulation",
                    widget="LectureVideoCard",
                    experiment=(
                        "Watch Damodaran walk through his Apple simulation and note why showing a value range beats hiding behind false precision."
                    ),
                    takeaway=(
                        "A precise-looking point estimate is still one draw from a wide distribution, so showing the "
                        "range of values, such as $99 to $157 for Apple, faces uncertainty honestly instead of hiding "
                        "it behind false precision."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6", "6B"),
                topics=(
                    "Point estimates versus distributions",
                    "Choosing input variables and distributions",
                    "Reading simulation output",
                    "Decision trees and scenario analysis",
                ),
            ),
        ),
    ),
)

# FIN-103 foundations-of-finance (Course 3): Slides and lecture transcripts; post-class tests with solutions for 2-12.
_FOUNDATIONS_OF_FINANCE = _course(
    "foundations-of-finance",
    "FIN-103",
    order=3,
    prerequisite="statistics",
    track="foundations",
    title="Foundations of Finance",
    short_title="Foundations",
    level="Introductory",
    hours="3 hrs",
    tagline="Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome=(
        "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and "
        "foreign cash flows consistently."
    ),
    lessons=(
        _lesson(
            "fin-01-first-steps-business-structure",
            "First Steps in Finance & Business Decisions",
            summary=(
                "Finance sees every business as the investments it has already made and the ones it is expected to "
                "make, funded in only two ways, with debt or with equity. This lesson builds that financial balance "
                "sheet, follows earnings down to the cash flow left for the owners, and compares the claim of a sole "
                "owner with that of a public stockholder."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "The Financial Balance Sheet View",
                    objective=(
                        "Describe a business through its financial balance sheet, with assets in place and growth "
                        "assets on one side and debt and equity on the other, and explain what drives the value of "
                        "each."
                    ),
                    query="financial balance sheet assets in place growth assets debt equity",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how existing projects and future excess returns build firm value, and spot why low-return growth destroys value."
                    ),
                    takeaway=(
                        "Assets in place are worth what past investments will generate in the future, growth assets "
                        "are worth the excess returns on investments still to come, and both are funded in only two "
                        "ways, with debt or with equity."
                    ),
                ),
                _step(
                    "Investment, Financing & Dividend Decisions",
                    objective=(
                        "Trace how a company's investment, financing and dividend decisions turn its accounting "
                        "earnings into the residual cash flow left for its owners, the cash flow after taxes, "
                        "reinvestment and debt payments."
                    ),
                    query=(
                        "earnings cash flows non-cash expenses capital expenses working capital debt payments residual"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Follow Net income through depreciation, investment spending, and debt repayments to see the residual cash flow left for owners."
                    ),
                    takeaway=(
                        "Earnings become cash flow once you add back non-cash expenses and subtract capital expenses "
                        "and working capital needs, and what remains after debt payments is the residual cash flow "
                        "that managers can pay out as dividends or hold back."
                    ),
                ),
                _step(
                    "Sole Proprietorship vs. Corporation",
                    objective=(
                        "Compare the sole owner of a private business, who claims the residual cash flow directly, "
                        "with a stockholder in a publicly traded company, whose dividends are set by managers and "
                        "whose price is set by diversified marginal investors."
                    ),
                    query=(
                        "sole owner residual claim publicly traded company managers dividends marginal investor "
                        "diversified"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare a Sole Owner and a Public Stockholder on cash received and who sets the price of their ownership stake."
                    ),
                    takeaway=(
                        "A sole owner keeps whatever cash flow is left after lenders and reinvestment needs are met, "
                        "while a public stockholder receives the dividends managers decide to pay, a smoothed version "
                        "of that residual cash flow that can be more or less than it."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2", "3"),
                topics=(
                    "Financial balance sheet",
                    "Assets in place and growth assets",
                    "Debt and equity",
                    "Earnings versus cash flows",
                    "Residual cash flows and dividends",
                ),
            ),
        ),
        _lesson(
            "fin-02-understanding-measuring-risk",
            "What Is Risk? Diversification & Risk Models",
            summary=(
                "Risk in finance is two-sided, the chance of good outcomes as well as bad ones, and because investors "
                "are risk averse they demand a premium for bearing it. This lesson shows why diversification removes "
                "firm-specific risk but not market risk, how the CAPM turns market risk into an expected return, and "
                "how lenders price the risk of default."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Risk as Danger + Opportunity",
                    objective=(
                        "Explain why risk in investing is two-sided, a source of both danger and opportunity, and why "
                        "risk-averse investors take risk only when they expect to be rewarded for it."
                    ),
                    query="risk danger hazard positive negative good bad outcomes Knight uncertainty",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how financial risk combines danger with opportunity, and spot why avoiding every uncertain bet also forfeits growth."
                    ),
                    takeaway=(
                        "Great businesses grow by seeking out the right risks rather than avoiding risk, and because "
                        "investors are risk averse, they pay less for an uncertain cash flow than for a guaranteed one "
                        "and demand a risk premium as their reward."
                    ),
                ),
                _step(
                    "Firm-Specific vs. Market Risk",
                    objective=(
                        "Distinguish firm-specific risk, which diversification averages away, from market risk, which "
                        "it cannot remove, and show with two stocks why a portfolio can be less volatile than either "
                        "one."
                    ),
                    query="firm specific risk market risk diversification marginal investor diversified",
                    widget="DistributionChart",
                    experiment=(
                        "Lower spread from a single stock to a two-stock mix to watch diversification trim firm-specific swings while market risk stays."
                    ),
                    takeaway=(
                        "Firm-specific surprises cancel out in a diversified portfolio, so a 50/50 mix of two stocks "
                        "with standard deviations of 10% and 15% has only 9.81%, but market risk remains, and it is "
                        "the only risk a diversified marginal investor is rewarded for."
                    ),
                ),
                _step(
                    "CAPM & Expected Return Intuition",
                    objective=(
                        "Estimate an expected return with the CAPM, the risk-free rate plus beta times the equity risk "
                        "premium, where beta measures the risk an asset adds to the market portfolio."
                    ),
                    query="capital asset pricing model beta market portfolio risk added expected return",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Hold Debt to equity, D/E at 0% and slide Unlevered beta higher to see how CAPM expected return responds linearly."
                    ),
                    takeaway=(
                        "In the CAPM, investors hold the market portfolio, so an asset's risk is what it adds to that "
                        "portfolio, measured by beta, and its expected return rises in a straight line with beta, by "
                        "one equity risk premium per unit of beta."
                    ),
                ),
                _step(
                    "Measuring Default Risk",
                    objective=(
                        "Measure default risk, the chance that a borrower fails to make its promised payments, through "
                        "bond ratings and the default spread that lenders add to the risk-free rate."
                    ),
                    query="default risk default spread bond rating corporate bonds riskfree rate",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the Default Risk and Default Spreads slide to see how lower bond ratings widen spreads and cut bond prices."
                    ),
                    takeaway=(
                        "Lenders price default risk by adding a default spread to the risk-free rate, a spread that "
                        "widens as bond ratings fall, so a borrower's bonds lose value when it slips toward distress "
                        "even if market interest rates do not change."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5"),
                topics=(
                    "Risk aversion and the risk premium",
                    "Diversification and market risk",
                    "The marginal investor",
                    "CAPM and beta",
                    "Default risk and default spreads",
                ),
            ),
        ),
        _lesson(
            "fin-03-time-value-of-money",
            "Time Value of Money: Compounding & Discounting",
            summary=(
                "A dollar today is worth more than a dollar tomorrow, and the discount rate measures by how much. "
                "This lesson compounds and discounts single cash flows, values annuities and perpetuities, and "
                "converts stated interest rates into the effective annual rates you actually pay or earn."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Why a Dollar Today Beats a Dollar Tomorrow",
                    objective=(
                        "Explain the three reasons a dollar tomorrow is worth less than a dollar today, a preference "
                        "for current consumption, inflation and uncertainty, and how the discount rate captures all "
                        "three."
                    ),
                    query="dollar tomorrow worth less dollar today present consumption inflation uncertainty",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Stretch the horizon at an 8% rate to see how opportunity cost compounds a dollar today into far more tomorrow."
                    ),
                    takeaway=(
                        "A dollar tomorrow is worth less than a dollar today because people prefer current "
                        "consumption, inflation erodes the currency and future cash flows are uncertain, and the "
                        "discount rate, an opportunity cost, prices all three."
                    ),
                ),
                _step(
                    "Present Value & Future Value",
                    objective=(
                        "Calculate the present value of a single future cash flow, CF/(1 + r)^n, and its mirror image, "
                        "the future value CF × (1 + r)^n, and see how sharply both respond to the rate over long "
                        "horizons."
                    ),
                    query="present value future value simple cash flow discount rate compounding",
                    widget="ValuationCalculator",
                    preset="tvm_pv_fv",
                    experiment=(
                        "Slide Discount rate higher over ten Years for the same Cash flow to watch present value and future value diverge."
                    ),
                    takeaway=(
                        "Discounting and compounding are mirror images that move cash flows to the same point in time, "
                        "and over long horizons small changes in the rate move values a great deal, a power that "
                        "analysts consistently underestimate."
                    ),
                ),
                _step(
                    "Annuities & Perpetuities",
                    objective=(
                        "Value an annuity, a constant cash flow for a fixed number of periods, and a perpetuity that "
                        "lasts forever, and see why a growing perpetuity needs a growth rate below the discount rate."
                    ),
                    query="annuity perpetuity growing perpetuity constant cash flow present value",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Move the discount rate up and down on the five-year annuity timeline and compare its present value with a perpetuity."
                    ),
                    takeaway=(
                        "An annuity is worth the sum of its discounted cash flows, a perpetuity its cash flow divided "
                        "by the rate, and a growing perpetuity next year's cash flow divided by (r - g), which works "
                        "only while growth stays below the discount rate."
                    ),
                ),
                _step(
                    "Compounding Frequency & Effective Rates",
                    objective=(
                        "Convert a stated annual interest rate into an effective annual rate, (1 + r/m)^m - 1, for "
                        "semiannual, monthly, daily and continuous compounding."
                    ),
                    query="effective annual rate compounding frequency semiannual monthly daily continuous",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect compounding frequency in the effective rate formula to see how monthly and daily compounding lift a stated annual rate."
                    ),
                    takeaway=(
                        "The more often a stated rate compounds, the higher its effective annual rate, so 10% "
                        "compounded monthly is really 10.47%, and a money lender charging 1% a week is charging 52% a "
                        "year on paper but 67.77% in effect."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6", "7"),
                topics=(
                    "Present value and future value",
                    "Discount rate as opportunity cost",
                    "Annuities and perpetuities",
                    "Effective annual rates",
                ),
            ),
        ),
        _lesson(
            "fin-04-valuing-bonds-and-yields",
            "Valuing Bonds, Yields & Interest Rate Risk",
            summary=(
                "A bond is a contractual claim, a promise of fixed coupons and a face value at maturity, so its price "
                "is the present value of those promised cash flows. This lesson prices coupon bonds, solves for the "
                "yield to maturity, shows why longer and lower-coupon bonds swing more when rates move, and adds a "
                "default spread for credit risk."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Anatomy of a Bond",
                    objective=(
                        "Describe a bond as a contractual claim, fixed coupons over its life plus a face value at "
                        "maturity, in contrast with equity's residual claim on the cash flow left after debt payments "
                        "and reinvestment."
                    ),
                    query="contractual claim promised cash flow fixed rate coupon bond face value maturity",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Trace how promised coupons and face value become a bond's price through market rates, and spot the default trap."
                    ),
                    takeaway=(
                        "A conventional bond is an annuity of coupons plus a face value paid at maturity, so it is "
                        "valued as the present value of promised cash flows, unlike equity, which gets only the "
                        "residual cash flow left after debt payments and reinvestment."
                    ),
                ),
                _step(
                    "Pricing Coupon Bonds",
                    objective=(
                        "Price a coupon bond by discounting its coupons and face value at the market interest rate, "
                        "and explain why it trades above par whenever that rate is below its coupon rate."
                    ),
                    query="coupon bond price present value coupons face value market interest rate above par",
                    widget="ValuationCalculator",
                    preset="bond_valuation",
                    experiment=(
                        "Move Yield to maturity below and above the Coupon rate to watch when a bond trades above or below par."
                    ),
                    takeaway=(
                        "A bond's price is the present value of its coupons and face value, so a 3% coupon, 10-year "
                        "Treasury is worth $1,043.76, above par, when the market interest rate is 2.5%, and falls "
                        "below par once that rate rises above its coupon rate."
                    ),
                ),
                _step(
                    "Yield to Maturity & Price-Yield Sensitivity",
                    objective=(
                        "Solve for a bond's yield to maturity, the rate that makes the present value of its cash flows "
                        "equal its price, and explain why longer-maturity, lower-coupon bonds react more to rate "
                        "changes."
                    ),
                    query="yield to maturity bond price convexity longer maturity lower coupon sensitive",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across yields and maturities to see why bond prices move inversely to rates and swing harder for longer bonds."
                    ),
                    takeaway=(
                        "Bond prices move inversely to yields and asymmetrically, gaining 9.06% when rates fall a "
                        "point but losing only 8.18% when they rise one (convexity), and the longer the maturity and "
                        "the lower the coupon, the bigger the swing."
                    ),
                ),
                _step(
                    "Credit Spreads & Duration",
                    objective=(
                        "Price a corporate bond by discounting its promised cash flows at the risk-free rate plus a "
                        "default spread, and see why distant cash flows, which lengthen a bond's duration, lose the "
                        "most value when that rate rises."
                    ),
                    query="default spread bond rating price drops distress duration interest rate risk",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Raise the discount rate by a corporate default spread on the ten-year bond timeline to see which payment drops most."
                    ),
                    takeaway=(
                        "A default spread on top of the risk-free rate lowers a corporate bond's price, and the longer "
                        "its duration, the present-value-weighted average time to its cash flows, the more its price "
                        "falls when that rate rises."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("8", "9"),
                topics=(
                    "Bonds as contractual claims",
                    "Coupon bond pricing",
                    "Yield to maturity and convexity",
                    "Default spreads and duration",
                ),
            ),
        ),
        _lesson(
            "fin-05-equity-and-option-basics",
            "Equity Valuation & Option Thinking Basics",
            summary=(
                "Equity is a residual claim, so a stock is worth the present value of the cash flows expected to be "
                "left for its owners, discounted at the cost of equity. This lesson values a stable-growth stock with "
                "the dividend discount model, ties growth to intrinsic value, and shows how options, with their "
                "limited downside, explain why equity itself behaves like a call option."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Dividend Discount Intuition",
                    objective=(
                        "Value a stock as the present value of its expected dividends with the stable growth model, "
                        "next year's dividend divided by the cost of equity minus the growth rate, for Consolidated "
                        "Edison."
                    ),
                    query="stable growth dividend paying stock Consolidated Edison cost of equity value per share",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Raise the discount rate on Con Ed's growing dividend timeline to see how sensitive stable-growth equity value is to rates."
                    ),
                    takeaway=(
                        "A stable-growth stock is worth next year's dividend divided by the cost of equity minus the "
                        "growth rate, so Con Ed's $4.00 dividend growing 2% a year at an 8% cost of equity is worth "
                        "$68.00, slightly below its $70 price."
                    ),
                ),
                _step(
                    "Earnings Growth & Intrinsic Value",
                    objective=(
                        "Explain how expected growth in earnings and dividends drives intrinsic value, why growth "
                        "creates value only when it earns excess returns, and how to turn a nominal growth rate into a "
                        "real one."
                    ),
                    query="earnings dividends grow growth assets excess returns value real growth rate",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare nominal earnings growth against inflation-adjusted real growth over ten years to see how inflation shrinks true wealth creation."
                    ),
                    takeaway=(
                        "Growth adds to intrinsic value only when the investments behind it earn more than they cost, "
                        "and a company growing earnings 10% a year with 2% inflation is growing only about 7.8% a year "
                        "in real terms, (1.10/1.02) - 1."
                    ),
                ),
                _step(
                    "Calls, Puts & Asymmetric Upside",
                    objective=(
                        "Distinguish a call, the right to buy an asset at a fixed strike price, from a put, the right "
                        "to sell at one, and explain why their limited losses make both more valuable as the asset's "
                        "variance rises."
                    ),
                    query="call option put option strike price payoff limited losses unlimited profits variance",
                    widget="DistributionChart",
                    experiment=(
                        "Widen spread around a stock near its strike price to see why volatility increases call and put payoff potential."
                    ),
                    takeaway=(
                        "Options have limited downside, since the most a holder can lose is the price paid, and "
                        "potentially large upside, so unlike stocks and bonds they become more valuable as the "
                        "variance of the underlying asset increases."
                    ),
                ),
                _step(
                    "Equity as an Option",
                    objective=(
                        "Explain why equity, a residual claim that gets whatever is left after lenders are paid and "
                        "cannot lose more than was invested, has the payoff of a call option on the firm's assets with "
                        "the debt as its strike price."
                    ),
                    query="call option limited losses unlimited profits residual claim equity lenders liquidate",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide what equity holders collect in a liquidation before checking why limited liability gives equity a call-option payoff."
                    ),
                    takeaway=(
                        "Because lenders are paid first and stockholders can lose no more than they invested, equity "
                        "is worth the larger of the firm's value minus its debt or zero, the payoff of a call option, "
                        "so even a troubled firm's equity can have value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("10", "11"),
                topics=(
                    "Dividend discount model",
                    "Growth and intrinsic value",
                    "Call and put options",
                    "Determinants of option value",
                    "Equity as an option",
                ),
            ),
        ),
        _lesson(
            "fin-06-inflation-rates-currencies",
            "Inflation, Interest Rates & Global Currencies",
            summary=(
                "We earn nominal returns but get to keep real ones, so inflation sits inside every interest rate and "
                "every exchange rate. This lesson converts nominal returns and cash flows into real ones, splits an "
                "interest rate into a real rate and expected inflation, and keeps cash flows and discount rates in "
                "the same currency."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Nominal vs. Real Cash Flows",
                    objective=(
                        "Convert a nominal return or cash flow into real terms by dividing by one plus the inflation "
                        "rate, and explain why simply subtracting inflation is only an approximation."
                    ),
                    query="nominal return real return inflation converting nominal to real cash flows",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect nominal return and inflation in the exact real-return formula to see why simply subtracting inflation is only an approximation."
                    ),
                    takeaway=(
                        "We earn nominal returns but keep real ones, so a 15% return with 5% inflation is a 9.52% real "
                        "return, and a nominal cash flow t years away becomes a real one when divided by (1 + "
                        "inflation)^t."
                    ),
                ),
                _step(
                    "Fisher Equation & Purchasing Power",
                    objective=(
                        "Break a nominal interest rate into a real interest rate and expected inflation with the "
                        "Fisher equation, and measure how inflation erodes the purchasing power of money over time."
                    ),
                    query="Fisher equation nominal interest rate real interest rate expected inflation",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare a nominal rate with its real rate over twenty years to see how steady inflation quietly erodes purchasing power."
                    ),
                    takeaway=(
                        "The Fisher equation splits a nominal interest rate into a real rate and expected inflation, "
                        "so nominal rates rise with expected inflation, and money earning 8% with 2% inflation grows "
                        "its purchasing power by only about 5.9% a year."
                    ),
                ),
                _step(
                    "Exchange Rates & Currency Consistency",
                    objective=(
                        "Explain why interest rates differ across currencies mainly because of expected inflation, and "
                        "forecast exchange rates with interest rate parity and purchasing power parity so that cash "
                        "flows and discount rates stay in one currency."
                    ),
                    query=(
                        "currency consistency exchange rates expected inflation interest rate parity purchasing power "
                        "parity"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare US Dollar and Egyptian Pound rows on inflation, interest rates, and exchange rates to see currency consistency at work."
                    ),
                    takeaway=(
                        "Interest rates differ across currencies mainly because expected inflation differs, so a "
                        "2.27% dollar rate becomes 10.53% in Egyptian pounds, and a valuation stays consistent only if "
                        "its cash flows and discount rate are in the same currency."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("12",),
                topics=(
                    "Nominal and real returns",
                    "The Fisher equation",
                    "Interest rates across currencies",
                    "Exchange rate forecasts and parity",
                ),
            ),
        ),
    ),
)

# ---------------------------------------------------------------------------------------------------------------
# TRACK 02: Corporate Finance (Course 4)
# ---------------------------------------------------------------------------------------------------------------

# CF-201 corporate-finance (Course 4): Online slides plus transcripts of four offerings; post-class tests for 1-35.
_CORPORATE_FINANCE = _course(
    "corporate-finance",
    "CF-201",
    order=4,
    prerequisite="foundations-of-finance",
    track="corporate-finance",
    title="Corporate Finance",
    short_title="Corporate Finance",
    level="Core",
    hours="4 hrs",
    tagline=(
        "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one "
        "objective: maximizing the value of the business."
    ),
    outcome=(
        "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of "
        "capital, and decide how much cash a business should return to its owners."
    ),
    lessons=(
        _lesson(
            "cf-01-objective-function-governance",
            "The Objective Function & Corporate Governance",
            summary=(
                "Corporate finance starts with one question: what should a business be trying to do? Learn why it "
                "picks maximizing the value of the business as its single objective, why public companies narrow that "
                "to the stock price, and how managers, lenders, markets and society can each break the link."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Why Maximize Firm Value",
                    objective=(
                        "Explain why corporate finance gives every decision one objective, maximizing the value of the "
                        "business, and why publicly traded firms narrow it to maximizing the stock price."
                    ),
                    query="objective corporate finance maximize value business end game stock price",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how investment, financing, and dividend choices aim at firm value, and spot how mispriced stock can mislead managers."
                    ),
                    takeaway=(
                        "Corporate finance gives a firm one objective with many constraints, maximizing the value of "
                        "the business; publicly traded firms narrow it to the stock price because it is observable, "
                        "which works only if markets price the firm reasonably well."
                    ),
                ),
                _step(
                    "Managers vs. Stockholders Agency Costs",
                    objective=(
                        "Identify the ways managers can put their own interests ahead of stockholders, from boards "
                        "packed with insiders to greenmail, golden parachutes, poison pills and overpaying on "
                        "acquisitions."
                    ),
                    query="managerial interests stockholder interests greenmail golden parachutes board insiders",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare captured boards, greenmail, golden parachutes, poison pills, and overpriced deals to see who gains and who pays."
                    ),
                    takeaway=(
                        "When boards are packed with insiders, as Disney's 17-member board with 8 insiders was in "
                        "1997, managers can use greenmail, golden parachutes, poison pills and overpriced acquisitions "
                        "to protect themselves at stockholders' expense."
                    ),
                ),
                _step(
                    "Bondholders, Markets & Social Costs",
                    objective=(
                        "Describe how a manager who maximizes the stock price at any cost can hurt lenders, mislead "
                        "financial markets and create social costs, and why each conflict weakens the stock price as a "
                        "measure of value."
                    ),
                    query="bondholders minimize credit risk markets society social costs economic pie",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the conflicts of interest slide to see how chasing stock price can harm lenders, markets, and wider society."
                    ),
                    takeaway=(
                        "Maximizing the stock price serves the whole firm only if lenders are protected, markets get "
                        "honest and timely information, and the firm bears its own social costs; when managers rip off "
                        "bondholders, hide bad news or push costs onto society, the stock price stops tracking value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2", "3", "4"),
                topics=(
                    "maximizing firm value",
                    "stockholder and manager conflicts",
                    "lender conflicts",
                    "market information and social costs",
                ),
            ),
        ),
        _lesson(
            "cf-02-risk-free-rates-erp",
            "Risk-Free Rates & Equity Risk Premiums",
            summary=(
                "Every hurdle rate starts with a risk-free rate and a price for taking on risk. Learn what makes a "
                "rate truly risk-free, how to estimate the equity risk premium from history or from today's stock "
                "prices, how to add country risk, and how the pieces combine into a cost of equity."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "What Makes an Asset Truly Risk-Free",
                    objective=(
                        "Explain why a risk-free asset must have no default risk and no reinvestment risk, and why the "
                        "risk-free rate has to be in the same currency as the cash flows being discounted."
                    ),
                    query="riskfree rate no default risk no reinvestment risk government bond currency",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore why a truly risk-free rate excludes default and reinvestment risk, and spot why risky sovereign yields need adjustment."
                    ),
                    takeaway=(
                        "An investment is risk-free only when its actual return always equals its expected return, "
                        "which rules out default and reinvestment risk; a government bond yield qualifies only after "
                        "any sovereign default spread is removed, as in 4.30% minus 0.80% for the Chinese renminbi."
                    ),
                ),
                _step(
                    "Historical vs. Implied Equity Risk Premium",
                    objective=(
                        "Compare the survey, historical and implied approaches to estimating the equity risk premium, "
                        "and explain why a backward-looking historical average can be a poor guide to the premium "
                        "investors demand today."
                    ),
                    query="equity risk premium survey historical premium implied premium forward looking",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare historical and implied equity risk premiums on data sources, noise, and crisis responsiveness to judge which to trust."
                    ),
                    takeaway=(
                        "Surveys capture hopes rather than expectations, and historical premiums look backward, assume "
                        "mean reversion and carry huge standard errors, so a forward-looking implied premium backed "
                        "out of today's stock prices better reflects what investors demand now."
                    ),
                ),
                _step(
                    "Country Risk Premiums",
                    objective=(
                        "Calculate a country risk premium by scaling a country's sovereign default spread by how much "
                        "more volatile its equity market is than its government bonds."
                    ),
                    query="country risk premium default spread relative standard deviation equity government bond",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect sovereign default spread and relative equity volatility to see why emerging-market equity risk exceeds government bond default risk."
                    ),
                    takeaway=(
                        "A country risk premium starts with the sovereign default spread and scales it by the "
                        "volatility of the country's equities relative to its government bonds, because equity in a "
                        "risky country is riskier than the country's own debt."
                    ),
                ),
                _step(
                    "Building Expected Equity Return",
                    objective=(
                        "Combine a risk-free rate, a beta and an equity risk premium into a CAPM cost of equity, the "
                        "return that equity investors need to break even on a company's stock."
                    ),
                    query="cost of equity Disney Tata Motors riskfree rate beta equity risk premium",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Adjust Risk-free rate, Unlevered beta, and Equity risk premium to see how CAPM builds a firm's cost of equity."
                    ),
                    takeaway=(
                        "The CAPM cost of equity is the risk-free rate plus beta times the equity risk premium; for "
                        "Disney in November 2013 that was 2.75% + 1.0013 x 5.76% = 8.52%, the return its stockholders "
                        "needed to break even."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "6", "7", "8"),
                topics=(
                    "risk-free rate and currency",
                    "historical versus implied premiums",
                    "country risk premiums",
                    "CAPM cost of equity",
                ),
            ),
        ),
        _lesson(
            "cf-03-regression-bottom-up-betas",
            "Regression Betas vs. Bottom-Up Betas",
            summary=(
                "Beta measures how much risk an investment adds to a diversified portfolio. Read what a regression of "
                "a stock's returns against the market tells you, see why that beta is so noisy, and build a better "
                "bottom-up beta from the businesses a company is in and how much it borrows."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Reading a Market Regression Beta",
                    objective=(
                        "Read a regression of a stock's returns against a market index, treating the slope as the "
                        "beta, the intercept as a performance measure and the R-squared as the share of risk that "
                        "comes from the market."
                    ),
                    query="regression beta slope intercept Jensen alpha R squared Disney returns market index",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect Disney's market regression slide to read what its beta slope, intercept, and R-squared reveal about market risk."
                    ),
                    takeaway=(
                        "In a regression of stock returns on market returns the slope is the beta (1.25 for Disney), "
                        "the intercept compared with Rf(1 - b) gives Jensen's alpha, and the R-squared (73%) is the "
                        "share of risk that comes from the market rather than the firm."
                    ),
                ),
                _step(
                    "Why Regression Betas Are Noisy",
                    objective=(
                        "Use a beta's standard error to put 67% and 95% confidence ranges around a regression beta, "
                        "and explain why young or volatile companies have the noisiest beta estimates."
                    ),
                    query="standard error beta huge range true beta young company noisy LinkedIn",
                    widget="DistributionChart",
                    experiment=(
                        "Widen spread from Disney's tight beta error to LinkedIn's wide error to see how noisy single-company regression betas become."
                    ),
                    takeaway=(
                        "A regression beta is an estimate drawn from a distribution, not a fact: Disney's 1.25 with a "
                        "0.10 standard error could be anywhere from 1.05 to 1.45 at 95% confidence, and a young "
                        "company's standard error can be several times larger."
                    ),
                ),
                _step(
                    "Unlevering & Relevering Bottom-Up Betas",
                    objective=(
                        "Calculate a bottom-up beta by unlevering the median beta of comparable firms, removing the "
                        "effect of their cash, and relevering the business beta at the company's own debt to equity "
                        "ratio."
                    ),
                    query="unlever median regression beta gross debt equity ratio cash movie business relever",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect the unlevering formula to see how stripping out peer debt and cash isolates a pure business beta before relevering."
                    ),
                    takeaway=(
                        "A bottom-up beta averages the betas of many comparable firms, which shrinks the standard "
                        "error, strips out their leverage with unlevered beta = levered beta / (1 + (1 - t) D/E) and "
                        "their cash, then relevers at the firm's own debt to equity ratio."
                    ),
                ),
                _step(
                    "Operating Leverage & Beta Drivers",
                    objective=(
                        "Explain how the kind of product a firm sells, the share of its costs that are fixed and its "
                        "borrowing drive its beta, and measure operating leverage from changes in operating income and "
                        "revenues."
                    ),
                    query="operating leverage percentage change operating income revenues fixed costs beta Disney",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Raise Unlevered beta for fixed-cost operations and push Debt to equity, D/E higher to watch both types of leverage compound."
                    ),
                    takeaway=(
                        "Beta rises with discretionary, cyclical products, with fixed costs that magnify swings in "
                        "revenue (Delta lost 3% of its revenues and 45% of its operating profit), and with debt; "
                        "operating leverage can be proxied by the percent change in operating income over the percent "
                        "change in revenues."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("9", "10", "11", "12"),
                topics=(
                    "reading a beta regression",
                    "standard error of beta",
                    "unlevering and relevering betas",
                    "operating and financial leverage",
                ),
            ),
        ),
        _lesson(
            "cf-04-cost-of-debt-and-wacc",
            "Cost of Debt, Synthetic Ratings & WACC",
            summary=(
                "Borrowing has a cost too, and it depends on how likely the firm is to default. Estimate a synthetic "
                "rating from the interest coverage ratio, turn it into a pre-tax and after-tax cost of debt, weight "
                "debt and equity at market values into a cost of capital, and see how that cost shifts as the firm "
                "borrows more."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Synthetic Ratings from Interest Coverage",
                    objective=(
                        "Estimate a synthetic bond rating by computing the interest coverage ratio, operating income "
                        "divided by interest expense, and looking it up in a table of ratings and default spreads."
                    ),
                    query="interest coverage ratio synthetic rating Disney Vale Bookscape Tata Motors",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare synthetic and actual bond ratings across Disney, Vale, Tata Motors, and Bookscape to see where coverage ratios diverge."
                    ),
                    takeaway=(
                        "The interest coverage ratio maps to a synthetic rating and default spread; because it rests "
                        "on one ratio and one year of income, it can differ from actual ratings that weigh other "
                        "ratios, normalized earnings and country risk."
                    ),
                ),
                _step(
                    "Pre-Tax vs. After-Tax Cost of Debt",
                    objective=(
                        "Calculate a pre-tax cost of debt as the risk-free rate plus a default spread, then convert it "
                        "to an after-tax cost with the marginal tax rate because interest expenses are tax deductible."
                    ),
                    query="cost of debt riskfree rate default spread after-tax marginal tax rate tax deductible",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect risk-free rate, default spread, and marginal tax rate to see how tax deductibility lowers a firm's after-tax borrowing cost."
                    ),
                    takeaway=(
                        "The pre-tax cost of debt is the risk-free rate plus the default spread, plus a country spread "
                        "when the rating ignores country risk, and the after-tax cost multiplies it by one minus the "
                        "marginal tax rate, the rate on the last dollar of income."
                    ),
                ),
                _step(
                    "Market Value Weights & WACC",
                    objective=(
                        "Calculate a weighted average cost of capital by weighting the cost of equity and the "
                        "after-tax cost of debt by the market values, not the book values, of equity and debt."
                    ),
                    query=(
                        "Disney cost of capital market value weights divisional costs of capital after-tax cost of debt"
                    ),
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Adjust Equity beta, Pre-tax cost of debt, and Debt ratio, D/(D+E) to see how market-value weights shape WACC."
                    ),
                    takeaway=(
                        "The cost of capital weights each source of funding by its market value: Disney's 8.52% cost "
                        "of equity at 88.4% and its 2.4% after-tax cost of debt at 11.6% give 7.81%, and the weights "
                        "must always add up to 100%."
                    ),
                ),
                _step(
                    "WACC Sensitivity to Leverage",
                    objective=(
                        "Trace how a rising debt ratio pushes up the levered beta, the cost of equity and the cost of "
                        "debt together, and explain why the cost of capital first falls and then rises."
                    ),
                    query="debt ratio rises levered beta cost of equity cost of debt rating",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across rising debt ratios to see where rising equity risk and worse credit ratings stop WACC from falling."
                    ),
                    takeaway=(
                        "As debt rises the levered beta and cost of equity climb ever faster, from about 8% with no "
                        "debt to 38.69% at a 90% debt ratio for Disney, and the rating falls, so cheaper debt lowers "
                        "the cost of capital only up to a point."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("13", "14", "15", "16"),
                topics=(
                    "synthetic ratings and default spreads",
                    "after-tax cost of debt",
                    "market value weights",
                    "cost of capital and leverage",
                ),
            ),
        ),
        _lesson(
            "cf-05-investment-returns-npv-irr",
            "Measuring Investment Returns: NPV, IRR & Hurdle Rates",
            summary=(
                "A project earns its keep only if it returns more than its hurdle rate. Compare accounting returns "
                "with cash flow returns, learn which cash flows belong in the analysis, use NPV and IRR to decide, and "
                "count the side costs and benefits a project creates for the rest of the firm."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Accounting Return vs. Cash Flow Return",
                    objective=(
                        "Contrast a project's accounting return on capital, built on earnings and book capital, with "
                        "its cash flows, by converting operating income into the cash the project actually generates."
                    ),
                    query=(
                        "theme park accounting return on capital earnings cash flows depreciation capex working capital"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from after-tax operating income through depreciation, capital spending, and working capital to see why project cash flows lag earnings."
                    ),
                    takeaway=(
                        "Accounting returns divide earnings by book capital over an arbitrary period, while cash flows "
                        "add back depreciation and subtract capital expenditures and working capital investment, so "
                        "they track when cash actually comes in and goes out, which is what creates value."
                    ),
                ),
                _step(
                    "Incremental Cash Flows & Sunk Costs",
                    objective=(
                        "Identify a project's incremental cash flows by removing sunk costs that are already spent and "
                        "allocated costs that do not change with the decision."
                    ),
                    query="incremental cash flows sunk costs ignore allocated costs project",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Ignore sunk costs in the theme park project and slide the discount rate to see how later cash flows dominate."
                    ),
                    takeaway=(
                        "Only cash flows that change because of the decision count: ask what happens if you take the "
                        "project and what happens if you don't, and an item that is the same either way, like the half "
                        "billion already spent on the theme park, does not belong in the analysis."
                    ),
                ),
                _step(
                    "NPV vs. IRR Decision Rules",
                    objective=(
                        "Apply the NPV and IRR decision rules to a project and explain why they can rank projects "
                        "differently when the projects differ in scale or in what each rule assumes about "
                        "reinvestment."
                    ),
                    query="NPV IRR internal rate of return decision rule hurdle rate project",
                    widget="ValuationCalculator",
                    preset="npv_irr",
                    experiment=(
                        "Raise Discount rate (hurdle rate) toward IRR, then double Initial investment and Annual cash flow to see which metric scales."
                    ),
                    takeaway=(
                        "Accept a project when its NPV is positive or its IRR beats the hurdle rate; the rules agree "
                        "on a single project but can rank projects differently, because IRR ignores scale and assumes "
                        "reinvestment at the IRR while NPV assumes reinvestment at the hurdle rate."
                    ),
                ),
                _step(
                    "Side Costs, Synergies & Project Risk",
                    objective=(
                        "Decide when side costs, such as using excess capacity or cannibalizing existing sales, and "
                        "side benefits such as synergy belong in a project's incremental cash flows."
                    ),
                    query="side costs product cannibalization excess capacity side benefits synergy",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide whether using a plant's excess capacity is truly free for a new project before checking the incremental cash-flow logic."
                    ),
                    takeaway=(
                        "Excess capacity is not free if the firm will need it later, lost sales are cannibalization "
                        "only if competitors would not have taken them anyway, and synergies with existing businesses "
                        "are real cash flows to project and value, not afterthoughts."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("17", "18", "19", "20", "21"),
                topics=(
                    "accounting returns versus cash flows",
                    "incremental cash flows and sunk costs",
                    "NPV and IRR decision rules",
                    "side costs and synergies",
                ),
            ),
        ),
        _lesson(
            "cf-06-financing-tradeoff-optimal-mix",
            "The Financing Trade-Off & Optimal Capital Structure",
            summary=(
                "Debt saves taxes and keeps managers disciplined, but it also raises the risk of bankruptcy and "
                "creates conflicts with lenders. Weigh that trade-off, use the cost of capital approach to find the "
                "debt ratio that minimizes the cost of capital and maximizes firm value, and check it against peers."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Debt Tax Shield vs. Bankruptcy Distress",
                    objective=(
                        "Weigh the benefits of borrowing, tax savings and added discipline on managers, against its "
                        "costs, expected bankruptcy costs, conflicts with lenders and lost flexibility."
                    ),
                    query="tax benefit debt interest tax deductible expected bankruptcy costs distress trade off",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how debt tax shields and discipline boost firm value, and spot how volatile earnings make distress costs outweigh them."
                    ),
                    takeaway=(
                        "Debt's benefits are the interest tax deduction, worth more at higher marginal tax rates, and "
                        "the discipline it imposes on managers; its costs are expected bankruptcy costs, which rise "
                        "with earnings volatility, conflicts with lenders and lost financial flexibility."
                    ),
                ),
                _step(
                    "Cost of Capital Curve Across Debt Ratios",
                    objective=(
                        "Trace a firm's cost of capital across debt ratios from 0% to 90%, as cheaper after-tax debt "
                        "replaces equity while the costs of equity and debt both rise, and find where it bottoms out."
                    ),
                    query="Disney cost of capital schedule debt ratios minimized optimal debt ratio 40%",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Slide the debt ratio from 0% to 90% to find where WACC bottoms out before rising distress costs take over."
                    ),
                    takeaway=(
                        "At low debt ratios cheaper after-tax debt replaces costly equity and the cost of capital "
                        "falls, but past an inflection point, 40% for Disney, the rising costs of equity and debt push "
                        "it back up, and indirect bankruptcy costs make crossing that point even more dangerous."
                    ),
                ),
                _step(
                    "Minimizing WACC to Maximize Firm Value",
                    objective=(
                        "Explain why, with operating cash flows unchanged, the debt ratio that minimizes the cost of "
                        "capital is the one that maximizes firm value, and measure the value of debt's tax benefit."
                    ),
                    query="lower cost of capital higher firm value optimal debt ratio maximize value",
                    widget="ValuationCalculator",
                    preset="debt_tradeoff",
                    experiment=(
                        "Raise Debt with a positive Marginal tax rate, then zero out Marginal tax rate to see borrowing's tax benefit vanish."
                    ),
                    takeaway=(
                        "Firm value is the operating cash flows discounted at the cost of capital, so the debt ratio "
                        "with the lowest cost of capital gives the highest value; the tax benefit alone adds the "
                        "marginal tax rate times the debt, until expected distress costs catch up."
                    ),
                ),
                _step(
                    "Industry & Peer Comparisons",
                    objective=(
                        "Compare a firm's debt ratio with its industry average and with a regression of debt ratios on "
                        "tax rates, earnings volatility and cash flows across peers, as a check on the cost of capital "
                        "approach."
                    ),
                    query="compare debt ratio industry peers sector regression debt ratio comparable firms",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare a firm's debt ratio with its industry peers across taxes, earnings stability, and intangibles to judge its borrowing mix."
                    ),
                    takeaway=(
                        "The safest place for a firm is close to its industry average, adjusted for differences: "
                        "higher tax rates, lower insider ownership and more stable income justify more debt, more "
                        "intangible assets justify less, and a regression across peers puts numbers on those "
                        "adjustments."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("22", "23", "24", "25", "26"),
                topics=(
                    "benefits and costs of debt",
                    "cost of capital approach",
                    "optimal debt ratio and firm value",
                    "comparing debt ratios with peers",
                ),
            ),
        ),
        _lesson(
            "cf-07-designing-debt-moving-optimal",
            "Designing the Right Debt & Moving to Optimal",
            summary=(
                "Knowing how much to borrow is only half the job; you also have to choose what kind of debt and how "
                "fast to change. Match debt to the assets it funds in maturity, currency and fixed or floating rates, "
                "and decide whether to move to the optimal mix gradually or all at once."
            ),
            minutes=25,
            level="Advanced",
            steps=(
                _step(
                    "Matching Debt Cash Flows to Asset Cash Flows",
                    objective=(
                        "Explain why matching the cash flows on debt to the cash flows on the assets it finances "
                        "lowers default risk and increases the amount a firm can borrow."
                    ),
                    query="design debt match debt up to assets cash flows reduce default risk",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how matching debt payments to asset cash flows raises debt capacity, and spot how mismatched debt magnifies default risk."
                    ),
                    takeaway=(
                        "When debt payments move with the cash flows of the assets they fund, firm value and debt "
                        "value rise and fall together, lowering the chance that firm value drops below the debt, so "
                        "matched debt reduces default risk and raises debt capacity."
                    ),
                ),
                _step(
                    "Maturity, Currency & Fixed vs. Floating",
                    objective=(
                        "Choose a debt's maturity, currency and fixed or floating rate by asking how long the assets' "
                        "cash flows last, what currency they arrive in and how they respond to inflation."
                    ),
                    query="currency of debt cash flows fixed rate floating rate inflation pricing power maturity",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare maturity, currency, and fixed versus floating choices to match debt design to a firm's multi-currency asset cash flows."
                    ),
                    takeaway=(
                        "Long-lived assets call for long-duration debt, cash flows in several currencies call for debt "
                        "in the same mix (70% dollar cash flows suggests about 70% dollar debt), and floating-rate "
                        "debt suits firms whose cash flows rise with inflation."
                    ),
                ),
                _step(
                    "Gradual vs. Immediate Leverage Shifts",
                    objective=(
                        "Decide whether an underlevered or overlevered firm should move to its optimal debt ratio "
                        "quickly or gradually, and whether to get there by changing its projects or by recapitalizing."
                    ),
                    query="underlevered overlevered move optimal quickly gradually takeover target good projects",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Slide the debt ratio toward optimal WACC and consider when a firm should recapitalize fast versus shift gradually through projects."
                    ),
                    takeaway=(
                        "An overlevered firm under bankruptcy threat should cut debt quickly with equity-for-debt "
                        "swaps or asset sales, an underlevered takeover target should borrow and buy back stock "
                        "quickly, and otherwise firms with good projects can move gradually by funding them with debt."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("27", "28", "29", "30"),
                topics=(
                    "matching debt to assets",
                    "debt maturity and duration",
                    "currency and fixed versus floating rates",
                    "speed of moving to the optimal",
                ),
            ),
        ),
        _lesson(
            "cf-08-dividend-policy-returning-cash",
            "Dividend Policy, Buybacks & Returning Cash",
            summary=(
                "When a business cannot find projects that beat its hurdle rate, it should return the cash to its "
                "owners. Compare dividends with buybacks, measure how much a firm could have returned with free cash "
                "flow to equity, and judge whether stockholders should trust managers to hold on to cash."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Dividends vs. Stock Buybacks",
                    objective=(
                        "Compare dividends and stock buybacks as ways of returning cash, and explain why companies "
                        "have shifted toward buybacks when dividends are sticky and follow earnings."
                    ),
                    query="dividends sticky follow earnings buybacks flexible cash returned",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare dividends and stock buybacks on flexibility, taxes, and signaling to choose how to return a one-time cash windfall."
                    ),
                    takeaway=(
                        "Dividends are sticky and follow earnings, so firms set them at levels they can sustain, while "
                        "buybacks can be scaled up or down each year, which is why companies have shifted much of the "
                        "cash they return from dividends to buybacks."
                    ),
                ),
                _step(
                    "Free Cash Flow to Equity Capacity",
                    objective=(
                        "Measure how much cash a firm could have returned to stockholders by computing free cash flow "
                        "to equity, the cash left after reinvestment and net debt payments."
                    ),
                    query="free cash flow to equity net income depreciation capital expenditures working capital debt",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from net income through depreciation, reinvestment, and net debt to compare free cash flow to equity against actual payouts."
                    ),
                    takeaway=(
                        "Free cash flow to equity is net income plus depreciation, minus capital expenditures and the "
                        "change in non-cash working capital, plus new debt issued minus debt repaid: the cash a firm "
                        "could afford to return to its stockholders."
                    ),
                ),
                _step(
                    "Returning Cash vs. Reinvesting",
                    objective=(
                        "Connect the dividend decision to the investment decision by comparing a firm's return on "
                        "capital with its hurdle rate before deciding how much cash flow to reinvest or return."
                    ),
                    query="cash returned free cash flow to equity good projects bad projects trust management",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Raise Reinvestment rate at high and then low Return on capital to judge when reinvesting beats returning cash to owners."
                    ),
                    takeaway=(
                        "A firm whose projects earn more than its cost of capital creates value by reinvesting, while "
                        "a firm with poor projects should return the cash, because growth bought with returns below "
                        "the hurdle rate destroys value."
                    ),
                ),
                _step(
                    "Assessing Management's Cash Trust",
                    objective=(
                        "Explain why stockholders let some managers build up cash but demand it back from others, "
                        "based on the firm's record of project choices and its future investment opportunities."
                    ),
                    query="trust management cash balance Chrysler Microsoft pressure return cash stockholders",
                    widget="LectureVideoCard",
                    experiment=(
                        "Watch Damodaran contrast Microsoft and Chrysler to see why investors let some managers hold cash while demanding payouts from others."
                    ),
                    takeaway=(
                        "Stockholders trust managers with cash when the firm has a record of good projects, as "
                        "Microsoft had in 2001, and demand it back when they doubt the managers' choices, and that "
                        "trust can vanish quickly, as Microsoft found by 2003."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("31", "32", "33", "34", "35"),
                topics=(
                    "dividends versus buybacks",
                    "free cash flow to equity",
                    "returning versus reinvesting cash",
                    "trusting managers with cash",
                ),
            ),
        ),
    ),
)

# ---------------------------------------------------------------------------------------------------------------
# TRACK 03: Valuation & Investing (Courses 5-7)
# ---------------------------------------------------------------------------------------------------------------

# VAL-301 valuation (Course 5): Online slides plus transcripts of four offerings; post-class tests for 1-24 and 19A.
_VALUATION = _course(
    "valuation",
    "VAL-301",
    order=5,
    prerequisite="corporate-finance",
    track="valuation-investing",
    title="Valuation",
    short_title="Valuation",
    level="Core",
    hours="4 hrs",
    tagline=(
        "Value any business by turning its story into cash flows, growth and risk, then check the answer against how "
        "the market prices its peers."
    ),
    outcome=(
        "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and "
        "distress, and price a company against its peers with multiples."
    ),
    lessons=(
        _lesson(
            "val-01-intrinsic-value-narrative-numbers",
            "Intrinsic Value, Myths & Narrative to Numbers",
            summary=(
                "Valuation is not a search for one true number; it turns a story about a business into cash flows, "
                "growth and risk. Meet the three approaches to valuation, learn to convert a story into the drivers of "
                "value, and test whether that story is possible, plausible and probable."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Three Approaches to Valuation",
                    objective=(
                        "Distinguish intrinsic valuation, which values an asset from its cash flows and risk, from "
                        "relative valuation, which prices it against comparable assets, and from contingent claim "
                        "valuation, which uses option pricing models."
                    ),
                    query="approaches valuation intrinsic relative contingent claim option pricing models",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how intrinsic, relative, and option-based approaches value assets differently, and spot why their answers can diverge sharply."
                    ),
                    takeaway=(
                        "Intrinsic valuation discounts expected cash flows at a rate that reflects their risk, "
                        "relative valuation prices an asset off how the market prices similar assets, and contingent "
                        "claim valuation uses option pricing models for assets with option-like payoffs."
                    ),
                ),
                _step(
                    "Turning a Business Story Into Drivers",
                    objective=(
                        "Convert a business story into the drivers of value, from the size of the total market and the "
                        "company's market share to its revenues, operating margin, reinvestment and risk."
                    ),
                    query="Uber story urban car service total market market share revenues operating margin",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from Uber's total addressable market through share, margins, taxes, and reinvestment to see how narrative becomes cash flows."
                    ),
                    takeaway=(
                        "Every part of a story should show up as a number: calling Uber an urban car service sets the "
                        "size of its total market, its competitive edge sets its market share and margins, and its "
                        "business model sets how much it must reinvest and how risky it is."
                    ),
                ),
                _step(
                    "Possible, Plausible & Probable Checks",
                    objective=(
                        "Test a valuation story by asking whether it is possible, plausible and probable, and explain "
                        "why the bias every storyteller brings makes these checks necessary before the story becomes "
                        "numbers."
                    ),
                    query="plausible probable story valuation biased objective search true value precise",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the valuation misconceptions slide to see how bias creeps in and how possible, plausible, and probable checks restrain it."
                    ),
                    takeaway=(
                        "A possible story is not a fairy tale, a plausible one has been pulled off somewhere before, "
                        "and a probable one has evidence behind it; the Yankees winning 157 of 162 games is possible, "
                        "but neither plausible nor probable."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2", "3"),
                topics=(
                    "three approaches to valuation",
                    "turning stories into numbers",
                    "possible, plausible and probable",
                    "bias in valuation",
                ),
            ),
        ),
        _lesson(
            "val-02-discount-rates-country-risk",
            "Valuation Discount Rates & Operating Consistency",
            summary=(
                "A discount rate has to match the cash flows it discounts, in currency and in risk. Keep currencies "
                "and inflation consistent, measure a company's exposure to country risk from where it does business, "
                "and let the cost of capital change as the company matures."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Matching Cash Flow Currency to Discount Rate",
                    objective=(
                        "Convert a discount rate from one currency to another by adjusting for the difference in "
                        "expected inflation, so that the currency of the discount rate always matches the currency of "
                        "the cash flows."
                    ),
                    query="convert dollar cost of capital other currency inflation differential",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect the US risk-free rate and inflation differential to see how discount rates convert cleanly into a higher-inflation currency."
                    ),
                    takeaway=(
                        "Keep currencies consistent: discount Egyptian pound cash flows at a pound rate, roughly the "
                        "dollar rate plus the inflation differential (2% + 13.5% = 15.5%), because pairing "
                        "high-inflation cash flows with a low-inflation discount rate overstates value."
                    ),
                ),
                _step(
                    "Country Risk Exposure by Revenue",
                    objective=(
                        "Measure a company's exposure to country risk from where it does business, weighting country "
                        "risk premiums by its revenues or operations rather than by where it is incorporated."
                    ),
                    query="country risk exposure where company does business revenues weighted equity risk premium",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare Embraer's incorporation-based and revenue-based country risk to see why operating footprint matters more than headquarters."
                    ),
                    takeaway=(
                        "Country risk comes from where a company operates, not where it is incorporated, so the equity "
                        "risk premium should be a revenue- or operations-weighted average of the premiums of the "
                        "countries it does business in."
                    ),
                ),
                _step(
                    "Dynamic WACC as Firms Mature",
                    objective=(
                        "Explain why a company's cost of capital should move toward that of a mature company as it "
                        "grows up, with its beta moving toward one and its debt ratio and rating reaching sustainable "
                        "levels."
                    ),
                    query="cost of capital stable growth beta closer one debt ratio mature company",
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Lower Equity beta toward 1.0 and trim Pre-tax cost of debt to watch WACC normalize as a young firm matures."
                    ),
                    takeaway=(
                        "A stable company needs inputs a stable company can carry, so as the debt ratio and rating "
                        "normalize and beta drifts toward one, the cost of capital falls, as when one valuation moved "
                        "from 13.38% in high growth to 7.15% in stable growth."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5", "6"),
                topics=(
                    "currency consistency",
                    "inflation differentials",
                    "country risk exposure by revenues",
                    "cost of capital as firms mature",
                ),
            ),
        ),
        _lesson(
            "val-03-free-cash-flows-reinvestment",
            "Estimating Free Cash Flows (FCFF) & Reinvestment",
            summary=(
                "Cash flows, not earnings, drive value. Start from operating income, pay the right taxes, subtract "
                "what the business must reinvest in capital expenditures, R&D and working capital, and project those "
                "free cash flows over time while checking that the reinvestment is buying real growth."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Operating Income & Effective vs. Marginal Tax",
                    objective=(
                        "Choose between the effective and the marginal tax rate when computing after-tax operating "
                        "income, and explain why using a low effective tax rate forever inflates value."
                    ),
                    query="effective tax rate marginal tax rate operating income taxes cash flows",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from operating income past effective versus marginal taxes to see how keeping a low tax rate forever inflates value."
                    ),
                    takeaway=(
                        "A company paying a 12% effective rate against a 25% marginal rate will look more valuable if "
                        "you assume the low rate forever, so start with the effective rate and move it toward the "
                        "marginal rate over time, because deferrals do not last."
                    ),
                ),
                _step(
                    "Net CapEx, R&D & Working Capital",
                    objective=(
                        "Calculate free cash flow to the firm by subtracting reinvestment, net capital expenditures "
                        "including capitalized R&D and the change in non-cash working capital, from after-tax "
                        "operating income."
                    ),
                    query="reinvestment net capital expenditures R&D capitalize working capital free cash flow firm",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Hold Operating income (EBIT) and Marginal tax rate steady while raising Reinvestment rate to watch FCFF and expected growth shift."
                    ),
                    takeaway=(
                        "Free cash flow to the firm is after-tax operating income minus net capital expenditures "
                        "(including capitalized R&D) minus the change in non-cash working capital, so a firm that "
                        "reinvests more today trades cash flow now for growth later."
                    ),
                ),
                _step(
                    "Projecting Multi-Year Free Cash Flows",
                    objective=(
                        "Project a young company's free cash flows year by year from revenue growth, a target "
                        "operating margin and a sales to capital ratio that sets how much it must reinvest."
                    ),
                    query="Sirius revenue growth target operating margin sales to capital ratio reinvestment",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate across a young firm's cash flows to see how early reinvestment pushes value into mature years."
                    ),
                    takeaway=(
                        "When margins are changing, forecast revenues, move the operating margin toward a target, and "
                        "set reinvestment as the change in revenues divided by a sales to capital ratio, as for "
                        "Sirius, whose early cash flows stay negative while it grows."
                    ),
                ),
                _step(
                    "Quality of Reinvestment",
                    objective=(
                        "Judge whether reinvestment creates value by comparing the return on capital the new "
                        "investments will earn with the cost of capital, and separate lasting growth from short-term "
                        "efficiency gains."
                    ),
                    query="growth creates value only return on capital exceeds cost of capital reinvestment",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide whether heavy reinvestment below the cost of capital adds or destroys value before checking the excess-return reasoning."
                    ),
                    takeaway=(
                        "Growth adds value only when new investments earn more than the cost of capital; at a return "
                        "equal to the cost of capital it is value neutral, below it destroys value, and efficiency "
                        "gains on existing assets lift growth only for a while."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7", "8", "9"),
                topics=(
                    "effective versus marginal tax rates",
                    "net capital expenditures and R&D",
                    "working capital",
                    "projecting free cash flows",
                    "quality of reinvestment",
                ),
            ),
        ),
        _lesson(
            "val-04-fundamental-growth-terminal-value",
            "Fundamental Growth & Terminal Value Discipline",
            summary=(
                "Growth is not free; it comes from how much a business reinvests and how well. Tie expected growth to "
                "the reinvestment rate and the return on capital, see how growth compounds over the forecast period, "
                "and close the valuation with a terminal value whose growth can never outrun the economy."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Growth = Reinvestment Rate x ROIC",
                    objective=(
                        "Calculate expected growth in operating income as the reinvestment rate times the return on "
                        "capital, and add efficiency growth when the return on existing assets is changing."
                    ),
                    query="expected growth reinvestment rate return on capital efficiency growth",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect reinvestment rate, return on capital, and efficiency gains to see what separates lasting growth from one-time margin boosts."
                    ),
                    takeaway=(
                        "Growth from new investments equals the reinvestment rate times the return on capital, so a "
                        "firm reinvesting 50% at a 10% return grows 5% a year; growth from improving returns on "
                        "existing assets is real but transitory."
                    ),
                ),
                _step(
                    "Compounding Growth Over the Forecast Window",
                    objective=(
                        "Show how a growth rate compounds over the forecast period, and explain why the length of the "
                        "high-growth period should depend on the company's size, its current growth and its barriers "
                        "to entry."
                    ),
                    query="high growth period how long years before stable growth compounding revenues",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare five versus ten years of 20% compounding to see why the length of a firm's high-growth window matters enormously."
                    ),
                    takeaway=(
                        "Growth compounds, so 20% a year for ten years multiplies revenues about 6.2 times; a "
                        "high-growth period should be long only for firms that are growing fast now and protected by "
                        "barriers to entry, and shorter for larger firms."
                    ),
                ),
                _step(
                    "Terminal Value & The Stable-Growth Cap",
                    objective=(
                        "Estimate a terminal value as a growing perpetuity and explain why the stable growth rate can "
                        "never exceed the growth rate of the economy, with the risk-free rate as a sensible cap."
                    ),
                    query="stable growth rate cannot exceed growth rate economy riskfree rate cap",
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "Hold Final-year free cash flow and Cost of capital (WACC) steady while raising Stable growth rate to watch terminal value jump."
                    ),
                    takeaway=(
                        "No firm can grow faster than the economy forever, so the stable growth rate should be capped "
                        "at the risk-free rate, and because the terminal value is usually the largest piece of a DCF, "
                        "it is the number that most often gets valuations into trouble."
                    ),
                ),
                _step(
                    "DCF Sensitivity to WACC & Terminal Growth",
                    objective=(
                        "Read a grid of values across costs of capital and stable growth rates, and explain why growth "
                        "adds value in stable growth only when the return on capital exceeds the cost of capital."
                    ),
                    query="value sensitivity cost of capital stable growth rate terminal value percent value",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across WACC and stable growth rates to see which lever moves DCF value more sharply in stable growth."
                    ),
                    takeaway=(
                        "Higher stable growth raises value only if the firm earns more than its cost of capital on new "
                        "investments; when the return on capital equals the cost of capital, the excess return is zero "
                        "and growth adds nothing to value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("10", "11", "12"),
                topics=(
                    "fundamental growth",
                    "length of the high-growth period",
                    "terminal value",
                    "the stable growth cap",
                    "DCF sensitivity",
                ),
            ),
        ),
        _lesson(
            "val-05-loose-ends-cash-options-distress",
            "Loose Ends: Cash, Debt, Employee Options & Distress",
            summary=(
                "The present value of operating cash flows is not yet the value of a share. Bridge from operating "
                "assets to equity by adding cash and cross holdings and subtracting debt, account for employee "
                "options, and adjust for the chance that a distressed company does not survive."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Enterprise Value to Equity Value Bridge",
                    objective=(
                        "Bridge from the value of operating assets to the value of equity by adding cash and "
                        "non-operating assets such as cross holdings, and subtracting debt and minority interests."
                    ),
                    query="operating assets add cash cross holdings subtract debt minority interests equity value",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from operating asset value through cash, cross holdings, debt, and minority interests to reach the true value of equity."
                    ),
                    takeaway=(
                        "Discounting free cash flows to the firm values only the operating assets; to reach equity, "
                        "add cash and non-operating assets such as minority cross holdings, then subtract debt and the "
                        "minority interests others own in consolidated subsidiaries."
                    ),
                ),
                _step(
                    "Cash, Cross-Holdings & Debt Market Value",
                    objective=(
                        "Decide when a cash balance deserves a discount and how to value minority and majority cross "
                        "holdings, the non-operating assets most often mishandled on the way to equity value."
                    ),
                    query="cash balance discount trust management cross holdings debt market value",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect cash discounts and majority cross holdings to see how to count only your proportional share of non-operating equity."
                    ),
                    takeaway=(
                        "Discount cash only when you cannot trust management with it, not because it earns a low "
                        "return, and value cross holdings as your share of each holding's equity rather than at the "
                        "book values accountants report."
                    ),
                ),
                _step(
                    "Employee Stock Options Dilution",
                    objective=(
                        "Compare the ways analysts handle employee stock options, from the fully diluted and treasury "
                        "stock approaches to valuing the options and subtracting them from equity value."
                    ),
                    query="employee options value subtract equity divide shares outstanding restricted stock",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare fully diluted, treasury stock, and option-value subtraction methods to see how employee options change value per share."
                    ),
                    takeaway=(
                        "Value employee options as options, subtract their value from equity value and divide by the "
                        "shares actually outstanding, without also raising the share count, which lands between the "
                        "extremes the fully diluted and treasury stock shortcuts give."
                    ),
                ),
                _step(
                    "Distress Truncation & Survival Probability",
                    objective=(
                        "Explain why a going-concern DCF overvalues a company that may not survive, and adjust value "
                        "for the probability of distress and what the business would fetch in a distress sale."
                    ),
                    query="probability failure distress truncation going concern survival",
                    widget="DistributionChart",
                    experiment=(
                        "Raise skewness and widen spread to see how distress probability truncates going-concern value and pulls the expected outcome down."
                    ),
                    takeaway=(
                        "A DCF assumes a going concern, so for a firm that may fail, weight the going-concern value by "
                        "the probability of survival and the distress sale value by the probability of failure, which "
                        "can be backed out of bond ratings or bond prices."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("13", "14", "15"),
                topics=(
                    "from operating assets to equity",
                    "cash and cross holdings",
                    "employee stock options",
                    "distress and the going concern",
                ),
            ),
        ),
        _lesson(
            "val-06-relative-valuation-multiples",
            "Relative Valuation & Multiples (PE, EV/EBITDA, PBV)",
            summary=(
                "Most assets are priced, not valued: buyers look at what similar assets sell for. See how pricing "
                "differs from intrinsic valuation, define and check multiples consistently, trace each multiple back "
                "to its fundamentals, and control for differences in growth and risk across comparable firms."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Pricing vs. Intrinsic Valuation",
                    objective=(
                        "Distinguish the value process, driven by cash flows, growth and risk, from the pricing "
                        "process, driven by mood, momentum and what others are paying, and explain why they can give "
                        "different numbers."
                    ),
                    query="pricing process value process mood momentum pricing game intrinsic value",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how fundamentals anchor intrinsic value while mood and momentum move market price, and spot when the two diverge."
                    ),
                    takeaway=(
                        "Value comes from cash flows, growth and risk, while price is set by demand and supply, mood "
                        "and momentum; most of what passes for valuation is really pricing, and an intrinsic investor "
                        "wins by being right more often than not, even if often alone."
                    ),
                ),
                _step(
                    "Consistency & Companion Variables",
                    objective=(
                        "Check that a multiple is defined consistently, an equity value over an equity measure or a "
                        "firm value over an operating measure, and find the companion variable that best explains it."
                    ),
                    query="multiple consistently defined equity value numerator denominator companion variable",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare PE, price to book, and EV/sales to check consistency and match each multiple to its primary companion variable."
                    ),
                    takeaway=(
                        "A multiple is consistent only when its numerator and denominator measure the same claim, and "
                        "each multiple has a companion variable that drives it, such as return on equity for price to "
                        "book, which is why most low price to book stocks have low returns on equity."
                    ),
                ),
                _step(
                    "Deconstructing PE & EV/EBITDA",
                    objective=(
                        "Deconstruct the PE ratio with a stable growth dividend model into the payout ratio, expected "
                        "growth and cost of equity, and use the same logic to explain differences in EV/EBITDA."
                    ),
                    query="PE ratio fundamentals higher growth higher risk lower reinvestment payout",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect payout ratio, growth, and cost of equity in the PE formula to see what justifies a higher multiple."
                    ),
                    takeaway=(
                        "Other things equal, higher growth raises the PE ratio, higher risk lowers it and lower "
                        "reinvestment needs raise it, so a stock that looks cheap on PE usually has low growth, high "
                        "risk or a low return on equity and deserves to be cheap."
                    ),
                ),
                _step(
                    "Controlling for Growth & Risk",
                    objective=(
                        "Control for differences in growth and risk across comparable firms, with story-based "
                        "adjustments or a regression of the multiple on its fundamentals, before calling a company "
                        "cheap or expensive."
                    ),
                    query="controlling differences growth risk regression multiples comparable firms",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across growth and risk levels to see how much a deserved multiple shifts before calling a peer stock cheap."
                    ),
                    takeaway=(
                        "Comparable firms are never truly alike, so control for differences in growth and risk, by "
                        "adjusting the comparison or by regressing the multiple on its fundamentals across the sector "
                        "or the market, before concluding a firm is mispriced."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("16", "17", "18", "19", "19A"),
                topics=(
                    "pricing versus value",
                    "consistent multiples",
                    "companion variables",
                    "PE ratio fundamentals",
                    "controlling for differences",
                ),
            ),
        ),
        _lesson(
            "val-07-young-cyclical-private-firms",
            "Valuing Young, Cyclical, Commodity & Private Firms",
            summary=(
                "Some companies break the standard valuation model: young companies with losses and little history, "
                "cyclical and commodity companies whose earnings swing, and private businesses whose owners are not "
                "diversified. Learn the adjustments each needs, and how to show uncertainty as a range of values."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Valuing Money-Losing Start-Ups",
                    objective=(
                        "Explain why young, money-losing companies are hard to value, with little history, negative "
                        "earnings and a real chance of failure, and why uncertainty is no excuse for not valuing them."
                    ),
                    query="young companies hard value uncertainty excuse venture capitalists life cycle",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Compare Startup and Young growth against Mature stable to see why traditional earnings and peer crutches break down early."
                    ),
                    takeaway=(
                        "Young companies have little history, losses and a high chance of failure, so the usual "
                        "crutches of current financials and comparable firms fail, but too much uncertainty is the "
                        "excuse venture capitalists give for not valuing them, not a reason to stop."
                    ),
                ),
                _step(
                    "Normalizing Cyclical & Commodity Earnings",
                    objective=(
                        "Normalize the earnings of cyclical and commodity companies by averaging across a cycle, "
                        "instead of valuing them off a single boom or bust year."
                    ),
                    query="normalize earnings cyclical commodity company averages across cycle last five years",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate across cyclical cash flows to see why valuing a boom or bust year distorts intrinsic value."
                    ),
                    takeaway=(
                        "For cyclical and commodity companies, last year's earnings reflect where the cycle or the "
                        "commodity price happened to be, so normalize them by averaging across the cycle before "
                        "projecting cash flows, and do it the same way for every company you compare."
                    ),
                ),
                _step(
                    "Private Business Illiquidity Discounts",
                    objective=(
                        "Compare how a diversified public investor and an undiversified private owner see the risk in "
                        "a private business, and explain why buyers apply an illiquidity discount."
                    ),
                    query="private business illiquidity discount total beta diversified investor",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare a diversified public buyer against an undiversified private owner on risk, beta, and illiquidity to see who pays more."
                    ),
                    takeaway=(
                        "An undiversified owner bears all the risk, measured by a total beta that rises as correlation "
                        "with the market falls, and cannot sell easily, so private buyers pay less, with smaller "
                        "discounts for larger, healthier businesses with more liquid assets."
                    ),
                ),
                _step(
                    "Scenario & Probability Weighting",
                    objective=(
                        "Replace single point estimates of growth, margins and risk with ranges and distributions, and "
                        "read the resulting distribution of value instead of one number."
                    ),
                    query="uncertainty distribution simulation range outcomes point estimates",
                    widget="DistributionChart",
                    experiment=(
                        "Widen spread and add skewness around your base value to see how uncertainty turns one estimate into a value range."
                    ),
                    takeaway=(
                        "Under uncertainty you hold a distribution in your head, not a point estimate, so putting "
                        "ranges on key inputs, such as a perpetual growth rate between 1% and 3%, turns one value into "
                        "a distribution of values that shows how wrong you could be."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("20", "21", "22"),
                topics=(
                    "valuing young companies",
                    "normalizing cyclical earnings",
                    "private company discounts",
                    "distributions of value",
                ),
            ),
        ),
        _lesson(
            "val-08-real-options-synergy-acquisitions",
            "Real Options, Acquisition Synergy & Value Enhancement",
            summary=(
                "Some value comes from flexibility, and acquisitions promise synergy. Learn when the options to delay, "
                "expand or abandon add value, how to value synergy without counting it twice, why acquirers so often "
                "overpay, and which levers actually enhance value."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Option to Delay, Expand & Abandon",
                    objective=(
                        "Explain how the options to delay, expand and abandon an investment can add value beyond a "
                        "static NPV, and why waiting has a cost that eats into that option value."
                    ),
                    query="real options delay expand abandon exclusive rights put call capital budgeting",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how options to delay, expand, and abandon add value beyond static NPV, and spot how waiting erodes cash flows."
                    ),
                    takeaway=(
                        "A patent or undeveloped reserve is an option to delay, a first project can carry an option to "
                        "expand and a way out is an option to abandon, but each year of waiting gives up cash flows, "
                        "so the cost of delay must be netted against the option's value."
                    ),
                ),
                _step(
                    "Valuing Synergy Without Double Counting",
                    objective=(
                        "Value synergy by valuing the firms on their own and then the combined firm with the higher "
                        "growth, lower costs or tax benefits synergy brings, and taking the difference."
                    ),
                    query="synergy value combined firm operating synergy financial synergy double counting",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from standalone acquirer and target values through operating and financial synergies to see how combined value avoids double counting."
                    ),
                    takeaway=(
                        "Synergy is the value of the combined firm minus the values of the firms on their own, coming "
                        "from operating synergy, such as higher growth or lower costs, and financial synergy, such as "
                        "tax benefits, and it needs its own cash flows and timing, not a plug."
                    ),
                ),
                _step(
                    "Why Acquirers Overpay",
                    objective=(
                        "Explain why acquiring companies so often pay too much, from focusing on the target instead of "
                        "the price to selling deals as accretive and promising synergy they never deliver."
                    ),
                    query="acquisition right price target walk away table overpay",
                    widget="LectureVideoCard",
                    experiment=(
                        "Watch Damodaran explain why acquirers overpay when they fixate on picking targets instead of questioning the deal price."
                    ),
                    takeaway=(
                        "Acquirers overpay when they spend their time finding the right target instead of asking what "
                        "they are paying, sell deals as accretive, and pay target stockholders for synergy or debt "
                        "capacity the acquirer itself brings, so the discipline to walk away matters most."
                    ),
                ),
                _step(
                    "Levers of Value Enhancement",
                    objective=(
                        "Identify the levers that enhance value, more cash flow from existing assets, value-creating "
                        "growth, a longer growth period and a lower cost of capital, and test two of them on a "
                        "terminal value."
                    ),
                    query="value enhancement levers cash flows existing assets growth length cost of capital",
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "Compare raising Final-year free cash flow against lowering Cost of capital (WACC) to see which lever moves terminal value more."
                    ),
                    takeaway=(
                        "Value rises only if a firm generates more cash flow from existing assets, grows with "
                        "investments that earn more than the cost of capital, stretches its high-growth period or "
                        "lowers its cost of capital; changing its name changes nothing."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("23", "24"),
                topics=("real options", "valuing synergy", "why acquirers overpay", "levers of value enhancement"),
            ),
        ),
    ),
)

# INV-401 investment-philosophies (Course 6): Slides and lecture transcripts; post-class tests with solutions for 1-42N.
_INVESTMENT_PHILOSOPHIES = _course(
    "investment-philosophies",
    "INV-401",
    order=6,
    prerequisite="valuation",
    track="valuation-investing",
    title="Investment Philosophies",
    short_title="Investment Philosophies",
    level="Core",
    hours="3 hrs",
    tagline=(
        "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and "
        "indexing, against the evidence and its costs, and find the philosophy that fits you."
    ),
    outcome=(
        "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs "
        "behind it, and choose a philosophy that fits your time horizon and temperament."
    ),
    lessons=(
        _lesson(
            "inv-01-risk-trading-costs-efficiency",
            "Risk, Trading Costs & Market Efficiency",
            summary=(
                "An investment philosophy is a set of beliefs about how markets work and where investors go wrong. "
                "Learn what separates a philosophy from a strategy, how trading costs and taxes eat into returns, what "
                "it means for a market to be efficient, and why most active funds still trail the index."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "What Is an Investment Philosophy",
                    objective=(
                        "Distinguish an investment philosophy, a coherent set of beliefs about how markets work and "
                        "the mistakes investors consistently make, from the narrower strategies that put it into "
                        "practice."
                    ),
                    query="investment philosophy coherent way thinking markets work mistakes strategy",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how core beliefs about markets guide individual strategies, and spot what happens when a strategy stops working."
                    ),
                    takeaway=(
                        "An investment philosophy is a set of core beliefs about human behavior and market efficiency "
                        "that you can go back to when a strategy stops working, while a strategy, such as buying low "
                        "PE stocks, is just one way to put it into practice."
                    ),
                ),
                _step(
                    "Bid-Ask Spreads, Price Impact & Taxes",
                    objective=(
                        "Break the cost of trading into brokerage, the bid-ask spread, price impact and the cost of "
                        "waiting, add taxes, and explain why strategies that make money on paper often fail in "
                        "practice."
                    ),
                    query="trading costs brokerage bid ask spread price impact taxes",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect brokerage, bid-ask spreads, price impact, and taxes to see how trading friction shrinks paper returns on illiquid stocks."
                    ),
                    takeaway=(
                        "Brokerage is the most visible trading cost but usually the smallest; the bid-ask spread, "
                        "price impact and taxes are what turn paper profits into much lower actual returns, because "
                        "you get to spend only what is left after costs and taxes."
                    ),
                ),
                _step(
                    "Weak, Semi-Strong & Strong Efficiency",
                    objective=(
                        "Compare weak, semi-strong and strong form efficiency by the information prices reflect, past "
                        "prices, all public information or private information too, and the strategies each form rules "
                        "out."
                    ),
                    query="weak form semi strong form efficiency prices reflect public private information",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare weak, semi-strong, and strong market efficiency to match what prices already reflect with the strategies each form defeats."
                    ),
                    takeaway=(
                        "Weak form efficiency says prices reflect past prices, semi-strong adds all public information "
                        "and strong form adds private information, and a market can be efficient for some investors "
                        "and not others because their taxes and trading costs differ."
                    ),
                ),
                _step(
                    "Why Most Active Funds Trail Benchmarks",
                    objective=(
                        "Explain why the average active fund manager trails the index by about 1.5% to 2% a year, and "
                        "how survivor bias makes the record of active funds look better than it really is."
                    ),
                    query="mutual funds underperform index active money managers fail beat market after costs",
                    widget="DistributionChart",
                    experiment=(
                        "Set a negative active fund mean and widen spread to see how most managers trail their benchmark before survivor bias."
                    ),
                    takeaway=(
                        "In most years the index beats the average active equity fund, which trails it by about 1.5% "
                        "to 2% a year, and because the worst funds close and drop out of the data, survivor bias makes "
                        "the surviving funds look better still."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2N", "3N", "4N", "5", "6"),
                topics=(
                    "philosophy versus strategy",
                    "trading costs and taxes",
                    "forms of market efficiency",
                    "active fund performance",
                ),
            ),
        ),
        _lesson(
            "inv-02-momentum-technical-analysis",
            "Technical Analysis, Momentum & Behavioral Biases",
            summary=(
                "Price patterns are bets on investor behavior. See how anchoring, stories, overconfidence and herding "
                "lead investors astray, what the evidence says about short-term reversals and medium-term momentum, "
                "how trading volume changes the picture, and why trading costs eat into momentum profits."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Investor Psychology & Crowd Behavior",
                    objective=(
                        "Identify the investor irrationalities that investment philosophies try to exploit, from "
                        "anchoring and the power of a story to overconfidence, herd behavior and an unwillingness to "
                        "admit mistakes."
                    ),
                    query="investor irrationality anchors power story overconfidence herd behavior",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how herd behavior feeds market bubbles, and spot how refusing to admit mistakes traps investors in losing positions."
                    ),
                    takeaway=(
                        "Almost every investment philosophy exploits an irrationality, such as anchoring, falling for "
                        "a story, overconfidence or following the herd, and investors fail at those philosophies "
                        "because of other quirks, such as refusing to admit mistakes and holding losers too long."
                    ),
                ),
                _step(
                    "Short-Term Reversals vs. Intermediate Momentum",
                    objective=(
                        "Contrast the evidence on serial correlation in stock returns across horizons: little or "
                        "negative over days, positive momentum over several months to a year, and reversal over five "
                        "years."
                    ),
                    query="serial correlation short term reversal momentum winners losers months years",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate across momentum payoffs to see how early gains fade once multi-year reversals set in."
                    ),
                    takeaway=(
                        "Returns show little or negative serial correlation over days, momentum over months to a year, "
                        "with past-year winners beating losers by 16.5% a year between 1945 and 2010, and reversal "
                        "over five-year horizons."
                    ),
                ),
                _step(
                    "Price Patterns & Volume Evidence",
                    objective=(
                        "Read the evidence on price momentum and the factors that shape it, from trading volume and "
                        "firm size to upside versus downside moves and growth, and explain how momentum and reversal "
                        "combine into bubbles."
                    ),
                    query="momentum accompanied higher trading volume stronger sustained price patterns",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the price momentum slide to see how volume and growth strengthen trends before long-term reversal triggers a crash."
                    ),
                    takeaway=(
                        "Momentum is stronger and lasts longer when it comes with heavy trading volume and at "
                        "higher-growth companies, and medium-term momentum and long-term reversal, read together, are "
                        "the basis for price bubbles and the crashes that end them."
                    ),
                ),
                _step(
                    "Trading Cost Drag on Momentum",
                    objective=(
                        "Explain why momentum strategies pay more in trading costs than contrarian ones, because they "
                        "must trade quickly and often, and why paper profits can vanish once those costs are counted."
                    ),
                    query="momentum cost of waiting need for speed price impact trading costs strategies",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Decide whether momentum traders or contrarians pay a steeper cost for waiting before checking why speed raises trading drag."
                    ),
                    takeaway=(
                        "Momentum strategies must trade quickly and often, so they bear a higher cost of waiting and "
                        "more price impact than contrarian strategies, and returns that look large before trading "
                        "costs can shrink or disappear after them."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7", "8", "9", "10", "11", "12", "13"),
                topics=(
                    "behavioral biases",
                    "serial correlation and momentum",
                    "price and volume patterns",
                    "trading costs of momentum",
                ),
            ),
        ),
        _lesson(
            "inv-03-value-investing-contrarian-activist",
            "Value Investing: Screeners, Contrarians & Activists",
            summary=(
                "Value investors hunt for bargains in different ways. Screen for low PE, low price to book and high "
                "dividends, guard against value traps with a margin of safety, weigh the evidence on buying the "
                "biggest losers, and see how activist investors try to create value by changing how companies are run."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Passive Low-Multiple Screening",
                    objective=(
                        "Compare the passive value screens that trace back to Ben Graham, low PE, low price to book "
                        "and high dividend yield, and explain why a stock can pass every screen and still deserve to "
                        "be cheap."
                    ),
                    query="screening trifecta low PE low price book high dividend yield stocks",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare low PE, low price to book, and high dividend yield screens to spot the hidden risk behind cheap stocks."
                    ),
                    takeaway=(
                        "Low PE, low price to book and high dividend yield screens find cheap stocks, but a low PE can "
                        "reflect risky earnings and a high dividend can be unsustainable or heavily taxed, so a stock "
                        "can pass every screen and still deserve to be cheap."
                    ),
                ),
                _step(
                    "Margin of Safety & Value Traps",
                    objective=(
                        "Explain the margin of safety, the buffer between price and value that value investors demand, "
                        "and how screens for low risk, growth and quality of growth help avoid value traps."
                    ),
                    query="margin of safety buffer value trap looks cheap remains cheap becomes cheaper",
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how a margin of safety buffers valuation error, and spot how risk and quality screens help avoid value traps."
                    ),
                    takeaway=(
                        "A margin of safety is a buffer against being wrong, buying only when price is well below "
                        "value, and a value trap is a stock that looks cheap but stays cheap or gets cheaper, which "
                        "screens for low risk, some growth and high-quality growth help you avoid."
                    ),
                ),
                _step(
                    "Contrarian Bets on Distressed Winners",
                    objective=(
                        "Assess the contrarian bet that markets overreact to bad news, using the evidence that "
                        "portfolios of the biggest losers went on to beat portfolios of the biggest winners by close "
                        "to 40% over five years."
                    ),
                    query="contrarian investing losers overreaction stocks down most past years",
                    widget="DistributionChart",
                    experiment=(
                        "Widen spread and raise skewness for beaten-down loser stocks to see how a few big rebounds lift contrarian returns."
                    ),
                    takeaway=(
                        "Loser stocks have beaten winner stocks by close to 40% over five years, but loser portfolios "
                        "are full of low-priced stocks with high trading costs, much of the payoff comes in January, "
                        "and you need a long time horizon to collect it."
                    ),
                ),
                _step(
                    "Activist Value Creation",
                    objective=(
                        "Describe how activist investors try to create value in the companies they target, by changing "
                        "boards and managers, selling non-core assets, cutting costs and borrowing more, and why many "
                        "campaigns change little."
                    ),
                    query="activist investors sell noncore assets focus reinvestment cut costs profitability debt",
                    widget="LectureVideoCard",
                    experiment=(
                        "Watch Damodaran trace post-activist changes to spot the operating levers activists target and the financing weak link."
                    ),
                    takeaway=(
                        "Activists target companies run below their potential, make boards smaller and more expert, "
                        "sell non-core assets, focus reinvestment, cut costs and add debt, yet in many campaigns the "
                        "activist gives up or gives in and little changes."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("14", "15", "16", "17", "18", "19", "20", "21"),
                topics=(
                    "passive value screens",
                    "margin of safety and value traps",
                    "contrarian investing",
                    "activist investing",
                ),
            ),
        ),
        _lesson(
            "inv-04-growth-investing-ipos-garp",
            "Growth Investing, Small Caps, IPOs & GARP",
            summary=(
                "Growth investors bet that markets misprice growth. Weigh the payoff to small-cap stocks, the "
                "first-day jump and long-run returns of initial public offerings, the discipline of buying growth at a "
                "reasonable price, and the trap of paying too much for growth."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Small-Cap & Young-Growth Payoffs",
                    objective=(
                        "Weigh the small-cap premium, the higher average returns the smallest companies have earned, "
                        "against the long stretches when small stocks lagged and the payoff's concentration in "
                        "January."
                    ),
                    query="small cap effect smaller companies higher returns market capitalization",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare a baseline return with a three-point small-cap edge over twenty years to see how small annual gaps compound."
                    ),
                    takeaway=(
                        "The smallest companies have earned higher returns than the largest over the long run, and "
                        "small differences compound into large ones, but the premium is volatile, with long stretches "
                        "when small stocks lag, and almost all of it has come in January."
                    ),
                ),
                _step(
                    "IPO Pop vs. Long-Run Returns",
                    objective=(
                        "Compare the returns on initial public offerings on the offering day, an average first-day "
                        "jump of about 15% to 20%, with their returns over the following five years."
                    ),
                    query="IPO underpricing first day return stock returns after the offering",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare offering-day jumps against five-year IPO returns to see why post-offering buyers often lag non-issuing peers."
                    ),
                    takeaway=(
                        "IPOs are underpriced by about 15% to 20% on average, so investors who get shares at the "
                        "offering price earn a first-day jump, but about 15% of IPOs are overpriced, and IPO stocks "
                        "have lagged non-issuing companies in each of the five years after the offering."
                    ),
                ),
                _step(
                    "GARP & PEG Ratio Discipline",
                    objective=(
                        "Calculate a PEG ratio, the PE ratio divided by expected growth, and explain why low-PEG and "
                        "PE-below-growth screens tend to pick up risky stocks or simply reflect high interest rates."
                    ),
                    query="growth reasonable price PEG ratio PE divided expected growth rate screens",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Inspect PE and expected growth in the PEG ratio to see why two stocks with identical PEGs carry different risks."
                    ),
                    takeaway=(
                        "The PEG ratio divides PE by expected growth, but buying low-PEG stocks, or stocks whose PE is "
                        "below their growth rate, tends to pick up very risky stocks and stocks that look cheap only "
                        "because interest rates are high, so control for risk."
                    ),
                ),
                _step(
                    "Growth Trap Sensitivity",
                    objective=(
                        "Show that growth can be good, bad or neutral for value, depending on whether new investments "
                        "earn more than the cost of capital, and spot the trap of paying too much for growth."
                    ),
                    query="paying too much for growth excess returns new investments scaling problem growth investors",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Scan across growth rates when return on capital sits at versus below WACC to spot when growth destroys value."
                    ),
                    takeaway=(
                        "Growth creates value only when new investments earn more than their cost of capital, so "
                        "investors who pay for growth without asking what it costs, or who ignore how much harder "
                        "growth gets as a company scales up, fall into a growth trap."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("22", "23", "24", "25", "26", "27", "28"),
                topics=(
                    "the small-cap premium",
                    "IPO pricing and returns",
                    "PEG ratio screens",
                    "paying too much for growth",
                ),
            ),
        ),
        _lesson(
            "inv-05-information-trading-arbitrage",
            "Information Trading, Earnings Surprises & Arbitrage",
            summary=(
                "Some investors try to profit from news before or after the market prices it in, and others from price "
                "gaps between similar assets. See how prices drift after earnings surprises, what insider trading and "
                "price run-ups before announcements reveal, and how arbitrage ranges from riskless to risky."
            ),
            minutes=25,
            level="Advanced",
            steps=(
                _step(
                    "Post-Earnings Announcement Drift",
                    objective=(
                        "Explain the post-earnings announcement drift, in which prices keep drifting up after the most "
                        "positive earnings surprises and down after the most negative ones, as a sign that markets "
                        "learn slowly."
                    ),
                    query="earnings surprise announcement price drift days after positive negative surprise",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate across post-earnings excess returns to see how much drift arrives after the news becomes public."
                    ),
                    takeaway=(
                        "After the most positive earnings surprises prices keep drifting up, and after the most "
                        "negative they keep drifting down, only by about 3%, but a drift after the news is public "
                        "suggests a slow-learning market that an information trader can exploit."
                    ),
                ),
                _step(
                    "Insider Trading & Acquisition Rumors",
                    objective=(
                        "Read the evidence on trading by insiders, legal and illegal, including the price run-ups and "
                        "trading volume surges that come before big news announcements such as acquisitions."
                    ),
                    query="insider buying selling signal excess returns illegal insiders news announcements run up",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the insider trading slide to see why legal insider signals faded while pre-announcement volume spikes still reveal leaks."
                    ),
                    takeaway=(
                        "Legal insider trading has become a weaker signal since Regulation FD and Sarbanes-Oxley, "
                        "though large trades by top executives still carry information, while the price run-ups before "
                        "major announcements such as acquisitions point to illegal insiders, who almost always make "
                        "money."
                    ),
                ),
                _step(
                    "Pure, Near & Speculative Arbitrage",
                    objective=(
                        "Classify arbitrage as pure, near or speculative by whether the assets are identical and their "
                        "prices must converge, from riskless trades to discounted closed-end funds, paired stocks and "
                        "merger arbitrage."
                    ),
                    query="pure arbitrage near arbitrage speculative arbitrage identical assets riskless profit",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare pure, near, and speculative arbitrage on asset identity and convergence risk to classify closed-end funds and merger bets."
                    ),
                    takeaway=(
                        "Pure arbitrage, with identical assets and guaranteed convergence, is rare; near arbitrage, "
                        "like a discounted closed-end fund, lacks forced convergence; and speculative arbitrage, like "
                        "pairing stocks by their price history and buying the cheap one, is risky, especially with "
                        "borrowed money."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("29", "30", "31", "32", "33", "34"),
                topics=(
                    "earnings surprises and drift",
                    "insider trading",
                    "pure and near arbitrage",
                    "paired and merger arbitrage",
                ),
            ),
        ),
        _lesson(
            "inv-06-market-timing-indexing-alternatives",
            "Market Timing, Passive Indexing & Picking Your Style",
            summary=(
                "The last lesson asks whether to trade at all. See why market timing rarely beats staying invested, "
                "why low-cost index funds beat most active investors after costs, and how to choose a philosophy that "
                "fits your time horizon, temperament and beliefs about how markets fail."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Why Market Timing Rarely Beats Buy-and-Hold",
                    objective=(
                        "Explain why market timing rarely beats buying and holding, since missing a handful of the "
                        "market's best days can halve your return while frequent trading adds transactions costs and "
                        "taxes."
                    ),
                    query="market timing payoff cost getting wrong missing best days buy and hold",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Cut a thirty-year return in half to see how missing the market's best days quietly devastates long-term compounding."
                    ),
                    takeaway=(
                        "For most investors time in the market beats timing the market, because dodging the worst days "
                        "risks missing the best ones, and missing just the ten best days can halve your return, before "
                        "the extra trading costs and taxes that timing brings."
                    ),
                ),
                _step(
                    "Low-Cost Indexing Power",
                    objective=(
                        "Use the evidence on individual investors, investment clubs and professional money managers to "
                        "explain why a low-cost index fund beats most active investors after costs."
                    ),
                    query=(
                        "individual investors investment clubs net return index fund money managers continuity "
                        "performance"
                    ),
                    widget="DistributionChart",
                    experiment=(
                        "Shift the mean lower from individual investors to investment clubs to see how active trading costs push returns behind indexes."
                    ),
                    takeaway=(
                        "Between 1991 and 1996 an S&P 500 index fund earned 17.8% a year after costs, against 16.4% "
                        "for the average individual investor and 14.1% for investment clubs, and since most "
                        "professionals also trail the index, low-cost indexing is the sensible default."
                    ),
                ),
                _step(
                    "Matching Philosophy to Your Personality",
                    objective=(
                        "Match an investment philosophy to your time horizon and personal traits: patience, risk "
                        "aversion, whether you follow or fight the crowd, and the time you can give to investing."
                    ),
                    query=(
                        "choosing investment philosophy time horizon momentum contrarian opportunistic short term long "
                        "term"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Match your time horizon across momentum, contrarian, and opportunistic styles to find philosophies that fit your patience and risk tolerance."
                    ),
                    takeaway=(
                        "A philosophy that does not match your needs or your views about markets will ultimately fail, "
                        "so pick one that fits your time horizon, patience, risk aversion and comfort with going along "
                        "with or against the crowd."
                    ),
                ),
                _step(
                    "Building Your Personal Playbook",
                    objective=(
                        "Assemble a personal investment playbook by combining what you know about yourself with your "
                        "beliefs about where markets fail, and decide when the evidence should make you change course."
                    ),
                    query=(
                        "choose investment philosophy personal characteristics patience risk aversion beliefs markets"
                    ),
                    widget="ConceptQuizCard",
                    experiment=(
                        "Pick the philosophy best suited to an impatient, risk-averse investor with little time before checking the personal-fit reasoning."
                    ),
                    takeaway=(
                        "A personal playbook starts with understanding yourself and your beliefs about how markets "
                        "fail, then adopts a philosophy consistent with both, but staying consistent becomes foolhardy "
                        "once the evidence piles up against that philosophy."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("35", "36", "37", "38N", "39N", "40N", "41N", "42N"),
                topics=(
                    "the cost of market timing",
                    "the case for indexing",
                    "matching philosophy to investor",
                    "building a personal playbook",
                ),
            ),
        ),
    ),
)

# CLC-501 corporate-life-cycle (Course 7): Slides and 20 transcripts; no post-class tests (exams from the lessons).
_CORPORATE_LIFE_CYCLE = _course(
    "corporate-life-cycle",
    "CLC-501",
    order=7,
    prerequisite="investment-philosophies",
    track="valuation-investing",
    title="The Corporate Life Cycle",
    short_title="Life Cycle",
    level="Advanced",
    hours="2 hrs",
    tagline=(
        "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and "
        "the investors it attracts all change as it ages."
    ),
    outcome=(
        "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation "
        "and story fit that stage, drawing on all six earlier classes."
    ),
    lessons=(
        _lesson(
            "clc-01-six-stage-life-cycle-framework",
            "The Six-Stage Corporate Life Cycle Framework",
            summary=(
                "Every business is born, grows up, matures and eventually declines. Learn the six stages of the "
                "corporate life cycle, how revenue growth, margins, reinvestment and cash flows change from one stage "
                "to the next, and how to tell which stage a company is in."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Birth to Decline Across Every Firm",
                    objective=(
                        "Name the six stages of the corporate life cycle, from start-up to decline, and describe how "
                        "revenues, operating margins, reinvestment and free cash flow behave in each one."
                    ),
                    query="corporate life cycle six phases startup young growth mature stable decline examples",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Select each stage from Startup to Decline to trace how growth fades, margins peak, and free cash flow turns positive."
                    ),
                    takeaway=(
                        "A business moves through six stages, from start-up through young, high and mature growth to "
                        "mature stable and decline, as revenue growth fades from very high to negative, margins peak "
                        "in maturity and free cash flow turns positive once reinvestment slows."
                    ),
                ),
                _step(
                    "How Cash Flows Shift by Stage",
                    objective=(
                        "Trace how free cash flow moves from cash burn in a start-up, through positive earnings with "
                        "heavy reinvestment, to peak cash flow in maturity and cash boosted by divestitures in "
                        "decline."
                    ),
                    query="free cash flow life cycle startup negative reinvestment peak mature divest decline",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate across a firm's life-cycle cash flows to see how much value rests on mature years."
                    ),
                    takeaway=(
                        "Net income turns positive before free cash flow to equity, because growing firms keep "
                        "reinvesting; free cash flow peaks in maturity as reinvestment drops off, and in decline "
                        "divestitures can lift it above net income, as at Kraft Heinz."
                    ),
                ),
                _step(
                    "Matching Metrics to Life-Cycle Stage",
                    objective=(
                        "Place a company in its stage from its revenue growth and operating margins, and match each "
                        "stage to the pricing metric investors use, from users early on to book value in decline."
                    ),
                    query="revenue growth operating margins best measure life cycle pricing metrics multiples stage",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare Startup, Young growth, Mature stable, and Decline to see why pricing metrics shift from users to book value."
                    ),
                    takeaway=(
                        "Revenue growth and margins best reveal a company's stage, and the stage sets the pricing "
                        "metric: users or market size for start-ups, revenues for young growth, earnings for mature "
                        "growth, enterprise value for mature stable firms and book value in decline."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "six life-cycle stages",
                    "cash flows by stage",
                    "placing a company in its stage",
                    "pricing metrics by stage",
                ),
            ),
        ),
        _lesson(
            "clc-02-startups-young-growth-firms",
            "Start-Ups & Young Growth Companies",
            summary=(
                "Start-ups and young companies have little history, lose money and burn cash, so their value rests on "
                "a story about what they could become. See how that story becomes valuation inputs, why so many young "
                "businesses fail and how venture capitalists price them, and what fast revenue growth costs in "
                "reinvestment."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Story Over Spreadsheets",
                    objective=(
                        "Explain why a young company's valuation has to start with a story, and connect each part of "
                        "that story, from market size and competitive advantages to risk, to the input it changes."
                    ),
                    query=(
                        "story valuation inputs big market revenues competitive advantages margins reinvestment risk "
                        "failure"
                    ),
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how a young firm's story translates into growth, margins, and value, and spot why stories without numbers fail."
                    ),
                    takeaway=(
                        "Every part of a young company's story belongs in one input, market size in revenues, "
                        "competitive advantages in margins, capital-light scaling in reinvestment and risk in the cost "
                        "of capital and failure risk, because a story without numbers is a fairy tale."
                    ),
                ),
                _step(
                    "Survival Risk & Venture Financing",
                    objective=(
                        "Describe how often young businesses fail, why venture capital payoffs are so skewed, and how "
                        "venture capitalists fold failure risk into high target rates instead of measuring it "
                        "directly."
                    ),
                    query="start-ups failure rate survive years venture capital target rates skewed payoff",
                    widget="DistributionChart",
                    experiment=(
                        "Pull skewness right and widen spread to see how a few huge winners offset widespread startup failures in venture portfolios."
                    ),
                    takeaway=(
                        "Young businesses fail often (almost 75% of US businesses started in 2006 were gone by 2021), "
                        "so venture payoffs hinge on a few big winners, and venture capitalists price that risk with "
                        "made-up start-up target rates of 50% to 70%."
                    ),
                ),
                _step(
                    "High Growth With Negative Cash Flow",
                    objective=(
                        "Explain how a young firm can compound revenues at high rates while losing money and burning "
                        "cash, and why its growth rate has to fall as it gets larger."
                    ),
                    query="high growth firms revenue growth larger negative margins reinvestment sales to capital",
                    widget="CompoundGrowthVisualizer",
                    experiment=(
                        "Compare 40% versus 20% revenue compounding over ten years to test what market size a young firm's growth would require."
                    ),
                    takeaway=(
                        "Revenues compound fast from a small base but growth must slow as a firm gets larger, and each "
                        "added dollar of revenue needs reinvestment (the revenue change divided by sales to capital), "
                        "so young firms burn cash until margins turn positive."
                    ),
                ),
                _step(
                    "Reading Early-Stage Slides",
                    objective=(
                        "Read a slide on young growth businesses and pick out the clues to how such a firm will do as "
                        "it grows, from its expenses and unit economics to stock-based pay and dilution."
                    ),
                    query=(
                        "young growth business model unit economics stock based compensation capital infusions dilution"
                    ),
                    widget="SlideDeckViewer",
                    experiment=(
                        "Inspect the young growth slide to spot clues on unit economics, growth expenses, and how new funding dilutes founders."
                    ),
                    takeaway=(
                        "With a young growth firm, look past headline revenue growth to whether expenses are driven by "
                        "growth or by current sales, whether each extra unit sold is profitable, and how much "
                        "stock-based pay and new capital dilute the owners."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "story to valuation inputs",
                    "failure risk and venture capital",
                    "growth with negative cash flows",
                    "reading young growth firms",
                ),
            ),
        ),
        _lesson(
            "clc-03-scaling-transitions-growth-financing",
            "Scaling Up, Transitions & Growth Financing",
            summary=(
                "Young businesses that survive must prove their business model can make money and then decide whether, "
                "and how fast, to scale up. Learn the bar mitzvah moment and the scaling-up test, why debt capacity "
                "grows only as earnings grow, and why growth creates value only when the return on capital beats the "
                "cost of capital."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Surviving the Bar Mitzvah Moment",
                    objective=(
                        "Describe the transitions a young business must survive, the bar mitzvah moment when its "
                        "business model proves it can make money and the scaling-up test that trades control for "
                        "capital."
                    ),
                    query="bar mitzvah moment business model scaling up test transitions young growth",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Compare Young growth, High growth, and Mature growth to see when a firm proves profitability and trades control for scale."
                    ),
                    takeaway=(
                        "At the bar mitzvah moment a young company's business model proves it can make money, and the "
                        "scaling-up test that follows forces founders to trade ownership and control for capital, so "
                        "some successful businesses never scale up."
                    ),
                ),
                _step(
                    "Shifting From Equity to Debt Capacity",
                    objective=(
                        "Explain why young firms should fund growth with equity, and how debt capacity and the optimal "
                        "debt ratio rise as earnings grow large relative to a firm's value."
                    ),
                    query="optimal mix debt equity cost of capital beta debt ratio life cycle",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Slide the debt ratio upward to see why low-earning young firms belong near zero debt while mature earnings support borrowing."
                    ),
                    takeaway=(
                        "Debt capacity comes from earnings, so the optimal debt ratio rises as firms age: 0% for "
                        "Airbnb, whose operating income is 0.64% of its enterprise value, 20% for Adobe and 50% for "
                        "Kraft Heinz, whose operating income is almost 8% of its enterprise value."
                    ),
                ),
                _step(
                    "Reinvestment Discipline & ROIC",
                    objective=(
                        "Calculate how much growth a firm buys with its reinvestment, and explain why growth creates "
                        "value only when the return on capital stays above the cost of capital."
                    ),
                    query="growth trade off reinvestment return on capital greater than cost of capital value",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Raise Reinvestment rate with strong and then weak Return on capital to see when scaling creates or destroys value."
                    ),
                    takeaway=(
                        "Growth is a trade-off, bought with reinvestment that cuts free cash flow today, and it "
                        "creates value only when the return on capital beats the cost of capital, a bar that 57% of "
                        "the world's companies missed in 2021."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "bar mitzvah moment and scaling up",
                    "debt capacity across stages",
                    "reinvestment and return on capital",
                ),
            ),
        ),
        _lesson(
            "clc-04-mature-cash-cows-dividends",
            "Mature Cash Cows, Dividends & Valuation Stability",
            summary=(
                "Mature companies have stable margins, steady earnings and more cash than they can reinvest well, so "
                "their value depends heavily on how they borrow and what they do with that cash. Learn why debt "
                "capacity peaks here, how much cash a firm can afford to return, how to value it, and why change often "
                "comes from outside."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Peak Operating Margins & Stable Debt",
                    objective=(
                        "Explain why mature firms, with stable margins and steady earnings, reach their greatest debt "
                        "capacity, and why inertia leaves many of them borrowing less than they could."
                    ),
                    query="mature companies stable margins debt capacity maximized inertia optimal debt",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Slide the debt ratio toward minimum WACC to see the value mature firms forfeit when inertia keeps borrowing low."
                    ),
                    takeaway=(
                        "Mature firms pair low growth with stable margins and large earnings, so debt capacity peaks "
                        "at this stage, yet inertia keeps many from using it, leaving their cost of capital higher and "
                        "their value lower than they could be."
                    ),
                ),
                _step(
                    "Returning Cash Without Destroying Value",
                    objective=(
                        "Measure a firm's potential dividends as free cash flow to equity, and judge whether its "
                        "dividends and buybacks return about that much, more than it can afford, or less."
                    ),
                    query="dividend decision free cash flow equity potential dividends cash returned buybacks Adobe",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Walk from Adobe's net income through depreciation, capital spending, and working capital to see its true cash-return capacity."
                    ),
                    takeaway=(
                        "Free cash flow to equity is a firm's potential dividend, so a mature firm should return about "
                        "that much, sustainable amounts as dividends and the rest as buybacks, since paying out more, "
                        "as 63% of companies worldwide did in 2021, drains cash."
                    ),
                ),
                _step(
                    "Mature Firm DCF & Multiples",
                    objective=(
                        "Value a mature firm with a terminal value that assumes stable growth, average risk and "
                        "matching reinvestment, and explain how to price it against peers with multiples."
                    ),
                    query=(
                        "mature companies stable growth terminal value pricing multiples higher margins returns growth"
                    ),
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "Adjust Stable growth rate and shorten Years to terminal year to see how terminal assumptions dominate a mature firm's value."
                    ),
                    takeaway=(
                        "A mature firm is valued mostly through a terminal value that needs stable growth, "
                        "close-to-average risk and reinvestment consistent with that growth, and when it is priced, "
                        "peers with higher margins, returns on capital and growth should trade at higher multiples."
                    ),
                ),
                _step(
                    "Fighting Corporate Complacency",
                    objective=(
                        "Explain how inertia and a captive board let a mature company keep doing what no longer works, "
                        "and why the push for change usually comes from outside investors such as activists."
                    ),
                    query="mature company inertia bad habits outsider activist investors change management",
                    widget="LectureVideoCard",
                    experiment=(
                        "Watch Damodaran explain why entrenched boards rarely force change and which outside investors push complacent mature firms to adapt."
                    ),
                    takeaway=(
                        "Mature companies drift on inertia, repeating what once worked, and because boards tend to "
                        "rubber-stamp the CEO and most institutional holders simply sell, change usually comes from "
                        "activist investors and hedge funds, often after disappointing operating and stock "
                        "performance."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "debt capacity at mature firms",
                    "free cash flow to equity",
                    "stable growth valuation",
                    "inertia and activist investors",
                ),
            ),
        ),
        _lesson(
            "clc-05-decline-aging-gracefully-capstone",
            "Decline, Aging Gracefully & Complete Finance Capstone",
            summary=(
                "Decline is a stage to manage, not a failure to deny: learn to spot its signs, see how shrinking "
                "through divestitures can still create value, and allow for the real chance of failure. Then pull all "
                "seven classes together and check whether a company is acting its age."
            ),
            minutes=35,
            level="Advanced",
            steps=(
                _step(
                    "Recognizing Structural Decline",
                    objective=(
                        "Identify the signs of structural decline, from revenues that cannot grow even in good times "
                        "to shrinking margins, divestitures, big payouts and heavy debt, and tell them apart from one "
                        "bad year."
                    ),
                    query="declining company signs shrinking revenues margins divestitures large dividends debt load",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Compare Mature stable against Decline on growth, margins, and payouts to tell structural decline apart from one bad year."
                    ),
                    takeaway=(
                        "Structural decline is a lasting pattern, not one bad year: revenues that stagnate or fall "
                        "even in good times, shrinking margins, divestitures, big dividends and buybacks, and debt "
                        "that grows harder to carry as assets earn less than the cost of capital."
                    ),
                ),
                _step(
                    "Shrinking Gracefully & Divesting",
                    objective=(
                        "Value a shrinking business whose cash flows are lifted by divestitures and store closings, "
                        "and explain why its value rests on near-term cash flows adjusted for the chance of failure."
                    ),
                    query="declining firm valuation Bed Bath Beyond revenue drops divestitures distress failure",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Slide the discount rate on Bed Bath & Beyond's shrinking cash flows to see why near-term divestitures drive remaining value."
                    ),
                    takeaway=(
                        "A declining firm can still create value by shrinking, closing its costliest stores and "
                        "selling assets to turn free cash flow positive, but its value must allow for the chance of "
                        "failure, about 24% for Bed Bath & Beyond in 2022."
                    ),
                ),
                _step(
                    "Integrating All 7 Classes Into One Decision",
                    objective=(
                        "Combine the seven classes, from reading statements and measuring risk to corporate finance, "
                        "valuation and investment philosophy, into one decision framed by where a company stands in "
                        "its life cycle."
                    ),
                    query=(
                        "unifying theory life cycle accounting ratios corporate finance valuation investment "
                        "philosophies"
                    ),
                    widget="ConceptBreakdownMap",
                    experiment=(
                        "Explore how a firm's life-cycle stage unites corporate finance, valuation, and investing choices, and spot the cost of denial."
                    ),
                    takeaway=(
                        "The life cycle ties the seven classes together: the statements reveal a company's stage, and "
                        "that stage decides which corporate finance decision matters most, how cash flows, growth and "
                        "risk turn into value, which pricing ratio works and which investment philosophy fits."
                    ),
                ),
                _step(
                    "Capstone Synthesis Check",
                    objective=(
                        "Judge whether a company is acting its age by checking that its investing, financing and cash "
                        "return choices and its story all fit its stage of the life cycle."
                    ),
                    query="acting your age young company debt mature acquisitions declining acceptance return cash",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Identify which of the four companies is acting its age across the life cycle before checking the capstone explanation."
                    ),
                    takeaway=(
                        "Acting your age ties the course together: young firms invest and fund with equity, mature "
                        "firms borrow more and return cash, and declining firms shrink and pay out, while denial, "
                        "desperation and chasing lost youth destroy value at any stage."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "signs of structural decline",
                    "valuing a shrinking business",
                    "integrating the seven classes",
                    "acting your age",
                ),
            ),
        ),
    ),
)

COURSES: tuple[CourseSpec, ...] = (
    _ACCOUNTING,
    _STATISTICS,
    _FOUNDATIONS_OF_FINANCE,
    _CORPORATE_FINANCE,
    _VALUATION,
    _INVESTMENT_PHILOSOPHIES,
    _CORPORATE_LIFE_CYCLE,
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
    """The course with this slug (one of the seven), or None."""
    return _COURSE_BY_SLUG.get(slug)


def get_course(slug: str) -> CourseSpec:
    """The course with this slug. Raises KeyError for an unknown slug."""
    course = _COURSE_BY_SLUG.get(slug)
    if course is None:
        raise KeyError(f"unknown course {slug!r}; the courses are {', '.join(_COURSE_BY_SLUG)}")
    return course


def find_lesson(lesson_id: str) -> LessonSpec | None:
    """The lesson with this id, or None."""
    return LESSONS.get(lesson_id)


def get_lesson(lesson_id: str) -> LessonSpec:
    """The lesson with this id. Raises KeyError for an unknown id."""
    lesson = LESSONS.get(lesson_id)
    if lesson is None:
        raise KeyError(f"unknown lesson {lesson_id!r}; a lesson id looks like 'acc-01-financial-statements-overview'")
    return lesson


def courses_for_track(track_id: str) -> tuple[CourseSpec, ...]:
    """The track's courses, in catalog order. Raises KeyError for an unknown track."""
    return tuple(_COURSE_BY_SLUG[slug] for slug in get_track(track_id).course_slugs)


def lessons_for_course(slug: str) -> tuple[LessonSpec, ...]:
    """The course's five to eight lessons, in order. Raises KeyError for an unknown course."""
    return get_course(slug).lessons


def course_for_lesson(lesson_id: str) -> CourseSpec:
    """The course a lesson belongs to. Raises KeyError for an unknown lesson."""
    return _COURSE_BY_LESSON[get_lesson(lesson_id).id]


def track_for_course(slug: str) -> CourseTrackSpec:
    """The track a course belongs to. Raises KeyError for an unknown course."""
    return _TRACK_BY_COURSE[get_course(slug).slug]


def ordered_lesson_ids() -> tuple[str, ...]:
    """Every lesson id in catalog order: Course 1 to Course 7 (the tracks' order), each course's lessons in order."""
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
        raise KeyError(
            f"unknown concept step {step_id!r}; a step id looks like 'acc-01-financial-statements-overview--s1'"
        )
    return step


def lesson_for_step(step_id: str) -> LessonSpec:
    """The lesson that owns a concept step id or a mastery test (exam) step id. Raises KeyError for an unknown id."""
    found = _STEP_BY_ID.get(step_id)
    if found is not None:
        return found[0]
    lesson = _LESSON_BY_EXAM.get(step_id)
    if lesson is None:
        raise KeyError(
            f"unknown step {step_id!r}; a step id looks like 'acc-01-financial-statements-overview--s1' or '...--exam'"
        )
    return lesson


def total_lessons() -> int:
    """How many lessons the catalog has (47)."""
    return len(LESSONS)


def total_steps() -> int:
    """How many concept steps the catalog has, across every lesson (the mastery tests are not counted)."""
    return len(_STEP_BY_ID)


# ---------------------------------------------------------------------------------------------------------------
# Teaching sessions (Python-only retrieval hints for the five single-offering courses)
# ---------------------------------------------------------------------------------------------------------------
# Never modifies ``assessment.postclass_sessions`` (synced 1:1 with web/src/lib/curriculum/curriculum.ts). Multi-offering
# courses (corporate-finance, valuation) unify several offerings with distinct session numberings, so they stay empty.

LESSON_TEACHING_SESSIONS: Mapping[str, tuple[str, ...]] = MappingProxyType(
    {
        # Accounting (Course 1, 8 paced beginner-first lessons)
        "acc-01-financial-statements-overview": ("1", "2", "2A"),
        "acc-02-cash-vs-profit": ("2", "2A", "4", "4A"),
        "acc-03-income-statement": ("2", "2A"),
        "acc-04-balance-sheet": ("3", "3A"),
        "acc-05-cash-flow-statement": ("4", "4A"),
        "acc-06-how-statements-connect": ("3", "4", "4A"),
        "acc-07-fixing-accounting": ("5", "5A"),
        "acc-08-ratios-and-real-filings": ("6", "6A"),
        # Statistics (Course 2, 6 lessons)
        "stat-01-data-and-sampling": ("1", "2", "2A"),
        "stat-02-descriptive-statistics": ("3", "3A"),
        "stat-03-distributions-and-tails": ("4", "4A"),
        "stat-04-correlation-and-regression": ("5", "5A", "5B"),
        "stat-05-probability-expected-value": ("6", "6A"),
        "stat-06-simulation-and-uncertainty": ("6B",),
        # Foundations of Finance (Course 3, 6 lessons)
        "fin-01-first-steps-business-structure": ("1", "2", "3"),
        "fin-02-understanding-measuring-risk": ("4", "5"),
        "fin-03-time-value-of-money": ("6",),
        "fin-04-valuing-bonds-and-yields": ("7",),
        "fin-05-equity-and-option-basics": ("8", "9"),
        "fin-06-inflation-rates-currencies": ("10", "11", "12"),
        # Investment Philosophies (Course 6, 6 lessons)
        "inv-01-risk-trading-costs-efficiency": ("1", "2", "3", "4", "5", "6", "7", "8"),
        "inv-02-momentum-technical-analysis": ("7", "8", "9", "10", "11"),
        "inv-03-value-investing-contrarian-activist": ("12", "13", "14", "15", "16"),
        "inv-04-growth-investing-ipos-garp": ("17", "18", "19", "20", "21"),
        "inv-05-information-trading-arbitrage": ("22", "23", "24", "25", "26", "27", "28", "29"),
        "inv-06-market-timing-indexing-alternatives": (
            "30",
            "31",
            "32",
            "33",
            "34",
            "35",
            "36",
            "37",
            "38",
            "39",
            "40",
            "41",
            "42",
        ),
        # The Corporate Life Cycle (Course 7, 5 lessons)
        "clc-01-six-stage-life-cycle-framework": ("1", "2", "3"),
        "clc-02-startups-young-growth-firms": ("2", "9", "10", "11", "15"),
        "clc-03-scaling-transitions-growth-financing": ("2", "4", "7", "11", "12"),
        "clc-04-mature-cash-cows-dividends": ("2", "8", "12", "16", "18"),
        "clc-05-decline-aging-gracefully-capstone": ("1", "13", "17", "19", "20"),
    }
)

STEP_TEACHING_SESSIONS: Mapping[str, tuple[str, ...]] = MappingProxyType(
    {
        "acc-01-financial-statements-overview--s1": ("1",),
        "acc-01-financial-statements-overview--s2": ("1",),
        "acc-01-financial-statements-overview--s3": ("1", "2"),
        "acc-01-financial-statements-overview--s4": ("2A", "3A"),
        "acc-02-cash-vs-profit--s1": ("2",),
        "acc-02-cash-vs-profit--s2": ("2", "3"),
        "acc-02-cash-vs-profit--s3": ("2", "2A"),
        "acc-02-cash-vs-profit--s4": ("4A",),
        "acc-03-income-statement--s1": ("2A",),
        "acc-03-income-statement--s2": ("2",),
        "acc-03-income-statement--s3": ("2A", "6", "6A"),
        "acc-03-income-statement--s4": ("2", "2A"),
        "acc-03-income-statement--s5": ("2", "2A"),
        "acc-04-balance-sheet--s1": ("3A",),
        "acc-04-balance-sheet--s2": ("3",),
        "acc-04-balance-sheet--s3": ("3", "4"),
        "acc-04-balance-sheet--s4": ("3A",),
        "acc-04-balance-sheet--s5": ("3", "3A"),
        "acc-05-cash-flow-statement--s1": ("4",),
        "acc-05-cash-flow-statement--s2": ("4A",),
        "acc-05-cash-flow-statement--s3": ("4",),
        "acc-05-cash-flow-statement--s4": ("4", "4A"),
        "acc-06-how-statements-connect--s1": ("3", "4"),
        "acc-06-how-statements-connect--s2": ("4A",),
        "acc-06-how-statements-connect--s3": ("3", "4"),
        "acc-06-how-statements-connect--s4": ("3", "4"),
        "acc-07-fixing-accounting--s1": ("5",),
        "acc-07-fixing-accounting--s2": ("5", "5A"),
        "acc-07-fixing-accounting--s3": ("5",),
        "acc-07-fixing-accounting--s4": ("5A",),
        "acc-08-ratios-and-real-filings--s1": ("6", "6A"),
        "acc-08-ratios-and-real-filings--s2": ("6", "6A"),
        "acc-08-ratios-and-real-filings--s3": ("6", "6A"),
        "acc-08-ratios-and-real-filings--s4": ("2A", "3A", "4A"),
        "fin-02-understanding-measuring-risk--s4": ("7",),
        "fin-05-equity-and-option-basics--s1": ("8",),
        "fin-05-equity-and-option-basics--s3": ("9",),
        "fin-06-inflation-rates-currencies--s1": ("10",),
        "fin-06-inflation-rates-currencies--s2": ("11",),
        "fin-06-inflation-rates-currencies--s3": ("12",),
    }
)


def preferred_sessions_for_step(step_id: str) -> tuple[str, ...]:
    """Preferred teaching session keys for ``step_id`` in single-offering courses, else ``()``."""
    if step_id in STEP_TEACHING_SESSIONS:
        return STEP_TEACHING_SESSIONS[step_id]
    found = _STEP_BY_ID.get(step_id)
    if found is None:
        return ()
    return LESSON_TEACHING_SESSIONS.get(found[0].id, ())


# ---------------------------------------------------------------------------------------------------------------
# Graph checks
# ---------------------------------------------------------------------------------------------------------------


def validate_catalog(tracks: Sequence[CourseTrackSpec] = TRACKS, courses: Sequence[CourseSpec] = COURSES) -> None:
    """Check the curriculum graph beyond what each model validates on its own; raise CatalogError listing every
    problem. The rules: the three tracks in order; each of the seven courses in exactly one track, the courses in
    track order, numbered 1..7 in that order, each after the first requiring the one before it; unique course codes
    and ids; prerequisites that are earlier lessons of the same course or track; concept-step widgets (never the
    exam's) and named presets, a preset exactly on ValuationCalculator steps."""
    problems = _track_problems(tracks, courses) + _sequence_problems(courses)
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
    missing = [slug for slug in COURSE_CORPUS_MODULES if slug not in listed]
    if missing:
        problems.append(f"courses in no track: {missing}")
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


def _sequence_problems(courses: Sequence[CourseSpec]) -> list[str]:
    """Course 1 to Course N in catalog order, each after the first requiring the one before it (v2 SPEC 6.3)."""
    problems: list[str] = []
    orders = [course.order for course in courses]
    if orders != list(range(1, len(courses) + 1)):
        problems.append(f"the courses must be numbered 1..{len(courses)} in catalog order, got {orders}")
    previous: str | None = None
    for course in courses:
        if course.prerequisite_course_slug != previous:
            problems.append(f"course {course.slug} must require {previous!r}, not {course.prerequisite_course_slug!r}")
        previous = course.slug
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
