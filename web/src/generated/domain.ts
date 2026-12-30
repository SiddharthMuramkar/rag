// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

export type SourceKind = "lecture" | "slide" | "sheet" | "post" | "lab_guide";

export type TrapCardSeverity = "concept_error" | "opinion_stress";

export type TrapOutcomeStatus = "clear" | "error_flagged" | "opinion_challenged" | "resolved";

export type ClassNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A human-resolvable citation to a slide, lecture timestamp, sheet range, or post, written by retrieval. */
export interface SourceRef {
  chunk_id: string;
  source_id: string;
  source_kind: "lecture" | "slide" | "sheet" | "post" | "lab_guide";
  locator: string;
  title: string;
  excerpt: string | null;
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

/** One lesson in the outline. `has_test` is worked out from its lesson file, never written in the outline. */
export interface Session {
  session_id: string;
  module_id: string;
  track_id: string;
  order: number;
  title: string;
  name: string;
  summary: string;
  lesson_id: string;
  objective_ids: string[];
  has_test: boolean;
}

/** A unit: a few lessons in a row about one thing. */
export interface Module {
  module_id: string;
  track_id: string;
  order: number;
  title: string;
  summary: string;
  session_ids: string[];
}

/** One of the seven courses. */
export interface Track {
  track_id: string;
  number: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  purpose: string;
  module_ids: string[];
}

/** One answer to a short-test question, as it is shown. */
export interface ChoiceOption {
  option_id: string;
  label: string;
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
