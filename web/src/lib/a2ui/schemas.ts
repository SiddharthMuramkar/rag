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
// SPEC §5.3: the four free-form chat actions, then the five course-flow actions.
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
] as const;
export type ActionName = (typeof ACTION_NAMES)[number];
/** The course-flow actions; only their responses carry `course_action`. */
export const COURSE_ACTION_NAMES = [
  "report_widget_interaction",
  "advance_lesson_step",
  "start_lesson_assessment",
  "submit_lesson_assessment",
  "remediate_concept",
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
// Widget enums (contract §8 and plan Step 2)
// ---------------------------------------------------------------------------

export const CALCULATOR_PRESET_NAMES = [
  "wacc",
  "capm_beta",
  "dcf_tv",
  "npv_irr",
  "debt_tradeoff",
  "custom",
] as const;
export type CalculatorPreset = (typeof CALCULATOR_PRESET_NAMES)[number];

export const DIFFICULTIES = ["foundational", "applied", "exam"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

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

/** All 10 custom catalog components, keyed by catalog component name. */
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
  keys_configured: z.object({
    pinecone: z.boolean(),
    lithosai: z.boolean(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * A widget interaction as the course API takes it (WidgetInteractionEvent in ragbot/course/models.py).
 * `widget_name` is one of the 14 Python widget names. WIDGET_NAMES holds only the 10 the catalog renders
 * today, so this stays a string until the catalog expansion brings WIDGET_NAMES to 14.
 */
export const WidgetInteractionEventSchema = z.object({
  widget_name: z.string(),
  interaction_type: InteractionTypeSchema,
  summary: z.string(),
  inputs: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  outputs: z.record(z.string(), z.union([z.number(), z.string()]).nullable()),
  baseline_outputs: z
    .record(z.string(), z.union([z.number(), z.string()]).nullable())
    .default({}),
});
export type WidgetInteractionEvent = z.infer<
  typeof WidgetInteractionEventSchema
>;

/** One answer of a submitted mastery test (AssessmentAnswer): an option id or a number. */
export const AssessmentAnswerSchema = z.object({
  question_id: z.string(),
  selected_option_id: z.string().nullable(),
  numeric_value: z.number().nullable(),
});
export type AssessmentAnswer = z.infer<typeof AssessmentAnswerSchema>;

/**
 * `course_action` of a course-flow action's response: the course API request the action stands for,
 * in the snake_case keys of the HTTP bodies. report_widget_interaction, advance_lesson_step and
 * remediate_concept are course turns (POST /api/course/turn/stream with action widget_interaction,
 * advance_step and remediate); start_lesson_assessment and submit_lesson_assessment are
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
