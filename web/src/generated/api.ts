// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import type { ChoiceOption, DecisionBrief, Hit, ModelCallRecord, Module, Query, RetrievalCallRecord, Session, Track } from "./domain";
import type { Scene, StepFormula } from "./lesson-steps";

export type FormulaRecallStage = "cloze" | "parsons" | "trap" | "transfer" | "discriminate";

/** Answer-stripped choice shown inline on Worth Another Look (omits `correct`). */
export interface RefreshChoice {
  text: string;
  reply: string;
}

/** Answer-stripped lesson step check embedded on a non-formula Worth Another Look item. */
export interface RefreshStepQuestion {
  prompt: string;
  choices: RefreshChoice[];
}

/** One tap-only choice chip presented during Formula Vault active recall. */
export interface RecallChoice {
  id: string;
  label: string;
}

/** One tappable formula segment in a single-flaw Broken-Formula Trap recall prompt. */
export interface TrapSegment {
  id: string;
  text: string;
}

/** One lesson in the list: whether it is open or done, and the step the learner is on. */
export interface SessionOverview {
  session: Session;
  unlocked: boolean;
  completed: boolean;
  completed_at: string | null;
  locked_reason: string | null;
  started: boolean;
  current_beat_id: string | null;
  assessment_passed: boolean | null;
  in_progress_assessment_id: string | null;
}

/** One Module containing ordered Session cards. */
export interface ModuleOverview {
  module: Module;
  sessions: SessionOverview[];
}

/** One practice lab and the lesson it follows. It is optional: no lesson waits for it. */
export interface LabMilestoneOverview {
  lab_id: string;
  track_id: string;
  class_number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  after_session_id: string;
  title: string;
  summary: string;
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

/** Everything the lesson list shows. */
export interface CurriculumOverviewResponse {
  tracks: TrackOverview[];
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

/** Every decision this learner has made in a practice lab, oldest first. The progress page lists them. */
export interface DecisionBriefsResponse {
  briefs: DecisionBrief[];
}

/** One question as shown while the test is open. Nothing here says which answer is right. */
export interface AssessmentItemView {
  item_id: string;
  prompt: string;
  options: ChoiceOption[];
  his_own: boolean;
}

/** The answer standing on one question while the test is open. */
export interface DraftAnswerView {
  item_id: string;
  answer: Record<string, unknown>;
  answered_at: string;
}

/** Everything the test page needs to show an open test. The answers stay on the server. */
export interface AssessmentAttemptView {
  assessment_id: string;
  session_id: string;
  session_title: string;
  status: "in_progress" | "submitted" | "discarded";
  items: AssessmentItemView[];
  draft_answers: Record<string, DraftAnswerView>;
}

/** The optional practice lab that follows this lesson. */
export interface PostTestMilestoneView {
  lab_id: string;
  title: string;
  summary: string;
  href: string;
}

/** One question looked at again: what the learner picked, what is right and why, and the step that teaches it. */
export interface QuestionResultView {
  item_id: string;
  prompt: string;
  answers: ChoiceOption[];
  picked_option_id: string | null;
  right_option_id: string;
  correct: boolean;
  reply_to_pick: string | null;
  reply_to_right: string;
  his_own: boolean;
  session_id: string;
  step: 1 | 2 | 3;
  step_title: string;
  step_goal: string;
}

/** What a finished test shows: how it went, every question explained, and where to go next. */
export interface AssessmentResultView {
  assessment_id: string;
  session_id: string;
  session_title: string;
  submitted_at: string;
  passed: boolean;
  questions: QuestionResultView[];
  next_session_id: string | null;
  next_session_title: string | null;
  next_lab_milestone: PostTestMilestoneView | null;
}

/** Which lesson's test to open. `resume_existing` carries on with a test already under way. */
export interface AssessmentCreateRequest {
  session_id: string;
  resume_existing?: boolean;
}

/** One answer to save while the test is open. A page from before the rebuild may still send more, so extras pass. */
export interface AssessmentResponseSaveRequest {
  item_id: string;
  answer: Record<string, unknown>;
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

/** Per-call_site latency percentiles, cache hit rate, fallbacks, resets, and errors. */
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

/** One operational SLA gate evaluation for maintainer /dev/traces reporting. */
export interface TelemetryGateCheck {
  gate_id: string;
  label: string;
  target: string;
  actual_display: string;
  status: "pass" | "fail" | "insufficient_data";
  detail: string;
}

/** Isolated telemetry metrics and SLA gates for breakdown_tutor model calls. */
export interface BreakdownTelemetry {
  sample_count: number;
  first_attempt_valid_rate: number | null;
  retry_rate: number | null;
  fallback_rate: number | null;
  p50_ttft_ms: number | null;
  p90_latency_ms: number | null;
  cost_per_breakdown_usd: number | null;
  gates: TelemetryGateCheck[];
}

/** Aggregate TTFT, prompt-cache hit rate, fallback health, and operational gate telemetry. */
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
  breakdown: BreakdownTelemetry | null;
}

/** Combined recent model_calls and retrieval_calls logs for /dev/traces inspection. */
export interface DevCallsResponse {
  summary: DevTracesSummary;
  model_calls: ModelCallRecord[];
  retrieval_calls: RetrievalCallRecord[];
}

/** One line of a lesson's trace. */
export interface SessionTraceEvent {
  timestamp: string;
  kind: "question" | "older_turn" | "older_picture_move" | "older_detour" | "mastery_evidence" | "model_call" | "retrieval_call";
  ref_id: string;
  summary: string;
}

/** Everything that happened in one lesson for one learner, oldest first. */
export interface DevSessionTraceResponse {
  session_id: string;
  user_id: string;
  timeline: SessionTraceEvent[];
}

/** One due idea or formula for Worth Another Look, ranked by the unified scheduler. */
export interface IdeaToRefresh {
  concept_id: string;
  name: string;
  introduced_in_session_id: string | null;
  action_kind: "formula_recall" | "step_check";
  formula_id: string | null;
  formula_symbol: string | null;
  due_stage: FormulaRecallStage | null;
  step: 1 | 2 | 3 | null;
  step_question: RefreshStepQuestion | null;
  has_active_misconception: boolean;
  misconception_summary: string | null;
  last_seen_at: string | null;
}

/** What `/api/mastery` answers: ideas due for another look, ordered by unified priority. */
export interface MasteryOverviewResponse {
  evaluated_at: string;
  due_for_refresh: IdeaToRefresh[];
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

/** Persisted spaced-recall schedule and pin state for one learner's unlocked formula. */
export interface FormulaRecallState {
  user_id: string;
  formula_id: string;
  concept_id: string;
  session_id: string;
  unlocked_at: string;
  pinned: boolean;
  review_stage: number;
  recall_cycle: number;
  last_recalled_at: string | null;
  next_due_at: string;
  recall_count: number;
  miss_count: number;
}

/** Immutable audit record of one tap-only Formula Vault recall attempt. */
export interface FormulaRecallAttempt {
  attempt_id: string;
  client_attempt_id: string;
  user_id: string;
  formula_id: string;
  recall_cycle: number;
  stage: FormulaRecallStage;
  prompt_id: string;
  passed: boolean;
  revealed_first: boolean;
  misconception_tag: string | null;
  ticker: string | null;
  submitted_at: string;
}

/** One unlocked formula combined with its recall schedule for the Formula Vault list. */
export interface FormulaVaultItem {
  formula: StepFormula;
  state: FormulaRecallState;
  is_due: boolean;
  has_active_misconception: boolean;
  session_title: string;
  track_id: string;
}

/** Response payload returned by GET /api/vault/formulas. */
export interface FormulaVaultResponse {
  evaluated_at: string;
  due_count: number;
  unlocked_count: number;
  items: FormulaVaultItem[];
}

/** Request body toggling whether one unlocked formula is pinned in the Formula Vault. */
export interface FormulaPinRequest {
  pinned: boolean;
}

/** Answer-stripped active recall prompt returned by GET /api/vault/formulas/{formula_id}/recall. */
export interface FormulaRecallPrompt {
  formula_id: string;
  recall_cycle: number;
  stage: FormulaRecallStage;
  prompt_id: string;
  prompt_text: string;
  formula_frame: string | null;
  choices: RecallChoice[];
  tiles: string[];
  slot_count: number;
  segments: TrapSegment[];
  fix_choices: RecallChoice[];
  transfer_scene: Scene | null;
  ticker: string | null;
  fiscal_period: string | null;
}

/** Typed stage submission payload for POST /api/vault/formulas/{formula_id}/recall/submit. */
export interface FormulaRecallSubmitRequest {
  client_attempt_id: string;
  recall_cycle: number;
  stage: FormulaRecallStage;
  prompt_id: string;
  choice_id?: string | null;
  slot_tiles?: string[] | null;
  flawed_segment_id?: string | null;
  fix_id?: string | null;
  discriminate_formula_id?: string | null;
  reveal?: boolean;
  ticker?: string | null;
}

/** Deterministic grading outcome and next spaced-recall schedule after one recall submission. */
export interface FormulaRecallResult {
  passed: boolean;
  revealed_first: boolean;
  feedback: string;
  misconception_tag: string | null;
  resolved_misconception: boolean;
  next_review_stage: number;
  next_due_at: string;
  recall_cycle: number;
}
