// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import type { AnchorCompanySelection, ChoiceOption, ClassificationItem, Concept, ConceptBreakdown, DecisionBrief, Distractor, EvidencePill, Hit, InterpretationItem, ItemGrade, LabClientView, LabSessionState, Lesson, LessonProgress, Mastery, MasteryEvidence, ModelCallRecord, ModelTaskItem, Module, MultipleChoiceItem, NumericItem, Paragraph, Query, RemediationPath, RetrievalCallRecord, RubricCriterion, Session, Track, TutorTurn, Widget, WidgetEvent, WidgetMount } from "./domain";

import type { CreateSurface, DataModelEntry, DeleteSurface, UpdateComponents, UpdateDataModel, VisualAction, VisualSurfaceSnapshot } from "./visuals";

export type FinanceOperation = "simple_pnl" | "revenue_stress" | "income_statement" | "balance_sheet" | "cash_flow_statement" | "rd_capitalization" | "lease_capitalization" | "accounting_ratios" | "lab1_1_cash_check" | "lab1_2_stress_test" | "lab1_2_screen" | "present_value" | "future_value" | "price_bond" | "clean_risk_free_rate" | "cost_of_equity" | "wacc" | "cash_flow_waterfall" | "fcff_valuation" | "fcff_tornado" | "multiples";

export type CompanyArchetype = "mature_cash_cow" | "rd_heavy_growth" | "inventory_lease_heavy" | "cyclical_transition";

export type LabStatementKind = "income_statement" | "balance_sheet" | "cash_flow";

export type LabMetricTone = "positive" | "caution" | "danger" | "neutral";

export type LabTurnRole = "learner" | "tutor";

export type LabCallSiteTag = "tutor" | "tutor_deep";

export type LabBlockerStatus = "active" | "resolved";

export type LabCarryoverSource = "prior_brief" | "baseline_snapshot";

/** One Session card with linear progression unlock state and saved resume progress. */
export interface SessionOverview {
  session: Session;
  beat_count: number;
  unlocked: boolean;
  completed: boolean;
  locked_reason: string | null;
  missing_prerequisites: string[];
  started: boolean;
  completed_beat_count: number;
  current_beat_id: string | null;
  assessment_passed: boolean | null;
  in_progress_assessment_id: string | null;
}

/** One Module containing ordered Session cards. */
export interface ModuleOverview {
  module: Module;
  sessions: SessionOverview[];
}

/** One Real-World Lab milestone anchored inside a Class (recommended mid-Class or Class-end gate). */
export interface LabMilestoneOverview {
  lab_id: string;
  track_id: string;
  class_number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  after_session_id: string;
  title: string;
  summary: string;
  is_class_gate: boolean;
  enabled: boolean;
  unlocked: boolean;
  completed: boolean;
  locked_reason: string | null;
}

/** One of the seven top-level Classes paired with its authored Modules, Sessions, and Real-World Labs. */
export interface TrackOverview {
  track: Track;
  modules: ModuleOverview[];
  labs: LabMilestoneOverview[];
  completed_count: number;
  total_count: number;
  unlocked: boolean;
}

/** Complete 7-class curriculum map, linear unlock state, preferences, and learner mastery snapshot. */
export interface CurriculumOverviewResponse {
  tracks: TrackOverview[];
  concepts: Concept[];
  mastery: Record<string, Mastery>;
  unlock_all: boolean;
  resume_session_id: string | null;
}

/** Request body for updating persisted learner curriculum preferences. */
export interface CurriculumPreferencesRequest {
  unlock_all: boolean;
}

/** Persisted learner curriculum preferences. */
export interface CurriculumPreferencesResponse {
  unlock_all: boolean;
}

/** Self-contained Concept Drawer payload showing plain definition, mastery, and prerequisite links (§4.1). */
export interface ConceptCardResponse {
  concept: Concept;
  mastery: Mastery;
  prerequisites: Concept[];
  dependents: Concept[];
  introduced_in_session_title: string | null;
}

/** Chronological Anchor Company Decision Brief timeline for /progress and cross-Class carry-over. */
export interface DecisionBriefsResponse {
  anchor_company: AnchorCompanySelection | null;
  briefs: DecisionBrief[];
  lab_titles: Record<string, string>;
}

/** One persisted learner-tutor exchange inside a Session, restored on resume and inspected in /dev/traces. */
export interface LessonTurnEntry {
  turn_id: string;
  session_id: string;
  beat_id: string;
  turn_index: number;
  user_action: "start" | "message" | "answer_check" | "confused" | "continue" | "jump_beat";
  user_message: string;
  tutor_turn: TutorTurn;
  remediation_path_id: string | null;
  model_call_id: string | null;
  client_turn_id: string | null;
  created_at: string;
}

/** Complete restorable lesson workspace payload returned by start/resume and turn endpoints. */
export interface LessonState {
  session: Session;
  lesson: Lesson;
  progress: LessonProgress;
  turns: LessonTurnEntry[];
  active_remediation: RemediationPath | null;
  remediation_history: RemediationPath[];
  mastery: Record<string, Mastery>;
  callbacks: Concept[];
  resurfaced_callbacks: Concept[];
  has_test: boolean;
  session_completed: boolean;
  next_session_id: string | null;
  next_session_title: string | null;
  can_continue: boolean;
  ready_for_assessment: boolean;
  readiness_message: string;
}

/** Volatile client-side Visual interaction delta attached to one Tutor turn (#95, #97). */
export interface TurnVisualContext {
  surface_id?: string | null;
  send_data_model?: boolean;
  changed_inputs?: Record<string, string | number | boolean | Array<string | number | boolean | null> | null> | DataModelEntry[];
  data_model?: DataModelEntry[] | null;
  action_name?: string | null;
  action?: VisualAction | null;
}

/** One learner action posted to the lesson tutor surface. */
export interface LessonTurnRequest {
  action: "start" | "message" | "answer_check" | "confused" | "continue" | "jump_beat";
  message?: string;
  beat_id?: string | null;
  rung?: 1 | 2 | 3 | null;
  concept_id?: string | null;
  ladder_command?: "wrap_up" | "start_practice" | "skip_practice" | "dig_deeper" | null;
  selected_choice?: string | null;
  viewport?: "split" | "stacked";
  client_turn_id?: string | null;
  visual_context?: TurnVisualContext | null;
}

/** Continuous beat/rung position and widget-state checkpoint saved by the lesson UI (§4.1). */
export interface LessonProgressSaveRequest {
  current_beat_id?: string | null;
  active_rung?: 1 | 2 | 3 | null;
  widget_states?: Record<string, Record<string, unknown>>;
}

/** Persisted LessonProgress returned after saving a checkpoint. */
export interface LessonProgressSaveResponse {
  progress: LessonProgress;
}

/** Debounced local-first Visual surface checkpoint posted by the lesson workspace (zero LLM calls). */
export interface LessonVisualStateSaveRequest {
  snapshot: VisualSurfaceSnapshot;
  active_rung?: number | null;
  history?: VisualSurfaceSnapshot[] | null;
}

/** Persisted active Visual surface snapshot and compact history for one Lesson. */
export interface LessonVisualStateResponse {
  session_id: string;
  active_rung: number;
  snapshot: VisualSurfaceSnapshot | null;
  history: VisualSurfaceSnapshot[];
  updated_at: string | null;
}

/** Per-Objective pass status enforcing critical-objective blocking regardless of total score (§4.3). */
export interface ObjectiveOutcome {
  objective_id: string;
  statement: string;
  critical: boolean;
  passed: boolean;
  items_correct: number;
  items_total: number;
}

/** Answer-key-stripped Item served to the isolated test UI while an Attempt is in_progress (§4.2). */
export interface AssessmentItemView {
  item_id: string;
  item_type: "multiple_choice" | "numeric" | "classification" | "interpretation" | "model_task";
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  options: ChoiceOption[];
  unit: string | null;
  accepts_work: boolean;
  prompt_items: string[];
  categories: string[];
  artifact_excerpt: string | null;
  initial_props: Record<string, unknown> | null;
  visual_snapshot: VisualSurfaceSnapshot | null;
  is_interleaved_review: boolean;
  is_repeated: boolean;
}

/** Latest saved learner draft response for one frozen Item prior to submit (§4.2). */
export interface DraftAnswerView {
  item_id: string;
  answer: Record<string, unknown>;
  work_shown: string | null;
  answered_at: string;
}

/** Full isolated test payload for /test/:assessmentId (zero tutor, zero retrieval, zero answer keys). */
export interface AssessmentAttemptView {
  assessment_id: string;
  attempt_id: string;
  session_id: string;
  session_title: string;
  status: "in_progress" | "submitted" | "discarded";
  frozen: true;
  started_at: string;
  submitted_at: string | null;
  has_repeated_items: boolean;
  items: AssessmentItemView[];
  draft_answers: Record<string, DraftAnswerView>;
}

/** Answer-key-free tutor review handoff for one missed question, routing earlier misses back to their Lesson. */
export interface ReviewHandoffView {
  item_id: string;
  concept_id: string;
  concept_title: string;
  target_session_id: string;
  target_session_title: string;
  target_rung: 1 | 2 | 3;
  target_beat_id: string | null;
  is_earlier_lesson: boolean;
  summary: string;
}

/** Static post-test Real-World Lab offer or Class-end gate CTA derived from core.lab_milestones. */
export interface PostTestMilestoneView {
  lab_id: string;
  title: string;
  summary: string;
  is_class_gate: boolean;
  unlocks_class_number: number | null;
  href: string;
}

/** Confirmation returned after marking a missed concept's misconception as reviewed on tutor handoff. */
export interface AssessmentReviewHandoffResponse {
  handoff: ReviewHandoffView;
  reviewed_count: number;
}

/** Per-Concept diagnostic work order and objective gating outcome shown after Submit (§4.3, §8.4). */
export interface AssessmentResultView {
  assessment_id: string;
  attempt_id: string;
  session_id: string;
  session_title: string;
  status: "submitted";
  submitted_at: string;
  passed: boolean;
  failed_critical_objective_ids: string[];
  objective_outcomes: ObjectiveOutcome[];
  concept_breakdown: ConceptBreakdown[];
  item_grades: ItemGrade[];
  review_handoffs: ReviewHandoffView[];
  unlocked_session_ids: string[];
  blocked_session_ids: string[];
  next_session_id: string | null;
  next_session_title: string | null;
  next_lab_milestone: PostTestMilestoneView | null;
}

/** Compact summary of one past or in-progress Assessment Attempt for a Session. */
export interface SessionAttemptSummary {
  assessment_id: string;
  attempt_id: string;
  status: "in_progress" | "submitted" | "discarded";
  passed: boolean | null;
  started_at: string;
  submitted_at: string | null;
  item_count: number;
}

/** Request body to freeze a new Session Assessment (or resume an in_progress Attempt). */
export interface AssessmentCreateRequest {
  session_id: string;
  resume_existing?: boolean;
}

/** Append-only draft answer save for one frozen Item prior to submit (§4.2). */
export interface AssessmentResponseSaveRequest {
  item_id: string;
  answer: Record<string, unknown>;
  work_shown?: string | null;
}

/** Request body to record a learner's Review with Tutor handoff for one missed concept. */
export interface AssessmentReviewHandoffRequest {
  concept_id: string;
  item_id?: string | null;
}

/** List of prior and active Assessment Attempts for one Session. */
export interface SessionAttemptsResponse {
  session_id: string;
  attempts: SessionAttemptSummary[];
}

/** Session Objective metadata shown in /dev/items for filtering and triggering pool generation. */
export interface DevItemPoolMetaObjective {
  objective_id: string;
  session_id: string;
  session_title: string;
  description: string;
  critical: boolean;
  concept_ids: string[];
}

/** Filtered item_pool snapshot paired with Session Objectives for the /dev/items review UI. */
export interface DevItemPoolListResponse {
  items: Array<MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem>;
  objectives: DevItemPoolMetaObjective[];
  total_count: number;
  unreviewed_count: number;
  missing_exhibit_count: number;
  form_a_count: number;
  form_b_count: number;
  diversified_authored_count: number;
}

/** Trigger pre-test grounded item generation for one Session Objective (always lands reviewed=False). */
export interface DevItemGenerateRequest {
  session_id: string;
  objective_id: string;
  count?: number;
  form_group?: "A" | "B" | "shared";
}

/** Newly generated unreviewed Items persisted to item_pool. */
export interface DevItemGenerateResponse {
  generated: Array<MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem>;
  total_pool_count: number;
}

/** Maintainer approval, edit, or deactivation patch applied to one pool Item in /dev/items. */
export interface DevItemPatchRequest {
  reviewed?: boolean | null;
  active?: boolean | null;
  prompt?: string | null;
  artifact_excerpt?: string | null;
  provenance?: "damodaran" | "diversified_authored" | null;
  form_group?: "A" | "B" | "shared" | null;
  exhibit_ready?: boolean | null;
  distractors?: Distractor[] | null;
  rubric?: RubricCriterion[] | null;
}

/** Selectable concept filter option exposed to the /dev/retrieval playground. */
export interface DevRetrievalConceptOption {
  concept_id: string;
  name: string;
  track_id: string;
  difficulty: number;
}

/** Selectable lesson/session filter option exposed to the /dev/retrieval playground. */
export interface DevRetrievalSessionOption {
  session_id: string;
  title: string;
  track_id: string;
}

/** Index status, active adapter IDs, hybrid/cascade config, and selectable filters for /dev/retrieval. */
export interface DevRetrievalMetaResponse {
  indexed_chunks: number;
  vector_store: string;
  embeddings: string;
  sparse_embeddings: string | null;
  hybrid_enabled: boolean;
  reranker: string;
  llm_rewriter: string | null;
  cascade_widen_floor: number;
  source_kinds: Array<"lecture" | "slide" | "sheet" | "post" | "lab_guide">;
  concepts: DevRetrievalConceptOption[];
  sessions: DevRetrievalSessionOption[];
  tracks: Track[];
}

/** Payload posted by the /dev/retrieval playground to test scoped or preview-only hybrid retrieval. */
export interface DevRetrievalSearchRequest {
  text: string;
  concepts?: string[];
  session_ids?: string[] | null;
  tracks?: string[] | null;
  widen_tracks?: string[] | null;
  preview_only?: boolean;
  max_difficulty?: number | null;
  k?: number;
  source_kinds?: Array<"lecture" | "slide" | "sheet" | "post" | "lab_guide"> | null;
  min_score?: number | null;
}

/** Full diagnostic retrieval response showing hybrid/cascade tier, rewrites, scores, hits, and logged call. */
export interface DevRetrievalSearchResponse {
  query: Query;
  rewritten_query: string | null;
  rewrite_tier: "none" | "lexicon" | "llm";
  cascade_tier: "lesson" | "class_widen" | "tangent_preview" | "direct";
  hybrid_used: boolean;
  llm_rewrite_used: boolean;
  llm_rewrite_ms: number;
  top_recall_score: number | null;
  top_rerank_score: number | null;
  candidate_count: number;
  filtered_below_floor: number;
  relevance_floor: number;
  hits: Hit[];
  call_record: RetrievalCallRecord;
}

/** Recent retrieval_calls rows returned to the /dev/retrieval inspector. */
export interface DevRetrievalLogsResponse {
  calls: RetrievalCallRecord[];
}

/** One registered widget paired with its canonical real-data fixture mount for /dev/widgets. */
export interface DevWidgetGalleryItem {
  spec: Widget;
  concept_ids: string[];
  fixture_mount: WidgetMount;
}

/** All registered widgets and canonical mounts rendered on /dev/widgets. */
export interface DevWidgetsFixturesResponse {
  default_session_id: string;
  default_beat_id: string;
  widgets: DevWidgetGalleryItem[];
}

/** Composition rule metadata for one registered A2UI v1.0 visual primitive. */
export interface DevVisualPrimitiveInfo {
  name: "VisualStage" | "MetricStrip" | "EquationBar" | "ComparisonTable" | "ChartSeries" | "ConceptSorter" | "ControlGroup" | "Callout" | "FlowDiagram" | "DecisionPrompt";
  is_root: boolean;
  allowed_parents: Array<"VisualStage" | "MetricStrip" | "EquationBar" | "ComparisonTable" | "ChartSeries" | "ConceptSorter" | "ControlGroup" | "Callout" | "FlowDiagram" | "DecisionPrompt">;
  allowed_children: Array<"VisualStage" | "MetricStrip" | "EquationBar" | "ComparisonTable" | "ChartSeries" | "ConceptSorter" | "ControlGroup" | "Callout" | "FlowDiagram" | "DecisionPrompt">;
  summary: string;
}

/** Cognitive load limits enforced on a VisualStage for one layout mode. */
export interface DevVisualCognitiveCapInfo {
  mode: "lesson" | "lab" | "assessment";
  max_stage_blocks: number;
  max_controls: number;
  recommended_controls: number;
}

/** Server-built validated @macro preview with both snapshot and canonical A2UI v1.0 wire envelopes. */
export interface DevVisualMacroPreview {
  name: string;
  title: string;
  summary: string;
  mode: "lesson" | "lab" | "assessment";
  concept_ids: string[];
  default_params: Record<string, unknown>;
  pending_hooks: string[];
  snapshot: VisualSurfaceSnapshot;
  envelopes: Array<CreateSurface | UpdateComponents | UpdateDataModel | DeleteSurface>;
}

/** Complete A2UI v1.0 catalog metadata, cognitive caps, and all registered @macro previews for /dev/widgets. */
export interface DevVisualMacrosResponse {
  catalog_id: string;
  primitives: DevVisualPrimitiveInfo[];
  cognitive_caps: DevVisualCognitiveCapInfo[];
  macros: DevVisualMacroPreview[];
}

/** Custom parameter overrides posted by /dev/widgets to live-preview a registered @macro. */
export interface DevVisualMacroPreviewRequest {
  params?: Record<string, unknown>;
}

/** Per-call_site latency percentiles, cache hit rate, fallbacks, resets, and errors (§10, §12). */
export interface CallSiteTelemetry {
  call_site: string;
  total_calls: number;
  error_count: number;
  fallback_count: number;
  reset_count: number;
  usage_limit_breach_count: number;
  avg_ttft_ms: number | null;
  p50_ttft_ms: number | null;
  p90_ttft_ms: number | null;
  p90_latency_ms: number | null;
  total_input_tokens: number;
  total_cached_input_tokens: number;
  cache_hit_rate: number;
}

/** One §10 operational SLA gate evaluation for maintainer /dev/traces reporting. */
export interface TelemetryGateCheck {
  gate_id: string;
  label: string;
  target: string;
  actual_display: string;
  status: "pass" | "fail" | "insufficient_data";
  detail: string;
}

/** Aggregate TTFT, prompt-cache hit rate, fallback health, and §10 operational gate telemetry. */
export interface DevTracesSummary {
  total_calls: number;
  error_count: number;
  fallback_count: number;
  fallback_rate: number;
  avg_ttft_ms: number | null;
  p50_ttft_ms: number | null;
  p90_ttft_ms: number | null;
  p90_latency_ms: number | null;
  total_input_tokens: number;
  total_cached_input_tokens: number;
  cache_hit_rate: number;
  turn2plus_sample_count: number;
  turn2plus_input_tokens: number;
  turn2plus_cached_input_tokens: number;
  turn2plus_cache_hit_rate: number | null;
  reset_count: number;
  reset_rate: number;
  usage_limit_breach_count: number;
  unlogged_fallback_count: number;
  by_call_site: CallSiteTelemetry[];
  gates_status: "pass" | "fail" | "pending";
  gates_passed: boolean;
  gate_checks: TelemetryGateCheck[];
}

/** Combined recent model_calls and retrieval_calls logs for /dev/traces inspection. */
export interface DevCallsResponse {
  summary: DevTracesSummary;
  model_calls: ModelCallRecord[];
  retrieval_calls: RetrievalCallRecord[];
}

/** One chronological entry inside a per-session end-to-end maintainer trace (§12). */
export interface SessionTraceEvent {
  timestamp: string;
  kind: "lesson_turn" | "model_call" | "retrieval_call" | "widget_event" | "remediation_path" | "mastery_evidence";
  ref_id: string;
  summary: string;
}

/** Complete end-to-end trace of one learner Session: turns, retrieval, model calls, widgets, remediation, mastery. */
export interface DevSessionTraceResponse {
  session_id: string;
  user_id: string;
  progress: LessonProgress | null;
  summary: DevTracesSummary;
  turns: LessonTurnEntry[];
  model_calls: ModelCallRecord[];
  retrieval_calls: RetrievalCallRecord[];
  widget_events: WidgetEvent[];
  remediation_paths: RemediationPath[];
  mastery_evidence: MasteryEvidence[];
  timeline: SessionTraceEvent[];
}

/** Aggregate concept-state counts across the curriculum. */
export interface MasterySummary {
  total_concepts: number;
  solid_count: number;
  working_count: number;
  introduced_count: number;
  unseen_count: number;
  frontier_count: number;
  locked_count: number;
  due_for_refresh_count: number;
}

/** Live per-Concept mastery status combining stored evidence, time decay, and DAG unlock state. */
export interface ConceptMasteryStatus {
  concept_id: string;
  name: string;
  track_id: string;
  track_number: number;
  track_title: string;
  plain_definition: string;
  difficulty: number;
  introduced_in_session_id: string | null;
  level: "unseen" | "introduced" | "working" | "solid";
  status: "solid" | "working" | "introduced" | "frontier" | "locked";
  stored_confidence: number;
  effective_confidence: number;
  decay_status: "unseen" | "fresh" | "aging" | "due";
  days_since_seen: number | null;
  days_until_due: number | null;
  needs_resurfacing: boolean;
  last_seen: string | null;
  decay_due_at: string | null;
  evidence_count: number;
  review_stage: number;
  is_frontier: boolean;
  is_locked: boolean;
  unmet_prerequisite_ids: string[];
  prerequisite_ids: string[];
  dependent_ids: string[];
}

/** One prerequisite or dependent relationship shown on a Concept's inspection ledger. */
export interface ConceptEdgeInfo {
  concept_id: string;
  name: string;
  track_id: string;
  level: "unseen" | "introduced" | "working" | "solid";
  reason: string;
  cross_track: boolean;
}

/** Complete /api/mastery response pairing per-Concept mastery state, due queue, evidence, and ConceptMap mount. */
export interface MasteryOverviewResponse {
  user_id: string;
  evaluated_at: string;
  summary: MasterySummary;
  concepts: ConceptMasteryStatus[];
  due_for_refresh: ConceptMasteryStatus[];
  recent_evidence: MasteryEvidence[];
  concept_map_mount: WidgetMount;
}

/** Complete /api/mastery/{concept_id} audit ledger answering why Diversified thinks a learner knows one Concept. */
export interface ConceptMasteryDetailResponse {
  user_id: string;
  evaluated_at: string;
  status: ConceptMasteryStatus;
  prerequisites: ConceptEdgeInfo[];
  dependents: ConceptEdgeInfo[];
  evidence: MasteryEvidence[];
}

/** Registered widget catalog discovered dynamically from widgets/registry.py. */
export interface WidgetCatalogResponse {
  widgets: Widget[];
}

/** Unvalidated mount payload submitted to check server-side schema conformance (§6.4). */
export interface WidgetValidateRequest {
  widget: string;
  props: Record<string, unknown>;
  anchor?: "before_text" | "inline" | "after_text";
  interactive?: boolean;
  report_events?: boolean;
}

/** Explicit validation outcome returning either a normalized WidgetMount or named errors. */
export interface WidgetValidateResponse {
  valid: boolean;
  widget: string;
  mount: WidgetMount | null;
  errors: string[];
}

/** Typed widget interaction posted by WidgetRenderer whenever a learner adjusts a control (§6.5). */
export interface WidgetEventCreateRequest {
  session_id: string;
  beat_id: string;
  widget: string;
  control: string;
  old_value?: unknown;
  new_value?: unknown;
  output_snapshot?: Record<string, unknown>;
}

/** Persisted WidgetEvent returned after strict per-widget schema validation and SQL storage. */
export interface WidgetEventCreateResponse {
  event: WidgetEvent;
}

/** Recent persisted WidgetEvent records for inspection or tutor replay. */
export interface WidgetEventListResponse {
  events: WidgetEvent[];
}

/** Typed request payload for POST /api/finance/compute. */
export interface FinanceComputeRequest {
  operation: "simple_pnl" | "revenue_stress" | "income_statement" | "balance_sheet" | "cash_flow_statement" | "rd_capitalization" | "lease_capitalization" | "accounting_ratios" | "lab1_1_cash_check" | "lab1_2_stress_test" | "lab1_2_screen" | "present_value" | "future_value" | "price_bond" | "clean_risk_free_rate" | "cost_of_equity" | "wacc" | "cash_flow_waterfall" | "fcff_valuation" | "fcff_tornado" | "multiples";
  params?: Record<string, unknown>;
  unit_scale?: string | null;
}

/** Deterministic calculation output plus flattened A2UI /computed/* data-model entries. */
export interface FinanceComputeResponse {
  operation: "simple_pnl" | "revenue_stress" | "income_statement" | "balance_sheet" | "cash_flow_statement" | "rd_capitalization" | "lease_capitalization" | "accounting_ratios" | "lab1_1_cash_check" | "lab1_2_stress_test" | "lab1_2_screen" | "present_value" | "future_value" | "price_bond" | "clean_risk_free_rate" | "cost_of_equity" | "wacc" | "cash_flow_waterfall" | "fcff_valuation" | "fcff_tornado" | "multiples";
  result: Record<string, unknown>;
  computed_entries: DataModelEntry[];
  unit_scale: string | null;
}

/** Client-safe Core-8 company summary shown in the Anchor Company onboarding picker and Lab header. */
export interface CompanyCardView {
  ticker: string;
  name: string;
  archetype: "mature_cash_cow" | "rd_heavy_growth" | "inventory_lease_heavy" | "cyclical_transition";
  sector: string;
  is_starter: boolean;
  starter_order: number | null;
  complexity_note: string | null;
  fiscal_year_label: string;
  filing_date: string;
  accession_number: string;
  edgar_url: string;
  units_note: string;
  contrast_peer_1_1: string;
  contrast_peer_1_2: string;
}

/** One structured, taggable SEC Form 10-K filing row displayed across Anchor Company and contrast peer. */
export interface LabFilingLine {
  line_id: string;
  statement: "income_statement" | "balance_sheet" | "cash_flow";
  label: string;
  anchor_value: number;
  peer_value: number;
  formatted_anchor: string;
  formatted_peer: string;
  computed_path: string;
  taggable: boolean;
  required_tag: boolean;
  filing_ref: string | null;
}

/** One deterministic /computed/* metric paired across Anchor Company and contrast peer. */
export interface LabComputedMetric {
  path: string;
  label: string;
  value: number | null;
  formatted_value: string;
  peer_value: number | null;
  peer_formatted_value: string | null;
  tone: "positive" | "caution" | "danger" | "neutral";
}

/** One plain-English choice in the brief neighborhood-clinic tie-back check inside Lab 1.1. */
export interface ClinicTiebackOption {
  option_id: string;
  label: string;
}

/** Compact Lab 1.1 context carried into Lab 1.2 (learner brief digest or neutral baseline_snapshot). */
export interface LabCarryoverContext {
  source: "prior_brief" | "baseline_snapshot";
  source_lab_id: string;
  ticker: string;
  peer_ticker: string;
  headline_call: string;
  summary: string;
  switched_from_ticker: string | null;
  evidence_pills: EvidencePill[];
  falsifier_or_truths: string;
}

/** Audited SEC filing inputs powering Lab 1.2's live 60 fps browser screen & stress slider. */
export interface Lab12ClientScreenParams {
  revenue: number;
  ebit: number;
  net_income: number;
  depreciation: number;
  interest_expense: number;
  tax_rate: number;
  book_equity: number;
  headline_debt: number;
  cash: number;
  short_term_investments: number;
  current_assets: number;
  accounts_receivable: number;
  current_liabilities: number;
  operating_lease_liability: number;
  hidden_finance_lease_liability: number;
  lease_discount_rate_pct: number;
  lease_commitments: number[];
  thereafter_lease_commitment: number;
  uncommenced_lease_commitments: number;
  capitalized_interest: number;
  operating_cash_flow: number;
  capex: number;
  stock_based_comp: number;
  rsu_tax_withholdings: number;
  rd_applicable: boolean;
  current_rd: number;
  past_rd_by_year: number[];
  default_rd_amort_life: number;
  variable_costs: number;
  fixed_costs: number;
}

/** Learner inputs across the four deterministic Phase 1 steps (Investigate & Commit). */
export interface LabPhase1Inputs {
  step: 1 | 2 | 3 | 4;
  tagged_line_ids: string[];
  user_headline_fcf: number | null;
  user_payout_exceeds_fcf: boolean | null;
  user_cash_reconciled_total: number | null;
  clinic_tieback_choice: string | null;
  primary_call: string | null;
  secondary_call: string | null;
  selected_evidence_paths: string[];
  falsifier: string;
  stress_shock_pct: number;
  include_lease_basis_b: boolean;
  capitalize_rd: boolean;
  rd_amort_life_years: number | null;
  deduct_sbc_from_fcf: boolean;
  user_basis_b_roic_pct: number | null;
  user_all_in_coverage: number | null;
  user_stressed_all_in_coverage: number | null;
  user_stress_breaks_coverage: boolean | null;
  screen_diagnostic_choice: string | null;
}

/** Deterministic verification outcome for a single Phase 1 check. */
export interface LabStepCheckItem {
  check_id: string;
  step: 1 | 2 | 3 | 4;
  label: string;
  passed: boolean;
  expected_hint: string;
  concept_id: string;
  remediation_session_id: string;
}

/** Deterministic verification summary across all four Phase 1 steps. */
export interface LabPhase1Verification {
  all_passed: boolean;
  step1_passed: boolean;
  step2_passed: boolean;
  step3_passed: boolean;
  step4_passed: boolean;
  checks: LabStepCheckItem[];
  mismatches: LabStepCheckItem[];
}

/** One persisted Tutor or Learner turn in the Real-World Lab right pane. */
export interface LabConversationTurn {
  turn_id: string;
  role: "learner" | "tutor";
  phase: "investigate" | "defend" | "complete";
  paragraphs: Paragraph[];
  created_at: string;
  call_site: "tutor" | "tutor_deep" | null;
}

/** Client-safe Phase 2 conceptual blocker linking directly back to the relevant Class 1 Lesson. */
export interface LabRemediationNotice {
  concept_id: string;
  concept_label: string;
  remediation_session_id: string;
  lesson_href: string;
  summary: string;
  status: "active" | "resolved";
}

/** Complete client-safe Real-World Lab workspace snapshot (guaranteed never to contain Trap Cards). */
export interface LabWorkspaceView {
  lab: LabClientView;
  anchor: CompanyCardView;
  peer: CompanyCardView;
  session: LabSessionState;
  filing_lines: LabFilingLine[];
  computed_metrics: LabComputedMetric[];
  available_evidence_pills: EvidencePill[];
  verdict_options: string[];
  primary_verdict_label: string;
  secondary_verdict_label: string | null;
  secondary_verdict_options: string[];
  clinic_tieback_prompt: string;
  clinic_tieback_options: ClinicTiebackOption[];
  required_tag_line_ids: string[];
  screen_params: Lab12ClientScreenParams | null;
  carryover: LabCarryoverContext | null;
  phase1_inputs: LabPhase1Inputs;
  phase1_verification: LabPhase1Verification;
  turns: LabConversationTurn[];
  active_blockers: LabRemediationNotice[];
  stress_questions_asked: number;
  ready_to_save_brief: boolean;
  saved_brief: DecisionBrief | null;
  can_revise_brief: boolean;
  next_lesson_session_id: string | null;
  visual_surface: VisualSurfaceSnapshot | null;
}

/** One Real-World Lab availability card returned by GET /api/labs. */
export interface LabCatalogItem {
  lab: LabClientView;
  unlocked: boolean;
  offered: boolean;
  completed: boolean;
  skipped: boolean;
  status: "not_started" | "in_progress" | "revision_required" | "completed";
  locked_reason: string | null;
  latest_brief_id: string | null;
  next_lesson_session_id: string | null;
}

/** Curated Core-8 Anchor Company picker data and Lab availability list returned by GET /api/labs. */
export interface LabListResponse {
  anchor: AnchorCompanySelection | null;
  starter_companies: CompanyCardView[];
  all_companies: CompanyCardView[];
  labs: LabCatalogItem[];
}

/** Select or switch the Learner's persistent Anchor Company. */
export interface AnchorSelectRequest {
  ticker: string;
}

/** Optional request payload when skipping an optional Real-World Lab to record a neutral baseline. */
export interface LabSkipRequest {
  ticker?: string | null;
}

/** Persist Phase 1 step inputs or reopen Phase 1 from Phase 2 ('Revise Brief'). */
export interface LabCheckpointRequest {
  inputs?: LabPhase1Inputs | null;
  reopen_phase1?: boolean;
}

/** Lock Phase 1 verdict, 2-3 evidence pills, and falsifier into draft_brief to enter Phase 2. */
export interface LabCommitRequest {
  inputs?: LabPhase1Inputs | null;
}

/** Submit a Phase 1 optional hint question or Phase 2 defense response over SSE. */
export interface LabTurnStreamRequest {
  message?: string;
}

/** Read-only summary of one lesson from the previous course catalog. */
export interface LegacyLesson {
  lesson_id: string;
  title: string;
  started: boolean;
  finished: boolean;
  mastered: boolean;
  attempts: number;
  best_score: number;
  last_score: number | null;
}

/** Read-only assessment attempt recorded in the previous course version. */
export interface LegacyAttempt {
  lesson_id: string;
  title: string;
  assessment_id: string;
  submitted_at: string;
  score: number | null;
  max_score: number | null;
  passed: boolean | null;
}

/** Paginated response returned by GET /api/course/history for a signed-in learner. */
export interface LegacyHistory {
  lessons: LegacyLesson[];
  attempts: LegacyAttempt[];
  next_offset: number | null;
}
