// Pure adapter combining generated COURSE_OUTLINE (7 Damodaran Online Classes,
// 163 guided lessons, 136 short tests) with PR #57's 3-track grouping, route
// helpers, and plain-English presentation metadata.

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
  slug: string;
  code: string;
  order: number;
  title: string;
  shortTitle: string;
  trackGroupId: TrackGroupId;
  level: CourseLevel;
  prerequisiteTrackId: string | null;
  prerequisiteTitle: string | null;
  purpose: string;
  tagline: string;
  outcome: string;
  lessons: readonly CourseOutlineLesson[];
  lessonCount: number;
  testCount: number;
  firstSessionId: string;
  interactiveTools: readonly string[];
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
  prerequisiteTrackId: string | null;
  prerequisiteTitle: string | null;
  tagline: string;
  outcome: string;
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
    prerequisiteTrackId: null,
    prerequisiteTitle: null,
    tagline:
      "Read real financial scorecards in plain English — starting from what a shop owns, owes, and makes.",
    outcome:
      "Separate paper profit from bank cash, read any company's three financial statements together, adjust distortions like R&D and leases, and judge financial health in your own words.",
    interactiveTools: ["Financial Statement Explorer", "Statement Sorter", "Cash vs. Accrual"],
  },
  "track.2_statistics": {
    slug: "statistics",
    code: "STAT-102",
    order: 2,
    shortTitle: "Statistics",
    trackGroupId: "foundations",
    level: "Introductory",
    prerequisiteTrackId: "track.1_accounting",
    prerequisiteTitle: "Accounting",
    tagline:
      "Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome:
      "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of outcomes.",
    interactiveTools: ["Ratio Drilldown", "Concept Map", "Sensitivity Explorer"],
  },
  "track.3_foundations": {
    slug: "foundations-of-finance",
    code: "FIN-103",
    order: 3,
    shortTitle: "Foundations",
    trackGroupId: "foundations",
    level: "Introductory",
    prerequisiteTrackId: "track.2_statistics",
    prerequisiteTitle: "Statistics",
    tagline:
      "Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome:
      "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and foreign cash flows consistently.",
    interactiveTools: ["Time Value Line", "Bond Builder", "Cash Flow Waterfall"],
  },
  "track.4_corporate_finance": {
    slug: "corporate-finance",
    code: "CF-201",
    order: 4,
    shortTitle: "Corporate Finance",
    trackGroupId: "corporate-finance",
    level: "Core",
    prerequisiteTrackId: "track.3_foundations",
    prerequisiteTitle: "Foundations of Finance",
    tagline:
      "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one objective: maximizing the value of the business.",
    outcome:
      "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of capital, and decide how much cash a business should return to its owners.",
    interactiveTools: ["Risk-Free Picker", "Cost of Equity Builder", "WACC Assembler"],
  },
  "track.5_valuation": {
    slug: "valuation",
    code: "VAL-301",
    order: 5,
    shortTitle: "Valuation",
    trackGroupId: "valuation-investing",
    level: "Core",
    prerequisiteTrackId: "track.4_corporate_finance",
    prerequisiteTitle: "Corporate Finance",
    tagline:
      "Value any business by turning its story into cash flows, growth and risk, then check the answer against how the market prices its peers.",
    outcome:
      "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and distress, and price a company against its peers with multiples.",
    interactiveTools: ["Valuation Model", "Sensitivity Tornado", "Multiples Comparator"],
  },
  "track.6_investment_philosophies": {
    slug: "investment-philosophies",
    code: "INV-401",
    order: 6,
    shortTitle: "Investment Philosophies",
    trackGroupId: "valuation-investing",
    level: "Core",
    prerequisiteTrackId: "track.5_valuation",
    prerequisiteTitle: "Valuation",
    tagline:
      "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and indexing, against the evidence and its costs, and find the philosophy that fits you.",
    outcome:
      "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs behind it, and choose a philosophy that fits your time horizon and temperament.",
    interactiveTools: ["Country Risk Map", "Multiples Comparator", "Concept Map"],
  },
  "track.7_corporate_life_cycle": {
    slug: "corporate-life-cycle",
    code: "CLC-501",
    order: 7,
    shortTitle: "Life Cycle",
    trackGroupId: "valuation-investing",
    level: "Advanced",
    prerequisiteTrackId: "track.6_investment_philosophies",
    prerequisiteTitle: "Investment Philosophies",
    tagline:
      "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and the investors it attracts all change as it ages.",
    outcome:
      "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation and story fit that stage, drawing on all six earlier courses.",
    interactiveTools: ["Cash Flow Waterfall", "Valuation Model", "Concept Map"],
  },
};

function buildCatalogEntry(track: CourseOutlineTrack, index: number): CourseCatalogEntry {
  const fallbackSlug = track.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const meta = PRESENTATION_BY_TRACK_ID[track.id];
  return {
    trackId: track.id,
    slug: meta?.slug ?? fallbackSlug,
    code: meta?.code ?? `FIN-${index + 1}01`,
    order: meta?.order ?? index + 1,
    title: track.title,
    shortTitle: meta?.shortTitle ?? track.title,
    trackGroupId: meta?.trackGroupId ?? "foundations",
    level: meta?.level ?? "Core",
    prerequisiteTrackId: meta?.prerequisiteTrackId ?? null,
    prerequisiteTitle: meta?.prerequisiteTitle ?? null,
    purpose: track.purpose,
    tagline: meta?.tagline ?? track.purpose,
    outcome: meta?.outcome ?? track.purpose,
    lessons: track.lessons,
    lessonCount: track.lessonCount,
    testCount: track.testCount,
    firstSessionId: track.lessons[0]?.id ?? "session.1_00_preview",
    interactiveTools: meta?.interactiveTools ?? ["Concept Map"],
  };
}

export const COURSE_CATALOG: readonly CourseCatalogEntry[] = COURSE_OUTLINE.map(buildCatalogEntry);

export const COURSE_STATS = {
  courses: COURSE_TOTALS.tracks,
  lessons: COURSE_TOTALS.lessons,
  tests: COURSE_TOTALS.tests,
  examQuestions: 730,
} as const;

export const JOURNEY_HREF = "/learn";
export const CURRICULUM_HREF = "/curriculum";
export const HOW_IT_WORKS_HREF = "/how-it-works";
export const BETA_VALUATOR_HREF = "/learn/beta";
export const MAP_HREF = "/map";
export const PROGRESS_HREF = "/progress";
export const HISTORY_HREF = "/history";
export const FIRST_LESSON_ID = COURSE_CATALOG[0]?.firstSessionId ?? "session.1_00_preview";
export const FIRST_LESSON_HREF = `/learn/${encodeURIComponent(FIRST_LESSON_ID)}`;
export const ACCOUNTING_OVERVIEW_HREF = "/learn/session.1_01_financial_statements_overview";

export function lessonHref(sessionId: string, stepId?: string): string {
  const base = `/learn/${encodeURIComponent(sessionId)}`;
  if (!stepId) return base;
  return `${base}?beat=${encodeURIComponent(stepId)}`;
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
  const normalized = slug.trim().toLowerCase();
  return COURSE_CATALOG.find((c) => c.slug === normalized);
}

export function trackGroupOf(trackGroupId: TrackGroupId): TrackGroup {
  return COURSE_TRACK_GROUPS.find((g) => g.id === trackGroupId) ?? COURSE_TRACK_GROUPS[0];
}

export function trackDotColor(trackGroupId: TrackGroupId): string {
  return trackGroupOf(trackGroupId).dotColor;
}
