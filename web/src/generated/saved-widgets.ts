// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import type { Scene, StepNumber } from "./lesson-steps";

export type SavedWidgetSourceKind = "lesson_widget" | "breakdown_widget";

export type ControlPositionValue = boolean | number | string;

/** One deterministic formatted figure extracted from a saved Widget snapshot. */
export interface SavedWidgetMetric {
  label: string;
  formatted: string;
  raw: number | null;
  tone: string | null;
}

/** Server-recomputed takeaway sentence and summary metrics for a saved Widget. */
export interface SavedWidgetOutputs {
  takeaway: string;
  metrics: SavedWidgetMetric[];
}

/** Self-contained snapshot of a Lesson Widget or Tutor Breakdown saved to a learner's Notebook. */
export interface SavedWidget {
  saved_widget_id: string;
  learner_id: string;
  source_kind: SavedWidgetSourceKind;
  lesson_id: string;
  step_index: StepNumber;
  turn_id: string | null;
  title: string;
  view_kind: string;
  widget_spec: Scene;
  control_positions: Record<string, ControlPositionValue>;
  computed_outputs: SavedWidgetOutputs;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Lightweight Saved Widget row for Notebook list responses without full widget_spec JSON. */
export interface SavedWidgetSummary {
  saved_widget_id: string;
  source_kind: SavedWidgetSourceKind;
  lesson_id: string;
  step_index: StepNumber;
  turn_id: string | null;
  title: string;
  view_kind: string;
  computed_outputs: SavedWidgetOutputs;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Lean save request carrying provenance and control positions only; server recomputes spec and math. */
export interface SaveWidgetRequest {
  client_save_id: string;
  source_kind: SavedWidgetSourceKind;
  lesson_id: string;
  step_index: StepNumber;
  turn_id?: string | null;
  control_positions?: Record<string, ControlPositionValue>;
  title?: string | null;
  note?: string | null;
}

/** Partial update request for a saved Widget's title, note, or control positions. */
export interface UpdateSavedWidgetRequest {
  title?: string | null;
  note?: string | null;
  clear_note?: boolean;
  control_positions?: Record<string, ControlPositionValue> | null;
}

/** Request duplicating an existing saved Widget with optional adjusted title, note, or positions. */
export interface CopySavedWidgetRequest {
  client_save_id: string;
  title?: string | null;
  note?: string | null;
  control_positions?: Record<string, ControlPositionValue> | null;
}

/** Response returned when creating, deduping, or copying a saved Widget. */
export interface SaveWidgetResponse {
  widget: SavedWidget;
  deduped: boolean;
}

/** Paginated list of Saved Widget summaries returned by GET /api/saved-widgets. */
export interface SavedWidgetListResponse {
  items: SavedWidgetSummary[];
  total: number;
  next_offset: number | null;
}

/** Confirmation payload returned by DELETE /api/saved-widgets/{saved_widget_id}. */
export interface DeleteSavedWidgetResponse {
  deleted: boolean;
  saved_widget_id: string;
}
