// Real lesson excerpts shown in the landing showcase. Every string below is copied
// verbatim from content/sessions/*.json; the comment above each names its source.
// Chapter labels and captions (app copy) live in @/copy/landing.

import { COURSE_OUTLINE } from "@/generated/courseOutline";
import type { TimeValueLineProps } from "@/generated/widgets";

function classTitle(trackId: string): string {
  const track = COURSE_OUTLINE.find((candidate) => candidate.id === trackId);
  if (!track) throw new Error(`Showcase excerpt cites an unknown class: ${trackId}`);
  return track.title;
}

export interface PlainEnglishExcerpt {
  className: string;
  stepTitle: string;
  paragraph: string;
}

// content/sessions/track_1_accounting.json → session.1_00_preview,
// beat.1_00_preview_02_mechanics ("Applying The Accounting Identity"), paragraph 1.
export const PLAIN_ENGLISH: PlainEnglishExcerpt = {
  className: classTitle("track.1_accounting"),
  stepTitle: "Applying The Accounting Identity",
  paragraph:
    "Everything a business owns (assets) was funded either by borrowing (liabilities) or by owners (equity), so Assets always equal Liabilities plus Equity.",
};

// content/sessions/track_3_foundations.json → session.3_06_time_value_of_money,
// beat.3_06_time_value_of_money_02_mechanics ("Present Value Principles"):
// the TimeValueLine mount's props, unchanged.
export const SEE_IT_MOVE: { className: string; props: TimeValueLineProps } = {
  className: classTitle("track.3_foundations"),
  props: {
    title: "Why Future Cash Is Worth Less Today",
    explanation:
      "Drag the discount rate and time horizon to watch each year's expected cash flow shrink back to today's dollars — and see the cost of ignoring discounting.",
    scenario_label: "Outpatient Practice Diagnostic Equipment (Expected Annual Cash Flows)",
    currency_symbol: "$",
    unit_label: "USD",
    annual_cash_flow: 120000,
    discount_rate_pct: 8.5,
    horizon_years: 10,
    min_rate_pct: 0,
    max_rate_pct: 20,
    min_horizon_years: 1,
    max_horizon_years: 15,
  },
};

export interface SimplerExcerpt {
  className: string;
  lessonLine: string;
  simplerLine: string;
}

// content/sessions/track_3_foundations.json → session.3_06_time_value_of_money.
// lessonLine: beat.3_06_time_value_of_money_01_framing, paragraph 1.
// simplerLine: beat.3_06_time_value_of_money_02_mechanics, check.expected_idea.
export const SIMPLER: SimplerExcerpt = {
  className: classTitle("track.3_foundations"),
  lessonLine:
    "Compounding moves money forward in time by multiplying by (1 + r)^t; discounting brings future cash flows back to today's value by dividing by (1 + r)^t.",
  simplerLine:
    "A dollar today is worth more than a dollar a year from now because today's dollar can earn a return immediately, faces less inflation erosion, and carries no wait risk.",
};

// content/sessions/track_3_foundations.json → session.3_06_time_value_of_money,
// beat.3_06_time_value_of_money_01_framing, check.prompt.
export const SHORT_CHECK: { className: string; prompt: string } = {
  className: classTitle("track.3_foundations"),
  prompt:
    "In your own words, what is the central question Prof. Damodaran tackles in 'The Time Value of Money'?",
};
