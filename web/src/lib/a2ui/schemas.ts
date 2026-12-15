import { z } from "zod";

// Shared A2UI / RAG wire contract for the web client.
// Mirrors ragbot/a2ui_contract.py and the wire shapes in contract §1, §5-§8.
// Zod must stay 3.x (@a2ui/react peer ^3.25.76).

// ---------------------------------------------------------------------------
// §1 Protocol constants (same strings as the Python side)
// ---------------------------------------------------------------------------

export const PROTOCOL_VERSION = "1.0" as const;
export const BASIC_CATALOG_ID =
  "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" as const;
export const CUSTOM_CATALOG_ID =
  "https://ragbot.local/a2ui/v1_0/damodaran_catalog.json" as const;
export const SOURCES_SURFACE_ID = "sources-surface" as const;
export const WIDGETS_SURFACE_ID = "widgets-surface" as const;
// SPEC §5.3: the four free-form chat actions, then the six course-flow actions (v2 SPEC §7.3 added
// request_simpler_widget, the "I don't understand" action).
export const ACTION_NAMES = [
  "ask_scenario_followup",
  "explain_quiz_item",
  "inspect_chunk",
  "apply_module_filter",
  "report_widget_interaction",
  "advance_lesson_step",
  "start_lesson_assessment",
  "submit_lesson_assessment",
  "remediate_concept",
  "request_simpler_widget",
] as const;
export type ActionName = (typeof ACTION_NAMES)[number];
/** The course-flow actions; only their responses carry `course_action`. */
export const COURSE_ACTION_NAMES = [
  "report_widget_interaction",
  "advance_lesson_step",
  "start_lesson_assessment",
  "submit_lesson_assessment",
  "remediate_concept",
  "request_simpler_widget",
] as const satisfies readonly ActionName[];
export type CourseActionName = (typeof COURSE_ACTION_NAMES)[number];
export const BFF_ASSET_PREFIX = "/api/rag/api/assets/" as const;

export const PHASES = [
  "retrieving",
  "reranking",
  "generating",
  "composing_ui",
] as const;
export type Phase = (typeof PHASES)[number];

export const SOURCE_KINDS = ["slide", "transcript", "image"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const ERROR_KINDS = [
  "index_not_ready",
  "rerank_failed",
  "provider_unavailable",
  "missing_key",
  "ask_error",
  "internal",
] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

// ---------------------------------------------------------------------------
// Widget enums (contract §8 and plan Step 2). tests/test_contract_sync.py keeps every list below
// identical, in order, to ragbot/a2ui_contract.py and catalog/damodaran_catalog.json.
// ---------------------------------------------------------------------------

/** The 8 named ValuationCalculator presets, then the free-form "custom". */
export const CALCULATOR_PRESET_NAMES = [
  "wacc",
  "capm_beta",
  "dcf_tv",
  "npv_irr",
  "debt_tradeoff",
  "tvm_pv_fv",
  "bond_valuation",
  "fcff_reinvestment",
  "custom",
] as const;
export type CalculatorPreset = (typeof CALCULATOR_PRESET_NAMES)[number];

export const DIFFICULTIES = ["foundational", "applied", "exam"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** A mastery-test question's kind (QuestionKind in ragbot/ai/schemas.py). */
export const QUESTION_KINDS = ["mcq", "numeric", "case_mcq"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** A FinancialStatementBridge step: one start, moves, restated running totals, one final total. */
export const BRIDGE_STEP_KINDS = [
  "start",
  "add",
  "subtract",
  "subtotal",
  "total",
] as const;
export type BridgeStepKind = (typeof BRIDGE_STEP_KINDS)[number];

export const LIFECYCLE_STAGES = [
  "startup",
  "young_growth",
  "high_growth",
  "mature_growth",
  "mature_stable",
  "decline",
] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export const FOCUS_DIMENSIONS = [
  "assets",
  "financing",
  "dividend",
  "valuation",
  "risk",
] as const;
export type FocusDimension = (typeof FOCUS_DIMENSIONS)[number];

/** What a ConceptBreakdownMap card is: an input, a driver, the output, or a pitfall to avoid. */
export const CONCEPT_NODE_ROLES = ["input", "driver", "output", "pitfall"] as const;
export type ConceptNodeRole = (typeof CONCEPT_NODE_ROLES)[number];

/** The shape a DistributionChart starts from. */
export const DISTRIBUTION_PRESETS = ["normal", "fat_tails", "skewed_right", "skewed_left"] as const;
export type DistributionPreset = (typeof DISTRIBUTION_PRESETS)[number];

/** What a CompoundGrowthVisualizer shows: growth to a future value, discounting to a present value, or two rates. */
export const GROWTH_MODES = ["future_value", "present_value", "compare_rates"] as const;
export type GrowthMode = (typeof GROWTH_MODES)[number];

export const STATEMENT_VIEWER_MODES = ["explore", "spot_item", "fill_in", "what_if"] as const;
export type StatementViewerMode = (typeof STATEMENT_VIEWER_MODES)[number];

export const STATEMENT_ROW_ROLES = ["line", "subtotal", "total", "header"] as const;
export type StatementRowRole = (typeof STATEMENT_ROW_ROLES)[number];

export const PREDICT_CHECK_MODES = ["predict", "warmup", "diagnostic"] as const;
export type PredictCheckMode = (typeof PREDICT_CHECK_MODES)[number];

export const WIDGET_NAMES = [
  "SourceCitationCard",
  "SlideDeckViewer",
  "LectureVideoCard",
  "ExcerptComparisonPanel",
  "ValuationCalculator",
  "SensitivityMatrix",
  "FinancialComparisonTable",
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
] as const;
export type WidgetName = (typeof WIDGET_NAMES)[number];

/** How a learner used a widget (WidgetInteractionEvent.interaction_type, ragbot/course/models.py). */
export const INTERACTION_TYPES = [
  "slider_change",
  "scenario_select",
  "stage_select",
  "bridge_stage_click",
  "quiz_answer",
  "experiment_complete",
  "predict_answer",
  "classify_submit",
  "statement_spot",
  "statement_fill",
  "statement_what_if",
  "reveal_answer",
  "confusion_diagnosis",
  "warmup_submit",
  "detour_complete",
] as const;
export type InteractionType = (typeof INTERACTION_TYPES)[number];

// ---------------------------------------------------------------------------
// Enum schemas
// ---------------------------------------------------------------------------

export const SourceKindSchema = z.enum(SOURCE_KINDS);
export const PhaseSchema = z.enum(PHASES);
export const ActionNameSchema = z.enum(ACTION_NAMES);
export const CourseActionNameSchema = z.enum(COURSE_ACTION_NAMES);
export const InteractionTypeSchema = z.enum(INTERACTION_TYPES);
export const ErrorKindSchema = z.enum(ERROR_KINDS);
export const CalculatorPresetSchema = z.enum(CALCULATOR_PRESET_NAMES);
export const DifficultySchema = z.enum(DIFFICULTIES);
export const LifecycleStageSchema = z.enum(LIFECYCLE_STAGES);
export const FocusDimensionSchema = z.enum(FOCUS_DIMENSIONS);
export const WidgetNameSchema = z.enum(WIDGET_NAMES);
export const QuestionKindSchema = z.enum(QUESTION_KINDS);
export const BridgeStepKindSchema = z.enum(BRIDGE_STEP_KINDS);
export const ConceptNodeRoleSchema = z.enum(CONCEPT_NODE_ROLES);
export const DistributionPresetSchema = z.enum(DISTRIBUTION_PRESETS);
export const GrowthModeSchema = z.enum(GROWTH_MODES);
export const StatementViewerModeSchema = z.enum(STATEMENT_VIEWER_MODES);
export const StatementRowRoleSchema = z.enum(STATEMENT_ROW_ROLES);
export const PredictCheckModeSchema = z.enum(PREDICT_CHECK_MODES);

// ---------------------------------------------------------------------------
// Widget props (literal values only; names match catalog/damodaran_catalog.json)
// Nullable only where the contract says so.
// ---------------------------------------------------------------------------

// Family A: grounded source & slide inspector

export const SourceCitationCardSchema = z.object({
  chunkId: z.string(),
  sourceKind: SourceKindSchema,
  module: z.string(),
  moduleLabel: z.string(),
  docType: z.string(),
  title: z.string(),
  heading: z.string(),
  session: z.string(),
  sourceUrl: z.string(),
  pageStart: z.number().nullable(),
  pageEnd: z.number().nullable(),
  videoId: z.string(),
  duration: z.string(),
  excerptPreview: z.string(),
  usedByAnswer: z.boolean(),
});
export type SourceCitationCardProps = z.infer<typeof SourceCitationCardSchema>;

/** One slide of a SlideDeckViewer's deck: a PNG the BFF serves, its page and its vision caption. */
export const SlideFrameSchema = z.object({
  imagePath: z.string(),
  assetUrl: z.string(),
  page: z.number().nullable(),
  caption: z.string(),
});
export type SlideFrame = z.infer<typeof SlideFrameSchema>;

export const SlideDeckViewerSchema = z.object({
  chunkId: z.string(),
  imagePath: z.string(),
  assetUrl: z.string(),
  page: z.number().nullable(),
  module: z.string(),
  moduleLabel: z.string(),
  sourceId: z.string(),
  imageDescription: z.string(),
  sourceUrl: z.string(),
  slides: z.array(SlideFrameSchema).max(4).optional(),
});
export type SlideDeckViewerProps = z.infer<typeof SlideDeckViewerSchema>;

export const LectureVideoCardSchema = z.object({
  chunkId: z.string(),
  videoId: z.string(),
  title: z.string(),
  sourceUrl: z.string(),
  duration: z.string(),
  channel: z.string(),
  module: z.string(),
  moduleLabel: z.string(),
  chunkNo: z.number().nullable(),
  chunkCount: z.number().nullable(),
  courses: z.array(z.string()),
});
export type LectureVideoCardProps = z.infer<typeof LectureVideoCardSchema>;

export const ExcerptItemSchema = z.object({
  chunkId: z.string(),
  sourceKind: SourceKindSchema,
  label: z.string(),
  excerpt: z.string(),
  sourceUrl: z.string(),
  metaSummary: z.string(),
});
export type ExcerptItem = z.infer<typeof ExcerptItemSchema>;

export const ExcerptComparisonPanelSchema = z.object({
  title: z.string(),
  items: z.array(ExcerptItemSchema),
  highlightTerms: z.array(z.string()),
});
export type ExcerptComparisonPanelProps = z.infer<
  typeof ExcerptComparisonPanelSchema
>;

// Family B: interactive finance & valuation calculators

export const CalculatorInputSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.number(),
  min: z.number(),
  max: z.number(),
  step: z.number(),
  unit: z.string(),
  description: z.string(),
});
export type CalculatorInput = z.infer<typeof CalculatorInputSchema>;

export const CalculatorOutputSchema = z.object({
  key: z.string(),
  label: z.string(),
  formulaKey: z.string(),
  unit: z.string(),
  highlight: z.boolean(),
});
export type CalculatorOutput = z.infer<typeof CalculatorOutputSchema>;

export const ValuationCalculatorSchema = z.object({
  preset: CalculatorPresetSchema,
  title: z.string(),
  subtitle: z.string(),
  formulaLatex: z.string(),
  inputs: z.array(CalculatorInputSchema),
  outputs: z.array(CalculatorOutputSchema),
  assumptionsNote: z.string(),
  sourceChunkIds: z.array(z.string()),
});
export type ValuationCalculatorProps = z.infer<typeof ValuationCalculatorSchema>;

export const SensitivityMatrixSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  rowAxisLabel: z.string(),
  colAxisLabel: z.string(),
  rowValues: z.array(z.number()),
  colValues: z.array(z.number()),
  rowUnit: z.string(),
  colUnit: z.string(),
  metricLabel: z.string(),
  metricUnit: z.string(),
  cells: z.array(z.array(z.number())),
  baseRowIdx: z.number().int(),
  baseColIdx: z.number().int(),
  sourceChunkIds: z.array(z.string()),
});
export type SensitivityMatrixProps = z.infer<typeof SensitivityMatrixSchema>;

export const FinancialComparisonColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
  align: z.string(),
  unit: z.string(),
});
export type FinancialComparisonColumn = z.infer<
  typeof FinancialComparisonColumnSchema
>;

export const FinancialComparisonTableSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  columns: z.array(FinancialComparisonColumnSchema),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number()]))),
  highlightColumn: z.string(),
  footnote: z.string(),
  sourceChunkIds: z.array(z.string()),
});
export type FinancialComparisonTableProps = z.infer<
  typeof FinancialComparisonTableSchema
>;

// Family C: study & concept mastery widgets

export const QuizOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  text: z.string(),
});
export type QuizOption = z.infer<typeof QuizOptionSchema>;

export const ConceptQuizCardSchema = z.object({
  question: z.string(),
  topicLabel: z.string(),
  difficulty: DifficultySchema,
  options: z.array(QuizOptionSchema),
  correctOptionId: z.string(),
  explanation: z.string(),
  sourceChunkId: z.string(),
  sourceUrl: z.string(),
});
export type ConceptQuizCardProps = z.infer<typeof ConceptQuizCardSchema>;

export const FormulaVariableSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  meaning: z.string(),
  unit: z.string(),
  exampleValue: z.union([z.string(), z.number()]),
});
export type FormulaVariable = z.infer<typeof FormulaVariableSchema>;

export const FormulaBreakdownCardSchema = z.object({
  title: z.string(),
  latex: z.string(),
  plainSummary: z.string(),
  variables: z.array(FormulaVariableSchema),
  workedExample: z.string(),
  sourceChunkIds: z.array(z.string()),
});
export type FormulaBreakdownCardProps = z.infer<
  typeof FormulaBreakdownCardSchema
>;

export const StageInsightSchema = z.object({
  stage: LifecycleStageSchema,
  headline: z.string(),
  detail: z.string(),
  keyMetric: z.string(),
});
export type StageInsight = z.infer<typeof StageInsightSchema>;

export const CorporateLifeCycleMapSchema = z.object({
  title: z.string(),
  activeStages: z.array(LifecycleStageSchema),
  focusDimension: FocusDimensionSchema,
  stageInsights: z.array(StageInsightSchema),
  sourceChunkIds: z.array(z.string()),
});
export type CorporateLifeCycleMapProps = z.infer<
  typeof CorporateLifeCycleMapSchema
>;

// Family D: course charts and the mastery test

/** One year of a CashFlowTimelineChart; only the last period may be the terminal one. */
export const TimelinePeriodSchema = z.object({
  year: z.number(),
  label: z.string(),
  cashFlow: z.number(),
  isTerminal: z.boolean().optional(),
});
export type TimelinePeriod = z.infer<typeof TimelinePeriodSchema>;

export const CashFlowTimelineChartSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  unit: z.string(),
  discountRate: z.number(),
  terminalGrowth: z.number(),
  initialOutflow: z.number(),
  periods: z.array(TimelinePeriodSchema),
  experimentPrompt: z.string(),
  sourceChunkIds: z.array(z.string()),
});
export type CashFlowTimelineChartProps = z.infer<
  typeof CashFlowTimelineChartSchema
>;

/** One debt ratio of a CapitalStructureCurveChart (rates in percent). */
export const CapitalStructurePointSchema = z.object({
  debtRatio: z.number(),
  wacc: z.number(),
  costOfEquity: z.number(),
  afterTaxCostOfDebt: z.number(),
  firmValue: z.number(),
  creditRating: z.string(),
});
export type CapitalStructurePoint = z.infer<typeof CapitalStructurePointSchema>;

export const CapitalStructureCurveChartSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  firmName: z.string(),
  currentDebtRatio: z.number(),
  unleveredValue: z.number(),
  points: z.array(CapitalStructurePointSchema),
  experimentPrompt: z.string(),
  sourceChunkIds: z.array(z.string()),
});
export type CapitalStructureCurveChartProps = z.infer<
  typeof CapitalStructureCurveChartSchema
>;

/** One bar of a FinancialStatementBridge: add/subtract amounts are positive moves, the others levels. */
export const BridgeStepSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: z.number(),
  kind: BridgeStepKindSchema,
  explanation: z.string(),
});
export type BridgeStep = z.infer<typeof BridgeStepSchema>;

export const FinancialStatementBridgeSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  unit: z.string(),
  modeLabel: z.string(),
  steps: z.array(BridgeStepSchema),
  experimentPrompt: z.string(),
  targetStepId: z.string().optional(),
  sourceChunkIds: z.array(z.string()),
});
export type FinancialStatementBridgeProps = z.infer<
  typeof FinancialStatementBridgeSchema
>;

/** A mastery-test question as the card shows it: no answer key (the server grades). */
export const AssessmentCardQuestionSchema = z.object({
  id: z.string(),
  kind: QuestionKindSchema,
  prompt: z.string(),
  topicLabel: z.string(),
  difficulty: DifficultySchema,
  options: z.array(QuizOptionSchema),
  expectedUnit: z.string(),
  tolerancePct: z.number().optional(),
  hint: z.string(),
  remediationStepId: z.string(),
  sourceChunkId: z.string(),
});
export type AssessmentCardQuestion = z.infer<
  typeof AssessmentCardQuestionSchema
>;

export const LessonAssessmentCardSchema = z.object({
  assessmentId: z.string(),
  lessonId: z.string(),
  title: z.string(),
  passThreshold: z.number(),
  questions: z.array(AssessmentCardQuestionSchema),
  sourceChunkIds: z.array(z.string()),
});
export type LessonAssessmentCardProps = z.infer<
  typeof LessonAssessmentCardSchema
>;

// Family E: beginner-first visuals (SPEC §8, widgets #15-#17)

/** One card of a ConceptBreakdownMap. */
export const ConceptMapNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  role: ConceptNodeRoleSchema,
  plainExplanation: z.string(),
  formulaSnippet: z.string().optional(),
});
export type ConceptMapNode = z.infer<typeof ConceptMapNodeSchema>;

/** One arrow of a ConceptBreakdownMap: `from` and `to` name cards by id. */
export const ConceptMapEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  relationship: z.string(),
});
export type ConceptMapEdge = z.infer<typeof ConceptMapEdgeSchema>;

/** A concept as 3 to 5 linked cards with a plain-English analogy (the primary confusion-breaker). */
export const ConceptBreakdownMapSchema = z.object({
  title: z.string(),
  centralConcept: z.string(),
  plainEnglishAnalogy: z.string(),
  nodes: z.array(ConceptMapNodeSchema).min(3).max(5),
  edges: z.array(ConceptMapEdgeSchema).min(2).max(6),
  tryThisPrompt: z.string().optional(),
  sourceChunkId: z.string(),
});
export type ConceptBreakdownMapProps = z.infer<
  typeof ConceptBreakdownMapSchema
>;

/** A density curve with live mean, spread and skew/fat-tail sliders (skewness from -2 to 2). */
export const DistributionChartSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  preset: DistributionPresetSchema,
  mean: z.number(),
  stdDev: z.number().positive(),
  skewness: z.number().min(-2).max(2).optional(),
  unit: z.string().optional(),
  highlightLabel: z.string().optional(),
  assumptionsNote: z.string().optional(),
  sourceChunkId: z.string(),
});
export type DistributionChartProps = z.infer<typeof DistributionChartSchema>;

/** Compounding to a future value or discounting to a present value (rates in percent, 8 means 8%). */
export const CompoundGrowthVisualizerSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  mode: GrowthModeSchema,
  principal: z.number().positive(),
  annualRatePct: z.number().min(0).max(40),
  years: z.number().min(1).max(40),
  compareRatePct: z.number().min(0).max(40).optional(),
  currency: z.string().optional(),
  assumptionsNote: z.string().optional(),
  sourceChunkId: z.string(),
});
export type CompoundGrowthVisualizerProps = z.infer<
  typeof CompoundGrowthVisualizerSchema
>;

// Family F: authentic financial statements & active beginner checks (widgets #18-#20)

export const StatementRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  values: z.array(z.number().nullable()),
  role: StatementRowRoleSchema.optional(),
  indent: z.number().int().optional(),
  plainMeaning: z.string().optional(),
  editableIndices: z.array(z.number().int()).optional(),
});
export type StatementRow = z.infer<typeof StatementRowSchema>;

export const StatementSectionSchema = z.object({
  id: z.string(),
  label: z.string(),
  periods: z.array(z.string()),
  rows: z.array(StatementRowSchema),
});
export type StatementSection = z.infer<typeof StatementSectionSchema>;

export const StatementDriverSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.number(),
  min: z.number(),
  max: z.number(),
  step: z.number(),
  unit: z.string(),
  description: z.string().optional(),
});
export type StatementDriver = z.infer<typeof StatementDriverSchema>;

export const FinancialStatementViewerSchema = z.object({
  companyName: z.string(),
  filingBadge: z.string(),
  isIllustrative: z.boolean().optional(),
  unitLabel: z.string(),
  mode: StatementViewerModeSchema.optional(),
  prompt: z.string(),
  hint: z.string().optional(),
  targetRowKey: z.string().optional(),
  misconceptionTag: z.string().optional(),
  scenarioKey: z.string().optional(),
  scenarioBaseline: z.record(z.string(), z.number().finite()).optional(),
  statements: z.array(StatementSectionSchema),
  drivers: z.array(StatementDriverSchema).optional(),
  explanation: z.string().optional(),
  sourceChunkIds: z.array(z.string()).optional(),
});
export type FinancialStatementViewerProps = z.infer<
  typeof FinancialStatementViewerSchema
>;

export const ClassifyBucketSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
});
export type ClassifyBucket = z.infer<typeof ClassifyBucketSchema>;

export const ClassifyItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  correctBucketId: z.string(),
  explanation: z.string(),
  misconceptionTag: z.string().optional(),
});
export type ClassifyItem = z.infer<typeof ClassifyItemSchema>;

export const ClassifySortActivitySchema = z.object({
  title: z.string(),
  prompt: z.string(),
  hint: z.string().optional(),
  buckets: z.array(ClassifyBucketSchema),
  items: z.array(ClassifyItemSchema),
  sourceChunkIds: z.array(z.string()).optional(),
});
export type ClassifySortActivityProps = z.infer<
  typeof ClassifySortActivitySchema
>;

export const PredictOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  text: z.string(),
  misconceptionTag: z.string().optional(),
  gapKind: z.string().optional(),
  targetTerm: z.string().optional(),
  targetPrereqStepId: z.string().optional(),
});
export type PredictOption = z.infer<typeof PredictOptionSchema>;

export const WarmupQuestionSchema = z.object({
  id: z.string(),
  sourceLessonLabel: z.string(),
  conceptId: z.string(),
  prompt: z.string(),
  options: z.array(QuizOptionSchema),
  correctOptionId: z.string(),
  explanation: z.string(),
});
export type WarmupQuestion = z.infer<typeof WarmupQuestionSchema>;

export const PredictCheckCardSchema = z.object({
  mode: PredictCheckModeSchema.optional(),
  title: z.string(),
  prompt: z.string(),
  scenario: z.string().optional(),
  inputKind: z.string().optional(),
  options: z.array(PredictOptionSchema).optional(),
  correctOptionId: z.string().nullable().optional(),
  expectedNumeric: z.number().nullable().optional(),
  tolerancePct: z.number().optional(),
  expectedUnit: z.string().optional(),
  hint: z.string().optional(),
  revealExplanation: z.string().optional(),
  questions: z.array(WarmupQuestionSchema).optional(),
  sourceChunkId: z.string().optional(),
});
export type PredictCheckCardProps = z.infer<typeof PredictCheckCardSchema>;

/** All 20 custom catalog components, keyed by catalog component name. */
export const ALL_WIDGET_SCHEMAS: Record<WidgetName, z.AnyZodObject> = {
  SourceCitationCard: SourceCitationCardSchema,
  SlideDeckViewer: SlideDeckViewerSchema,
  LectureVideoCard: LectureVideoCardSchema,
  ExcerptComparisonPanel: ExcerptComparisonPanelSchema,
  ValuationCalculator: ValuationCalculatorSchema,
  SensitivityMatrix: SensitivityMatrixSchema,
  FinancialComparisonTable: FinancialComparisonTableSchema,
  ConceptQuizCard: ConceptQuizCardSchema,
  FormulaBreakdownCard: FormulaBreakdownCardSchema,
  CorporateLifeCycleMap: CorporateLifeCycleMapSchema,
  CashFlowTimelineChart: CashFlowTimelineChartSchema,
  CapitalStructureCurveChart: CapitalStructureCurveChartSchema,
  FinancialStatementBridge: FinancialStatementBridgeSchema,
  LessonAssessmentCard: LessonAssessmentCardSchema,
  ConceptBreakdownMap: ConceptBreakdownMapSchema,
  DistributionChart: DistributionChartSchema,
  CompoundGrowthVisualizer: CompoundGrowthVisualizerSchema,
  FinancialStatementViewer: FinancialStatementViewerSchema,
  ClassifySortActivity: ClassifySortActivitySchema,
  PredictCheckCard: PredictCheckCardSchema,
};

// ---------------------------------------------------------------------------
// Calculator formula contract (contract §8)
// ---------------------------------------------------------------------------

export type CalculatorFormulaSpec = {
  inputKeys: string[];
  formulaKeys: string[];
  note?: string;
};

export const CALCULATOR_PRESETS: Record<CalculatorPreset, CalculatorFormulaSpec> =
  {
    wacc: {
      inputKeys: [
        "riskFreeRate",
        "beta",
        "equityRiskPremium",
        "preTaxCostOfDebt",
        "taxRate",
        "debtRatio",
      ],
      formulaKeys: ["costOfEquity", "afterTaxCostOfDebt", "wacc"],
    },
    capm_beta: {
      inputKeys: [
        "riskFreeRate",
        "unleveredBeta",
        "debtToEquity",
        "taxRate",
        "equityRiskPremium",
      ],
      formulaKeys: ["leveredBeta", "capmCostOfEquity"],
    },
    dcf_tv: {
      inputKeys: ["finalYearFcf", "terminalGrowth", "wacc", "yearsToTerminal"],
      formulaKeys: ["terminalValue", "pvTerminalValue"],
    },
    npv_irr: {
      inputKeys: [
        "initialInvestment",
        "annualCashFlow",
        "projectLife",
        "discountRate",
      ],
      formulaKeys: ["npv", "irr"],
    },
    debt_tradeoff: {
      inputKeys: ["unleveredFirmValue", "debtAmount", "taxRate", "costOfDebt"],
      formulaKeys: ["annualTaxShield", "leveredFirmValue", "debtToValue"],
    },
    tvm_pv_fv: {
      inputKeys: ["cashFlow", "discountRate", "years", "growthRate"],
      formulaKeys: ["presentValue", "futureValue", "annuityPv", "perpetuityPv"],
    },
    bond_valuation: {
      inputKeys: [
        "faceValue",
        "couponRate",
        "yieldToMaturity",
        "yearsToMaturity",
      ],
      formulaKeys: ["annualCoupon", "bondPrice", "currentYield"],
    },
    fcff_reinvestment: {
      inputKeys: ["ebit", "taxRate", "reinvestmentRate", "returnOnCapital"],
      formulaKeys: ["nopat", "reinvestment", "fcff", "expectedGrowth"],
    },
    custom: {
      inputKeys: [],
      formulaKeys: [],
      note: "Free-form input keys. formulaKey grammar: sum:a,b | product:a,b | ratio:a,b (a/b) | difference:a,b (a-b). Anything else is not computed.",
    },
  };

// ---------------------------------------------------------------------------
// DTOs (contract §5-§7, snake_case wire keys)
// ---------------------------------------------------------------------------

export const ChunkDtoSchema = z.object({
  id: z.string(),
  source: z.string(),
  source_kind: SourceKindSchema,
  module: z.string(),
  module_label: z.string(),
  doc_type: z.string(),
  title: z.string(),
  heading: z.string(),
  session: z.string(),
  file: z.string(),
  source_url: z.string(),
  page_start: z.number().nullable(),
  page_end: z.number().nullable(),
  page: z.number().nullable(),
  video_id: z.string(),
  channel: z.string(),
  duration: z.string(),
  chunk_no: z.number().nullable(),
  chunk_count: z.number().nullable(),
  courses: z.array(z.string()),
  image_path: z.string(),
  asset_url: z.string().nullable(),
  text: z.string(),
  used_by_answer: z.boolean(),
  rank: z.number().int(),
});
export type ChunkDto = z.infer<typeof ChunkDtoSchema>;

export const ImageDtoSchema = z.object({
  id: z.string(),
  served_path: z.string(),
  asset_url: z.string(),
});
export type ImageDto = z.infer<typeof ImageDtoSchema>;

export const UsageDtoSchema = z.object({
  input_tokens: z.number().int(),
  cached_input_tokens: z.number().int(),
  output_tokens: z.number().int(),
  reasoning_tokens: z.number().int(),
  cost_usd: z.number().nullable(),
});
export type UsageDto = z.infer<typeof UsageDtoSchema>;

export const AnswerEventSchema = z.object({
  text: z.string(),
  refusal: z.boolean(),
  model: z.string(),
  prompt_version: z.string(),
  used_indices: z.array(z.number().int()),
  usage: UsageDtoSchema,
});
export type AnswerEvent = z.infer<typeof AnswerEventSchema>;

export const SourcesEventSchema = z.object({
  used_indices: z.array(z.number().int()),
  chunks: z.array(ChunkDtoSchema),
  images: z.array(ImageDtoSchema),
});
export type SourcesEvent = z.infer<typeof SourcesEventSchema>;

/** `a2ui` SSE event payload. Messages are validated by the A2UI processor, not here. */
export const A2uiEventSchema = z.object({
  surfaceId: z.string(),
  messages: z.array(z.unknown()),
});
export type A2uiEvent = z.infer<typeof A2uiEventSchema>;

export const PhaseEventSchema = z.object({
  phase: PhaseSchema,
});
export type PhaseEvent = z.infer<typeof PhaseEventSchema>;

export const ErrorEventSchema = z.object({
  kind: ErrorKindSchema,
  message: z.string(),
  retryable: z.boolean(),
});
export type ErrorEvent = z.infer<typeof ErrorEventSchema>;

export const FacetModuleSchema = z.object({
  slug: z.string(),
  label: z.string(),
  slide_chunks: z.number().int(),
  transcript_chunks: z.number().int(),
  image_chunks: z.number().int(),
  total_chunks: z.number().int(),
  raw_modules: z.array(z.string()),
});
export type FacetModule = z.infer<typeof FacetModuleSchema>;

export const FacetsResponseSchema = z.object({
  modules: z.array(FacetModuleSchema),
  source_kinds: z.array(SourceKindSchema),
});
export type FacetsResponse = z.infer<typeof FacetsResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.string(),
  index_name: z.string(),
  namespace: z.string(),
  answer_model: z.string(),
  prompt_version: z.string(),
  mode: z.string().optional(),
  provider: z.string().optional(),
  keys_configured: z.object({
    pinecone: z.boolean(),
    lithosai: z.boolean(),
    vercel: z.boolean().optional(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// WidgetInteractionEvent bounds (ragbot/course/models.py): the course API answers 422 past any of them.
export const INTERACTION_MAX_ENTRIES = 32;
export const INTERACTION_KEY_MAX_CHARS = 64;
export const INTERACTION_TEXT_MAX_CHARS = 200;
/** A report_widget_interaction action's summary (SUMMARY_MAX_CHARS in ragbot/a2ui_composer.py). */
export const REPORT_SUMMARY_MAX_CHARS = 500;

const InteractionKeySchema = z.string().min(1).max(INTERACTION_KEY_MAX_CHARS);
const InteractionTextSchema = z.string().max(INTERACTION_TEXT_MAX_CHARS);
const InteractionNumberSchema = z.number().finite();

/** A map of at most INTERACTION_MAX_ENTRIES named values. */
function interactionMap<T extends z.ZodTypeAny>(value: T) {
  return z
    .record(InteractionKeySchema, value)
    .refine((map) => Object.keys(map).length <= INTERACTION_MAX_ENTRIES, {
      message: `at most ${INTERACTION_MAX_ENTRIES} entries`,
    });
}

const InteractionOutputValueSchema = z
  .union([InteractionNumberSchema, InteractionTextSchema])
  .nullable();

/**
 * A widget interaction as the course API takes it (WidgetInteractionEvent in ragbot/course/models.py),
 * with its bounds: finite numbers, keys of 1-64 characters, texts of at most 200, at most 32 entries per
 * map. Widgets report option ids, not option texts.
 */
export const WidgetInteractionEventSchema = z.object({
  widget_name: WidgetNameSchema,
  interaction_type: InteractionTypeSchema,
  summary: z.string(),
  inputs: interactionMap(
    z.union([InteractionNumberSchema, InteractionTextSchema, z.boolean()]),
  ),
  outputs: interactionMap(InteractionOutputValueSchema),
  baseline_outputs: interactionMap(InteractionOutputValueSchema).default({}),
});
export type WidgetInteractionEvent = z.infer<
  typeof WidgetInteractionEventSchema
>;

/** One answer of a submitted mastery test (AssessmentAnswer): an option id or a finite number. */
export const AssessmentAnswerSchema = z.object({
  question_id: z.string(),
  selected_option_id: z.string().nullable(),
  numeric_value: z.number().finite().nullable(),
});
export type AssessmentAnswer = z.infer<typeof AssessmentAnswerSchema>;

/**
 * `course_action` of a course-flow action's response: the course API request the action stands for,
 * in the snake_case keys of the HTTP bodies. report_widget_interaction, advance_lesson_step and
 * remediate_concept are course turns (POST /api/course/turn/stream with action widget_interaction,
 * advance_step and remediate); request_simpler_widget comes back as type still_confused, the turn action
 * it is, with the concept to show simpler; start_lesson_assessment and submit_lesson_assessment are
 * POST /api/course/assessment/generate and POST /api/course/assessment/grade.
 */
export const CourseActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("report_widget_interaction"),
    lesson_id: z.string(),
    step_id: z.string(),
    widget_interaction: WidgetInteractionEventSchema,
  }),
  z.object({
    type: z.literal("advance_lesson_step"),
    lesson_id: z.string(),
    step_id: z.string(),
  }),
  z.object({
    type: z.literal("start_lesson_assessment"),
    lesson_id: z.string(),
  }),
  z.object({
    type: z.literal("submit_lesson_assessment"),
    lesson_id: z.string(),
    assessment_id: z.string(),
    answers: z.array(AssessmentAnswerSchema),
  }),
  z.object({
    type: z.literal("remediate_concept"),
    lesson_id: z.string(),
    step_id: z.string(),
  }),
  z.object({
    type: z.literal("still_confused"),
    lesson_id: z.string(),
    step_id: z.string(),
    focus_concept: z.string(),
  }),
]);
export type CourseAction = z.infer<typeof CourseActionSchema>;

export const ActionResponseSchema = z.object({
  messages: z.array(z.unknown()),
  follow_up_question: z.string().nullable(),
  filter: z
    .object({
      module: z.string().optional(),
      source_kind: SourceKindSchema.optional(),
    })
    .nullable(),
  /** Only in responses to the course-flow actions (COURSE_ACTION_NAMES). */
  course_action: CourseActionSchema.nullable().optional(),
});
export type ActionResponse = z.infer<typeof ActionResponseSchema>;

/** Client -> server A2UI action envelope (POST /api/a2ui/action). */
export const ActionEnvelopeSchema = z.object({
  version: z.literal(PROTOCOL_VERSION),
  action: z.object({
    name: ActionNameSchema,
    surfaceId: z.string(),
    sourceComponentId: z.string(),
    timestamp: z.string(),
    context: z.record(z.string(), z.unknown()),
  }),
});
export type ActionEnvelope = z.infer<typeof ActionEnvelopeSchema>;

// ---------------------------------------------------------------------------
// Course API DTOs (SPEC 5.2; ragbot/course/models.py, ragbot/server.py), snake_case wire keys.
// web/src/test/course-dtos.contract.test.ts parses responses captured from the offline server, and
// tests/test_contract_sync.py keeps that capture's shape equal to the server's.
// ---------------------------------------------------------------------------

export const TRACK_IDS = [
  "foundations",
  "corporate-finance",
  "valuation-investing",
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const LESSON_LEVELS = [
  "Introductory",
  "Core",
  "Advanced",
  "Seminar",
] as const;
export type LessonLevel = (typeof LESSON_LEVELS)[number];

export const STEP_STATUSES = [
  "locked",
  "active",
  "interacted",
  "completed",
  "needs_review",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const LESSON_STATUSES = [
  "not_started",
  "in_progress",
  "ready_for_exam",
  "passed",
  "needs_remediation",
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/**
 * What a learner's turn asks of the tutor (TurnAction): the v1 actions, plus the warm lesson welcome and the
 * "I don't understand" button (v2 SPEC §7.1).
 */
export const TURN_ACTIONS = [
  "welcome_lesson",
  "start_step",
  "user_message",
  "widget_interaction",
  "still_confused",
  "advance_step",
  "remediate",
] as const;
export type TurnAction = (typeof TURN_ACTIONS)[number];

/** How a confused learner's simpler widget simplifies the concept (SimplificationAngle). */
export const SIMPLIFICATION_ANGLES = [
  "analogy_map",
  "formula_parts",
  "visual_distribution",
  "growth_curve",
  "concrete_numbers",
] as const;
export type SimplificationAngle = (typeof SIMPLIFICATION_ANGLES)[number];

export const STEP_CHECK_STATUSES = [
  "pending",
  "attempted_wrong",
  "revealed",
  "passed",
] as const;
export type StepCheckStatus = (typeof STEP_CHECK_STATUSES)[number];

export const WEAK_CONCEPT_REASONS = [
  "revealed",
  "wrong_check",
  "failed_exam",
] as const;
export type WeakConceptReason = (typeof WEAK_CONCEPT_REASONS)[number];

export const CONFUSION_GAP_KINDS = [
  "needs_diagnosis",
  "vocab_gap",
  "math_gap",
  "misconception",
  "prerequisite_gap",
  "example_gap",
] as const;
export type ConfusionGapKind = (typeof CONFUSION_GAP_KINDS)[number];

export const STEP_CHECK_KINDS = [
  "predict_mcq",
  "predict_numeric",
  "classify_sort",
  "statement_spot",
  "statement_fill",
  "statement_what_if",
  "concept_quiz",
] as const;
export type StepCheckKind = (typeof STEP_CHECK_KINDS)[number];

/** Where the server keeps learner progress: GET /api/course/progress and /journey name it. */
export const STORAGE_BACKENDS = ["sqlite", "postgres", "none"] as const;
export type StorageBackend = (typeof STORAGE_BACKENDS)[number];

export const BACKEND_MODES = ["offline", "live"] as const;
export type BackendMode = (typeof BACKEND_MODES)[number];

// Request bounds of the course API (ragbot/course/models.py, ragbot/server.py, ragbot/course/service.py).
export const COURSE_ID_MAX_CHARS = 200;
export const ASSESSMENT_ANSWERS_MAX_ITEMS = 50;
export const TURN_MESSAGE_MAX_CHARS = 2000;
export const INTERACTION_SUMMARY_MAX_CHARS = 2000;
export const FOCUS_CONCEPT_MAX_CHARS = 200;
export const WORLD_CONTEXT_MAX_CHARS = 64;

export const TrackIdSchema = z.enum(TRACK_IDS);
export const LessonLevelSchema = z.enum(LESSON_LEVELS);
export const StepStatusSchema = z.enum(STEP_STATUSES);
export const StepCheckStatusSchema = z.enum(STEP_CHECK_STATUSES);
export const WeakConceptReasonSchema = z.enum(WEAK_CONCEPT_REASONS);
export const ConfusionGapKindSchema = z.enum(CONFUSION_GAP_KINDS);
export const StepCheckKindSchema = z.enum(STEP_CHECK_KINDS);
export const LessonStatusSchema = z.enum(LESSON_STATUSES);
export const TurnActionSchema = z.enum(TURN_ACTIONS);
export const SimplificationAngleSchema = z.enum(SIMPLIFICATION_ANGLES);
export const StorageBackendSchema = z.enum(STORAGE_BACKENDS);
export const BackendModeSchema = z.enum(BACKEND_MODES);
const CourseIdSchema = z.string().min(1).max(COURSE_ID_MAX_CHARS);

// GET /api/course/catalog

export const CatalogStepSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  title: z.string(),
  learning_objective: z.string(),
  target_widget: WidgetNameSchema,
  calculator_preset: CalculatorPresetSchema.nullable(),
});
export type CatalogStep = z.infer<typeof CatalogStepSchema>;

export const CatalogAssessmentSchema = z.object({
  step_id: z.string(),
  title: z.string(),
  question_count: z.number().int(),
  pass_threshold: z.number(),
});
export type CatalogAssessment = z.infer<typeof CatalogAssessmentSchema>;

export const CatalogLessonSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  title: z.string(),
  summary: z.string(),
  estimated_minutes: z.number().int(),
  level: LessonLevelSchema,
  prerequisites: z.array(z.string()),
  has_postclass_tests: z.boolean(),
  steps: z.array(CatalogStepSchema),
  assessment: CatalogAssessmentSchema,
});
export type CatalogLesson = z.infer<typeof CatalogLessonSchema>;

export const CourseTrackSchema = z.object({
  id: TrackIdSchema,
  code: z.string(),
  label: z.string(),
  description: z.string(),
  course_slugs: z.array(z.string()),
});
export type CourseTrack = z.infer<typeof CourseTrackSchema>;

const CourseSummaryFields = {
  slug: z.string(),
  code: z.string(),
  title: z.string(),
  short_title: z.string(),
  track_id: TrackIdSchema,
  tagline: z.string(),
  outcome: z.string(),
  level: LessonLevelSchema,
  estimated_hours: z.string(),
};

export const CatalogCourseSchema = z.object({
  ...CourseSummaryFields,
  lessons: z.array(CatalogLessonSchema),
});
export type CatalogCourse = z.infer<typeof CatalogCourseSchema>;

export const CourseCatalogResponseSchema = z.object({
  tracks: z.array(CourseTrackSchema),
  courses: z.array(CatalogCourseSchema),
  total_lessons: z.number().int(),
  total_steps: z.number().int(),
  corpus_counts_by_module: z.record(z.string(), z.number().int()),
  mode: BackendModeSchema,
});
export type CourseCatalogResponse = z.infer<typeof CourseCatalogResponseSchema>;

// GET /api/course/lessons/{lesson_id}

export const TermDefinitionSchema = z.object({
  term: z.string(),
  plain_definition: z.string(),
  aliases: z.array(z.string()).default([]),
});
export type TermDefinition = z.infer<typeof TermDefinitionSchema>;

export const MisconceptionSpecSchema = z.object({
  tag: z.string(),
  wrong_belief: z.string(),
  counter_example: z.string(),
  remediation_focus: z.string(),
});
export type MisconceptionSpec = z.infer<typeof MisconceptionSpecSchema>;

export const StepCheckSpecSchema = z.object({
  check_id: z.string(),
  kind: StepCheckKindSchema,
  prompt: z.string(),
  misconception_tags: z.array(z.string()).default([]),
  expected_answer_summary: z.string().default(""),
});
export type StepCheckSpec = z.infer<typeof StepCheckSpecSchema>;

export const ConceptStepSpecSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  title: z.string(),
  learning_objective: z.string(),
  retrieval_query: z.string(),
  target_widget: WidgetNameSchema,
  calculator_preset: CalculatorPresetSchema.nullable(),
  guided_experiment: z.string(),
  key_takeaway: z.string(),
  preferred_source_kind: SourceKindSchema.nullable(),
  everyday_hook: z.string().default(""),
  remember_line: z.string().default(""),
  introduces_terms: z.array(TermDefinitionSchema).default([]),
  prerequisite_step_ids: z.array(z.string()).default([]),
  misconceptions: z.array(MisconceptionSpecSchema).default([]),
  check_spec: StepCheckSpecSchema.nullable().default(null),
  concept_tags: z.array(z.string()).default([]),
});
export type ConceptStepSpec = z.infer<typeof ConceptStepSpecSchema>;

export const AssessmentBlueprintSchema = CatalogAssessmentSchema.extend({
  postclass_sessions: z.array(z.string()),
  topics: z.array(z.string()),
});
export type AssessmentBlueprint = z.infer<typeof AssessmentBlueprintSchema>;

export const LessonSpecSchema = z.object({
  id: z.string(),
  course_slug: z.string(),
  order: z.number().int(),
  title: z.string(),
  summary: z.string(),
  estimated_minutes: z.number().int(),
  level: LessonLevelSchema,
  prerequisites: z.array(z.string()),
  steps: z.array(ConceptStepSpecSchema),
  assessment: AssessmentBlueprintSchema,
});
export type LessonSpec = z.infer<typeof LessonSpecSchema>;

export const LessonDetailResponseSchema = z.object({
  lesson: LessonSpecSchema,
  course: z.object({ ...CourseSummaryFields, lesson_ids: z.array(z.string()) }),
  track: CourseTrackSchema,
  corpus_chunk_count: z.number().int(),
  postclass: z.object({
    available: z.boolean(),
    item_count: z.number().int(),
    keyed_item_count: z.number().int(),
    sessions: z.array(z.string()),
  }),
  previous_lesson_id: z.string().nullable(),
  next_lesson_id: z.string().nullable(),
});
export type LessonDetailResponse = z.infer<typeof LessonDetailResponseSchema>;

// The learner's progress (LearnerCourseState). Defaults are the server's, for a state built in the browser.

const ScoreSchema = z.number().min(0).max(1);

export const WeakConceptRecordSchema = z.object({
  concept_id: z.string(),
  lesson_id: z.string(),
  step_id: z.string(),
  reason: WeakConceptReasonSchema.default("revealed"),
  times_missed: z.number().int().min(1).default(1),
  next_review_lesson_order: z.number().int().min(1).default(2),
});
export type WeakConceptRecord = z.infer<typeof WeakConceptRecordSchema>;

export const PrerequisiteDetourSchema = z.object({
  prereq_lesson_id: z.string(),
  prereq_step_id: z.string(),
  return_lesson_id: z.string(),
  return_step_id: z.string(),
  reason: z.string().default(""),
  completed: z.boolean().default(false),
});
export type PrerequisiteDetour = z.infer<typeof PrerequisiteDetourSchema>;

export const StepProgressSchema = z.object({
  status: StepStatusSchema,
  interaction_count: z.number().int().nonnegative().default(0),
  visited: z.boolean().default(false),
  check_status: StepCheckStatusSchema.default("pending"),
  attempt_count: z.number().int().nonnegative().default(0),
  revealed_answer: z.boolean().default(false),
  misconception_tags: z.array(z.string()).default([]),
});
export type StepProgress = z.infer<typeof StepProgressSchema>;

export const LessonProgressSchema = z.object({
  lesson_id: z.string(),
  status: LessonStatusSchema.default("not_started"),
  active_step_id: z.string().nullable().default(null),
  steps: z.record(z.string(), StepProgressSchema).default({}),
  exam_unlocked: z.boolean().default(false),
  attempts: z.number().int().nonnegative().default(0),
  best_score: ScoreSchema.default(0),
  last_score: ScoreSchema.nullable().default(null),
  last_attempt_at: z.string().datetime({ offset: true }).nullable().optional(),
  mastered: z.boolean().default(false),
  remediation_step_ids: z.array(z.string()).default([]),
  remediation_summary: z.string().default(""),
  warmup_completed: z.boolean().default(false),
  seen_question_ids: z.array(z.string()).default([]),
});
export type LessonProgress = z.infer<typeof LessonProgressSchema>;

export const LearnerCourseStateSchema = z.object({
  schema_version: z.number().int().min(1).default(2),
  learner_id: z.string().default("default"),
  lessons: z.record(z.string(), LessonProgressSchema).default({}),
  last_lesson_id: z.string().nullable().default(null),
  unlock_all_mode: z.boolean().default(false),
  world_context: z.string().max(WORLD_CONTEXT_MAX_CHARS).default(""),
  weak_concepts: z.record(z.string(), WeakConceptRecordSchema).default({}),
  active_detour: PrerequisiteDetourSchema.nullable().default(null),
});
export type LearnerCourseState = z.infer<typeof LearnerCourseStateSchema>;

// The learner's journey through every course, in order (v2 SPEC §6.3: course_journey): Course 1 -> 7 and
// Lesson 1 -> N open one after another, unless Unlock All is on.

export const LessonUnlockStatusSchema = z.object({
  lesson_id: z.string(),
  course_slug: z.string(),
  order: z.number().int(),
  unlocked: z.boolean(),
  mastered: z.boolean(),
  status: LessonStatusSchema,
  lock_reason: z.string().nullable(),
});
export type LessonUnlockStatus = z.infer<typeof LessonUnlockStatusSchema>;

export const CourseUnlockStatusSchema = z.object({
  slug: z.string(),
  code: z.string(),
  title: z.string(),
  order: z.number().int(),
  unlocked: z.boolean(),
  completed: z.boolean(),
  mastered_lessons: z.number().int().nonnegative(),
  total_lessons: z.number().int().nonnegative(),
  next_lesson_id: z.string().nullable(),
  lock_reason: z.string().nullable(),
  lessons: z.array(LessonUnlockStatusSchema),
});
export type CourseUnlockStatus = z.infer<typeof CourseUnlockStatusSchema>;

export const CourseJourneySummarySchema = z.object({
  learner_id: z.string(),
  unlock_all_mode: z.boolean(),
  mastered_lessons: z.number().int().nonnegative(),
  total_lessons: z.number().int().nonnegative(),
  completed_courses: z.number().int().nonnegative(),
  total_courses: z.number().int().nonnegative(),
  recommended_lesson_id: z.string().nullable(),
  all_courses_completed: z.boolean(),
  courses: z.array(CourseUnlockStatusSchema),
});
export type CourseJourneySummary = z.infer<typeof CourseJourneySummarySchema>;

// POST /api/course/turn/stream: the request, then its lesson_state and answer frames

export const CourseWidgetInteractionSchema = WidgetInteractionEventSchema.extend({
  summary: z.string().max(INTERACTION_SUMMARY_MAX_CHARS),
  lesson_id: z.string().nullable().optional(),
  step_id: z.string().nullable().optional(),
});
export type CourseWidgetInteraction = z.infer<
  typeof CourseWidgetInteractionSchema
>;

/** The bounds of a turn request's `shown_widgets`: the server answers 422 beyond them. */
export const SHOWN_WIDGETS_MAX = 32;
export const SHOWN_WIDGET_MAX_CHARS = 64;

const TurnBodySchema = z.object({
  action: TurnActionSchema,
  message: z.string().max(TURN_MESSAGE_MAX_CHARS).nullable().optional(),
  widget_interaction: CourseWidgetInteractionSchema.nullable().optional(),
  /** The concept a still_confused turn asks to see simpler (request_simpler_widget's focus_concept). */
  focus_concept: z.string().max(FOCUS_CONCEPT_MAX_CHARS).nullable().optional(),
  /**
   * Every widget the learner has been shown on this step in this visit, least recently shown first and without
   * duplicates (the step's own widget is normally first). Sent on still_confused turns, so that the server offers
   * a visual the learner has not just seen. The server drops a name that is not a catalog widget.
   */
  shown_widgets: z
    .array(z.string().min(1).max(SHOWN_WIDGET_MAX_CHARS))
    .max(SHOWN_WIDGETS_MAX)
    .nullable()
    .optional(),
  session_state: LearnerCourseStateSchema.nullable().optional(),
  history: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .nullable()
    .optional(),
  session_filters: z
    .object({
      module: z.string().nullable().optional(),
      source_kind: SourceKindSchema.nullable().optional(),
    })
    .nullable()
    .optional(),
});

export const CourseTurnRequestSchema = TurnBodySchema.extend({
  lesson_id: CourseIdSchema,
  step_id: CourseIdSchema,
}).strict();
export type CourseTurnRequest = z.infer<typeof CourseTurnRequestSchema>;

/**
 * POST /api/course/lessons/{lesson_id}/turn (v2 SPEC §7.1): a turn with its lesson in the path. A welcome_lesson
 * may leave out step_id (it teaches the lesson's active step). The server starts from the learner's stored state
 * when session_state is left out, and saves the state the turn reaches when it keeps progress.
 */
export const LessonTurnRequestSchema = TurnBodySchema.extend({
  step_id: CourseIdSchema.nullable().optional(),
}).strict();
export type LessonTurnRequest = z.infer<typeof LessonTurnRequestSchema>;

/** What the studio shows for one lesson (LessonView). */
export const LessonViewSchema = z.object({
  lesson_id: z.string(),
  active_step_id: z.string().nullable(),
  lesson_status: LessonStatusSchema,
  step_statuses: z.record(z.string(), StepStatusSchema),
  can_advance: z.boolean(),
  exam_unlocked: z.boolean(),
  next_step_id: z.string().nullable(),
  guided_experiment: z.string().nullable(),
  key_takeaway: z.string().nullable(),
  active_step_check_status: StepCheckStatusSchema.default("pending"),
  warmup_pending: z.boolean().default(false),
  active_detour: PrerequisiteDetourSchema.nullable().default(null),
  world_context: z.string().default(""),
});
export type LessonView = z.infer<typeof LessonViewSchema>;

/** The `lesson_state` SSE frame: the view plus the whole learner state to keep, and the learner's journey. */
export const LessonStateEventSchema = LessonViewSchema.extend({
  state: LearnerCourseStateSchema,
  journey: CourseJourneySummarySchema.optional(),
});
export type LessonStateEvent = z.infer<typeof LessonStateEventSchema>;

/**
 * The `answer` SSE frame of a course turn: the chat answer plus the tutor's lesson fields, and whether the turn
 * adapts to a confused learner (its widgets surface then shows a simpler widget: the `adaptive_widget` frame).
 */
export const CourseAnswerEventSchema = AnswerEventSchema.extend({
  key_takeaway: z.string(),
  next_action_hint: z.string(),
  ready_to_advance: z.boolean(),
  confusion_detected: z.boolean().default(false),
});
export type CourseAnswerEvent = z.infer<typeof CourseAnswerEventSchema>;

/**
 * An `answer_delta` SSE frame (v2 SPEC §7.2): the next piece of the answer's text, before the `answer` frame. A
 * frame with `reset: true` voids every piece streamed so far in the turn (the tutor took back what it had
 * written): its `delta` starts the text again. The pieces after the last reset join to the `answer` frame's text.
 */
export const AnswerDeltaEventSchema = z.object({
  delta: z.string(),
  reset: z.boolean().optional(),
});
export type AnswerDeltaEvent = z.infer<typeof AnswerDeltaEventSchema>;

/**
 * The `adaptive_widget` SSE frame (v2 SPEC §7.2), sent before the widgets surface of a turn that adapts to a
 * confused learner: the step's widget (`previous_widget`), the simpler one shown instead (`widget`), and why.
 */
export const AdaptiveWidgetEventSchema = z.object({
  triggered: z.boolean(),
  reason: z.string(),
  simplification_angle: SimplificationAngleSchema,
  previous_widget: WidgetNameSchema,
  widget: WidgetNameSchema,
  focus_concept: z.string(),
});
export type AdaptiveWidgetEvent = z.infer<typeof AdaptiveWidgetEventSchema>;

// POST /api/course/assessment/generate and /grade

/** A mastery-test question as the API sends it: no correct_option_id, expected_numeric or explanation. */
export const PublicAssessmentQuestionSchema = z.object({
  id: z.string(),
  kind: QuestionKindSchema,
  prompt: z.string(),
  topic_label: z.string(),
  difficulty: DifficultySchema,
  options: z.array(QuizOptionSchema),
  tolerance_pct: z.number(),
  expected_unit: z.string(),
  hint: z.string(),
  remediation_step_id: z.string(),
  source_chunk_id: z.string(),
});
export type PublicAssessmentQuestion = z.infer<
  typeof PublicAssessmentQuestionSchema
>;

export const PublicAssessmentSchema = z.object({
  lesson_id: z.string(),
  title: z.string(),
  pass_threshold: z.number(),
  questions: z.array(PublicAssessmentQuestionSchema),
  assessment_id: z.string(),
});
export type PublicAssessment = z.infer<typeof PublicAssessmentSchema>;

export const AssessmentGenerateRequestSchema = z
  .object({
    lesson_id: CourseIdSchema,
    session_state: LearnerCourseStateSchema.nullable().optional(),
    replaces_assessment_id: CourseIdSchema.optional(),
  })
  .strict();
export type AssessmentGenerateRequest = z.infer<
  typeof AssessmentGenerateRequestSchema
>;

export const AssessmentGenerateResponseSchema = z.object({
  assessment: PublicAssessmentSchema,
  /** A STRICT-valid widgets surface with the LessonAssessmentCard. */
  surface_messages: z.array(z.unknown()),
  source_chunks: z.array(ChunkDtoSchema),
});
export type AssessmentGenerateResponse = z.infer<
  typeof AssessmentGenerateResponseSchema
>;

export const AssessmentGradeRequestSchema = z
  .object({
    lesson_id: CourseIdSchema,
    assessment_id: CourseIdSchema,
    answers: z
      .array(AssessmentAnswerSchema)
      .min(1)
      .max(ASSESSMENT_ANSWERS_MAX_ITEMS),
    session_state: LearnerCourseStateSchema.nullable().optional(),
  })
  .strict();
export type AssessmentGradeRequest = z.infer<typeof AssessmentGradeRequestSchema>;

export const QuestionResultSchema = z.object({
  question_id: z.string(),
  correct: z.boolean(),
  selected_option_id: z.string().nullable(),
  numeric_value: z.number().nullable(),
  correct_option_id: z.string().nullable(),
  expected_numeric: z.number().nullable(),
  explanation: z.string(),
  remediation_step_id: z.string().nullable(),
});
export type QuestionResult = z.infer<typeof QuestionResultSchema>;

export const AssessmentResultSchema = z.object({
  assessment_id: z.string(),
  lesson_id: z.string(),
  score: ScoreSchema,
  passed: z.boolean(),
  correct_count: z.number().int(),
  total_count: z.number().int(),
  pass_threshold: z.number(),
  question_results: z.array(QuestionResultSchema),
  remediation_step_ids: z.array(z.string()),
  remediation_summary: z.string(),
});
export type AssessmentResult = z.infer<typeof AssessmentResultSchema>;

/**
 * The graded test. `journey` is the learner's journey after it, and `persisted` says the server's progress store
 * saved `updated_state` before it answered (false when the server keeps no progress). Both are absent from a
 * server that predates them, which is read as "not saved": the browser then saves the state itself.
 */
export const AssessmentGradeResponseSchema = z.object({
  result: AssessmentResultSchema,
  updated_state: LearnerCourseStateSchema,
  next_lesson_id: z.string().nullable(),
  journey: CourseJourneySummarySchema.optional(),
  persisted: z.boolean().optional(),
});
export type AssessmentGradeResponse = z.infer<
  typeof AssessmentGradeResponseSchema
>;

// GET and POST /api/course/progress, GET /api/course/journey, POST /api/course/preferences

/** GET answers `storage_backend` too; POST does not. */
export const ProgressResponseSchema = z.object({
  persisted: z.boolean(),
  state: LearnerCourseStateSchema,
  journey: CourseJourneySummarySchema.optional(),
  storage_backend: StorageBackendSchema.optional(),
});
export type ProgressResponse = z.infer<typeof ProgressResponseSchema>;

export const JourneyResponseSchema = z.object({
  journey: CourseJourneySummarySchema,
  state: LearnerCourseStateSchema,
  persisted: z.boolean(),
  storage_backend: StorageBackendSchema,
});
export type JourneyResponse = z.infer<typeof JourneyResponseSchema>;

/** Unlock All or learning world preference: for session_state when given, else for the learner's stored state. */
export const PreferencesRequestSchema = z
  .object({
    unlock_all_mode: z.boolean().nullable().optional(),
    world_context: z.string().max(WORLD_CONTEXT_MAX_CHARS).nullable().optional(),
    session_state: LearnerCourseStateSchema.nullable().optional(),
  })
  .strict();
export type PreferencesRequest = z.infer<typeof PreferencesRequestSchema>;

export const PreferencesResponseSchema = z.object({
  state: LearnerCourseStateSchema,
  journey: CourseJourneySummarySchema,
  persisted: z.boolean(),
});
export type PreferencesResponse = z.infer<typeof PreferencesResponseSchema>;

export const ProgressSaveRequestSchema = z
  .object({
    learner_id: z.string().nullable().optional(),
    state: LearnerCourseStateSchema,
  })
  .strict();
export type ProgressSaveRequest = z.infer<typeof ProgressSaveRequestSchema>;
