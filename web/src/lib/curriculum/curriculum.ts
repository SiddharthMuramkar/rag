// The 3-track, 13-course, 52-lesson catalog of ragbot/course/catalog.py, one course per ragbot/filters.py
// MODULE_MAP slug. The studio renders lessons and their steps from it without a request; the course API
// (GET /api/course/catalog and /lessons/{id}) has the same ids.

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
};

export type CourseModule = {
  slug: string;
  code: string;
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
    code: "TRACK 01",
    description:
      "Financial statements, statistical tools, and time value of money that anchor every downstream model.",
  },
  {
    id: "corporate-finance",
    label: "Corporate Finance",
    code: "TRACK 02",
    description:
      "First principles of capital allocation: hurdle rates, investment returns, capital structure, and dividend policy.",
  },
  {
    id: "valuation-investing",
    label: "Valuation & Investing",
    code: "TRACK 03",
    description:
      "Intrinsic DCF valuation, relative multiples, investment philosophies, and real-world corporate valuation sessions.",
  },
];

export const COURSE_MODULES: readonly CourseModule[] = [
  {
    slug: "accounting",
    code: "ACC-101",
    title: "Accounting 101",
    shortTitle: "Accounting",
    trackId: "foundations",
    tagline:
      "Read balance sheets, income statements, and cash flows like a valuation analyst — not a bookkeeper.",
    outcome:
      "Reconcile accrual earnings with cash flows, restate R&D and leases, and measure returns on invested capital.",
    level: "Introductory",
    estimatedHours: "6 hrs",
    defaultWidgets: ["Financial Table", "Formula Card", "Concept Quiz"],
    units: [
      {
        id: "accounting-01-balance-sheet-views",
        order: 1,
        title: "Accounting vs. Financial Balance Sheet",
        kind: "concept",
        level: "Introductory",
        duration: "25 min",
        summary:
          "See what an accounting balance sheet really records: assets in place at what was paid for them, an acquisition plug called goodwill, and a book equity that cannot measure intrinsic value. Then contrast it with a financial view that also counts growth and the intangibles accounting leaves out.",
        prompt:
          "Teach me Accounting vs. Financial Balance Sheet from Accounting 101: Dueling Views: Capital Invested, Current Value or Liquidation Value, Goodwill: The Acquisition Plug, Why Book Equity Is Not Intrinsic Value and What the Balance Sheet Leaves Out: Growth and Intangibles.",
        expectedWidgets: ["Financial Table", "Formula Card", "Concept Quiz"],
        steps: [
          { id: "accounting-01-balance-sheet-views--s1", order: 1, title: "Dueling Views: Capital Invested, Current Value or Liquidation Value", widget: "FinancialComparisonTable" },
          { id: "accounting-01-balance-sheet-views--s2", order: 2, title: "Goodwill: The Acquisition Plug", widget: "FormulaBreakdownCard" },
          { id: "accounting-01-balance-sheet-views--s3", order: 3, title: "Why Book Equity Is Not Intrinsic Value", widget: "ConceptQuizCard" },
          { id: "accounting-01-balance-sheet-views--s4", order: 4, title: "What the Balance Sheet Leaves Out: Growth and Intangibles", widget: "FinancialComparisonTable" },
        ],
        examStepId: "accounting-01-balance-sheet-views--exam",
      },
      {
        id: "accounting-02-earnings-to-cash-flow",
        order: 2,
        title: "Accrual Earnings to Cash Flow Bridge",
        kind: "case",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Walk accrual earnings down the income statement, then bridge net income to the cash a business actually generates and to the dividends it could have afforded to pay.",
        prompt:
          "Teach me Accrual Earnings to Cash Flow Bridge from Accounting 101: Accrual Earnings: Revenues Down to Net Income, From Net Income to Cash Flow from Operations, Three Sections of Cash Flow Across the Life Cycle and Potential Dividends: Free Cash Flow to Equity.",
        expectedWidgets: ["Statement Bridge", "Financial Table", "Formula Card"],
        steps: [
          { id: "accounting-02-earnings-to-cash-flow--s1", order: 1, title: "Accrual Earnings: Revenues Down to Net Income", widget: "FinancialStatementBridge" },
          { id: "accounting-02-earnings-to-cash-flow--s2", order: 2, title: "From Net Income to Cash Flow from Operations", widget: "FinancialStatementBridge" },
          { id: "accounting-02-earnings-to-cash-flow--s3", order: 3, title: "Three Sections of Cash Flow Across the Life Cycle", widget: "FinancialComparisonTable" },
          { id: "accounting-02-earnings-to-cash-flow--s4", order: 4, title: "Potential Dividends: Free Cash Flow to Equity", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "accounting-02-earnings-to-cash-flow--exam",
      },
      {
        id: "accounting-03-capitalizing-rd-leases",
        order: 3,
        title: "Capitalizing R&D & Leases",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Classify expenses the way a financial analyst would, then restate R&D as a capital expense and leases as debt, and see what those corrections do to operating income, debt and invested capital.",
        prompt:
          "Teach me Capitalizing R&D & Leases from Accounting 101: Operating, Financing or Capital Expense?, Capitalizing R&D: Amgen's Research Asset, Leases Are Debt and What Capitalizing Changes.",
        expectedWidgets: ["Financial Table", "Statement Bridge", "Formula Card"],
        steps: [
          { id: "accounting-03-capitalizing-rd-leases--s1", order: 1, title: "Operating, Financing or Capital Expense?", widget: "FinancialComparisonTable" },
          { id: "accounting-03-capitalizing-rd-leases--s2", order: 2, title: "Capitalizing R&D: Amgen's Research Asset", widget: "FinancialStatementBridge" },
          { id: "accounting-03-capitalizing-rd-leases--s3", order: 3, title: "Leases Are Debt", widget: "FormulaBreakdownCard" },
          { id: "accounting-03-capitalizing-rd-leases--s4", order: 4, title: "What Capitalizing Changes", widget: "FinancialComparisonTable" },
        ],
        examStepId: "accounting-03-capitalizing-rd-leases--exam",
      },
      {
        id: "accounting-04-ratios-roic",
        order: 4,
        title: "Ratios, ROIC & Statement Analysis",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Turn financial statements into the ratios that matter: profit margins, invested capital, returns on equity and on capital that respect the consistency rule, and the ratios that signal default risk.",
        prompt:
          "Teach me Ratios, ROIC & Statement Analysis from Accounting 101: Profit Margins: Gross, Operating, EBITDA and Net, Building Invested Capital, ROE, ROIC and the Consistency Rule and Debt Ratios, Coverage and Default Risk.",
        expectedWidgets: ["Financial Table", "Statement Bridge", "Formula Card", "Concept Quiz"],
        steps: [
          { id: "accounting-04-ratios-roic--s1", order: 1, title: "Profit Margins: Gross, Operating, EBITDA and Net", widget: "FinancialComparisonTable" },
          { id: "accounting-04-ratios-roic--s2", order: 2, title: "Building Invested Capital", widget: "FinancialStatementBridge" },
          { id: "accounting-04-ratios-roic--s3", order: 3, title: "ROE, ROIC and the Consistency Rule", widget: "FormulaBreakdownCard" },
          { id: "accounting-04-ratios-roic--s4", order: 4, title: "Debt Ratios, Coverage and Default Risk", widget: "ConceptQuizCard" },
        ],
        examStepId: "accounting-04-ratios-roic--exam",
      },
    ],
  },
  {
    slug: "statistics",
    code: "STAT-102",
    title: "Statistics 101",
    shortTitle: "Statistics",
    trackId: "foundations",
    tagline:
      "Distributions, correlations, and regressions built for noisy financial data and beta estimation.",
    outcome:
      "Estimate regressions, test significance, and read skewed market distributions.",
    level: "Introductory",
    estimatedHours: "5 hrs",
    defaultWidgets: ["Formula Card", "Financial Table", "Concept Quiz"],
    units: [
      {
        id: "statistics-01-return-distributions",
        order: 1,
        title: "Return Distributions, Skewness & Fat Tails",
        kind: "concept",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Describe historical returns on stocks, bonds and bills with means, medians and standard deviations, then measure the skewness and fat tails that make financial returns depart from the normal distribution.",
        prompt:
          "Teach me Return Distributions, Skewness & Fat Tails from Statistics 101: Describing Returns: Stocks, Bonds and Bills, Shapes of Distributions: Skewed and Fat-Tailed, Measuring Skewness and Kurtosis and Testing for Normality: Disney, Apple and the S&P 500.",
        expectedWidgets: ["Financial Table", "Slide Viewer", "Formula Card"],
        steps: [
          { id: "statistics-01-return-distributions--s1", order: 1, title: "Describing Returns: Stocks, Bonds and Bills", widget: "FinancialComparisonTable" },
          { id: "statistics-01-return-distributions--s2", order: 2, title: "Shapes of Distributions: Skewed and Fat-Tailed", widget: "SlideDeckViewer" },
          { id: "statistics-01-return-distributions--s3", order: 3, title: "Measuring Skewness and Kurtosis", widget: "FormulaBreakdownCard" },
          { id: "statistics-01-return-distributions--s4", order: 4, title: "Testing for Normality: Disney, Apple and the S&P 500", widget: "FinancialComparisonTable" },
        ],
        examStepId: "statistics-01-return-distributions--exam",
      },
      {
        id: "statistics-02-linear-regression",
        order: 2,
        title: "Linear Regression, Slope & R-Squared",
        kind: "concept",
        level: "Core",
        duration: "30 min",
        summary:
          "Fit a best-fit line through a scatter plot, read its intercept, slope and R-squared, judge which coefficients are statistically significant, and use a regression to make, and question, a prediction.",
        prompt:
          "Teach me Linear Regression, Slope & R-Squared from Statistics 101: The Best-Fit Line: Intercept and Slope, Reading the Output: R-Squared, t-Statistics and p-Values, Regression and Prediction: Earnings Yields and T-Bond Rates and Multiple Regression and Multicollinearity.",
        expectedWidgets: ["Formula Card", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "statistics-02-linear-regression--s1", order: 1, title: "The Best-Fit Line: Intercept and Slope", widget: "FormulaBreakdownCard" },
          { id: "statistics-02-linear-regression--s2", order: 2, title: "Reading the Output: R-Squared, t-Statistics and p-Values", widget: "FinancialComparisonTable" },
          { id: "statistics-02-linear-regression--s3", order: 3, title: "Regression and Prediction: Earnings Yields and T-Bond Rates", widget: "FormulaBreakdownCard" },
          { id: "statistics-02-linear-regression--s4", order: 4, title: "Multiple Regression and Multicollinearity", widget: "ConceptQuizCard" },
        ],
        examStepId: "statistics-02-linear-regression--exam",
      },
      {
        id: "statistics-03-correlation-portfolio-risk",
        order: 3,
        title: "Covariance, Correlation & Portfolio Risk",
        kind: "concept",
        level: "Core",
        duration: "25 min",
        summary:
          "Measure how two variables move together with covariance and correlation, resist reading causation into correlation, and use a stock's co-movement with the market to measure the risk it adds to a diversified portfolio.",
        prompt:
          "Teach me Covariance, Correlation & Portfolio Risk from Statistics 101: Covariance: Do Two Variables Move Together?, Correlation: Covariance on a Common Scale, Correlation Is Not Causation and Portfolio Risk: Co-Movement with the Market.",
        expectedWidgets: ["Formula Card", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "statistics-03-correlation-portfolio-risk--s1", order: 1, title: "Covariance: Do Two Variables Move Together?", widget: "FormulaBreakdownCard" },
          { id: "statistics-03-correlation-portfolio-risk--s2", order: 2, title: "Correlation: Covariance on a Common Scale", widget: "FinancialComparisonTable" },
          { id: "statistics-03-correlation-portfolio-risk--s3", order: 3, title: "Correlation Is Not Causation", widget: "ConceptQuizCard" },
          { id: "statistics-03-correlation-portfolio-risk--s4", order: 4, title: "Portfolio Risk: Co-Movement with the Market", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "statistics-03-correlation-portfolio-risk--exam",
      },
      {
        id: "statistics-04-market-noise",
        order: 4,
        title: "Statistical Noise in Market Data",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Separate sampling bias from sampling noise, measure noise with standard errors, see how the choice of time period can create or erase a finding, and test whether the market's up days are just a coin toss.",
        prompt:
          "Teach me Statistical Noise in Market Data from Statistics 101: Bias Versus Noise in Samples, Standard Errors: How Noise Shrinks with Sample Size, Time-Period Bias: The Vanishing Small-Cap Premium and Is the Market a Coin Toss? Testing Up Days.",
        expectedWidgets: ["Concept Quiz", "Sensitivity Matrix", "Financial Table", "Formula Card"],
        steps: [
          { id: "statistics-04-market-noise--s1", order: 1, title: "Bias Versus Noise in Samples", widget: "ConceptQuizCard" },
          { id: "statistics-04-market-noise--s2", order: 2, title: "Standard Errors: How Noise Shrinks with Sample Size", widget: "SensitivityMatrix" },
          { id: "statistics-04-market-noise--s3", order: 3, title: "Time-Period Bias: The Vanishing Small-Cap Premium", widget: "FinancialComparisonTable" },
          { id: "statistics-04-market-noise--s4", order: 4, title: "Is the Market a Coin Toss? Testing Up Days", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "statistics-04-market-noise--exam",
      },
    ],
  },
  {
    slug: "foundations-of-finance",
    code: "FIN-103",
    title: "Foundations of Finance",
    shortTitle: "Foundations",
    trackId: "foundations",
    tagline:
      "Time value of money, bond pricing, diversification, and the CAPM from first principles.",
    outcome:
      "Price cash flows across time and link risk premia to expected returns.",
    level: "Introductory",
    estimatedHours: "7 hrs",
    defaultWidgets: ["Valuation Calculator", "Formula Card", "Concept Quiz"],
    units: [
      {
        id: "foundations-01-time-value-discounting",
        order: 1,
        title: "Time Value of Money & Discounting",
        kind: "calculator",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Learn why a dollar today is worth more than a dollar tomorrow, then discount and compound single cash flows, adjust for compounding frequency, and value annuities and growing perpetuities.",
        prompt:
          "Teach me Time Value of Money & Discounting from Foundations of Finance: Cash Flows on a Time Line, Present Value and Future Value of a Single Cash Flow, Compounding Frequency and the Effective Annual Rate and Annuities and Growing Perpetuities.",
        expectedWidgets: ["Cash Flow Timeline", "Valuation Calculator", "Formula Card"],
        steps: [
          { id: "foundations-01-time-value-discounting--s1", order: 1, title: "Cash Flows on a Time Line", widget: "CashFlowTimelineChart" },
          { id: "foundations-01-time-value-discounting--s2", order: 2, title: "Present Value and Future Value of a Single Cash Flow", widget: "ValuationCalculator" },
          { id: "foundations-01-time-value-discounting--s3", order: 3, title: "Compounding Frequency and the Effective Annual Rate", widget: "FormulaBreakdownCard" },
          { id: "foundations-01-time-value-discounting--s4", order: 4, title: "Annuities and Growing Perpetuities", widget: "ValuationCalculator" },
        ],
        examStepId: "foundations-01-time-value-discounting--exam",
      },
      {
        id: "foundations-02-bond-pricing",
        order: 2,
        title: "Bond Pricing, Yield & Duration",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Price a bond as the present value of its coupons and face value, connect its price to its yield to maturity, see why longer and lower-coupon bonds swing more with interest rates, and add a default spread for credit risk.",
        prompt:
          "Teach me Bond Pricing, Yield & Duration from Foundations of Finance: A Bond as a Time Line of Promised Cash Flows, Price, Yield to Maturity and Current Yield, Interest Rate Risk: Maturity, Coupon and Duration and Default Risk and the Default Spread.",
        expectedWidgets: ["Cash Flow Timeline", "Valuation Calculator", "Formula Card"],
        steps: [
          { id: "foundations-02-bond-pricing--s1", order: 1, title: "A Bond as a Time Line of Promised Cash Flows", widget: "CashFlowTimelineChart" },
          { id: "foundations-02-bond-pricing--s2", order: 2, title: "Price, Yield to Maturity and Current Yield", widget: "ValuationCalculator" },
          { id: "foundations-02-bond-pricing--s3", order: 3, title: "Interest Rate Risk: Maturity, Coupon and Duration", widget: "ValuationCalculator" },
          { id: "foundations-02-bond-pricing--s4", order: 4, title: "Default Risk and the Default Spread", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "foundations-02-bond-pricing--exam",
      },
      {
        id: "foundations-03-diversification-market-risk",
        order: 3,
        title: "Risk, Diversification & Market Risk",
        kind: "concept",
        level: "Core",
        duration: "25 min",
        summary:
          "See why risk-averse investors demand a premium for bearing risk, how diversifying across imperfectly correlated investments cuts portfolio risk, and why only market risk, the risk a diversified marginal investor cannot shed, earns a reward.",
        prompt:
          "Teach me Risk, Diversification & Market Risk from Foundations of Finance: Risk Aversion and the Risk Premium, The Mean-Variance View of Two Stocks and a Portfolio, Why Diversification Works: The Portfolio Variance Formula and Firm-Specific Versus Market Risk and the Marginal Investor.",
        expectedWidgets: ["Concept Quiz", "Financial Table", "Formula Card"],
        steps: [
          { id: "foundations-03-diversification-market-risk--s1", order: 1, title: "Risk Aversion and the Risk Premium", widget: "ConceptQuizCard" },
          { id: "foundations-03-diversification-market-risk--s2", order: 2, title: "The Mean-Variance View of Two Stocks and a Portfolio", widget: "FinancialComparisonTable" },
          { id: "foundations-03-diversification-market-risk--s3", order: 3, title: "Why Diversification Works: The Portfolio Variance Formula", widget: "FormulaBreakdownCard" },
          { id: "foundations-03-diversification-market-risk--s4", order: 4, title: "Firm-Specific Versus Market Risk and the Marginal Investor", widget: "FinancialComparisonTable" },
        ],
        examStepId: "foundations-03-diversification-market-risk--exam",
      },
      {
        id: "foundations-04-capm-riskfree-erp",
        order: 4,
        title: "CAPM, Risk-Free Rate & ERP",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Build the CAPM cost of equity from its three inputs: a risk-free rate that is default-free and in the right currency, a beta that measures market risk, and an equity risk premium for an average-risk investment, then compare the CAPM with its alternatives.",
        prompt:
          "Teach me CAPM, Risk-Free Rate & ERP from Foundations of Finance: What Makes a Rate Risk-Free, Beta and the CAPM Cost of Equity, The Equity Risk Premium and Beyond the CAPM: Multifactor and Proxy Models.",
        expectedWidgets: ["Formula Card", "Valuation Calculator", "Financial Table"],
        steps: [
          { id: "foundations-04-capm-riskfree-erp--s1", order: 1, title: "What Makes a Rate Risk-Free", widget: "FormulaBreakdownCard" },
          { id: "foundations-04-capm-riskfree-erp--s2", order: 2, title: "Beta and the CAPM Cost of Equity", widget: "ValuationCalculator" },
          { id: "foundations-04-capm-riskfree-erp--s3", order: 3, title: "The Equity Risk Premium", widget: "ValuationCalculator" },
          { id: "foundations-04-capm-riskfree-erp--s4", order: 4, title: "Beyond the CAPM: Multifactor and Proxy Models", widget: "FinancialComparisonTable" },
        ],
        examStepId: "foundations-04-capm-riskfree-erp--exam",
      },
    ],
  },
  {
    slug: "corporate-finance-online",
    code: "CF-201",
    title: "Corporate Finance (Online)",
    shortTitle: "Corp Fin Online",
    trackId: "corporate-finance",
    tagline:
      "The complete big picture of corporate finance: Investment, Financing, and Dividend principles.",
    outcome:
      "Compute hurdle rates, price debt from synthetic ratings, and evaluate projects with NPV and IRR.",
    level: "Core",
    estimatedHours: "14 hrs",
    defaultWidgets: ["Valuation Calculator", "Slide Viewer", "Concept Quiz"],
    units: [
      {
        id: "cf-online-01-objective",
        order: 1,
        title: "First Principles & Objective Function",
        kind: "concept",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Corporate finance comes down to three decisions (where to invest, how to fund the investments, and how much cash to return), all judged by one objective: maximizing the value of the business. See why that objective is usually stated as maximizing the stock price, and what can break the link.",
        prompt:
          "Teach me First Principles & Objective Function from Corporate Finance (Online): Three Decisions, One Objective, The Classical Objective and Its Linkages, Stockholders Versus Managers and When Reality Intrudes: Alternatives and Fixes.",
        expectedWidgets: ["Slide Viewer", "Financial Table", "Concept Quiz", "Excerpt Comparison"],
        steps: [
          { id: "cf-online-01-objective--s1", order: 1, title: "Three Decisions, One Objective", widget: "SlideDeckViewer" },
          { id: "cf-online-01-objective--s2", order: 2, title: "The Classical Objective and Its Linkages", widget: "FinancialComparisonTable" },
          { id: "cf-online-01-objective--s3", order: 3, title: "Stockholders Versus Managers", widget: "ConceptQuizCard" },
          { id: "cf-online-01-objective--s4", order: 4, title: "When Reality Intrudes: Alternatives and Fixes", widget: "ExcerptComparisonPanel" },
        ],
        examStepId: "cf-online-01-objective--exam",
      },
      {
        id: "cf-online-02-hurdle-wacc",
        order: 2,
        title: "Hurdle Rates & WACC",
        kind: "calculator",
        level: "Core",
        duration: "35 min",
        summary:
          "Build a hurdle rate step by step: a cost of equity from a risk-free rate, an equity risk premium and a bottom-up beta, blended with the after-tax cost of debt using market-value weights.",
        prompt:
          "Teach me Hurdle Rates & WACC from Corporate Finance (Online): Risk That Gets Priced, Risk-Free Rates and Equity Risk Premiums, Bottom-Up Betas and Financial Leverage and Market-Value Weights and the Cost of Capital.",
        expectedWidgets: ["Concept Quiz", "Financial Table", "Formula Card", "Valuation Calculator"],
        steps: [
          { id: "cf-online-02-hurdle-wacc--s1", order: 1, title: "Risk That Gets Priced", widget: "ConceptQuizCard" },
          { id: "cf-online-02-hurdle-wacc--s2", order: 2, title: "Risk-Free Rates and Equity Risk Premiums", widget: "FinancialComparisonTable" },
          { id: "cf-online-02-hurdle-wacc--s3", order: 3, title: "Bottom-Up Betas and Financial Leverage", widget: "FormulaBreakdownCard" },
          { id: "cf-online-02-hurdle-wacc--s4", order: 4, title: "Market-Value Weights and the Cost of Capital", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-online-02-hurdle-wacc--exam",
      },
      {
        id: "cf-online-03-ratings-spreads",
        order: 3,
        title: "Synthetic Ratings & Default Spreads",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Estimate a cost of debt even for a company without a bond rating: compute its interest coverage ratio, map it to a synthetic rating and a default spread, and allow for country default risk. Then see how borrowing more changes the rating and the cost of capital.",
        prompt:
          "Teach me Synthetic Ratings & Default Spreads from Corporate Finance (Online): From Interest Coverage to a Synthetic Rating, Default Spreads and the Cost of Debt, Sovereign Default Spreads and Country Risk and When Borrowing Changes the Rating.",
        expectedWidgets: ["Financial Table", "Formula Card", "Slide Viewer", "Valuation Calculator"],
        steps: [
          { id: "cf-online-03-ratings-spreads--s1", order: 1, title: "From Interest Coverage to a Synthetic Rating", widget: "FinancialComparisonTable" },
          { id: "cf-online-03-ratings-spreads--s2", order: 2, title: "Default Spreads and the Cost of Debt", widget: "FormulaBreakdownCard" },
          { id: "cf-online-03-ratings-spreads--s3", order: 3, title: "Sovereign Default Spreads and Country Risk", widget: "SlideDeckViewer" },
          { id: "cf-online-03-ratings-spreads--s4", order: 4, title: "When Borrowing Changes the Rating", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-online-03-ratings-spreads--exam",
      },
      {
        id: "cf-online-04-npv-irr",
        order: 4,
        title: "Project Returns: NPV & IRR",
        kind: "calculator",
        level: "Core",
        duration: "35 min",
        summary:
          "Turn a project's accounting earnings into incremental cash flows, time-weight them into a net present value, and compare the NPV and IRR decision rules on Disney's Rio theme park. Then stress-test the answer with sensitivity analysis and simulation.",
        prompt:
          "Teach me Project Returns: NPV & IRR from Corporate Finance (Online): From Accounting Earnings to Incremental Cash Flows, Time-Weighting Cash Flows: Net Present Value, NPV Versus IRR as Decision Rules and Living With Uncertainty: Sensitivity and Simulation.",
        expectedWidgets: ["Statement Bridge", "Cash Flow Timeline", "Valuation Calculator", "Sensitivity Matrix"],
        steps: [
          { id: "cf-online-04-npv-irr--s1", order: 1, title: "From Accounting Earnings to Incremental Cash Flows", widget: "FinancialStatementBridge" },
          { id: "cf-online-04-npv-irr--s2", order: 2, title: "Time-Weighting Cash Flows: Net Present Value", widget: "CashFlowTimelineChart" },
          { id: "cf-online-04-npv-irr--s3", order: 3, title: "NPV Versus IRR as Decision Rules", widget: "ValuationCalculator" },
          { id: "cf-online-04-npv-irr--s4", order: 4, title: "Living With Uncertainty: Sensitivity and Simulation", widget: "SensitivityMatrix" },
        ],
        examStepId: "cf-online-04-npv-irr--exam",
      },
    ],
  },
  {
    slug: "corporate-life-cycle",
    code: "CF-202",
    title: "The Corporate Life Cycle",
    shortTitle: "Life Cycle",
    trackId: "corporate-finance",
    tagline:
      "How corporate finance, valuation drivers, and narrative shift from start-up through decline.",
    outcome:
      "Match financing mix, dividend policy, and valuation levers to company age.",
    level: "Core",
    estimatedHours: "8 hrs",
    defaultWidgets: ["Life Cycle Map", "Financial Table", "Concept Quiz"],
    units: [
      {
        id: "lifecycle-01-six-stages",
        order: 1,
        title: "Six Stages of the Corporate Life Cycle",
        kind: "case",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Walk through the six stages, from start-up to decline, and see how revenues, earnings and cash flows rise and fall as a business ages. Learn how to measure a company's corporate age and why some businesses age much faster than others.",
        prompt:
          "Teach me Six Stages of the Corporate Life Cycle from The Corporate Life Cycle: From Start-up to Decline, Measuring Corporate Age, Why Some Companies Age Faster and Corporate Finance Across the Stages.",
        expectedWidgets: ["Life Cycle Map", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "lifecycle-01-six-stages--s1", order: 1, title: "From Start-up to Decline", widget: "CorporateLifeCycleMap" },
          { id: "lifecycle-01-six-stages--s2", order: 2, title: "Measuring Corporate Age", widget: "FinancialComparisonTable" },
          { id: "lifecycle-01-six-stages--s3", order: 3, title: "Why Some Companies Age Faster", widget: "ConceptQuizCard" },
          { id: "lifecycle-01-six-stages--s4", order: 4, title: "Corporate Finance Across the Stages", widget: "CorporateLifeCycleMap" },
        ],
        examStepId: "lifecycle-01-six-stages--exam",
      },
      {
        id: "lifecycle-02-young-growth",
        order: 2,
        title: "Young Growth Firms & Narrative Risk",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Young companies are valued on stories rather than history, so learn how a story becomes valuation inputs, how venture capitalists price young firms, and why most of a young firm's value sits in its terminal value. Then test stories for narrative risk with the 3P test: possible, plausible, probable.",
        prompt:
          "Teach me Young Growth Firms & Narrative Risk from The Corporate Life Cycle: Story Drives the Numbers, Pricing Young Companies: The Venture Capital Method, Valuing a Young Firm: Where the Value Sits and Narrative Risk and the 3P Test.",
        expectedWidgets: ["Financial Table", "Formula Card", "Cash Flow Timeline", "Concept Quiz"],
        steps: [
          { id: "lifecycle-02-young-growth--s1", order: 1, title: "Story Drives the Numbers", widget: "FinancialComparisonTable" },
          { id: "lifecycle-02-young-growth--s2", order: 2, title: "Pricing Young Companies: The Venture Capital Method", widget: "FormulaBreakdownCard" },
          { id: "lifecycle-02-young-growth--s3", order: 3, title: "Valuing a Young Firm: Where the Value Sits", widget: "CashFlowTimelineChart" },
          { id: "lifecycle-02-young-growth--s4", order: 4, title: "Narrative Risk and the 3P Test", widget: "ConceptQuizCard" },
        ],
        examStepId: "lifecycle-02-young-growth--exam",
      },
      {
        id: "lifecycle-03-mature-payout",
        order: 3,
        title: "Mature Cash Cows & Payout Policy",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Mature companies generate more cash than they can reinvest well, so their value depends heavily on what they do with it. Measure potential dividends as free cash flow to equity, compare dividends with buybacks, value a firm in stable growth, and see how activists push mature firms to change.",
        prompt:
          "Teach me Mature Cash Cows & Payout Policy from The Corporate Life Cycle: Potential Dividends: Free Cash Flow to Equity, Dividends, Buybacks and Trust in Managers, Valuing a Mature Firm in Stable Growth and Status Quo or Restructured: Activists and Mature Firms.",
        expectedWidgets: ["Statement Bridge", "Life Cycle Map", "Cash Flow Timeline", "Financial Table"],
        steps: [
          { id: "lifecycle-03-mature-payout--s1", order: 1, title: "Potential Dividends: Free Cash Flow to Equity", widget: "FinancialStatementBridge" },
          { id: "lifecycle-03-mature-payout--s2", order: 2, title: "Dividends, Buybacks and Trust in Managers", widget: "CorporateLifeCycleMap" },
          { id: "lifecycle-03-mature-payout--s3", order: 3, title: "Valuing a Mature Firm in Stable Growth", widget: "CashFlowTimelineChart" },
          { id: "lifecycle-03-mature-payout--s4", order: 4, title: "Status Quo or Restructured: Activists and Mature Firms", widget: "FinancialComparisonTable" },
        ],
        examStepId: "lifecycle-03-mature-payout--exam",
      },
      {
        id: "lifecycle-04-decline",
        order: 4,
        title: "Managing Corporate Decline Gracefully",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Decline is a stage to manage, not a failure to deny. Learn to recognize declining firms, compare how managers respond, value a shrinking business with a real chance of failure, and see why acceptance usually beats long-shot bets on rebirth.",
        prompt:
          "Teach me Managing Corporate Decline Gracefully from The Corporate Life Cycle: Recognizing Decline, Denial, Desperation, Acceptance or Reinvention, Valuing a Shrinking Business and Aging Gracefully: Acceptance, Renewal and the Odds of Rebirth.",
        expectedWidgets: ["Life Cycle Map", "Financial Table", "Cash Flow Timeline", "Concept Quiz"],
        steps: [
          { id: "lifecycle-04-decline--s1", order: 1, title: "Recognizing Decline", widget: "CorporateLifeCycleMap" },
          { id: "lifecycle-04-decline--s2", order: 2, title: "Denial, Desperation, Acceptance or Reinvention", widget: "FinancialComparisonTable" },
          { id: "lifecycle-04-decline--s3", order: 3, title: "Valuing a Shrinking Business", widget: "CashFlowTimelineChart" },
          { id: "lifecycle-04-decline--s4", order: 4, title: "Aging Gracefully: Acceptance, Renewal and the Odds of Rebirth", widget: "ConceptQuizCard" },
        ],
        examStepId: "lifecycle-04-decline--exam",
      },
    ],
  },
  {
    slug: "corporate-finance-mba-2025",
    code: "CF-301",
    title: "Corporate Finance (MBA Spring 2025)",
    shortTitle: "Corp Fin MBA '25",
    trackId: "corporate-finance",
    tagline:
      "Full NYU Stern MBA lecture sequence applying hurdle rates, optimal capital structure, and payout policy.",
    outcome:
      "Apply MBA-level capital structure trade-offs and cash return frameworks.",
    level: "Advanced",
    estimatedHours: "18 hrs",
    defaultWidgets: ["Valuation Calculator", "Lecture Video", "Formula Card"],
    units: [
      {
        id: "cf-mba-01-debt-tradeoff",
        order: 1,
        title: "Debt vs. Equity Trade-Off",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "Weigh what borrowing gives a company, a tax deduction and added discipline on managers, against what it costs: expected bankruptcy costs, agency costs, and lost flexibility.",
        prompt:
          "Teach me Debt vs. Equity Trade-Off from Corporate Finance (MBA Spring 2025): What Separates Debt From Equity, The Tax Benefit of Borrowing, Added Discipline Versus the Costs of Debt and Reading the Trade-Off for a Company.",
        expectedWidgets: ["Financial Table", "Valuation Calculator", "Lecture Video", "Concept Quiz"],
        steps: [
          { id: "cf-mba-01-debt-tradeoff--s1", order: 1, title: "What Separates Debt From Equity", widget: "FinancialComparisonTable" },
          { id: "cf-mba-01-debt-tradeoff--s2", order: 2, title: "The Tax Benefit of Borrowing", widget: "ValuationCalculator" },
          { id: "cf-mba-01-debt-tradeoff--s3", order: 3, title: "Added Discipline Versus the Costs of Debt", widget: "LectureVideoCard" },
          { id: "cf-mba-01-debt-tradeoff--s4", order: 4, title: "Reading the Trade-Off for a Company", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-mba-01-debt-tradeoff--exam",
      },
      {
        id: "cf-mba-02-optimal-mix",
        order: 2,
        title: "Cost-of-Capital Optimal Mix",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Find the debt ratio that minimizes the cost of capital by re-estimating the cost of equity and the cost of debt at every debt ratio, and see why that mix maximizes firm value when operating cash flows stay fixed.",
        prompt:
          "Teach me Cost-of-Capital Optimal Mix from Corporate Finance (MBA Spring 2025): Why the Lowest Cost of Capital Maximizes Value, Cost of Equity Climbs With Leverage, Cost of Debt From Synthetic Ratings and From the Optimal Mix to a Value Change.",
        expectedWidgets: ["Capital Structure Curve", "Formula Card", "Financial Table", "Lecture Video"],
        steps: [
          { id: "cf-mba-02-optimal-mix--s1", order: 1, title: "Why the Lowest Cost of Capital Maximizes Value", widget: "CapitalStructureCurveChart" },
          { id: "cf-mba-02-optimal-mix--s2", order: 2, title: "Cost of Equity Climbs With Leverage", widget: "FormulaBreakdownCard" },
          { id: "cf-mba-02-optimal-mix--s3", order: 3, title: "Cost of Debt From Synthetic Ratings", widget: "FinancialComparisonTable" },
          { id: "cf-mba-02-optimal-mix--s4", order: 4, title: "From the Optimal Mix to a Value Change", widget: "LectureVideoCard" },
        ],
        examStepId: "cf-mba-02-optimal-mix--exam",
      },
      {
        id: "cf-mba-03-debt-design",
        order: 3,
        title: "Designing Debt Maturity & Currency",
        kind: "case",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Design the right kind of debt by matching its duration, currency, and fixed or floating rate to the cash flows of the assets it funds, and use macro regressions to find those characteristics.",
        prompt:
          "Teach me Designing Debt Maturity & Currency from Corporate Finance (MBA Spring 2025): Match Debt to Assets, Maturity: Matching Duration, Currency and Fixed Versus Floating Rates and Reading the Macro Regressions.",
        expectedWidgets: ["Concept Quiz", "Formula Card", "Lecture Video", "Financial Table"],
        steps: [
          { id: "cf-mba-03-debt-design--s1", order: 1, title: "Match Debt to Assets", widget: "ConceptQuizCard" },
          { id: "cf-mba-03-debt-design--s2", order: 2, title: "Maturity: Matching Duration", widget: "FormulaBreakdownCard" },
          { id: "cf-mba-03-debt-design--s3", order: 3, title: "Currency and Fixed Versus Floating Rates", widget: "LectureVideoCard" },
          { id: "cf-mba-03-debt-design--s4", order: 4, title: "Reading the Macro Regressions", widget: "FinancialComparisonTable" },
        ],
        examStepId: "cf-mba-03-debt-design--exam",
      },
      {
        id: "cf-mba-04-cash-return",
        order: 4,
        title: "Dividends, Buybacks & Cash Returned",
        kind: "case",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Measure how much cash a firm could return with free cash flow to equity, compare it with what the firm actually pays out in dividends and buybacks, and judge the gap by the quality of its projects.",
        prompt:
          "Teach me Dividends, Buybacks & Cash Returned from Corporate Finance (MBA Spring 2025): How Companies Return Cash, The Dividend Trade-Off: Taxes, Clienteles, and Signals, Free Cash Flow to Equity: What Could Be Returned and Judging Cash Return: Trust, Projects, and Cash.",
        expectedWidgets: ["Lecture Video", "Concept Quiz", "Statement Bridge", "Financial Table"],
        steps: [
          { id: "cf-mba-04-cash-return--s1", order: 1, title: "How Companies Return Cash", widget: "LectureVideoCard" },
          { id: "cf-mba-04-cash-return--s2", order: 2, title: "The Dividend Trade-Off: Taxes, Clienteles, and Signals", widget: "ConceptQuizCard" },
          { id: "cf-mba-04-cash-return--s3", order: 3, title: "Free Cash Flow to Equity: What Could Be Returned", widget: "FinancialStatementBridge" },
          { id: "cf-mba-04-cash-return--s4", order: 4, title: "Judging Cash Return: Trust, Projects, and Cash", widget: "FinancialComparisonTable" },
        ],
        examStepId: "cf-mba-04-cash-return--exam",
      },
    ],
  },
  {
    slug: "corporate-finance-ug-2016",
    code: "CF-204",
    title: "Corporate Finance (UG Spring 2016)",
    shortTitle: "Corp Fin UG",
    trackId: "corporate-finance",
    tagline:
      "Undergraduate NYU Stern lecture archive covering risk models, project analysis, and capital structure.",
    outcome:
      "Build intuition on beta, project cash flows, and financing choices from lectures.",
    level: "Core",
    estimatedHours: "16 hrs",
    defaultWidgets: ["Lecture Video", "Formula Card", "Valuation Calculator"],
    units: [
      {
        id: "cf-ug-01-bottom-up-beta",
        order: 1,
        title: "Bottom-Up Betas & Operating Leverage",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "See why regression betas are noisy, what really drives a beta (the business, its operating leverage, and its financial leverage), and how to build a bottom-up beta and a cost of equity.",
        prompt:
          "Teach me Bottom-Up Betas & Operating Leverage from Corporate Finance (UG Spring 2016): Why Regression Betas Mislead, What Drives Beta: Business and Operating Leverage, Building a Bottom-Up Beta and Relevering Beta for the Cost of Equity.",
        expectedWidgets: ["Concept Quiz", "Financial Table", "Formula Card", "Valuation Calculator"],
        steps: [
          { id: "cf-ug-01-bottom-up-beta--s1", order: 1, title: "Why Regression Betas Mislead", widget: "ConceptQuizCard" },
          { id: "cf-ug-01-bottom-up-beta--s2", order: 2, title: "What Drives Beta: Business and Operating Leverage", widget: "FinancialComparisonTable" },
          { id: "cf-ug-01-bottom-up-beta--s3", order: 3, title: "Building a Bottom-Up Beta", widget: "FormulaBreakdownCard" },
          { id: "cf-ug-01-bottom-up-beta--s4", order: 4, title: "Relevering Beta for the Cost of Equity", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-ug-01-bottom-up-beta--exam",
      },
      {
        id: "cf-ug-02-incremental-cash-flows",
        order: 2,
        title: "Incremental Cash Flows & Side Costs",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Convert accounting earnings into cash flows, keep only the cash flows a project actually changes, and bring in side costs such as cannibalization and side benefits such as synergy.",
        prompt:
          "Teach me Incremental Cash Flows & Side Costs from Corporate Finance (UG Spring 2016): From Earnings to Cash Flows, Incremental Thinking: Sunk and Allocated Costs, Side Costs and Side Benefits and Options Embedded in Projects.",
        expectedWidgets: ["Statement Bridge", "Concept Quiz", "Financial Table", "Lecture Video"],
        steps: [
          { id: "cf-ug-02-incremental-cash-flows--s1", order: 1, title: "From Earnings to Cash Flows", widget: "FinancialStatementBridge" },
          { id: "cf-ug-02-incremental-cash-flows--s2", order: 2, title: "Incremental Thinking: Sunk and Allocated Costs", widget: "ConceptQuizCard" },
          { id: "cf-ug-02-incremental-cash-flows--s3", order: 3, title: "Side Costs and Side Benefits", widget: "FinancialComparisonTable" },
          { id: "cf-ug-02-incremental-cash-flows--s4", order: 4, title: "Options Embedded in Projects", widget: "LectureVideoCard" },
        ],
        examStepId: "cf-ug-02-incremental-cash-flows--exam",
      },
      {
        id: "cf-ug-03-financing-choices",
        order: 3,
        title: "Financing Choices & Hybrids",
        kind: "case",
        level: "Core",
        duration: "25 min",
        summary:
          "Tell debt from equity by the nature of the claim, see how preferred stock and convertible bonds blend the two, and connect a firm's financing choices to its life cycle and to managers' financing hierarchy.",
        prompt:
          "Teach me Financing Choices & Hybrids from Corporate Finance (UG Spring 2016): Debt Versus Equity: The Defining Test, Hybrids: Preferred Stock and Convertible Debt, Financing Across the Life Cycle and The Financing Hierarchy.",
        expectedWidgets: ["Financial Table", "Formula Card", "Life Cycle Map", "Concept Quiz"],
        steps: [
          { id: "cf-ug-03-financing-choices--s1", order: 1, title: "Debt Versus Equity: The Defining Test", widget: "FinancialComparisonTable" },
          { id: "cf-ug-03-financing-choices--s2", order: 2, title: "Hybrids: Preferred Stock and Convertible Debt", widget: "FormulaBreakdownCard" },
          { id: "cf-ug-03-financing-choices--s3", order: 3, title: "Financing Across the Life Cycle", widget: "CorporateLifeCycleMap" },
          { id: "cf-ug-03-financing-choices--s4", order: 4, title: "The Financing Hierarchy", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-ug-03-financing-choices--exam",
      },
      {
        id: "cf-ug-04-roe-roc",
        order: 4,
        title: "Measuring Return on Equity & Capital",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Measure accounting returns the way the course does: return on invested capital against the cost of capital, return on equity against the cost of equity, and the excess return that shows whether a firm creates value.",
        prompt:
          "Teach me Measuring Return on Equity & Capital from Corporate Finance (UG Spring 2016): Invested Capital From the Balance Sheet, Return on Capital Versus the Cost of Capital, Return on Equity Versus the Cost of Equity and Excess Returns, EVA, and Competitive Advantage.",
        expectedWidgets: ["Statement Bridge", "Formula Card", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "cf-ug-04-roe-roc--s1", order: 1, title: "Invested Capital From the Balance Sheet", widget: "FinancialStatementBridge" },
          { id: "cf-ug-04-roe-roc--s2", order: 2, title: "Return on Capital Versus the Cost of Capital", widget: "FormulaBreakdownCard" },
          { id: "cf-ug-04-roe-roc--s3", order: 3, title: "Return on Equity Versus the Cost of Equity", widget: "FinancialComparisonTable" },
          { id: "cf-ug-04-roe-roc--s4", order: 4, title: "Excess Returns, EVA, and Competitive Advantage", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-ug-04-roe-roc--exam",
      },
    ],
  },
  {
    slug: "corporate-finance-exec-2016",
    code: "CF-305",
    title: "Corporate Finance (Executive 2016)",
    shortTitle: "Corp Fin Exec",
    trackId: "corporate-finance",
    tagline:
      "Condensed executive seminar distilling capital allocation, hurdle rates, and value creation for leaders.",
    outcome:
      "Synthesize investment, financing, and payout decisions at the board level.",
    level: "Seminar",
    estimatedHours: "8 hrs",
    defaultWidgets: ["Lecture Video", "Financial Table", "Formula Card"],
    units: [
      {
        id: "cf-exec-01-roic-wacc",
        order: 1,
        title: "Excess Returns: ROIC vs. WACC",
        kind: "calculator",
        level: "Seminar",
        duration: "25 min",
        summary:
          "Set the hurdle rate with a market-weighted cost of capital, measure what existing investments earn with return on invested capital, and read the gap between the two as the source of value creation.",
        prompt:
          "Teach me Excess Returns: ROIC vs. WACC from Corporate Finance (Executive 2016): The Hurdle Rate: A Market-Value Cost of Capital, Return on Invested Capital, Excess Return and Economic Value Added and Competitive Advantage and Accounting Caveats.",
        expectedWidgets: ["Financial Table", "Formula Card", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "cf-exec-01-roic-wacc--s1", order: 1, title: "The Hurdle Rate: A Market-Value Cost of Capital", widget: "FinancialComparisonTable" },
          { id: "cf-exec-01-roic-wacc--s2", order: 2, title: "Return on Invested Capital", widget: "FormulaBreakdownCard" },
          { id: "cf-exec-01-roic-wacc--s3", order: 3, title: "Excess Return and Economic Value Added", widget: "SensitivityMatrix" },
          { id: "cf-exec-01-roic-wacc--s4", order: 4, title: "Competitive Advantage and Accounting Caveats", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-exec-01-roic-wacc--exam",
      },
      {
        id: "cf-exec-02-agency-governance",
        order: 2,
        title: "Agency Costs & Governance",
        kind: "quiz",
        level: "Seminar",
        duration: "25 min",
        summary:
          "Test the four assumptions behind stock price maximization, see where conflicts among managers, stockholders, lenders, and markets break them, and judge the mechanisms meant to restore the balance.",
        prompt:
          "Teach me Agency Costs & Governance from Corporate Finance (Executive 2016): The Four Assumptions Behind Stock Price Maximization, When Annual Meetings and Boards Fall Asleep, Takeover Defenses and Greenmail and Lenders, Markets, and Society.",
        expectedWidgets: ["Financial Table", "Concept Quiz"],
        steps: [
          { id: "cf-exec-02-agency-governance--s1", order: 1, title: "The Four Assumptions Behind Stock Price Maximization", widget: "FinancialComparisonTable" },
          { id: "cf-exec-02-agency-governance--s2", order: 2, title: "When Annual Meetings and Boards Fall Asleep", widget: "ConceptQuizCard" },
          { id: "cf-exec-02-agency-governance--s3", order: 3, title: "Takeover Defenses and Greenmail", widget: "FinancialComparisonTable" },
          { id: "cf-exec-02-agency-governance--s4", order: 4, title: "Lenders, Markets, and Society", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-exec-02-agency-governance--exam",
      },
      {
        id: "cf-exec-03-uncertainty",
        order: 3,
        title: "Capital Allocation Under Uncertainty",
        kind: "calculator",
        level: "Seminar",
        duration: "30 min",
        summary:
          "Make the investment decision with net present value at a hurdle rate that fits the project, then confront uncertainty with payback, what-if analysis, scenarios, and simulations.",
        prompt:
          "Teach me Capital Allocation Under Uncertainty from Corporate Finance (Executive 2016): The Decision Rule: NPV and IRR, A Hurdle Rate That Fits the Project, Payback and What-If Analysis and From Scenarios to Simulations.",
        expectedWidgets: ["Formula Card", "Financial Table", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "cf-exec-03-uncertainty--s1", order: 1, title: "The Decision Rule: NPV and IRR", widget: "FormulaBreakdownCard" },
          { id: "cf-exec-03-uncertainty--s2", order: 2, title: "A Hurdle Rate That Fits the Project", widget: "FinancialComparisonTable" },
          { id: "cf-exec-03-uncertainty--s3", order: 3, title: "Payback and What-If Analysis", widget: "SensitivityMatrix" },
          { id: "cf-exec-03-uncertainty--s4", order: 4, title: "From Scenarios to Simulations", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-exec-03-uncertainty--exam",
      },
      {
        id: "cf-exec-04-value-levers",
        order: 4,
        title: "Four Levers of Intrinsic Value",
        kind: "calculator",
        level: "Seminar",
        duration: "30 min",
        summary:
          "Trace intrinsic value to four levers: cash flows from existing assets, growth earned through reinvestment, the length of the high-growth period, and the cost of capital, and see which ones management can pull.",
        prompt:
          "Teach me Four Levers of Intrinsic Value from Corporate Finance (Executive 2016): The Drivers of Value, Growth Has to Be Earned, Stable Growth and the Terminal Value and Pulling the Levers.",
        expectedWidgets: ["Financial Table", "Formula Card", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "cf-exec-04-value-levers--s1", order: 1, title: "The Drivers of Value", widget: "FinancialComparisonTable" },
          { id: "cf-exec-04-value-levers--s2", order: 2, title: "Growth Has to Be Earned", widget: "FormulaBreakdownCard" },
          { id: "cf-exec-04-value-levers--s3", order: 3, title: "Stable Growth and the Terminal Value", widget: "SensitivityMatrix" },
          { id: "cf-exec-04-value-levers--s4", order: 4, title: "Pulling the Levers", widget: "ConceptQuizCard" },
        ],
        examStepId: "cf-exec-04-value-levers--exam",
      },
    ],
  },
  {
    slug: "valuation-online",
    code: "VAL-301",
    title: "Valuation (Online)",
    shortTitle: "Valuation Online",
    trackId: "valuation-investing",
    tagline:
      "End-to-end intrinsic DCF valuation: the cost of capital, cash flows and reinvestment, terminal value mechanics, and relative pricing with multiples.",
    outcome:
      "Build and stress-test full DCF valuations and relative multiples.",
    level: "Core",
    estimatedHours: "16 hrs",
    defaultWidgets: ["Valuation Calculator", "Sensitivity Matrix", "Formula Card"],
    units: [
      {
        id: "val-online-01-dcf-wacc",
        order: 1,
        title: "DCF Architecture & WACC",
        kind: "calculator",
        level: "Core",
        duration: "35 min",
        summary:
          "See how a discounted cash flow valuation is assembled, then build the discount rate that matches cash flows to the firm: a cost of capital that weights the cost of equity and the after-tax cost of debt by market values.",
        prompt:
          "Teach me DCF Architecture & WACC from Valuation (Online): The DCF Blueprint: Matching Cash Flows to Discount Rates, Risk-Free Rate and Equity Risk Premium, Bottom-Up Betas and Cost of Debt and WACC at Market Value Weights.",
        expectedWidgets: ["Cash Flow Timeline", "Formula Card", "Financial Table", "Valuation Calculator"],
        steps: [
          { id: "val-online-01-dcf-wacc--s1", order: 1, title: "The DCF Blueprint: Matching Cash Flows to Discount Rates", widget: "CashFlowTimelineChart" },
          { id: "val-online-01-dcf-wacc--s2", order: 2, title: "Risk-Free Rate and Equity Risk Premium", widget: "FormulaBreakdownCard" },
          { id: "val-online-01-dcf-wacc--s3", order: 3, title: "Bottom-Up Betas", widget: "FinancialComparisonTable" },
          { id: "val-online-01-dcf-wacc--s4", order: 4, title: "Cost of Debt and WACC at Market Value Weights", widget: "ValuationCalculator" },
        ],
        examStepId: "val-online-01-dcf-wacc--exam",
      },
      {
        id: "val-online-02-cash-flows",
        order: 2,
        title: "Cash Flows & Reinvestment",
        kind: "calculator",
        level: "Core",
        duration: "35 min",
        summary:
          "Turn reported earnings into free cash flow to the firm, clean up operating income for leases and R&D, and tie expected growth to how much a firm reinvests and how well it reinvests.",
        prompt:
          "Teach me Cash Flows & Reinvestment from Valuation (Online): From EBIT to Free Cash Flow to the Firm, Getting Earnings Right: Leases and R&D, Fundamental Growth: Reinvestment Rate Times Return on Capital and Growth Without Profits: Revenue Growth, Target Margins and Sales-to-Capital.",
        expectedWidgets: ["Statement Bridge", "Financial Table", "Valuation Calculator", "Cash Flow Timeline"],
        steps: [
          { id: "val-online-02-cash-flows--s1", order: 1, title: "From EBIT to Free Cash Flow to the Firm", widget: "FinancialStatementBridge" },
          { id: "val-online-02-cash-flows--s2", order: 2, title: "Getting Earnings Right: Leases and R&D", widget: "FinancialComparisonTable" },
          { id: "val-online-02-cash-flows--s3", order: 3, title: "Fundamental Growth: Reinvestment Rate Times Return on Capital", widget: "ValuationCalculator" },
          { id: "val-online-02-cash-flows--s4", order: 4, title: "Growth Without Profits: Revenue Growth, Target Margins and Sales-to-Capital", widget: "CashFlowTimelineChart" },
        ],
        examStepId: "val-online-02-cash-flows--exam",
      },
      {
        id: "val-online-03-terminal-value",
        order: 3,
        title: "Terminal Value & Sensitivity",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Close a DCF with a terminal value that respects the growth cap, the reinvestment stable growth requires and the excess returns it assumes, then stress-test how much value moves with WACC and terminal growth.",
        prompt:
          "Teach me Terminal Value & Sensitivity from Valuation (Online): Closing the Valuation: Liquidation or Going Concern, The Growth Cap: Terminal Growth at or Below the Risk-Free Rate, Reinvestment and Excess Returns in Stable Growth and Stress-Testing Value: WACC Against Terminal Growth.",
        expectedWidgets: ["Concept Quiz", "Valuation Calculator", "Formula Card", "Sensitivity Matrix"],
        steps: [
          { id: "val-online-03-terminal-value--s1", order: 1, title: "Closing the Valuation: Liquidation or Going Concern", widget: "ConceptQuizCard" },
          { id: "val-online-03-terminal-value--s2", order: 2, title: "The Growth Cap: Terminal Growth at or Below the Risk-Free Rate", widget: "ValuationCalculator" },
          { id: "val-online-03-terminal-value--s3", order: 3, title: "Reinvestment and Excess Returns in Stable Growth", widget: "FormulaBreakdownCard" },
          { id: "val-online-03-terminal-value--s4", order: 4, title: "Stress-Testing Value: WACC Against Terminal Growth", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-online-03-terminal-value--exam",
      },
      {
        id: "val-online-04-multiples",
        order: 4,
        title: "Relative Valuation & Multiples",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Price an asset against comparable assets with multiples, using the discipline of defining, describing, analyzing and applying each multiple, and controlling for the fundamentals that drive it.",
        prompt:
          "Teach me Relative Valuation & Multiples from Valuation (Online): The Four Steps to Understanding Multiples, PE Ratios and Their Fundamentals, Enterprise Value and EV/EBITDA and Companion Variables: Price-to-Book and EV/Sales.",
        expectedWidgets: ["Concept Quiz", "Formula Card", "Statement Bridge", "Financial Table"],
        steps: [
          { id: "val-online-04-multiples--s1", order: 1, title: "The Four Steps to Understanding Multiples", widget: "ConceptQuizCard" },
          { id: "val-online-04-multiples--s2", order: 2, title: "PE Ratios and Their Fundamentals", widget: "FormulaBreakdownCard" },
          { id: "val-online-04-multiples--s3", order: 3, title: "Enterprise Value and EV/EBITDA", widget: "FinancialStatementBridge" },
          { id: "val-online-04-multiples--s4", order: 4, title: "Companion Variables: Price-to-Book and EV/Sales", widget: "FinancialComparisonTable" },
        ],
        examStepId: "val-online-04-multiples--exam",
      },
    ],
  },
  {
    slug: "investment-philosophies",
    code: "INV-302",
    title: "Investment Philosophies",
    shortTitle: "Inv. Philosophies",
    trackId: "valuation-investing",
    tagline:
      "Market efficiency, value, growth, momentum, arbitrage, and indexing: how each philosophy wins, how it fails, and which one fits you.",
    outcome:
      "Contrast major investing strategies, required edges, and empirical evidence.",
    level: "Core",
    estimatedHours: "12 hrs",
    defaultWidgets: ["Financial Table", "Slide Viewer", "Concept Quiz"],
    units: [
      {
        id: "inv-phil-01-efficiency-costs",
        order: 1,
        title: "Market Efficiency & Trading Costs",
        kind: "concept",
        level: "Introductory",
        duration: "30 min",
        summary:
          "Start with what an investment philosophy is, then learn what market efficiency does and does not imply, how to test a market-beating strategy, and how trading costs turn paper profits into real returns.",
        prompt:
          "Teach me Market Efficiency & Trading Costs from Investment Philosophies: An Investment Philosophy Is a Bet on Market Mistakes, What Market Efficiency Does and Does Not Imply, Testing Market-Beating Strategies and Trading Costs: From Paper Profits to Real Returns.",
        expectedWidgets: ["Excerpt Comparison", "Concept Quiz", "Financial Table"],
        steps: [
          { id: "inv-phil-01-efficiency-costs--s1", order: 1, title: "An Investment Philosophy Is a Bet on Market Mistakes", widget: "ExcerptComparisonPanel" },
          { id: "inv-phil-01-efficiency-costs--s2", order: 2, title: "What Market Efficiency Does and Does Not Imply", widget: "ConceptQuizCard" },
          { id: "inv-phil-01-efficiency-costs--s3", order: 3, title: "Testing Market-Beating Strategies", widget: "FinancialComparisonTable" },
          { id: "inv-phil-01-efficiency-costs--s4", order: 4, title: "Trading Costs: From Paper Profits to Real Returns", widget: "FinancialComparisonTable" },
        ],
        examStepId: "inv-phil-01-efficiency-costs--exam",
      },
      {
        id: "inv-phil-02-value-traps",
        order: 2,
        title: "Value Investing & Value Traps",
        kind: "concept",
        level: "Core",
        duration: "30 min",
        summary:
          "Meet the three kinds of value investors, passive screeners, contrarians and activists, and learn why stocks that look cheap on PE or price-to-book can turn into value traps.",
        prompt:
          "Teach me Value Investing & Value Traps from Investment Philosophies: Who Is a Value Investor?, Passive Screens: Low PE, Low Price-to-Book and High Dividends, Avoiding the Value Trap and Contrarians, Activists and the Evidence on Value.",
        expectedWidgets: ["Excerpt Comparison", "Formula Card", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "inv-phil-02-value-traps--s1", order: 1, title: "Who Is a Value Investor?", widget: "ExcerptComparisonPanel" },
          { id: "inv-phil-02-value-traps--s2", order: 2, title: "Passive Screens: Low PE, Low Price-to-Book and High Dividends", widget: "FormulaBreakdownCard" },
          { id: "inv-phil-02-value-traps--s3", order: 3, title: "Avoiding the Value Trap", widget: "FinancialComparisonTable" },
          { id: "inv-phil-02-value-traps--s4", order: 4, title: "Contrarians, Activists and the Evidence on Value", widget: "SlideDeckViewer" },
        ],
        examStepId: "inv-phil-02-value-traps--exam",
      },
      {
        id: "inv-phil-03-growth-momentum",
        order: 3,
        title: "Growth, GARP & Momentum Evidence",
        kind: "concept",
        level: "Core",
        duration: "30 min",
        summary:
          "Examine what growth investors believe, how GARP screens such as the PEG ratio look for growth at a reasonable price, and what the evidence says about growth stocks, price momentum and reversal.",
        prompt:
          "Teach me Growth, GARP & Momentum Evidence from Investment Philosophies: What Growth Investors Believe, Growth at a Reasonable Price: PEG Ratios, Price Momentum and Long-Term Reversal and The Evidence on Growth Investing.",
        expectedWidgets: ["Excerpt Comparison", "Formula Card", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "inv-phil-03-growth-momentum--s1", order: 1, title: "What Growth Investors Believe", widget: "ExcerptComparisonPanel" },
          { id: "inv-phil-03-growth-momentum--s2", order: 2, title: "Growth at a Reasonable Price: PEG Ratios", widget: "FormulaBreakdownCard" },
          { id: "inv-phil-03-growth-momentum--s3", order: 3, title: "Price Momentum and Long-Term Reversal", widget: "FinancialComparisonTable" },
          { id: "inv-phil-03-growth-momentum--s4", order: 4, title: "The Evidence on Growth Investing", widget: "SlideDeckViewer" },
        ],
        examStepId: "inv-phil-03-growth-momentum--exam",
      },
      {
        id: "inv-phil-04-arbitrage-indexing",
        order: 4,
        title: "Arbitrage, Indexing & Choosing a Philosophy",
        kind: "concept",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Separate pure, near and speculative arbitrage by the risk they carry, weigh the evidence that makes indexing the default for most investors, and match a philosophy to your own horizon and beliefs.",
        prompt:
          "Teach me Arbitrage, Indexing & Choosing a Philosophy from Investment Philosophies: Pure, Near and Speculative Arbitrage, Where Arbitrage Risk Hides, The Case for Indexing and Choosing a Philosophy That Fits You.",
        expectedWidgets: ["Concept Quiz", "Excerpt Comparison", "Slide Viewer", "Financial Table"],
        steps: [
          { id: "inv-phil-04-arbitrage-indexing--s1", order: 1, title: "Pure, Near and Speculative Arbitrage", widget: "ConceptQuizCard" },
          { id: "inv-phil-04-arbitrage-indexing--s2", order: 2, title: "Where Arbitrage Risk Hides", widget: "ExcerptComparisonPanel" },
          { id: "inv-phil-04-arbitrage-indexing--s3", order: 3, title: "The Case for Indexing", widget: "SlideDeckViewer" },
          { id: "inv-phil-04-arbitrage-indexing--s4", order: 4, title: "Choosing a Philosophy That Fits You", widget: "FinancialComparisonTable" },
        ],
        examStepId: "inv-phil-04-arbitrage-indexing--exam",
      },
    ],
  },
  {
    slug: "valuation-mba-2025",
    code: "VAL-401",
    title: "Valuation (MBA Spring 2025)",
    shortTitle: "Valuation MBA '25",
    trackId: "valuation-investing",
    tagline:
      "NYU Stern MBA 2025 valuation lectures covering narrative-and-numbers, country risk, and hard-to-value firms.",
    outcome:
      "Connect company stories to DCF numbers, price country risk, bridge operating value to value per share, and value the options inside hard-to-value firms.",
    level: "Advanced",
    estimatedHours: "20 hrs",
    defaultWidgets: ["Lecture Video", "Valuation Calculator", "Sensitivity Matrix"],
    units: [
      {
        id: "val-mba-01-narrative-numbers",
        order: 1,
        title: "Narrative & Numbers Discipline",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Value a business as a bridge between a story and its numbers: test the story before you trust it, turn it into value drivers, and keep listening as the evidence changes.",
        prompt:
          "Teach me Narrative & Numbers Discipline from Valuation (MBA Spring 2025): Valuation as a Bridge Between Stories and Numbers, The 3P Test: Possible, Plausible, Probable, From Story to Value Drivers and Keeping the Feedback Loop Open.",
        expectedWidgets: ["Lecture Video", "Concept Quiz", "Sensitivity Matrix", "Excerpt Comparison"],
        steps: [
          { id: "val-mba-01-narrative-numbers--s1", order: 1, title: "Valuation as a Bridge Between Stories and Numbers", widget: "LectureVideoCard" },
          { id: "val-mba-01-narrative-numbers--s2", order: 2, title: "The 3P Test: Possible, Plausible, Probable", widget: "ConceptQuizCard" },
          { id: "val-mba-01-narrative-numbers--s3", order: 3, title: "From Story to Value Drivers", widget: "SensitivityMatrix" },
          { id: "val-mba-01-narrative-numbers--s4", order: 4, title: "Keeping the Feedback Loop Open", widget: "ExcerptComparisonPanel" },
        ],
        examStepId: "val-mba-01-narrative-numbers--exam",
      },
      {
        id: "val-mba-02-erp-country-risk",
        order: 2,
        title: "Implied ERP & Country Risk Premia",
        kind: "calculator",
        level: "Advanced",
        duration: "35 min",
        summary:
          "Replace backward-looking historical premiums with a forward-looking implied equity risk premium, then build country risk premiums from sovereign default spreads and apply them where a company actually does business.",
        prompt:
          "Teach me Implied ERP & Country Risk Premia from Valuation (MBA Spring 2025): Why Historical Premiums Mislead, Backing Out an Implied Equity Risk Premium, Country Risk Premiums from Default Spreads and Exposure Follows Operations, Not Incorporation.",
        expectedWidgets: ["Financial Table", "Sensitivity Matrix", "Formula Card"],
        steps: [
          { id: "val-mba-02-erp-country-risk--s1", order: 1, title: "Why Historical Premiums Mislead", widget: "FinancialComparisonTable" },
          { id: "val-mba-02-erp-country-risk--s2", order: 2, title: "Backing Out an Implied Equity Risk Premium", widget: "SensitivityMatrix" },
          { id: "val-mba-02-erp-country-risk--s3", order: 3, title: "Country Risk Premiums from Default Spreads", widget: "FormulaBreakdownCard" },
          { id: "val-mba-02-erp-country-risk--s4", order: 4, title: "Exposure Follows Operations, Not Incorporation", widget: "FinancialComparisonTable" },
        ],
        examStepId: "val-mba-02-erp-country-risk--exam",
      },
      {
        id: "val-mba-03-loose-ends",
        order: 3,
        title: "Loose Ends: Cash, Debt & Options",
        kind: "case",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Walk from the value of operating assets to value per share: add cash and cross-holdings with care, subtract every claim that is debt, and value employee options as options before dividing by the share count.",
        prompt:
          "Teach me Loose Ends: Cash, Debt & Options from Valuation (MBA Spring 2025): From Operating Assets to Value per Share, When a Dollar of Cash Is Not Worth a Dollar, What Counts as Debt and Employee Options and Stock-Based Compensation.",
        expectedWidgets: ["Statement Bridge", "Concept Quiz", "Lecture Video", "Formula Card"],
        steps: [
          { id: "val-mba-03-loose-ends--s1", order: 1, title: "From Operating Assets to Value per Share", widget: "FinancialStatementBridge" },
          { id: "val-mba-03-loose-ends--s2", order: 2, title: "When a Dollar of Cash Is Not Worth a Dollar", widget: "ConceptQuizCard" },
          { id: "val-mba-03-loose-ends--s3", order: 3, title: "What Counts as Debt", widget: "LectureVideoCard" },
          { id: "val-mba-03-loose-ends--s4", order: 4, title: "Employee Options and Stock-Based Compensation", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "val-mba-03-loose-ends--exam",
      },
      {
        id: "val-mba-04-real-options",
        order: 4,
        title: "Real Options & Hard-to-Value Firms",
        kind: "calculator",
        level: "Advanced",
        duration: "35 min",
        summary:
          "Take on the firms that break simple DCF habits: young companies with little history, patents and reserves that behave like options to delay, and equity in deeply distressed firms that behaves like a call option.",
        prompt:
          "Teach me Real Options & Hard-to-Value Firms from Valuation (MBA Spring 2025): Hard, Not Impossible: Young Firms, When Real Options Have Value, Patents and Undeveloped Reserves as Options to Delay and Equity in Distressed Firms as a Call Option.",
        expectedWidgets: ["Life Cycle Map", "Concept Quiz", "Formula Card", "Sensitivity Matrix"],
        steps: [
          { id: "val-mba-04-real-options--s1", order: 1, title: "Hard, Not Impossible: Young Firms", widget: "CorporateLifeCycleMap" },
          { id: "val-mba-04-real-options--s2", order: 2, title: "When Real Options Have Value", widget: "ConceptQuizCard" },
          { id: "val-mba-04-real-options--s3", order: 3, title: "Patents and Undeveloped Reserves as Options to Delay", widget: "FormulaBreakdownCard" },
          { id: "val-mba-04-real-options--s4", order: 4, title: "Equity in Distressed Firms as a Call Option", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-mba-04-real-options--exam",
      },
    ],
  },
  {
    slug: "valuation-ug-2025",
    code: "VAL-304",
    title: "Valuation (UG Spring 2025)",
    shortTitle: "Valuation UG '25",
    trackId: "valuation-investing",
    tagline:
      "NYU Stern Undergraduate 2025 valuation lectures with crisp worked examples across DCF and pricing.",
    outcome:
      "Distinguish intrinsic value from market price, tie growth to reinvestment, and adjust valuations for business cycles and failure risk.",
    level: "Core",
    estimatedHours: "18 hrs",
    defaultWidgets: ["Lecture Video", "Valuation Calculator", "Formula Card"],
    units: [
      {
        id: "val-ug-01-value-vs-price",
        order: 1,
        title: "Intrinsic Value vs. Market Price",
        kind: "calculator",
        level: "Core",
        duration: "25 min",
        summary:
          "Separate the two games investors play: valuing a business from its cash flows, growth, and risk, and pricing it from what others pay for similar companies.",
        prompt:
          "Teach me Intrinsic Value vs. Market Price from Valuation (UG Spring 2025): Two Processes: Value and Price, Intrinsic Value as Present Value, Pricing with Multiples and Peer Groups and When Value and Price Disagree.",
        expectedWidgets: ["Financial Table", "Cash Flow Timeline", "Concept Quiz", "Lecture Video"],
        steps: [
          { id: "val-ug-01-value-vs-price--s1", order: 1, title: "Two Processes: Value and Price", widget: "FinancialComparisonTable" },
          { id: "val-ug-01-value-vs-price--s2", order: 2, title: "Intrinsic Value as Present Value", widget: "CashFlowTimelineChart" },
          { id: "val-ug-01-value-vs-price--s3", order: 3, title: "Pricing with Multiples and Peer Groups", widget: "ConceptQuizCard" },
          { id: "val-ug-01-value-vs-price--s4", order: 4, title: "When Value and Price Disagree", widget: "LectureVideoCard" },
        ],
        examStepId: "val-ug-01-value-vs-price--exam",
      },
      {
        id: "val-ug-02-fundamental-growth",
        order: 2,
        title: "Fundamental Growth & Reinvestment",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Build free cash flow to the firm from after-tax operating income and reinvestment, and tie expected growth to how much a company reinvests and how well it reinvests.",
        prompt:
          "Teach me Fundamental Growth & Reinvestment from Valuation (UG Spring 2025): From EBIT to Free Cash Flow to the Firm, Growth = Reinvestment Rate × Return on Capital, When Growth Adds, Destroys, or Does Nothing for Value and Sales-to-Capital: Reinvestment for Growing Revenues.",
        expectedWidgets: ["Valuation Calculator", "Concept Quiz", "Formula Card"],
        steps: [
          { id: "val-ug-02-fundamental-growth--s1", order: 1, title: "From EBIT to Free Cash Flow to the Firm", widget: "ValuationCalculator" },
          { id: "val-ug-02-fundamental-growth--s2", order: 2, title: "Growth = Reinvestment Rate × Return on Capital", widget: "ValuationCalculator" },
          { id: "val-ug-02-fundamental-growth--s3", order: 3, title: "When Growth Adds, Destroys, or Does Nothing for Value", widget: "ConceptQuizCard" },
          { id: "val-ug-02-fundamental-growth--s4", order: 4, title: "Sales-to-Capital: Reinvestment for Growing Revenues", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "val-ug-02-fundamental-growth--exam",
      },
      {
        id: "val-ug-03-cyclical-commodity",
        order: 3,
        title: "Cyclical & Commodity Normalization",
        kind: "case",
        level: "Core",
        duration: "25 min",
        summary:
          "Avoid valuing a cyclical or commodity company off a single boom or bust year: diagnose why earnings are depressed, normalize margins over the cycle, and stay consistent when pricing peers.",
        prompt:
          "Teach me Cyclical & Commodity Normalization from Valuation (UG Spring 2025): Why One Year Misleads, Diagnose the Loss Before You Fix It, Normalize Margins, Not Dollar Earnings and Commodity Exposure and Consistent Pricing.",
        expectedWidgets: ["Lecture Video", "Concept Quiz", "Formula Card", "Financial Table"],
        steps: [
          { id: "val-ug-03-cyclical-commodity--s1", order: 1, title: "Why One Year Misleads", widget: "LectureVideoCard" },
          { id: "val-ug-03-cyclical-commodity--s2", order: 2, title: "Diagnose the Loss Before You Fix It", widget: "ConceptQuizCard" },
          { id: "val-ug-03-cyclical-commodity--s3", order: 3, title: "Normalize Margins, Not Dollar Earnings", widget: "FormulaBreakdownCard" },
          { id: "val-ug-03-cyclical-commodity--s4", order: 4, title: "Commodity Exposure and Consistent Pricing", widget: "FinancialComparisonTable" },
        ],
        examStepId: "val-ug-03-cyclical-commodity--exam",
      },
      {
        id: "val-ug-04-distressed-firms",
        order: 4,
        title: "Distressed Firms & Failure Risk",
        kind: "calculator",
        level: "Advanced",
        duration: "30 min",
        summary:
          "Value declining and distressed companies honestly: let revenues shrink when the business is shrinking, estimate the chance the firm will not survive, and blend going-concern and distress values.",
        prompt:
          "Teach me Distressed Firms & Failure Risk from Valuation (UG Spring 2025): Declining Firms: Let Revenues Shrink, Why Discount Rates Miss Failure Risk, Estimating the Probability of Failure and Blending Going-Concern and Distress Values.",
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Concept Quiz", "Formula Card"],
        steps: [
          { id: "val-ug-04-distressed-firms--s1", order: 1, title: "Declining Firms: Let Revenues Shrink", widget: "CorporateLifeCycleMap" },
          { id: "val-ug-04-distressed-firms--s2", order: 2, title: "Why Discount Rates Miss Failure Risk", widget: "CashFlowTimelineChart" },
          { id: "val-ug-04-distressed-firms--s3", order: 3, title: "Estimating the Probability of Failure", widget: "ConceptQuizCard" },
          { id: "val-ug-04-distressed-firms--s4", order: 4, title: "Blending Going-Concern and Distress Values", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "val-ug-04-distressed-firms--exam",
      },
    ],
  },
  {
    slug: "standalone-videos",
    code: "SEM-405",
    title: "Standalone Lectures & Case Studies",
    shortTitle: "Standalone Cases",
    trackId: "valuation-investing",
    tagline:
      "Focused talks and webcasts on inflation, acquisitions, competitive moats, and market regimes, applied to real-time case studies.",
    outcome:
      "Apply valuation frameworks to macro shocks, M&A, and live market stories.",
    level: "Seminar",
    estimatedHours: "9 hrs",
    defaultWidgets: ["Lecture Video", "Excerpt Compare", "Source Citation"],
    units: [
      {
        id: "standalone-01-inflation-rates",
        order: 1,
        title: "Inflation, Rates & Pricing Power",
        kind: "calculator",
        level: "Seminar",
        duration: "25 min",
        summary:
          "See how inflation flows into valuation: high inflation hurts because it is unstable, pricing power protects margins, and inflation sets both the discount rate and the ceiling on stable growth.",
        prompt:
          "Teach me Inflation, Rates & Pricing Power from Standalone Lectures & Case Studies: High Inflation Is Unstable Inflation, Pricing Power Shows Up in Margins, Currency-Consistent Discount Rates and Rates Cap Stable Growth.",
        expectedWidgets: ["Lecture Video", "Excerpt Comparison", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "standalone-01-inflation-rates--s1", order: 1, title: "High Inflation Is Unstable Inflation", widget: "LectureVideoCard" },
          { id: "standalone-01-inflation-rates--s2", order: 2, title: "Pricing Power Shows Up in Margins", widget: "ExcerptComparisonPanel" },
          { id: "standalone-01-inflation-rates--s3", order: 3, title: "Currency-Consistent Discount Rates", widget: "SensitivityMatrix" },
          { id: "standalone-01-inflation-rates--s4", order: 4, title: "Rates Cap Stable Growth", widget: "ConceptQuizCard" },
        ],
        examStepId: "standalone-01-inflation-rates--exam",
      },
      {
        id: "standalone-02-acquisitions",
        order: 2,
        title: "Valuing Acquisitions, Control & Synergy",
        kind: "calculator",
        level: "Seminar",
        duration: "25 min",
        summary:
          "Strip the buzzwords out of deal valuation: control and synergy have value only when they change cash flows or risk, deal processes lean toward yes, and discipline means being willing to walk away.",
        prompt:
          "Teach me Valuing Acquisitions, Control & Synergy from Standalone Lectures & Case Studies: Weapons of Mass Distraction, The It Proposition: Make Control and Synergy Specific, Bias in the Deal Process and Price Discipline: Be Willing to Walk Away.",
        expectedWidgets: ["Lecture Video", "Sensitivity Matrix", "Excerpt Comparison", "Concept Quiz"],
        steps: [
          { id: "standalone-02-acquisitions--s1", order: 1, title: "Weapons of Mass Distraction", widget: "LectureVideoCard" },
          { id: "standalone-02-acquisitions--s2", order: 2, title: "The It Proposition: Make Control and Synergy Specific", widget: "SensitivityMatrix" },
          { id: "standalone-02-acquisitions--s3", order: 3, title: "Bias in the Deal Process", widget: "ExcerptComparisonPanel" },
          { id: "standalone-02-acquisitions--s4", order: 4, title: "Price Discipline: Be Willing to Walk Away", widget: "ConceptQuizCard" },
        ],
        examStepId: "standalone-02-acquisitions--exam",
      },
      {
        id: "standalone-03-moats-fade",
        order: 3,
        title: "Competitive Moats & Terminal Fade",
        kind: "calculator",
        level: "Seminar",
        duration: "25 min",
        summary:
          "Test claimed competitive advantages against the numbers and decide how long excess returns can last, because the stable-growth return on capital decides how much growth adds to terminal value.",
        prompt:
          "Teach me Competitive Moats & Terminal Fade from Standalone Lectures & Case Studies: Show Me the Moat in the Numbers, Terminal Fade: Returns Converge on the Cost of Capital, When Barriers to Entry Justify Excess Returns and Sanity Checks on Forever.",
        expectedWidgets: ["Excerpt Comparison", "Sensitivity Matrix", "Lecture Video", "Concept Quiz"],
        steps: [
          { id: "standalone-03-moats-fade--s1", order: 1, title: "Show Me the Moat in the Numbers", widget: "ExcerptComparisonPanel" },
          { id: "standalone-03-moats-fade--s2", order: 2, title: "Terminal Fade: Returns Converge on the Cost of Capital", widget: "SensitivityMatrix" },
          { id: "standalone-03-moats-fade--s3", order: 3, title: "When Barriers to Entry Justify Excess Returns", widget: "LectureVideoCard" },
          { id: "standalone-03-moats-fade--s4", order: 4, title: "Sanity Checks on Forever", widget: "ConceptQuizCard" },
        ],
        examStepId: "standalone-03-moats-fade--exam",
      },
      {
        id: "standalone-04-bubbles-regimes",
        order: 4,
        title: "Market Bubbles & Macro Regimes",
        kind: "calculator",
        level: "Seminar",
        duration: "25 min",
        summary:
          "Judge an overheated market without lazy shortcuts: weigh mean reversion against structural change, notice how booms erode discipline, and see how a macro shock reprices risk.",
        prompt:
          "Teach me Market Bubbles & Macro Regimes from Standalone Lectures & Case Studies: Mean Reversion Versus Structural Change, Booms Erode Discipline, Macro Shocks Reprice Risk and Facing Uncertainty with Ranges.",
        expectedWidgets: ["Excerpt Comparison", "Lecture Video", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "standalone-04-bubbles-regimes--s1", order: 1, title: "Mean Reversion Versus Structural Change", widget: "ExcerptComparisonPanel" },
          { id: "standalone-04-bubbles-regimes--s2", order: 2, title: "Booms Erode Discipline", widget: "LectureVideoCard" },
          { id: "standalone-04-bubbles-regimes--s3", order: 3, title: "Macro Shocks Reprice Risk", widget: "SensitivityMatrix" },
          { id: "standalone-04-bubbles-regimes--s4", order: 4, title: "Facing Uncertainty with Ranges", widget: "ConceptQuizCard" },
        ],
        examStepId: "standalone-04-bubbles-regimes--exam",
      },
    ],
  },
];

/** Unit ids of the earlier hand-written syllabus, mapped to the lesson at the same place (saved progress). */
export const LEGACY_UNIT_IDS: Readonly<Record<string, string>> = {
  "accounting-01-identity": "accounting-01-balance-sheet-views",
  "accounting-02-accrual-cash": "accounting-02-earnings-to-cash-flow",
  "accounting-03-rd-leases": "accounting-03-capitalizing-rd-leases",
  "accounting-04-quiz": "accounting-04-ratios-roic",
  "statistics-01-distributions": "statistics-01-return-distributions",
  "statistics-02-regression": "statistics-02-linear-regression",
  "statistics-03-correlation": "statistics-03-correlation-portfolio-risk",
  "statistics-04-quiz": "statistics-04-market-noise",
  "foundations-01-tvm": "foundations-01-time-value-discounting",
  "foundations-02-risk-return": "foundations-02-bond-pricing",
  "foundations-03-capm": "foundations-03-diversification-market-risk",
  "foundations-04-quiz": "foundations-04-capm-riskfree-erp",
  "cf-online-02-hurdle-rate": "cf-online-02-hurdle-wacc",
  "lifecycle-01-map": "lifecycle-01-six-stages",
  "lifecycle-02-young-firms": "lifecycle-02-young-growth",
  "lifecycle-03-mature-decline": "lifecycle-03-mature-payout",
  "lifecycle-04-quiz": "lifecycle-04-decline",
  "cf-mba-03-dividends-buybacks": "cf-mba-03-debt-design",
  "cf-ug-02-side-costs": "cf-ug-02-incremental-cash-flows",
  "cf-exec-02-corporate-governance": "cf-exec-02-agency-governance",
  "cf-exec-03-value-levers": "cf-exec-03-uncertainty",
  "val-online-01-wacc-dcf": "val-online-01-dcf-wacc",
  "val-online-02-terminal-value": "val-online-02-cash-flows",
  "val-online-03-fcff-fcfe": "val-online-03-terminal-value",
  "inv-phil-01-landscape": "inv-phil-01-efficiency-costs",
  "inv-phil-02-value-investing": "inv-phil-02-value-traps",
  "inv-phil-04-quiz": "inv-phil-04-arbitrage-indexing",
  "val-mba-01-narrative": "val-mba-01-narrative-numbers",
  "val-mba-02-country-risk": "val-mba-02-erp-country-risk",
  "val-ug-02-reinvestment-growth": "val-ug-02-fundamental-growth",
  "val-ug-03-distressed-cyclical": "val-ug-03-cyclical-commodity",
  "standalone-01-inflation": "standalone-01-inflation-rates",
  "standalone-03-pricing-power": "standalone-03-moats-fade",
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
