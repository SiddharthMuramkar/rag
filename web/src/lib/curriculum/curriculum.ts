// Systematic 3-track course catalog mapped 1:1 onto ragbot/filters.py MODULE_MAP slugs.

export type TrackId = "foundations" | "corporate-finance" | "valuation-investing";

export type LessonKind = "concept" | "calculator" | "case" | "quiz";

export type CourseLevel = "Introductory" | "Core" | "Advanced" | "Seminar";

export type LessonUnit = {
  id: string;
  order: number;
  title: string;
  kind: LessonKind;
  duration: string;
  summary: string;
  prompt: string;
  expectedWidgets: readonly string[];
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
  // ── TRACK 01: FOUNDATIONS ──────────────────────────────────────────────
  {
    slug: "accounting",
    code: "ACC-101",
    title: "Accounting 101",
    shortTitle: "Accounting",
    trackId: "foundations",
    tagline:
      "Read balance sheets, income statements, and cash flows like a valuation analyst — not a bookkeeper.",
    outcome: "Reconcile accrual earnings into free cash flows and balance sheet value.",
    level: "Introductory",
    estimatedHours: "6 hrs",
    defaultWidgets: ["Financial Table", "Formula Card", "Concept Quiz"],
    units: [
      {
        id: "accounting-01-identity",
        order: 1,
        title: "The Accounting Identity & Balance Sheet",
        kind: "concept",
        duration: "15 min",
        summary: "Assets, liabilities, and equity as two views of the same business.",
        prompt:
          "Show the accounting identity as a table: how do assets, liabilities and equity have to balance on a balance sheet, and how does the financial balance sheet differ from the accounting balance sheet?",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
      {
        id: "accounting-02-accrual-cash",
        order: 2,
        title: "Accrual Earnings vs. Cash Flows",
        kind: "concept",
        duration: "18 min",
        summary: "How working capital, depreciation, and capex bridge net income to cash.",
        prompt:
          "Explain the difference between accrual accounting earnings and cash flows in Accounting 101, and compare operating, investing, and financing cash flows in a table.",
        expectedWidgets: ["Financial Table", "Formula Card"],
      },
      {
        id: "accounting-03-rd-leases",
        order: 3,
        title: "Capitalizing R&D & Operating Leases",
        kind: "case",
        duration: "20 min",
        summary: "Fixing accounting inconsistencies before computing return on capital.",
        prompt:
          "Why does Damodaran treat R&D expenses and operating leases as capital expenditures or debt instead of ordinary operating expenses? Walk through the balance sheet and earnings adjustments.",
        expectedWidgets: ["Formula Card", "Financial Table"],
      },
      {
        id: "accounting-04-quiz",
        order: 4,
        title: "Financial Statements Mastery Check",
        kind: "quiz",
        duration: "12 min",
        summary: "Test your grasp of balance sheets, margins, and cash flow statements.",
        prompt:
          "Quiz me on core Accounting 101 concepts (balance sheets, income statements, and cash flows), one question at a time with an explanation.",
        expectedWidgets: ["Concept Quiz"],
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
    outcome: "Estimate regressions, test significance, and read skewed market distributions.",
    level: "Introductory",
    estimatedHours: "5 hrs",
    defaultWidgets: ["Formula Card", "Financial Table", "Concept Quiz"],
    units: [
      {
        id: "statistics-01-distributions",
        order: 1,
        title: "Distributions, Skewness & Fat Tails",
        kind: "concept",
        duration: "15 min",
        summary: "Why mean and variance miss critical risk in equity return distributions.",
        prompt:
          "Explain how distributions, skewness, and kurtosis matter when analyzing financial data in Statistics 101, and compare normal vs. skewed distributions in a table.",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
      {
        id: "statistics-02-regression",
        order: 2,
        title: "Linear Regression, Slope & R-Squared",
        kind: "concept",
        duration: "18 min",
        summary: "Interpreting regression slopes, intercepts, standard errors, and R-squared.",
        prompt:
          "Break down the linear regression formula in Statistics 101: what do the intercept, slope, R-squared, and standard error tell us when regressing stock returns against market returns?",
        expectedWidgets: ["Formula Card", "Slide Viewer"],
      },
      {
        id: "statistics-03-correlation",
        order: 3,
        title: "Covariance, Correlation & Diversification",
        kind: "concept",
        duration: "15 min",
        summary: "How co-movement across assets governs portfolio variance.",
        prompt:
          "How do covariance and correlation work in Statistics 101, and why do low correlations reduce portfolio risk?",
        expectedWidgets: ["Formula Card", "Source Citation"],
      },
      {
        id: "statistics-04-quiz",
        order: 4,
        title: "Statistics Diagnostic Quiz",
        kind: "quiz",
        duration: "10 min",
        summary: "Check your intuition on averages, regressions, and statistical significance.",
        prompt:
          "Quiz me on Statistics 101 concepts such as distributions, correlation, and regression output, one question at a time.",
        expectedWidgets: ["Concept Quiz"],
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
      "Time value of money, compounding, risk-return trade-offs, and market efficiency from first principles.",
    outcome: "Price cash flows across time and link risk premia to expected returns.",
    level: "Introductory",
    estimatedHours: "7 hrs",
    defaultWidgets: ["Valuation Calculator", "Formula Card", "Concept Quiz"],
    units: [
      {
        id: "foundations-01-tvm",
        order: 1,
        title: "Time Value of Money & Present Value",
        kind: "calculator",
        duration: "16 min",
        summary: "Discounting future cash flows, annuities, and perpetuities.",
        prompt:
          "Explain the time value of money, present value, and growing perpetuities from Foundations of Finance, and break down the discounting formula with an example.",
        expectedWidgets: ["Formula Card", "Valuation Calculator"],
      },
      {
        id: "foundations-02-risk-return",
        order: 2,
        title: "Risk, Diversification & Expected Return",
        kind: "concept",
        duration: "18 min",
        summary: "Why only non-diversifiable market risk earns a risk premium.",
        prompt:
          "In Foundations of Finance, how is risk divided between firm-specific risk and market risk, and why does the marginal investor care only about market risk?",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
      {
        id: "foundations-03-capm",
        order: 3,
        title: "Risk-Free Rate, ERP & CAPM Beta",
        kind: "calculator",
        duration: "20 min",
        summary: "Building expected return on equity from its three core inputs.",
        prompt:
          "Walk through the CAPM expected return formula (risk-free rate, beta, and equity risk premium) in Foundations of Finance and show how changing beta affects the cost of equity.",
        expectedWidgets: ["Valuation Calculator", "Formula Card"],
      },
      {
        id: "foundations-04-quiz",
        order: 4,
        title: "Foundations Checkpoint Quiz",
        kind: "quiz",
        duration: "12 min",
        summary: "Practice questions on time value of money and risk-return models.",
        prompt:
          "Quiz me on Foundations of Finance (present value, risk vs. return, and CAPM), one question at a time.",
        expectedWidgets: ["Concept Quiz"],
      },
    ],
  },

  // ── TRACK 02: CORPORATE FINANCE ────────────────────────────────────────
  {
    slug: "corporate-finance-online",
    code: "CF-201",
    title: "Corporate Finance (Online)",
    shortTitle: "Corp Fin Online",
    trackId: "corporate-finance",
    tagline:
      "The complete big picture of corporate finance: Investment, Financing, and Dividend principles.",
    outcome: "Compute hurdle rates, evaluate projects with NPV/IRR, and optimize debt.",
    level: "Core",
    estimatedHours: "14 hrs",
    defaultWidgets: ["Valuation Calculator", "Slide Viewer", "Concept Quiz"],
    units: [
      {
        id: "cf-online-01-objective",
        order: 1,
        title: "First Principles & Objective Function",
        kind: "concept",
        duration: "15 min",
        summary: "Why maximizing firm value disciplines investment, financing, and dividend choices.",
        prompt:
          "Explain the three core principles of corporate finance (investment, financing, and dividend) and why maximizing firm value is the central objective function.",
        expectedWidgets: ["Financial Table", "Slide Viewer"],
      },
      {
        id: "cf-online-02-hurdle-rate",
        order: 2,
        title: "Cost of Capital & Hurdle Rates",
        kind: "calculator",
        duration: "22 min",
        summary: "Estimating bottom-up beta, default spreads, and WACC.",
        prompt:
          "How do you compute a firm's hurdle rate (cost of equity and cost of capital / WACC) in Corporate Finance, including bottom-up betas and synthetic ratings?",
        expectedWidgets: ["Valuation Calculator", "Formula Card"],
      },
      {
        id: "cf-online-03-ratings-spreads",
        order: 3,
        title: "Synthetic Ratings & Default Spreads",
        kind: "case",
        duration: "18 min",
        summary: "Mapping interest coverage ratios to credit ratings and pre-tax cost of debt.",
        prompt:
          "Which slides show the ratings and default spread table, and how does a firm's interest coverage ratio and rating set its default spread and cost of debt?",
        expectedWidgets: ["Slide Viewer", "Financial Table"],
      },
      {
        id: "cf-online-04-npv-irr",
        order: 4,
        title: "Measuring Investment Returns: NPV & IRR",
        kind: "calculator",
        duration: "20 min",
        summary: "Comparing NPV, IRR, and accounting returns on real capital projects.",
        prompt:
          "Compare NPV and IRR as investment decision rules in Corporate Finance, and demonstrate how to evaluate a multi-year project with an interactive calculator.",
        expectedWidgets: ["Valuation Calculator", "Financial Table"],
      },
      {
        id: "cf-online-05-quiz",
        order: 5,
        title: "Post-Class Cost of Capital Quiz",
        kind: "quiz",
        duration: "12 min",
        summary: "Drill on Damodaran's actual post-class quiz questions.",
        prompt:
          "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
        expectedWidgets: ["Concept Quiz"],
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
    outcome: "Match financing mix, dividend policy, and valuation levers to company age.",
    level: "Core",
    estimatedHours: "8 hrs",
    defaultWidgets: ["Life Cycle Map", "Financial Table", "Concept Quiz"],
    units: [
      {
        id: "lifecycle-01-map",
        order: 1,
        title: "Six Stages of the Corporate Life Cycle",
        kind: "concept",
        duration: "18 min",
        summary: "Mapping revenue, earnings, cash flow, and risk from start-up to decline.",
        prompt:
          "Map out the six stages of the corporate life cycle and explain how a firm's cash flows, financing choices, and dividend policy change at every stage.",
        expectedWidgets: ["Life Cycle Map", "Financial Table"],
      },
      {
        id: "lifecycle-02-young-firms",
        order: 2,
        title: "Financing & Valuing Young Growth Companies",
        kind: "case",
        duration: "20 min",
        summary: "Why start-ups rely on equity, run negative cash flows, and test narrative limits.",
        prompt:
          "Why should start-up and young growth firms avoid heavy debt financing, and what drives valuation uncertainty early in the corporate life cycle?",
        expectedWidgets: ["Life Cycle Map", "Source Citation"],
      },
      {
        id: "lifecycle-03-mature-decline",
        order: 3,
        title: "Mature Cash Cows & Graceful Decline",
        kind: "case",
        duration: "18 min",
        summary: "Returning cash via buybacks and dividends vs. destroying value chasing growth.",
        prompt:
          "How should mature and declining companies handle reinvestment, debt, dividends, and stock buybacks across the later stages of the corporate life cycle?",
        expectedWidgets: ["Life Cycle Map", "Financial Table"],
      },
      {
        id: "lifecycle-04-quiz",
        order: 4,
        title: "Life Cycle Decision Quiz",
        kind: "quiz",
        duration: "10 min",
        summary: "Diagnose the right corporate finance move for each life-cycle stage.",
        prompt:
          "Quiz me on corporate life cycle financing, dividend, and valuation decisions, one question at a time.",
        expectedWidgets: ["Concept Quiz"],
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
    outcome: "Apply MBA-level capital structure trade-offs and cash return frameworks.",
    level: "Advanced",
    estimatedHours: "18 hrs",
    defaultWidgets: ["Valuation Calculator", "Lecture Video", "Formula Card"],
    units: [
      {
        id: "cf-mba-01-debt-tradeoff",
        order: 1,
        title: "Debt Trade-Off: Tax Shield vs. Distress",
        kind: "calculator",
        duration: "22 min",
        summary: "Balancing interest tax benefits against expected bankruptcy and agency costs.",
        prompt:
          "Explain the trade-off between debt and equity (tax benefits, discipline vs. expected bankruptcy and agency costs) and show how changing the debt ratio changes WACC and firm value.",
        expectedWidgets: ["Valuation Calculator", "Financial Table"],
      },
      {
        id: "cf-mba-02-optimal-mix",
        order: 2,
        title: "Finding Optimal Capital Structure",
        kind: "case",
        duration: "24 min",
        summary: "Using the cost-of-capital approach to pick a target debt ratio and maturity.",
        prompt:
          "Walk through the cost of capital approach to finding the optimal debt ratio from the MBA Corporate Finance lectures, including how to design the right type of debt.",
        expectedWidgets: ["Formula Card", "Lecture Video"],
      },
      {
        id: "cf-mba-03-dividends-buybacks",
        order: 3,
        title: "Dividends, Buybacks & Cash Returned",
        kind: "concept",
        duration: "20 min",
        summary: "Comparing FCFE against actual cash returned to stockholders.",
        prompt:
          "How do you evaluate whether a company is returning too little or too much cash to stockholders, and how do dividends compare with stock buybacks?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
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
    outcome: "Build intuition on beta, project cash flows, and financing choices from lectures.",
    level: "Core",
    estimatedHours: "16 hrs",
    defaultWidgets: ["Lecture Video", "Formula Card", "Valuation Calculator"],
    units: [
      {
        id: "cf-ug-01-bottom-up-beta",
        order: 1,
        title: "Bottom-Up Betas & Operating Leverage",
        kind: "calculator",
        duration: "20 min",
        summary: "Unlevering peer betas and re-levering for your firm's debt-to-equity ratio.",
        prompt:
          "How do you estimate a bottom-up beta by unlevering comparable firms' betas and relevering with the Hamada equation, and why is it better than a regression beta?",
        expectedWidgets: ["Valuation Calculator", "Formula Card"],
      },
      {
        id: "cf-ug-02-side-costs",
        order: 2,
        title: "Incremental Cash Flows, Side Costs & Synergy",
        kind: "concept",
        duration: "18 min",
        summary: "Treating sunk costs, cannibalization, and opportunity costs in project analysis.",
        prompt:
          "In project investment analysis, how should you handle sunk costs, allocated overhead, cannibalization (product erosion), and opportunity costs?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
      },
      {
        id: "cf-ug-03-financing-choices",
        order: 3,
        title: "Debt, Equity & Hybrid Securities",
        kind: "concept",
        duration: "18 min",
        summary: "Matching financing instruments to asset cash flow profiles.",
        prompt:
          "Compare debt, equity, and hybrid securities (such as convertible bonds and preferred stock) on their cash flow claims, tax treatment, and control rights.",
        expectedWidgets: ["Financial Table", "Lecture Video"],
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
    outcome: "Synthesize investment, financing, and payout decisions at the board level.",
    level: "Seminar",
    estimatedHours: "8 hrs",
    defaultWidgets: ["Lecture Video", "Financial Table", "Formula Card"],
    units: [
      {
        id: "cf-exec-01-roic-wacc",
        order: 1,
        title: "Excess Returns: ROIC vs. Cost of Capital",
        kind: "concept",
        duration: "16 min",
        summary: "Why growth only creates value when return on invested capital beats WACC.",
        prompt:
          "Explain why growth alone does not create value unless return on capital exceeds the cost of capital, and break down the excess return spread.",
        expectedWidgets: ["Formula Card", "Lecture Video"],
      },
      {
        id: "cf-exec-02-corporate-governance",
        order: 2,
        title: "Agency Costs & Corporate Governance",
        kind: "concept",
        duration: "15 min",
        summary: "Conflicts between managers, shareholders, bondholders, and markets.",
        prompt:
          "What are the main agency conflicts in corporate finance (managers vs. stockholders, stockholders vs. lenders) and how do governance mechanisms mitigate them?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
      },
      {
        id: "cf-exec-03-value-levers",
        order: 3,
        title: "Four Levers of Intrinsic Value",
        kind: "case",
        duration: "18 min",
        summary: "Cash flows from existing assets, growth, reinvestment efficiency, and risk.",
        prompt:
          "What are the four fundamental levers that increase a business's intrinsic value in corporate finance, and how do management actions map to each lever?",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
    ],
  },

  // ── TRACK 03: VALUATION & INVESTING ────────────────────────────────────
  {
    slug: "valuation-online",
    code: "VAL-301",
    title: "Valuation (Online)",
    shortTitle: "Valuation Online",
    trackId: "valuation-investing",
    tagline:
      "End-to-end intrinsic DCF valuation, terminal value mechanics, relative pricing, and real options.",
    outcome: "Build and stress-test full DCF valuations and relative multiples.",
    level: "Core",
    estimatedHours: "16 hrs",
    defaultWidgets: ["Valuation Calculator", "Sensitivity Matrix", "Formula Card"],
    units: [
      {
        id: "val-online-01-wacc-dcf",
        order: 1,
        title: "WACC & Discounted Cash Flow Foundations",
        kind: "calculator",
        duration: "22 min",
        summary: "Computing cost of capital and discounting free cash flows to the firm.",
        prompt:
          "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
        expectedWidgets: ["Valuation Calculator", "Formula Card"],
      },
      {
        id: "val-online-02-terminal-value",
        order: 2,
        title: "Terminal Value & Sensitivity Analysis",
        kind: "calculator",
        duration: "24 min",
        summary: "Constraining perpetual growth and stress-testing WACC vs. terminal growth.",
        prompt:
          "Explain how to estimate terminal value in a DCF model, why terminal growth cannot exceed the risk-free rate, and show a sensitivity matrix across WACC and terminal growth rate.",
        expectedWidgets: ["Valuation Calculator", "Sensitivity Matrix"],
      },
      {
        id: "val-online-03-fcff-fcfe",
        order: 3,
        title: "FCFF vs. FCFE Valuation Paths",
        kind: "concept",
        duration: "18 min",
        summary: "When to value the firm with WACC vs. equity directly with cost of equity.",
        prompt:
          "Compare Free Cash Flow to the Firm (FCFF) and Free Cash Flow to Equity (FCFE) in a table: formulas, discount rates, and when each approach is preferable.",
        expectedWidgets: ["Financial Table", "Formula Card"],
      },
      {
        id: "val-online-04-multiples",
        order: 4,
        title: "Relative Valuation & Multiples Consistency",
        kind: "concept",
        duration: "20 min",
        summary: "Matching numerators to denominators (PE, EV/EBITDA, EV/Sales) and companion variables.",
        prompt:
          "What are the four steps to using multiples correctly in relative valuation (definitional, descriptional, analytical, and application), and what are the companion variables for PE, PBV, and EV/EBITDA?",
        expectedWidgets: ["Financial Table", "Slide Viewer"],
      },
      {
        id: "val-online-05-quiz",
        order: 5,
        title: "DCF & Terminal Value Quiz",
        kind: "quiz",
        duration: "12 min",
        summary: "Test your reflexes on DCF consistency, cash, and terminal reinvestment.",
        prompt:
          "Quiz me on DCF valuation, terminal value, and reinvestment rate consistency, one question at a time.",
        expectedWidgets: ["Concept Quiz"],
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
      "Value, growth, momentum, technical, arbitrage, and indexing — how each philosophy wins and fails.",
    outcome: "Contrast major investing strategies, required edges, and empirical evidence.",
    level: "Core",
    estimatedHours: "12 hrs",
    defaultWidgets: ["Financial Table", "Slide Viewer", "Concept Quiz"],
    units: [
      {
        id: "inv-phil-01-landscape",
        order: 1,
        title: "Comparing Investment Philosophies",
        kind: "concept",
        duration: "18 min",
        summary: "Beliefs about market mistakes that separate value, growth, momentum, and indexing.",
        prompt:
          "How do the investment philosophies in the course differ in how they choose which stocks to buy, what market mistake each assumes, and what traits an investor needs to succeed?",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
      {
        id: "inv-phil-02-value-investing",
        order: 2,
        title: "Passive Screening, Contrarian & Activist Value",
        kind: "case",
        duration: "20 min",
        summary: "Three faces of value investing and the classic value traps.",
        prompt:
          "Contrast the three flavors of value investing (passive screening, contrarian investing, and activist value investing) and explain what causes a value trap.",
        expectedWidgets: ["Financial Table", "Slide Viewer"],
      },
      {
        id: "inv-phil-03-growth-momentum",
        order: 3,
        title: "GARP, Growth & Momentum Evidence",
        kind: "concept",
        duration: "18 min",
        summary: "Evaluating PEG ratios, earnings momentum, and trading costs.",
        prompt:
          "Compare growth investing (including GARP and PEG screens) against momentum strategies: where does each work, and what empirical risks or trading costs erode returns?",
        expectedWidgets: ["Financial Table", "Source Citation"],
      },
      {
        id: "inv-phil-04-quiz",
        order: 4,
        title: "Investment Philosophies Quiz",
        kind: "quiz",
        duration: "12 min",
        summary: "Match investor beliefs and empirical pitfalls to the right strategy.",
        prompt:
          "Quiz me on investment philosophies (value, growth, technical analysis, arbitrage, and market efficiency), one question at a time.",
        expectedWidgets: ["Concept Quiz"],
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
    outcome: "Connect company stories to DCF numbers, country risk premia, and edge cases.",
    level: "Advanced",
    estimatedHours: "20 hrs",
    defaultWidgets: ["Lecture Video", "Valuation Calculator", "Sensitivity Matrix"],
    units: [
      {
        id: "val-mba-01-narrative",
        order: 1,
        title: "Narrative & Numbers in Valuation",
        kind: "concept",
        duration: "20 min",
        summary: "Turning a coherent business story into testable revenue, margin, and reinvestment inputs.",
        prompt:
          "Explain Damodaran's 'Narrative and Numbers' framework for valuation: how do you test whether a company's story is possible, plausible, and probable before converting it into DCF inputs?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
      },
      {
        id: "val-mba-02-country-risk",
        order: 2,
        title: "Country Risk & Implied Equity Risk Premia",
        kind: "calculator",
        duration: "22 min",
        summary: "Estimating forward-looking ERP and adjusting for emerging-market exposure.",
        prompt:
          "How do you estimate an implied equity risk premium (ERP) and add country risk premiums when valuing companies operating in emerging markets?",
        expectedWidgets: ["Formula Card", "Lecture Video"],
      },
      {
        id: "val-mba-03-loose-ends",
        order: 3,
        title: "Loose Ends: Cash, Cross-Holdings & Options",
        kind: "case",
        duration: "20 min",
        summary: "Bridging enterprise value to intrinsic value per share accurately.",
        prompt:
          "Once you compute operating asset value in a DCF, how do you handle cash, cross-holdings, debt, minority interests, and employee stock options to get intrinsic value per share?",
        expectedWidgets: ["Formula Card", "Financial Table"],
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
    outcome: "Distinguish intrinsic value from market price and forecast reinvestment cleanly.",
    level: "Core",
    estimatedHours: "18 hrs",
    defaultWidgets: ["Lecture Video", "Valuation Calculator", "Formula Card"],
    units: [
      {
        id: "val-ug-01-value-vs-price",
        order: 1,
        title: "Value vs. Price: Two Distinct Games",
        kind: "concept",
        duration: "16 min",
        summary: "Intrinsic cash-flow drivers versus mood, momentum, and liquidity.",
        prompt:
          "What is the difference between valuing an asset (intrinsic value) and pricing an asset (relative pricing), and what drives each?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
      },
      {
        id: "val-ug-02-reinvestment-growth",
        order: 2,
        title: "Fundamental Growth & Reinvestment Rate",
        kind: "calculator",
        duration: "20 min",
        summary: "Linking expected EBIT growth directly to reinvestment rate × return on capital.",
        prompt:
          "Break down the fundamental growth formula (Expected Growth = Reinvestment Rate × Return on Capital) and show why high growth without high ROIC fails to add value.",
        expectedWidgets: ["Formula Card", "Valuation Calculator"],
      },
      {
        id: "val-ug-03-distressed-cyclical",
        order: 3,
        title: "Valuing Cyclical, Commodity & Distressed Firms",
        kind: "case",
        duration: "20 min",
        summary: "Normalizing earnings and adjusting for probability of failure.",
        prompt:
          "How should you adjust DCF valuation when valuing cyclical firms, commodity companies, or distressed businesses with a real probability of default?",
        expectedWidgets: ["Financial Table", "Lecture Video"],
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
      "Focused topical videos on market bubbles, AI valuations, inflation, buyouts, and real-time case studies.",
    outcome: "Apply valuation frameworks to macro shocks, M&A, and live market stories.",
    level: "Seminar",
    estimatedHours: "9 hrs",
    defaultWidgets: ["Lecture Video", "Excerpt Compare", "Source Citation"],
    units: [
      {
        id: "standalone-01-inflation",
        order: 1,
        title: "Inflation, Interest Rates & Valuation",
        kind: "case",
        duration: "18 min",
        summary: "How unexpected inflation reshapes discount rates, pricing power, and multiples.",
        prompt:
          "How does inflation affect intrinsic value, cost of capital, and pricing power across companies according to Damodaran's lectures?",
        expectedWidgets: ["Lecture Video", "Financial Table"],
      },
      {
        id: "standalone-02-acquisitions",
        order: 2,
        title: "Valuing Acquisitions, Synergy & Control",
        kind: "case",
        duration: "20 min",
        summary: "Separating standalone value, value of control, and value of synergy.",
        prompt:
          "How should you value control and synergy in an acquisition, and why do acquirers frequently overpay for synergy?",
        expectedWidgets: ["Formula Card", "Lecture Video"],
      },
      {
        id: "standalone-03-pricing-power",
        order: 3,
        title: "Moats, Risk-Free Rates & Market Regimes",
        kind: "concept",
        duration: "16 min",
        summary: "Testing whether competitive advantages endure in terminal value assumptions.",
        prompt:
          "How should competitive moats and excess returns be reflected in a valuation, and when should excess returns fade in terminal value?",
        expectedWidgets: ["Lecture Video", "Source Citation"],
      },
    ],
  },
];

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
