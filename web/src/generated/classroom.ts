// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import type { SourceRef } from "./domain";
import type { Scene, StepNumber } from "./lesson-steps";

export type AskKind = "ask" | "simpler" | "example" | "deeper" | "breakdown";

export type StepKey = "1" | "2" | "3";

/** A picture from the library: the lesson it lives in and the step it belongs to. */
export interface PictureRef {
  session_id: string;
  step: StepNumber;
}

/** One control the tutor moved: a slider gets a plain number ("0.2"), a switch "on" or "off", a choice its value. */
export interface PictureMove {
  control: string;
  value: string;
}

/** One reply from the tutor. `moves` comes first, so a claim about the picture can be checked while it is written. */
export interface TutorAnswer {
  moves: PictureMove[];
  say: string[];
  picture: PictureRef | null;
  next_questions: string[];
  cited_chunk_ids: string[];
  breakdown: Scene | null;
}

/** One question and its reply, as saved in the lesson's conversation. */
export interface ClassroomTurn {
  turn_id: string;
  client_turn_id: string;
  step: StepNumber;
  kind: AskKind;
  question: string;
  answer: TutorAnswer;
  sources: SourceRef[];
  created_at: string;
}

/** What the learner picked on one step, graded by the server; `tries` counts the different answers they tried. */
export interface StepAnswer {
  choice: number;
  correct: boolean;
  tries: number;
}

/** Everything saved about one learner in one lesson. `step` is the furthest step they have reached. `learner` is a stable made-up name for the signed-in person. The page also keeps progress on the device, and this tells it when that copy belongs to someone else. */
export interface ClassroomView {
  session_id: string;
  learner: string;
  step: StepNumber;
  answers: Partial<Record<StepKey, StepAnswer>>;
  positions: Partial<Record<StepKey, Record<string, number | boolean | string>>>;
  turns: ClassroomTurn[];
  finished: boolean;
  has_test: boolean;
  next_session_id: string | null;
  next_session_title: string | null;
  warmup: PictureRef | null;
}

/** What the page knows right now. Safe to send twice, late, or from an older tab. `step` is the furthest step reached. To record the answer to a question shown outside its own lesson, send that one answer without `positions`: it is saved without moving the learner's place. */
export interface ProgressUpdate {
  step?: StepNumber | null;
  answers?: Partial<Record<StepKey, number>>;
  positions?: Partial<Record<StepKey, Record<string, number | boolean | string>>>;
}

/** One question for the tutor. Send the same `client_turn_id` again to get the same reply again. */
export interface AskRequest {
  step: StepNumber;
  kind?: AskKind;
  message?: string;
  positions?: Record<string, number | boolean | string>;
  active_breakdown_turn_id?: string | null;
  breakdown_positions?: Record<string, number | boolean | string>;
  client_turn_id: string;
}

/** The lesson or lab that opens a locked lesson. */
export interface FinishFirst {
  id: string;
  title: string;
}

/** The `detail` of a 403: why this lesson is closed and what opens it. */
export interface LessonLocked {
  error: "session_locked";
  session_id: string;
  finish_first: FinishFirst | null;
  locked_reason: string;
  message: string;
}

/** First frame of every reply: the question was received and this is how it will be shown. */
export interface AckFrame {
  step: StepNumber;
  kind: AskKind;
  question: string;
  client_turn_id: string;
}

/** A short line to show while the tutor is working. */
export interface StatusFrame {
  message: string;
}

/** The reply so far. Each one replaces the one before it. */
export interface DeltaFrame {
  say: string[];
}

/** The finished, saved reply. Always the last frame when things went well. */
export interface FinalFrame {
  turn: ClassroomTurn;
}

/** Always the last frame when things went wrong; `simpler` is the written explanation to show instead. */
export interface ErrorFrame {
  code: "tutor_unavailable" | "tutor_slow" | "asked_a_lot";
  message: string;
  simpler: string;
}

/** What each server-sent event of `POST .../ask` carries, by event name. */
export interface ClassroomFrames {
  ack: AckFrame;
  status: StatusFrame;
  delta: DeltaFrame;
  final: FinalFrame;
  error: ErrorFrame;
}
