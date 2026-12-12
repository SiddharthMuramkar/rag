import {
  BFF_ASSET_PREFIX,
  CUSTOM_CATALOG_ID,
  PROTOCOL_VERSION,
  WIDGET_NAMES,
  WIDGETS_SURFACE_ID,
  type WidgetName,
} from "../../src/lib/a2ui/schemas";

export interface A2uiCreateSurfaceMessage {
  version: typeof PROTOCOL_VERSION;
  createSurface: {
    surfaceId: string;
    catalogId: typeof CUSTOM_CATALOG_ID;
  };
}

export interface A2uiUpdateComponentsMessage {
  version: typeof PROTOCOL_VERSION;
  updateComponents: {
    surfaceId: string;
    components: Array<Record<string, unknown>>;
  };
}

export type A2uiFixtureMessage = A2uiCreateSurfaceMessage | A2uiUpdateComponentsMessage;

export interface WidgetA2uiFixture {
  name: WidgetName;
  componentId: string;
  props: Record<string, unknown>;
  messages: [A2uiCreateSurfaceMessage, A2uiUpdateComponentsMessage];
}

/**
 * Deterministic, mobile-stress-tested literal props for ALL 17 canonical `WIDGET_NAMES`.
 * Validated against `ALL_WIDGET_SCHEMAS` and `createRagProcessor` (`STRICT_VALIDATION`)
 * in `web/src/test/all-17-widgets-fixture.test.ts`.
 */
export const ALL_17_WIDGET_PROPS: Record<WidgetName, Record<string, unknown>> = {
  SourceCitationCard: {
    chunkId: "acc-slide-01",
    sourceKind: "slide",
    module: "accounting",
    moduleLabel: "Accounting",
    docType: "slide",
    title: "The Three Financial Statements and How They Interlock",
    heading: "Accrual Earnings vs. Cash Flow",
    session: "Session 1",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/packet1a.pdf",
    pageStart: 4,
    pageEnd: 5,
    videoId: "",
    duration: "",
    excerptPreview:
      "Accountants act as historians who record what a firm owns, what it owes, and what it earned over the period under consistent accrual rules. Analysts then translate those historical records into forward cash flows to estimate intrinsic business value across time.",
    usedByAnswer: true,
  },

  SlideDeckViewer: {
    chunkId: "acc-slide-02",
    imagePath: "assets/01-accounting/slides/slide-04.png",
    assetUrl: `${BFF_ASSET_PREFIX}01-accounting/slides/slide-04.png`,
    page: 4,
    module: "accounting",
    moduleLabel: "Accounting",
    sourceId: "accounting-session-01.pdf",
    imageDescription: "Balance Sheet, Income Statement, and Cash Flow linkage diagram.",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/packet1a.pdf",
    slides: [
      {
        imagePath: "assets/01-accounting/slides/slide-04.png",
        assetUrl: `${BFF_ASSET_PREFIX}01-accounting/slides/slide-04.png`,
        page: 4,
        caption: "The three statements connect net income to ending cash balance.",
      },
      {
        imagePath: "assets/01-accounting/slides/slide-05.png",
        assetUrl: `${BFF_ASSET_PREFIX}01-accounting/slides/slide-05.png`,
        page: 5,
        caption: "Accrual revenue recognition compared against cash collections.",
      },
    ],
  },

  LectureVideoCard: {
    chunkId: "val-tr-01",
    videoId: "znmQ7oFDaMg",
    title: "Session 1: Introduction to Valuation — Narrative and Numbers",
    sourceUrl: "https://www.youtube.com/watch?v=znmQ7oFDaMg&t=125",
    duration: "42:18",
    channel: "Aswath Damodaran",
    module: "valuation",
    moduleLabel: "Valuation",
    chunkNo: 1,
    chunkCount: 12,
    courses: ["Valuation"],
  },

  ExcerptComparisonPanel: {
    title: "Accrual Earnings vs. Cash Flow View",
    items: [
      {
        chunkId: "acc-slide-03",
        sourceKind: "slide",
        label: "Accrual Accounting",
        excerpt:
          "Under accrual accounting, revenue is recognized when the service is delivered and expenses are matched to the same period regardless of cash timing.",
        sourceUrl: "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/packet1a.pdf",
        metaSummary: "Accounting · Slide 7",
      },
      {
        chunkId: "acc-tr-04",
        sourceKind: "transcript",
        label: "Cash Accounting",
        excerpt:
          "Cash accounting records inflows only when cash enters the bank and outflows when cash leaves, making multi-year upfront contracts look lumpy.",
        sourceUrl: "https://www.youtube.com/watch?v=znmQ7oFDaMg",
        metaSummary: "Accounting · Lecture transcript",
      },
    ],
    highlightTerms: ["accrual", "cash", "revenue"],
  },

  ValuationCalculator: {
    preset: "wacc",
    title: "Cost of Capital (WACC) Lab",
    subtitle: "Adjust capital weights and rates to see how the hurdle rate shifts.",
    formulaLatex: "WACC = \\frac{E}{D+E} k_e + \\frac{D}{D+E} k_d (1 - t)",
    inputs: [
      {
        key: "riskFreeRate",
        label: "Risk-free rate",
        value: 4.2,
        min: -1,
        max: 12,
        step: 0.1,
        unit: "%",
        description: "10-year Treasury yield.",
      },
      {
        key: "beta",
        label: "Equity beta",
        value: 1.15,
        min: 0.2,
        max: 2.5,
        step: 0.05,
        unit: "x",
        description: "Systematic risk relative to the market.",
      },
      {
        key: "equityRiskPremium",
        label: "Equity risk premium",
        value: 4.5,
        min: 2,
        max: 10,
        step: 0.1,
        unit: "%",
        description: "Implied market equity risk premium.",
      },
      {
        key: "preTaxCostOfDebt",
        label: "Pre-tax cost of debt",
        value: 5.8,
        min: 1,
        max: 15,
        step: 0.1,
        unit: "%",
        description: "Risk-free rate plus default spread.",
      },
      {
        key: "taxRate",
        label: "Marginal tax rate",
        value: 25,
        min: 0,
        max: 50,
        step: 1,
        unit: "%",
        description: "Tax shield rate on interest expense.",
      },
      {
        key: "debtRatio",
        label: "Debt ratio D/(D+E)",
        value: 25,
        min: 0,
        max: 90,
        step: 5,
        unit: "%",
        description: "Market-value debt share of total capital.",
      },
    ],
    outputs: [
      {
        key: "costOfEquity",
        label: "Cost of Equity",
        formulaKey: "costOfEquity",
        unit: "%",
        highlight: false,
      },
      {
        key: "afterTaxCostOfDebt",
        label: "After-Tax Debt Cost",
        formulaKey: "afterTaxCostOfDebt",
        unit: "%",
        highlight: false,
      },
      {
        key: "wacc",
        label: "WACC",
        formulaKey: "wacc",
        unit: "%",
        highlight: true,
      },
    ],
    assumptionsNote: "Market-value weights with marginal tax shield applied.",
    sourceChunkIds: ["acc-slide-01"],
  },

  SensitivityMatrix: {
    title: "Enterprise Value Sensitivity Grid",
    subtitle: "Intrinsic value ($M) across WACC and terminal growth assumptions.",
    rowAxisLabel: "WACC",
    colAxisLabel: "Terminal Growth",
    rowValues: [7.5, 8.0, 8.5, 9.0, 9.5],
    colValues: [1.5, 2.0, 2.5, 3.0, 3.5],
    rowUnit: "%",
    colUnit: "%",
    metricLabel: "Enterprise Value",
    metricUnit: "$M",
    cells: [
      [1680, 1810, 1965, 2150, 2380],
      [1540, 1650, 1780, 1935, 2120],
      [1420, 1515, 1625, 1755, 1910],
      [1315, 1398, 1492, 1602, 1732],
      [1224, 1296, 1378, 1472, 1582],
    ],
    baseRowIdx: 2,
    baseColIdx: 2,
    sourceChunkIds: ["acc-slide-01"],
  },

  FinancialComparisonTable: {
    title: "Accrual vs. Cash Treatment Across Transactions",
    subtitle: "Side-by-side comparison of how income and cash diverge.",
    columns: [
      { key: "transaction", label: "Transaction", align: "left", unit: "" },
      { key: "accrual", label: "Accrual Income", align: "right", unit: "$M" },
      { key: "cash", label: "Cash Collected", align: "right", unit: "$M" },
      { key: "gap", label: "Difference", align: "right", unit: "$M" },
    ],
    rows: [
      { transaction: "3-year contract paid half upfront", accrual: 50, cash: 75, gap: -25 },
      { transaction: "December credit sale paid in January", accrual: 40, cash: 0, gap: 40 },
      { transaction: "Equipment depreciation (non-cash)", accrual: -15, cash: 0, gap: -15 },
    ],
    highlightColumn: "accrual",
    footnote: "All figures in millions of dollars.",
    sourceChunkIds: ["acc-slide-01"],
  },

  ConceptQuizCard: {
    question: "Which cash flow stream matches the weighted average cost of capital (WACC)?",
    topicLabel: "Valuation Consistency",
    difficulty: "applied",
    options: [
      { id: "a", label: "A", text: "Free Cash Flow to the Firm (FCFF) before debt payments" },
      { id: "b", label: "B", text: "Free Cash Flow to Equity (FCFE) after debt repayments" },
      { id: "c", label: "C", text: "Net Income after dividends and share buybacks" },
      { id: "d", label: "D", text: "Operating Revenue before taxes and reinvestment" },
    ],
    correctOptionId: "a",
    explanation:
      "FCFF belongs to all capital providers (both debt and equity holders), so discounting it at WACC yields operating firm value consistently.",
    sourceChunkId: "acc-slide-01",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/packet1a.pdf",
  },

  FormulaBreakdownCard: {
    title: "Free Cash Flow to the Firm (FCFF)",
    latex: "FCFF = EBIT(1 - t) - (\\text{CapEx} - \\text{Depreciation}) - \\Delta \\text{NonCashWC}",
    plainSummary:
      "Start with after-tax operating profit and subtract net capital expenditures and working capital reinvestment.",
    variables: [
      {
        symbol: "EBIT(1-t)",
        name: "After-Tax Operating Income",
        meaning: "Operating earnings available to all capital providers after taxes.",
        unit: "$M",
        exampleValue: 180,
      },
      {
        symbol: "CapEx - D&A",
        name: "Net Capital Expenditures",
        meaning: "Long-term investment in productive capacity net of depreciation.",
        unit: "$M",
        exampleValue: 45,
      },
      {
        symbol: "\\Delta WC",
        name: "Change in Non-Cash Working Capital",
        meaning: "Cash tied up in inventory and receivables minus payables.",
        unit: "$M",
        exampleValue: 15,
      },
    ],
    workedExample: "$180M - $45M - $15M = $120M available to debt and equity holders.",
    sourceChunkIds: ["acc-slide-01"],
  },

  CorporateLifeCycleMap: {
    title: "Financing Priorities Across the Corporate Life Cycle",
    activeStages: ["young_growth", "mature_growth"],
    focusDimension: "financing",
    stageInsights: [
      {
        stage: "startup",
        headline: "Start-Up",
        detail: "Negative operating cash flows require owner equity and venture funding.",
        keyMetric: "Cash burn runway",
      },
      {
        stage: "young_growth",
        headline: "Young Growth",
        detail: "Rapid revenue expansion with high reinvestment needs favors equity capital.",
        keyMetric: "Revenue growth & equity funding",
      },
      {
        stage: "high_growth",
        headline: "High Growth",
        detail: "Operating margins turn positive while reinvestment remains high.",
        keyMetric: "Reinvestment rate",
      },
      {
        stage: "mature_growth",
        headline: "Mature Growth",
        detail: "Predictable operating cash flows support investment-grade debt capacity.",
        keyMetric: "Interest coverage & WACC",
      },
      {
        stage: "mature_stable",
        headline: "Mature Stable",
        detail: "Cash flows exceed reinvestment needs; debt shields and buybacks dominate.",
        keyMetric: "Free cash flow yield",
      },
      {
        stage: "decline",
        headline: "Decline",
        detail: "Shrinking revenues call for divestitures and retiring debt cleanly.",
        keyMetric: "Liquidation value",
      },
    ],
    sourceChunkIds: ["acc-slide-01"],
  },

  CashFlowTimelineChart: {
    title: "Five-Year Discounted Cash Flow Timeline",
    subtitle: "Projected FCFF discounted back to present value at WACC.",
    unit: "$M",
    discountRate: 9.0,
    terminalGrowth: 2.5,
    initialOutflow: 0,
    periods: [
      { year: 1, label: "Year 1", cashFlow: 110 },
      { year: 2, label: "Year 2", cashFlow: 124 },
      { year: 3, label: "Year 3", cashFlow: 138 },
      { year: 4, label: "Year 4", cashFlow: 150 },
      { year: 5, label: "Year 5", cashFlow: 162 },
      { year: 5, label: "Terminal Value", cashFlow: 162, isTerminal: true },
    ],
    experimentPrompt: "Raise the discount rate by 2% and observe how Terminal Value responds.",
    sourceChunkIds: ["acc-slide-01"],
  },

  CapitalStructureCurveChart: {
    title: "Optimal Debt Ratio & Cost of Capital Curve",
    subtitle: "Balancing interest tax shields against default risk across leverage levels.",
    firmName: "Acme Industrials",
    currentDebtRatio: 20,
    unleveredValue: 2200,
    points: [
      { debtRatio: 0, wacc: 8.6, costOfEquity: 8.6, afterTaxCostOfDebt: 3.4, firmValue: 2200, creditRating: "AAA" },
      { debtRatio: 10, wacc: 8.35, costOfEquity: 8.95, afterTaxCostOfDebt: 3.55, firmValue: 2295, creditRating: "AA" },
      { debtRatio: 20, wacc: 8.15, costOfEquity: 9.4, afterTaxCostOfDebt: 3.8, firmValue: 2375, creditRating: "A+" },
      { debtRatio: 30, wacc: 7.98, costOfEquity: 9.95, afterTaxCostOfDebt: 4.1, firmValue: 2445, creditRating: "A-" },
      { debtRatio: 40, wacc: 8.22, costOfEquity: 10.85, afterTaxCostOfDebt: 4.9, firmValue: 2350, creditRating: "BBB" },
      { debtRatio: 50, wacc: 8.95, costOfEquity: 12.1, afterTaxCostOfDebt: 6.4, firmValue: 2110, creditRating: "BB" },
    ],
    experimentPrompt: "Move leverage from 30% to 50% and watch the credit rating cliff lift WACC.",
    sourceChunkIds: ["acc-slide-01"],
  },

  FinancialStatementBridge: {
    title: "Net Income to Free Cash Flow Bridge",
    subtitle: "Reconciling accrual profit to actual cash available.",
    unit: "$M",
    modeLabel: "Net Income to Cash Flow",
    steps: [
      { id: "ni", label: "Net Income", amount: 240, kind: "start", explanation: "Accrual bottom line." },
      { id: "da", label: "Depreciation", amount: 60, kind: "add", explanation: "Add back non-cash expense." },
      { id: "wc", label: "Working Capital", amount: 35, kind: "subtract", explanation: "Cash invested in receivables." },
      { id: "cfo", label: "Operating Cash Flow", amount: 265, kind: "subtotal", explanation: "Cash from operations." },
      { id: "capex", label: "CapEx", amount: 85, kind: "subtract", explanation: "Long-term equipment spend." },
      { id: "fcf", label: "Free Cash Flow", amount: 180, kind: "total", explanation: "Cash available to investors." },
    ],
    experimentPrompt: "Tap each bar to trace how accrual net income becomes cash flow.",
    sourceChunkIds: ["acc-slide-01"],
  },

  LessonAssessmentCard: {
    assessmentId: "acc-01-financial-statements-overview-e2e-fixture",
    lessonId: "acc-01-financial-statements-overview",
    title: "Financial Statements Mastery Test",
    passThreshold: 0.75,
    questions: [
      {
        id: "q1",
        kind: "mcq",
        prompt: "Which statement captures what a company owns and owes at a single point in time?",
        topicLabel: "Core Statements",
        difficulty: "foundational",
        options: [
          { id: "a", label: "A", text: "The Balance Sheet" },
          { id: "b", label: "B", text: "The Income Statement" },
          { id: "c", label: "C", text: "The Statement of Cash Flows" },
        ],
        expectedUnit: "",
        hint: "Think of a snapshot rather than a period flow.",
        remediationStepId: "acc-01-financial-statements-overview--s2",
        sourceChunkId: "acc-slide-01",
      },
      {
        id: "q2",
        kind: "numeric",
        prompt: "A firm collects $75M upfront on a 3-year $150M contract. How much revenue ($M) does accrual accounting recognize in Year 1?",
        topicLabel: "Accrual vs. Cash",
        difficulty: "applied",
        options: [],
        expectedUnit: "$M",
        hint: "Spread total contract revenue evenly across the 3 service years.",
        remediationStepId: "acc-01-financial-statements-overview--s3",
        sourceChunkId: "acc-slide-01",
      },
    ],
    sourceChunkIds: ["acc-slide-01"],
  },

  ConceptBreakdownMap: {
    title: "How the Financial Statements Interlock",
    centralConcept: "The Three Financial Statements",
    plainEnglishAnalogy:
      "Think of a business like a household: the Income Statement is your annual paycheck and bills, the Cash Flow Statement is your bank account ledger, and the Balance Sheet is your net worth snapshot.",
    nodes: [
      {
        id: "transactions",
        label: "Past Transactions",
        role: "input",
        plainExplanation: "Recorded sales, costs, investments, and financings.",
      },
      {
        id: "accrual",
        label: "Accrual Rules",
        role: "driver",
        plainExplanation: "Matches revenues and expenses to the period earned.",
        formulaSnippet: "\\text{Net Income} = \\text{Rev} - \\text{Exp}",
      },
      {
        id: "statements",
        label: "Three Linked Statements",
        role: "output",
        plainExplanation: "Income statement, balance sheet, and cash flow statement.",
      },
      {
        id: "pitfall",
        label: "Confusing Profit with Cash",
        role: "pitfall",
        plainExplanation: "A profitable business can still run short of cash when receivables spike.",
      },
    ],
    edges: [
      { from: "transactions", to: "accrual", relationship: "recorded under" },
      { from: "accrual", to: "statements", relationship: "produces" },
      { from: "pitfall", to: "statements", relationship: "misreads" },
    ],
    tryThisPrompt: "Tap the pitfall card to see why accrual earnings and cash diverge.",
    sourceChunkId: "acc-slide-01",
  },

  DistributionChart: {
    title: "Annual Equity Return Distribution",
    subtitle: "Expected return with realistic skewness and fat tail risk.",
    preset: "skewed_right",
    mean: 10,
    stdDev: 18,
    skewness: 0.6,
    unit: "%",
    highlightLabel: "Severe drawdown tail",
    assumptionsNote: "Illustrative return distribution for visual exploration.",
    sourceChunkId: "acc-slide-01",
  },

  CompoundGrowthVisualizer: {
    title: "Compounding at 8% vs. 11% Over 30 Years",
    subtitle: "Compare how a 3% annual rate gap compounds over decades.",
    mode: "compare_rates",
    principal: 1000,
    annualRatePct: 8,
    years: 30,
    compareRatePct: 11,
    currency: "$",
    assumptionsNote: "Annual compounding with reinvested returns.",
    sourceChunkId: "acc-slide-01",
  },
};

export function createWidgetA2uiMessages(
  name: WidgetName,
  props: Record<string, unknown>,
): [A2uiCreateSurfaceMessage, A2uiUpdateComponentsMessage] {
  const componentId = `e2e_widget_${name}`;
  return [
    {
      version: PROTOCOL_VERSION,
      createSurface: {
        surfaceId: WIDGETS_SURFACE_ID,
        catalogId: CUSTOM_CATALOG_ID,
      },
    },
    {
      version: PROTOCOL_VERSION,
      updateComponents: {
        surfaceId: WIDGETS_SURFACE_ID,
        components: [
          {
            id: "root",
            component: "Column",
            children: [componentId],
          },
          {
            id: componentId,
            component: name,
            ...props,
          },
        ],
      },
    },
  ];
}

export const ALL_17_WIDGET_FIXTURES: readonly WidgetA2uiFixture[] = WIDGET_NAMES.map((name) => {
  const props = ALL_17_WIDGET_PROPS[name];
  return {
    name,
    componentId: `e2e_widget_${name}`,
    props,
    messages: createWidgetA2uiMessages(name, props),
  };
});

/**
 * Formats a deterministic FastAPI SSE lesson-turn stream containing a single validated A2UI widget
 * so Playwright E2E can stream every widget into the real `RagWorkspace` -> `WidgetStagePane`.
 */
export function buildWidgetTurnSseBody(
  fixture: WidgetA2uiFixture,
  options: { lessonId?: string; stepId?: string } = {},
): string {
  const lessonId = options.lessonId ?? "acc-01-financial-statements-overview";
  const stepId = options.stepId ?? `${lessonId}--s1`;
  const stepStatuses = {
    [`${lessonId}--s1`]: "active",
    [`${lessonId}--s2`]: "locked",
    [`${lessonId}--s3`]: "locked",
    [`${lessonId}--s4`]: "locked",
  } as const;

  const frames: Array<{ event: string; data: unknown }> = [
    { event: "phase", data: { phase: "composing_ui" } },
    {
      event: "lesson_state",
      data: {
        lesson_id: lessonId,
        active_step_id: stepId,
        lesson_status: "in_progress",
        step_statuses: stepStatuses,
        can_advance: true,
        exam_unlocked: false,
        next_step_id: `${lessonId}--s2`,
        guided_experiment: `Explore ${fixture.name} on mobile WebKit.`,
        key_takeaway: `Verified ${fixture.name} layout fit.`,
        state: {
          schema_version: 1,
          learner_id: "offline-learner",
          last_lesson_id: lessonId,
          unlock_all_mode: false,
          lessons: {
            [lessonId]: {
              lesson_id: lessonId,
              status: "in_progress",
              active_step_id: stepId,
              steps: {
                [`${lessonId}--s1`]: { status: "active", interaction_count: 0, visited: true },
                [`${lessonId}--s2`]: { status: "locked", interaction_count: 0, visited: false },
                [`${lessonId}--s3`]: { status: "locked", interaction_count: 0, visited: false },
                [`${lessonId}--s4`]: { status: "locked", interaction_count: 0, visited: false },
              },
              exam_unlocked: false,
              attempts: 0,
              best_score: 0,
              last_score: null,
              mastered: false,
              remediation_step_ids: [],
              remediation_summary: "",
            },
          },
        },
      },
    },
    {
      event: "answer",
      data: {
        text: `Here is the ${fixture.name} interactive model for your review.`,
        refusal: false,
        model: "offline-deterministic",
        prompt_version: "e2e-fixture",
        used_indices: [],
        usage: {
          input_tokens: 10,
          cached_input_tokens: 0,
          output_tokens: 12,
          reasoning_tokens: 0,
          cost_usd: 0,
        },
        key_takeaway: `Verified ${fixture.name} layout fit.`,
        next_action_hint: "Inspect the visual model on the right.",
        ready_to_advance: true,
        confusion_detected: false,
      },
    },
    {
      event: "a2ui",
      data: {
        surfaceId: WIDGETS_SURFACE_ID,
        messages: fixture.messages,
      },
    },
    { event: "done", data: {} },
  ];

  return frames.map((f) => `event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`).join("");
}
