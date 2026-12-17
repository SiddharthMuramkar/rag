// The 3-track, 7-course, 47-lesson catalog of ragbot/course/catalog.py (v2 SPEC 5): Course 1 (Accounting) to
// Course 7 (The Corporate Life Cycle), each course after the first requiring the one before it. The studio
// renders lessons and their steps from it without a request; the course API (GET /api/course/catalog and
// /lessons/{id}) has the same ids.

import type { WidgetName } from "@/lib/a2ui/schemas";

export type TrackId = "foundations" | "corporate-finance" | "valuation-investing";

export type LessonKind = "concept" | "calculator" | "case" | "quiz";

export type CourseLevel = "Introductory" | "Core" | "Advanced" | "Seminar";

/** One concept step of a lesson: its id (`{lessonId}--s{n}`), title and the widget it teaches with. */
export type LessonStepPreview = {
  id: string;
  order: number;
  title: string;
  widget: WidgetName;
};

/** One lesson (a "unit" of the syllabus): three or four concept steps, then a mastery test. */
export type LessonUnit = {
  id: string;
  order: number;
  title: string;
  kind: LessonKind;
  level: CourseLevel;
  duration: string;
  summary: string;
  /** A question about the lesson for Open Q&A mode. */
  prompt: string;
  expectedWidgets: readonly string[];
  steps: readonly LessonStepPreview[];
  /** The mastery test's step id (`{lessonId}--exam`). */
  examStepId: string;
  /** The post-class session keys the mastery test draws graded questions from (none for a capstone lesson). */
  postclassSessions: readonly string[];
};

export type CourseModule = {
  slug: string;
  code: string;
  /** The course's place in the sequence, 1..7. */
  order: number;
  /** The course a learner completes first (null for Course 1). */
  prerequisiteSlug: string | null;
  /** The corpus modules (ragbot MODULE_MAP slugs, as /api/corpus/facets names them) the course teaches from. */
  corpusModules: readonly string[];
  title: string;
  shortTitle: string;
  trackId: TrackId;
  tagline: string;
  outcome: string;
  level: CourseLevel;
  estimatedHours: string;
  defaultWidgets: readonly string[];
  units: readonly LessonUnit[];
};

export type CourseTrack = {
  id: TrackId;
  label: string;
  code: string;
  description: string;
};

// Generated from ragbot/course/catalog.py (the single source of truth); tests/test_contract_sync.py
// fails when a course slug, lesson id or step id here differs from it.
export const COURSE_TRACKS: readonly CourseTrack[] = [
  {
    id: "foundations",
    label: "Foundations",
    code: "TRK-01",
    description:
      "Courses 1-3: financial statements, statistics, and the time value of money and risk that every later course builds on.",
  },
  {
    id: "corporate-finance",
    label: "Corporate Finance",
    code: "TRK-02",
    description:
      "Course 4: first principles of capital allocation: hurdle rates, investment returns, capital structure, and dividend policy.",
  },
  {
    id: "valuation-investing",
    label: "Valuation & Investing",
    code: "TRK-03",
    description:
      "Courses 5-7: intrinsic and relative valuation, investment philosophies, and the corporate life cycle that ties every class together.",
  },
];

export const COURSE_MODULES: readonly CourseModule[] = [
  {
    slug: "accounting",
    code: "ACC-101",
    order: 1,
    prerequisiteSlug: null,
    corpusModules: ["accounting"],
    title: "Accounting",
    shortTitle: "Accounting",
    trackId: "foundations",
    tagline:
      "Read real financial scorecards in plain English \u2014 starting from what a shop owns, owes, and makes.",
    outcome:
      "Separate paper profit from bank cash, read any company's three financial statements together, adjust distortions like R&D and leases, and judge financial health in your own words.",
    level: "Introductory",
    estimatedHours: "5 hrs",
    defaultWidgets: ["Financial Statement", "Sort Activity", "Predict Check"],
    units: [
      {
        id: "acc-01-financial-statements-overview",
        order: 1,
        title: "First Look: What Accounting Actually Records",
        kind: "case",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Start from an everyday business with zero jargon. Learn why accountants look backward like historians, what the three plain business questions are (own, owe, made), and how to spot those numbers on Coca-Cola's filing.",
        prompt:
          "Teach me First Look: What Accounting Actually Records from Accounting: Why Accountants Are Historians, Three Plain Questions: Own, Owe, Made, The Three Financial Scorecards, Read Coca-Cola's First Real Filing.",
        expectedWidgets: ["Predict Check", "Sort Activity", "Sort Activity", "Financial Statement"],
        steps: [
          { id: "acc-01-financial-statements-overview--s1", order: 1, title: "Why Accountants Are Historians", widget: "PredictCheckCard" },
          { id: "acc-01-financial-statements-overview--s2", order: 2, title: "Three Plain Questions: Own, Owe, Made", widget: "ClassifySortActivity" },
          { id: "acc-01-financial-statements-overview--s3", order: 3, title: "The Three Financial Scorecards", widget: "ClassifySortActivity" },
          { id: "acc-01-financial-statements-overview--s4", order: 4, title: "Read Coca-Cola's First Real Filing", widget: "FinancialStatementViewer" },
        ],
        examStepId: "acc-01-financial-statements-overview--exam",
        postclassSessions: [],
      },
      {
        id: "acc-02-cash-vs-profit",
        order: 2,
        title: "Cash vs. Profit: Why Bank Cash and Profit Disagree",
        kind: "case",
        level: "Introductory",
        duration: "35 min",
        summary:
          "Understand why a profitable business can run low on cash, and why cash in the till isn't always revenue. Master unpaid customer tabs, spreading big gear costs over years, upfront gift cards, and Netflix's cash burn.",
        prompt:
          "Teach me Cash vs. Profit: Why Bank Cash and Profit Disagree from Accounting: Credit Sales: Earned Today, Paid Later, Buying Gear vs. Using Gear Over Years, Gift Cards, Stock on Shelves, and Bills You Owe, Watch Profit and Cash Split at Netflix.",
        expectedWidgets: ["Predict Check", "Predict Check", "Sort Activity", "Financial Statement"],
        steps: [
          { id: "acc-02-cash-vs-profit--s1", order: 1, title: "Credit Sales: Earned Today, Paid Later", widget: "PredictCheckCard" },
          { id: "acc-02-cash-vs-profit--s2", order: 2, title: "Buying Gear vs. Using Gear Over Years", widget: "PredictCheckCard" },
          { id: "acc-02-cash-vs-profit--s3", order: 3, title: "Gift Cards, Stock on Shelves, and Bills You Owe", widget: "ClassifySortActivity" },
          { id: "acc-02-cash-vs-profit--s4", order: 4, title: "Watch Profit and Cash Split at Netflix", widget: "FinancialStatementViewer" },
        ],
        examStepId: "acc-02-cash-vs-profit--exam",
        postclassSessions: ["2"],
      },
      {
        id: "acc-03-income-statement",
        order: 3,
        title: "The Income Statement: How Profit Is Built Layer by Layer",
        kind: "case",
        level: "Introductory",
        duration: "35 min",
        summary:
          "Walk down a real Income Statement from top-line sales through making costs, running expenses, lender interest, and bottom-line Net Income on Peloton and Coca-Cola filings.",
        prompt:
          "Teach me The Income Statement: How Profit Is Built Layer by Layer from Accounting: From Sales to Gross Profit (Peloton), Running Costs and Operating Income, Operations vs. Borrowing: Coca-Cola's Bottom Line, Tracing Margins Down the Income Statement, One-Time Surprises vs. Young Growth Losses.",
        expectedWidgets: ["Financial Statement", "Sort Activity", "Financial Statement", "Statement Bridge", "Predict Check"],
        steps: [
          { id: "acc-03-income-statement--s1", order: 1, title: "From Sales to Gross Profit (Peloton)", widget: "FinancialStatementViewer" },
          { id: "acc-03-income-statement--s2", order: 2, title: "Running Costs and Operating Income", widget: "ClassifySortActivity" },
          { id: "acc-03-income-statement--s3", order: 3, title: "Operations vs. Borrowing: Coca-Cola's Bottom Line", widget: "FinancialStatementViewer" },
          { id: "acc-03-income-statement--s4", order: 4, title: "Tracing Margins Down the Income Statement", widget: "FinancialStatementBridge" },
          { id: "acc-03-income-statement--s5", order: 5, title: "One-Time Surprises vs. Young Growth Losses", widget: "PredictCheckCard" },
        ],
        examStepId: "acc-03-income-statement--exam",
        postclassSessions: ["2", "2A"],
      },
      {
        id: "acc-04-balance-sheet",
        order: 4,
        title: "The Balance Sheet: What a Company Owns, Owes, and Actually Built",
        kind: "case",
        level: "Introductory",
        duration: "40 min",
        summary:
          "Read a Balance Sheet the way a financial analyst does: solve the accounting identity, isolate cash tied up in daily operations, see why strong companies like Peloton can have negative Book Equity, and decode Goodwill.",
        prompt:
          "Teach me The Balance Sheet: What a Company Owns, Owes, and Actually Built from Accounting: Short-Term vs. Long-Term Items (Coca-Cola), The Balance Sheet Always Balances \u2014 On Book Value, Non-Cash Working Capital: Cash Tied Up in Daily Operations, Why Negative Book Equity Isn't Bankruptcy (Peloton), Intangibles, Amortization, and What Goodwill Really Is.",
        expectedWidgets: ["Financial Statement", "Predict Check", "Predict Check", "Financial Statement", "Predict Check"],
        steps: [
          { id: "acc-04-balance-sheet--s1", order: 1, title: "Short-Term vs. Long-Term Items (Coca-Cola)", widget: "FinancialStatementViewer" },
          { id: "acc-04-balance-sheet--s2", order: 2, title: "The Balance Sheet Always Balances \u2014 On Book Value", widget: "PredictCheckCard" },
          { id: "acc-04-balance-sheet--s3", order: 3, title: "Non-Cash Working Capital: Cash Tied Up in Daily Operations", widget: "PredictCheckCard" },
          { id: "acc-04-balance-sheet--s4", order: 4, title: "Why Negative Book Equity Isn't Bankruptcy (Peloton)", widget: "FinancialStatementViewer" },
          { id: "acc-04-balance-sheet--s5", order: 5, title: "Intangibles, Amortization, and What Goodwill Really Is", widget: "PredictCheckCard" },
        ],
        examStepId: "acc-04-balance-sheet--exam",
        postclassSessions: ["3", "3A"],
      },
      {
        id: "acc-05-cash-flow-statement",
        order: 5,
        title: "The Cash Flow Statement: Following Every Dollar",
        kind: "case",
        level: "Introductory",
        duration: "35 min",
        summary:
          "Sort every bank movement into Operating, Investing, and Financing buckets, adjust Net Income for non-cash costs and Working Capital swings on Netflix, and distinguish Free Cash Flow from EBITDA.",
        prompt:
          "Teach me The Cash Flow Statement: Following Every Dollar from Accounting: Three Cash Buckets: Operations, Investing, Financing, From Profit to Operating Cash Flow and CapEx (Netflix), Free Cash Flow vs. EBITDA, Cash Flow Across a Company's Life.",
        expectedWidgets: ["Sort Activity", "Financial Statement", "Predict Check", "Financial Statement"],
        steps: [
          { id: "acc-05-cash-flow-statement--s1", order: 1, title: "Three Cash Buckets: Operations, Investing, Financing", widget: "ClassifySortActivity" },
          { id: "acc-05-cash-flow-statement--s2", order: 2, title: "From Profit to Operating Cash Flow and CapEx (Netflix)", widget: "FinancialStatementViewer" },
          { id: "acc-05-cash-flow-statement--s3", order: 3, title: "Free Cash Flow vs. EBITDA", widget: "PredictCheckCard" },
          { id: "acc-05-cash-flow-statement--s4", order: 4, title: "Cash Flow Across a Company's Life", widget: "FinancialStatementViewer" },
        ],
        examStepId: "acc-05-cash-flow-statement--exam",
        postclassSessions: ["4"],
      },
      {
        id: "acc-06-how-statements-connect",
        order: 6,
        title: "How the Three Financial Statements Lock Together",
        kind: "case",
        level: "Introductory",
        duration: "35 min",
        summary:
          "Watch every number ripple cleanly across the Income Statement, Balance Sheet, and Cash Flow Statement so Assets = Liabilities + Equity always holds to the exact penny.",
        prompt:
          "Teach me How the Three Financial Statements Lock Together from Accounting: Trace One Sale and Machine Purchase Across All Three, How Net Income Feeds Equity & Cash Closes (Coca-Cola), The Working Capital Cash Trap, The Equipment Roll-Forward Link.",
        expectedWidgets: ["Financial Statement", "Financial Statement", "Predict Check", "Predict Check"],
        steps: [
          { id: "acc-06-how-statements-connect--s1", order: 1, title: "Trace One Sale and Machine Purchase Across All Three", widget: "FinancialStatementViewer" },
          { id: "acc-06-how-statements-connect--s2", order: 2, title: "How Net Income Feeds Equity & Cash Closes (Coca-Cola)", widget: "FinancialStatementViewer" },
          { id: "acc-06-how-statements-connect--s3", order: 3, title: "The Working Capital Cash Trap", widget: "PredictCheckCard" },
          { id: "acc-06-how-statements-connect--s4", order: 4, title: "The Equipment Roll-Forward Link", widget: "PredictCheckCard" },
        ],
        examStepId: "acc-06-how-statements-connect--exam",
        postclassSessions: ["3", "4"],
      },
      {
        id: "acc-07-fixing-accounting",
        order: 7,
        title: "Fixing Accounting Distortions Like an Analyst",
        kind: "case",
        level: "Core",
        duration: "35 min",
        summary:
          "Stop letting rigid accounting quirks fool your eye: capitalize R&D like real factories, treat multi-year operating leases like real debt, and weigh stock-based compensation on Peloton's books.",
        prompt:
          "Teach me Fixing Accounting Distortions Like an Analyst from Accounting: Why Accountants Expense Research & Development Like Rent, Capitalizing R&D Back Into Operating Income and Assets, Converting Operating Leases Into Real Debt, Stock-Based Compensation Reality (Peloton).",
        expectedWidgets: ["Predict Check", "Predict Check", "Predict Check", "Financial Statement"],
        steps: [
          { id: "acc-07-fixing-accounting--s1", order: 1, title: "Why Accountants Expense Research & Development Like Rent", widget: "PredictCheckCard" },
          { id: "acc-07-fixing-accounting--s2", order: 2, title: "Capitalizing R&D Back Into Operating Income and Assets", widget: "PredictCheckCard" },
          { id: "acc-07-fixing-accounting--s3", order: 3, title: "Converting Operating Leases Into Real Debt", widget: "PredictCheckCard" },
          { id: "acc-07-fixing-accounting--s4", order: 4, title: "Stock-Based Compensation Reality (Peloton)", widget: "FinancialStatementViewer" },
        ],
        examStepId: "acc-07-fixing-accounting--exam",
        postclassSessions: ["4A", "5"],
      },
      {
        id: "acc-08-ratios-and-real-filings",
        order: 8,
        title: "Judging Any Real Company With Ratios and Filings",
        kind: "case",
        level: "Core",
        duration: "40 min",
        summary:
          "Bring every skill together on real Coca-Cola and Netflix filings: check short-term Liquidity and debt Solvency, separate shareholder ROE from core business ROIC, decompose margins vs. turnover, and explain all three filings in plain words.",
        prompt:
          "Teach me Judging Any Real Company With Ratios and Filings from Accounting: Can They Pay Tomorrow's Bills? Liquidity (Coca-Cola), Surviving Debt Over the Long Haul: Solvency (Netflix), How Hard Each Dollar Works: ROE, ROIC, and Turnover, Capstone: Read Netflix's Full Three Filings Yourself.",
        expectedWidgets: ["Financial Statement", "Financial Statement", "Predict Check", "Financial Statement"],
        steps: [
          { id: "acc-08-ratios-and-real-filings--s1", order: 1, title: "Can They Pay Tomorrow's Bills? Liquidity (Coca-Cola)", widget: "FinancialStatementViewer" },
          { id: "acc-08-ratios-and-real-filings--s2", order: 2, title: "Surviving Debt Over the Long Haul: Solvency (Netflix)", widget: "FinancialStatementViewer" },
          { id: "acc-08-ratios-and-real-filings--s3", order: 3, title: "How Hard Each Dollar Works: ROE, ROIC, and Turnover", widget: "PredictCheckCard" },
          { id: "acc-08-ratios-and-real-filings--s4", order: 4, title: "Capstone: Read Netflix's Full Three Filings Yourself", widget: "FinancialStatementViewer" },
        ],
        examStepId: "acc-08-ratios-and-real-filings--exam",
        postclassSessions: ["6"],
      },
    ],
  },
  {
    slug: "statistics",
    code: "STAT-102",
    order: 2,
    prerequisiteSlug: "accounting",
    corpusModules: ["statistics"],
    title: "Statistics",
    shortTitle: "Statistics",
    trackId: "foundations",
    tagline:
      "Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome:
      "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of outcomes.",
    level: "Introductory",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Distribution Chart", "Concept Map", "Formula Card"],
    units: [
      {
        id: "stat-01-data-and-sampling",
        order: 1,
        title: "Data, Samples & Bias in Financial Markets",
        kind: "concept",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Statistics turns raw, noisy data into information you can act on, but almost every data set in finance is a sample rather than the whole population. This lesson shows how samples are drawn, how bias creeps in through survivorship and selection, and how time-series data differ from cross-sectional data.",
        prompt:
          "Teach me Data, Samples & Bias in Financial Markets from Statistics: Population vs. Sample, Survivorship & Selection Bias and Cross-Sectional vs. Time-Series Data.",
        expectedWidgets: ["Concept Map", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "stat-01-data-and-sampling--s1", order: 1, title: "Population vs. Sample", widget: "ConceptBreakdownMap" },
          { id: "stat-01-data-and-sampling--s2", order: 2, title: "Survivorship & Selection Bias", widget: "FinancialComparisonTable" },
          { id: "stat-01-data-and-sampling--s3", order: 3, title: "Cross-Sectional vs. Time-Series Data", widget: "SlideDeckViewer" },
        ],
        examStepId: "stat-01-data-and-sampling--exam",
        postclassSessions: ["1"],
      },
      {
        id: "stat-02-descriptive-statistics",
        order: 2,
        title: "Averages, Spread & What Typical Really Means",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "A single number can summarize a whole data set, but only if you pick the right one. This lesson compares the mean and median when data are skewed, measures spread with the variance and standard deviation, shows why average returns overstate compounded growth, and deals with outliers.",
        prompt:
          "Teach me Averages, Spread & What Typical Really Means from Statistics: Mean vs. Median in Skewed Markets, Variance & Standard Deviation, Arithmetic vs. Geometric Returns and Outliers & Robust Summary Stats.",
        expectedWidgets: ["Distribution Chart", "Formula Card", "Growth Visualizer", "Concept Quiz"],
        steps: [
          { id: "stat-02-descriptive-statistics--s1", order: 1, title: "Mean vs. Median in Skewed Markets", widget: "DistributionChart" },
          { id: "stat-02-descriptive-statistics--s2", order: 2, title: "Variance & Standard Deviation", widget: "FormulaBreakdownCard" },
          { id: "stat-02-descriptive-statistics--s3", order: 3, title: "Arithmetic vs. Geometric Returns", widget: "CompoundGrowthVisualizer" },
          { id: "stat-02-descriptive-statistics--s4", order: 4, title: "Outliers & Robust Summary Stats", widget: "ConceptQuizCard" },
        ],
        examStepId: "stat-02-descriptive-statistics--exam",
        postclassSessions: ["2"],
      },
      {
        id: "stat-03-distributions-and-tails",
        order: 3,
        title: "Distributions, Skewness & Fat Tails",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "A distribution shows every value a variable can take and how likely each one is. This lesson covers the normal bell curve and its rules of thumb, how bounded data create skewness, why stock returns have fatter tails than the normal allows, and how to read a histogram of real returns.",
        prompt:
          "Teach me Distributions, Skewness & Fat Tails from Statistics: The Normal Bell Curve, Skewness & Asymmetric Payoffs, Fat Tails & Market Crashes and Reading Financial Histograms.",
        expectedWidgets: ["Distribution Chart", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "stat-03-distributions-and-tails--s1", order: 1, title: "The Normal Bell Curve", widget: "DistributionChart" },
          { id: "stat-03-distributions-and-tails--s2", order: 2, title: "Skewness & Asymmetric Payoffs", widget: "DistributionChart" },
          { id: "stat-03-distributions-and-tails--s3", order: 3, title: "Fat Tails & Market Crashes", widget: "FinancialComparisonTable" },
          { id: "stat-03-distributions-and-tails--s4", order: 4, title: "Reading Financial Histograms", widget: "SlideDeckViewer" },
        ],
        examStepId: "stat-03-distributions-and-tails--exam",
        postclassSessions: ["3"],
      },
      {
        id: "stat-04-correlation-and-regression",
        order: 4,
        title: "Covariance, Correlation & Linear Regression",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Finance keeps asking how two variables move together, such as a stock and the market or earnings yields and interest rates. This lesson measures co-movement with covariance and correlation, fits a best-fit line by ordinary least squares, and flags the traps that make regressions look better than they are.",
        prompt:
          "Teach me Covariance, Correlation & Linear Regression from Statistics: Co-Movement & Diversification, Correlation Coefficient & R-Squared, Ordinary Least Squares Slope & Intercept and Regression Pitfalls & Spurious Fits.",
        expectedWidgets: ["Concept Map", "Formula Card", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "stat-04-correlation-and-regression--s1", order: 1, title: "Co-Movement & Diversification", widget: "ConceptBreakdownMap" },
          { id: "stat-04-correlation-and-regression--s2", order: 2, title: "Correlation Coefficient & R-Squared", widget: "FormulaBreakdownCard" },
          { id: "stat-04-correlation-and-regression--s3", order: 3, title: "Ordinary Least Squares Slope & Intercept", widget: "SensitivityMatrix" },
          { id: "stat-04-correlation-and-regression--s4", order: 4, title: "Regression Pitfalls & Spurious Fits", widget: "ConceptQuizCard" },
        ],
        examStepId: "stat-04-correlation-and-regression--exam",
        postclassSessions: ["4"],
      },
      {
        id: "stat-05-probability-expected-value",
        order: 5,
        title: "Probability, Expected Value & Decision Trees",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "Probabilities measure how likely an outcome is when you cannot predict it with certainty. This lesson combines probabilities across independent and dependent events, weighs outcomes into an expected value, and uses scenarios and decision trees to value choices whose payoffs depend on what happens.",
        prompt:
          "Teach me Probability, Expected Value & Decision Trees from Statistics: Discrete & Conditional Probabilities, Expected Value vs. Realized Outcomes and Risk-Adjusted Payoff Scenarios.",
        expectedWidgets: ["Concept Map", "Formula Card", "Distribution Chart"],
        steps: [
          { id: "stat-05-probability-expected-value--s1", order: 1, title: "Discrete & Conditional Probabilities", widget: "ConceptBreakdownMap" },
          { id: "stat-05-probability-expected-value--s2", order: 2, title: "Expected Value vs. Realized Outcomes", widget: "FormulaBreakdownCard" },
          { id: "stat-05-probability-expected-value--s3", order: 3, title: "Risk-Adjusted Payoff Scenarios", widget: "DistributionChart" },
        ],
        examStepId: "stat-05-probability-expected-value--exam",
        postclassSessions: ["5B"],
      },
      {
        id: "stat-06-simulation-and-uncertainty",
        order: 6,
        title: "Monte Carlo Simulation & Living With Uncertainty",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Most valuations rest on single best guesses, yet every input is uncertain. This lesson replaces point estimates with probability distributions, picks distributions for the few inputs that matter most, reads the distribution of simulated values, and warns against mistaking a precise-looking number for certainty.",
        prompt:
          "Teach me Monte Carlo Simulation & Living With Uncertainty from Statistics: Point Estimates vs. Ranges, Picking Input Distributions, Interpreting Simulation Output and Avoiding False Precision.",
        expectedWidgets: ["Concept Map", "Distribution Chart", "Sensitivity Matrix", "Lecture Video"],
        steps: [
          { id: "stat-06-simulation-and-uncertainty--s1", order: 1, title: "Point Estimates vs. Ranges", widget: "ConceptBreakdownMap" },
          { id: "stat-06-simulation-and-uncertainty--s2", order: 2, title: "Picking Input Distributions", widget: "DistributionChart" },
          { id: "stat-06-simulation-and-uncertainty--s3", order: 3, title: "Interpreting Simulation Output", widget: "SensitivityMatrix" },
          { id: "stat-06-simulation-and-uncertainty--s4", order: 4, title: "Avoiding False Precision", widget: "LectureVideoCard" },
        ],
        examStepId: "stat-06-simulation-and-uncertainty--exam",
        postclassSessions: ["6", "6B"],
      },
    ],
  },
  {
    slug: "foundations-of-finance",
    code: "FIN-103",
    order: 3,
    prerequisiteSlug: "statistics",
    corpusModules: ["foundations-of-finance"],
    title: "Foundations of Finance",
    shortTitle: "Foundations",
    trackId: "foundations",
    tagline:
      "Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome:
      "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and foreign cash flows consistently.",
    level: "Introductory",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Concept Map", "Valuation Calculator", "Growth Visualizer"],
    units: [
      {
        id: "fin-01-first-steps-business-structure",
        order: 1,
        title: "First Steps in Finance & Business Decisions",
        kind: "case",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Finance sees every business as the investments it has already made and the ones it is expected to make, funded in only two ways, with debt or with equity. This lesson builds that financial balance sheet, follows earnings down to the cash flow left for the owners, and compares the claim of a sole owner with that of a public stockholder.",
        prompt:
          "Teach me First Steps in Finance & Business Decisions from Foundations of Finance: The Financial Balance Sheet View, Investment, Financing & Dividend Decisions and Sole Proprietorship vs. Corporation.",
        expectedWidgets: ["Concept Map", "Statement Bridge", "Financial Table"],
        steps: [
          { id: "fin-01-first-steps-business-structure--s1", order: 1, title: "The Financial Balance Sheet View", widget: "ConceptBreakdownMap" },
          { id: "fin-01-first-steps-business-structure--s2", order: 2, title: "Investment, Financing & Dividend Decisions", widget: "FinancialStatementBridge" },
          { id: "fin-01-first-steps-business-structure--s3", order: 3, title: "Sole Proprietorship vs. Corporation", widget: "FinancialComparisonTable" },
        ],
        examStepId: "fin-01-first-steps-business-structure--exam",
        postclassSessions: ["2", "3"],
      },
      {
        id: "fin-02-understanding-measuring-risk",
        order: 2,
        title: "What Is Risk? Diversification & Risk Models",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Risk in finance is two-sided, the chance of good outcomes as well as bad ones, and because investors are risk averse they demand a premium for bearing it. This lesson shows why diversification removes firm-specific risk but not market risk, how the CAPM turns market risk into an expected return, and how lenders price the risk of default.",
        prompt:
          "Teach me What Is Risk? Diversification & Risk Models from Foundations of Finance: Risk as Danger + Opportunity, Firm-Specific vs. Market Risk, CAPM & Expected Return Intuition and Measuring Default Risk.",
        expectedWidgets: ["Concept Map", "Distribution Chart", "Valuation Calculator", "Slide Viewer"],
        steps: [
          { id: "fin-02-understanding-measuring-risk--s1", order: 1, title: "Risk as Danger + Opportunity", widget: "ConceptBreakdownMap" },
          { id: "fin-02-understanding-measuring-risk--s2", order: 2, title: "Firm-Specific vs. Market Risk", widget: "DistributionChart" },
          { id: "fin-02-understanding-measuring-risk--s3", order: 3, title: "CAPM & Expected Return Intuition", widget: "ValuationCalculator" },
          { id: "fin-02-understanding-measuring-risk--s4", order: 4, title: "Measuring Default Risk", widget: "SlideDeckViewer" },
        ],
        examStepId: "fin-02-understanding-measuring-risk--exam",
        postclassSessions: ["4", "5"],
      },
      {
        id: "fin-03-time-value-of-money",
        order: 3,
        title: "Time Value of Money: Compounding & Discounting",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "A dollar today is worth more than a dollar tomorrow, and the discount rate measures by how much. This lesson compounds and discounts single cash flows, values annuities and perpetuities, and converts stated interest rates into the effective annual rates you actually pay or earn.",
        prompt:
          "Teach me Time Value of Money: Compounding & Discounting from Foundations of Finance: Why a Dollar Today Beats a Dollar Tomorrow, Present Value & Future Value, Annuities & Perpetuities and Compounding Frequency & Effective Rates.",
        expectedWidgets: ["Growth Visualizer", "Valuation Calculator", "Cash Flow Timeline", "Formula Card"],
        steps: [
          { id: "fin-03-time-value-of-money--s1", order: 1, title: "Why a Dollar Today Beats a Dollar Tomorrow", widget: "CompoundGrowthVisualizer" },
          { id: "fin-03-time-value-of-money--s2", order: 2, title: "Present Value & Future Value", widget: "ValuationCalculator" },
          { id: "fin-03-time-value-of-money--s3", order: 3, title: "Annuities & Perpetuities", widget: "CashFlowTimelineChart" },
          { id: "fin-03-time-value-of-money--s4", order: 4, title: "Compounding Frequency & Effective Rates", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "fin-03-time-value-of-money--exam",
        postclassSessions: ["6", "7"],
      },
      {
        id: "fin-04-valuing-bonds-and-yields",
        order: 4,
        title: "Valuing Bonds, Yields & Interest Rate Risk",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "A bond is a contractual claim, a promise of fixed coupons and a face value at maturity, so its price is the present value of those promised cash flows. This lesson prices coupon bonds, solves for the yield to maturity, shows why longer and lower-coupon bonds swing more when rates move, and adds a default spread for credit risk.",
        prompt:
          "Teach me Valuing Bonds, Yields & Interest Rate Risk from Foundations of Finance: Anatomy of a Bond, Pricing Coupon Bonds, Yield to Maturity & Price-Yield Sensitivity and Credit Spreads & Duration.",
        expectedWidgets: ["Concept Map", "Valuation Calculator", "Sensitivity Matrix", "Cash Flow Timeline"],
        steps: [
          { id: "fin-04-valuing-bonds-and-yields--s1", order: 1, title: "Anatomy of a Bond", widget: "ConceptBreakdownMap" },
          { id: "fin-04-valuing-bonds-and-yields--s2", order: 2, title: "Pricing Coupon Bonds", widget: "ValuationCalculator" },
          { id: "fin-04-valuing-bonds-and-yields--s3", order: 3, title: "Yield to Maturity & Price-Yield Sensitivity", widget: "SensitivityMatrix" },
          { id: "fin-04-valuing-bonds-and-yields--s4", order: 4, title: "Credit Spreads & Duration", widget: "CashFlowTimelineChart" },
        ],
        examStepId: "fin-04-valuing-bonds-and-yields--exam",
        postclassSessions: ["8", "9"],
      },
      {
        id: "fin-05-equity-and-option-basics",
        order: 5,
        title: "Equity Valuation & Option Thinking Basics",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Equity is a residual claim, so a stock is worth the present value of the cash flows expected to be left for its owners, discounted at the cost of equity. This lesson values a stable-growth stock with the dividend discount model, ties growth to intrinsic value, and shows how options, with their limited downside, explain why equity itself behaves like a call option.",
        prompt:
          "Teach me Equity Valuation & Option Thinking Basics from Foundations of Finance: Dividend Discount Intuition, Earnings Growth & Intrinsic Value, Calls, Puts & Asymmetric Upside and Equity as an Option.",
        expectedWidgets: ["Cash Flow Timeline", "Growth Visualizer", "Distribution Chart", "Concept Quiz"],
        steps: [
          { id: "fin-05-equity-and-option-basics--s1", order: 1, title: "Dividend Discount Intuition", widget: "CashFlowTimelineChart" },
          { id: "fin-05-equity-and-option-basics--s2", order: 2, title: "Earnings Growth & Intrinsic Value", widget: "CompoundGrowthVisualizer" },
          { id: "fin-05-equity-and-option-basics--s3", order: 3, title: "Calls, Puts & Asymmetric Upside", widget: "DistributionChart" },
          { id: "fin-05-equity-and-option-basics--s4", order: 4, title: "Equity as an Option", widget: "ConceptQuizCard" },
        ],
        examStepId: "fin-05-equity-and-option-basics--exam",
        postclassSessions: ["10", "11"],
      },
      {
        id: "fin-06-inflation-rates-currencies",
        order: 6,
        title: "Inflation, Interest Rates & Global Currencies",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "We earn nominal returns but get to keep real ones, so inflation sits inside every interest rate and every exchange rate. This lesson converts nominal returns and cash flows into real ones, splits an interest rate into a real rate and expected inflation, and keeps cash flows and discount rates in the same currency.",
        prompt:
          "Teach me Inflation, Interest Rates & Global Currencies from Foundations of Finance: Nominal vs. Real Cash Flows, Fisher Equation & Purchasing Power and Exchange Rates & Currency Consistency.",
        expectedWidgets: ["Formula Card", "Growth Visualizer", "Financial Table"],
        steps: [
          { id: "fin-06-inflation-rates-currencies--s1", order: 1, title: "Nominal vs. Real Cash Flows", widget: "FormulaBreakdownCard" },
          { id: "fin-06-inflation-rates-currencies--s2", order: 2, title: "Fisher Equation & Purchasing Power", widget: "CompoundGrowthVisualizer" },
          { id: "fin-06-inflation-rates-currencies--s3", order: 3, title: "Exchange Rates & Currency Consistency", widget: "FinancialComparisonTable" },
        ],
        examStepId: "fin-06-inflation-rates-currencies--exam",
        postclassSessions: ["12"],
      },
    ],
  },
  {
    slug: "corporate-finance",
    code: "CF-201",
    order: 4,
    prerequisiteSlug: "foundations-of-finance",
    corpusModules: ["corporate-finance-online", "corporate-finance-mba-2025", "corporate-finance-ug-2016", "corporate-finance-exec-2016"],
    title: "Corporate Finance",
    shortTitle: "Corporate Finance",
    trackId: "corporate-finance",
    tagline:
      "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one objective: maximizing the value of the business.",
    outcome:
      "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of capital, and decide how much cash a business should return to its owners.",
    level: "Core",
    estimatedHours: "4 hrs",
    defaultWidgets: ["Financial Table", "Valuation Calculator", "Concept Map"],
    units: [
      {
        id: "cf-01-objective-function-governance",
        order: 1,
        title: "The Objective Function & Corporate Governance",
        kind: "concept",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Corporate finance starts with one question: what should a business be trying to do? Learn why it picks maximizing the value of the business as its single objective, why public companies narrow that to the stock price, and how managers, lenders, markets and society can each break the link.",
        prompt:
          "Teach me The Objective Function & Corporate Governance from Corporate Finance: Why Maximize Firm Value, Managers vs. Stockholders Agency Costs and Bondholders, Markets & Social Costs.",
        expectedWidgets: ["Concept Map", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "cf-01-objective-function-governance--s1", order: 1, title: "Why Maximize Firm Value", widget: "ConceptBreakdownMap" },
          { id: "cf-01-objective-function-governance--s2", order: 2, title: "Managers vs. Stockholders Agency Costs", widget: "FinancialComparisonTable" },
          { id: "cf-01-objective-function-governance--s3", order: 3, title: "Bondholders, Markets & Social Costs", widget: "SlideDeckViewer" },
        ],
        examStepId: "cf-01-objective-function-governance--exam",
        postclassSessions: ["1", "2", "3", "4"],
      },
      {
        id: "cf-02-risk-free-rates-erp",
        order: 2,
        title: "Risk-Free Rates & Equity Risk Premiums",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Every hurdle rate starts with a risk-free rate and a price for taking on risk. Learn what makes a rate truly risk-free, how to estimate the equity risk premium from history or from today's stock prices, how to add country risk, and how the pieces combine into a cost of equity.",
        prompt:
          "Teach me Risk-Free Rates & Equity Risk Premiums from Corporate Finance: What Makes an Asset Truly Risk-Free, Historical vs. Implied Equity Risk Premium, Country Risk Premiums and Building Expected Equity Return.",
        expectedWidgets: ["Concept Map", "Financial Table", "Formula Card", "Valuation Calculator"],
        steps: [
          { id: "cf-02-risk-free-rates-erp--s1", order: 1, title: "What Makes an Asset Truly Risk-Free", widget: "ConceptBreakdownMap" },
          { id: "cf-02-risk-free-rates-erp--s2", order: 2, title: "Historical vs. Implied Equity Risk Premium", widget: "FinancialComparisonTable" },
          { id: "cf-02-risk-free-rates-erp--s3", order: 3, title: "Country Risk Premiums", widget: "FormulaBreakdownCard" },
          { id: "cf-02-risk-free-rates-erp--s4", order: 4, title: "Building Expected Equity Return", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-02-risk-free-rates-erp--exam",
        postclassSessions: ["5", "6", "7", "8"],
      },
      {
        id: "cf-03-regression-bottom-up-betas",
        order: 3,
        title: "Regression Betas vs. Bottom-Up Betas",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Beta measures how much risk an investment adds to a diversified portfolio. Read what a regression of a stock's returns against the market tells you, see why that beta is so noisy, and build a better bottom-up beta from the businesses a company is in and how much it borrows.",
        prompt:
          "Teach me Regression Betas vs. Bottom-Up Betas from Corporate Finance: Reading a Market Regression Beta, Why Regression Betas Are Noisy, Unlevering & Relevering Bottom-Up Betas and Operating Leverage & Beta Drivers.",
        expectedWidgets: ["Slide Viewer", "Distribution Chart", "Formula Card", "Valuation Calculator"],
        steps: [
          { id: "cf-03-regression-bottom-up-betas--s1", order: 1, title: "Reading a Market Regression Beta", widget: "SlideDeckViewer" },
          { id: "cf-03-regression-bottom-up-betas--s2", order: 2, title: "Why Regression Betas Are Noisy", widget: "DistributionChart" },
          { id: "cf-03-regression-bottom-up-betas--s3", order: 3, title: "Unlevering & Relevering Bottom-Up Betas", widget: "FormulaBreakdownCard" },
          { id: "cf-03-regression-bottom-up-betas--s4", order: 4, title: "Operating Leverage & Beta Drivers", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-03-regression-bottom-up-betas--exam",
        postclassSessions: ["9", "10", "11", "12"],
      },
      {
        id: "cf-04-cost-of-debt-and-wacc",
        order: 4,
        title: "Cost of Debt, Synthetic Ratings & WACC",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Borrowing has a cost too, and it depends on how likely the firm is to default. Estimate a synthetic rating from the interest coverage ratio, turn it into a pre-tax and after-tax cost of debt, weight debt and equity at market values into a cost of capital, and see how that cost shifts as the firm borrows more.",
        prompt:
          "Teach me Cost of Debt, Synthetic Ratings & WACC from Corporate Finance: Synthetic Ratings from Interest Coverage, Pre-Tax vs. After-Tax Cost of Debt, Market Value Weights & WACC and WACC Sensitivity to Leverage.",
        expectedWidgets: ["Financial Table", "Formula Card", "Valuation Calculator", "Sensitivity Matrix"],
        steps: [
          { id: "cf-04-cost-of-debt-and-wacc--s1", order: 1, title: "Synthetic Ratings from Interest Coverage", widget: "FinancialComparisonTable" },
          { id: "cf-04-cost-of-debt-and-wacc--s2", order: 2, title: "Pre-Tax vs. After-Tax Cost of Debt", widget: "FormulaBreakdownCard" },
          { id: "cf-04-cost-of-debt-and-wacc--s3", order: 3, title: "Market Value Weights & WACC", widget: "ValuationCalculator" },
          { id: "cf-04-cost-of-debt-and-wacc--s4", order: 4, title: "WACC Sensitivity to Leverage", widget: "SensitivityMatrix" },
        ],
        examStepId: "cf-04-cost-of-debt-and-wacc--exam",
        postclassSessions: ["13", "14", "15", "16"],
      },
      {
        id: "cf-05-investment-returns-npv-irr",
        order: 5,
        title: "Measuring Investment Returns: NPV, IRR & Hurdle Rates",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "A project earns its keep only if it returns more than its hurdle rate. Compare accounting returns with cash flow returns, learn which cash flows belong in the analysis, use NPV and IRR to decide, and count the side costs and benefits a project creates for the rest of the firm.",
        prompt:
          "Teach me Measuring Investment Returns: NPV, IRR & Hurdle Rates from Corporate Finance: Accounting Return vs. Cash Flow Return, Incremental Cash Flows & Sunk Costs, NPV vs. IRR Decision Rules and Side Costs, Synergies & Project Risk.",
        expectedWidgets: ["Statement Bridge", "Cash Flow Timeline", "Valuation Calculator", "Concept Quiz"],
        steps: [
          { id: "cf-05-investment-returns-npv-irr--s1", order: 1, title: "Accounting Return vs. Cash Flow Return", widget: "FinancialStatementBridge" },
          { id: "cf-05-investment-returns-npv-irr--s2", order: 2, title: "Incremental Cash Flows & Sunk Costs", widget: "CashFlowTimelineChart" },
          { id: "cf-05-investment-returns-npv-irr--s3", order: 3, title: "NPV vs. IRR Decision Rules", widget: "ValuationCalculator" },
          { id: "cf-05-investment-returns-npv-irr--s4", order: 4, title: "Side Costs, Synergies & Project Risk", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-05-investment-returns-npv-irr--exam",
        postclassSessions: ["17", "18", "19", "20", "21"],
      },
      {
        id: "cf-06-financing-tradeoff-optimal-mix",
        order: 6,
        title: "The Financing Trade-Off & Optimal Capital Structure",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Debt saves taxes and keeps managers disciplined, but it also raises the risk of bankruptcy and creates conflicts with lenders. Weigh that trade-off, use the cost of capital approach to find the debt ratio that minimizes the cost of capital and maximizes firm value, and check it against peers.",
        prompt:
          "Teach me The Financing Trade-Off & Optimal Capital Structure from Corporate Finance: Debt Tax Shield vs. Bankruptcy Distress, Cost of Capital Curve Across Debt Ratios, Minimizing WACC to Maximize Firm Value and Industry & Peer Comparisons.",
        expectedWidgets: ["Concept Map", "Capital Structure Curve", "Valuation Calculator", "Financial Table"],
        steps: [
          { id: "cf-06-financing-tradeoff-optimal-mix--s1", order: 1, title: "Debt Tax Shield vs. Bankruptcy Distress", widget: "ConceptBreakdownMap" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s2", order: 2, title: "Cost of Capital Curve Across Debt Ratios", widget: "CapitalStructureCurveChart" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s3", order: 3, title: "Minimizing WACC to Maximize Firm Value", widget: "ValuationCalculator" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s4", order: 4, title: "Industry & Peer Comparisons", widget: "FinancialComparisonTable" },
        ],
        examStepId: "cf-06-financing-tradeoff-optimal-mix--exam",
        postclassSessions: ["22", "23", "24", "25", "26"],
      },
      {
        id: "cf-07-designing-debt-moving-optimal",
        order: 7,
        title: "Designing the Right Debt & Moving to Optimal",
        kind: "calculator",
        level: "Advanced",
        duration: "25 min",
        summary:
          "Knowing how much to borrow is only half the job; you also have to choose what kind of debt and how fast to change. Match debt to the assets it funds in maturity, currency and fixed or floating rates, and decide whether to move to the optimal mix gradually or all at once.",
        prompt:
          "Teach me Designing the Right Debt & Moving to Optimal from Corporate Finance: Matching Debt Cash Flows to Asset Cash Flows, Maturity, Currency & Fixed vs. Floating and Gradual vs. Immediate Leverage Shifts.",
        expectedWidgets: ["Concept Map", "Financial Table", "Capital Structure Curve"],
        steps: [
          { id: "cf-07-designing-debt-moving-optimal--s1", order: 1, title: "Matching Debt Cash Flows to Asset Cash Flows", widget: "ConceptBreakdownMap" },
          { id: "cf-07-designing-debt-moving-optimal--s2", order: 2, title: "Maturity, Currency & Fixed vs. Floating", widget: "FinancialComparisonTable" },
          { id: "cf-07-designing-debt-moving-optimal--s3", order: 3, title: "Gradual vs. Immediate Leverage Shifts", widget: "CapitalStructureCurveChart" },
        ],
        examStepId: "cf-07-designing-debt-moving-optimal--exam",
        postclassSessions: ["27", "28", "29", "30"],
      },
      {
        id: "cf-08-dividend-policy-returning-cash",
        order: 8,
        title: "Dividend Policy, Buybacks & Returning Cash",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "When a business cannot find projects that beat its hurdle rate, it should return the cash to its owners. Compare dividends with buybacks, measure how much a firm could have returned with free cash flow to equity, and judge whether stockholders should trust managers to hold on to cash.",
        prompt:
          "Teach me Dividend Policy, Buybacks & Returning Cash from Corporate Finance: Dividends vs. Stock Buybacks, Free Cash Flow to Equity Capacity, Returning Cash vs. Reinvesting and Assessing Management's Cash Trust.",
        expectedWidgets: ["Financial Table", "Statement Bridge", "Valuation Calculator", "Lecture Video"],
        steps: [
          { id: "cf-08-dividend-policy-returning-cash--s1", order: 1, title: "Dividends vs. Stock Buybacks", widget: "FinancialComparisonTable" },
          { id: "cf-08-dividend-policy-returning-cash--s2", order: 2, title: "Free Cash Flow to Equity Capacity", widget: "FinancialStatementBridge" },
          { id: "cf-08-dividend-policy-returning-cash--s3", order: 3, title: "Returning Cash vs. Reinvesting", widget: "ValuationCalculator" },
          { id: "cf-08-dividend-policy-returning-cash--s4", order: 4, title: "Assessing Management's Cash Trust", widget: "LectureVideoCard" },
        ],
        examStepId: "cf-08-dividend-policy-returning-cash--exam",
        postclassSessions: ["31", "32", "33", "34", "35"],
      },
    ],
  },
  {
    slug: "valuation",
    code: "VAL-301",
    order: 5,
    prerequisiteSlug: "corporate-finance",
    corpusModules: ["valuation-online", "valuation-mba-2025", "valuation-ug-2025", "standalone-videos"],
    title: "Valuation",
    shortTitle: "Valuation",
    trackId: "valuation-investing",
    tagline:
      "Value any business by turning its story into cash flows, growth and risk, then check the answer against how the market prices its peers.",
    outcome:
      "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and distress, and price a company against its peers with multiples.",
    level: "Core",
    estimatedHours: "4 hrs",
    defaultWidgets: ["Statement Bridge", "Formula Card", "Financial Table"],
    units: [
      {
        id: "val-01-intrinsic-value-narrative-numbers",
        order: 1,
        title: "Intrinsic Value, Myths & Narrative to Numbers",
        kind: "case",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Valuation is not a search for one true number; it turns a story about a business into cash flows, growth and risk. Meet the three approaches to valuation, learn to convert a story into the drivers of value, and test whether that story is possible, plausible and probable.",
        prompt:
          "Teach me Intrinsic Value, Myths & Narrative to Numbers from Valuation: Three Approaches to Valuation, Turning a Business Story Into Drivers and Possible, Plausible & Probable Checks.",
        expectedWidgets: ["Concept Map", "Statement Bridge", "Slide Viewer"],
        steps: [
          { id: "val-01-intrinsic-value-narrative-numbers--s1", order: 1, title: "Three Approaches to Valuation", widget: "ConceptBreakdownMap" },
          { id: "val-01-intrinsic-value-narrative-numbers--s2", order: 2, title: "Turning a Business Story Into Drivers", widget: "FinancialStatementBridge" },
          { id: "val-01-intrinsic-value-narrative-numbers--s3", order: 3, title: "Possible, Plausible & Probable Checks", widget: "SlideDeckViewer" },
        ],
        examStepId: "val-01-intrinsic-value-narrative-numbers--exam",
        postclassSessions: ["1", "2", "3"],
      },
      {
        id: "val-02-discount-rates-country-risk",
        order: 2,
        title: "Valuation Discount Rates & Operating Consistency",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "A discount rate has to match the cash flows it discounts, in currency and in risk. Keep currencies and inflation consistent, measure a company's exposure to country risk from where it does business, and let the cost of capital change as the company matures.",
        prompt:
          "Teach me Valuation Discount Rates & Operating Consistency from Valuation: Matching Cash Flow Currency to Discount Rate, Country Risk Exposure by Revenue and Dynamic WACC as Firms Mature.",
        expectedWidgets: ["Formula Card", "Financial Table", "Valuation Calculator"],
        steps: [
          { id: "val-02-discount-rates-country-risk--s1", order: 1, title: "Matching Cash Flow Currency to Discount Rate", widget: "FormulaBreakdownCard" },
          { id: "val-02-discount-rates-country-risk--s2", order: 2, title: "Country Risk Exposure by Revenue", widget: "FinancialComparisonTable" },
          { id: "val-02-discount-rates-country-risk--s3", order: 3, title: "Dynamic WACC as Firms Mature", widget: "ValuationCalculator" },
        ],
        examStepId: "val-02-discount-rates-country-risk--exam",
        postclassSessions: ["4", "5", "6"],
      },
      {
        id: "val-03-free-cash-flows-reinvestment",
        order: 3,
        title: "Estimating Free Cash Flows (FCFF) & Reinvestment",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Cash flows, not earnings, drive value. Start from operating income, pay the right taxes, subtract what the business must reinvest in capital expenditures, R&D and working capital, and project those free cash flows over time while checking that the reinvestment is buying real growth.",
        prompt:
          "Teach me Estimating Free Cash Flows (FCFF) & Reinvestment from Valuation: Operating Income & Effective vs. Marginal Tax, Net CapEx, R&D & Working Capital, Projecting Multi-Year Free Cash Flows and Quality of Reinvestment.",
        expectedWidgets: ["Statement Bridge", "Valuation Calculator", "Cash Flow Timeline", "Concept Quiz"],
        steps: [
          { id: "val-03-free-cash-flows-reinvestment--s1", order: 1, title: "Operating Income & Effective vs. Marginal Tax", widget: "FinancialStatementBridge" },
          { id: "val-03-free-cash-flows-reinvestment--s2", order: 2, title: "Net CapEx, R&D & Working Capital", widget: "ValuationCalculator" },
          { id: "val-03-free-cash-flows-reinvestment--s3", order: 3, title: "Projecting Multi-Year Free Cash Flows", widget: "CashFlowTimelineChart" },
          { id: "val-03-free-cash-flows-reinvestment--s4", order: 4, title: "Quality of Reinvestment", widget: "ConceptQuizCard" },
        ],
        examStepId: "val-03-free-cash-flows-reinvestment--exam",
        postclassSessions: ["7", "8", "9"],
      },
      {
        id: "val-04-fundamental-growth-terminal-value",
        order: 4,
        title: "Fundamental Growth & Terminal Value Discipline",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Growth is not free; it comes from how much a business reinvests and how well. Tie expected growth to the reinvestment rate and the return on capital, see how growth compounds over the forecast period, and close the valuation with a terminal value whose growth can never outrun the economy.",
        prompt:
          "Teach me Fundamental Growth & Terminal Value Discipline from Valuation: Growth = Reinvestment Rate x ROIC, Compounding Growth Over the Forecast Window, Terminal Value & The Stable-Growth Cap and DCF Sensitivity to WACC & Terminal Growth.",
        expectedWidgets: ["Formula Card", "Growth Visualizer", "Valuation Calculator", "Sensitivity Matrix"],
        steps: [
          { id: "val-04-fundamental-growth-terminal-value--s1", order: 1, title: "Growth = Reinvestment Rate x ROIC", widget: "FormulaBreakdownCard" },
          { id: "val-04-fundamental-growth-terminal-value--s2", order: 2, title: "Compounding Growth Over the Forecast Window", widget: "CompoundGrowthVisualizer" },
          { id: "val-04-fundamental-growth-terminal-value--s3", order: 3, title: "Terminal Value & The Stable-Growth Cap", widget: "ValuationCalculator" },
          { id: "val-04-fundamental-growth-terminal-value--s4", order: 4, title: "DCF Sensitivity to WACC & Terminal Growth", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-04-fundamental-growth-terminal-value--exam",
        postclassSessions: ["10", "11", "12"],
      },
      {
        id: "val-05-loose-ends-cash-options-distress",
        order: 5,
        title: "Loose Ends: Cash, Debt, Employee Options & Distress",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "The present value of operating cash flows is not yet the value of a share. Bridge from operating assets to equity by adding cash and cross holdings and subtracting debt, account for employee options, and adjust for the chance that a distressed company does not survive.",
        prompt:
          "Teach me Loose Ends: Cash, Debt, Employee Options & Distress from Valuation: Enterprise Value to Equity Value Bridge, Cash, Cross-Holdings & Debt Market Value, Employee Stock Options Dilution and Distress Truncation & Survival Probability.",
        expectedWidgets: ["Statement Bridge", "Formula Card", "Financial Table", "Distribution Chart"],
        steps: [
          { id: "val-05-loose-ends-cash-options-distress--s1", order: 1, title: "Enterprise Value to Equity Value Bridge", widget: "FinancialStatementBridge" },
          { id: "val-05-loose-ends-cash-options-distress--s2", order: 2, title: "Cash, Cross-Holdings & Debt Market Value", widget: "FormulaBreakdownCard" },
          { id: "val-05-loose-ends-cash-options-distress--s3", order: 3, title: "Employee Stock Options Dilution", widget: "FinancialComparisonTable" },
          { id: "val-05-loose-ends-cash-options-distress--s4", order: 4, title: "Distress Truncation & Survival Probability", widget: "DistributionChart" },
        ],
        examStepId: "val-05-loose-ends-cash-options-distress--exam",
        postclassSessions: ["13", "14", "15"],
      },
      {
        id: "val-06-relative-valuation-multiples",
        order: 6,
        title: "Relative Valuation & Multiples (PE, EV/EBITDA, PBV)",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Most assets are priced, not valued: buyers look at what similar assets sell for. See how pricing differs from intrinsic valuation, define and check multiples consistently, trace each multiple back to its fundamentals, and control for differences in growth and risk across comparable firms.",
        prompt:
          "Teach me Relative Valuation & Multiples (PE, EV/EBITDA, PBV) from Valuation: Pricing vs. Intrinsic Valuation, Consistency & Companion Variables, Deconstructing PE & EV/EBITDA and Controlling for Growth & Risk.",
        expectedWidgets: ["Concept Map", "Financial Table", "Formula Card", "Sensitivity Matrix"],
        steps: [
          { id: "val-06-relative-valuation-multiples--s1", order: 1, title: "Pricing vs. Intrinsic Valuation", widget: "ConceptBreakdownMap" },
          { id: "val-06-relative-valuation-multiples--s2", order: 2, title: "Consistency & Companion Variables", widget: "FinancialComparisonTable" },
          { id: "val-06-relative-valuation-multiples--s3", order: 3, title: "Deconstructing PE & EV/EBITDA", widget: "FormulaBreakdownCard" },
          { id: "val-06-relative-valuation-multiples--s4", order: 4, title: "Controlling for Growth & Risk", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-06-relative-valuation-multiples--exam",
        postclassSessions: ["16", "17", "18", "19", "19A"],
      },
      {
        id: "val-07-young-cyclical-private-firms",
        order: 7,
        title: "Valuing Young, Cyclical, Commodity & Private Firms",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Some companies break the standard valuation model: young companies with losses and little history, cyclical and commodity companies whose earnings swing, and private businesses whose owners are not diversified. Learn the adjustments each needs, and how to show uncertainty as a range of values.",
        prompt:
          "Teach me Valuing Young, Cyclical, Commodity & Private Firms from Valuation: Valuing Money-Losing Start-Ups, Normalizing Cyclical & Commodity Earnings, Private Business Illiquidity Discounts and Scenario & Probability Weighting.",
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Financial Table", "Distribution Chart"],
        steps: [
          { id: "val-07-young-cyclical-private-firms--s1", order: 1, title: "Valuing Money-Losing Start-Ups", widget: "CorporateLifeCycleMap" },
          { id: "val-07-young-cyclical-private-firms--s2", order: 2, title: "Normalizing Cyclical & Commodity Earnings", widget: "CashFlowTimelineChart" },
          { id: "val-07-young-cyclical-private-firms--s3", order: 3, title: "Private Business Illiquidity Discounts", widget: "FinancialComparisonTable" },
          { id: "val-07-young-cyclical-private-firms--s4", order: 4, title: "Scenario & Probability Weighting", widget: "DistributionChart" },
        ],
        examStepId: "val-07-young-cyclical-private-firms--exam",
        postclassSessions: ["20", "21", "22"],
      },
      {
        id: "val-08-real-options-synergy-acquisitions",
        order: 8,
        title: "Real Options, Acquisition Synergy & Value Enhancement",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Some value comes from flexibility, and acquisitions promise synergy. Learn when the options to delay, expand or abandon add value, how to value synergy without counting it twice, why acquirers so often overpay, and which levers actually enhance value.",
        prompt:
          "Teach me Real Options, Acquisition Synergy & Value Enhancement from Valuation: Option to Delay, Expand & Abandon, Valuing Synergy Without Double Counting, Why Acquirers Overpay and Levers of Value Enhancement.",
        expectedWidgets: ["Concept Map", "Statement Bridge", "Lecture Video", "Valuation Calculator"],
        steps: [
          { id: "val-08-real-options-synergy-acquisitions--s1", order: 1, title: "Option to Delay, Expand & Abandon", widget: "ConceptBreakdownMap" },
          { id: "val-08-real-options-synergy-acquisitions--s2", order: 2, title: "Valuing Synergy Without Double Counting", widget: "FinancialStatementBridge" },
          { id: "val-08-real-options-synergy-acquisitions--s3", order: 3, title: "Why Acquirers Overpay", widget: "LectureVideoCard" },
          { id: "val-08-real-options-synergy-acquisitions--s4", order: 4, title: "Levers of Value Enhancement", widget: "ValuationCalculator" },
        ],
        examStepId: "val-08-real-options-synergy-acquisitions--exam",
        postclassSessions: ["23", "24"],
      },
    ],
  },
  {
    slug: "investment-philosophies",
    code: "INV-401",
    order: 6,
    prerequisiteSlug: "valuation",
    corpusModules: ["investment-philosophies"],
    title: "Investment Philosophies",
    shortTitle: "Investment Philosophies",
    trackId: "valuation-investing",
    tagline:
      "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and indexing, against the evidence and its costs, and find the philosophy that fits you.",
    outcome:
      "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs behind it, and choose a philosophy that fits your time horizon and temperament.",
    level: "Core",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Financial Table", "Concept Map", "Distribution Chart"],
    units: [
      {
        id: "inv-01-risk-trading-costs-efficiency",
        order: 1,
        title: "Risk, Trading Costs & Market Efficiency",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "An investment philosophy is a set of beliefs about how markets work and where investors go wrong. Learn what separates a philosophy from a strategy, how trading costs and taxes eat into returns, what it means for a market to be efficient, and why most active funds still trail the index.",
        prompt:
          "Teach me Risk, Trading Costs & Market Efficiency from Investment Philosophies: What Is an Investment Philosophy, Bid-Ask Spreads, Price Impact & Taxes, Weak, Semi-Strong & Strong Efficiency and Why Most Active Funds Trail Benchmarks.",
        expectedWidgets: ["Concept Map", "Formula Card", "Financial Table", "Distribution Chart"],
        steps: [
          { id: "inv-01-risk-trading-costs-efficiency--s1", order: 1, title: "What Is an Investment Philosophy", widget: "ConceptBreakdownMap" },
          { id: "inv-01-risk-trading-costs-efficiency--s2", order: 2, title: "Bid-Ask Spreads, Price Impact & Taxes", widget: "FormulaBreakdownCard" },
          { id: "inv-01-risk-trading-costs-efficiency--s3", order: 3, title: "Weak, Semi-Strong & Strong Efficiency", widget: "FinancialComparisonTable" },
          { id: "inv-01-risk-trading-costs-efficiency--s4", order: 4, title: "Why Most Active Funds Trail Benchmarks", widget: "DistributionChart" },
        ],
        examStepId: "inv-01-risk-trading-costs-efficiency--exam",
        postclassSessions: ["1", "2N", "3N", "4N", "5", "6"],
      },
      {
        id: "inv-02-momentum-technical-analysis",
        order: 2,
        title: "Technical Analysis, Momentum & Behavioral Biases",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Price patterns are bets on investor behavior. See how anchoring, stories, overconfidence and herding lead investors astray, what the evidence says about short-term reversals and medium-term momentum, how trading volume changes the picture, and why trading costs eat into momentum profits.",
        prompt:
          "Teach me Technical Analysis, Momentum & Behavioral Biases from Investment Philosophies: Investor Psychology & Crowd Behavior, Short-Term Reversals vs. Intermediate Momentum, Price Patterns & Volume Evidence and Trading Cost Drag on Momentum.",
        expectedWidgets: ["Concept Map", "Cash Flow Timeline", "Slide Viewer", "Concept Quiz"],
        steps: [
          { id: "inv-02-momentum-technical-analysis--s1", order: 1, title: "Investor Psychology & Crowd Behavior", widget: "ConceptBreakdownMap" },
          { id: "inv-02-momentum-technical-analysis--s2", order: 2, title: "Short-Term Reversals vs. Intermediate Momentum", widget: "CashFlowTimelineChart" },
          { id: "inv-02-momentum-technical-analysis--s3", order: 3, title: "Price Patterns & Volume Evidence", widget: "SlideDeckViewer" },
          { id: "inv-02-momentum-technical-analysis--s4", order: 4, title: "Trading Cost Drag on Momentum", widget: "ConceptQuizCard" },
        ],
        examStepId: "inv-02-momentum-technical-analysis--exam",
        postclassSessions: ["7", "8", "9", "10", "11", "12", "13"],
      },
      {
        id: "inv-03-value-investing-contrarian-activist",
        order: 3,
        title: "Value Investing: Screeners, Contrarians & Activists",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Value investors hunt for bargains in different ways. Screen for low PE, low price to book and high dividends, guard against value traps with a margin of safety, weigh the evidence on buying the biggest losers, and see how activist investors try to create value by changing how companies are run.",
        prompt:
          "Teach me Value Investing: Screeners, Contrarians & Activists from Investment Philosophies: Passive Low-Multiple Screening, Margin of Safety & Value Traps, Contrarian Bets on Distressed Winners and Activist Value Creation.",
        expectedWidgets: ["Financial Table", "Concept Map", "Distribution Chart", "Lecture Video"],
        steps: [
          { id: "inv-03-value-investing-contrarian-activist--s1", order: 1, title: "Passive Low-Multiple Screening", widget: "FinancialComparisonTable" },
          { id: "inv-03-value-investing-contrarian-activist--s2", order: 2, title: "Margin of Safety & Value Traps", widget: "ConceptBreakdownMap" },
          { id: "inv-03-value-investing-contrarian-activist--s3", order: 3, title: "Contrarian Bets on Distressed Winners", widget: "DistributionChart" },
          { id: "inv-03-value-investing-contrarian-activist--s4", order: 4, title: "Activist Value Creation", widget: "LectureVideoCard" },
        ],
        examStepId: "inv-03-value-investing-contrarian-activist--exam",
        postclassSessions: ["14", "15", "16", "17", "18", "19", "20", "21"],
      },
      {
        id: "inv-04-growth-investing-ipos-garp",
        order: 4,
        title: "Growth Investing, Small Caps, IPOs & GARP",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Growth investors bet that markets misprice growth. Weigh the payoff to small-cap stocks, the first-day jump and long-run returns of initial public offerings, the discipline of buying growth at a reasonable price, and the trap of paying too much for growth.",
        prompt:
          "Teach me Growth Investing, Small Caps, IPOs & GARP from Investment Philosophies: Small-Cap & Young-Growth Payoffs, IPO Pop vs. Long-Run Returns, GARP & PEG Ratio Discipline and Growth Trap Sensitivity.",
        expectedWidgets: ["Growth Visualizer", "Financial Table", "Formula Card", "Sensitivity Matrix"],
        steps: [
          { id: "inv-04-growth-investing-ipos-garp--s1", order: 1, title: "Small-Cap & Young-Growth Payoffs", widget: "CompoundGrowthVisualizer" },
          { id: "inv-04-growth-investing-ipos-garp--s2", order: 2, title: "IPO Pop vs. Long-Run Returns", widget: "FinancialComparisonTable" },
          { id: "inv-04-growth-investing-ipos-garp--s3", order: 3, title: "GARP & PEG Ratio Discipline", widget: "FormulaBreakdownCard" },
          { id: "inv-04-growth-investing-ipos-garp--s4", order: 4, title: "Growth Trap Sensitivity", widget: "SensitivityMatrix" },
        ],
        examStepId: "inv-04-growth-investing-ipos-garp--exam",
        postclassSessions: ["22", "23", "24", "25", "26", "27", "28"],
      },
      {
        id: "inv-05-information-trading-arbitrage",
        order: 5,
        title: "Information Trading, Earnings Surprises & Arbitrage",
        kind: "calculator",
        level: "Advanced",
        duration: "25 min",
        summary:
          "Some investors try to profit from news before or after the market prices it in, and others from price gaps between similar assets. See how prices drift after earnings surprises, what insider trading and price run-ups before announcements reveal, and how arbitrage ranges from riskless to risky.",
        prompt:
          "Teach me Information Trading, Earnings Surprises & Arbitrage from Investment Philosophies: Post-Earnings Announcement Drift, Insider Trading & Acquisition Rumors and Pure, Near & Speculative Arbitrage.",
        expectedWidgets: ["Cash Flow Timeline", "Slide Viewer", "Financial Table"],
        steps: [
          { id: "inv-05-information-trading-arbitrage--s1", order: 1, title: "Post-Earnings Announcement Drift", widget: "CashFlowTimelineChart" },
          { id: "inv-05-information-trading-arbitrage--s2", order: 2, title: "Insider Trading & Acquisition Rumors", widget: "SlideDeckViewer" },
          { id: "inv-05-information-trading-arbitrage--s3", order: 3, title: "Pure, Near & Speculative Arbitrage", widget: "FinancialComparisonTable" },
        ],
        examStepId: "inv-05-information-trading-arbitrage--exam",
        postclassSessions: ["29", "30", "31", "32", "33", "34"],
      },
      {
        id: "inv-06-market-timing-indexing-alternatives",
        order: 6,
        title: "Market Timing, Passive Indexing & Picking Your Style",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "The last lesson asks whether to trade at all. See why market timing rarely beats staying invested, why low-cost index funds beat most active investors after costs, and how to choose a philosophy that fits your time horizon, temperament and beliefs about how markets fail.",
        prompt:
          "Teach me Market Timing, Passive Indexing & Picking Your Style from Investment Philosophies: Why Market Timing Rarely Beats Buy-and-Hold, Low-Cost Indexing Power, Matching Philosophy to Your Personality and Building Your Personal Playbook.",
        expectedWidgets: ["Growth Visualizer", "Distribution Chart", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "inv-06-market-timing-indexing-alternatives--s1", order: 1, title: "Why Market Timing Rarely Beats Buy-and-Hold", widget: "CompoundGrowthVisualizer" },
          { id: "inv-06-market-timing-indexing-alternatives--s2", order: 2, title: "Low-Cost Indexing Power", widget: "DistributionChart" },
          { id: "inv-06-market-timing-indexing-alternatives--s3", order: 3, title: "Matching Philosophy to Your Personality", widget: "FinancialComparisonTable" },
          { id: "inv-06-market-timing-indexing-alternatives--s4", order: 4, title: "Building Your Personal Playbook", widget: "ConceptQuizCard" },
        ],
        examStepId: "inv-06-market-timing-indexing-alternatives--exam",
        postclassSessions: ["35", "36", "37", "38N", "39N", "40N", "41N", "42N"],
      },
    ],
  },
  {
    slug: "corporate-life-cycle",
    code: "CLC-501",
    order: 7,
    prerequisiteSlug: "investment-philosophies",
    corpusModules: ["corporate-life-cycle"],
    title: "The Corporate Life Cycle",
    shortTitle: "Life Cycle",
    trackId: "valuation-investing",
    tagline:
      "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and the investors it attracts all change as it ages.",
    outcome:
      "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation and story fit that stage, drawing on all six earlier classes.",
    level: "Advanced",
    estimatedHours: "2 hrs",
    defaultWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Concept Map"],
    units: [
      {
        id: "clc-01-six-stage-life-cycle-framework",
        order: 1,
        title: "The Six-Stage Corporate Life Cycle Framework",
        kind: "calculator",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Every business is born, grows up, matures and eventually declines. Learn the six stages of the corporate life cycle, how revenue growth, margins, reinvestment and cash flows change from one stage to the next, and how to tell which stage a company is in.",
        prompt:
          "Teach me The Six-Stage Corporate Life Cycle Framework from The Corporate Life Cycle: Birth to Decline Across Every Firm, How Cash Flows Shift by Stage and Matching Metrics to Life-Cycle Stage.",
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Financial Table"],
        steps: [
          { id: "clc-01-six-stage-life-cycle-framework--s1", order: 1, title: "Birth to Decline Across Every Firm", widget: "CorporateLifeCycleMap" },
          { id: "clc-01-six-stage-life-cycle-framework--s2", order: 2, title: "How Cash Flows Shift by Stage", widget: "CashFlowTimelineChart" },
          { id: "clc-01-six-stage-life-cycle-framework--s3", order: 3, title: "Matching Metrics to Life-Cycle Stage", widget: "FinancialComparisonTable" },
        ],
        examStepId: "clc-01-six-stage-life-cycle-framework--exam",
        postclassSessions: [],
      },
      {
        id: "clc-02-startups-young-growth-firms",
        order: 2,
        title: "Start-Ups & Young Growth Companies",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Start-ups and young companies have little history, lose money and burn cash, so their value rests on a story about what they could become. See how that story becomes valuation inputs, why so many young businesses fail and how venture capitalists price them, and what fast revenue growth costs in reinvestment.",
        prompt:
          "Teach me Start-Ups & Young Growth Companies from The Corporate Life Cycle: Story Over Spreadsheets, Survival Risk & Venture Financing, High Growth With Negative Cash Flow and Reading Early-Stage Slides.",
        expectedWidgets: ["Concept Map", "Distribution Chart", "Growth Visualizer", "Slide Viewer"],
        steps: [
          { id: "clc-02-startups-young-growth-firms--s1", order: 1, title: "Story Over Spreadsheets", widget: "ConceptBreakdownMap" },
          { id: "clc-02-startups-young-growth-firms--s2", order: 2, title: "Survival Risk & Venture Financing", widget: "DistributionChart" },
          { id: "clc-02-startups-young-growth-firms--s3", order: 3, title: "High Growth With Negative Cash Flow", widget: "CompoundGrowthVisualizer" },
          { id: "clc-02-startups-young-growth-firms--s4", order: 4, title: "Reading Early-Stage Slides", widget: "SlideDeckViewer" },
        ],
        examStepId: "clc-02-startups-young-growth-firms--exam",
        postclassSessions: [],
      },
      {
        id: "clc-03-scaling-transitions-growth-financing",
        order: 3,
        title: "Scaling Up, Transitions & Growth Financing",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "Young businesses that survive must prove their business model can make money and then decide whether, and how fast, to scale up. Learn the bar mitzvah moment and the scaling-up test, why debt capacity grows only as earnings grow, and why growth creates value only when the return on capital beats the cost of capital.",
        prompt:
          "Teach me Scaling Up, Transitions & Growth Financing from The Corporate Life Cycle: Surviving the Bar Mitzvah Moment, Shifting From Equity to Debt Capacity and Reinvestment Discipline & ROIC.",
        expectedWidgets: ["Life Cycle Map", "Capital Structure Curve", "Valuation Calculator"],
        steps: [
          { id: "clc-03-scaling-transitions-growth-financing--s1", order: 1, title: "Surviving the Bar Mitzvah Moment", widget: "CorporateLifeCycleMap" },
          { id: "clc-03-scaling-transitions-growth-financing--s2", order: 2, title: "Shifting From Equity to Debt Capacity", widget: "CapitalStructureCurveChart" },
          { id: "clc-03-scaling-transitions-growth-financing--s3", order: 3, title: "Reinvestment Discipline & ROIC", widget: "ValuationCalculator" },
        ],
        examStepId: "clc-03-scaling-transitions-growth-financing--exam",
        postclassSessions: [],
      },
      {
        id: "clc-04-mature-cash-cows-dividends",
        order: 4,
        title: "Mature Cash Cows, Dividends & Valuation Stability",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Mature companies have stable margins, steady earnings and more cash than they can reinvest well, so their value depends heavily on how they borrow and what they do with that cash. Learn why debt capacity peaks here, how much cash a firm can afford to return, how to value it, and why change often comes from outside.",
        prompt:
          "Teach me Mature Cash Cows, Dividends & Valuation Stability from The Corporate Life Cycle: Peak Operating Margins & Stable Debt, Returning Cash Without Destroying Value, Mature Firm DCF & Multiples and Fighting Corporate Complacency.",
        expectedWidgets: ["Capital Structure Curve", "Statement Bridge", "Valuation Calculator", "Lecture Video"],
        steps: [
          { id: "clc-04-mature-cash-cows-dividends--s1", order: 1, title: "Peak Operating Margins & Stable Debt", widget: "CapitalStructureCurveChart" },
          { id: "clc-04-mature-cash-cows-dividends--s2", order: 2, title: "Returning Cash Without Destroying Value", widget: "FinancialStatementBridge" },
          { id: "clc-04-mature-cash-cows-dividends--s3", order: 3, title: "Mature Firm DCF & Multiples", widget: "ValuationCalculator" },
          { id: "clc-04-mature-cash-cows-dividends--s4", order: 4, title: "Fighting Corporate Complacency", widget: "LectureVideoCard" },
        ],
        examStepId: "clc-04-mature-cash-cows-dividends--exam",
        postclassSessions: [],
      },
      {
        id: "clc-05-decline-aging-gracefully-capstone",
        order: 5,
        title: "Decline, Aging Gracefully & Complete Finance Capstone",
        kind: "calculator",
        level: "Advanced",
        duration: "35 min",
        summary:
          "Decline is a stage to manage, not a failure to deny: learn to spot its signs, see how shrinking through divestitures can still create value, and allow for the real chance of failure. Then pull all seven classes together and check whether a company is acting its age.",
        prompt:
          "Teach me Decline, Aging Gracefully & Complete Finance Capstone from The Corporate Life Cycle: Recognizing Structural Decline, Shrinking Gracefully & Divesting, Integrating All 7 Classes Into One Decision and Capstone Synthesis Check.",
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Concept Map", "Concept Quiz"],
        steps: [
          { id: "clc-05-decline-aging-gracefully-capstone--s1", order: 1, title: "Recognizing Structural Decline", widget: "CorporateLifeCycleMap" },
          { id: "clc-05-decline-aging-gracefully-capstone--s2", order: 2, title: "Shrinking Gracefully & Divesting", widget: "CashFlowTimelineChart" },
          { id: "clc-05-decline-aging-gracefully-capstone--s3", order: 3, title: "Integrating All 7 Classes Into One Decision", widget: "ConceptBreakdownMap" },
          { id: "clc-05-decline-aging-gracefully-capstone--s4", order: 4, title: "Capstone Synthesis Check", widget: "ConceptQuizCard" },
        ],
        examStepId: "clc-05-decline-aging-gracefully-capstone--exam",
        postclassSessions: [],
      },
    ],
  },
];

/** Unit ids of the earlier hand-written syllabus, mapped to the lesson now teaching that topic. */
export const LEGACY_UNIT_IDS: Readonly<Record<string, string>> = {
  "accounting-01-identity": "acc-04-balance-sheet",
  "accounting-02-accrual-cash": "acc-02-cash-vs-profit",
  "accounting-03-rd-leases": "acc-07-fixing-accounting",
  "accounting-04-quiz": "acc-08-ratios-and-real-filings",
  "acc-02-income-statement": "acc-03-income-statement",
  "acc-03-balance-sheet": "acc-04-balance-sheet",
  "acc-04-cash-flow-statement": "acc-05-cash-flow-statement",
  "acc-05-accounting-inconsistencies": "acc-07-fixing-accounting",
  "acc-06-financial-ratios-roic": "acc-08-ratios-and-real-filings",
  "statistics-01-distributions": "stat-03-distributions-and-tails",
  "statistics-02-regression": "stat-04-correlation-and-regression",
  "statistics-03-correlation": "stat-04-correlation-and-regression",
  "statistics-04-quiz": "stat-06-simulation-and-uncertainty",
  "foundations-01-tvm": "fin-03-time-value-of-money",
  "foundations-02-risk-return": "fin-02-understanding-measuring-risk",
  "foundations-03-capm": "fin-02-understanding-measuring-risk",
  "foundations-04-quiz": "fin-04-valuing-bonds-and-yields",
  "cf-online-02-hurdle-rate": "cf-04-cost-of-debt-and-wacc",
  "lifecycle-01-map": "clc-01-six-stage-life-cycle-framework",
  "lifecycle-02-young-firms": "clc-02-startups-young-growth-firms",
  "lifecycle-03-mature-decline": "clc-04-mature-cash-cows-dividends",
  "lifecycle-04-quiz": "clc-05-decline-aging-gracefully-capstone",
  "cf-mba-03-dividends-buybacks": "cf-08-dividend-policy-returning-cash",
  "cf-ug-02-side-costs": "cf-05-investment-returns-npv-irr",
  "cf-exec-02-corporate-governance": "cf-01-objective-function-governance",
  "cf-exec-03-value-levers": "val-08-real-options-synergy-acquisitions",
  "val-online-01-wacc-dcf": "val-02-discount-rates-country-risk",
  "val-online-02-terminal-value": "val-04-fundamental-growth-terminal-value",
  "val-online-03-fcff-fcfe": "val-03-free-cash-flows-reinvestment",
  "inv-phil-01-landscape": "inv-01-risk-trading-costs-efficiency",
  "inv-phil-02-value-investing": "inv-03-value-investing-contrarian-activist",
  "inv-phil-04-quiz": "inv-06-market-timing-indexing-alternatives",
  "val-mba-01-narrative": "val-01-intrinsic-value-narrative-numbers",
  "val-mba-02-country-risk": "val-02-discount-rates-country-risk",
  "val-ug-02-reinvestment-growth": "val-04-fundamental-growth-terminal-value",
  "val-ug-03-distressed-cyclical": "val-07-young-cyclical-private-firms",
  "standalone-01-inflation": "fin-06-inflation-rates-currencies",
  "standalone-03-pricing-power": "val-04-fundamental-growth-terminal-value",
};

const COURSE_BY_SLUG = new Map<string, CourseModule>(
  COURSE_MODULES.map((course) => [course.slug, course]),
);

const TRACK_BY_ID = new Map<TrackId, CourseTrack>(
  COURSE_TRACKS.map((track) => [track.id, track]),
);

export function getCourseBySlug(slug: string | null | undefined): CourseModule | null {
  if (!slug) return null;
  return COURSE_BY_SLUG.get(slug) ?? null;
}

export function getTrackById(trackId: TrackId): CourseTrack {
  const track = TRACK_BY_ID.get(trackId);
  if (!track) throw new Error(`Unknown trackId: ${trackId}`);
  return track;
}

export function getCoursesByTrack(trackId: TrackId): readonly CourseModule[] {
  return COURSE_MODULES.filter((course) => course.trackId === trackId);
}

export function getTracksWithCourses(): Array<{
  track: CourseTrack;
  courses: readonly CourseModule[];
}> {
  return COURSE_TRACKS.map((track) => ({
    track,
    courses: getCoursesByTrack(track.id),
  }));
}

export function getAllCourseSlugs(): string[] {
  return COURSE_MODULES.map((course) => course.slug);
}

export function getTotalUnitCount(): number {
  return COURSE_MODULES.reduce((sum, course) => sum + course.units.length, 0);
}

export function getTotalEstimatedHours(): number {
  const total = COURSE_MODULES.reduce((sum, course) => {
    const match = course.estimatedHours.match(/\d+(?:\.\d+)?/);
    return sum + (match ? Number(match[0]) : 0);
  }, 0);
  return Math.round(total);
}

export function getUnitById(
  courseSlug: string,
  unitId: string | null | undefined,
): LessonUnit | null {
  if (!unitId) return null;
  const course = getCourseBySlug(courseSlug);
  if (!course) return null;
  return course.units.find((unit) => unit.id === unitId) ?? null;
}

/** The course and lesson of a lesson id, wherever it is in the catalog. */
export function findLesson(lessonId: string | null | undefined): { course: CourseModule; unit: LessonUnit } | null {
  if (!lessonId) return null;
  for (const course of COURSE_MODULES) {
    const unit = course.units.find((candidate) => candidate.id === lessonId);
    if (unit) return { course, unit };
  }
  return null;
}

export function getNextUnit(
  courseSlug: string,
  currentUnitId: string | null | undefined,
): { courseSlug: string; unit: LessonUnit } | null {
  const course = getCourseBySlug(courseSlug);
  if (!course) return null;
  if (!currentUnitId) {
    const first = course.units[0];
    return first ? { courseSlug: course.slug, unit: first } : null;
  }
  const index = course.units.findIndex((unit) => unit.id === currentUnitId);
  if (index >= 0 && index + 1 < course.units.length) {
    return { courseSlug: course.slug, unit: course.units[index + 1] };
  }
  // Advance to first unit of next course in curriculum order.
  const courseIdx = COURSE_MODULES.findIndex((c) => c.slug === course.slug);
  if (courseIdx >= 0 && courseIdx + 1 < COURSE_MODULES.length) {
    const nextCourse = COURSE_MODULES[courseIdx + 1];
    const first = nextCourse.units[0];
    if (first) return { courseSlug: nextCourse.slug, unit: first };
  }
  return null;
}
