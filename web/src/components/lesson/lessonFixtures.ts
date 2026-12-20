// Lesson state fixtures for component and hook tests. Ids and titles match the
// real course outline (class 1, lesson 2) so outline lookups resolve.

import type { ConceptCardResponse, LessonState, LessonTurnEntry } from "@/generated/api";
import type { Beat, LadderRung, LearningGoal, PracticeQuestion, WidgetMount } from "@/generated/domain";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";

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

export const CLINIC_V2_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.clinic_scenario",
  catalog_id: "diversified.v2",
  mode: "lesson",
  title: "Clinic Cash vs. Accrual Profit",
  components: [
    {
      component: "VisualStage",
      id: "stage_clinic",
      title: "Clinic Cash vs. Accrual Profit",
      subtitle: "Month 1 of a neighborhood clinic",
      mode: "lesson",
      children: ["metrics_clinic", "eq_clinic", "ctrl_clinic"],
    },
    {
      component: "MetricStrip",
      id: "metrics_clinic",
      items: [
        { label: "Ending Cash", value: { "@path": "/computed/ending_cash" }, delta: null, unit: "USD", tone: "neutral" },
        { label: "Accrual Profit", value: { "@path": "/computed/net_income" }, delta: null, unit: "USD", tone: "positive" },
        { label: "Receivables (AR)", value: { "@path": "/computed/accounts_receivable" }, delta: null, unit: "USD", tone: "warning" },
      ],
    },
    {
      component: "EquationBar",
      id: "eq_clinic",
      left_label: "Total Assets",
      left_value: { "@path": "/computed/total_assets" },
      operator: "=",
      right_terms: [
        { label: "Liabilities", value: { "@path": "/computed/total_liabilities" }, sign: "+" },
        { label: "Owner Equity", value: { "@path": "/computed/book_equity" }, sign: "+" },
      ],
      balanced: { "@path": "/computed/bs_balanced" },
    },
    {
      component: "ControlGroup",
      id: "ctrl_clinic",
      title: "Test Month-1 Events",
      controls: [
        {
          control_id: "ctrl.billed_invoice",
          control_kind: "slider",
          label: "Billed Invoices ($)",
          binding: { "@path": "/inputs/billed_invoice" },
          min_value: 0,
          max_value: 50000,
          step: 1000,
          unit: "USD",
          options: [],
        },
        {
          control_id: "ctrl.collect_invoice",
          control_kind: "toggle",
          label: "Collect Billed Invoice Now",
          binding: { "@path": "/inputs/collect_invoice" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: [],
        },
      ],
    },
  ],
  data_model: [
    { path: "/inputs/starting_cash", value: 100000 },
    { path: "/inputs/bank_loan", value: 0 },
    { path: "/inputs/cash_sales", value: 10000 },
    { path: "/inputs/billed_invoice", value: 20000 },
    { path: "/inputs/variable_costs", value: 0 },
    { path: "/inputs/operating_expenses", value: 12000 },
    { path: "/inputs/equipment_purchase", value: 15000 },
    { path: "/inputs/collect_invoice", value: false },
    { path: "/computed/revenue", value: 30000 },
    { path: "/computed/contribution_margin", value: 30000 },
    { path: "/computed/breakeven_revenue", value: 12000 },
    { path: "/computed/net_income", value: 18000 },
    { path: "/computed/accounts_receivable", value: 20000 },
    { path: "/computed/operating_cash_flow", value: -2000 },
    { path: "/computed/ending_cash", value: 83000 },
    { path: "/computed/total_assets", value: 118000 },
    { path: "/computed/total_liabilities", value: 0 },
    { path: "/computed/book_equity", value: 118000 },
    { path: "/computed/bs_balanced", value: true },
  ],
};

export const ACCRUAL_V2_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.accrual_vs_cash",
  catalog_id: "diversified.v2",
  mode: "lesson",
  title: "Accrual Profit vs. Cash Flow Over 4 Quarters",
  components: [
    {
      component: "VisualStage",
      id: "stage_accrual",
      title: "Accrual Profit vs. Cash Flow Over 4 Quarters",
      subtitle: "Timing drives quarterly gaps",
      mode: "lesson",
      children: ["metrics_accrual"],
    },
    {
      component: "MetricStrip",
      id: "metrics_accrual",
      items: [
        { label: "Q1 Accrual Profit", value: { "@path": "/computed/q1_net_income" }, delta: null, unit: "USD", tone: "neutral" },
        { label: "Q1 Free Cash Flow", value: { "@path": "/computed/q1_fcf" }, delta: null, unit: "USD", tone: "negative" },
      ],
    },
  ],
  data_model: [
    { path: "/inputs/view_mode", value: "grouped" },
    { path: "/inputs/upfront_equipment", value: 15000 },
    { path: "/inputs/collection_lag_quarters", value: "1" },
    { path: "/computed/q1_net_income", value: 14250 },
    { path: "/computed/q1_fcf", value: -12000 },
  ],
};

export const V2_RUNGS: LadderRung[] = [
  {
    rung: 1,
    title: "Prepaid clinic memberships",
    guiding_question: "When cash arrives early, when does it count as revenue?",
    summary: "Everyday timing story separating cash received from revenue earned.",
    concept_ids: ["concept.accrual_vs_cash", "concept.revenue_recognition"],
    starter_macro: "accrual_vs_cash",
    source_refs: [],
  },
  {
    rung: 2,
    title: "From revenue to operating income",
    guiding_question: "How do costs step down from sales to profit?",
    summary: "Walk the core income statement lines cleanly.",
    concept_ids: ["concept.income_statement", "concept.operating_expenses"],
    starter_macro: "accrual_vs_cash",
    source_refs: [],
  },
  {
    rung: 3,
    title: "Coca-Cola FY2019 income statement",
    guiding_question: "Where do real filing lines sit from top to bottom?",
    summary: "Read a real audited income statement from revenue to net income.",
    concept_ids: ["concept.net_income"],
    starter_macro: "three_statements",
    source_refs: [],
  },
];

export const V2_GOALS: LearningGoal[] = [
  {
    goal_id: "goal.1_02_accrual",
    objective_id: "obj.1_02_income_statements",
    concept_id: "concept.accrual_vs_cash",
    statement: "Explain why prepaid cash is not revenue until earned.",
    evidence_hint: "Learner connects timing of service delivery to revenue recognition.",
  },
];

export const V2_OPTIONAL_PRACTICE: PracticeQuestion[] = [
  {
    practice_id: "prac.1_02_maintenance",
    concept_id: "concept.revenue_recognition",
    prompt: "A clinic collects $24,000 upfront for a 12-month maintenance contract. How much revenue is earned in Month 1?",
    expected_idea: "$2,000 is recognized in Month 1; the remaining $22,000 stays deferred.",
    choices: ["$2,000 earned now; $22,000 deferred", "$24,000 earned all in Month 1"],
    correct_choice: "$2,000 earned now; $22,000 deferred",
  },
];

export function makeV2LadderState(overrides: Partial<LessonState> = {}): LessonState {
  const base: LessonState = {
    ...BASE_STATE,
    lesson: {
      lesson_id: "lesson.1_02_income_statements",
      session_id: FIXTURE_SESSION_ID,
      pedagogy_version: "v2_ladder",
      beats: [],
      rungs: V2_RUNGS,
      learning_goals: V2_GOALS,
      optional_practice: V2_OPTIONAL_PRACTICE,
    },
    progress: {
      ...BASE_STATE.progress,
      current_beat_id: "",
      completed_beat_ids: [],
      active_rung: 1,
      visual_state: { active_surface: CLINIC_V2_SNAPSHOT, history: [] },
      goal_evidence: { "goal.1_02_accrual": "not_yet" },
    },
    turns: [
      turn({
        turn_id: "turn.v2.1",
        beat_id: "rung_1",
        tutor_turn: {
          say: [{ text: "Let's start with cash coming in before the work is done.", terms: ["concept.accrual_vs_cash"], source_refs: [] }],
          mount: [],
          check: null,
          advance: false,
          cited: [],
        },
      }),
    ],
    can_continue: false,
    ready_for_assessment: false,
    readiness_message: "Step 1 of 3.",
  };
  return { ...base, ...overrides };
}
