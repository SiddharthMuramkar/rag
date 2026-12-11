export type HeroTabId = "wacc" | "adaptive" | "lifecycle" | "quiz";

export type AdaptiveMode = "dense" | "adapted";

export type ConceptNodeRole = "input" | "driver" | "pitfall" | "output";

export type LifeCycleStageId =
  | "startup"
  | "young-growth"
  | "high-growth"
  | "mature-growth"
  | "mature-stable"
  | "decline";

export type WaccField = "ke" | "kd" | "debtWeight" | "taxRate";

export type FollowUpChipId = "test-45-debt" | "explain-simpler" | "check-quiz";

export type HeroScenario = {
  id: HeroTabId;
  label: string;
  courseCode: string;
  unitTitle: string;
  courseSlug: string;
  dockLabel: string;
  dockAriaLabel: string;
  accent: string;
  accentText: string;
  question: string;
  answerLead: string;
  answerBullets: readonly string[];
  citation: string;
  chunkCount: string;
  starterPrompt: string;
  /** Duration of this scene during autopilot tour (ms) for dock progress sweep. */
  autopilotDurationMs: number;
};

export type WaccInputs = {
  ke: number;
  kd: number;
  debtWeight: number;
  taxRate: number;
  fcff: number;
  g: number;
};

export type WaccComputation = {
  equityWeight: number;
  afterTaxKd: number;
  wacc: number;
  spread: number;
  nearBoundary: boolean;
  waccDisplay: string;
  spreadDisplay: string;
  impliedEv: number | null;
  impliedEvDisplay: string;
  isUndefined: boolean;
};

export const WACC_DEFAULTS: WaccInputs = {
  ke: 9.2,
  kd: 5.4,
  debtWeight: 25,
  taxRate: 25,
  fcff: 120,
  g: 2.5,
} as const;

export const HERO_SCENARIOS: readonly HeroScenario[] = [
  {
    id: "wacc",
    label: "WACC Calculator",
    courseCode: "VAL-301",
    unitTitle: "WACC & Hurdle Rate",
    courseSlug: "valuation",
    dockLabel: "WACC Engine",
    dockAriaLabel: "Switch preview to WACC Calculator",
    accent: "#8ab0ff",
    accentText: "#8ab0ff",
    question: "How do I compute WACC and test how leverage shifts enterprise value?",
    answerLead:
      "Cost of capital weights your cost of equity and after-tax cost of debt by market values — never book values.",
    answerBullets: [
      "Ke = Rf + β × ERP using a bottom-up levered beta.",
      "Kd(after-tax) = (Rf + Default Spread) × (1 − t).",
      "Adjust the sliders on the right to see WACC and implied firm value update live.",
    ],
    citation: "Valuation · Session 04 · Cost of Capital · Slide 18",
    chunkCount: "4 of 6 chunks cited",
    starterPrompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
    autopilotDurationMs: 5300,
  },
  {
    id: "adaptive",
    label: "Confusion-Breaker",
    courseCode: "ACC-101",
    unitTitle: "Operating Income & ROIC",
    courseSlug: "accounting",
    dockLabel: "Confusion-Breaker",
    dockAriaLabel: "Switch preview to Confusion-Breaker",
    accent: "#3dd68c",
    accentText: "#3dd68c",
    question: "What does Return on Invested Capital (ROIC) actually measure?",
    answerLead:
      "ROIC divides after-tax operating income by invested book capital net of non-operating cash.",
    answerBullets: [
      "Numerator: NOPAT = EBIT × (1 − t), isolating operating earnings before financing.",
      "Denominator: Invested Capital = BV Debt + BV Equity − Cash.",
      "Compare ROIC against WACC to test whether reinvestment creates or destroys value.",
    ],
    citation: "Accounting · Session 05 · Return on Invested Capital · Slide 11",
    chunkCount: "5 of 6 chunks cited",
    starterPrompt:
      "I don't understand Return on Invested Capital (ROIC). Can you break it down with a simple real-world analogy?",
    autopilotDurationMs: 5600,
  },
  {
    id: "lifecycle",
    label: "Corporate Life Cycle",
    courseCode: "CLC-501",
    unitTitle: "Financing & Value Levers",
    courseSlug: "corporate-life-cycle",
    dockLabel: "Life Cycle",
    dockAriaLabel: "Switch preview to Corporate Life Cycle",
    accent: "#b080f6",
    accentText: "#c49dff",
    question: "How should financing and payout policy evolve as a company matures?",
    answerLead:
      "A company's age dictates both its capacity to carry debt and whether cash belongs in reinvestment or shareholder payouts.",
    answerBullets: [
      "Start-up and Young Growth firms carry high operating risk — equity absorbs volatility.",
      "Mature firms generate surplus free cash flow and balance debt tax shields with payouts.",
      "Select any of the 6 stages on the right to inspect financing mix, cash flows, and valuation levers.",
    ],
    citation: "Corporate Life Cycle · Session 01 · The Arc of a Business · Slide 09",
    chunkCount: "5 of 6 chunks cited",
    starterPrompt:
      "How do a firm's financing and dividend choices change across the six stages of the corporate life cycle?",
    autopilotDurationMs: 5500,
  },
  {
    id: "quiz",
    label: "Mastery Quiz",
    courseCode: "CF-201",
    unitTitle: "Cost of Capital",
    courseSlug: "corporate-finance",
    dockLabel: "Mastery Quiz",
    dockAriaLabel: "Switch preview to Mastery Quiz",
    accent: "#ff8b5d",
    accentText: "#ff9b73",
    question: "Quiz me on cost of capital from the CF-201 mastery exam.",
    answerLead:
      "Score 75% or higher on graded mastery checks to unlock the next lesson — missed items link directly back to targeted concepts.",
    answerBullets: [
      "Drawn from Damodaran's 559 real post-class exam questions.",
      "Focus on why market weights reflect the true opportunity cost of raising capital today.",
      "Pick an option on the right to grade it immediately with a grounded rationale.",
    ],
    citation: "Corporate Finance · Post-Class Mastery Exam · Session 04",
    chunkCount: "3 of 5 chunks cited",
    starterPrompt:
      "Quiz me on the cost of capital material from the post-class exams, one question at a time.",
    autopilotDurationMs: 4800,
  },
] as const;

export type FollowUpChip = {
  id: FollowUpChipId;
  label: string;
};

export const HERO_FOLLOW_UP_CHIPS: readonly FollowUpChip[] = [
  { id: "test-45-debt", label: "Test 45% debt" },
  { id: "explain-simpler", label: "Too fast — explain simpler" },
  { id: "check-quiz", label: "Check my understanding" },
] as const;

export const PIPELINE_PHASES = [
  "Retrieving",
  "Reranking",
  "Generating",
  "Widgets",
] as const;

export function computeHeroWacc(inputs: WaccInputs): WaccComputation {
  const equityWeight = 100 - inputs.debtWeight;
  const afterTaxKd = inputs.kd * (1 - inputs.taxRate / 100);
  const wacc = (equityWeight / 100) * inputs.ke + (inputs.debtWeight / 100) * afterTaxKd;
  const spread = wacc - inputs.g;
  const nearBoundary = Math.abs(spread) < 0.05;
  const waccDisplay = wacc.toFixed(nearBoundary ? 3 : 2);
  const isPositiveSpread = spread > 1e-12;
  const spreadDisplay = isPositiveSpread
    ? `+${spread.toFixed(nearBoundary ? 3 : 2)}%`
    : "0.00% (floor)";
  const impliedEv = isPositiveSpread ? (inputs.fcff * 100) / spread : null;
  const impliedEvDisplay =
    impliedEv !== null
      ? `$${Math.round(impliedEv).toLocaleString("en-US")}M`
      : "Undefined (WACC <= g)";

  return {
    equityWeight,
    afterTaxKd,
    wacc,
    spread,
    nearBoundary,
    waccDisplay,
    spreadDisplay,
    impliedEv,
    impliedEvDisplay,
    isUndefined: impliedEv === null,
  };
}

export function buildWaccDeltaReaction(
  inputs: WaccInputs,
  computed: WaccComputation,
  lastChangedField: WaccField | null,
): string | null {
  const isDefault =
    inputs.ke === WACC_DEFAULTS.ke &&
    inputs.kd === WACC_DEFAULTS.kd &&
    inputs.debtWeight === WACC_DEFAULTS.debtWeight &&
    inputs.taxRate === WACC_DEFAULTS.taxRate;

  if (isDefault && lastChangedField === null) {
    return null;
  }

  if (computed.isUndefined) {
    return `WACC reached ${computed.waccDisplay}% (<= g = ${inputs.g.toFixed(1)}%) -> perpetuity valuation is Undefined (WACC <= g).`;
  }

  if (lastChangedField === "debtWeight" || lastChangedField === null) {
    if (inputs.debtWeight === WACC_DEFAULTS.debtWeight) {
      return `Debt weight returned to ${inputs.debtWeight}% -> WACC is ${computed.waccDisplay}% with implied value ${computed.impliedEvDisplay}.`;
    }

    const baseline = computeHeroWacc({
      ...inputs,
      debtWeight: WACC_DEFAULTS.debtWeight,
    });
    const waccDelta = computed.wacc - baseline.wacc;
    const costGap = computed.afterTaxKd - inputs.ke;
    const debtRose = inputs.debtWeight > WACC_DEFAULTS.debtWeight;

    if (Math.abs(costGap) <= 1e-9 || Math.abs(waccDelta) <= 1e-9) {
      return `Debt weight ${debtRose ? "rose" : "fell"} to ${inputs.debtWeight}% -> after-tax debt (${computed.afterTaxKd.toFixed(2)}%) matches Ke (${inputs.ke.toFixed(1)}%), leaving WACC unchanged at ${computed.waccDisplay}% (${computed.impliedEvDisplay}).`;
    }

    if (debtRose) {
      if (waccDelta < 0) {
        return `Debt weight rose to ${inputs.debtWeight}% -> tax shield lowered WACC to ${computed.waccDisplay}%, lifting implied value to ${computed.impliedEvDisplay}.`;
      }
      return `Debt weight rose to ${inputs.debtWeight}% -> costlier after-tax debt (${computed.afterTaxKd.toFixed(2)}% > Ke ${inputs.ke.toFixed(1)}%) raised WACC to ${computed.waccDisplay}%, trimming implied value to ${computed.impliedEvDisplay}.`;
    }

    if (waccDelta > 0) {
      return `Debt weight fell to ${inputs.debtWeight}% -> smaller tax shield raised WACC to ${computed.waccDisplay}%, trimming implied value to ${computed.impliedEvDisplay}.`;
    }
    return `Debt weight fell to ${inputs.debtWeight}% -> shifting out of costlier after-tax debt (${computed.afterTaxKd.toFixed(2)}% > Ke ${inputs.ke.toFixed(1)}%) lowered WACC to ${computed.waccDisplay}%, lifting implied value to ${computed.impliedEvDisplay}.`;
  }

  if (lastChangedField === "ke") {
    return `Cost of equity moved to ${inputs.ke.toFixed(1)}% -> WACC shifted to ${computed.waccDisplay}%, implying ${computed.impliedEvDisplay}.`;
  }

  if (lastChangedField === "kd") {
    return `Pre-tax debt cost moved to ${inputs.kd.toFixed(1)}% (after-tax ${computed.afterTaxKd.toFixed(2)}%) -> WACC is now ${computed.waccDisplay}%, implying ${computed.impliedEvDisplay}.`;
  }

  return `Marginal tax rate set to ${inputs.taxRate}% -> after-tax debt is ${computed.afterTaxKd.toFixed(2)}%, putting WACC at ${computed.waccDisplay}% (${computed.impliedEvDisplay}).`;
}

// ---------------------------------------------------------------------------
// Scenario 2: ACC-101 Adaptive Confusion-Breaker (ROIC -> Coffee Shop Map)
// ---------------------------------------------------------------------------

export const ADAPTIVE_DENSE_FORMULA = {
  expression: "ROIC = EBIT(1 - t) / (BV Debt + BV Equity - Cash)",
  metrics: [
    { label: "EBIT", value: "$42.0M" },
    { label: "Tax Rate (t)", value: "25%" },
    { label: "BV Debt", value: "$110.0M" },
    { label: "BV Equity", value: "$140.0M" },
    { label: "Cash", value: "$40.0M" },
    { label: "Computed ROIC", value: "15.0%" },
  ],
} as const;

export const ADAPTIVE_ANALOGY_PROSE = {
  badge: "Adapted · Plain-English Analogy",
  capabilityTag: "AdaptiveConfusionCapability",
  lead: "Picture opening a neighborhood coffee shop with $100,000 put into espresso machines, rent deposits, and beans.",
  bullets: [
    "Every day you sell lattes and pay baristas and rent — what stays in the register is your operating profit ($20,000/yr).",
    "After paying $5,000 in taxes, the shop keeps $15,000 of real after-tax operating profit.",
    "Your true return (ROIC) is simply $15,000 kept divided by $100,000 put to work — 15%.",
  ],
} as const;

export type CoffeeConceptNode = {
  id: "cash-put-in" | "daily-profit" | "taxes-paid" | "true-return";
  label: string;
  role: ConceptNodeRole;
  roleLabel: string;
  accent: string;
  accentBg: string;
  metric: string;
  plainExplanation: string;
  accountingBridge: string;
  edgeLabelToNext?: string;
};

export const COFFEE_CONCEPT_NODES: readonly CoffeeConceptNode[] = [
  {
    id: "cash-put-in",
    label: "Cash Put In",
    role: "input",
    roleLabel: "Input",
    accent: "#3dd68c",
    accentBg: "rgba(61, 214, 140, 0.14)",
    metric: "$100,000",
    plainExplanation:
      "Money actually tied up in the coffee shop — espresso machines, counter build-out, and inventory. Spare cash sitting idle in a bank account does not count.",
    accountingBridge: "Invested Capital = BV Debt + BV Equity − Cash",
    edgeLabelToNext: "powers sales",
  },
  {
    id: "daily-profit",
    label: "Daily Profit",
    role: "driver",
    roleLabel: "Driver",
    accent: "#f5c156",
    accentBg: "rgba(245, 193, 86, 0.14)",
    metric: "$20,000 / yr",
    plainExplanation:
      "What remains from latte sales after paying for beans, cups, baristas, and rent — before interest or taxes touch it.",
    accountingBridge: "Operating Income (EBIT)",
    edgeLabelToNext: "less 25% tax",
  },
  {
    id: "taxes-paid",
    label: "Taxes Paid",
    role: "pitfall",
    roleLabel: "Pitfall",
    accent: "#ff858a",
    accentBg: "rgba(255, 133, 138, 0.14)",
    metric: "−$5,000 (25%)",
    plainExplanation:
      "The tax bill on operating profits. Skipping taxes makes a shop's return look artificially high relative to what investors can actually keep.",
    accountingBridge: "After-tax factor × (1 − t)",
    edgeLabelToNext: "kept ÷ put in",
  },
  {
    id: "true-return",
    label: "True Return (ROIC)",
    role: "output",
    roleLabel: "Output",
    accent: "#8ab0ff",
    accentBg: "rgba(138, 176, 255, 0.15)",
    metric: "15.0%",
    plainExplanation:
      "$15,000 kept on $100,000 invested. If your hurdle rate (WACC) is 8%, every new coffee shop you open adds 7% of excess return above cost of capital.",
    accountingBridge: "ROIC = EBIT(1 − t) ÷ Invested Capital",
  },
] as const;

// ---------------------------------------------------------------------------
// Scenario 3: CLC-501 Canonical 6-Stage Corporate Life Cycle
// ---------------------------------------------------------------------------

export type LifeCycleStage = {
  id: LifeCycleStageId;
  label: string;
  equityPct: number;
  debtPct: number;
  financingMix: string;
  cashFlowProfile: string;
  valuationLever: string;
  exampleCompany: string;
  tutorNote: string;
  arcPoint: { x: number; y: number };
};

export const LIFE_CYCLE_STAGES: readonly LifeCycleStage[] = [
  {
    id: "startup",
    label: "Start-up",
    equityPct: 95,
    debtPct: 5,
    financingMix: "Founder & venture equity (minimal debt)",
    cashFlowProfile: "Deeply negative; cash burn funds product discovery",
    valuationLever: "Total addressable market & survival probability",
    exampleCompany: "Seed-stage AI startup",
    tutorNote:
      "Start-up: zero debt capacity because negative operating cash flows cannot cover fixed interest payments.",
    arcPoint: { x: 18, y: 40 },
  },
  {
    id: "young-growth",
    label: "Young Growth",
    equityPct: 88,
    debtPct: 12,
    financingMix: "Growth equity / IPO capital with light leases",
    cashFlowProfile: "Negative FCFF; reinvesting >100% of earnings",
    valuationLever: "Revenue scaling & unit economics",
    exampleCompany: "Early-stage Figma / SpaceX",
    tutorNote:
      "Young Growth: revenue acceleration dominates valuation; raising flexible equity protects runway.",
    arcPoint: { x: 74, y: 31 },
  },
  {
    id: "high-growth",
    label: "High Growth",
    equityPct: 76,
    debtPct: 24,
    financingMix: "Mostly equity plus modest convertibles or term loans",
    cashFlowProfile: "Operating income turns positive; heavy reinvestment",
    valuationLever: "Operating margin expansion & reinvestment efficiency",
    exampleCompany: "NVIDIA (expansion wave)",
    tutorNote:
      "High Growth: margins inflect upward while ROIC outpaces WACC, so retaining cash compounds value.",
    arcPoint: { x: 132, y: 18 },
  },
  {
    id: "mature-growth",
    label: "Mature Growth",
    equityPct: 64,
    debtPct: 36,
    financingMix: "Rising investment-grade debt for tax shields",
    cashFlowProfile: "Strong positive FCFF; buybacks begin alongside capex",
    valuationLever: "Defending ROIC > WACC spread while optimizing leverage",
    exampleCompany: "Microsoft / Alphabet",
    tutorNote:
      "Mature Growth: steady operating cash flows unlock investment-grade debt tax shields and flexible buybacks.",
    arcPoint: { x: 190, y: 11 },
  },
  {
    id: "mature-stable",
    label: "Mature Stable",
    equityPct: 52,
    debtPct: 48,
    financingMix: "Optimal debt ratio capturing full tax shield",
    cashFlowProfile: "Surplus FCFE returned via dividends & buybacks",
    valuationLever: "Capital discipline & cost of capital minimization",
    exampleCompany: "Coca-Cola / Procter & Gamble",
    tutorNote:
      "Mature Stable: fewer high-return reinvestment projects mean returning surplus cash creates value.",
    arcPoint: { x: 248, y: 15 },
  },
  {
    id: "decline",
    label: "Decline",
    equityPct: 68,
    debtPct: 32,
    financingMix: "Retiring debt as collateral & cash flows shrink",
    cashFlowProfile: "Shrinking revenues; cash harvested from divestitures",
    valuationLever: "Graceful liquidation, cost cuts & debt paydown",
    exampleCompany: "Legacy print & brick-and-mortar retail",
    tutorNote:
      "Decline: fight the urge to chase bad acquisitions — divest assets and pay down debt cleanly.",
    arcPoint: { x: 302, y: 29 },
  },
] as const;

export const LIFECYCLE_ARC_FULL_PATH =
  "M 18 40 C 42 39, 54 35, 74 31 C 96 27, 112 22, 132 18 C 154 14, 170 11, 190 11 C 210 11, 228 12, 248 15 C 268 18, 284 23, 302 29";

export const LIFECYCLE_ARC_SEGMENTS = [
  "M 18 40 C 42 39, 54 35, 74 31",
  "M 74 31 C 96 27, 112 22, 132 18",
  "M 132 18 C 154 14, 170 11, 190 11",
  "M 190 11 C 210 11, 228 12, 248 15",
  "M 248 15 C 268 18, 284 23, 302 29",
] as const;

// ---------------------------------------------------------------------------
// Scenario 4: CF-201 Mastery Quiz
// ---------------------------------------------------------------------------

export type QuizOption = {
  id: "a" | "b" | "c" | "d";
  label: string;
  correct: boolean;
  remediation: string;
};

export const HERO_QUIZ_QUESTION =
  "When computing WACC for a publicly traded firm, which weights should you use for debt and equity?";

export const HERO_QUIZ_RATIONALE =
  "Cost of capital represents the market hurdle rate to raise fresh funds today, so debt (including lease commitments) and equity must be weighted at current market values rather than historical book numbers.";

export const HERO_QUIZ_OPTIONS: readonly QuizOption[] = [
  {
    id: "a",
    label: "Book value of equity and book value of debt from the latest 10-K",
    correct: false,
    remediation:
      "Book values reflect historical accounting cost, not the market prices investors demand to fund the business today.",
  },
  {
    id: "b",
    label: "Market value of equity and market value of debt",
    correct: true,
    remediation: HERO_QUIZ_RATIONALE,
  },
  {
    id: "c",
    label: "Equal 50/50 weights unless the firm has an investment-grade rating",
    correct: false,
    remediation:
      "Arbitrary 50/50 weights ignore the company's actual market risk exposure and debt tax shield.",
  },
  {
    id: "d",
    label: "Book value of equity paired with face value of short-term debt",
    correct: false,
    remediation:
      "Mixing book equity with short-term debt understates equity weight for growth firms and omits long-term debt and leases.",
  },
] as const;
