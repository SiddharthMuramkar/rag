  {
    slug: "accounting",
    code: "ACC-101",
    title: "Accounting",
    shortTitle: "Accounting",
    trackId: "foundations",
    tagline:
      "Read income statements, balance sheets and cash flows the way a financial analyst does, not a bookkeeper.",
    outcome:
      "Turn accrual earnings into cash flows, restate R&D and leases, and judge a company with a few well-chosen ratios.",
    level: "Introductory",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Formula Card", "Statement Bridge", "Financial Table"],
    units: [
      {
        id: "acc-01-financial-statements-overview",
        order: 1,
        title: "Financial Statements: The Language of Business",
        kind: "case",
        level: "Introductory",
        duration: "25 min",
        summary:
          "Accountants are historians: they record what a business owns, what it owes and what it earned in three linked financial statements. This lesson shows how those statements fit together, why accrual income is not the same as cash, and how to read a real company's income statement.",
        prompt:
          "Teach me Financial Statements: The Language of Business from Accounting: Why Accounting Exists, The Three Core Statements, Cash vs. Accrual Thinking and Reading a Real Filing.",
        expectedWidgets: ["Formula Card", "Statement Bridge", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "acc-01-financial-statements-overview--s1", order: 1, title: "Why Accounting Exists", widget: "FormulaBreakdownCard" },
          { id: "acc-01-financial-statements-overview--s2", order: 2, title: "The Three Core Statements", widget: "FinancialStatementBridge" },
          { id: "acc-01-financial-statements-overview--s3", order: 3, title: "Cash vs. Accrual Thinking", widget: "FinancialComparisonTable" },
          { id: "acc-01-financial-statements-overview--s4", order: 4, title: "Reading a Real Filing", widget: "SlideDeckViewer" },
        ],
        examStepId: "acc-01-financial-statements-overview--exam",
      },
      {
        id: "acc-02-income-statement",
        order: 2,
        title: "The Income Statement: Revenue to Net Income",
        kind: "case",
        level: "Introductory",
        duration: "30 min",
        summary:
          "The income statement starts with revenues and nets out costs layer by layer until it reaches net income. This lesson covers when revenue is recognized, how expenses are sorted into operating, financing and capital items, what each margin reveals, and how one-time items can distort earnings.",
        prompt:
          "Teach me The Income Statement: Revenue to Net Income from Accounting: Revenue Recognition, Operating vs. Financing Expenses, Gross, Operating & Net Margins and One-Time Items & Earnings Quality.",
        expectedWidgets: ["Formula Card", "Statement Bridge", "Concept Quiz"],
        steps: [
          { id: "acc-02-income-statement--s1", order: 1, title: "Revenue Recognition", widget: "FormulaBreakdownCard" },
          { id: "acc-02-income-statement--s2", order: 2, title: "Operating vs. Financing Expenses", widget: "FinancialStatementBridge" },
          { id: "acc-02-income-statement--s3", order: 3, title: "Gross, Operating & Net Margins", widget: "FormulaBreakdownCard" },
          { id: "acc-02-income-statement--s4", order: 4, title: "One-Time Items & Earnings Quality", widget: "ConceptQuizCard" },
        ],
        examStepId: "acc-02-income-statement--exam",
      },
      {
        id: "acc-03-balance-sheet",
        order: 3,
        title: "The Balance Sheet: Assets, Debt & Equity",
        kind: "case",
        level: "Introductory",
        duration: "30 min",
        summary:
          "A balance sheet lists what a business owns and what it owes at a point in time, with equity as the difference. This lesson covers the accounting identity, current assets and non-cash working capital, why book values drift from market values, and why goodwill is the most dangerous intangible.",
        prompt:
          "Teach me The Balance Sheet: Assets, Debt & Equity from Accounting: The Accounting Identity A = L + E, Current Assets & Working Capital, Book Value vs. Market Value and Goodwill & Intangibles.",
        expectedWidgets: ["Formula Card", "Statement Bridge", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "acc-03-balance-sheet--s1", order: 1, title: "The Accounting Identity A = L + E", widget: "FormulaBreakdownCard" },
          { id: "acc-03-balance-sheet--s2", order: 2, title: "Current Assets & Working Capital", widget: "FinancialStatementBridge" },
          { id: "acc-03-balance-sheet--s3", order: 3, title: "Book Value vs. Market Value", widget: "FinancialComparisonTable" },
          { id: "acc-03-balance-sheet--s4", order: 4, title: "Goodwill & Intangibles", widget: "SlideDeckViewer" },
        ],
        examStepId: "acc-03-balance-sheet--exam",
      },
      {
        id: "acc-04-cash-flow-statement",
        order: 4,
        title: "The Statement of Cash Flows: Following the Cash",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Accounting profit depends on judgment calls, while cash in and cash out does not. This lesson turns net income into cash flow from operations, sorts cash flows into operating, investing and financing groups, shows how working capital and capital expenditures drain cash, and builds free cash flow.",
        prompt:
          "Teach me The Statement of Cash Flows: Following the Cash from Accounting: Why Profit Is Not Cash, Operating, Investing & Financing Flows, Working Capital & CapEx Cash Impact and Free Cash Flow Bridge.",
        expectedWidgets: ["Formula Card", "Statement Bridge", "Cash Flow Timeline", "Valuation Calculator"],
        steps: [
          { id: "acc-04-cash-flow-statement--s1", order: 1, title: "Why Profit Is Not Cash", widget: "FormulaBreakdownCard" },
          { id: "acc-04-cash-flow-statement--s2", order: 2, title: "Operating, Investing & Financing Flows", widget: "FinancialStatementBridge" },
          { id: "acc-04-cash-flow-statement--s3", order: 3, title: "Working Capital & CapEx Cash Impact", widget: "CashFlowTimelineChart" },
          { id: "acc-04-cash-flow-statement--s4", order: 4, title: "Free Cash Flow Bridge", widget: "ValuationCalculator" },
        ],
        examStepId: "acc-04-cash-flow-statement--exam",
      },
      {
        id: "acc-05-accounting-inconsistencies",
        order: 5,
        title: "Fixing Accounting: R&D, Operating Leases & Adjustments",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Accounting rules treat R&D as an operating expense and, until 2019, kept most leases off the balance sheet. This lesson capitalizes R&D, converts lease commitments into debt, and restates operating income, book equity and invested capital so that returns reflect what a business really invests.",
        prompt:
          "Teach me Fixing Accounting: R&D, Operating Leases & Adjustments from Accounting: Why R&D Is Really CapEx, Capitalizing R&D Effect on EBIT & Equity, Operating Leases as Debt and Adjusted Book Capital & Earnings.",
        expectedWidgets: ["Formula Card", "Statement Bridge", "Financial Table"],
        steps: [
          { id: "acc-05-accounting-inconsistencies--s1", order: 1, title: "Why R&D Is Really CapEx", widget: "FormulaBreakdownCard" },
          { id: "acc-05-accounting-inconsistencies--s2", order: 2, title: "Capitalizing R&D Effect on EBIT & Equity", widget: "FinancialStatementBridge" },
          { id: "acc-05-accounting-inconsistencies--s3", order: 3, title: "Operating Leases as Debt", widget: "FinancialComparisonTable" },
          { id: "acc-05-accounting-inconsistencies--s4", order: 4, title: "Adjusted Book Capital & Earnings", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "acc-05-accounting-inconsistencies--exam",
      },
      {
        id: "acc-06-financial-ratios-roic",
        order: 6,
        title: "Financial Ratios, Profitability & Return on Capital",
        kind: "calculator",
        level: "Core",
        duration: "30 min",
        summary:
          "Ratios scale profits, investment and debt so that companies of different sizes can be compared. This lesson measures liquidity and default risk, contrasts return on equity with return on invested capital, splits returns into margin and turnover, and pulls the course together across the life cycle.",
        prompt:
          "Teach me Financial Ratios, Profitability & Return on Capital from Accounting: Liquidity & Solvency Ratios, ROE vs. ROIC, Margin vs. Turnover Drivers and Putting Accounting Together.",
        expectedWidgets: ["Financial Table", "Formula Card", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "acc-06-financial-ratios-roic--s1", order: 1, title: "Liquidity & Solvency Ratios", widget: "FinancialComparisonTable" },
          { id: "acc-06-financial-ratios-roic--s2", order: 2, title: "ROE vs. ROIC", widget: "FormulaBreakdownCard" },
          { id: "acc-06-financial-ratios-roic--s3", order: 3, title: "Margin vs. Turnover Drivers", widget: "SensitivityMatrix" },
          { id: "acc-06-financial-ratios-roic--s4", order: 4, title: "Putting Accounting Together", widget: "ConceptQuizCard" },
        ],
        examStepId: "acc-06-financial-ratios-roic--exam",
      },
    ],
  },
  {
    slug: "statistics",
    code: "STAT-102",
    title: "Statistics",
    shortTitle: "Statistics",
    trackId: "foundations",
    tagline:
      "Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome:
      "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of outcomes.",
    level: "Introductory",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Formula Card", "Financial Table", "Slide Viewer"],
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
        expectedWidgets: ["Formula Card", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "stat-01-data-and-sampling--s1", order: 1, title: "Population vs. Sample", widget: "FormulaBreakdownCard" },
          { id: "stat-01-data-and-sampling--s2", order: 2, title: "Survivorship & Selection Bias", widget: "FinancialComparisonTable" },
          { id: "stat-01-data-and-sampling--s3", order: 3, title: "Cross-Sectional vs. Time-Series Data", widget: "SlideDeckViewer" },
        ],
        examStepId: "stat-01-data-and-sampling--exam",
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
        expectedWidgets: ["Financial Table", "Formula Card", "Cash Flow Timeline", "Concept Quiz"],
        steps: [
          { id: "stat-02-descriptive-statistics--s1", order: 1, title: "Mean vs. Median in Skewed Markets", widget: "FinancialComparisonTable" },
          { id: "stat-02-descriptive-statistics--s2", order: 2, title: "Variance & Standard Deviation", widget: "FormulaBreakdownCard" },
          { id: "stat-02-descriptive-statistics--s3", order: 3, title: "Arithmetic vs. Geometric Returns", widget: "CashFlowTimelineChart" },
          { id: "stat-02-descriptive-statistics--s4", order: 4, title: "Outliers & Robust Summary Stats", widget: "ConceptQuizCard" },
        ],
        examStepId: "stat-02-descriptive-statistics--exam",
      },
      {
        id: "stat-03-distributions-and-tails",
        order: 3,
        title: "Distributions, Skewness & Fat Tails",
        kind: "concept",
        level: "Introductory",
        duration: "30 min",
        summary:
          "A distribution shows every value a variable can take and how likely each one is. This lesson covers the normal bell curve and its rules of thumb, how bounded data create skewness, why stock returns have fatter tails than the normal allows, and how to read a histogram of real returns.",
        prompt:
          "Teach me Distributions, Skewness & Fat Tails from Statistics: The Normal Bell Curve, Skewness & Asymmetric Payoffs, Fat Tails & Market Crashes and Reading Financial Histograms.",
        expectedWidgets: ["Financial Table", "Slide Viewer"],
        steps: [
          { id: "stat-03-distributions-and-tails--s1", order: 1, title: "The Normal Bell Curve", widget: "FinancialComparisonTable" },
          { id: "stat-03-distributions-and-tails--s2", order: 2, title: "Skewness & Asymmetric Payoffs", widget: "FinancialComparisonTable" },
          { id: "stat-03-distributions-and-tails--s3", order: 3, title: "Fat Tails & Market Crashes", widget: "FinancialComparisonTable" },
          { id: "stat-03-distributions-and-tails--s4", order: 4, title: "Reading Financial Histograms", widget: "SlideDeckViewer" },
        ],
        examStepId: "stat-03-distributions-and-tails--exam",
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
        expectedWidgets: ["Formula Card", "Sensitivity Matrix", "Concept Quiz"],
        steps: [
          { id: "stat-04-correlation-and-regression--s1", order: 1, title: "Co-Movement & Diversification", widget: "FormulaBreakdownCard" },
          { id: "stat-04-correlation-and-regression--s2", order: 2, title: "Correlation Coefficient & R-Squared", widget: "FormulaBreakdownCard" },
          { id: "stat-04-correlation-and-regression--s3", order: 3, title: "Ordinary Least Squares Slope & Intercept", widget: "SensitivityMatrix" },
          { id: "stat-04-correlation-and-regression--s4", order: 4, title: "Regression Pitfalls & Spurious Fits", widget: "ConceptQuizCard" },
        ],
        examStepId: "stat-04-correlation-and-regression--exam",
      },
      {
        id: "stat-05-probability-expected-value",
        order: 5,
        title: "Probability, Expected Value & Decision Trees",
        kind: "concept",
        level: "Core",
        duration: "25 min",
        summary:
          "Probabilities measure how likely an outcome is when you cannot predict it with certainty. This lesson combines probabilities across independent and dependent events, weighs outcomes into an expected value, and uses scenarios and decision trees to value choices whose payoffs depend on what happens.",
        prompt:
          "Teach me Probability, Expected Value & Decision Trees from Statistics: Discrete & Conditional Probabilities, Expected Value vs. Realized Outcomes and Risk-Adjusted Payoff Scenarios.",
        expectedWidgets: ["Formula Card", "Financial Table"],
        steps: [
          { id: "stat-05-probability-expected-value--s1", order: 1, title: "Discrete & Conditional Probabilities", widget: "FormulaBreakdownCard" },
          { id: "stat-05-probability-expected-value--s2", order: 2, title: "Expected Value vs. Realized Outcomes", widget: "FormulaBreakdownCard" },
          { id: "stat-05-probability-expected-value--s3", order: 3, title: "Risk-Adjusted Payoff Scenarios", widget: "FinancialComparisonTable" },
        ],
        examStepId: "stat-05-probability-expected-value--exam",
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
        expectedWidgets: ["Formula Card", "Financial Table", "Sensitivity Matrix", "Lecture Video"],
        steps: [
          { id: "stat-06-simulation-and-uncertainty--s1", order: 1, title: "Point Estimates vs. Ranges", widget: "FormulaBreakdownCard" },
          { id: "stat-06-simulation-and-uncertainty--s2", order: 2, title: "Picking Input Distributions", widget: "FinancialComparisonTable" },
          { id: "stat-06-simulation-and-uncertainty--s3", order: 3, title: "Interpreting Simulation Output", widget: "SensitivityMatrix" },
          { id: "stat-06-simulation-and-uncertainty--s4", order: 4, title: "Avoiding False Precision", widget: "LectureVideoCard" },
        ],
        examStepId: "stat-06-simulation-and-uncertainty--exam",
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
      "Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome:
      "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and foreign cash flows consistently.",
    level: "Introductory",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Cash Flow Timeline", "Formula Card", "Financial Table"],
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
        expectedWidgets: ["Formula Card", "Statement Bridge", "Financial Table"],
        steps: [
          { id: "fin-01-first-steps-business-structure--s1", order: 1, title: "The Financial Balance Sheet View", widget: "FormulaBreakdownCard" },
          { id: "fin-01-first-steps-business-structure--s2", order: 2, title: "Investment, Financing & Dividend Decisions", widget: "FinancialStatementBridge" },
          { id: "fin-01-first-steps-business-structure--s3", order: 3, title: "Sole Proprietorship vs. Corporation", widget: "FinancialComparisonTable" },
        ],
        examStepId: "fin-01-first-steps-business-structure--exam",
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
        expectedWidgets: ["Formula Card", "Financial Table", "Valuation Calculator", "Slide Viewer"],
        steps: [
          { id: "fin-02-understanding-measuring-risk--s1", order: 1, title: "Risk as Danger + Opportunity", widget: "FormulaBreakdownCard" },
          { id: "fin-02-understanding-measuring-risk--s2", order: 2, title: "Firm-Specific vs. Market Risk", widget: "FinancialComparisonTable" },
          { id: "fin-02-understanding-measuring-risk--s3", order: 3, title: "CAPM & Expected Return Intuition", widget: "ValuationCalculator" },
          { id: "fin-02-understanding-measuring-risk--s4", order: 4, title: "Measuring Default Risk", widget: "SlideDeckViewer" },
        ],
        examStepId: "fin-02-understanding-measuring-risk--exam",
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
        expectedWidgets: ["Cash Flow Timeline", "Valuation Calculator", "Formula Card"],
        steps: [
          { id: "fin-03-time-value-of-money--s1", order: 1, title: "Why a Dollar Today Beats a Dollar Tomorrow", widget: "CashFlowTimelineChart" },
          { id: "fin-03-time-value-of-money--s2", order: 2, title: "Present Value & Future Value", widget: "ValuationCalculator" },
          { id: "fin-03-time-value-of-money--s3", order: 3, title: "Annuities & Perpetuities", widget: "CashFlowTimelineChart" },
          { id: "fin-03-time-value-of-money--s4", order: 4, title: "Compounding Frequency & Effective Rates", widget: "FormulaBreakdownCard" },
        ],
        examStepId: "fin-03-time-value-of-money--exam",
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
        expectedWidgets: ["Formula Card", "Valuation Calculator", "Sensitivity Matrix", "Cash Flow Timeline"],
        steps: [
          { id: "fin-04-valuing-bonds-and-yields--s1", order: 1, title: "Anatomy of a Bond", widget: "FormulaBreakdownCard" },
          { id: "fin-04-valuing-bonds-and-yields--s2", order: 2, title: "Pricing Coupon Bonds", widget: "ValuationCalculator" },
          { id: "fin-04-valuing-bonds-and-yields--s3", order: 3, title: "Yield to Maturity & Price-Yield Sensitivity", widget: "SensitivityMatrix" },
          { id: "fin-04-valuing-bonds-and-yields--s4", order: 4, title: "Credit Spreads & Duration", widget: "CashFlowTimelineChart" },
        ],
        examStepId: "fin-04-valuing-bonds-and-yields--exam",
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
        expectedWidgets: ["Cash Flow Timeline", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "fin-05-equity-and-option-basics--s1", order: 1, title: "Dividend Discount Intuition", widget: "CashFlowTimelineChart" },
          { id: "fin-05-equity-and-option-basics--s2", order: 2, title: "Earnings Growth & Intrinsic Value", widget: "CashFlowTimelineChart" },
          { id: "fin-05-equity-and-option-basics--s3", order: 3, title: "Calls, Puts & Asymmetric Upside", widget: "FinancialComparisonTable" },
          { id: "fin-05-equity-and-option-basics--s4", order: 4, title: "Equity as an Option", widget: "ConceptQuizCard" },
        ],
        examStepId: "fin-05-equity-and-option-basics--exam",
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
        expectedWidgets: ["Formula Card", "Cash Flow Timeline", "Financial Table"],
        steps: [
          { id: "fin-06-inflation-rates-currencies--s1", order: 1, title: "Nominal vs. Real Cash Flows", widget: "FormulaBreakdownCard" },
          { id: "fin-06-inflation-rates-currencies--s2", order: 2, title: "Fisher Equation & Purchasing Power", widget: "CashFlowTimelineChart" },
          { id: "fin-06-inflation-rates-currencies--s3", order: 3, title: "Exchange Rates & Currency Consistency", widget: "FinancialComparisonTable" },
        ],
        examStepId: "fin-06-inflation-rates-currencies--exam",
      },
    ],
  },
