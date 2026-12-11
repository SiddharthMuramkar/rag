export type HeroChapterId =
  | "plain-english"
  | "live-numbers"
  | "explain-simpler"
  | "exam-check";

export interface HeroChapterMeta {
  id: HeroChapterId;
  number: number;
  shortLabel: string;
  eyebrow: string;
  title: string;
}

export const HERO_CHAPTERS: readonly HeroChapterMeta[] = [
  {
    id: "plain-english",
    number: 1,
    shortLabel: "1. Plain-English Start",
    eyebrow: "Accounting · Everyday Intuition",
    title: "Why can a profitable business still run out of cash?",
  },
  {
    id: "live-numbers",
    number: 2,
    shortLabel: "2. See Numbers Live",
    eyebrow: "Foundations · Interactive Model",
    title: "Watch how compounding transforms $10,000 over time",
  },
  {
    id: "explain-simpler",
    number: 3,
    shortLabel: "3. Explain Simpler",
    eyebrow: "Adaptive Pace · Everyday Analogy",
    title: "Tap \"I don't understand\" for a clearer story",
  },
  {
    id: "exam-check",
    number: 4,
    shortLabel: "4. Real Exam Check",
    eyebrow: "NYU Stern Check · Instant Feedback",
    title: "Confirm what you learned before moving on",
  },
] as const;

export interface BridgeBarItem {
  label: string;
  display: string;
  start: number;
  end: number;
  tone: "equity" | "debt" | "risk";
}

export const PROFIT_TO_CASH_BRIDGE: readonly BridgeBarItem[] = [
  { label: "Reported Profit", display: "+$120k", start: 0, end: 120, tone: "equity" },
  { label: "Unpaid Invoices", display: "−$55k", start: 120, end: 65, tone: "debt" },
  { label: "New Equipment", display: "−$85k", start: 65, end: -20, tone: "debt" },
  { label: "Cash Left", display: "−$20k", start: 0, end: -20, tone: "risk" },
] as const;

export const COMPOUND_DEFAULTS = {
  principal: 10_000,
  ratePct: 8,
  minRatePct: 4,
  maxRatePct: 12,
  years: 20,
  minYears: 5,
  maxYears: 30,
} as const;

export interface CompoundPoint {
  year: number;
  value: number;
}

export interface CompoundSummary {
  points: readonly CompoundPoint[];
  endValue: number;
  growthAdded: number;
  multiple: number;
  doublingYears: number;
}

export function computeCompoundSeries(
  ratePct: number,
  years: number,
  principal: number = COMPOUND_DEFAULTS.principal,
): CompoundSummary {
  const rate = ratePct / 100;
  const points: CompoundPoint[] = [];
  for (let year = 0; year <= years; year += 1) {
    points.push({
      year,
      value: principal * Math.pow(1 + rate, year),
    });
  }
  const endValue = points[points.length - 1]?.value ?? principal;
  return {
    points,
    endValue,
    growthAdded: Math.max(0, endValue - principal),
    multiple: endValue / principal,
    doublingYears: Math.log(2) / Math.log(1 + rate),
  };
}

export function formatWholeUsd(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

export interface CoffeeShopStep {
  step: string;
  label: string;
  amount: string;
  detail: string;
  tone: "equity" | "growth" | "debt" | "cash";
}

export const COFFEE_SHOP_STEPS: readonly CoffeeShopStep[] = [
  {
    step: "1",
    label: "Money put into the shop",
    amount: "$100,000",
    detail: "Espresso machine, counter, renovations, and opening supplies",
    tone: "equity",
  },
  {
    step: "2",
    label: "Operating profit this year",
    amount: "$20,000",
    detail: "Coffee sales minus rent, staff wages, milk, and beans",
    tone: "growth",
  },
  {
    step: "3",
    label: "Taxes set aside",
    amount: "−$5,000",
    detail: "What goes to taxes before measuring what the shop truly kept",
    tone: "debt",
  },
  {
    step: "4",
    label: "Real return on your shop",
    amount: "15%",
    detail: "$15,000 kept on $100,000 invested — beating a 9% funding cost",
    tone: "cash",
  },
] as const;

export interface HeroExamChoice {
  id: "a" | "b" | "c";
  letter: "A" | "B" | "C";
  label: string;
  correct: boolean;
  rationale: string;
}

export const HERO_EXAM_CHECK = {
  question:
    "A bakery delivers $50,000 of wedding cakes in December, and the customer pays the invoice in January. What changes on the financial statements in December?",
  choices: [
    {
      id: "a",
      letter: "A",
      label: "Only the Cash Flow Statement increases by $50,000.",
      correct: false,
      rationale:
        "Not quite — no cash has arrived in the bank yet in December, so the Cash Flow Statement waits until January.",
    },
    {
      id: "b",
      letter: "B",
      label: "The Income Statement records the $50,000 sale, while Cash waits until January.",
      correct: true,
      rationale:
        "Exactly right. Accrual accounting records revenue when the cakes are delivered in December, while the Cash Flow Statement records the cash when payment arrives in January.",
    },
    {
      id: "c",
      letter: "C",
      label: "Neither statement changes until the check clears in January.",
      correct: false,
      rationale:
        "Close — cash does wait until January, but the Income Statement still records the earned sale in December.",
    },
  ] satisfies readonly HeroExamChoice[],
} as const;
