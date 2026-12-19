// Lesson state fixtures for component and hook tests. Ids and titles match the
// real course outline (class 1, lesson 2) so outline lookups resolve.

import type { ConceptCardResponse, LessonState, LessonTurnEntry } from "@/generated/api";
import type { Beat, WidgetMount } from "@/generated/domain";

export const FIXTURE_SESSION_ID = "session.1_02_income_statements";
export const FIXTURE_PREVIOUS_TITLE = "1. Financial Statements: An Overview";
export const FIXTURE_NEXT_ID = "session.1_02a_income_statements_illustrations";
export const FIXTURE_NEXT_TITLE = "2A. Income Statements: Illustrations";

export const WACC_MOUNT: WidgetMount = {
  widget: "WaccAssembler",
  props: {
    title: "Assembling the Weighted Average Cost of Capital",
    explanation: "Blend equity and after-tax debt by market-value weight.",
    company_label: "The Coca-Cola Company (KO)",
    risk_free_rate_pct: 4.25,
    beta: 0.65,
    equity_risk_premium_pct: 4.23,
    pre_tax_cost_of_debt_pct: 5.1,
    tax_rate_pct: 25.0,
    debt_weight_pct: 18.0,
  },
  anchor: "inline",
  interactive: true,
  report_events: true,
};

const CHECK = {
  prompt: "What time frame does an income statement measure?",
  concept_id: "concept.income_statement",
  expected_idea: "It measures revenues and expenses over a period of time.",
  choices: ["Revenues and expenses over a period of time.", "Cash in the bank on one exact afternoon."],
  correct_choice: "Revenues and expenses over a period of time.",
};

function beat(order: number, id: string, title: string, conceptId: string, widgets: WidgetMount[] = []): Beat {
  return {
    beat_id: id,
    session_id: FIXTURE_SESSION_ID,
    order,
    title,
    concept_id: conceptId,
    paragraphs: [{ text: `${title}, in plain words.`, terms: [conceptId], source_refs: [] }],
    widgets,
    allowed_widgets: widgets.map((w) => w.widget),
    check: null,
  };
}

export const BEATS: Beat[] = [
  beat(1, "beat.1_02_01_revenue", "Where revenue comes from", "concept.revenue"),
  beat(2, "beat.1_02_02_expenses", "Operating expenses", "concept.operating_expenses", [WACC_MOUNT]),
  beat(3, "beat.1_02_03_net_income", "From operating income to net income", "concept.net_income"),
];

export function turn(overrides: Partial<LessonTurnEntry> & { turn_id: string }): LessonTurnEntry {
  return {
    session_id: FIXTURE_SESSION_ID,
    beat_id: "beat.1_02_01_revenue",
    turn_index: 1,
    user_action: "start",
    user_message: "",
    tutor_turn: {
      say: [
        {
          text: "An income statement shows what the business earned and spent over a full year.",
          terms: ["concept.income_statement"],
          source_refs: [],
        },
      ],
      mount: [],
      check: null,
      advance: true,
      cited: [],
    },
    remediation_path_id: null,
    model_call_id: "mcall.1",
    client_turn_id: null,
    created_at: "2026-12-16T08:00:00Z",
    ...overrides,
  };
}

export const START_TURN = turn({ turn_id: "turn.1" });

export const ANSWER_TURN = turn({
  turn_id: "turn.2",
  turn_index: 2,
  user_action: "answer_check",
  user_message: "Revenues and expenses over a period of time.",
  tutor_turn: {
    say: [{ text: "Exactly: it covers a stretch of time, not one day.", terms: [], source_refs: [] }],
    mount: [],
    check: CHECK,
    advance: true,
    cited: [],
  },
});

export const BASE_STATE: LessonState = {
  session: {
    session_id: FIXTURE_SESSION_ID,
    module_id: "module.1_accounting_statements",
    track_id: "track.1_accounting",
    order: 2,
    title: "2. Income Statements: Measuring Profits",
    summary: "Follow one company from revenue down to net income.",
    lesson_id: "lesson.1_02_income_statements",
    objective_ids: ["obj.1_02_income_statements"],
    callbacks: [],
    has_test: true,
    is_capstone: false,
  },
  lesson: {
    lesson_id: "lesson.1_02_income_statements",
    session_id: FIXTURE_SESSION_ID,
    pedagogy_version: "v1_beats",
    beats: BEATS,
    rungs: [],
    learning_goals: [],
    optional_practice: [],
  },
  progress: {
    user_id: "offline-learner",
    session_id: FIXTURE_SESSION_ID,
    current_beat_id: "beat.1_02_01_revenue",
    completed_beat_ids: [],
    widget_states: {},
    active_rung: 1,
    visual_state: {},
    goal_evidence: {},
    updated_at: "2026-12-16T08:00:00Z",
  },
  turns: [START_TURN],
  active_remediation: null,
  remediation_history: [],
  mastery: {},
  callbacks: [],
  resurfaced_callbacks: [],
  has_test: true,
  session_completed: false,
  next_session_id: FIXTURE_NEXT_ID,
  next_session_title: FIXTURE_NEXT_TITLE,
  can_continue: true,
  ready_for_assessment: false,
  readiness_message: "2 beats remaining in this session.",
};

export function withState(overrides: Partial<LessonState>): LessonState {
  return { ...BASE_STATE, ...overrides };
}

export const CONCEPT_CARD: ConceptCardResponse = {
  concept: {
    concept_id: "concept.income_statement",
    name: "Income Statement",
    plain_definition: "A scorecard of money earned and spent over a stretch of time.",
    track_id: "track.1_accounting",
    difficulty: 1,
    abbreviations: ["P&L"],
    misconceptions: [],
    introduced_in_session_id: "session.1_01_financial_statements_overview",
  },
  mastery: {
    user_id: "offline-learner",
    concept_id: "concept.income_statement",
    level: "introduced",
    confidence: 0.3,
    evidence_count: 1,
    last_seen: "2026-12-16T08:00:00Z",
    decay_due_at: null,
    review_stage: 0,
  },
  prerequisites: [
    {
      concept_id: "concept.revenue",
      name: "Revenue",
      plain_definition: "Money a business brings in from selling things.",
      track_id: "track.1_accounting",
      difficulty: 1,
      abbreviations: [],
      misconceptions: [],
      introduced_in_session_id: null,
    },
  ],
  dependents: [],
  introduced_in_session_title: FIXTURE_PREVIOUS_TITLE,
};
