import type { ClinicInvoiceProps, TimeValueLineProps } from "@/generated/widgets";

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
    shortLabel: "Plain English",
    eyebrow: "Accounting · Lesson 1 Picture",
    title: "Your clinic made a profit — where did the cash go?",
  },
  {
    id: "live-numbers",
    number: 2,
    shortLabel: "Live Models",
    eyebrow: "Foundations · Interactive Picture",
    title: "See why money today is worth more than money later",
  },
  {
    id: "explain-simpler",
    number: 3,
    shortLabel: "Simpler View",
    eyebrow: "Adaptive Pace · Everyday Analogy",
    title: 'Tap "I don\'t understand" for a clearer story',
  },
  {
    id: "exam-check",
    number: 4,
    shortLabel: "Practice Check",
    eyebrow: "Practice Check · Instant Feedback",
    title: "Confirm what you learned before moving on",
  },
] as const;

export const HERO_CLINIC_PROPS: ClinicInvoiceProps = {
  title: "Your Clinic Made a Profit — Where Did the Cash Go?",
  explanation:
    "Switch when the customer pays the $20,000 bill to watch bank cash and unpaid customer bills move while profit stays at $18,000.",
  business_label: "Neighborhood Clinic · Month 1",
  opening_cash: 100_000,
  cash_sales: 10_000,
  billed_invoice: 20_000,
  operating_expenses: 12_000,
  equipment_purchase: 15_000,
  initial_paid: false,
};

export const HERO_TVM_PROPS: TimeValueLineProps = {
  title: "Why Money Today Is Worth More",
  explanation:
    "Move the discount rate or time horizon to see what $10,000 a year is really worth today.",
  scenario_label: "Foundations · Time Value of Money",
  currency_symbol: "$",
  unit_label: "USD",
  annual_cash_flow: 10_000,
  discount_rate_pct: 8,
  horizon_years: 10,
  min_rate_pct: 0,
  max_rate_pct: 15,
  min_horizon_years: 1,
  max_horizon_years: 20,
};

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
    detail: "$15,000 kept on $100,000 invested — above a 9% funding cost",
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
