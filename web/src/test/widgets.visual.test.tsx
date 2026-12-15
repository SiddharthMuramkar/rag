// M6 visual and interaction tests for all 17 widgets (SPEC 6): semantic color tokens, the patient-learner
// anatomy, pure-SVG geometry, slider and click interactions, report_widget_interaction payloads (inside a
// lesson), keyboard and ARIA, and the safe-link and KaTeX invariants. The last section is the V2-M9 audit of
// all 17: contrast in both themes, valid ARIA, and keyboard access.
import { readdirSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  interactionContext,
  LessonWidgetProvider,
  type InteractionReport,
  type LessonWidgetContextValue,
} from "@/components/studio/WidgetInteractionBar";
import {
  CapitalStructureCurveChart,
  CashFlowTimelineChart,
  ClassifySortActivity,
  CompoundGrowthVisualizer,
  ConceptBreakdownMap,
  ConceptQuizCard,
  CorporateLifeCycleMap,
  DistributionChart,
  ExcerptComparisonPanel,
  FinancialComparisonTable,
  FinancialStatementBridge,
  FinancialStatementViewer,
  FormulaBreakdownCard,
  LectureVideoCard,
  LessonAssessmentCard,
  PredictCheckCard,
  SensitivityMatrix,
  SlideDeckViewer,
  SourceCitationCard,
  ValuationCalculator,
} from "@/components/widgets";
import { debtRatioX, ratingAccent } from "@/components/widgets/CapitalStructureCurveChart";
import { columnMath, timelineColumns } from "@/components/widgets/CashFlowTimelineChart";
import {
  linearScale,
  niceTicks,
  paddedDomain,
  scoreAccent,
  smoothPath,
  starPoints,
} from "@/components/widgets/charts";
import { BRIDGE_ACCENT, bridgeAmount } from "@/components/widgets/FinancialStatementBridge";
import { columnMaxima, microBarWidth } from "@/components/widgets/FinancialComparisonTable";
import { collectAnswers, remediationSteps } from "@/components/widgets/LessonAssessmentCard";
import { PRESET_GUIDES, WIDGET_GUIDES } from "@/components/widgets/guides";
import { divergingTone, heatColor } from "@/components/widgets/SensitivityMatrix";
import { STAGE_ACCENT } from "@/components/widgets/CorporateLifeCycleMap";
import { patientHint } from "@/components/widgets/ConceptQuizCard";
import { lowerIsBetter, outputDelta } from "@/components/widgets/ValuationCalculator";
import {
  DeltaBadge,
  deltaTone,
  FIN_ACCENTS,
  signedNumber,
  SourceKindBadge,
} from "@/components/widgets/shared";
import {
  AssessmentResultSchema,
  CALCULATOR_PRESET_NAMES,
  INTERACTION_MAX_ENTRIES,
  INTERACTION_TEXT_MAX_CHARS,
  LIFECYCLE_STAGES,
  REPORT_SUMMARY_MAX_CHARS,
  WIDGET_NAMES,
  WidgetInteractionEventSchema,
  type AssessmentResult,
  type CapitalStructureCurveChartProps,
  type CashFlowTimelineChartProps,
  type ClassifySortActivityProps,
  type CompoundGrowthVisualizerProps,
  type ConceptBreakdownMapProps,
  type ConceptQuizCardProps,
  type CorporateLifeCycleMapProps,
  type DistributionChartProps,
  type ExcerptComparisonPanelProps,
  type FinancialComparisonTableProps,
  type FinancialStatementBridgeProps,
  type FinancialStatementViewerProps,
  type FormulaBreakdownCardProps,
  type InteractionType,
  type LectureVideoCardProps,
  type LessonAssessmentCardProps,
  type PredictCheckCardProps,
  type SensitivityMatrixProps,
  type SlideDeckViewerProps,
  type SourceCitationCardProps,
  type ValuationCalculatorProps,
  type WidgetName,
} from "@/lib/a2ui/schemas";
import { computeCashFlowTimeline, computeStatementBridge } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";

// ---------------------------------------------------------------------------
// Samples
// ---------------------------------------------------------------------------

const LESSON = { lessonId: "val-01-intrinsic-value-narrative-numbers", stepId: "dcf-wacc-step-1" };

const timelineProps: CashFlowTimelineChartProps = {
  title: "Discounting a three-year plan",
  subtitle: "Two forecast years and a terminal value",
  unit: "$m",
  discountRate: 10,
  terminalGrowth: 2,
  initialOutflow: 500,
  periods: [
    { year: 1, label: "Year 1", cashFlow: 100 },
    { year: 2, label: "Year 2", cashFlow: 110 },
    { year: 3, label: "Year 3", cashFlow: 120, isTerminal: true },
  ],
  experimentPrompt: "Push the discount rate to 14% and watch the terminal value shrink.",
  sourceChunkIds: ["chunk-dcf-1"],
};

const curveProps: CapitalStructureCurveChartProps = {
  title: "Finding the optimal debt ratio",
  subtitle: "Cost of capital approach",
  firmName: "Acme",
  currentDebtRatio: 10,
  unleveredValue: 1000,
  points: [
    { debtRatio: 0, wacc: 9.0, costOfEquity: 9.0, afterTaxCostOfDebt: 3.0, firmValue: 1000, creditRating: "AAA" },
    { debtRatio: 10, wacc: 8.6, costOfEquity: 9.3, afterTaxCostOfDebt: 3.2, firmValue: 1046, creditRating: "AA" },
    { debtRatio: 20, wacc: 8.3, costOfEquity: 9.7, afterTaxCostOfDebt: 3.4, firmValue: 1084, creditRating: "A" },
    { debtRatio: 30, wacc: 8.1, costOfEquity: 10.2, afterTaxCostOfDebt: 3.6, firmValue: 1111, creditRating: "A" },
    { debtRatio: 40, wacc: 8.4, costOfEquity: 11.0, afterTaxCostOfDebt: 4.5, firmValue: 1071, creditRating: "BBB" },
    { debtRatio: 50, wacc: 9.2, costOfEquity: 12.4, afterTaxCostOfDebt: 6.0, firmValue: 978, creditRating: "BB" },
  ],
  experimentPrompt: "",
  sourceChunkIds: ["chunk-cs-2"],
};

const bridgeProps: FinancialStatementBridgeProps = {
  title: "From revenue to cash flow",
  subtitle: "Operating view",
  unit: "$m",
  modeLabel: "Income to cash",
  steps: [
    { id: "rev", label: "Revenue", amount: 1000, kind: "start", explanation: "Sales for the year." },
    { id: "cogs", label: "COGS", amount: 600, kind: "subtract", explanation: "What the goods sold cost to make." },
    { id: "opex", label: "Operating expenses", amount: 150, kind: "subtract", explanation: "Selling and admin costs." },
    { id: "ebit", label: "EBIT", amount: 250, kind: "subtotal", explanation: "Operating income." },
    { id: "da", label: "D&A", amount: 50, kind: "add", explanation: "A non-cash charge, added back." },
    { id: "fcf", label: "Cash flow", amount: 300, kind: "total", explanation: "What is left for investors." },
  ],
  experimentPrompt: "",
  sourceChunkIds: ["chunk-bridge-3"],
};

const assessmentProps: LessonAssessmentCardProps = {
  assessmentId: "asmt-1",
  lessonId: LESSON.lessonId,
  title: "DCF and WACC mastery test",
  passThreshold: 0.75,
  questions: [
    {
      id: "q1",
      kind: "mcq",
      prompt: "What does the WACC weight?",
      topicLabel: "WACC",
      difficulty: "foundational",
      options: [
        { id: "a", label: "A", text: "The costs of debt and equity" },
        { id: "b", label: "B", text: "Revenue growth rates" },
      ],
      expectedUnit: "",
      hint: "Think about how the firm is financed.",
      remediationStepId: "step-wacc",
      sourceChunkId: "chunk-a",
    },
    {
      id: "q2",
      kind: "numeric",
      prompt: "After-tax cost of debt for a 5% yield and a 25% tax rate?",
      topicLabel: "Cost of debt",
      difficulty: "applied",
      options: [],
      expectedUnit: "%",
      hint: "Multiply by one minus the tax rate.",
      remediationStepId: "step-kd",
      sourceChunkId: "chunk-b",
    },
  ],
  sourceChunkIds: ["chunk-a", "chunk-b"],
};

const failedResult: AssessmentResult = AssessmentResultSchema.parse({
  assessment_id: "asmt-1",
  lesson_id: LESSON.lessonId,
  score: 0.5,
  passed: false,
  correct_count: 1,
  total_count: 2,
  pass_threshold: 0.75,
  question_results: [
    {
      question_id: "q1",
      correct: true,
      selected_option_id: "a",
      numeric_value: null,
      correct_option_id: "a",
      expected_numeric: null,
      explanation: "The WACC weights the cost of each source of capital.",
      remediation_step_id: null,
    },
    {
      question_id: "q2",
      correct: false,
      selected_option_id: null,
      numeric_value: 4,
      correct_option_id: null,
      expected_numeric: 3.75,
      explanation: "5% × (1 − 0.25) = 3.75%.",
      remediation_step_id: "step-kd",
    },
  ],
  remediation_step_ids: ["step-kd"],
  remediation_summary: "Review the after-tax cost of debt, then retake the test.",
});

const passedResult: AssessmentResult = {
  ...failedResult,
  score: 1,
  passed: true,
  correct_count: 2,
  question_results: failedResult.question_results.map((item) => ({ ...item, correct: true })),
  remediation_step_ids: [],
  remediation_summary: "",
};

const calculatorProps: ValuationCalculatorProps = {
  preset: "wacc",
  title: "WACC",
  subtitle: "Weighted average cost of capital",
  formulaLatex: "WACC = (1-D)k_e + Dk_d(1-t)",
  inputs: [
    { key: "riskFreeRate", label: "Risk-free rate", value: 4, min: 0, max: 10, step: 0.5, unit: "%", description: "Government bond yield" },
    { key: "beta", label: "Beta", value: 1.2, min: 0, max: 2, step: 0.1, unit: "", description: "Equity beta" },
    { key: "equityRiskPremium", label: "Equity risk premium", value: 5, min: 0, max: 10, step: 0.5, unit: "%", description: "Premium" },
    { key: "preTaxCostOfDebt", label: "Pre-tax cost of debt", value: 5, min: 0, max: 12, step: 0.5, unit: "%", description: "Yield on debt" },
    { key: "taxRate", label: "Tax rate", value: 25, min: 0, max: 50, step: 1, unit: "%", description: "Marginal tax rate" },
    { key: "debtRatio", label: "Debt ratio", value: 30, min: 0, max: 90, step: 5, unit: "%", description: "D / (D + E)" },
  ],
  outputs: [
    { key: "wacc", label: "WACC", formulaKey: "wacc", unit: "%", highlight: true },
    { key: "costOfEquity", label: "Cost of equity", formulaKey: "costOfEquity", unit: "%", highlight: false },
  ],
  assumptionsNote: "Course slide values.",
  sourceChunkIds: ["chunk-wacc-1"],
};

const matrixProps: SensitivityMatrixProps = {
  title: "Value per share by WACC and growth",
  subtitle: "Gordon growth sensitivity",
  rowAxisLabel: "WACC",
  colAxisLabel: "Growth",
  rowValues: [7, 8, 9],
  colValues: [2, 3],
  rowUnit: "%",
  colUnit: "%",
  metricLabel: "Value per share",
  metricUnit: "$",
  cells: [
    [40, 45],
    [30, 33],
    [25, 27],
  ],
  baseRowIdx: 1,
  baseColIdx: 1,
  sourceChunkIds: ["chunk-dcf-3"],
};

const quizProps: ConceptQuizCardProps = {
  question: "Which risk does beta measure?",
  topicLabel: "Risk and return",
  difficulty: "applied",
  options: [
    { id: "a", label: "A", text: "Total risk" },
    { id: "b", label: "B", text: "Market risk" },
  ],
  correctOptionId: "b",
  explanation: "Beta measures sensitivity to market-wide risk.",
  sourceChunkId: "chunk-quiz-9",
  sourceUrl: "https://example.edu/slides/9",
};

const lifeCycleProps: CorporateLifeCycleMapProps = {
  title: "Where the firm sits in its life cycle",
  activeStages: ["high_growth"],
  focusDimension: "financing",
  stageInsights: [
    { stage: "high_growth", headline: "Equity first", detail: "Growth firms lean on equity.", keyMetric: "Debt ratio 10%" },
  ],
  sourceChunkIds: ["chunk-lc-4"],
};

const formulaProps: FormulaBreakdownCardProps = {
  title: "Gordon growth terminal value",
  latex: "TV_n = \\frac{FCF_{n}(1+g)}{WACC - g}",
  plainSummary: "Value of all cash flows after year n.",
  variables: [
    { symbol: "FCF_n", name: "Final-year free cash flow", meaning: "Cash flow in year n", unit: "$ m", exampleValue: 100 },
    { symbol: "g", name: "Terminal growth", meaning: "Long-run growth rate", unit: "%", exampleValue: "3%" },
  ],
  workedExample: "TV = 100 × 1.03 / 0.05 = **2,060**.",
  sourceChunkIds: ["chunk-dcf-2"],
};

const tableProps: FinancialComparisonTableProps = {
  title: "Book vs market",
  subtitle: "Two views",
  columns: [
    { key: "item", label: "Item", align: "left", unit: "" },
    { key: "book", label: "Book", align: "right", unit: "$ m" },
    { key: "market", label: "Market", align: "right", unit: "$ m" },
  ],
  rows: [
    { item: "Equity", book: 500, market: 1000 },
    { item: "Debt", book: 250, market: -200 },
  ],
  highlightColumn: "market",
  footnote: "",
  sourceChunkIds: [],
};

const citationProps: SourceCitationCardProps = {
  chunkId: "chunk-slide-22",
  sourceKind: "slide",
  module: "corporate-finance",
  moduleLabel: "Corporate Finance",
  docType: "slides",
  title: "Session 10 - Dividends",
  heading: "Dividend policy",
  session: "10",
  sourceUrl: "https://example.edu/session10.pdf",
  pageStart: 4,
  pageEnd: 6,
  videoId: "",
  duration: "",
  excerptPreview: "Companies pay dividends when cash exceeds investment needs.",
  usedByAnswer: true,
};

const slideProps: SlideDeckViewerProps = {
  chunkId: "slide-0010",
  imagePath: "03/slides/0010.png",
  assetUrl: "/api/rag/api/assets/03/slides/0010.png",
  page: 10,
  module: "valuation",
  moduleLabel: "Valuation",
  sourceId: "val-03",
  imageDescription: "A DCF diagram.",
  sourceUrl: "https://example.edu/val.pdf",
};

const lectureProps: LectureVideoCardProps = {
  chunkId: "chunk-video-1",
  videoId: "abc123",
  title: "Session 4: Risk",
  sourceUrl: "https://www.youtube.com/watch?v=abc123",
  duration: "52:10",
  channel: "Aswath Damodaran",
  module: "valuation",
  moduleLabel: "Valuation",
  chunkNo: 2,
  chunkCount: 5,
  courses: ["Valuation"],
};

const excerptProps: ExcerptComparisonPanelProps = {
  title: "Beta in two sources",
  items: [
    { chunkId: "c1", sourceKind: "slide", label: "Slide 4", excerpt: "Beta measures market risk.", sourceUrl: "https://example.edu/a", metaSummary: "p. 4" },
    { chunkId: "c2", sourceKind: "transcript", label: "Lecture", excerpt: "Market risk is what beta captures.", sourceUrl: "javascript:alert(1)", metaSummary: "12:00" },
  ],
  highlightTerms: ["market risk"],
};

const conceptMapProps: ConceptBreakdownMapProps = {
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
};

const distributionProps: DistributionChartProps = {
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
};

const growthProps: CompoundGrowthVisualizerProps = {
  title: "$100 compounding at 8%",
  subtitle: "Twenty years of growth",
  mode: "future_value",
  principal: 100,
  annualRatePct: 8,
  years: 20,
  currency: "$",
  assumptionsNote: "Illustrative figures, not taken from the excerpts.",
  sourceChunkId: "slide-7",
};

const statementViewerProps: FinancialStatementViewerProps = {
  companyName: "Harbor Roasters Inc.",
  filingBadge: "2019 Annual Filing (FY17–FY19)",
  isIllustrative: false,
  unitLabel: "$ in millions",
  mode: "explore",
  prompt: "Inspect Harbor Roasters' multi-year Balance Sheet.",
  statements: [
    {
      id: "bs",
      label: "Balance Sheet",
      periods: ["Year 1", "Year 2"],
      rows: [
        { key: "cash", label: "Cash", values: [30, 25], role: "line" },
        { key: "total_assets", label: "Total Assets", values: [320, 365], role: "total" },
        { key: "total_liabilities_and_equity", label: "Total Liabilities & Equity", values: [320, 365], role: "total" },
      ],
    },
  ],
  sourceChunkIds: ["slide-7"],
};

const classifyProps: ClassifySortActivityProps = {
  title: "Sort Statement Items",
  prompt: "Assign each business event to the right scorecard.",
  buckets: [
    { id: "inc", label: "Income Statement" },
    { id: "bs", label: "Balance Sheet" },
  ],
  items: [
    { id: "sales", label: "Meals served today", correctBucketId: "inc", explanation: "Earned revenue goes on the Income Statement." },
    { id: "oven", label: "Pizza oven owned today", correctBucketId: "bs", explanation: "Long-lived gear belongs on the Balance Sheet." },
  ],
  sourceChunkIds: ["slide-7"],
};

const predictProps: PredictCheckCardProps = {
  mode: "predict",
  title: "Predict Before We Calculate",
  prompt: "If customers buy $500 of gift cards today, how much revenue is earned today?",
  options: [
    { id: "a", label: "A", text: "$500 today" },
    { id: "b", label: "B", text: "$0 until delivered" },
  ],
  correctOptionId: "b",
  revealExplanation: "Cash arrives today, creating Deferred Revenue until the goods are delivered.",
  sourceChunkId: "slide-7",
};

/** Every widget with sample props (and, for the lesson-only ones, nothing else needed to render). */
const ALL_WIDGETS: Record<WidgetName, () => ReactElement> = {
  SourceCitationCard: () => <SourceCitationCard {...citationProps} />,
  SlideDeckViewer: () => <SlideDeckViewer {...slideProps} />,
  LectureVideoCard: () => <LectureVideoCard {...lectureProps} />,
  ExcerptComparisonPanel: () => <ExcerptComparisonPanel {...excerptProps} />,
  ValuationCalculator: () => <ValuationCalculator {...calculatorProps} />,
  SensitivityMatrix: () => <SensitivityMatrix {...matrixProps} />,
  FinancialComparisonTable: () => <FinancialComparisonTable {...tableProps} />,
  ConceptQuizCard: () => <ConceptQuizCard {...quizProps} />,
  FormulaBreakdownCard: () => <FormulaBreakdownCard {...formulaProps} />,
  CorporateLifeCycleMap: () => <CorporateLifeCycleMap {...lifeCycleProps} />,
  CashFlowTimelineChart: () => <CashFlowTimelineChart {...timelineProps} />,
  CapitalStructureCurveChart: () => <CapitalStructureCurveChart {...curveProps} />,
  FinancialStatementBridge: () => <FinancialStatementBridge {...bridgeProps} />,
  LessonAssessmentCard: () => <LessonAssessmentCard {...assessmentProps} />,
  ConceptBreakdownMap: () => <ConceptBreakdownMap {...conceptMapProps} />,
  DistributionChart: () => <DistributionChart {...distributionProps} />,
  CompoundGrowthVisualizer: () => <CompoundGrowthVisualizer {...growthProps} />,
  FinancialStatementViewer: () => <FinancialStatementViewer {...statementViewerProps} />,
  ClassifySortActivity: () => <ClassifySortActivity {...classifyProps} />,
  PredictCheckCard: () => <PredictCheckCard {...predictProps} />,
};

/** The widgets a learner works with; each shows "How to read this" and, but the exam, an experiment. */
const INTERACTIVE: readonly WidgetName[] = [
  "ValuationCalculator",
  "SensitivityMatrix",
  "ConceptQuizCard",
  "FormulaBreakdownCard",
  "CorporateLifeCycleMap",
  "CashFlowTimelineChart",
  "CapitalStructureCurveChart",
  "FinancialStatementBridge",
  "LessonAssessmentCard",
  "ConceptBreakdownMap",
  "DistributionChart",
  "CompoundGrowthVisualizer",
  "FinancialStatementViewer",
  "ClassifySortActivity",
  "PredictCheckCard",
];

function inLesson(ui: ReactElement, extra: Partial<LessonWidgetContextValue> = {}) {
  return render(<LessonWidgetProvider value={{ ...LESSON, ...extra }}>{ui}</LessonWidgetProvider>);
}

const REQUIRED_KEYS = ["lessonId", "stepId", "widget", "interactionType", "summary", "inputs", "outputs"];

/**
 * The report_widget_interaction context `onAction` received: exactly the keys the course action takes
 * (_COURSE_CONTEXT_KEYS), every bound the course API checks, and the expected widget and interaction.
 */
function sentReport(onAction: Mock, widget: WidgetName, interactionType: InteractionType) {
  const calls = onAction.mock.calls.filter(([name]) => name === "report_widget_interaction");
  expect(calls).toHaveLength(1);
  const context = calls[0][1] as Record<string, unknown>;
  for (const key of Object.keys(context)) {
    expect([...REQUIRED_KEYS, "baselineOutputs"]).toContain(key);
  }
  for (const key of REQUIRED_KEYS) expect(context[key]).toBeDefined();
  expect(context.lessonId).toBe(LESSON.lessonId);
  expect(context.stepId).toBe(LESSON.stepId);
  expect(context.widget).toBe(widget);
  expect(context.interactionType).toBe(interactionType);
  const summary = context.summary as string;
  expect(summary.trim().length).toBeGreaterThan(0);
  expect(summary.length).toBeLessThanOrEqual(REPORT_SUMMARY_MAX_CHARS);
  WidgetInteractionEventSchema.parse({
    widget_name: context.widget,
    interaction_type: context.interactionType,
    summary,
    inputs: context.inputs,
    outputs: context.outputs,
    baseline_outputs: context.baselineOutputs ?? {},
  });
  return context as {
    summary: string;
    inputs: Record<string, unknown>;
    outputs: Record<string, unknown>;
    baselineOutputs?: Record<string, unknown>;
  };
}

// ---------------------------------------------------------------------------
// Semantic color tokens (SPEC 6.1)
// ---------------------------------------------------------------------------

const CSS = readFileSync(resolve(__dirname, "../app/globals.css"), "utf8");
const REX_FUSION_CSS = readFileSync(resolve(__dirname, "../app/rex-fusion.css"), "utf8");

function cssBlock(selector: string): string {
  const start = CSS.indexOf(selector);
  expect(start).toBeGreaterThanOrEqual(0);
  return CSS.slice(start, CSS.indexOf("}", start));
}

function hexTokens(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((match) => [match[1], match[2].toLowerCase()]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const SPEC_TOKENS = {
  light: {
    cash: ["#059669", "#ecfdf5", "#6ee7b7"],
    equity: ["#2563eb", "#eff6ff", "#93c5fd"],
    debt: ["#d97706", "#fffbeb", "#fcd34d"],
    growth: ["#7c3aed", "#f5f3ff", "#c4b5fd"],
    risk: ["#e11d48", "#fff1f2", "#fda4af"],
    structure: ["#0d9488", "#f0fdfa", "#5eead4"],
  },
  dark: {
    cash: ["#34d399", "#072527", "#117a65"],
    equity: ["#60a5fa", "#0c2040", "#2b6be6"],
    debt: ["#fbbf24", "#211f16", "#a86614"],
    growth: ["#a78bfa", "#161838", "#7c4dff"],
    risk: ["#fb7185", "#261423", "#c92a54"],
    structure: ["#2dd4bf", "#07242d", "#147d78"],
  },
} as const;

const DARK_NEUTRAL_SURFACES_AND_BORDERS = [
  "band",
  "paper",
  "canvas",
  "frame",
  "pane",
  "raised",
  "wash",
  "track",
  "chosen",
  "dim",
  "rule",
  "line",
  "line-strong",
] as const;

const DARK_ELEVATION_RAMP = [
  "band",
  "paper",
  "frame",
  "pane",
  "raised",
  "wash",
  "track",
  "chosen",
  "dim",
] as const;

const LEGACY_OLIVE_HEXES = [
  "#10120f",
  "#191b18",
  "#1e211d",
  "#131512",
  "#1b1e1a",
  "#242723",
  "#292c27",
  "#2a2d28",
  "#373a35",
  "#4d514b",
  "#191b17",
  "#222520",
  "#282c26",
  "#696e67",
  "#838980",
] as const;

const LEGACY_OLIVE_RGB_TUPLES = [
  "rgb(32 36 31",
  "rgb(24 27 23",
  "rgb(22 25 21",
  "rgb(18 20 17",
  "rgb(36 41 35",
  "rgb(44 49 42",
] as const;

describe("semantic finance color tokens", () => {
  const themes = {
    light: hexTokens(cssBlock(":root {")),
    dark: hexTokens(cssBlock('html[data-theme="dark"] {')),
  };

  it.each(["light", "dark"] as const)("define the SPEC 6.1 values in the %s theme", (theme) => {
    const tokens = themes[theme];
    for (const accent of FIN_ACCENTS) {
      const [base, bg, border] = SPEC_TOKENS[theme][accent];
      expect(tokens[`fin-${accent}`]).toBe(base);
      expect(tokens[`fin-${accent}-bg`]).toBe(bg);
      expect(tokens[`fin-${accent}-border`]).toBe(border);
      expect(tokens[`fin-${accent}-ink`]).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it.each(["light", "dark"] as const)("meet WCAG AA in the %s theme", (theme) => {
    const tokens = themes[theme];
    const paper = tokens.paper;
    for (const accent of FIN_ACCENTS) {
      const ink = tokens[`fin-${accent}-ink`];
      // Text: 4.5:1 on paper and on the domain tint.
      expect(contrast(ink, paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, tokens[`fin-${accent}-bg`])).toBeGreaterThanOrEqual(4.5);
      // Bars, strokes and rings: 3:1 (WCAG 1.4.11) on paper and on the tint.
      expect(contrast(tokens[`fin-${accent}`], paper)).toBeGreaterThanOrEqual(3);
      expect(contrast(tokens[`fin-${accent}`], tokens[`fin-${accent}-bg`])).toBeGreaterThanOrEqual(3);
      if (theme === "dark") {
        // Option B secondary bar borders stay >= 3:1 (WCAG 1.4.11) on dark paper and raised cards.
        expect(contrast(tokens[`fin-${accent}-border`], paper), `fin-${accent}-border on paper`).toBeGreaterThanOrEqual(
          3,
        );
        expect(
          contrast(tokens[`fin-${accent}-border`], tokens.raised),
          `fin-${accent}-border on raised`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("map every token in @theme inline for Tailwind utilities", () => {
    const theme = cssBlock("@theme inline {");
    for (const accent of FIN_ACCENTS) {
      for (const part of ["", "-bg", "-border", "-ink"]) {
        expect(theme).toContain(`--color-fin-${accent}${part}: var(--fin-${accent}${part});`);
      }
    }
  });

  it("keep the unified Swiss editorial frame tokens", () => {
    expect(themes.light.paper).toBe("#ffffff");
    expect(themes.light.ink).toBe("#181d16");
    expect(themes.light.rule).toBe("#e3e4e2");
  });

  it("lock deep-navy dark anchor tokens, blue-channel dominance, monotonic elevation, and flat block structure", () => {
    // Deep-navy anchor hex locks.
    expect(themes.dark.paper).toBe("#05101c");
    expect(themes.dark.canvas).toBe("#05101c");
    expect(themes.dark["on-fill"]).toBe("#05101c");
    expect(themes.dark["on-blue"]).toBe("#05101c");
    expect(themes.dark.blue).toBe("#7ab2ff");
    expect(themes.dark["blue-deep"]).toBe("#a6ccff");

    // Blue-channel dominance (b > r && b >= g) across every dark neutral surface & border.
    for (const token of DARK_NEUTRAL_SURFACES_AND_BORDERS) {
      const hex = themes.dark[token];
      expect(hex, `Missing dark token --${token}`).toMatch(/^#[0-9a-f]{6}$/);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      expect(b, `--${token} (${hex}) blue > red`).toBeGreaterThan(r);
      expect(b, `--${token} (${hex}) blue >= green`).toBeGreaterThanOrEqual(g);
    }

    // Strict monotonic luminance ramp from deepest chrome band up to dim highlight.
    for (let i = 1; i < DARK_ELEVATION_RAMP.length; i += 1) {
      const prev = DARK_ELEVATION_RAMP[i - 1];
      const next = DARK_ELEVATION_RAMP[i];
      expect(
        luminance(themes.dark[next]),
        `luminance(--${prev}=${themes.dark[prev]}) < luminance(--${next}=${themes.dark[next]})`,
      ).toBeGreaterThan(luminance(themes.dark[prev]));
    }

    // Flat dark block invariant: zero nested '{' inside html[data-theme="dark"] { ... }.
    const darkBlock = cssBlock('html[data-theme="dark"] {');
    const openingBrace = darkBlock.indexOf("{");
    expect(openingBrace).toBeGreaterThanOrEqual(0);
    expect(darkBlock.slice(openingBrace + 1)).not.toContain("{");
  });

  it("ban legacy warm-olive charcoal hexes and glass RGB tuples in globals.css and rex-fusion.css", () => {
    const stylesheets = [
      { file: "globals.css", lower: CSS.toLowerCase() },
      { file: "rex-fusion.css", lower: REX_FUSION_CSS.toLowerCase() },
    ];
    const violations: string[] = [];
    for (const { file, lower } of stylesheets) {
      for (const hex of LEGACY_OLIVE_HEXES) {
        if (lower.includes(hex)) violations.push(`${file} contains legacy hex ${hex}`);
      }
      for (const tuple of LEGACY_OLIVE_RGB_TUPLES) {
        if (lower.includes(tuple)) violations.push(`${file} contains legacy RGB tuple ${tuple}`);
      }
    }
    expect(violations).toEqual([]);
  });
});

describe("no chart library", () => {
  it("adds no third-party chart or animation package", () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    const banned = /^(recharts|d3|d3-.*|chart\.js|react-chartjs-2|echarts|echarts-for-react|plotly\.js|react-plotly\.js|victory|@nivo\/.*|@visx\/.*|framer-motion)$/;
    expect(names.filter((name) => banned.test(name))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The patient-learner anatomy (SPEC 6.2) on all 17 widgets
// ---------------------------------------------------------------------------

describe("every widget", () => {
  it("has a sample for each catalog widget", () => {
    expect(Object.keys(ALL_WIDGETS).sort()).toEqual([...WIDGET_NAMES].sort());
  });

  it.each([...WIDGET_NAMES])("%s renders a domain accent bar", (name) => {
    const { container } = render(ALL_WIDGETS[name]());
    const card = container.querySelector(`[data-widget="${name}"]`);
    expect(card).not.toBeNull();
    expect(FIN_ACCENTS).toContain(card?.getAttribute("data-accent"));
    const bar = card?.querySelector("[data-accent-bar]");
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each([...INTERACTIVE])("%s exposes plain-English guidance behind its quiet help button", (name) => {
    const { container } = render(ALL_WIDGETS[name]());
    const guide = WIDGET_GUIDES[name as Exclude<WidgetName, "ValuationCalculator">] ?? PRESET_GUIDES.wacc;
    expect(container.querySelector("[data-category]")).toBeNull();
    const helpBtn = screen.getByRole("button", { name: "How to read this visual" });
    expect(helpBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(helpBtn);
    expect(helpBtn).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector("[data-how-to-read]")).toHaveTextContent(guide.howToRead);
    if (name !== "LessonAssessmentCard" && name !== "ConceptQuizCard") {
      const expectedExperiment =
        name === "ConceptBreakdownMap"
          ? "Click the pitfall card and see which arrow it bends."
          : name === "CashFlowTimelineChart"
            ? "Push the discount rate to 14% and watch the terminal value shrink."
            : guide.experimentPrompt;
      expect(container.querySelector("[data-experiment]")).toHaveTextContent(expectedExperiment);
    }
  });

  it.each([...WIDGET_NAMES])("%s draws only accessible SVG", (name) => {
    const { container } = render(ALL_WIDGETS[name]());
    for (const svg of Array.from(container.querySelectorAll("svg"))) {
      if (svg.getAttribute("aria-hidden") === "true") continue;
      expect(svg.getAttribute("role")).toBe("img");
      expect(svg.getAttribute("aria-label")?.trim()).toBeTruthy();
    }
  });

  it.each([...WIDGET_NAMES])("%s uses only typed buttons and safe links", (name) => {
    const { container } = render(ALL_WIDGETS[name]());
    for (const button of Array.from(container.querySelectorAll("button"))) {
      expect(["button", "submit"]).toContain(button.getAttribute("type"));
    }
    for (const link of Array.from(container.querySelectorAll("a"))) {
      expect(link.getAttribute("href")).toMatch(/^(https?:\/\/|\/(?![/\\]))/);
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAttribute("target", "_blank");
    }
  });

  it.each([...WIDGET_NAMES])("%s never asks the tutor outside a lesson", (name) => {
    render(ALL_WIDGETS[name]());
    expect(screen.queryByRole("button", { name: /Share with Tutor|Ask Tutor about this line/ })).toBeNull();
  });

  it("gives every calculator preset a domain, a pill and guidance", () => {
    for (const preset of CALCULATOR_PRESET_NAMES) {
      const guide = PRESET_GUIDES[preset];
      expect(FIN_ACCENTS).toContain(guide.accent);
      expect(guide.categoryLabel.trim()).not.toBe("");
      expect(guide.howToRead.trim()).not.toBe("");
      expect(guide.experimentPrompt.trim()).not.toBe("");
    }
  });
});

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

describe("DeltaBadge", () => {
  it("shows a good rise in emerald and a bad one in coral", () => {
    const { container, rerender } = render(<DeltaBadge delta={12.4} unit="%" label="vs. baseline" digits={1} />);
    expect(container.firstChild).toHaveTextContent("+12.4% vs. baseline");
    expect(container.querySelector("[data-delta]")).toHaveAttribute("data-delta", "good");
    rerender(<DeltaBadge delta={0.45} unit=" pts" label="WACC" lowerIsBetter />);
    expect(container.firstChild).toHaveTextContent("+0.45 pts WACC");
    expect(container.querySelector("[data-delta]")).toHaveAttribute("data-delta", "bad");
    rerender(<DeltaBadge delta={-0.45} unit=" pts" label="WACC" lowerIsBetter />);
    expect(container.firstChild).toHaveTextContent("−0.45 pts WACC");
    expect(container.querySelector("[data-delta]")).toHaveAttribute("data-delta", "good");
  });

  it("renders nothing without a change", () => {
    const { container, rerender } = render(<DeltaBadge delta={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeltaBadge delta={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeltaBadge delta={0.001} digits={2} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("deltaTone and signedNumber", () => {
    expect(deltaTone(1)).toBe("good");
    expect(deltaTone(-1)).toBe("bad");
    expect(deltaTone(-1, true)).toBe("good");
    expect(deltaTone(0)).toBe("flat");
    expect(deltaTone(Number.NaN)).toBe("flat");
    expect(signedNumber(1234.567)).toBe("+1,234.57");
    expect(signedNumber(-0.4)).toBe("−0.4");
    expect(signedNumber(-0.0001)).toBe("0");
  });
});

describe("SourceKindBadge", () => {
  it("colors slides cobalt, transcripts violet and visual slides amber", () => {
    const { container } = render(
      <>
        <SourceKindBadge kind="slide" />
        <SourceKindBadge kind="transcript" />
        <SourceKindBadge kind="image" />
      </>,
    );
    const badges = Array.from(container.querySelectorAll("[data-source-kind]")).map((node) => node.parentElement);
    expect(badges.map((badge) => badge?.textContent)).toEqual(["Slide", "Transcript", "Visual slide"]);
    expect(badges[0]?.className).toContain("text-fin-equity-ink");
    expect(badges[1]?.className).toContain("text-fin-growth-ink");
    expect(badges[2]?.className).toContain("text-fin-debt-ink");
  });
});

describe("interactionContext", () => {
  const report: InteractionReport = {
    widget: "ValuationCalculator",
    interactionType: "slider_change",
    summary: "  You moved   the slider  ",
    inputs: { taxRate: 20, label: "x".repeat(300), flag: true, bad: Number.NaN, ["k".repeat(65)]: 1 },
    outputs: { wacc: 8.5, missing: null, broken: Number.POSITIVE_INFINITY, note: "y".repeat(250) },
  };

  it("keeps only the keys the course action takes and applies every bound", () => {
    const context = interactionContext(LESSON, report);
    expect(Object.keys(context)).toEqual([...REQUIRED_KEYS]);
    expect(context.summary).toBe("You moved the slider");
    const inputs = context.inputs as Record<string, unknown>;
    expect(inputs.taxRate).toBe(20);
    expect(inputs.flag).toBe(true);
    expect(inputs).not.toHaveProperty("bad");
    expect(Object.keys(inputs).every((key) => key.length <= 64)).toBe(true);
    expect((inputs.label as string).length).toBe(INTERACTION_TEXT_MAX_CHARS);
    const outputs = context.outputs as Record<string, unknown>;
    expect(outputs.broken).toBeNull();
    expect(outputs.missing).toBeNull();
    expect((outputs.note as string).length).toBe(INTERACTION_TEXT_MAX_CHARS);
  });

  it("caps the summary and the number of entries", () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`k${index}`, index]));
    const context = interactionContext(LESSON, {
      ...report,
      summary: "z".repeat(900),
      inputs: many,
      outputs: many,
      baselineOutputs: many,
    });
    expect((context.summary as string).length).toBe(REPORT_SUMMARY_MAX_CHARS);
    expect(Object.keys(context.inputs as object)).toHaveLength(INTERACTION_MAX_ENTRIES);
    expect(Object.keys(context.outputs as object)).toHaveLength(INTERACTION_MAX_ENTRIES);
    expect(Object.keys(context.baselineOutputs as object)).toHaveLength(INTERACTION_MAX_ENTRIES);
  });
});

describe("chart primitives", () => {
  it("linearScale maps the domain and survives a zero-width domain", () => {
    const scale = linearScale([0, 10], [100, 0]);
    expect(scale(0)).toBe(100);
    expect(scale(5)).toBe(50);
    expect(linearScale([3, 3], [0, 10])(42)).toBe(5);
  });

  it("niceTicks covers the range in round steps", () => {
    expect(niceTicks(0, 100, 4)).toEqual([0, 50, 100]);
    expect(niceTicks(0, 80, 4)).toEqual([0, 20, 40, 60, 80]);
    expect(niceTicks(0.1, 0.9, 4)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(niceTicks(5, 5)).toEqual([5]);
    expect(niceTicks(Number.NaN, 1)).toEqual([]);
  });

  it("paddedDomain includes zero and pads the open sides", () => {
    const [low, high] = paddedDomain([10, 20]);
    expect(low).toBe(0);
    expect(high).toBeCloseTo(21.6);
    const [negLow] = paddedDomain([-10, 10]);
    expect(negLow).toBeLessThan(-10);
    expect(paddedDomain([])).toEqual([0, 1.08]);
  });

  it("smoothPath passes through every point and never overshoots a U-curve", () => {
    const points = [
      [0, 10],
      [10, 4],
      [20, 2],
      [30, 4],
      [40, 10],
    ] as const;
    const path = smoothPath(points);
    expect(path.startsWith("M0,10")).toBe(true);
    for (const [x, y] of points.slice(1)) expect(path).toContain(` ${x},${y}`);
    const ys = [...path.matchAll(/[ C](-?[\d.]+),(-?[\d.]+)/g)].map((match) => Number(match[2]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10);
    expect(smoothPath([])).toBe("");
    expect(smoothPath([[1, 2]])).toBe("M1,2");
    expect(smoothPath([[1, 2], [3, 4]])).toBe("M1,2L3,4");
  });

  it("starPoints has ten corners", () => {
    expect(starPoints(10, 10, 5).split(" ")).toHaveLength(10);
  });

  it("scoreAccent: emerald at the pass mark, amber close below, coral further down", () => {
    expect(scoreAccent(0.75, 0.75)).toBe("cash");
    expect(scoreAccent(0.6, 0.75)).toBe("debt");
    expect(scoreAccent(0.4, 0.75)).toBe("risk");
  });
});

// ---------------------------------------------------------------------------
// CashFlowTimelineChart
// ---------------------------------------------------------------------------

describe("CashFlowTimelineChart", () => {
  const at = (rate: number, growth = timelineProps.terminalGrowth) =>
    computeCashFlowTimeline({ ...timelineProps, discountRate: rate, terminalGrowth: growth });

  it("draws a nominal and a present-value bar per year, plus the year-0 outflow", () => {
    const { container } = render(<CashFlowTimelineChart {...timelineProps} />);
    const svg = screen.getByRole("img", { name: /Cash flow timeline/ });
    expect(svg.getAttribute("viewBox")).toBe("0 0 560 230");
    const columns = Array.from(container.querySelectorAll("[data-column]")).map((node) => node.getAttribute("data-column"));
    expect(columns).toEqual(["outflow", "operating", "operating", "terminal"]);
    expect(container.querySelectorAll('rect[data-bar="present-value"]')).toHaveLength(4);
    expect(container.querySelectorAll('rect[data-bar="nominal"]')).toHaveLength(4);
    const fills = Array.from(container.querySelectorAll('rect[data-bar="present-value"]')).map((rect) => rect.getAttribute("fill"));
    expect(fills).toEqual(["var(--fin-risk)", "var(--fin-cash)", "var(--fin-cash)", "var(--fin-growth)"]);
    expect(container.querySelector('rect[data-bar="nominal"]')?.getAttribute("fill")).toBe("var(--fin-risk-border)");
  });

  it("makes a discounted bar shorter than its cash flow, and taller values taller bars", () => {
    const { container } = render(<CashFlowTimelineChart {...timelineProps} />);
    const height = (selector: string, index: number) =>
      Number(container.querySelectorAll(selector)[index]?.getAttribute("height"));
    // Year 1: 100 nominal vs 90.9 today.
    expect(height('rect[data-bar="present-value"]', 1)).toBeLessThan(height('rect[data-bar="nominal"]', 1));
    // The terminal value dwarfs an annual cash flow.
    expect(height('rect[data-bar="present-value"]', 3)).toBeGreaterThan(height('rect[data-bar="present-value"]', 1) * 5);
  });

  it("recomputes every present value, the total and the terminal share when the discount rate moves", () => {
    render(<CashFlowTimelineChart {...timelineProps} />);
    const base = at(10);
    expect(screen.getByTestId("timeline-total")).toHaveTextContent(formatNumber(base.totalPresentValue ?? 0));
    expect(screen.getByTestId("timeline-tv-share")).toHaveTextContent(`${formatNumber(base.terminalShare ?? 0, 1)}%`);

    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "12" } });
    const next = at(12);
    expect(screen.getByTestId("timeline-total")).toHaveTextContent(formatNumber(next.totalPresentValue ?? 0));
    expect(screen.getByTestId("timeline-total").querySelector("[data-delta]")).toHaveAttribute("data-delta", "bad");
    expect(screen.getByTestId("timeline-tv-share")).toHaveTextContent(`${formatNumber(next.terminalShare ?? 0, 1)}%`);
    expect(screen.getByRole("button", { name: /^Year 1/ })).toHaveTextContent(formatNumber(100 / 1.12, 1));
  });

  it("shows the discounting math of a focused year and of the terminal value", () => {
    render(<CashFlowTimelineChart {...timelineProps} />);
    const year2 = screen.getByRole("button", { name: /^Year 2/ });
    fireEvent.focus(year2);
    expect(year2).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("timeline-math")).toHaveTextContent("Year 2: present value = 110 ÷ (1 + 10%)^2 = 90.91 $m.");
    fireEvent.click(screen.getByRole("button", { name: /^Year 3/ }));
    expect(screen.getByTestId("timeline-math")).toHaveTextContent("terminal value = 120 × (1 + 2%) ÷ (10% − 2%) = 1,530 $m");
  });

  it("marks the terminal value undefined when growth reaches the discount rate", () => {
    const { container } = render(<CashFlowTimelineChart {...timelineProps} />);
    fireEvent.change(screen.getByRole("slider", { name: "Terminal growth" }), { target: { value: "10" } });
    expect(screen.getByTestId("timeline-total")).toHaveTextContent("not defined");
    expect(container.querySelector('rect[data-bar="undefined"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Year 3/ }));
    expect(screen.getByTestId("timeline-math")).toHaveTextContent("the terminal value is not defined");
  });

  it("shows the change without a share button in chat, and resets", () => {
    const { container } = render(<CashFlowTimelineChart {...timelineProps} />);
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "12" } });
    expect(container.querySelector("[data-interaction-summary]")).toHaveTextContent(
      /You set the discount rate to 12% and terminal growth to 2% → the value today fell to/,
    );
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset to lesson values" }));
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
  });

  it("shares the slider move with the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<CashFlowTimelineChart {...timelineProps} onAction={onAction} />);
    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "CashFlowTimelineChart", "slider_change");
    expect(context.inputs).toEqual({ discountRate: 12, terminalGrowth: 2 });
    expect(context.outputs.enterpriseValue).toBeCloseTo(at(12).totalPresentValue ?? 0, 6);
    expect(context.baselineOutputs?.enterpriseValue).toBeCloseTo(at(10).totalPresentValue ?? 0, 6);
    expect(context.outputs).toHaveProperty("terminalValueShare");
    expect(context.outputs).toHaveProperty("netPresentValue");
    expect(screen.getByRole("button", { name: "Sent to tutor" })).toBeDisabled();
    // A new move can be shared again.
    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "13" } });
    expect(screen.getByRole("button", { name: "Share with Tutor" })).toBeEnabled();
  });

  it("timelineColumns and columnMath", () => {
    const columns = timelineColumns(at(10), 0, timelineProps.periods);
    expect(columns.map((column) => column.kind)).toEqual(["operating", "operating", "terminal"]);
    expect(columnMath({ label: "Today", year: 0, kind: "outflow", nominal: -500, presentValue: -500, cashFlow: -500 }, 10, 2, "")).toContain(
      "the initial outflow of 500 is spent now",
    );
  });
});

// ---------------------------------------------------------------------------
// CapitalStructureCurveChart
// ---------------------------------------------------------------------------

describe("CapitalStructureCurveChart", () => {
  it("draws the WACC U-curve, the cost of equity and debt, and stars the optimal mix", () => {
    const { container } = render(<CapitalStructureCurveChart {...curveProps} />);
    expect(screen.getByRole("img", { name: /WACC by debt ratio for Acme/ })).toHaveAccessibleName(
      /Lowest WACC 8\.1% at 30% debt/,
    );
    for (const line of ["wacc", "cost-of-equity", "after-tax-cost-of-debt"]) {
      expect(container.querySelector(`path[data-line="${line}"]`)?.getAttribute("d")).toMatch(/^M[\d.]+,[\d.]+C/);
    }
    expect(container.querySelector('path[data-line="wacc"]')).toHaveAttribute("stroke", "var(--fin-risk)");
    expect(container.querySelector('path[data-line="cost-of-equity"]')).toHaveAttribute("stroke", "var(--fin-equity)");
    expect(container.querySelector('path[data-line="after-tax-cost-of-debt"]')).toHaveAttribute("stroke", "var(--fin-debt)");
    expect(container.querySelector('path[data-area="wacc"]')?.getAttribute("d")).toMatch(/Z$/);
    expect(container.querySelector('polygon[data-marker="optimal"]')).not.toBeNull();
    expect(screen.getByTestId("curve-optimal")).toHaveTextContent("The WACC is lowest, 8.1%, at a 30% debt ratio (A rating)");
  });

  it("draws a firm-value bar per point, tallest and emerald at the optimum", () => {
    const { container } = render(<CapitalStructureCurveChart {...curveProps} />);
    const bars = Array.from(container.querySelectorAll('rect[data-bar="firm-value"]'));
    expect(bars).toHaveLength(6);
    const heights = bars.map((bar) => Number(bar.getAttribute("height")));
    expect(Math.max(...heights)).toBe(heights[3]);
    expect(bars[3]).toHaveAttribute("data-optimal", "true");
    expect(bars[3]).toHaveAttribute("fill", "var(--fin-cash)");
    expect(screen.getByRole("img", { name: /Firm value by debt ratio/ })).toBeInTheDocument();
  });

  it("scrubs the debt ratio: WACC, firm value and the rating cliff update live", () => {
    render(<CapitalStructureCurveChart {...curveProps} />);
    const slider = screen.getByRole("slider", { name: "Debt ratio" });
    expect(slider).toHaveValue("10");
    expect(slider).toHaveAttribute("aria-valuetext", "10% debt, WACC 8.6%, rating AA");
    expect(screen.queryByTestId("curve-rating-cliff")).toBeNull();

    fireEvent.change(slider, { target: { value: "40" } });
    expect(screen.getByTestId("curve-wacc")).toHaveTextContent("8.4%");
    expect(screen.getByTestId("curve-wacc").querySelector("[data-delta]")).toHaveAttribute("data-delta", "good");
    expect(screen.getByTestId("curve-wacc")).toHaveTextContent("−0.2 pts vs. today");
    expect(screen.getByTestId("curve-value")).toHaveTextContent("+2.4% vs. today");
    expect(screen.getByTestId("curve-rating")).toHaveTextContent("BBBfrom AA");
    expect(screen.getByTestId("curve-rating-cliff")).toHaveTextContent("moves from AA to BBB");
  });

  it("selects a listed point with a click, and reports it as a scenario inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<CapitalStructureCurveChart {...curveProps} onAction={onAction} />);
    const points = within(screen.getByRole("group", { name: "Debt ratios" })).getAllByRole("button");
    expect(points).toHaveLength(6);
    fireEvent.click(points[3]);
    expect(points[3]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("slider", { name: "Debt ratio" })).toHaveValue("30");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "CapitalStructureCurveChart", "scenario_select");
    expect(context.inputs).toEqual({ debtRatio: 30 });
    expect(context.outputs).toMatchObject({ wacc: 8.1, firmValue: 1111, creditRating: "A" });
    expect(context.baselineOutputs).toMatchObject({ wacc: 8.6, firmValue: 1046, creditRating: "AA" });
    expect(context.summary).toMatch(/^You moved the debt ratio to 30% → WACC fell to 8\.1%/);
  });

  it("reports a slider move as slider_change", () => {
    const onAction = vi.fn();
    inLesson(<CapitalStructureCurveChart {...curveProps} onAction={onAction} />);
    fireEvent.change(screen.getByRole("slider", { name: "Debt ratio" }), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "CapitalStructureCurveChart", "slider_change");
    expect(context.outputs.wacc).toBeCloseTo(8.2, 10);
  });

  it("shows an empty state without points", () => {
    render(<CapitalStructureCurveChart {...curveProps} points={[]} />);
    expect(screen.getByText("No capital structure points to chart.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("debtRatioX and ratingAccent", () => {
    const points = [...curveProps.points];
    expect(debtRatioX(points, 0, 100)).toBe(56 + 50);
    expect(debtRatioX(points, 5, 100)).toBe(56 + 100);
    expect(debtRatioX(points, 99, 100)).toBe(56 + 550);
    expect(ratingAccent("AAA")).toBe("cash");
    expect(ratingAccent("BBB-")).toBe("cash");
    expect(ratingAccent("Baa2")).toBe("cash");
    expect(ratingAccent("BB+")).toBe("debt");
    expect(ratingAccent("B")).toBe("debt");
    expect(ratingAccent("CCC")).toBe("risk");
    expect(ratingAccent("D")).toBe("risk");
  });
});

// ---------------------------------------------------------------------------
// FinancialStatementBridge
// ---------------------------------------------------------------------------

describe("FinancialStatementBridge", () => {
  it("colors levels cobalt, additions emerald, deductions coral and subtotals teal", () => {
    const { container } = render(<FinancialStatementBridge {...bridgeProps} />);
    const bars = Array.from(container.querySelectorAll("rect[data-bar]"));
    expect(bars.map((bar) => bar.getAttribute("data-bar"))).toEqual(["start", "subtract", "subtract", "subtotal", "add", "total"]);
    expect(bars.map((bar) => bar.getAttribute("fill"))).toEqual([
      "var(--fin-equity)",
      "var(--fin-risk)",
      "var(--fin-risk)",
      "var(--fin-structure)",
      "var(--fin-cash)",
      "var(--fin-equity)",
    ]);
    expect(BRIDGE_ACCENT.add).toBe("cash");
    expect(screen.getByRole("img", { name: /Income to cash in \$m: Revenue 1,000, COGS −600/ })).toBeInTheDocument();
  });

  it("joins the bars with dashed connectors at the running total", () => {
    const { container } = render(<FinancialStatementBridge {...bridgeProps} />);
    const bars = Array.from(container.querySelectorAll("rect[data-bar]"));
    const connectors = Array.from(container.querySelectorAll("line[data-connector]"));
    expect(connectors).toHaveLength(bars.length - 1);
    for (const connector of connectors) expect(connector).toHaveAttribute("stroke-dasharray", "3 3");
    const top = (index: number) => Number(bars[index].getAttribute("y"));
    const bottom = (index: number) => top(index) + Number(bars[index].getAttribute("height"));
    // Revenue (1,000) feeds COGS at its top; COGS ends at 400, where operating expenses start.
    expect(Number(connectors[0].getAttribute("y1"))).toBeCloseTo(top(1), 6);
    expect(Number(connectors[1].getAttribute("y1"))).toBeCloseTo(bottom(1), 6);
    expect(Number(connectors[1].getAttribute("y1"))).toBeCloseTo(top(2), 6);
    // A deduction is as tall as its amount: COGS (600) is four times operating expenses (150).
    const height = (index: number) => Number(bars[index].getAttribute("height"));
    expect(height(1) / height(2)).toBeCloseTo(4, 6);
  });

  it("opens a line's explanation on click or keyboard focus", () => {
    render(<FinancialStatementBridge {...bridgeProps} />);
    const items = within(screen.getByRole("group", { name: "Bridge line items" })).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual([
      "Revenue1,000",
      "COGS−600",
      "Operating expenses−150",
      "EBIT250",
      "D&A+50",
      "Cash flow300",
    ]);
    fireEvent.focus(items[1]);
    const card = screen.getByTestId("bridge-explanation");
    expect(card).toHaveTextContent("Subtracts");
    expect(card).toHaveTextContent("What the goods sold cost to make.");
    expect(card).toHaveTextContent("Running total after this line: 400 $m");
    fireEvent.click(items[4]);
    expect(screen.getByTestId("bridge-explanation")).toHaveTextContent("A non-cash charge, added back.");
    expect(items[4]).toHaveAttribute("aria-pressed", "true");
  });

  it("asks the tutor about a line inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<FinancialStatementBridge {...bridgeProps} onAction={onAction} />);
    expect(screen.queryByRole("button", { name: "Ask Tutor about this line" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^COGS/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ask Tutor about this line" }));
    const context = sentReport(onAction, "FinancialStatementBridge", "bridge_stage_click");
    expect(context.inputs).toEqual({ stepId: "cogs", stepLabel: "COGS" });
    expect(context.outputs).toEqual({ amount: -600, runningTotal: 400, bridgeTotal: 300 });
    expect(context.summary).toBe("You opened “COGS” (−600 $m): it lowers the running total to 400 $m.");
  });

  it("flags a bridge that does not add up", () => {
    const steps = bridgeProps.steps.map((step) => (step.id === "fcf" ? { ...step, amount: 999 } : step));
    expect(computeStatementBridge(steps).consistent).toBe(false);
    render(<FinancialStatementBridge {...bridgeProps} steps={steps} />);
    expect(screen.getByRole("note")).toHaveTextContent("These figures do not add up");
  });

  it("bridgeAmount signs moves only", () => {
    expect(bridgeAmount({ kind: "add", value: 50 })).toBe("+50");
    expect(bridgeAmount({ kind: "subtract", value: -600 })).toBe("−600");
    expect(bridgeAmount({ kind: "total", value: 300 })).toBe("300");
  });

  it("checks targetStepId selection and supports Show me the answer", () => {
    const onAction = vi.fn();
    inLesson(<FinancialStatementBridge {...bridgeProps} targetStepId="opex" onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: /^COGS/ }));
    expect(onAction).toHaveBeenLastCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "bridge_stage_click",
        inputs: expect.objectContaining({ stepId: "cogs", targetStepId: "opex" }),
        outputs: expect.objectContaining({ is_correct: 0 }),
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(/Not "COGS"/);

    fireEvent.click(screen.getByRole("button", { name: /^Operating expenses/ }));
    expect(onAction).toHaveBeenLastCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "bridge_stage_click",
        outputs: expect.objectContaining({ is_correct: 1 }),
      }),
    );

    const onRevealAction = vi.fn();
    inLesson(<FinancialStatementBridge {...bridgeProps} targetStepId="opex" onAction={onRevealAction} />);
    fireEvent.click(screen.getByRole("button", { name: /Show me the answer/i }));
    expect(onRevealAction).toHaveBeenLastCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "reveal_answer",
        outputs: { revealed: 1 },
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// LessonAssessmentCard
// ---------------------------------------------------------------------------

describe("LessonAssessmentCard", () => {
  function answerAll() {
    fireEvent.click(screen.getByRole("radio", { name: /The costs of debt and equity/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: /^Answer to question 2/ }), { target: { value: "3.75" } });
  }

  it("tracks progress with numbered pills and submits every answer once", () => {
    const onAction = vi.fn();
    render(<LessonAssessmentCard {...assessmentProps} onAction={onAction} />);
    const submit = screen.getByRole("button", { name: "Submit Lesson Test" });
    expect(submit).toBeDisabled();
    expect(screen.getByRole("button", { name: "Question 1: not answered" })).toBeInTheDocument();

    answerAll();
    expect(screen.getByRole("button", { name: "Question 1: answered" })).toHaveAttribute("data-progress", "answered");
    expect(screen.getByText("%", { selector: "[data-unit]" })).toBeInTheDocument();
    fireEvent.click(submit);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("submit_lesson_assessment", {
      lessonId: LESSON.lessonId,
      assessmentId: "asmt-1",
      answers: [
        { questionId: "q1", selectedOptionId: "a" },
        { questionId: "q2", numericValue: 3.75 },
      ],
    });
    expect(screen.getByRole("button", { name: "Submitted" })).toBeDisabled();
    expect(screen.getByText("Grading your answers…")).toBeInTheDocument();
  });

  it("reveals a patient hint on request", () => {
    render(<LessonAssessmentCard {...assessmentProps} />);
    const toggles = screen.getAllByRole("button", { name: "Hint" });
    expect(toggles).toHaveLength(2);
    expect(screen.queryByText("Think about how the firm is financed.")).toBeNull();
    fireEvent.click(toggles[0]);
    expect(screen.getByRole("button", { name: "Hide hint" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Think about how the firm is financed.")).toBeInTheDocument();
  });

  it("shows the amber score ring, the rationales and the remediation loop for a failed test", () => {
    const onAction = vi.fn();
    const { container } = inLesson(<LessonAssessmentCard {...assessmentProps} onAction={onAction} />, {
      assessmentResults: { "asmt-1": failedResult },
    });
    const ring = screen.getByRole("img", { name: "Score 50%, pass mark 75%: needs review" });
    expect(ring).toHaveAttribute("data-score-ring", "debt");
    expect(container.querySelector("[data-ring-arc]")).toHaveAttribute("stroke", "var(--fin-debt)");
    expect(screen.getByRole("region", { name: "Test result" })).toHaveTextContent(
      "Not yet: 1 of 2 right (50%). You need 75% to pass.",
    );
    expect(screen.getByRole("button", { name: "Question 2: missed" })).toHaveAttribute("data-progress", "missed");
    expect(screen.getByRole("button", { name: "Question 1: correct" })).toBeInTheDocument();
    expect(screen.getByText("5% × (1 − 0.25) = 3.75%.")).toBeInTheDocument();
    expect(container.querySelector('[data-feedback="missed"]')).toHaveTextContent("Expected: 3.75 %");
    // The graded answers stay visible and locked.
    expect(screen.getByRole("spinbutton", { name: /^Answer to question 2/ })).toHaveValue(4);
    expect(screen.getByRole("spinbutton", { name: /^Answer to question 2/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Submit Lesson Test" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Review weak concept: Cost of debt" }));
    expect(onAction).toHaveBeenCalledWith("remediate_concept", { lessonId: LESSON.lessonId, stepId: "step-kd" });
    fireEvent.click(screen.getByRole("button", { name: "Retake test" }));
    expect(onAction).toHaveBeenCalledWith("start_lesson_assessment", { lessonId: LESSON.lessonId });
    expect(screen.queryByRole("button", { name: "Continue to Next Lesson" })).toBeNull();
  });

  it("shows the emerald ring and Continue to Next Lesson for a pass", () => {
    const onContinue = vi.fn();
    inLesson(<LessonAssessmentCard {...assessmentProps} onAction={vi.fn()} />, {
      assessmentResults: { "asmt-1": passedResult },
      onContinue,
    });
    expect(screen.getByRole("img", { name: "Score 100%, pass mark 75%: passed" })).toHaveAttribute("data-score-ring", "cash");
    expect(screen.getByRole("region", { name: "Test result" })).toHaveTextContent("Mastery reached: 2 of 2 right (100%).");
    expect(screen.queryByRole("button", { name: /Review weak concept/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Next Lesson" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("ignores a result for another test", () => {
    inLesson(<LessonAssessmentCard {...assessmentProps} />, { assessmentResults: { other: failedResult } });
    expect(screen.queryByRole("region", { name: "Test result" })).toBeNull();
    expect(screen.getByRole("button", { name: "Submit Lesson Test" })).toBeInTheDocument();
  });

  it("collectAnswers and remediationSteps", () => {
    expect(collectAnswers(assessmentProps.questions, { q1: "b", q2: "abc" })).toEqual([
      { questionId: "q1", selectedOptionId: "b" },
    ]);
    expect(collectAnswers(assessmentProps.questions, { q2: " -1.5 " })).toEqual([{ questionId: "q2", numericValue: -1.5 }]);
    expect(remediationSteps(failedResult, assessmentProps.questions)).toEqual([{ stepId: "step-kd", topic: "Cost of debt" }]);
    expect(
      remediationSteps({ ...failedResult, remediation_step_ids: [] }, assessmentProps.questions).map((step) => step.stepId),
    ).toEqual(["step-kd"]);
  });
});

// ---------------------------------------------------------------------------
// Upgraded widgets
// ---------------------------------------------------------------------------

describe("ValuationCalculator upgrade", () => {
  it("shows gradient KPI cards with live deltas against the course values", () => {
    render(<ValuationCalculator {...calculatorProps} />);
    const wacc = screen.getByTestId("output-wacc");
    expect(wacc).toHaveAttribute("data-accent", "equity");
    expect(wacc.querySelector("[data-delta]")).toBeNull();
    fireEvent.change(screen.getByRole("slider", { name: "Tax rate" }), { target: { value: "0" } });
    // WACC 8.125 -> 8.5: +0.38 pts, bad news for a cost.
    expect(wacc).toHaveTextContent("8.5%+0.38 pts vs. course values");
    expect(wacc.querySelector("[data-delta]")).toHaveAttribute("data-delta", "bad");
    // The cost of equity does not depend on the tax rate.
    expect(screen.getByTestId("output-costOfEquity").querySelector("[data-delta]")).toBeNull();
  });

  it("keeps the KaTeX formula and the scenario follow-up", () => {
    const onAction = vi.fn();
    const { container } = render(<ValuationCalculator {...calculatorProps} onAction={onAction} />);
    expect(container.querySelector("[data-latex] .katex-display")).not.toBeNull();
    expect(container.querySelector("[data-latex-fallback]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ask Tutor about this scenario" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toBe("ask_scenario_followup");
  });

  it("shares a slider move with the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<ValuationCalculator {...calculatorProps} onAction={onAction} />);
    expect(screen.queryByRole("button", { name: "Share with Tutor" })).toBeNull();
    fireEvent.change(screen.getByRole("slider", { name: "Debt ratio" }), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "ValuationCalculator", "slider_change");
    expect(context.summary).toMatch(/^You set Debt ratio to 45% → WACC fell to [\d.]+% \(from 8\.13%\)\.$/);
    expect(context.inputs.debtRatio).toBe(45);
    expect(context.inputs.taxRate).toBe(25);
    expect(context.outputs.wacc).toBeCloseTo(0.55 * 10 + 0.45 * 3.75, 10);
    expect(context.baselineOutputs?.wacc).toBeCloseTo(8.125, 10);
  });

  it("outputDelta and lowerIsBetter", () => {
    expect(outputDelta("%", 8.5, 8.125)).toEqual({ delta: 0.375, unit: " pts" });
    expect(outputDelta("$", 110, 100)).toEqual({ delta: 10, unit: "%" });
    expect(outputDelta("$", 5, 0)).toEqual({ delta: 5, unit: " $" });
    expect(outputDelta("", null, 1)).toBeNull();
    expect(lowerIsBetter({ key: "wacc", formulaKey: "wacc" })).toBe(true);
    expect(lowerIsBetter({ key: "ke", formulaKey: "costOfEquity" })).toBe(true);
    expect(lowerIsBetter({ key: "npv", formulaKey: "npv" })).toBe(false);
  });
});

describe("SensitivityMatrix upgrade", () => {
  it("diverges from the base case: emerald above, coral below, paper at the base", () => {
    const { container } = render(<SensitivityMatrix {...matrixProps} />);
    const cell = (value: string) =>
      Array.from(container.querySelectorAll("td")).find((td) => td.textContent === value) as HTMLElement;
    expect(cell("45")).toHaveAttribute("data-tone", "up");
    expect(cell("45").getAttribute("style")).toContain("var(--fin-cash) 50%");
    expect(cell("25")).toHaveAttribute("data-tone", "down");
    expect(cell("25").getAttribute("style")).toContain("var(--fin-risk) 50%");
    expect(cell("33")).toHaveAttribute("data-tone", "base");
    expect(cell("33")).toHaveAttribute("data-base", "true");
  });

  it("inspects a clicked cell against the base case and reports it inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<SensitivityMatrix {...matrixProps} onAction={onAction} />);
    const cell = screen.getByRole("button", { name: "WACC (%) 9, Growth (%) 2: Value per share ($) 25" });
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("matrix-selection")).toHaveTextContent("−8 $ vs. base case");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "SensitivityMatrix", "scenario_select");
    expect(context.inputs).toEqual({ rowAxis: "WACC", rowValue: 9, colAxis: "Growth", colValue: 2 });
    expect(context.outputs).toEqual({ value: 25, metric: "Value per share ($)" });
    expect(context.baselineOutputs).toEqual({ value: 33, metric: "Value per share ($)" });
    expect(context.summary).toBe(
      "You picked WACC 9% and Growth 2% → Value per share 25 $ (−8 $ vs. the base case 33).",
    );
  });

  it("divergingTone and heatColor", () => {
    expect(divergingTone(45, 33, 25, 45)).toEqual({ tone: "up", strength: 1 });
    expect(divergingTone(29, 33, 25, 45)).toEqual({ tone: "down", strength: 0.5 });
    expect(divergingTone(33, 33, 25, 45)).toEqual({ tone: "base", strength: 0 });
    expect(heatColor({ tone: "base", strength: 0 })).toBe("var(--paper)");
    expect(heatColor({ tone: "down", strength: 0.5 })).toBe("color-mix(in srgb, var(--fin-risk) 29%, var(--paper))");
  });
});

describe("CorporateLifeCycleMap upgrade", () => {
  it("gives each stage its own color, startup violet to decline coral", () => {
    expect(LIFECYCLE_STAGES.map((stage) => STAGE_ACCENT[stage])).toEqual([
      "growth",
      "equity",
      "structure",
      "cash",
      "debt",
      "risk",
    ]);
    const { container } = render(<CorporateLifeCycleMap {...lifeCycleProps} />);
    const bands = Array.from(container.querySelectorAll("rect[data-stage-band]"));
    expect(bands.map((band) => band.getAttribute("fill"))).toEqual(
      LIFECYCLE_STAGES.map((stage) => `var(--fin-${STAGE_ACCENT[stage]}-bg)`),
    );
    expect(screen.getByRole("img", { name: /Revenue and cash flow across the corporate life cycle/ })).toHaveAccessibleName(
      /Highlighted: High growth\./,
    );
  });

  it("selects a stage with the keyboard-reachable stage buttons and reports it inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<CorporateLifeCycleMap {...lifeCycleProps} onAction={onAction} />);
    const stage = screen.getByRole("button", { name: "Startup" });
    fireEvent.click(stage);
    expect(stage).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("stage-detail")).toHaveTextContent(/negative cash flow/);
    fireEvent.click(screen.getByRole("button", { name: "High growth" }));
    expect(screen.getByTestId("stage-detail")).toHaveTextContent("Growth firms lean on equity.");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const context = sentReport(onAction, "CorporateLifeCycleMap", "stage_select");
    expect(context.inputs).toEqual({ stage: "high_growth", focus: "financing" });
    expect(context.outputs).toEqual({ activeStages: "high_growth", headline: "Equity first", keyMetric: "Debt ratio 10%" });
    expect(context.summary).toBe(
      "You selected the High growth stage (focus: Financing); this lesson's firm sits in High growth.",
    );
  });
});

describe("FormulaBreakdownCard upgrade", () => {
  it("shows the formula in a violet box and explains a clicked variable chip", () => {
    const { container } = render(<FormulaBreakdownCard {...formulaProps} />);
    const box = container.querySelector("[data-formula-box]");
    expect(box?.className).toContain("bg-fin-growth-bg");
    expect(box?.querySelector(".katex-display")).not.toBeNull();
    const chip = screen.getByRole("button", { name: "g: Terminal growth" });
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("variable-detail")).toHaveTextContent("Terminal growth: Long-run growth rate In the example it is 3%.");
    expect(container.querySelector('tr[data-focused="true"]')).toHaveTextContent("g");
    fireEvent.click(chip);
    expect(screen.queryByTestId("variable-detail")).toBeNull();
    expect(container.querySelector("[data-worked-example]")).toHaveTextContent("Worked example");
  });

  it("asks the tutor about a variable inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<FormulaBreakdownCard {...formulaProps} onAction={onAction} />);
    expect(screen.queryByRole("button", { name: "Ask Tutor about this variable" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "FCF_n: Final-year free cash flow" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask Tutor about this variable" }));
    const context = sentReport(onAction, "FormulaBreakdownCard", "scenario_select");
    expect(context.inputs).toEqual({ symbol: "FCF_n", variable: "Final-year free cash flow" });
    expect(context.outputs).toEqual({ exampleValue: 100, unit: "$ m" });
    expect(context.summary).toBe(
      "You opened FCF_n (Final-year free cash flow) in Gordon growth terminal value: Cash flow in year n; in the example it is 100 $ m.",
    );
  });
});

describe("FinancialComparisonTable upgrade", () => {
  it("draws proportional micro-bars and tints the highlight column", () => {
    const { container } = render(<FinancialComparisonTable {...tableProps} />);
    const widths = Array.from(container.querySelectorAll("[data-micro-bar]")).map((node) => node.getAttribute("data-micro-bar"));
    expect(widths).toEqual(["100", "100", "50", "20"]);
    expect(screen.getByRole("cell", { name: "1,000" })).toHaveClass("font-mono", "tabular-nums", "text-right");
    expect(screen.getByRole("columnheader", { name: /Market/ }).className).toContain("bg-fin-structure-ink");
    expect(columnMaxima(tableProps.columns, tableProps.rows)).toEqual({ book: 500, market: 1000 });
    expect(microBarWidth(-200, 1000)).toBe(20);
    expect(microBarWidth(5, undefined)).toBe(0);
  });
});

describe("ConceptQuizCard upgrade", () => {
  it("offers a patient hint before the answer, without giving it away", () => {
    render(<ConceptQuizCard {...quizProps} />);
    const toggle = screen.getByRole("button", { name: "Hint" });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide hint" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(patientHint("Risk and return"))).toBeInTheDocument();
    expect(patientHint("Risk and return")).not.toMatch(/market/i);
    fireEvent.click(screen.getByRole("button", { name: /Market risk/ }));
    expect(screen.queryByRole("button", { name: /hint/i })).toBeNull();
  });

  it("colors the feedback tiles and reports the check to the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<ConceptQuizCard {...quizProps} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: /Total risk/ }));
    expect(screen.getByRole("status")).toHaveAttribute("data-feedback", "missed");
    const missedBtn = screen.getByRole("button", { name: /Total risk/ });
    const rightBtn = screen.getByRole("button", { name: /Market risk/ });
    expect(missedBtn.className).toContain("border-fin-risk-border");
    expect(missedBtn.className).toContain("text-[var(--ink)]");
    expect(rightBtn.className).toContain("border-fin-cash-border");
    expect(rightBtn.className).toContain("text-[var(--ink)]");
    const context = sentReport(onAction, "ConceptQuizCard", "quiz_answer");
    expect(context.inputs).toEqual({ selectedOptionId: "a", topic: "Risk and return" });
    expect(context.outputs).toEqual({ result: "missed", answerOptionId: "b" });
    expect(screen.getByRole("button", { name: "Sent to tutor" })).toBeDisabled();
  });

  it("does not report a check in free-form chat", () => {
    const onAction = vi.fn();
    render(<ConceptQuizCard {...quizProps} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: /Market risk/ }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveAttribute("data-feedback", "correct");
  });
});

describe("evidence widgets", () => {
  it("keep inspect_chunk and the safe links", () => {
    const onAction = vi.fn();
    render(<SourceCitationCard {...citationProps} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
    expect(onAction).toHaveBeenCalledWith("inspect_chunk", { chunkId: "chunk-slide-22" });
    expect(screen.getByRole("link", { name: /Open source/ })).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("color each excerpt by its source kind and drop an unsafe link", () => {
    const { container } = render(<ExcerptComparisonPanel {...excerptProps} />);
    const items = Array.from(container.querySelectorAll("li[data-excerpt-kind]")) as HTMLElement[];
    expect(items.map((item) => item.style.borderLeftColor)).toEqual(["var(--fin-equity)", "var(--fin-growth)"]);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent)).toEqual([
      "market risk",
      "Market risk",
    ]);
  });

  it("show one slide image and no extra images in the frame", () => {
    render(<SlideDeckViewer {...slideProps} />);
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("show the lecture part in violet", () => {
    render(<LectureVideoCard {...lectureProps} />);
    expect(screen.getByTestId("lecture-part").className).toContain("text-fin-growth-ink");
  });
});

// ---------------------------------------------------------------------------
// The V2-M9 audit (v2 SPEC 10): light and dark contrast, ARIA and keyboard access on all 17 widgets
// ---------------------------------------------------------------------------

const WIDGET_DIR = resolve(__dirname, "../components/widgets");

/** Everything a widget draws with: the 17 widgets, their shared parts and the Share with Tutor bar. */
const WIDGET_SOURCES = [
  ...readdirSync(WIDGET_DIR)
    .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
    .map((file) => resolve(WIDGET_DIR, file)),
  resolve(__dirname, "../components/studio/WidgetInteractionBar.tsx"),
].map((file) => ({ file: basename(file), text: readFileSync(file, "utf8") }));

/** `top` at `alpha` over `base`, as a browser composites a translucent fill. */
function over(top: string, base: string, alpha: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(index, index + 2), 16);
  return `#${[1, 3, 5]
    .map((index) => Math.round(alpha * channel(top, index) + (1 - alpha) * channel(base, index)))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Text shades that may sit on any surface a widget paints. */
const BODY_TEXT = ["ink", "ink-2", "muted", "blue", "blue-deep", "positive", ...FIN_ACCENTS.map((a) => `fin-${a}-ink`)];
/** Text shades that only ever sit on their own fill: the primary button and the highlighted table header. */
const TEXT_ON_FILL: Record<string, string[]> = {
  "on-fill": ["fill", "fill-hover", "fill-active"],
  paper: ["fin-structure-ink"],
};
/** Backgrounds that never hold text: bars, dots, slider tracks and hairlines. */
const MARKS = ["line", "track", ...FIN_ACCENTS.map((a) => `fin-${a}`)];
/** Opaque backgrounds that do hold text. */
const OPAQUE_SURFACES = ["paper", "wash", "blue-wash", ...FIN_ACCENTS.map((a) => `fin-${a}-bg`)];
/** Elevated dark neutral surfaces audited for WCAG AA text and 3:1 focus-ring contrast. */
const DARK_ELEVATED_SURFACES = ["frame", "pane", "raised", "track", "chosen"] as const;

/** The text shades the widget sources use, from their `text-…` utilities. */
function textShades(): string[] {
  const found = new Set<string>();
  for (const { text } of WIDGET_SOURCES) {
    for (const match of text.matchAll(/\btext-(?:\[var\(--([a-z0-9-]+)\)\]|(fin-[a-z]+(?:-[a-z]+)?)\b)/g)) {
      found.add(match[1] ?? match[2]);
    }
  }
  return [...found].sort();
}

/** The backgrounds the widget sources paint, from their `bg-…` utilities, each with its opacity. */
function backgrounds(): Array<{ token: string; alpha: number }> {
  const found = new Map<string, { token: string; alpha: number }>();
  const pattern = /\bbg-(?:\[var\(--([a-z0-9-]+)\)\]|(fin-[a-z]+(?:-[a-z]+)?))(?:\/(?:\[([0-9.]+)\]|(\d+)))?/g;
  for (const { text } of WIDGET_SOURCES) {
    for (const match of text.matchAll(pattern)) {
      const token = match[1] ?? match[2];
      const alpha = match[3] ? Number(match[3]) : match[4] ? Number(match[4]) / 100 : 1;
      found.set(`${token}@${alpha}`, { token, alpha });
    }
  }
  return [...found.values()];
}

describe("widget colors in the light and dark themes", () => {
  const light = hexTokens(cssBlock(":root {"));
  const themes = { light, dark: { ...light, ...hexTokens(cssBlock('html[data-theme="dark"] {')) } };
  const fills = Object.values(TEXT_ON_FILL).flat();

  it("come only from theme tokens: no color literal and no fixed palette utility", () => {
    const literal = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i;
    const palette =
      /\b(?:text|bg|border|ring|fill|stroke|outline|accent|decoration|from|via|to)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/;
    const named = /\b(?:fill|stroke|color|background(?:Color)?)\s*[=:]\s*["'](?:white|black|red|green|blue|gr[ae]y)["']/;
    for (const { file, text } of WIDGET_SOURCES) {
      for (const [number, line] of text.split("\n").entries()) {
        const where = `${file}:${number + 1}: ${line.trim()}`;
        expect(literal.test(line), where).toBe(false);
        expect(palette.test(line), where).toBe(false);
        expect(named.test(line), where).toBe(false);
      }
    }
  });

  it("use only text shades and backgrounds this audit knows", () => {
    expect(textShades().filter((shade) => !BODY_TEXT.includes(shade) && !(shade in TEXT_ON_FILL))).toEqual([]);
    for (const { token, alpha } of backgrounds()) {
      if (MARKS.includes(token) || fills.includes(token)) {
        expect(alpha, token).toBe(1);
      } else if (alpha === 1) {
        expect(OPAQUE_SURFACES, token).toContain(token);
      } else {
        // A translucent wash is a faint tint of a shade the theme defines.
        expect(alpha, token).toBeLessThanOrEqual(0.7);
        expect(light[token], token).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it.each(["light", "dark"] as const)("keep every text shade at WCAG AA on every surface in the %s theme", (theme) => {
    const tokens = themes[theme];
    const surfaces = new Map<string, string>(OPAQUE_SURFACES.map((token) => [token, tokens[token]]));
    if (theme === "dark") {
      for (const surface of DARK_ELEVATED_SURFACES) {
        surfaces.set(surface, tokens[surface]);
      }
    }
    for (const { token, alpha } of backgrounds()) {
      if (alpha < 1) surfaces.set(`${token}/${alpha} on paper`, over(tokens[token], tokens.paper, alpha));
    }
    const failures: string[] = [];
    for (const shade of BODY_TEXT) {
      for (const [surface, color] of surfaces) {
        const ratio = contrast(tokens[shade], color);
        if (ratio < 4.5) failures.push(`${shade} on ${surface}: ${ratio.toFixed(2)}`);
      }
    }
    for (const [shade, ownFills] of Object.entries(TEXT_ON_FILL)) {
      for (const fill of ownFills) {
        const ratio = contrast(tokens[shade], tokens[fill]);
        if (ratio < 4.5) failures.push(`${shade} on ${fill}: ${ratio.toFixed(2)}`);
      }
    }
    if (theme === "dark") {
      for (const shade of ["faint", "pink"] as const) {
        for (const surface of ["paper", ...DARK_ELEVATED_SURFACES] as const) {
          const ratio = contrast(tokens[shade], tokens[surface]);
          if (ratio < 4.5) failures.push(`${shade} on ${surface}: ${ratio.toFixed(2)}`);
        }
      }
      for (const shade of ["on-fill-muted", "on-fill-faint"] as const) {
        for (const fill of ["fill", "fill-hover", "fill-active"] as const) {
          const ratio = contrast(tokens[shade], tokens[fill]);
          if (ratio < 4.5) failures.push(`${shade} on ${fill}: ${ratio.toFixed(2)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it.each(["light", "dark"] as const)("keep a matrix cell readable at its strongest heat in the %s theme", (theme) => {
    const tokens = themes[theme];
    const bases = theme === "dark" ? (["paper", "raised"] as const) : (["paper"] as const);
    for (const tone of ["up", "down"] as const) {
      const mixed = /^color-mix\(in srgb, var\(--([a-z-]+)\) (\d+)%, var\(--paper\)\)$/.exec(heatColor({ tone, strength: 1 }));
      expect(mixed).not.toBeNull();
      const mixToken = mixed![1];
      const mixAlpha = Number(mixed![2]) / 100;
      for (const base of bases) {
        const cell = over(tokens[mixToken], tokens[base], mixAlpha);
        expect(contrast(tokens.ink, cell), `${tone} on ${base}`).toBeGreaterThanOrEqual(4.5);
        // The cell's button adds a 5% ink wash on hover.
        expect(contrast(tokens.ink, over(tokens.ink, cell, 0.05)), `${tone} hover on ${base}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it.each(["light", "dark"] as const)("keep the focus ring at 3:1 on every surface in the %s theme", (theme) => {
    const tokens = themes[theme];
    expect(CSS).toMatch(/:focus-visible \{\s*outline: 2px solid var\(--blue\);/);
    expect(CSS).toMatch(/button:focus-visible \{\s*outline: 2px solid var\(--ink\);/);
    const surfaces = theme === "dark" ? [...OPAQUE_SURFACES, ...DARK_ELEVATED_SURFACES] : OPAQUE_SURFACES;
    for (const ring of ["blue", "ink"]) {
      for (const surface of surfaces) {
        expect(contrast(tokens[ring], tokens[surface]), `${ring} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it.each(["light", "dark"] as const)(
    "draws the distribution's ±1σ band and tail-risk zone at 3:1 against the card in the %s theme (WCAG 1.4.11)",
    (theme) => {
      const tokens = themes[theme];
      const { container } = render(<DistributionChart {...distributionProps} />);
      /** The hex of the token a `var(--token)` attribute names, in this theme. */
      const colorOf = (value: string | null | undefined, what: string): string => {
        const token = /^var\(--([a-z0-9-]+)\)$/.exec(value ?? "")?.[1] ?? "";
        expect(tokens[token], `${what}: ${String(value)}`).toMatch(/^#[0-9a-f]{6}$/);
        return tokens[token];
      };
      const regions = [
        { area: "sigma-band", ink: "fin-cash-ink" },
        { area: "tail-risk", ink: "fin-risk-ink" },
      ];
      const leans: string[] = [];
      for (const { area, ink } of regions) {
        const path = container.querySelector(`path[data-area="${area}"]`);
        // The region's edge: a solid outline, at 3:1 on the card.
        const outline = colorOf(path?.getAttribute("stroke"), `${area} outline`);
        expect(outline).toBe(tokens[ink]);
        expect(Number(path?.getAttribute("stroke-width")), area).toBeGreaterThanOrEqual(1.5);
        expect(path, area).not.toHaveAttribute("stroke-dasharray");
        expect(contrast(outline, tokens.paper), `${area} outline on paper`).toBeGreaterThanOrEqual(3);

        // Its body: a hatch of lines at 3:1 on the card and on the faint tint under them.
        const patternId = /^url\(#(.+)\)$/.exec(path?.getAttribute("fill") ?? "")?.[1] ?? "";
        const pattern = container.querySelector(`pattern[id="${patternId}"]`);
        expect(pattern, `${area} pattern`).not.toBeNull();
        const tint = pattern?.querySelector("rect");
        const hatch = pattern?.querySelector("line");
        const line = colorOf(hatch?.getAttribute("stroke"), `${area} hatch`);
        const alpha = Number(tint?.getAttribute("fill-opacity"));
        expect(alpha).toBeGreaterThan(0);
        expect(alpha).toBeLessThan(1);
        const ground = over(colorOf(tint?.getAttribute("fill"), `${area} tint`), tokens.paper, alpha);
        expect(Number(hatch?.getAttribute("stroke-width")), area).toBeGreaterThanOrEqual(1.5);
        expect(contrast(line, tokens.paper), `${area} hatch on paper`).toBeGreaterThanOrEqual(3);
        expect(contrast(line, ground), `${area} hatch on its tint`).toBeGreaterThanOrEqual(3);
        // The tint alone is what failed: it stays far below 3:1, which is why the marks above carry the region.
        expect(contrast(ground, tokens.paper), `${area} tint on paper`).toBeLessThan(3);
        leans.push(pattern?.getAttribute("patternTransform") ?? "");
      }
      // The two regions are told apart without color: their hatches lean opposite ways.
      expect(new Set(leans).size).toBe(2);

      // The legend shows each region by its own marks: the same ink, at full strength.
      const swatches = Array.from(container.querySelectorAll('[data-swatch="fill"]'));
      expect(swatches).toHaveLength(2);
      for (const [index, swatch] of swatches.entries()) {
        const style = swatch.getAttribute("style") ?? "";
        expect(style, style).toContain(`border-color: var(--${regions[index]?.ink})`);
        expect(swatch.className).not.toMatch(/opacity-/);
      }
      // The chart keeps its text alternative.
      expect(container.querySelector('svg[data-chart="distribution"]')).toHaveAccessibleName();
    },
  );

  it("keeps the tail label of the distribution readable over the shaded tail", () => {
    const { container } = render(<DistributionChart {...distributionProps} />);
    const label = container.querySelector('text[data-label="tail"]');
    // A paper halo under the glyphs: the label can meet the tail when the mean is dragged to the threshold.
    expect(label).toHaveAttribute("stroke", "var(--paper)");
    expect(label).toHaveAttribute("paint-order", "stroke");
    expect(Number(label?.getAttribute("stroke-width"))).toBeGreaterThanOrEqual(3);
  });

  it("dims the shape of an unrelated concept card, never its text", () => {
    const { container } = render(<ConceptBreakdownMap {...conceptMapProps} />);
    const cards = Array.from(container.querySelectorAll<HTMLElement>("button[data-node]"));
    fireEvent.click(cards[0]);
    const dimmedShapes = container.querySelectorAll('rect[data-card][opacity="0.45"]');
    expect(dimmedShapes.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.className).not.toMatch(/\bopacity-/);
  });
});

/** The elements a keyboard reaches and works without any script. */
const NATIVE_CONTROLS = "button, a[href], input, select, textarea, summary";
const POINTER_PROPS = ["onClick", "onDoubleClick", "onMouseDown", "onMouseEnter", "onMouseOver", "onPointerDown", "onPointerEnter"];
const TRUE_FALSE = ["true", "false"];
/** The ARIA attributes a widget may carry and the values each takes (null: text, a number or ids). */
const ARIA_VALUES: Record<string, readonly string[] | null> = {
  "aria-atomic": TRUE_FALSE,
  "aria-busy": TRUE_FALSE,
  "aria-checked": [...TRUE_FALSE, "mixed"],
  "aria-controls": null,
  "aria-current": [...TRUE_FALSE, "page", "step", "location", "date", "time"],
  "aria-describedby": null,
  "aria-disabled": TRUE_FALSE,
  "aria-expanded": TRUE_FALSE,
  "aria-hidden": TRUE_FALSE,
  "aria-invalid": TRUE_FALSE,
  "aria-label": null,
  "aria-labelledby": null,
  "aria-live": ["polite", "assertive", "off"],
  "aria-pressed": [...TRUE_FALSE, "mixed"],
  "aria-required": TRUE_FALSE,
  "aria-roledescription": null,
  "aria-selected": TRUE_FALSE,
  "aria-valuemax": null,
  "aria-valuemin": null,
  "aria-valuenow": null,
  "aria-valuetext": null,
};
const ARIA_ID_REFS = ["aria-controls", "aria-describedby", "aria-labelledby"];
const ARIA_ROLES = ["alert", "group", "img", "list", "listitem", "note", "presentation", "region", "status"];
/** Roles that mean nothing to a listener without a name. */
const NAMED_ROLES = '[role="group"], [role="img"], [role="region"]';

/** The props React gave a DOM node: the only place its event handlers can be seen. */
function reactProps(element: Element): Record<string, unknown> {
  const key = Object.keys(element).find((name) => name.startsWith("__reactProps$"));
  return key ? (element as unknown as Record<string, Record<string, unknown>>)[key] : {};
}

function tagOf(element: Element): string {
  const marks = ["data-testid", "data-node", "data-label", "aria-label", "class"]
    .map((name) => (element.hasAttribute(name) ? `${name}="${element.getAttribute(name)?.slice(0, 60)}"` : ""))
    .filter(Boolean);
  return `<${element.tagName.toLowerCase()} ${marks.join(" ")}>`;
}

/** A widget as it stands in chat and as it stands inside a lesson, side by side in one document. */
function auditMount(name: WidgetName): HTMLElement {
  return render(
    <>
      <div data-mount="chat">{ALL_WIDGETS[name]()}</div>
      <LessonWidgetProvider value={LESSON}>
        <div data-mount="lesson">{ALL_WIDGETS[name]()}</div>
      </LessonWidgetProvider>
    </>,
  ).container;
}

describe("accessibility of every widget, in chat and inside a lesson", () => {
  it.each([...WIDGET_NAMES])("%s names every control", (name) => {
    const root = auditMount(name);
    const controls = Array.from(root.querySelectorAll(`${NATIVE_CONTROLS}, [tabindex], [role="button"], [role="slider"]`));
    for (const control of controls) expect(control, tagOf(control)).toHaveAccessibleName();
    for (const named of Array.from(root.querySelectorAll(NAMED_ROLES))) expect(named, tagOf(named)).toHaveAccessibleName();
  });

  it.each([...WIDGET_NAMES])("%s keeps every control in the tab order, with its focus ring", (name) => {
    const root = auditMount(name);
    for (const element of Array.from(root.querySelectorAll("[tabindex]"))) {
      expect(element.getAttribute("tabindex"), tagOf(element)).toBe("0");
    }
    for (const element of Array.from(root.querySelectorAll("*"))) {
      expect(element.getAttribute("class") ?? "", tagOf(element)).not.toMatch(/(^|[\s:])outline-(none|hidden|0)(\s|$)/);
    }
    // Nothing a keyboard can reach is hidden from a screen reader.
    for (const hidden of Array.from(root.querySelectorAll('[aria-hidden="true"]'))) {
      expect(hidden.querySelector(`${NATIVE_CONTROLS}, [tabindex]`), tagOf(hidden)).toBeNull();
    }
  });

  it.each([...WIDGET_NAMES])("%s gives every pointer target a keyboard equivalent", (name) => {
    const root = auditMount(name);
    const elements = Array.from(root.querySelectorAll("*"));
    // The audit reads React's own props; if React stops exposing them, fail instead of passing blind.
    expect(elements.some((element) => Object.keys(reactProps(element)).length > 0)).toBe(true);
    const marks = elements.filter(
      (element) =>
        POINTER_PROPS.some((prop) => typeof reactProps(element)[prop] === "function") &&
        !element.matches(NATIVE_CONTROLS),
    );
    // Only a chart's marks take the pointer without being controls, and a toggle button mirrors each one:
    // clicking a mark presses a button, and different marks press different buttons.
    for (const mount of Array.from(root.querySelectorAll("[data-mount]"))) {
      const pressed = marks
        .filter((mark) => mount.contains(mark))
        .map((mark) => {
          expect(mark.closest("svg"), tagOf(mark)).not.toBeNull();
          fireEvent.click(mark);
          const toggles = Array.from(mount.querySelectorAll("button[aria-pressed]"));
          return toggles.findIndex((toggle) => toggle.getAttribute("aria-pressed") === "true");
        });
      expect(pressed).not.toContain(-1);
      if (pressed.length > 1) expect(new Set(pressed).size).toBeGreaterThan(1);
    }
  });

  // A scroller that holds no control of its own is a tab stop exactly while it has something to scroll: always
  // reachable from the keyboard when its content overflows, and never a stop where no key does anything. jsdom
  // lays nothing out (every width is 0), so the overflow is staged: the scrollers report `layout.content` as
  // their scrollWidth over a pane of `layout.pane`, and `resize()` is the browser's ResizeObserver firing.
  describe("whatever scrolls sideways", () => {
    const SCROLLERS = ".overflow-x-auto, .overflow-auto";
    const layout = { content: 0, pane: 0 };
    const observers: { callback: () => void; connected: boolean }[] = [];

    function stageLayout(content: number, pane: number) {
      Object.assign(layout, { content, pane });
      const widthOf = (element: HTMLElement, width: number) => (element.matches(SCROLLERS) ? width : 0);
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
        return widthOf(this, layout.content);
      });
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
        return widthOf(this, layout.pane);
      });
      vi.stubGlobal(
        "ResizeObserver",
        class {
          private readonly entry: (typeof observers)[number];
          constructor(callback: () => void) {
            this.entry = { callback, connected: true };
            observers.push(this.entry);
          }
          observe() {}
          unobserve() {}
          disconnect() {
            this.entry.connected = false;
          }
        },
      );
    }

    function resize(content: number) {
      layout.content = content;
      act(() => {
        for (const observer of observers) if (observer.connected) observer.callback();
      });
    }

    /** The scrollers the keyboard can only reach through a tab stop of their own. */
    function bareScrollers(root: HTMLElement): Element[] {
      return Array.from(root.querySelectorAll(SCROLLERS)).filter((scroller) => !scroller.querySelector(NATIVE_CONTROLS));
    }

    afterEach(() => {
      observers.length = 0;
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it.each([...WIDGET_NAMES])("%s adds no tab stop to a scroller with nothing to scroll", (name) => {
      const root = auditMount(name);
      for (const scroller of bareScrollers(root)) {
        expect(scroller, tagOf(scroller)).not.toHaveAttribute("tabindex");
        expect(scroller, tagOf(scroller)).not.toHaveAttribute("role");
      }
      // Nor when its content fits a pane the browser did lay out.
      cleanup();
      stageLayout(300, 300);
      for (const scroller of bareScrollers(auditMount(name))) {
        expect(scroller, tagOf(scroller)).not.toHaveAttribute("tabindex");
        expect(scroller, tagOf(scroller)).not.toHaveAttribute("role");
      }
    });

    it.each([...WIDGET_NAMES])("%s lets the keyboard reach a scroller that overflows, for as long as it does", (name) => {
      stageLayout(900, 300);
      const root = auditMount(name);
      const scrollers = bareScrollers(root);
      for (const scroller of scrollers) {
        expect(scroller, tagOf(scroller)).toHaveAttribute("tabindex", "0");
        expect(scroller, tagOf(scroller)).toHaveAttribute("role", "group");
        expect(scroller, tagOf(scroller)).toHaveAccessibleName();
      }
      // The pane widens until everything fits: the stops go, and they come back when it narrows again.
      resize(300);
      for (const scroller of scrollers) expect(scroller, tagOf(scroller)).not.toHaveAttribute("tabindex");
      resize(900);
      for (const scroller of scrollers) {
        expect(scroller, tagOf(scroller)).toHaveAttribute("tabindex", "0");
        expect(scroller, tagOf(scroller)).toHaveAccessibleName();
      }
    });

    it("covers the widgets that scroll with no control inside: charts, tables and formulas", () => {
      stageLayout(900, 300);
      const named = (name: WidgetName) =>
        bareScrollers(auditMount(name)).map((scroller) => scroller.getAttribute("aria-label"));
      expect(named("DistributionChart")).toContain("Distribution chart");
      cleanup();
      expect(named("CompoundGrowthVisualizer")).toContain("Growth chart");
      cleanup();
      expect(named("FinancialComparisonTable")).toContain("Comparison table");
      cleanup();
      expect(named("FormulaBreakdownCard")).toEqual(expect.arrayContaining(["Formula", "Variables table"]));
    });
  });

  it.each([...WIDGET_NAMES])("%s uses valid ARIA whose references resolve", (name) => {
    const root = auditMount(name);
    for (const element of Array.from(root.querySelectorAll("*"))) {
      for (const { name: attribute, value } of Array.from(element.attributes)) {
        const where = `${tagOf(element)} ${attribute}="${value}"`;
        if (attribute === "role") expect(ARIA_ROLES, where).toContain(value);
        if (!attribute.startsWith("aria-")) continue;
        expect(Object.keys(ARIA_VALUES), where).toContain(attribute);
        const allowed = ARIA_VALUES[attribute];
        if (allowed) expect(allowed, where).toContain(value);
        else expect(value.trim(), where).not.toBe("");
        if (ARIA_ID_REFS.includes(attribute)) {
          for (const id of value.trim().split(/\s+/)) {
            expect(root.querySelectorAll(`[id="${id}"]`).length, where).toBe(1);
          }
        }
        if (attribute === "aria-pressed" || attribute === "aria-expanded") expect(element.tagName, where).toBe("BUTTON");
      }
    }
    for (const label of Array.from(root.querySelectorAll("label[for]"))) {
      expect(root.querySelectorAll(`[id="${label.getAttribute("for")}"]`).length, tagOf(label)).toBe(1);
    }
    // Two copies of a widget share no id.
    const ids = Array.from(root.querySelectorAll("[id]"), (element) => element.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it.each([...WIDGET_NAMES])("%s marks up its images, tables and sliders", (name) => {
    const root = auditMount(name);
    for (const image of Array.from(root.querySelectorAll("img"))) expect(image, tagOf(image)).toHaveAttribute("alt");
    for (const table of Array.from(root.querySelectorAll("table"))) {
      expect(table).toHaveAccessibleName();
      for (const header of Array.from(table.querySelectorAll("th"))) {
        expect(["col", "row"], header.textContent ?? "").toContain(header.getAttribute("scope"));
      }
      for (const row of Array.from(table.querySelectorAll("tbody tr"))) {
        expect(row.querySelector('th[scope="row"]'), row.textContent ?? "").not.toBeNull();
      }
    }
    for (const slider of Array.from(root.querySelectorAll('input[type="range"]'))) {
      expect(slider.getAttribute("aria-valuetext")?.trim(), tagOf(slider)).toBeTruthy();
    }
  });
});
