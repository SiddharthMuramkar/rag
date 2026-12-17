import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  createRagProcessor,
  damodaranCatalog,
  RagSurface,
  WidgetFrame,
  type RagProcessor,
} from "@/lib/a2ui/catalog";
import {
  CUSTOM_CATALOG_ID,
  PROTOCOL_VERSION,
  type ActionEnvelope,
  type WidgetName,
} from "@/lib/a2ui/schemas";

const SURFACE_ID = "test-surface";

/** The full 14-widget surface renders slowly under jsdom, so waits are longer than the default 1s. */
const RENDER_TIMEOUT = { timeout: 5000 };

type Payload = Parameters<RagProcessor["processMessages"]>[0];

/** One literal-valued sample per custom widget. Every prop matches its schema. */
const WIDGET_SAMPLES: Record<WidgetName, Record<string, unknown>> = {
  SourceCitationCard: {
    chunkId: "slide-7",
    sourceKind: "slide",
    module: "accounting",
    moduleLabel: "Accounting 101",
    docType: "slide",
    title: "Balance sheet identity",
    heading: "Assets",
    session: "session3",
    sourceUrl: "https://example.com/session3.pdf",
    pageStart: 12,
    pageEnd: 12,
    videoId: "",
    duration: "",
    excerptPreview: "Assets equal liabilities plus equity.",
    usedByAnswer: true,
  },
  SlideDeckViewer: {
    chunkId: "slide-7",
    imagePath: "assets/03-X/slides/a.png",
    assetUrl: "/api/rag/api/assets/03-X/slides/a.png",
    page: 12,
    module: "accounting",
    moduleLabel: "Accounting 101",
    sourceId: "session3.pdf",
    imageDescription: "Balance sheet slide",
    sourceUrl: "https://example.com/session3.pdf",
  },
  LectureVideoCard: {
    chunkId: "tr-1",
    videoId: "abc123",
    title: "Lecture one",
    sourceUrl: "https://example.com/watch?v=abc123",
    duration: "00:45:00",
    channel: "Damodaran",
    module: "valuation-ug-2025",
    moduleLabel: "Valuation UG 2025",
    chunkNo: 1,
    chunkCount: 10,
    courses: ["Valuation UG 2025"],
  },
  ExcerptComparisonPanel: {
    title: "Excerpt comparison",
    items: [
      {
        chunkId: "slide-7",
        sourceKind: "slide",
        label: "Slide 7",
        excerpt: "Assets = Liabilities + Equity",
        sourceUrl: "",
        metaSummary: "Session 3",
      },
    ],
    highlightTerms: ["Assets"],
  },
  ValuationCalculator: {
    preset: "wacc",
    title: "WACC calculator",
    subtitle: "Cost of capital",
    formulaLatex: "WACC = (1-D) k_e + D k_d (1-t)",
    inputs: [
      {
        key: "riskFreeRate",
        label: "Risk-free rate",
        value: 4,
        min: 0,
        max: 10,
        step: 0.1,
        unit: "%",
        description: "Government bond yield",
      },
    ],
    outputs: [
      {
        key: "costOfEquity",
        label: "Cost of equity",
        formulaKey: "costOfEquity",
        unit: "%",
        highlight: true,
      },
    ],
    assumptionsNote: "Course values",
    sourceChunkIds: ["slide-7"],
  },
  SensitivityMatrix: {
    title: "Sensitivity grid",
    subtitle: "Value by WACC and growth",
    rowAxisLabel: "WACC",
    colAxisLabel: "Growth",
    rowValues: [8, 9],
    colValues: [2, 3],
    rowUnit: "%",
    colUnit: "%",
    metricLabel: "Value",
    metricUnit: "$",
    cells: [
      [1, 2],
      [3, 4],
    ],
    baseRowIdx: 0,
    baseColIdx: 0,
    sourceChunkIds: ["slide-7"],
  },
  FinancialComparisonTable: {
    title: "Firm comparison",
    subtitle: "Returns",
    columns: [
      { key: "name", label: "Firm", align: "left", unit: "" },
      { key: "roe", label: "ROE", align: "right", unit: "%" },
    ],
    rows: [{ name: "Alpha", roe: 12 }],
    highlightColumn: "roe",
    footnote: "Illustrative",
    sourceChunkIds: ["slide-7"],
  },
  ConceptQuizCard: {
    question: "What does WACC weight?",
    topicLabel: "WACC",
    difficulty: "applied",
    options: [
      { id: "a", label: "A", text: "Debt and equity" },
      { id: "b", label: "B", text: "Revenue" },
    ],
    correctOptionId: "a",
    explanation: "WACC weights the costs of debt and equity.",
    sourceChunkId: "slide-7",
    sourceUrl: "",
  },
  FormulaBreakdownCard: {
    title: "Accounting identity",
    latex: "A = L + E",
    plainSummary: "Assets equal liabilities plus equity.",
    variables: [
      {
        symbol: "A",
        name: "Assets",
        meaning: "Resources owned",
        unit: "$",
        exampleValue: 100,
      },
    ],
    workedExample: "",
    sourceChunkIds: ["slide-7"],
  },
  CorporateLifeCycleMap: {
    title: "Life cycle stages",
    activeStages: ["mature_growth"],
    focusDimension: "financing",
    stageInsights: [
      {
        stage: "mature_growth",
        headline: "Mature growth",
        detail: "Stable reinvestment",
        keyMetric: "ROIC",
      },
    ],
    sourceChunkIds: ["slide-7"],
  },
  CashFlowTimelineChart: {
    title: "Discounted cash flows",
    subtitle: "Two years, then a terminal value.",
    unit: "$M",
    discountRate: 8,
    terminalGrowth: 1,
    initialOutflow: 0,
    periods: [
      { year: 1, label: "Year 1", cashFlow: 100 },
      { year: 2, label: "Year 2", cashFlow: 106 },
      { year: 2, label: "Terminal value", cashFlow: 106, isTerminal: true },
    ],
    experimentPrompt: "Raise the discount rate.",
    sourceChunkIds: ["slide-7"],
  },
  CapitalStructureCurveChart: {
    title: "Optimal debt ratio",
    subtitle: "",
    firmName: "Illustrative firm",
    currentDebtRatio: 10,
    unleveredValue: 1818.2,
    points: [
      {
        debtRatio: 0,
        wacc: 8.5,
        costOfEquity: 8.5,
        afterTaxCostOfDebt: 3.45,
        firmValue: 1818.2,
        creditRating: "AAA",
      },
      {
        debtRatio: 30,
        wacc: 8.2,
        costOfEquity: 9.95,
        afterTaxCostOfDebt: 4.12,
        firmValue: 1923.1,
        creditRating: "A",
      },
    ],
    experimentPrompt: "Drag the debt ratio.",
    sourceChunkIds: ["slide-7"],
  },
  FinancialStatementBridge: {
    title: "Revenue to FCFF",
    subtitle: "",
    unit: "$M",
    modeLabel: "Revenue to free cash flow to the firm",
    steps: [
      { id: "revenue", label: "Revenue", amount: 1000, kind: "start", explanation: "Sales." },
      { id: "costs", label: "Costs", amount: 800, kind: "subtract", explanation: "Costs." },
      { id: "fcff", label: "FCFF", amount: 200, kind: "total", explanation: "Cash flow." },
    ],
    experimentPrompt: "Click each bar.",
    sourceChunkIds: ["slide-7"],
  },
  LessonAssessmentCard: {
    assessmentId: "val-01-intrinsic-value-narrative-numbers-0123456789ab",
    lessonId: "val-01-intrinsic-value-narrative-numbers",
    title: "DCF Mastery Test",
    passThreshold: 0.75,
    questions: [
      {
        id: "q1",
        kind: "mcq",
        prompt: "Which rate discounts FCFF?",
        topicLabel: "DCF consistency",
        difficulty: "foundational",
        options: [
          { id: "a", label: "A", text: "The cost of capital" },
          { id: "b", label: "B", text: "The cost of equity" },
        ],
        expectedUnit: "",
        hint: "Match the cash flow to the claimholders.",
        remediationStepId: "val-01-intrinsic-value-narrative-numbers--s1",
        sourceChunkId: "slide-7",
      },
    ],
    sourceChunkIds: ["slide-7"],
  },
  ConceptBreakdownMap: {
    title: "What drives the cost of capital",
    centralConcept: "Cost of capital (WACC)",
    plainEnglishAnalogy:
      "Think of WACC like the average interest rate on a coffee shop funded by both your savings and a bank loan.",
    nodes: [
      { id: "equity", label: "Cost of equity", role: "input", plainExplanation: "What your own savings must earn to be worth the risk.", formulaSnippet: "Rf + β × ERP" },
      { id: "debt", label: "After-tax cost of debt", role: "input", plainExplanation: "The bank's rate, less the tax the interest saves.", formulaSnippet: "Kd × (1 − t)" },
      { id: "weights", label: "Market-value weights", role: "driver", plainExplanation: "How much of the shop each source funds." },
      { id: "wacc", label: "WACC", role: "output", plainExplanation: "The blended rate every project must beat." },
      { id: "book", label: "Book-value weights", role: "pitfall", plainExplanation: "Accounting values misstate today's mix." },
    ],
    edges: [
      { from: "equity", to: "wacc", relationship: "weighted by E/(D+E)" },
      { from: "debt", to: "wacc", relationship: "weighted by D/(D+E)" },
      { from: "weights", to: "wacc", relationship: "sets the blend" },
      { from: "book", to: "weights", relationship: "distorts" },
    ],
    tryThisPrompt: "Click the pitfall card and see which arrow it bends.",
    sourceChunkId: "slide-7",
  },
  DistributionChart: {
    title: "Annual stock returns",
    subtitle: "A 10% mean with a 20% standard deviation",
    preset: "fat_tails",
    mean: 10,
    stdDev: 20,
    skewness: 0.5,
    unit: "%",
    highlightLabel: "A crash year",
    assumptionsNote: "Illustrative figures, not taken from the excerpts.",
    sourceChunkId: "slide-7",
  },
  CompoundGrowthVisualizer: {
    title: "$100 compounding at 8%",
    subtitle: "Twenty years of growth",
    mode: "future_value",
    principal: 100,
    annualRatePct: 8,
    years: 20,
    currency: "$",
    assumptionsNote: "Illustrative figures, not taken from the excerpts.",
    sourceChunkId: "slide-7",
  },
  FinancialStatementViewer: {
    companyName: "The Coca-Cola Company",
    filingBadge: "2019 Annual Filing (FY17–FY19)",
    isIllustrative: false,
    unitLabel: "$ in millions",
    mode: "spot_item",
    prompt: "Click Total Assets for 2019.",
    targetRowKey: "total_assets",
    statements: [
      {
        id: "balance_sheet",
        label: "Balance Sheet",
        periods: ["2018", "2019"],
        rows: [
          { key: "cash", label: "Cash", values: [9077, 6480], role: "line" },
          { key: "total_assets", label: "Total Assets", values: [83216, 86381], role: "total" },
          { key: "total_liabilities_and_equity", label: "Total Liabilities & Equity", values: [83216, 86381], role: "total" },
        ],
      },
    ],
    sourceChunkIds: ["slide-7"],
  },
  ClassifySortActivity: {
    title: "Sort Income Statement vs. Balance Sheet",
    prompt: "Place each item into the statement where it belongs.",
    buckets: [
      { id: "income", label: "Income Statement" },
      { id: "balance", label: "Balance Sheet" },
    ],
    items: [
      {
        id: "rev",
        label: "Sales delivered this year",
        correctBucketId: "income",
        explanation: "Sales belong on the Income Statement over the period.",
      },
      {
        id: "cash",
        label: "Cash in the bank on Dec 31",
        correctBucketId: "balance",
        explanation: "Cash balances are a snapshot on the Balance Sheet.",
      },
    ],
    sourceChunkIds: ["slide-7"],
  },
  PredictCheckCard: {
    mode: "predict",
    title: "Quick Check: Profit vs. Cash",
    prompt: "A bakery sells $1,000 of bread on credit today (paid next month). What happens to today's bank cash?",
    options: [
      { id: "a", label: "A", text: "Cash rises by $1,000 today" },
      { id: "b", label: "B", text: "Cash does not change yet ($0)" },
    ],
    correctOptionId: "b",
    revealExplanation: "Cash moves only when payment arrives next month, not when the sale is booked.",
    sourceChunkId: "slide-7",
  },
};

const WIDGET_NAMES = Object.keys(WIDGET_SAMPLES) as WidgetName[];

/** A v1.0 message set: createSurface, the component tree and the data. */
function sampleMessages(): Payload {
  const widgetIds = WIDGET_NAMES.map((name) => `w_${name}`);
  const components = [
    { id: "root", component: "Card", child: "stack" },
    { id: "stack", component: "Column", children: ["title", "go", ...widgetIds] },
    { id: "title", component: "Text", text: "Grounded answer text" },
    {
      id: "go",
      component: "Button",
      child: "go_label",
      variant: "primary",
      action: {
        event: { name: "apply_module_filter", context: { module: "accounting" } },
      },
    },
    { id: "go_label", component: "Text", text: "Go to Accounting" },
    ...WIDGET_NAMES.map((name) => ({
      id: `w_${name}`,
      component: name,
      ...WIDGET_SAMPLES[name],
    })),
  ];
  return [
    {
      version: PROTOCOL_VERSION,
      createSurface: { surfaceId: SURFACE_ID, catalogId: CUSTOM_CATALOG_ID },
    },
    {
      version: PROTOCOL_VERSION,
      updateComponents: { surfaceId: SURFACE_ID, components },
    },
  ] as unknown as Payload;
}

describe("damodaranCatalog", () => {
  it("keeps the basic components and adds all 20 custom widgets", () => {
    expect(damodaranCatalog.id).toBe(CUSTOM_CATALOG_ID);
    expect(damodaranCatalog.components.has("Text")).toBe(true);
    expect(damodaranCatalog.components.has("Button")).toBe(true);
    for (const name of WIDGET_NAMES) {
      expect(damodaranCatalog.components.has(name)).toBe(true);
    }
    expect(damodaranCatalog.components.size).toBe(18 + WIDGET_NAMES.length);
  });
});

describe("createRagProcessor", () => {
  it("accepts a v1.0 message set with Card, Text and all 20 custom widgets under STRICT", () => {
    const processor = createRagProcessor(() => undefined);
    expect(() => processor.processMessages(sampleMessages())).not.toThrow();
    expect(processor.getSurfaces().has(SURFACE_ID)).toBe(true);
  });

  it("rejects a malformed custom prop while processing", () => {
    const processor = createRagProcessor(() => undefined);
    const bad = sampleMessages() as unknown as {
      updateComponents: { components: Record<string, unknown>[] };
    }[];
    const widget = bad[1].updateComponents.components.find(
      (component) => component.id === "w_SourceCitationCard",
    );
    if (widget) widget.sourceKind = "video";
    expect(() => processor.processMessages(bad as unknown as Payload)).toThrow();
  });

  it("forwards a Button click as a v1.0 action envelope", async () => {
    const onAction = vi.fn<(envelope: ActionEnvelope) => void>();
    const processor = createRagProcessor(onAction);
    processor.processMessages(sampleMessages());

    const { container } = render(
      <RagSurface processor={processor} surfaceId={SURFACE_ID} />,
    );
    await screen.findByText("Go to Accounting", undefined, RENDER_TIMEOUT);
    // The basic Button handles clicks on its <button>, so the test clicks that element.
    const button = await waitFor(() => {
      const found = container.querySelector("button");
      if (!found) throw new Error("Button not rendered yet");
      return found;
    }, RENDER_TIMEOUT);
    fireEvent.click(button);

    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    const envelope = onAction.mock.calls[0][0];
    expect(envelope.version).toBe(PROTOCOL_VERSION);
    expect(envelope.action.name).toBe("apply_module_filter");
    expect(envelope.action.surfaceId).toBe(SURFACE_ID);
    expect(envelope.action.sourceComponentId).toBe("go");
    expect(envelope.action.context).toEqual({ module: "accounting" });
    expect(typeof envelope.action.timestamp).toBe("string");
  });
});

describe("RagSurface", () => {
  it("renders the Text and a custom widget title from the surface", async () => {
    const processor = createRagProcessor(() => undefined);
    processor.processMessages(sampleMessages());

    render(<RagSurface processor={processor} surfaceId={SURFACE_ID} />);

    // Markdown text is rendered asynchronously and can replace its node, so
    // the presence check runs inside waitFor rather than on a stale node.
    await waitFor(() => {
      expect(screen.getByText("Grounded answer text")).toBeInTheDocument();
      expect(screen.getByText("Accounting identity")).toBeInTheDocument();
    }, RENDER_TIMEOUT);
  });

  it("renders nothing for a surface that does not exist", () => {
    const processor = createRagProcessor(() => undefined);
    const { container } = render(
      <RagSurface processor={processor} surfaceId="missing" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("WidgetFrame", () => {
  it("shows the error card for an invalid prop and does not throw", () => {
    const badProps = { ...WIDGET_SAMPLES.SourceCitationCard, sourceKind: "video" };
    expect(() =>
      render(
        <WidgetFrame
          name="SourceCitationCard"
          props={badProps}
          componentId="w_bad"
        />,
      ),
    ).not.toThrow();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This visual couldn't load — try refreshing.",
    );
  });
});
