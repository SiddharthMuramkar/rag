// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import type { AskKind, ClassroomTurn, StepKey } from "./classroom";
import type { LessonStep, Scene, StepNumber } from "./lesson-steps";

/** One thing the learner can decide. `value` is what gets saved, and `reply` is what the page says back. */
export interface Call {
  value: string;
  text: string;
  reply: string;
}

/** Something to decide. No answer is marked right or wrong. */
export interface DecisionQuestion {
  prompt: string;
  calls: Call[];
}

/** Something that could change the learner's mind, and where to look for it next year. */
export interface Idea {
  text: string;
  reply: string;
}

/** The last page of a lab: what was found, what the learner makes of it, and what would change their mind. */
export interface Decision {
  title: string;
  intro: string;
  recap: Scene;
  questions: DecisionQuestion[];
  ideas: Idea[];
  away: string;
}

/** A line to look for in the report: the words companies use for it, and what it is in plain ones. */
export interface ReportLine {
  says: string;
  means: string;
}

/** One lab about one company, ready to show. */
export interface Practice {
  lab_id: string;
  ticker: string;
  company: string;
  year: string;
  report_url: string;
  steps: LessonStep[];
  decision: Decision;
  can_do: string;
  find_it: ReportLine[];
}

/** What a learner decided about one company, in the order the page asks. */
export interface SavedDecision {
  ticker: string;
  calls: string[];
  change_mind: string;
  decided_at: string;
}

/** The conversation with the tutor about one company: on the three steps, and about the decision. */
export interface LabTalk {
  ticker: string;
  steps: ClassroomTurn[];
  decision: ClassroomTurn[];
}

/** Everything saved about one learner in one lab. `learner` is the same made-up name the classroom uses, so a shared device can tell whose copy it keeps. `company` is the one they looked at last, in either lab. Decisions come newest first, one for each company. */
export interface LabView {
  lab_id: string;
  learner: string;
  finished: boolean;
  company: string | null;
  decisions: SavedDecision[];
  talk: LabTalk | null;
}

/** What the learner decided. Safe to send twice, and to send again once they've said what would change their mind. `answers` are the choices they picked on the three steps. A right one counts as remembering that idea. */
export interface DecisionUpdate {
  ticker: string;
  calls: string[];
  change_mind?: string;
  answers?: Partial<Record<StepKey, number>>;
}

/** A question for the tutor about one company. With `calls`, it is about the decision they have made. */
export interface LabAskRequest {
  step: StepNumber;
  kind?: AskKind;
  message?: string;
  positions?: Record<string, number | boolean | string>;
  active_breakdown_turn_id?: string | null;
  breakdown_positions?: Record<string, number | boolean | string>;
  client_turn_id: string;
  ticker: string;
  picks?: number[];
  calls?: string[];
}
