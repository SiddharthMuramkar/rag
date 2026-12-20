// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

export type SourceKind = "lecture" | "slide" | "sheet" | "post" | "lab_guide";

export type PedagogicalRung = "intuition" | "mechanics" | "exhibit";

export type ReasoningEffort = "none" | "low" | "medium" | "high" | "max";

export type PedagogyVersion = "v1_beats" | "v2_ladder";

export type RungNumber = 1 | 2 | 3;

export type GoalEvidenceStatus = "not_yet" | "observed" | "verified";

export type BeatAnchor = "before_text" | "inline" | "after_text";

export type ItemProvenance = "damodaran" | "diversified_authored";

export type FormGroup = "A" | "B" | "shared";

export type AssessmentItemRole = "current_lesson" | "interleaved_review";

export type MasteryLevel = "unseen" | "introduced" | "working" | "solid";

export type EvidenceKind = "lesson_ack" | "beat_check" | "widget_event" | "assessment_item";

export type MisconceptionState = "active" | "reviewed" | "resolved";

export type MisconceptionSourceKind = "assessment_item" | "lab_trap" | "lesson_check";

export type LabPhase = "investigate" | "defend" | "complete";

export type LabSessionStatus = "not_started" | "in_progress" | "revision_required" | "completed";

export type TrapCardSeverity = "concept_error" | "opinion_stress";

export type TrapOutcomeStatus = "clear" | "error_flagged" | "opinion_challenged" | "resolved";

export type ClassNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Item = MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem;

/** A human-resolvable citation to a slide, lecture timestamp, sheet range, or post, written by retrieval. */
export interface SourceRef {
  chunk_id: string;
  source_id: string;
  source_kind: "lecture" | "slide" | "sheet" | "post" | "lab_guide";
  locator: string;
  title: string;
}

/** An indexed teaching excerpt with concept tags and difficulty metadata, written by the ingestion pipeline. */
export interface Chunk {
  chunk_id: string;
  source_id: string;
  source_kind: "lecture" | "slide" | "sheet" | "post" | "lab_guide";
  track_id: string;
  module_id: string;
  session_id: string | null;
  session_ids: string[];
  concept_ids: string[];
  locator: string;
  prerequisites: string[];
  difficulty: number;
  pedagogical_rung: "intuition" | "mechanics" | "exhibit";
  text: string;
  text_for_embedding: string;
}

/** A concept- or session-filtered retrieval request bounded by learner difficulty, written by the tutor or generator. */
export interface Query {
  text: string;
  concepts: string[];
  session_ids: string[] | null;
  tracks: string[] | null;
  max_difficulty: number | null;
  k: number;
  source_kinds: Array<"lecture" | "slide" | "sheet" | "post" | "lab_guide"> | null;
  preview_only: boolean;
}

/** A scored chunk returned from either recall or rerank retrieval stages, written by the retrieval service. */
export interface Hit {
  chunk: Chunk;
  score: number;
  stage: "recall" | "rerank";
}

/** A logged LLM invocation capturing prompt version, tokens, latency, and validation health, written by model adapters. */
export interface ModelCallRecord {
  call_id: string;
  call_site: string;
  model_id: string;
  prompt_version: string;
  provider: string | null;
  reasoning_effort: "none" | "low" | "medium" | "high" | "max" | null;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  ttft_ms: number | null;
  first_attempt_valid: boolean;
  fallback_used: boolean;
  error: string | null;
  session_id: string | null;
  created_at: string;
}

/** A logged retrieval query showing filters, candidate count, and final hits, written by the retrieval service. */
export interface RetrievalCallRecord {
  call_id: string;
  query_text: string;
  concept_filters: string[];
  track_filters: string[];
  max_difficulty: number | null;
  candidate_count: number;
  hit_chunk_ids: string[];
  top_score: number | null;
  latency_ms: number;
  session_id: string | null;
  preview_only: boolean;
  created_at: string;
}

/** A named, testable finance idea shared across the entire curriculum, authored in concept seed files. */
export interface Concept {
  concept_id: string;
  name: string;
  plain_definition: string;
  track_id: string;
  introduced_in_session_id: string | null;
  difficulty: number;
  abbreviations: string[];
  misconceptions: string[];
}

/** A directed prerequisite dependency from one Concept to a downstream Concept, authored in concept seed files. */
export interface ConceptEdge {
  prerequisite_id: string;
  dependent_id: string;
  reason: string;
}

/** An observable competency attached to a Session that binds Concepts to assessment criteria, authored in curriculum content. */
export interface Objective {
  objective_id: string;
  session_id: string;
  description: string;
  concept_ids: string[];
  critical: boolean;
  outcome_ref: number | null;
}

/** A registered interactive teaching artifact describing its schema and renderer, emitted by the widget registry. */
export interface Widget {
  name: string;
  title: string;
  teaches: string;
  component_name: string;
  props_schema: Record<string, unknown>;
  event_schema: Record<string, unknown>;
}

/** A typed control manipulation performed by a learner inside a widget, emitted by the web client and stored by the lesson API. */
export interface WidgetEvent {
  event_id: string;
  user_id: string;
  session_id: string;
  beat_id: string;
  widget: string;
  control: string;
  old_value: unknown;
  new_value: unknown;
  output_snapshot: Record<string, unknown>;
  recorded_at: string;
}

/** A short, ADHD-friendly chunk of teaching prose with linked terms and citations, written by curriculum authors or the tutor. */
export interface Paragraph {
  text: string;
  terms: string[];
  source_refs: SourceRef[];
}

/** A single-idea comprehension probe concluding a Beat, authored in lesson content or generated by the tutor. */
export interface CheckQuestion {
  prompt: string;
  concept_id: string;
  expected_idea: string;
  choices: string[] | null;
  correct_choice: string | null;
}

/** A server-validated instruction to mount a registered interactive widget inside a Beat, written by lesson content or the tutor. */
export interface WidgetMount {
  widget: string;
  props: Record<string, unknown>;
  anchor: "before_text" | "inline" | "after_text";
  interactive: boolean;
  report_events: boolean;
}

/** The atomic single-idea teaching unit inside a Lesson, authored in session content files. */
export interface Beat {
  beat_id: string;
  session_id: string;
  order: number;
  concept_id: string;
  title: string;
  paragraphs: Paragraph[];
  widgets: WidgetMount[];
  allowed_widgets: string[];
  check: CheckQuestion | null;
}

/** An optional ungraded wrap-up question with fresh inputs offered before starting an isolated Mastery Test. */
export interface PracticeQuestion {
  practice_id: string;
  concept_id: string;
  prompt: string;
  expected_idea: string;
  choices: string[] | null;
  correct_choice: string | null;
}

/** One rung on a v2 Lesson's three-step Abstraction Ladder from everyday question to sourced exhibit. */
export interface LadderRung {
  rung: 1 | 2 | 3;
  title: string;
  guiding_question: string;
  summary: string;
  concept_ids: string[];
  starter_macro: string | null;
  source_refs: SourceRef[];
}

/** An observable statement of what a Learner should explain, predict, or demonstrate during a v2 Lesson. */
export interface LearningGoal {
  goal_id: string;
  objective_id: string;
  concept_id: string;
  statement: string;
  evidence_hint: string;
}

/** An observed or verified update against one authored LearningGoal during a v2 Tutor turn. */
export interface GoalEvidenceUpdate {
  goal_id: string;
  status: "not_yet" | "observed" | "verified";
  evidence_note: string;
}

/** Lean strict-schema v2 Tutor output streamed via NativeOutput without untyped widget mounts or inline checks. */
export interface TutorReply {
  say: Paragraph[];
  cited_chunk_ids: string[];
  goal_evidence_updates: GoalEvidenceUpdate[];
  advance_suggestion: boolean;
}

/** A Session's structured teaching plan supporting both frozen v1_beats and v2_ladder Abstraction Ladders. */
export interface Lesson {
  lesson_id: string;
  session_id: string;
  pedagogy_version: "v1_beats" | "v2_ladder";
  beats: Beat[];
  rungs: LadderRung[];
  learning_goals: LearningGoal[];
  optional_practice: PracticeQuestion[];
}

/** One self-contained sitting pairing exactly one Lesson with one Assessment surface, authored in curriculum content. */
export interface Session {
  session_id: string;
  module_id: string;
  track_id: string;
  order: number;
  title: string;
  summary: string;
  lesson_id: string;
  objective_ids: string[];
  callbacks: string[];
  has_test: boolean;
  is_capstone: boolean;
}

/** A themed cluster of ordered Sessions inside a Track, authored in curriculum content. */
export interface Module {
  module_id: string;
  track_id: string;
  order: number;
  title: string;
  summary: string;
  session_ids: string[];
}

/** One of the seven top-level finance courses spanning the curriculum arc, authored in curriculum seed files. */
export interface Track {
  track_id: string;
  number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  purpose: string;
  module_ids: string[];
}

/** The legacy v1 structured output emitted by the tutor agent for one learner turn, written by agent/tutor.py. */
export interface TutorTurn {
  say: Paragraph[];
  mount: WidgetMount[];
  check: CheckQuestion | null;
  advance: boolean;
  cited: SourceRef[];
}

/** An answer choice displayed on a multiple-choice item, written by item authors or generator. */
export interface ChoiceOption {
  option_id: string;
  label: string;
}

/** A wrong multiple-choice option encoding an optional misconception note and its remediation target. */
export interface Distractor {
  option_id: string;
  label: string;
  misconception: string | null;
  remediation_concept_id: string;
  remediation_beat_id: string | null;
}

/** One scorable standard inside an open-ended interpretation rubric, written by item authors or generator. */
export interface RubricCriterion {
  criterion_id: string;
  description: string;
  max_points: number;
}

/** A closed test question with one correct option and named misconception distractors, stored in item_pool. */
export interface MultipleChoiceItem {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  explanation: string | null;
  source_refs: SourceRef[];
  reviewed: boolean;
  active: boolean;
  provenance: "damodaran" | "diversified_authored";
  form_group: "A" | "B" | "shared";
  exhibit_ready: boolean;
  item_type: "multiple_choice";
  options: ChoiceOption[];
  correct_option_id: string;
  distractors: Distractor[];
}

/** A calculation test question graded deterministically with tolerance and unit checking, stored in item_pool. */
export interface NumericItem {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  explanation: string | null;
  source_refs: SourceRef[];
  reviewed: boolean;
  active: boolean;
  provenance: "damodaran" | "diversified_authored";
  form_group: "A" | "B" | "shared";
  exhibit_ready: boolean;
  item_type: "numeric";
  expected_value: number;
  tolerance: number;
  unit: string;
  accepts_work: boolean;
  remediation_concept_id: string;
  remediation_beat_id: string | null;
}

/** A categorization test question mapping line items or scenarios to financial categories, stored in item_pool. */
export interface ClassificationItem {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  explanation: string | null;
  source_refs: SourceRef[];
  reviewed: boolean;
  active: boolean;
  provenance: "damodaran" | "diversified_authored";
  form_group: "A" | "B" | "shared";
  exhibit_ready: boolean;
  item_type: "classification";
  prompt_items: string[];
  categories: string[];
  expected_mapping: Record<string, string>;
  explanations: Record<string, string>;
  remediation_concept_id: string;
}

/** An open short-answer question probing a real filing excerpt or chart against a structured rubric, stored in item_pool. */
export interface InterpretationItem {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  explanation: string | null;
  source_refs: SourceRef[];
  reviewed: boolean;
  active: boolean;
  provenance: "damodaran" | "diversified_authored";
  form_group: "A" | "B" | "shared";
  exhibit_ready: boolean;
  item_type: "interpretation";
  artifact_excerpt: string;
  rubric: RubricCriterion[];
  remediation_concept_id: string;
}

/** A hands-on valuation model task graded deterministically on resulting model values, stored in item_pool. */
export interface ModelTaskItem {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  prompt: string;
  explanation: string | null;
  source_refs: SourceRef[];
  reviewed: boolean;
  active: boolean;
  provenance: "damodaran" | "diversified_authored";
  form_group: "A" | "B" | "shared";
  exhibit_ready: boolean;
  item_type: "model_task";
  initial_props: Record<string, unknown>;
  expected_assertions: Record<string, number>;
  tolerance: number;
  remediation_concept_id: string;
}

/** One frozen Assessment Item paired with its grading role (current lesson vs. interleaved spaced review). */
export interface AssessmentItem {
  item: MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem;
  role: "current_lesson" | "interleaved_review";
}

/** A frozen set of sampled Items persisted before a learner starts an isolated test, written by assessment/sampler.py. */
export interface Assessment {
  assessment_id: string;
  user_id: string;
  session_id: string;
  items: Array<MultipleChoiceItem | NumericItem | ClassificationItem | InterpretationItem | ModelTaskItem>;
  item_roles: Record<string, "current_lesson" | "interleaved_review">;
  created_at: string;
  frozen: true;
}

/** One learner answer to one Assessment Item within an Attempt, append-only after submit and written by the assessment API. */
export interface Response {
  response_id: string;
  attempt_id: string;
  item_id: string;
  answer: Record<string, unknown>;
  work_shown: string | null;
  answered_at: string;
}

/** One rubric criterion score and plain-language justification, written by assessment/grader.py. */
export interface CriterionScore {
  criterion_id: string;
  points_awarded: number;
  max_points: number;
  justification: string;
}

/** A concrete pointer to the Concept and specific Beat that fixes a missed item, written by assessment/remediation.py. */
export interface RemediationTarget {
  concept_id: string;
  beat_id: string | null;
  reason: string;
}

/** The deterministic or rubric-graded outcome for one Item in a submitted Attempt, written by assessment/grader.py. */
export interface ItemGrade {
  item_id: string;
  objective_id: string;
  concept_ids: string[];
  correct: boolean;
  justification: string;
  criterion_scores: CriterionScore[];
  remediation: RemediationTarget | null;
  role: "current_lesson" | "interleaved_review";
}

/** A per-Concept diagnostic work order displayed on the assessment result page, written by assessment/remediation.py. */
export interface ConceptBreakdown {
  concept_id: string;
  status: "solid" | "gap";
  summary: string;
  remediation_beat_ids: string[];
}

/** One learner run at a frozen Assessment, resumable until submitted and immutable afterward, written by assessment runtime. */
export interface Attempt {
  attempt_id: string;
  assessment_id: string;
  user_id: string;
  session_id: string;
  status: "in_progress" | "submitted" | "discarded";
  started_at: string;
  submitted_at: string | null;
  responses: Response[];
  item_grades: ItemGrade[];
  concept_breakdown: ConceptBreakdown[];
  passed: boolean | null;
}

/** An immutable audit record explaining why a learner's Mastery level changed, written by the mastery service. */
export interface MasteryEvidence {
  evidence_id: string;
  user_id: string;
  concept_id: string;
  kind: "lesson_ack" | "beat_check" | "widget_event" | "assessment_item";
  from_level: "unseen" | "introduced" | "working" | "solid";
  to_level: "unseen" | "introduced" | "working" | "solid";
  source_id: string;
  attempt_id: string | null;
  item_id: string | null;
  widget_event_id: string | null;
  summary: string;
  recorded_at: string;
}

/** A learner's current proficiency, confidence, and decay schedule for one Concept, maintained by the mastery service. */
export interface Mastery {
  user_id: string;
  concept_id: string;
  level: "unseen" | "introduced" | "working" | "solid";
  confidence: number;
  last_seen: string | null;
  decay_due_at: string | null;
  evidence_count: number;
  review_stage: number;
}

/** A three-state misconception record owned by persistence and cleared only after re-verification. */
export interface MisconceptionEntry {
  misconception_id: string;
  user_id: string;
  concept_id: string;
  source_kind: "assessment_item" | "lab_trap" | "lesson_check";
  source_id: string;
  summary: string;
  state: "active" | "reviewed" | "resolved";
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

/** A learner's active resume pointer inside one of the seven Tracks, maintained by the curriculum and lesson services. */
export interface Enrollment {
  user_id: string;
  track_id: string;
  current_session_id: string | null;
  current_beat_id: string | null;
  updated_at: string;
}

/** Continuous per-beat and widget-state checkpoint enabling exact one-click resume, written by the lesson API. */
export interface LessonProgress {
  user_id: string;
  session_id: string;
  current_beat_id: string;
  completed_beat_ids: string[];
  widget_states: Record<string, Record<string, unknown>>;
  active_rung: number;
  visual_state: Record<string, unknown>;
  goal_evidence: Record<string, "not_yet" | "observed" | "verified">;
  updated_at: string;
}

/** One prerequisite concept taught during an adaptive decomposition detour, written by agent/decomposition.py. */
export interface RemediationStep {
  concept_id: string;
  beat_id: string | null;
  widget_used: string | null;
  demonstrated: boolean;
}

/** The recorded trail from a learner's confusion point down to their DAG frontier and back up to reassembly, written by the tutor. */
export interface RemediationPath {
  path_id: string;
  user_id: string;
  session_id: string;
  target_concept_id: string;
  frontier_concept_id: string;
  steps: RemediationStep[];
  reassembled: boolean;
  created_at: string;
}

/** The persistent Anchor Company chosen by a Learner from the curated library across all seven Classes. */
export interface AnchorCompanySelection {
  user_id: string;
  ticker: string;
  selected_at: string;
  updated_at: string;
}

/** Client-safe Real-World Lab metadata omitting server-only Trap Cards. */
export interface LabClientView {
  lab_id: string;
  track_id: string;
  class_number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  after_session_id: string;
  title: string;
  summary: string;
  is_class_gate: boolean;
  allowed_concept_ids: string[];
  starter_macro: string;
}

/** One verified deterministic metric pinned to a Decision Brief strictly via a /computed/* JSON Pointer path. */
export interface EvidencePill {
  label: string;
  computed_path: string;
  formatted_value: string;
}

/** The concrete judgment call(s) recorded by a Learner or deterministic baseline snapshot in a Decision Brief. */
export interface LabVerdict {
  primary_call: string;
  secondary_call: string | null;
  is_baseline_snapshot: boolean;
}

/** The recorded Phase 2 evaluation result for one Trap Card during a Real-World Lab defense. */
export interface TrapOutcome {
  trap_id: string;
  concept_id: string;
  severity: "concept_error" | "opinion_stress";
  status: "clear" | "error_flagged" | "opinion_challenged" | "resolved";
  note: string;
}

/** The structured judgment artifact saved by a Learner to complete a Real-World Lab. */
export interface DecisionBrief {
  brief_id: string;
  user_id: string;
  lab_id: string;
  class_number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  ticker: string;
  peer_ticker: string;
  verdict: LabVerdict;
  evidence_pills: EvidencePill[];
  falsifier: string;
  trap_outcomes: TrapOutcome[];
  revision_count: number;
  created_at: string;
  updated_at: string;
}

/** In-progress or completed Real-World Lab checkpoint persisted for one Learner and Lab. */
export interface LabSessionState {
  user_id: string;
  lab_id: string;
  anchor_ticker: string;
  peer_ticker: string;
  phase: "investigate" | "defend" | "complete";
  status: "not_started" | "in_progress" | "revision_required" | "completed";
  visual_state: Record<string, unknown>;
  draft_brief: DecisionBrief | null;
  updated_at: string;
}
