// Pure adapter combining generated COURSE_OUTLINE (7 Damodaran Online Classes,
// 163 guided lessons of 3 steps, 489 interactive pictures, 163 short tests) with
// 3-track grouping, route helpers, and plain-English presentation metadata.

import {
  COURSE_OUTLINE,
  COURSE_TOTALS,
  type CourseOutlineLesson,
  type CourseOutlineTrack,
} from "@/generated/courseOutline";

export type TrackGroupId = "foundations" | "corporate-finance" | "valuation-investing";
export type CourseLevel = "Introductory" | "Core" | "Advanced";

export interface TrackGroup {
  id: TrackGroupId;
  label: string;
  code: string;
  description: string;
  dotColor: string;
}

export interface CourseCatalogEntry {
  trackId: string;
  /** Its name in an address: /learn?course=valuation. */
  slug: string;
  code: string;
  order: number;
  courseNumber: number;
  title: string;
  shortTitle: string;
  shortName: string;
  trackGroupId: TrackGroupId;
  level: CourseLevel;
  estimatedHours: number;
  prerequisiteTrackId: string | null;
  prerequisiteTitle: string | null;
  prerequisites: readonly string[];
  purpose: string;
  description: string;
  tagline: string;
  outcome: string;
  outcomes: readonly string[];
  keyTopics: readonly string[];
  interactiveTools: readonly string[];
  lessons: readonly CourseOutlineLesson[];
  lessonCount: number;
  testCount: number;
  firstSessionId: string;
}

export const COURSE_TRACK_GROUPS: readonly TrackGroup[] = [
  {
    id: "foundations",
    label: "Foundations",
    code: "TRK-01",
    description:
      "Courses 1–3: financial statements, statistics, and the time value of money and risk that every later course builds on.",
    dotColor: "var(--fin-equity)",
  },
  {
    id: "corporate-finance",
    label: "Corporate Finance",
    code: "TRK-02",
    description:
      "Course 4: first principles of capital allocation — hurdle rates, investment returns, capital structure, and dividend policy.",
    dotColor: "var(--fin-debt)",
  },
  {
    id: "valuation-investing",
    label: "Valuation & Investing",
    code: "TRK-03",
    description:
      "Courses 5–7: intrinsic and relative valuation, investment philosophies, and the corporate life cycle that ties every course together.",
    dotColor: "var(--fin-growth)",
  },
];

interface TrackPresentationMeta {
  slug: string;
  code: string;
  order: number;
  shortTitle: string;
  trackGroupId: TrackGroupId;
  level: CourseLevel;
  estimatedHours: number;
  prerequisiteTrackId: string | null;
  prerequisiteTitle: string | null;
  description: string;
  tagline: string;
  outcome: string;
  outcomes: readonly string[];
  keyTopics: readonly string[];
  interactiveTools: readonly string[];
}

const PRESENTATION_BY_TRACK_ID: Readonly<Record<string, TrackPresentationMeta>> = {
  "track.1_accounting": {
    slug: "accounting",
    code: "ACC-101",
    order: 1,
    shortTitle: "Accounting",
    trackGroupId: "foundations",
    level: "Introductory",
    estimatedHours: 2,
    prerequisiteTrackId: null,
    prerequisiteTitle: null,
    description:
      "How to read a company's income statement, balance sheet, and cash flow statement, and what the numbers really say.",
    tagline:
      "Read real financial scorecards in plain English — starting from what a shop owns, owes, and makes.",
    outcome:
      "Separate paper profit from bank cash, read any company's three financial statements together, adjust distortions like R&D and leases, and judge financial health in your own words.",
    outcomes: [
      "Separate paper profit from bank cash across all three financial statements.",
      "Adjust accounting distortions such as R&D and leases so comparisons stay fair.",
      "Read profitability, leverage, and coverage ratios to judge financial health.",
    ],
    keyTopics: [
      "Income statements",
      "Balance sheets",
      "Cash flow statements",
      "R&D and leases",
      "Financial ratios",
    ],
    interactiveTools: ["Financial Statement Explorer", "Statement Sorter", "Cash vs. Accrual"],
  },
  "track.2_statistics": {
    slug: "statistics",
    code: "STAT-102",
    order: 2,
    shortTitle: "Statistics",
    trackGroupId: "foundations",
    level: "Introductory",
    estimatedHours: 2,
    prerequisiteTrackId: "track.1_accounting",
    prerequisiteTitle: "Accounting",
    description:
      "How to describe data, spot relationships, and think clearly about chance and risk.",
    tagline:
      "Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome:
      "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of outcomes.",
    outcomes: [
      "Spot sampling bias and see what an average hides.",
      "Read distributions, correlations, and regressions critically.",
      "Use probabilities and simulations to turn single guesses into ranges of outcomes.",
    ],
    keyTopics: [
      "Sampling bias",
      "Averages and spread",
      "Distributions",
      "Correlation and regression",
      "Probability and simulation",
    ],
    interactiveTools: ["Distribution Explorer", "Correlation Scatter", "Simulation Range"],
  },
  "track.3_foundations": {
    slug: "foundations-of-finance",
    code: "FIN-103",
    order: 3,
    shortTitle: "Foundations",
    trackGroupId: "foundations",
    level: "Introductory",
    estimatedHours: 2,
    prerequisiteTrackId: "track.2_statistics",
    prerequisiteTitle: "Statistics",
    description:
      "The core ideas: why money today is worth more than money later, and how risk, bonds, shares, and interest rates fit together.",
    tagline:
      "Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome:
      "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and foreign cash flows consistently.",
    outcomes: [
      "Compare cash flows across time using discounting and compounding.",
      "Separate diversifiable noise from market risk that investors demand to be paid for.",
      "Value bonds, shares, options, and foreign cash flows under changing rates and inflation.",
    ],
    keyTopics: [
      "Time value of money",
      "Risk and return",
      "Bonds and equity",
      "Options",
      "Inflation and exchange rates",
    ],
    interactiveTools: ["Time Value Line", "Bond Builder", "Cash Flow Waterfall"],
  },
  "track.4_corporate_finance": {
    slug: "corporate-finance",
    code: "CF-201",
    order: 4,
    shortTitle: "Corporate Finance",
    trackGroupId: "corporate-finance",
    level: "Core",
    estimatedHours: 5,
    prerequisiteTrackId: "track.3_foundations",
    prerequisiteTitle: "Foundations of Finance",
    description:
      "How a business decides what to invest in, how to pay for it, and how much cash to hand back to its owners.",
    tagline:
      "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one objective: maximizing the value of the business.",
    outcome:
      "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of capital, and decide how much cash a business should return to its owners.",
    outcomes: [
      "Estimate risk-free rates, equity risk premiums, betas, and the cost of capital.",
      "Judge new investments by incremental cash flows, NPV, and return on capital.",
      "Choose a debt mix and cash-return policy that raises the value of the business.",
    ],
    keyTopics: [
      "Hurdle rates and WACC",
      "Investment returns",
      "Optimal financing mix",
      "Dividend policy",
      "Corporate valuation",
    ],
    interactiveTools: ["Risk-Free Picker", "Cost of Equity Builder", "WACC Assembler"],
  },
  "track.5_valuation": {
    slug: "valuation",
    code: "VAL-301",
    order: 5,
    shortTitle: "Valuation",
    trackGroupId: "valuation-investing",
    level: "Core",
    estimatedHours: 3,
    prerequisiteTrackId: "track.4_corporate_finance",
    prerequisiteTitle: "Corporate Finance",
    description:
      "How to put a value on a business, from its future cash and by comparing it with similar companies.",
    tagline:
      "Value any business by turning its story into cash flows, growth and risk, then check the answer against how the market prices its peers.",
    outcome:
      "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and distress, and price a company against its peers with multiples.",
    outcomes: [
      "Turn a company story into cash flows, growth, reinvestment, and terminal value.",
      "Bridge operating value to value per share after cash, debt, options, and distress.",
      "Compare prices fairly across peers with PE, EV, book, and revenue multiples.",
    ],
    keyTopics: [
      "Discounted cash flow",
      "Growth and terminal value",
      "Cash and debt bridge",
      "Relative multiples",
      "Private firms and real options",
    ],
    interactiveTools: ["Valuation Model", "Sensitivity Tornado", "Multiples Comparator"],
  },
  "track.6_investment_philosophies": {
    slug: "investment-philosophies",
    code: "INV-401",
    order: 6,
    shortTitle: "Investment Philosophies",
    trackGroupId: "valuation-investing",
    level: "Core",
    estimatedHours: 6,
    prerequisiteTrackId: "track.5_valuation",
    prerequisiteTitle: "Valuation",
    description:
      "The main ways people invest, such as value, growth, index funds, and market timing, and what the evidence says about each.",
    tagline:
      "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and indexing, against the evidence and its costs, and find the philosophy that fits you.",
    outcome:
      "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs behind it, and choose a philosophy that fits your time horizon and temperament.",
    outcomes: [
      "Match each investing style to the market mistake it bets on.",
      "Weigh historical evidence against trading costs, taxes, and risk.",
      "Pick an investing philosophy that fits your horizon and temperament.",
    ],
    keyTopics: [
      "Market efficiency",
      "Value and growth investing",
      "Momentum and trading costs",
      "Arbitrage and market timing",
      "Passive indexing and alternatives",
    ],
    interactiveTools: ["Country Risk Map", "Multiples Comparator", "Return Trade-off Explorer"],
  },
  "track.7_corporate_life_cycle": {
    slug: "corporate-life-cycle",
    code: "CLC-501",
    order: 7,
    shortTitle: "Life Cycle",
    trackGroupId: "valuation-investing",
    level: "Advanced",
    estimatedHours: 3,
    prerequisiteTrackId: "track.6_investment_philosophies",
    prerequisiteTitle: "Investment Philosophies",
    description:
      "How companies change from start-up to growth, maturity, and decline, and what that means for running and valuing them.",
    tagline:
      "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and the investors it attracts all change as it ages.",
    outcome:
      "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation and story fit that stage, drawing on all six earlier courses.",
    outcomes: [
      "Identify where a company sits from start-up through maturity to decline.",
      "Judge whether its investing, debt, and payout choices fit its stage.",
      "Match valuation tools and leadership style to a company's age.",
    ],
    keyTopics: [
      "Life-cycle stages",
      "Investing and financing by age",
      "Valuing start-ups and mature firms",
      "Declining businesses",
      "Managing across stages",
    ],
    interactiveTools: ["Cash Flow Waterfall", "Valuation Model", "Life-Cycle Stage Chart"],
  },
};

function buildCatalogEntry(track: CourseOutlineTrack, index: number): CourseCatalogEntry {
  const fallbackSlug = track.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const meta = PRESENTATION_BY_TRACK_ID[track.id];
  const order = meta?.order ?? index + 1;
  const shortTitle = meta?.shortTitle ?? track.title;
  const prerequisiteTitle = meta?.prerequisiteTitle ?? null;
  const estimatedHours = meta?.estimatedHours ?? Math.max(1, Math.round((track.lessonCount * 8) / 60));

  return {
    trackId: track.id,
    slug: meta?.slug ?? fallbackSlug,
    code: meta?.code ?? `FIN-${index + 1}01`,
    order,
    courseNumber: order,
    title: track.title,
    shortTitle,
    shortName: shortTitle,
    trackGroupId: meta?.trackGroupId ?? "foundations",
    level: meta?.level ?? "Core",
    estimatedHours,
    prerequisiteTrackId: meta?.prerequisiteTrackId ?? null,
    prerequisiteTitle,
    prerequisites: prerequisiteTitle ? [prerequisiteTitle] : [],
    purpose: track.purpose,
    description: meta?.description ?? track.purpose,
    tagline: meta?.tagline ?? track.purpose,
    outcome: meta?.outcome ?? track.purpose,
    outcomes: meta?.outcomes ?? [track.purpose],
    keyTopics: meta?.keyTopics ?? [],
    interactiveTools: meta?.interactiveTools ?? ["Interactive Picture"],
    lessons: track.lessons,
    lessonCount: track.lessonCount,
    testCount: track.lessonCount,
    firstSessionId: track.lessons[0]?.id ?? "session.1_00_preview",
  };
}

export const COURSE_CATALOG: readonly CourseCatalogEntry[] = COURSE_OUTLINE.map(buildCatalogEntry);

/** True counts today: 7 courses, 163 lessons of 3 steps, 489 pictures of 16 kinds, 163 5-question short tests. */
export const COURSE_STATS = {
  courses: COURSE_TOTALS.tracks,
  lessons: COURSE_TOTALS.lessons,
  tests: COURSE_TOTALS.lessons,
  stepsPerLesson: 3,
  pictures: 489,
  pictureKinds: 16,
  questions: 815,
  professorQuestions: 271,
} as const;

export const JOURNEY_HREF = "/learn";
export const CURRICULUM_HREF = "/curriculum";
export const HOW_IT_WORKS_HREF = "/how-it-works";
export const VALUE_HREF = "/value";
export const BETA_VALUATOR_HREF = "/value";
export const NOTEBOOK_HREF = "/notebook";
export const NOTEBOOK_REVIEW_HREF = "/notebook?tab=review";
export const NOTEBOOK_DONE_HREF = "/notebook?tab=review&section=done";
export const HISTORY_HREF = "/history";
export const FIRST_LESSON_ID = COURSE_CATALOG[0]?.firstSessionId ?? "session.1_00_preview";
export const FIRST_LESSON_HREF = `/learn/${encodeURIComponent(FIRST_LESSON_ID)}`;
export const ACCOUNTING_OVERVIEW_HREF = "/learn/session.1_01_financial_statements_overview";

export function lessonHref(sessionId: string, step?: number | string): string {
  const base = `/learn/${encodeURIComponent(sessionId)}`;
  if (step === undefined || step === "") return base;
  return `${base}?step=${encodeURIComponent(String(step))}`;
}

export function testHref(assessmentId: string): string {
  return `/test/${encodeURIComponent(assessmentId)}`;
}

export function courseJourneyHref(slug: string): string {
  return `/learn?course=${encodeURIComponent(slug)}`;
}

export function courseByTrackId(trackId: string): CourseCatalogEntry | undefined {
  return COURSE_CATALOG.find((c) => c.trackId === trackId);
}

export function courseBySlug(slug: string): CourseCatalogEntry | undefined {
  const wanted = slug.trim().toLowerCase();
  return COURSE_CATALOG.find((c) => c.slug === wanted);
}

export function trackGroupOf(trackGroupId: TrackGroupId): TrackGroup {
  return COURSE_TRACK_GROUPS.find((g) => g.id === trackGroupId) ?? COURSE_TRACK_GROUPS[0];
}

export function trackDotColor(trackGroupId: TrackGroupId): string {
  return trackGroupOf(trackGroupId).dotColor;
}
