  {
    slug: "corporate-finance",
    code: "CF-201",
    title: "Corporate Finance",
    shortTitle: "Corporate Finance",
    trackId: "corporate-finance",
    tagline:
      "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one objective: maximizing the value of the business.",
    outcome:
      "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of capital, and decide how much cash a business should return to its owners.",
    level: "Core",
    estimatedHours: "4 hrs",
    defaultWidgets: ["Formula Card", "Financial Table", "Valuation Calculator"],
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
        expectedWidgets: ["Formula Card", "Financial Table", "Slide Viewer"],
        steps: [
          { id: "cf-01-objective-function-governance--s1", order: 1, title: "Why Maximize Firm Value", widget: "FormulaBreakdownCard" },
          { id: "cf-01-objective-function-governance--s2", order: 2, title: "Managers vs. Stockholders Agency Costs", widget: "FinancialComparisonTable" },
          { id: "cf-01-objective-function-governance--s3", order: 3, title: "Bondholders, Markets & Social Costs", widget: "SlideDeckViewer" },
        ],
        examStepId: "cf-01-objective-function-governance--exam",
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
        expectedWidgets: ["Formula Card", "Financial Table", "Valuation Calculator"],
        steps: [
          { id: "cf-02-risk-free-rates-erp--s1", order: 1, title: "What Makes an Asset Truly Risk-Free", widget: "FormulaBreakdownCard" },
          { id: "cf-02-risk-free-rates-erp--s2", order: 2, title: "Historical vs. Implied Equity Risk Premium", widget: "FinancialComparisonTable" },
          { id: "cf-02-risk-free-rates-erp--s3", order: 3, title: "Country Risk Premiums", widget: "FormulaBreakdownCard" },
          { id: "cf-02-risk-free-rates-erp--s4", order: 4, title: "Building Expected Equity Return", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-02-risk-free-rates-erp--exam",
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
        expectedWidgets: ["Slide Viewer", "Financial Table", "Formula Card", "Valuation Calculator"],
        steps: [
          { id: "cf-03-regression-bottom-up-betas--s1", order: 1, title: "Reading a Market Regression Beta", widget: "SlideDeckViewer" },
          { id: "cf-03-regression-bottom-up-betas--s2", order: 2, title: "Why Regression Betas Are Noisy", widget: "FinancialComparisonTable" },
          { id: "cf-03-regression-bottom-up-betas--s3", order: 3, title: "Unlevering & Relevering Bottom-Up Betas", widget: "FormulaBreakdownCard" },
          { id: "cf-03-regression-bottom-up-betas--s4", order: 4, title: "Operating Leverage & Beta Drivers", widget: "ValuationCalculator" },
        ],
        examStepId: "cf-03-regression-bottom-up-betas--exam",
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
        expectedWidgets: ["Formula Card", "Capital Structure Curve", "Valuation Calculator", "Financial Table"],
        steps: [
          { id: "cf-06-financing-tradeoff-optimal-mix--s1", order: 1, title: "Debt Tax Shield vs. Bankruptcy Distress", widget: "FormulaBreakdownCard" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s2", order: 2, title: "Cost of Capital Curve Across Debt Ratios", widget: "CapitalStructureCurveChart" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s3", order: 3, title: "Minimizing WACC to Maximize Firm Value", widget: "ValuationCalculator" },
          { id: "cf-06-financing-tradeoff-optimal-mix--s4", order: 4, title: "Industry & Peer Comparisons", widget: "FinancialComparisonTable" },
        ],
        examStepId: "cf-06-financing-tradeoff-optimal-mix--exam",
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
        expectedWidgets: ["Formula Card", "Financial Table", "Capital Structure Curve"],
        steps: [
          { id: "cf-07-designing-debt-moving-optimal--s1", order: 1, title: "Matching Debt Cash Flows to Asset Cash Flows", widget: "FormulaBreakdownCard" },
          { id: "cf-07-designing-debt-moving-optimal--s2", order: 2, title: "Maturity, Currency & Fixed vs. Floating", widget: "FinancialComparisonTable" },
          { id: "cf-07-designing-debt-moving-optimal--s3", order: 3, title: "Gradual vs. Immediate Leverage Shifts", widget: "CapitalStructureCurveChart" },
        ],
        examStepId: "cf-07-designing-debt-moving-optimal--exam",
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
      },
    ],
  },
  {
    slug: "valuation",
    code: "VAL-301",
    title: "Valuation",
    shortTitle: "Valuation",
    trackId: "valuation-investing",
    tagline:
      "Value any business by turning its story into cash flows, growth and risk, then check the answer against how the market prices its peers.",
    outcome:
      "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and distress, and price a company against its peers with multiples.",
    level: "Core",
    estimatedHours: "4 hrs",
    defaultWidgets: ["Formula Card", "Financial Table", "Statement Bridge"],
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
        expectedWidgets: ["Formula Card", "Statement Bridge", "Slide Viewer"],
        steps: [
          { id: "val-01-intrinsic-value-narrative-numbers--s1", order: 1, title: "Three Approaches to Valuation", widget: "FormulaBreakdownCard" },
          { id: "val-01-intrinsic-value-narrative-numbers--s2", order: 2, title: "Turning a Business Story Into Drivers", widget: "FinancialStatementBridge" },
          { id: "val-01-intrinsic-value-narrative-numbers--s3", order: 3, title: "Possible, Plausible & Probable Checks", widget: "SlideDeckViewer" },
        ],
        examStepId: "val-01-intrinsic-value-narrative-numbers--exam",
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
        expectedWidgets: ["Formula Card", "Cash Flow Timeline", "Valuation Calculator", "Sensitivity Matrix"],
        steps: [
          { id: "val-04-fundamental-growth-terminal-value--s1", order: 1, title: "Growth = Reinvestment Rate x ROIC", widget: "FormulaBreakdownCard" },
          { id: "val-04-fundamental-growth-terminal-value--s2", order: 2, title: "Compounding Growth Over the Forecast Window", widget: "CashFlowTimelineChart" },
          { id: "val-04-fundamental-growth-terminal-value--s3", order: 3, title: "Terminal Value & The Stable-Growth Cap", widget: "ValuationCalculator" },
          { id: "val-04-fundamental-growth-terminal-value--s4", order: 4, title: "DCF Sensitivity to WACC & Terminal Growth", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-04-fundamental-growth-terminal-value--exam",
      },
      {
        id: "val-05-loose-ends-cash-options-distress",
        order: 5,
        title: "Loose Ends: Cash, Debt, Employee Options & Distress",
        kind: "case",
        level: "Advanced",
        duration: "30 min",
        summary:
          "The present value of operating cash flows is not yet the value of a share. Bridge from operating assets to equity by adding cash and cross holdings and subtracting debt, account for employee options, and adjust for the chance that a distressed company does not survive.",
        prompt:
          "Teach me Loose Ends: Cash, Debt, Employee Options & Distress from Valuation: Enterprise Value to Equity Value Bridge, Cash, Cross-Holdings & Debt Market Value, Employee Stock Options Dilution and Distress Truncation & Survival Probability.",
        expectedWidgets: ["Statement Bridge", "Formula Card", "Financial Table"],
        steps: [
          { id: "val-05-loose-ends-cash-options-distress--s1", order: 1, title: "Enterprise Value to Equity Value Bridge", widget: "FinancialStatementBridge" },
          { id: "val-05-loose-ends-cash-options-distress--s2", order: 2, title: "Cash, Cross-Holdings & Debt Market Value", widget: "FormulaBreakdownCard" },
          { id: "val-05-loose-ends-cash-options-distress--s3", order: 3, title: "Employee Stock Options Dilution", widget: "FinancialComparisonTable" },
          { id: "val-05-loose-ends-cash-options-distress--s4", order: 4, title: "Distress Truncation & Survival Probability", widget: "FinancialComparisonTable" },
        ],
        examStepId: "val-05-loose-ends-cash-options-distress--exam",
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
        expectedWidgets: ["Formula Card", "Financial Table", "Sensitivity Matrix"],
        steps: [
          { id: "val-06-relative-valuation-multiples--s1", order: 1, title: "Pricing vs. Intrinsic Valuation", widget: "FormulaBreakdownCard" },
          { id: "val-06-relative-valuation-multiples--s2", order: 2, title: "Consistency & Companion Variables", widget: "FinancialComparisonTable" },
          { id: "val-06-relative-valuation-multiples--s3", order: 3, title: "Deconstructing PE & EV/EBITDA", widget: "FormulaBreakdownCard" },
          { id: "val-06-relative-valuation-multiples--s4", order: 4, title: "Controlling for Growth & Risk", widget: "SensitivityMatrix" },
        ],
        examStepId: "val-06-relative-valuation-multiples--exam",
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
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Financial Table"],
        steps: [
          { id: "val-07-young-cyclical-private-firms--s1", order: 1, title: "Valuing Money-Losing Start-Ups", widget: "CorporateLifeCycleMap" },
          { id: "val-07-young-cyclical-private-firms--s2", order: 2, title: "Normalizing Cyclical & Commodity Earnings", widget: "CashFlowTimelineChart" },
          { id: "val-07-young-cyclical-private-firms--s3", order: 3, title: "Private Business Illiquidity Discounts", widget: "FinancialComparisonTable" },
          { id: "val-07-young-cyclical-private-firms--s4", order: 4, title: "Scenario & Probability Weighting", widget: "FinancialComparisonTable" },
        ],
        examStepId: "val-07-young-cyclical-private-firms--exam",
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
        expectedWidgets: ["Formula Card", "Statement Bridge", "Lecture Video", "Valuation Calculator"],
        steps: [
          { id: "val-08-real-options-synergy-acquisitions--s1", order: 1, title: "Option to Delay, Expand & Abandon", widget: "FormulaBreakdownCard" },
          { id: "val-08-real-options-synergy-acquisitions--s2", order: 2, title: "Valuing Synergy Without Double Counting", widget: "FinancialStatementBridge" },
          { id: "val-08-real-options-synergy-acquisitions--s3", order: 3, title: "Why Acquirers Overpay", widget: "LectureVideoCard" },
          { id: "val-08-real-options-synergy-acquisitions--s4", order: 4, title: "Levers of Value Enhancement", widget: "ValuationCalculator" },
        ],
        examStepId: "val-08-real-options-synergy-acquisitions--exam",
      },
    ],
  },
  {
    slug: "investment-philosophies",
    code: "INV-401",
    title: "Investment Philosophies",
    shortTitle: "Investment Philosophies",
    trackId: "valuation-investing",
    tagline:
      "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and indexing, against the evidence and its costs, and find the philosophy that fits you.",
    outcome:
      "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs behind it, and choose a philosophy that fits your time horizon and temperament.",
    level: "Core",
    estimatedHours: "3 hrs",
    defaultWidgets: ["Financial Table", "Formula Card", "Cash Flow Timeline"],
    units: [
      {
        id: "inv-01-risk-trading-costs-efficiency",
        order: 1,
        title: "Risk, Trading Costs & Market Efficiency",
        kind: "concept",
        level: "Introductory",
        duration: "30 min",
        summary:
          "An investment philosophy is a set of beliefs about how markets work and where investors go wrong. Learn what separates a philosophy from a strategy, how trading costs and taxes eat into returns, what it means for a market to be efficient, and why most active funds still trail the index.",
        prompt:
          "Teach me Risk, Trading Costs & Market Efficiency from Investment Philosophies: What Is an Investment Philosophy, Bid-Ask Spreads, Price Impact & Taxes, Weak, Semi-Strong & Strong Efficiency and Why Most Active Funds Trail Benchmarks.",
        expectedWidgets: ["Formula Card", "Financial Table"],
        steps: [
          { id: "inv-01-risk-trading-costs-efficiency--s1", order: 1, title: "What Is an Investment Philosophy", widget: "FormulaBreakdownCard" },
          { id: "inv-01-risk-trading-costs-efficiency--s2", order: 2, title: "Bid-Ask Spreads, Price Impact & Taxes", widget: "FormulaBreakdownCard" },
          { id: "inv-01-risk-trading-costs-efficiency--s3", order: 3, title: "Weak, Semi-Strong & Strong Efficiency", widget: "FinancialComparisonTable" },
          { id: "inv-01-risk-trading-costs-efficiency--s4", order: 4, title: "Why Most Active Funds Trail Benchmarks", widget: "FinancialComparisonTable" },
        ],
        examStepId: "inv-01-risk-trading-costs-efficiency--exam",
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
        expectedWidgets: ["Formula Card", "Cash Flow Timeline", "Slide Viewer", "Concept Quiz"],
        steps: [
          { id: "inv-02-momentum-technical-analysis--s1", order: 1, title: "Investor Psychology & Crowd Behavior", widget: "FormulaBreakdownCard" },
          { id: "inv-02-momentum-technical-analysis--s2", order: 2, title: "Short-Term Reversals vs. Intermediate Momentum", widget: "CashFlowTimelineChart" },
          { id: "inv-02-momentum-technical-analysis--s3", order: 3, title: "Price Patterns & Volume Evidence", widget: "SlideDeckViewer" },
          { id: "inv-02-momentum-technical-analysis--s4", order: 4, title: "Trading Cost Drag on Momentum", widget: "ConceptQuizCard" },
        ],
        examStepId: "inv-02-momentum-technical-analysis--exam",
      },
      {
        id: "inv-03-value-investing-contrarian-activist",
        order: 3,
        title: "Value Investing: Screeners, Contrarians & Activists",
        kind: "case",
        level: "Core",
        duration: "30 min",
        summary:
          "Value investors hunt for bargains in different ways. Screen for low PE, low price to book and high dividends, guard against value traps with a margin of safety, weigh the evidence on buying the biggest losers, and see how activist investors try to create value by changing how companies are run.",
        prompt:
          "Teach me Value Investing: Screeners, Contrarians & Activists from Investment Philosophies: Passive Low-Multiple Screening, Margin of Safety & Value Traps, Contrarian Bets on Distressed Winners and Activist Value Creation.",
        expectedWidgets: ["Financial Table", "Formula Card", "Lecture Video"],
        steps: [
          { id: "inv-03-value-investing-contrarian-activist--s1", order: 1, title: "Passive Low-Multiple Screening", widget: "FinancialComparisonTable" },
          { id: "inv-03-value-investing-contrarian-activist--s2", order: 2, title: "Margin of Safety & Value Traps", widget: "FormulaBreakdownCard" },
          { id: "inv-03-value-investing-contrarian-activist--s3", order: 3, title: "Contrarian Bets on Distressed Winners", widget: "FinancialComparisonTable" },
          { id: "inv-03-value-investing-contrarian-activist--s4", order: 4, title: "Activist Value Creation", widget: "LectureVideoCard" },
        ],
        examStepId: "inv-03-value-investing-contrarian-activist--exam",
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
        expectedWidgets: ["Cash Flow Timeline", "Financial Table", "Formula Card", "Sensitivity Matrix"],
        steps: [
          { id: "inv-04-growth-investing-ipos-garp--s1", order: 1, title: "Small-Cap & Young-Growth Payoffs", widget: "CashFlowTimelineChart" },
          { id: "inv-04-growth-investing-ipos-garp--s2", order: 2, title: "IPO Pop vs. Long-Run Returns", widget: "FinancialComparisonTable" },
          { id: "inv-04-growth-investing-ipos-garp--s3", order: 3, title: "GARP & PEG Ratio Discipline", widget: "FormulaBreakdownCard" },
          { id: "inv-04-growth-investing-ipos-garp--s4", order: 4, title: "Growth Trap Sensitivity", widget: "SensitivityMatrix" },
        ],
        examStepId: "inv-04-growth-investing-ipos-garp--exam",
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
        expectedWidgets: ["Cash Flow Timeline", "Financial Table", "Concept Quiz"],
        steps: [
          { id: "inv-06-market-timing-indexing-alternatives--s1", order: 1, title: "Why Market Timing Rarely Beats Buy-and-Hold", widget: "CashFlowTimelineChart" },
          { id: "inv-06-market-timing-indexing-alternatives--s2", order: 2, title: "Low-Cost Indexing Power", widget: "FinancialComparisonTable" },
          { id: "inv-06-market-timing-indexing-alternatives--s3", order: 3, title: "Matching Philosophy to Your Personality", widget: "FinancialComparisonTable" },
          { id: "inv-06-market-timing-indexing-alternatives--s4", order: 4, title: "Building Your Personal Playbook", widget: "ConceptQuizCard" },
        ],
        examStepId: "inv-06-market-timing-indexing-alternatives--exam",
      },
    ],
  },
  {
    slug: "corporate-life-cycle",
    code: "CLC-501",
    title: "The Corporate Life Cycle",
    shortTitle: "Life Cycle",
    trackId: "valuation-investing",
    tagline:
      "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and the investors it attracts all change as it ages.",
    outcome:
      "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation and story fit that stage, drawing on all six earlier classes.",
    level: "Advanced",
    estimatedHours: "2 hrs",
    defaultWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Financial Table"],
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
        expectedWidgets: ["Formula Card", "Financial Table", "Cash Flow Timeline", "Slide Viewer"],
        steps: [
          { id: "clc-02-startups-young-growth-firms--s1", order: 1, title: "Story Over Spreadsheets", widget: "FormulaBreakdownCard" },
          { id: "clc-02-startups-young-growth-firms--s2", order: 2, title: "Survival Risk & Venture Financing", widget: "FinancialComparisonTable" },
          { id: "clc-02-startups-young-growth-firms--s3", order: 3, title: "High Growth With Negative Cash Flow", widget: "CashFlowTimelineChart" },
          { id: "clc-02-startups-young-growth-firms--s4", order: 4, title: "Reading Early-Stage Slides", widget: "SlideDeckViewer" },
        ],
        examStepId: "clc-02-startups-young-growth-firms--exam",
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
        expectedWidgets: ["Life Cycle Map", "Cash Flow Timeline", "Formula Card", "Concept Quiz"],
        steps: [
          { id: "clc-05-decline-aging-gracefully-capstone--s1", order: 1, title: "Recognizing Structural Decline", widget: "CorporateLifeCycleMap" },
          { id: "clc-05-decline-aging-gracefully-capstone--s2", order: 2, title: "Shrinking Gracefully & Divesting", widget: "CashFlowTimelineChart" },
          { id: "clc-05-decline-aging-gracefully-capstone--s3", order: 3, title: "Integrating All 7 Classes Into One Decision", widget: "FormulaBreakdownCard" },
          { id: "clc-05-decline-aging-gracefully-capstone--s4", order: 4, title: "Capstone Synthesis Check", widget: "ConceptQuizCard" },
        ],
        examStepId: "clc-05-decline-aging-gracefully-capstone--exam",
      },
    ],
  },
