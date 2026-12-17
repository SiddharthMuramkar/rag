"""The canonical 7-course, 45-lesson curriculum (v2 SPEC 5.2), in ragbot/course/catalog.py and the web syllabus.

- The courses, lessons and concept steps are exactly the SPEC's table: slugs, codes, orders 1..7 (each course after
  the first requiring the one before it), tracks, unified corpus modules, lesson ids and titles, step titles, widgets
  and calculator presets, and post-class sessions.
- Every step shows its SPEC widget, the three beginner-first visuals of SPEC 8 included (ConceptBreakdownMap,
  DistributionChart, CompoundGrowthVisualizer); no step is left on the stand-in V2-M5 gave it.
- Every step's retrieval query returns at least two grounded chunks: teaching material of the step's own course
  corpus, under its unified course scope (``course_session_filters``), as LocalCorpusRetriever ranks it.
- Every post-class session key of Courses 1-6 holds at least one real keyed multiple-choice question; the Corporate
  Life Cycle (Course 7) has no post-class bank.
- web/src/lib/curriculum/curriculum.ts lists the same courses, lessons, steps, widgets and sessions.
"""

from __future__ import annotations

from typing import NamedTuple

import pytest

from ragbot.a2ui_contract import WIDGET_NAMES
from ragbot.config import REPO_ROOT
from ragbot.corpus_index import canonical_module
from ragbot.course import catalog
from ragbot.course.models import LESSON_DOC_TYPES
from ragbot.course.postclass_loader import has_postclass, items_for_course
from ragbot.course.service import is_keyed
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, course_session_filters
from ragbot.retrieval.local import LocalCorpusRetriever
from tests.test_contract_sync import python_curriculum, ts_curriculum

MIN_GROUNDED_CHUNKS = 2  # v2 SPEC 5.2: every step's query retrieves at least two grounded chunks
CATALOG_PY = REPO_ROOT / "ragbot" / "course" / "catalog.py"

# The beginner-first visuals of SPEC 8 and how many SPEC steps teach with each across Courses 1-7.
BEGINNER_VISUALS = {"ConceptBreakdownMap": 19, "DistributionChart": 14, "CompoundGrowthVisualizer": 8}


class SpecLesson(NamedTuple):
    id: str
    title: str
    postclass_sessions: tuple[str, ...]
    steps: tuple[tuple[str, str], ...]  # (title, widget), a calculator as "ValuationCalculator:<preset>"


class SpecCourse(NamedTuple):
    order: int
    slug: str
    code: str
    title: str
    prerequisite: str | None
    track: str
    corpus_modules: tuple[str, ...]
    lessons: tuple[SpecLesson, ...]


# v2 SPEC 5.2, verbatim.
SPEC_COURSES: tuple[SpecCourse, ...] = (
    SpecCourse(
        1,
        "accounting",
        "ACC-101",
        "Accounting",
        None,
        "foundations",
        ("accounting",),
        (
            SpecLesson(
                "acc-01-financial-statements-overview",
                "First Look: What Accounting Actually Records",
                (),
                (
                    ("Why Accountants Are Historians", "PredictCheckCard"),
                    ("Three Plain Questions: Own, Owe, Made", "ClassifySortActivity"),
                    ("The Three Financial Scorecards", "ClassifySortActivity"),
                    ("Read Coca-Cola's First Real Filing", "FinancialStatementViewer"),
                ),
            ),
            SpecLesson(
                "acc-02-cash-vs-profit",
                "Cash vs. Profit: Why Bank Cash and Profit Disagree",
                ("2",),
                (
                    ("Credit Sales: Earned Today, Paid Later", "PredictCheckCard"),
                    ("Buying Gear vs. Using Gear Over Years", "PredictCheckCard"),
                    ("Gift Cards, Stock on Shelves, and Bills You Owe", "ClassifySortActivity"),
                    ("Watch Profit and Cash Split at Netflix", "FinancialStatementViewer"),
                ),
            ),
            SpecLesson(
                "acc-03-income-statement",
                "The Income Statement: How Profit Is Built Layer by Layer",
                ("2", "2A"),
                (
                    ("From Sales to Gross Profit (Peloton)", "FinancialStatementViewer"),
                    ("Running Costs and Operating Income", "ClassifySortActivity"),
                    ("Operations vs. Borrowing: Coca-Cola's Bottom Line", "FinancialStatementViewer"),
                    ("Tracing Margins Down the Income Statement", "FinancialStatementBridge"),
                    ("One-Time Surprises vs. Young Growth Losses", "PredictCheckCard"),
                ),
            ),
            SpecLesson(
                "acc-04-balance-sheet",
                "The Balance Sheet: What a Company Owns, Owes, and Actually Built",
                ("3", "3A"),
                (
                    ("Short-Term vs. Long-Term Items (Coca-Cola)", "FinancialStatementViewer"),
                    ("The Balance Sheet Always Balances — On Book Value", "PredictCheckCard"),
                    ("Non-Cash Working Capital: Cash Tied Up in Daily Operations", "PredictCheckCard"),
                    ("Why Negative Book Equity Isn't Bankruptcy (Peloton)", "FinancialStatementViewer"),
                    ("Intangibles, Amortization, and What Goodwill Really Is", "PredictCheckCard"),
                ),
            ),
            SpecLesson(
                "acc-05-cash-flow-statement",
                "The Cash Flow Statement: Following Every Dollar",
                ("4",),
                (
                    ("Three Cash Buckets: Operations, Investing, Financing", "ClassifySortActivity"),
                    ("From Profit to Operating Cash Flow and CapEx (Netflix)", "FinancialStatementViewer"),
                    ("Free Cash Flow vs. EBITDA", "PredictCheckCard"),
                    ("Cash Flow Across a Company's Life", "FinancialStatementViewer"),
                ),
            ),
            SpecLesson(
                "acc-06-how-statements-connect",
                "How the Three Financial Statements Lock Together",
                ("3", "4"),
                (
                    ("Trace One Sale and Machine Purchase Across All Three", "FinancialStatementViewer"),
                    ("How Net Income Feeds Equity & Cash Closes (Coca-Cola)", "FinancialStatementViewer"),
                    ("The Working Capital Cash Trap", "PredictCheckCard"),
                    ("The Equipment Roll-Forward Link", "PredictCheckCard"),
                ),
            ),
            SpecLesson(
                "acc-07-fixing-accounting",
                "Fixing Accounting Distortions Like an Analyst",
                ("4A", "5"),
                (
                    ("Why Accountants Expense Research & Development Like Rent", "PredictCheckCard"),
                    ("Capitalizing R&D Back Into Operating Income and Assets", "PredictCheckCard"),
                    ("Converting Operating Leases Into Real Debt", "PredictCheckCard"),
                    ("Stock-Based Compensation Reality (Peloton)", "FinancialStatementViewer"),
                ),
            ),
            SpecLesson(
                "acc-08-ratios-and-real-filings",
                "Judging Any Real Company With Ratios and Filings",
                ("6",),
                (
                    ("Can They Pay Tomorrow's Bills? Liquidity (Coca-Cola)", "FinancialStatementViewer"),
                    ("Surviving Debt Over the Long Haul: Solvency (Netflix)", "FinancialStatementViewer"),
                    ("How Hard Each Dollar Works: ROE, ROIC, and Turnover", "PredictCheckCard"),
                    ("Capstone: Read Netflix's Full Three Filings Yourself", "FinancialStatementViewer"),
                ),
            ),
        ),
    ),
    SpecCourse(
        2,
        "statistics",
        "STAT-102",
        "Statistics",
        "accounting",
        "foundations",
        ("statistics",),
        (
            SpecLesson(
                "stat-01-data-and-sampling",
                "Data, Samples & Bias in Financial Markets",
                ("1",),
                (
                    ("Population vs. Sample", "ConceptBreakdownMap"),
                    ("Survivorship & Selection Bias", "FinancialComparisonTable"),
                    ("Cross-Sectional vs. Time-Series Data", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "stat-02-descriptive-statistics",
                "Averages, Spread & What Typical Really Means",
                ("2",),
                (
                    ("Mean vs. Median in Skewed Markets", "DistributionChart"),
                    ("Variance & Standard Deviation", "FormulaBreakdownCard"),
                    ("Arithmetic vs. Geometric Returns", "CompoundGrowthVisualizer"),
                    ("Outliers & Robust Summary Stats", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "stat-03-distributions-and-tails",
                "Distributions, Skewness & Fat Tails",
                ("3",),
                (
                    ("The Normal Bell Curve", "DistributionChart"),
                    ("Skewness & Asymmetric Payoffs", "DistributionChart"),
                    ("Fat Tails & Market Crashes", "FinancialComparisonTable"),
                    ("Reading Financial Histograms", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "stat-04-correlation-and-regression",
                "Covariance, Correlation & Linear Regression",
                ("4",),
                (
                    ("Co-Movement & Diversification", "ConceptBreakdownMap"),
                    ("Correlation Coefficient & R-Squared", "FormulaBreakdownCard"),
                    ("Ordinary Least Squares Slope & Intercept", "SensitivityMatrix"),
                    ("Regression Pitfalls & Spurious Fits", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "stat-05-probability-expected-value",
                "Probability, Expected Value & Decision Trees",
                ("5B",),
                (
                    ("Discrete & Conditional Probabilities", "ConceptBreakdownMap"),
                    ("Expected Value vs. Realized Outcomes", "FormulaBreakdownCard"),
                    ("Risk-Adjusted Payoff Scenarios", "DistributionChart"),
                ),
            ),
            SpecLesson(
                "stat-06-simulation-and-uncertainty",
                "Monte Carlo Simulation & Living With Uncertainty",
                ("6", "6B"),
                (
                    ("Point Estimates vs. Ranges", "ConceptBreakdownMap"),
                    ("Picking Input Distributions", "DistributionChart"),
                    ("Interpreting Simulation Output", "SensitivityMatrix"),
                    ("Avoiding False Precision", "LectureVideoCard"),
                ),
            ),
        ),
    ),
    SpecCourse(
        3,
        "foundations-of-finance",
        "FIN-103",
        "Foundations of Finance",
        "statistics",
        "foundations",
        ("foundations-of-finance",),
        (
            SpecLesson(
                "fin-01-first-steps-business-structure",
                "First Steps in Finance & Business Decisions",
                ("2", "3"),
                (
                    ("The Financial Balance Sheet View", "ConceptBreakdownMap"),
                    ("Investment, Financing & Dividend Decisions", "FinancialStatementBridge"),
                    ("Sole Proprietorship vs. Corporation", "FinancialComparisonTable"),
                ),
            ),
            SpecLesson(
                "fin-02-understanding-measuring-risk",
                "What Is Risk? Diversification & Risk Models",
                ("4", "5"),
                (
                    ("Risk as Danger + Opportunity", "ConceptBreakdownMap"),
                    ("Firm-Specific vs. Market Risk", "DistributionChart"),
                    ("CAPM & Expected Return Intuition", "ValuationCalculator:capm_beta"),
                    ("Measuring Default Risk", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "fin-03-time-value-of-money",
                "Time Value of Money: Compounding & Discounting",
                ("6", "7"),
                (
                    ("Why a Dollar Today Beats a Dollar Tomorrow", "CompoundGrowthVisualizer"),
                    ("Present Value & Future Value", "ValuationCalculator:tvm_pv_fv"),
                    ("Annuities & Perpetuities", "CashFlowTimelineChart"),
                    ("Compounding Frequency & Effective Rates", "FormulaBreakdownCard"),
                ),
            ),
            SpecLesson(
                "fin-04-valuing-bonds-and-yields",
                "Valuing Bonds, Yields & Interest Rate Risk",
                ("8", "9"),
                (
                    ("Anatomy of a Bond", "ConceptBreakdownMap"),
                    ("Pricing Coupon Bonds", "ValuationCalculator:bond_valuation"),
                    ("Yield to Maturity & Price-Yield Sensitivity", "SensitivityMatrix"),
                    ("Credit Spreads & Duration", "CashFlowTimelineChart"),
                ),
            ),
            SpecLesson(
                "fin-05-equity-and-option-basics",
                "Equity Valuation & Option Thinking Basics",
                ("10", "11"),
                (
                    ("Dividend Discount Intuition", "CashFlowTimelineChart"),
                    ("Earnings Growth & Intrinsic Value", "CompoundGrowthVisualizer"),
                    ("Calls, Puts & Asymmetric Upside", "DistributionChart"),
                    ("Equity as an Option", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "fin-06-inflation-rates-currencies",
                "Inflation, Interest Rates & Global Currencies",
                ("12",),
                (
                    ("Nominal vs. Real Cash Flows", "FormulaBreakdownCard"),
                    ("Fisher Equation & Purchasing Power", "CompoundGrowthVisualizer"),
                    ("Exchange Rates & Currency Consistency", "FinancialComparisonTable"),
                ),
            ),
        ),
    ),
    SpecCourse(
        4,
        "corporate-finance",
        "CF-201",
        "Corporate Finance",
        "foundations-of-finance",
        "corporate-finance",
        (
            "corporate-finance-online",
            "corporate-finance-mba-2025",
            "corporate-finance-ug-2016",
            "corporate-finance-exec-2016",
        ),
        (
            SpecLesson(
                "cf-01-objective-function-governance",
                "The Objective Function & Corporate Governance",
                ("1", "2", "3", "4"),
                (
                    ("Why Maximize Firm Value", "ConceptBreakdownMap"),
                    ("Managers vs. Stockholders Agency Costs", "FinancialComparisonTable"),
                    ("Bondholders, Markets & Social Costs", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "cf-02-risk-free-rates-erp",
                "Risk-Free Rates & Equity Risk Premiums",
                ("5", "6", "7", "8"),
                (
                    ("What Makes an Asset Truly Risk-Free", "ConceptBreakdownMap"),
                    ("Historical vs. Implied Equity Risk Premium", "FinancialComparisonTable"),
                    ("Country Risk Premiums", "FormulaBreakdownCard"),
                    ("Building Expected Equity Return", "ValuationCalculator:capm_beta"),
                ),
            ),
            SpecLesson(
                "cf-03-regression-bottom-up-betas",
                "Regression Betas vs. Bottom-Up Betas",
                ("9", "10", "11", "12"),
                (
                    ("Reading a Market Regression Beta", "SlideDeckViewer"),
                    ("Why Regression Betas Are Noisy", "DistributionChart"),
                    ("Unlevering & Relevering Bottom-Up Betas", "FormulaBreakdownCard"),
                    ("Operating Leverage & Beta Drivers", "ValuationCalculator:capm_beta"),
                ),
            ),
            SpecLesson(
                "cf-04-cost-of-debt-and-wacc",
                "Cost of Debt, Synthetic Ratings & WACC",
                ("13", "14", "15", "16"),
                (
                    ("Synthetic Ratings from Interest Coverage", "FinancialComparisonTable"),
                    ("Pre-Tax vs. After-Tax Cost of Debt", "FormulaBreakdownCard"),
                    ("Market Value Weights & WACC", "ValuationCalculator:wacc"),
                    ("WACC Sensitivity to Leverage", "SensitivityMatrix"),
                ),
            ),
            SpecLesson(
                "cf-05-investment-returns-npv-irr",
                "Measuring Investment Returns: NPV, IRR & Hurdle Rates",
                ("17", "18", "19", "20", "21"),
                (
                    ("Accounting Return vs. Cash Flow Return", "FinancialStatementBridge"),
                    ("Incremental Cash Flows & Sunk Costs", "CashFlowTimelineChart"),
                    ("NPV vs. IRR Decision Rules", "ValuationCalculator:npv_irr"),
                    ("Side Costs, Synergies & Project Risk", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "cf-06-financing-tradeoff-optimal-mix",
                "The Financing Trade-Off & Optimal Capital Structure",
                ("22", "23", "24", "25", "26"),
                (
                    ("Debt Tax Shield vs. Bankruptcy Distress", "ConceptBreakdownMap"),
                    ("Cost of Capital Curve Across Debt Ratios", "CapitalStructureCurveChart"),
                    ("Minimizing WACC to Maximize Firm Value", "ValuationCalculator:debt_tradeoff"),
                    ("Industry & Peer Comparisons", "FinancialComparisonTable"),
                ),
            ),
            SpecLesson(
                "cf-07-designing-debt-moving-optimal",
                "Designing the Right Debt & Moving to Optimal",
                ("27", "28", "29", "30"),
                (
                    ("Matching Debt Cash Flows to Asset Cash Flows", "ConceptBreakdownMap"),
                    ("Maturity, Currency & Fixed vs. Floating", "FinancialComparisonTable"),
                    ("Gradual vs. Immediate Leverage Shifts", "CapitalStructureCurveChart"),
                ),
            ),
            SpecLesson(
                "cf-08-dividend-policy-returning-cash",
                "Dividend Policy, Buybacks & Returning Cash",
                ("31", "32", "33", "34", "35"),
                (
                    ("Dividends vs. Stock Buybacks", "FinancialComparisonTable"),
                    ("Free Cash Flow to Equity Capacity", "FinancialStatementBridge"),
                    ("Returning Cash vs. Reinvesting", "ValuationCalculator:fcff_reinvestment"),
                    ("Assessing Management's Cash Trust", "LectureVideoCard"),
                ),
            ),
        ),
    ),
    SpecCourse(
        5,
        "valuation",
        "VAL-301",
        "Valuation",
        "corporate-finance",
        "valuation-investing",
        ("valuation-online", "valuation-mba-2025", "valuation-ug-2025", "standalone-videos"),
        (
            SpecLesson(
                "val-01-intrinsic-value-narrative-numbers",
                "Intrinsic Value, Myths & Narrative to Numbers",
                ("1", "2", "3"),
                (
                    ("Three Approaches to Valuation", "ConceptBreakdownMap"),
                    ("Turning a Business Story Into Drivers", "FinancialStatementBridge"),
                    ("Possible, Plausible & Probable Checks", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "val-02-discount-rates-country-risk",
                "Valuation Discount Rates & Operating Consistency",
                ("4", "5", "6"),
                (
                    ("Matching Cash Flow Currency to Discount Rate", "FormulaBreakdownCard"),
                    ("Country Risk Exposure by Revenue", "FinancialComparisonTable"),
                    ("Dynamic WACC as Firms Mature", "ValuationCalculator:wacc"),
                ),
            ),
            SpecLesson(
                "val-03-free-cash-flows-reinvestment",
                "Estimating Free Cash Flows (FCFF) & Reinvestment",
                ("7", "8", "9"),
                (
                    ("Operating Income & Effective vs. Marginal Tax", "FinancialStatementBridge"),
                    ("Net CapEx, R&D & Working Capital", "ValuationCalculator:fcff_reinvestment"),
                    ("Projecting Multi-Year Free Cash Flows", "CashFlowTimelineChart"),
                    ("Quality of Reinvestment", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "val-04-fundamental-growth-terminal-value",
                "Fundamental Growth & Terminal Value Discipline",
                ("10", "11", "12"),
                (
                    ("Growth = Reinvestment Rate x ROIC", "FormulaBreakdownCard"),
                    ("Compounding Growth Over the Forecast Window", "CompoundGrowthVisualizer"),
                    ("Terminal Value & The Stable-Growth Cap", "ValuationCalculator:dcf_tv"),
                    ("DCF Sensitivity to WACC & Terminal Growth", "SensitivityMatrix"),
                ),
            ),
            SpecLesson(
                "val-05-loose-ends-cash-options-distress",
                "Loose Ends: Cash, Debt, Employee Options & Distress",
                ("13", "14", "15"),
                (
                    ("Enterprise Value to Equity Value Bridge", "FinancialStatementBridge"),
                    ("Cash, Cross-Holdings & Debt Market Value", "FormulaBreakdownCard"),
                    ("Employee Stock Options Dilution", "FinancialComparisonTable"),
                    ("Distress Truncation & Survival Probability", "DistributionChart"),
                ),
            ),
            SpecLesson(
                "val-06-relative-valuation-multiples",
                "Relative Valuation & Multiples (PE, EV/EBITDA, PBV)",
                ("16", "17", "18", "19", "19A"),
                (
                    ("Pricing vs. Intrinsic Valuation", "ConceptBreakdownMap"),
                    ("Consistency & Companion Variables", "FinancialComparisonTable"),
                    ("Deconstructing PE & EV/EBITDA", "FormulaBreakdownCard"),
                    ("Controlling for Growth & Risk", "SensitivityMatrix"),
                ),
            ),
            SpecLesson(
                "val-07-young-cyclical-private-firms",
                "Valuing Young, Cyclical, Commodity & Private Firms",
                ("20", "21", "22"),
                (
                    ("Valuing Money-Losing Start-Ups", "CorporateLifeCycleMap"),
                    ("Normalizing Cyclical & Commodity Earnings", "CashFlowTimelineChart"),
                    ("Private Business Illiquidity Discounts", "FinancialComparisonTable"),
                    ("Scenario & Probability Weighting", "DistributionChart"),
                ),
            ),
            SpecLesson(
                "val-08-real-options-synergy-acquisitions",
                "Real Options, Acquisition Synergy & Value Enhancement",
                ("23", "24"),
                (
                    ("Option to Delay, Expand & Abandon", "ConceptBreakdownMap"),
                    ("Valuing Synergy Without Double Counting", "FinancialStatementBridge"),
                    ("Why Acquirers Overpay", "LectureVideoCard"),
                    ("Levers of Value Enhancement", "ValuationCalculator:dcf_tv"),
                ),
            ),
        ),
    ),
    SpecCourse(
        6,
        "investment-philosophies",
        "INV-401",
        "Investment Philosophies",
        "valuation",
        "valuation-investing",
        ("investment-philosophies",),
        (
            SpecLesson(
                "inv-01-risk-trading-costs-efficiency",
                "Risk, Trading Costs & Market Efficiency",
                ("1", "2N", "3N", "4N", "5", "6"),
                (
                    ("What Is an Investment Philosophy", "ConceptBreakdownMap"),
                    ("Bid-Ask Spreads, Price Impact & Taxes", "FormulaBreakdownCard"),
                    ("Weak, Semi-Strong & Strong Efficiency", "FinancialComparisonTable"),
                    ("Why Most Active Funds Trail Benchmarks", "DistributionChart"),
                ),
            ),
            SpecLesson(
                "inv-02-momentum-technical-analysis",
                "Technical Analysis, Momentum & Behavioral Biases",
                ("7", "8", "9", "10", "11", "12", "13"),
                (
                    ("Investor Psychology & Crowd Behavior", "ConceptBreakdownMap"),
                    ("Short-Term Reversals vs. Intermediate Momentum", "CashFlowTimelineChart"),
                    ("Price Patterns & Volume Evidence", "SlideDeckViewer"),
                    ("Trading Cost Drag on Momentum", "ConceptQuizCard"),
                ),
            ),
            SpecLesson(
                "inv-03-value-investing-contrarian-activist",
                "Value Investing: Screeners, Contrarians & Activists",
                ("14", "15", "16", "17", "18", "19", "20", "21"),
                (
                    ("Passive Low-Multiple Screening", "FinancialComparisonTable"),
                    ("Margin of Safety & Value Traps", "ConceptBreakdownMap"),
                    ("Contrarian Bets on Distressed Winners", "DistributionChart"),
                    ("Activist Value Creation", "LectureVideoCard"),
                ),
            ),
            SpecLesson(
                "inv-04-growth-investing-ipos-garp",
                "Growth Investing, Small Caps, IPOs & GARP",
                ("22", "23", "24", "25", "26", "27", "28"),
                (
                    ("Small-Cap & Young-Growth Payoffs", "CompoundGrowthVisualizer"),
                    ("IPO Pop vs. Long-Run Returns", "FinancialComparisonTable"),
                    ("GARP & PEG Ratio Discipline", "FormulaBreakdownCard"),
                    ("Growth Trap Sensitivity", "SensitivityMatrix"),
                ),
            ),
            SpecLesson(
                "inv-05-information-trading-arbitrage",
                "Information Trading, Earnings Surprises & Arbitrage",
                ("29", "30", "31", "32", "33", "34"),
                (
                    ("Post-Earnings Announcement Drift", "CashFlowTimelineChart"),
                    ("Insider Trading & Acquisition Rumors", "SlideDeckViewer"),
                    ("Pure, Near & Speculative Arbitrage", "FinancialComparisonTable"),
                ),
            ),
            SpecLesson(
                "inv-06-market-timing-indexing-alternatives",
                "Market Timing, Passive Indexing & Picking Your Style",
                ("35", "36", "37", "38N", "39N", "40N", "41N", "42N"),
                (
                    ("Why Market Timing Rarely Beats Buy-and-Hold", "CompoundGrowthVisualizer"),
                    ("Low-Cost Indexing Power", "DistributionChart"),
                    ("Matching Philosophy to Your Personality", "FinancialComparisonTable"),
                    ("Building Your Personal Playbook", "ConceptQuizCard"),
                ),
            ),
        ),
    ),
    SpecCourse(
        7,
        "corporate-life-cycle",
        "CLC-501",
        "The Corporate Life Cycle",
        "investment-philosophies",
        "valuation-investing",
        ("corporate-life-cycle",),
        (
            SpecLesson(
                "clc-01-six-stage-life-cycle-framework",
                "The Six-Stage Corporate Life Cycle Framework",
                (),
                (
                    ("Birth to Decline Across Every Firm", "CorporateLifeCycleMap"),
                    ("How Cash Flows Shift by Stage", "CashFlowTimelineChart"),
                    ("Matching Metrics to Life-Cycle Stage", "FinancialComparisonTable"),
                ),
            ),
            SpecLesson(
                "clc-02-startups-young-growth-firms",
                "Start-Ups & Young Growth Companies",
                (),
                (
                    ("Story Over Spreadsheets", "ConceptBreakdownMap"),
                    ("Survival Risk & Venture Financing", "DistributionChart"),
                    ("High Growth With Negative Cash Flow", "CompoundGrowthVisualizer"),
                    ("Reading Early-Stage Slides", "SlideDeckViewer"),
                ),
            ),
            SpecLesson(
                "clc-03-scaling-transitions-growth-financing",
                "Scaling Up, Transitions & Growth Financing",
                (),
                (
                    ("Surviving the Bar Mitzvah Moment", "CorporateLifeCycleMap"),
                    ("Shifting From Equity to Debt Capacity", "CapitalStructureCurveChart"),
                    ("Reinvestment Discipline & ROIC", "ValuationCalculator:fcff_reinvestment"),
                ),
            ),
            SpecLesson(
                "clc-04-mature-cash-cows-dividends",
                "Mature Cash Cows, Dividends & Valuation Stability",
                (),
                (
                    ("Peak Operating Margins & Stable Debt", "CapitalStructureCurveChart"),
                    ("Returning Cash Without Destroying Value", "FinancialStatementBridge"),
                    ("Mature Firm DCF & Multiples", "ValuationCalculator:dcf_tv"),
                    ("Fighting Corporate Complacency", "LectureVideoCard"),
                ),
            ),
            SpecLesson(
                "clc-05-decline-aging-gracefully-capstone",
                "Decline, Aging Gracefully & Complete Finance Capstone",
                (),
                (
                    ("Recognizing Structural Decline", "CorporateLifeCycleMap"),
                    ("Shrinking Gracefully & Divesting", "CashFlowTimelineChart"),
                    ("Integrating All 7 Classes Into One Decision", "ConceptBreakdownMap"),
                    ("Capstone Synthesis Check", "ConceptQuizCard"),
                ),
            ),
        ),
    ),
)


SPEC_LESSONS = [(course, lesson) for course in SPEC_COURSES for lesson in course.lessons]
SPEC_STEPS = [
    (course, lesson, n, title, widget)
    for course, lesson in SPEC_LESSONS
    for n, (title, widget) in enumerate(lesson.steps, start=1)
]


def shown_widget(spec_widget: str) -> tuple[str, str | None]:
    """The widget and preset a SPEC widget cell names (``ValuationCalculator:wacc`` is the calculator's preset)."""
    widget, _, preset = spec_widget.partition(":")
    return widget, preset or None


@pytest.fixture(scope="module")
def retriever() -> LocalCorpusRetriever:
    retriever = LocalCorpusRetriever(REPO_ROOT)
    retriever.load()
    return retriever


# --- the SPEC table ---------------------------------------------------------------------------------------------


def test_seven_courses_in_order_each_requiring_the_one_before() -> None:
    assert len(catalog.COURSES) == len(SPEC_COURSES) == 7
    for course, spec in zip(catalog.COURSES, SPEC_COURSES, strict=True):
        assert (course.order, course.slug, course.code, course.title) == (spec.order, spec.slug, spec.code, spec.title)
        assert (course.prerequisite_course_slug, course.track_id) == (spec.prerequisite, spec.track)
        assert course.corpus_modules == spec.corpus_modules
        assert sorted(name for module in course.corpus_modules for name in MODULE_MAP[module]) == sorted(
            COURSE_CORPUS_MODULES[course.slug]
        )
    assert [course.order for course in catalog.COURSES] == list(range(1, 8))
    assert [slug for track in catalog.TRACKS for slug in track.course_slugs] == [c.slug for c in catalog.COURSES]
    assert [track.code for track in catalog.TRACKS] == ["TRK-01", "TRK-02", "TRK-03"]


def test_forty_seven_lessons_with_the_spec_ids_titles_and_sessions() -> None:
    assert catalog.total_lessons() == len(SPEC_LESSONS) == 47
    for course, spec in zip(catalog.COURSES, SPEC_COURSES, strict=True):
        assert 5 <= len(course.lessons) <= 8
        assert [lesson.id for lesson in course.lessons] == [lesson.id for lesson in spec.lessons]
        assert [lesson.title for lesson in course.lessons] == [lesson.title for lesson in spec.lessons]
        assert [lesson.order for lesson in course.lessons] == list(range(1, len(spec.lessons) + 1))
        for lesson, spec_lesson in zip(course.lessons, spec.lessons, strict=True):
            assert lesson.assessment.postclass_sessions == spec_lesson.postclass_sessions, lesson.id
            assert lesson.assessment.step_id == f"{lesson.id}--exam"
            assert lesson.assessment.question_count in (4, 5)
            assert lesson.assessment.pass_threshold == 0.75


def test_every_step_has_the_spec_title_widget_and_preset() -> None:
    assert 155 <= catalog.total_steps() == len(SPEC_STEPS) <= 185
    for _course, spec_lesson, n, title, spec_widget in SPEC_STEPS:
        step = catalog.get_step(f"{spec_lesson.id}--s{n}")
        assert step.title == title, step.id
        assert (step.target_widget, step.calculator_preset) == shown_widget(spec_widget), step.id


def test_every_spec_widget_is_a_catalog_widget_and_no_stand_in_is_left() -> None:
    spec_widgets = [shown_widget(spec_widget)[0] for *_, spec_widget in SPEC_STEPS]
    assert set(spec_widgets) <= set(WIDGET_NAMES)
    assert {widget: spec_widgets.count(widget) for widget in BEGINNER_VISUALS} == BEGINNER_VISUALS
    shown = [step.target_widget for lesson in catalog.LESSONS.values() for step in lesson.steps]
    assert {widget: shown.count(widget) for widget in BEGINNER_VISUALS} == BEGINNER_VISUALS
    assert "V2-M6" not in CATALOG_PY.read_text(encoding="utf-8")  # the stand-in markers are gone


# --- grounded retrieval and the post-class bank -----------------------------------------------------------------


def test_every_step_query_retrieves_grounded_chunks_in_its_course_scope(retriever: LocalCorpusRetriever) -> None:
    weak: list[tuple[str, str | None, int]] = []
    for course in catalog.COURSES:
        for lesson in course.lessons:
            for step in lesson.steps:
                kinds = dict.fromkeys((None, step.preferred_source_kind))
                for kind in kinds:
                    chunks = retriever.search(
                        step.retrieval_query,
                        session_filters=course_session_filters(course.slug, source_kind=kind),
                        doc_types=LESSON_DOC_TYPES,
                        top_n=5,
                    ).chunks
                    grounded = [
                        chunk
                        for chunk in chunks
                        if canonical_module(chunk.module) in course.corpus_modules
                        and chunk.doc_type in LESSON_DOC_TYPES
                        and chunk.text.strip()
                    ]
                    assert len(grounded) == len(chunks), step.id  # nothing from outside the course's corpus
                    if len(grounded) < MIN_GROUNDED_CHUNKS:
                        weak.append((step.id, kind, len(grounded)))
    assert not weak, weak


def test_every_postclass_session_of_courses_1_to_6_holds_a_keyed_question() -> None:
    for course in catalog.COURSES:
        for lesson in course.lessons:
            for session in lesson.assessment.postclass_sessions:
                keyed = [item for item in items_for_course(course.slug, (session,)) if is_keyed(item)]
                assert keyed, (lesson.id, session)
                assert all(item.options and item.correct_option_id for item in keyed)
    assert [course.slug for course in catalog.COURSES if not has_postclass(course.slug)] == ["corporate-life-cycle"]
    assert all(not lesson.assessment.postclass_sessions for lesson in catalog.COURSES[-1].lessons)
    assert all(
        lesson.assessment.postclass_sessions
        for course in catalog.COURSES[:-1]
        for lesson in course.lessons
        if lesson.id != "acc-01-financial-statements-overview"
    )


# --- the web syllabus ---------------------------------------------------------------------------------------------


def test_the_web_syllabus_is_the_spec_curriculum() -> None:
    ts_tracks, ts_courses = ts_curriculum()
    assert ts_tracks == ["foundations", "corporate-finance", "valuation-investing"]
    assert ts_courses == python_curriculum()[1]
    for ts_course, spec in zip(ts_courses, SPEC_COURSES, strict=True):
        assert (ts_course["slug"], ts_course["code"], ts_course["order"], ts_course["prerequisiteSlug"]) == (
            spec.slug,
            spec.code,
            spec.order,
            spec.prerequisite,
        )
        for ts_lesson, spec_lesson in zip(ts_course["lessons"], spec.lessons, strict=True):
            assert ts_lesson["id"] == spec_lesson.id
            assert ts_lesson["postclassSessions"] == list(spec_lesson.postclass_sessions)
            assert [step["widget"] for step in ts_lesson["steps"]] == [
                shown_widget(widget)[0] for _title, widget in spec_lesson.steps
            ]


# --- V2-A1: the three reworded step queries stay on topic ------------------------------------------------------

REWORDED_QUERY_STEPS = (
    "acc-03-income-statement--s1",
    "stat-04-correlation-and-regression--s3",
    "inv-04-growth-investing-ipos-garp--s2",
)


@pytest.mark.parametrize("step_id", REWORDED_QUERY_STEPS)
def test_a_reworded_step_query_retrieves_on_topic_chunks(retriever: LocalCorpusRetriever, step_id: str) -> None:
    from ragbot.ai.offline_models import content_terms

    [(course, step)] = [
        (course, step)
        for course in catalog.COURSES
        for lesson in course.lessons
        for step in lesson.steps
        if step.id == step_id
    ]
    asked = content_terms(step.retrieval_query)
    chunks = retriever.search(
        step.retrieval_query,
        session_filters=course_session_filters(course.slug),
        doc_types=LESSON_DOC_TYPES,
        top_n=5,
    ).chunks

    on_topic = [chunk for chunk in chunks if len(asked & content_terms(chunk.text)) * 2 >= len(asked)]
    assert len(chunks) == 5 and len(on_topic) >= 4, [chunk.id for chunk in chunks]


# --- V2-A1: the offline tutor's analogy differs by simplification angle and by pass of the rotation -----------

ANGLE_WIDGETS = {
    "analogy_map": "ConceptBreakdownMap",
    "formula_parts": "FormulaBreakdownCard",
    "visual_distribution": "DistributionChart",
    "growth_curve": "CompoundGrowthVisualizer",
    "concrete_numbers": "FinancialComparisonTable",
}


def directive_for(angle: str):
    from ragbot.ai.schemas import AdaptiveWidgetDirective

    return AdaptiveWidgetDirective(
        widget=ANGLE_WIDGETS[angle],
        reason="A picture of the pieces makes this clearer.",
        simplification_angle=angle,
        focus_concept="Net income",
    )


def analogy(angle: str, analogy_round: int = 0) -> str:
    from ragbot.ai.offline_models import confusion_lines

    [line] = [line for line in confusion_lines(directive_for(angle), analogy_round) if "Everyday analogy" in line]
    return line


def test_each_simplification_angle_has_its_own_analogy_and_a_fresh_one_when_the_rotation_wraps() -> None:
    from ragbot.ai.offline_models import confusion_lines

    first = [analogy(angle) for angle in ANGLE_WIDGETS]
    second = [analogy(angle, 1) for angle in ANGLE_WIDGETS]

    assert len(set(first + second)) == 2 * len(ANGLE_WIDGETS)  # ten different pictures
    assert all("“Net income”" in line for line in first + second)
    assert "coffee shop" in first[0] and "food truck" in second[0]
    assert [analogy(angle, 2) for angle in ANGLE_WIDGETS] == first  # the pictures themselves rotate
    assert confusion_lines(directive_for("analogy_map")) == confusion_lines(directive_for("analogy_map"), 0)


@pytest.mark.parametrize(
    ("block", "attempt"),
    [
        (None, 1),
        ({}, 1),
        ({"attempt": 3}, 3),
        ({"attempt": "4"}, 1),
        ({"attempt": True}, 1),
        ({"attempt": 0}, 1),
        ({"attempt": 2.0}, 1),
    ],
)
def test_the_attempt_of_an_adaptive_block_defaults_to_the_first(block, attempt: int) -> None:
    from ragbot.ai.offline_models import adaptive_attempt

    assert adaptive_attempt(block) == attempt


def test_the_analogy_round_follows_the_attempt_and_the_widgets_already_shown() -> None:
    from ragbot.ai.offline_models import _analogy_round

    directive = directive_for("formula_parts")

    assert _analogy_round(None, directive) == 0
    assert _analogy_round({"attempt": 5, "shown_widgets": ["ConceptBreakdownMap"]}, directive) == 0
    assert _analogy_round({"attempt": 6}, directive) == 1  # past the five angles: the second pass
    assert _analogy_round({"attempt": 11}, directive) == 2
    # Four simpler widgets (the step's own is the fifth): attempt stays at 5, yet this widget was shown before.
    assert (
        _analogy_round({"attempt": 5, "shown_widgets": ["FormulaBreakdownCard", "DistributionChart"]}, directive) == 1
    )
    assert _analogy_round({"attempt": 2, "shown_widgets": "FormulaBreakdownCard"}, directive) == 0  # not a list


def test_every_simpler_widget_is_built_as_itself_on_every_step_of_the_47_lessons() -> None:
    """Repeated "I don't understand" presses rotate through the five angle widgets: on any step, each one the
    confusion capability can name must be planned and built as itself from a grounded excerpt, never as a stand-in."""
    from ragbot.a2ui_composer import validate_messages
    from ragbot.ai.capabilities import ANGLE_WIDGETS as CAPABILITY_ANGLE_WIDGETS
    from ragbot.ai.capabilities import select_simplifying_widget
    from ragbot.ai.offline_models import WidgetRequest, build_widget_surface, plan_widget
    from ragbot.answer import RetrievedChunk

    assert CAPABILITY_ANGLE_WIDGETS == ANGLE_WIDGETS
    excerpt = RetrievedChunk(
        id="01-Accounting-101/slides/session1.md#0001",
        text="Net income is revenues minus expenses. It grows when margins improve.",
        source_kind="slide",
        module="01-Accounting-101",
    )
    steps = [(course, step) for course in catalog.COURSES for lesson in course.lessons for step in lesson.steps]
    assert len(catalog.LESSONS) == 47 and len(steps) == 179
    built: set[str] = set()
    for course, step in steps:
        for angle in ANGLE_WIDGETS:
            directive = select_simplifying_widget(
                step.target_widget,
                course.slug,
                step.title,
                preferred_angle=angle,
                calculator_preset=step.calculator_preset,
            )
            request = WidgetRequest(
                question="",
                answer="",
                excerpts=(excerpt,),
                target_widget=directive.widget,
                target_preset=directive.calculator_preset,
                guided_experiment=None,
                key_takeaway=step.key_takeaway,
            )
            assert directive.widget != step.target_widget, step.id  # a simpler widget is another widget
            assert plan_widget(request)[::2] == (directive.widget, False), (step.id, angle)
            messages, names = build_widget_surface(request)
            assert names == [directive.widget], (step.id, angle)
            built.add(directive.widget)
        validate_messages(messages)  # the last angle's surface of each step: the catalog accepts it
    assert built == set(ANGLE_WIDGETS.values())


def test_the_offline_stream_sends_a_tool_calls_arguments_in_pieces() -> None:
    import asyncio
    import json
    from typing import cast

    from pydantic_ai.messages import ModelResponse, TextPart, ToolCallPart
    from pydantic_ai.models.function import AgentInfo, DeltaToolCall

    from ragbot.ai.offline_models import OFFLINE_STREAM_PIECE_CHARS, streamed

    arguments = {"answer_markdown": "Step one.\n“Quoted” words and a \\ backslash. " * 4, "confusion_detected": False}
    call = ToolCallPart("final_result", arguments, tool_call_id="call_1")
    stream = streamed(lambda messages, info: ModelResponse(parts=[TextPart("A note."), call]))

    async def collect() -> list:
        return [piece async for piece in stream([], cast(AgentInfo, None))]

    text, opening, *pieces = asyncio.run(collect())

    assert text == "A note."  # text still arrives whole
    assert opening == {1: DeltaToolCall("final_result", "", tool_call_id="call_1")}  # the name first, no arguments
    sent = [piece[1].json_args for piece in pieces]
    assert all(piece[1].name is None and set(piece) == {1} for piece in pieces)
    assert len(sent) > 2 and all(0 < len(part) <= OFFLINE_STREAM_PIECE_CHARS for part in sent)
    assert "".join(sent) == call.args_as_json_str() and json.loads("".join(sent)) == arguments
