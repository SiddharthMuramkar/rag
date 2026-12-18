import type { TimeValueLineProps, TimeValueLineSnapshot } from "@/generated/widgets";
import { computeTvmSnapshot, formatCurrency, formatPercent } from "@/lib/financeMath";

export const SAMPLE_TVM_PROPS: TimeValueLineProps = {
  title: "Why Future Cash Is Worth Less Today",
  explanation:
    "Move the discount rate, time horizon, or annual cash flow to see today's value update.",
  scenario_label: "Outpatient Clinic Equipment",
  currency_symbol: "$",
  unit_label: "USD",
  annual_cash_flow: 120000,
  discount_rate_pct: 8.5,
  horizon_years: 10,
  min_rate_pct: 0,
  max_rate_pct: 20,
  min_horizon_years: 1,
  max_horizon_years: 15,
};

export const SAMPLE_PRESETS = [0, 5, 8.5, 12, 15] as const;
export type SamplePresetRate = (typeof SAMPLE_PRESETS)[number];

export const SAMPLE_TARGET_RATE_PCT = 15 as const;

export const SAMPLE_BASE_SNAPSHOT: TimeValueLineSnapshot = computeTvmSnapshot({
  annual_cash_flow: SAMPLE_TVM_PROPS.annual_cash_flow,
  discount_rate_pct: SAMPLE_TVM_PROPS.discount_rate_pct,
  horizon_years: SAMPLE_TVM_PROPS.horizon_years,
}).snapshot;

export const SAMPLE_TARGET_SNAPSHOT: TimeValueLineSnapshot = computeTvmSnapshot({
  annual_cash_flow: SAMPLE_TVM_PROPS.annual_cash_flow,
  discount_rate_pct: SAMPLE_TARGET_RATE_PCT,
  horizon_years: SAMPLE_TVM_PROPS.horizon_years,
}).snapshot;

export type SamplePredictionChoiceId = "drops_sharply" | "stays_near_787k" | "rises_higher";

export interface SamplePredictionChoice {
  id: SamplePredictionChoiceId;
  label: string;
  correct: boolean;
}

export const SAMPLE_LESSON_SOURCE =
  "From Class 3: Foundations of Finance · Time Value of Money";

export const SAMPLE_LESSON_INTRO =
  "A dollar arriving ten years from now is not worth a dollar today. Waiting means giving up what that money could earn in the meantime — and taking on the risk that future cash falls short. The yearly rate used to account for that waiting and risk is called the discount rate.";

export const SAMPLE_PREDICTION_QUESTION = `This clinic equipment brings in ${formatCurrency(
  SAMPLE_TVM_PROPS.annual_cash_flow,
  SAMPLE_TVM_PROPS.currency_symbol,
  0,
)} a year for ${SAMPLE_TVM_PROPS.horizon_years} years — ${formatCurrency(
  SAMPLE_BASE_SNAPSHOT.nominal_total,
  SAMPLE_TVM_PROPS.currency_symbol,
  0,
)} in raw checks. At ${SAMPLE_TVM_PROPS.discount_rate_pct}%, those checks are worth ${formatCurrency(
  SAMPLE_BASE_SNAPSHOT.present_value_total,
  SAMPLE_TVM_PROPS.currency_symbol,
  0,
)} today. If investors raise the discount rate to ${SAMPLE_TARGET_RATE_PCT}%, what happens to today's value?`;

export const SAMPLE_PREDICTION_CHOICES: readonly SamplePredictionChoice[] = [
  {
    id: "drops_sharply",
    label: "Drops below $650,000 — waiting becomes much more costly",
    correct: true,
  },
  {
    id: "stays_near_787k",
    label: `Stays close to ${formatCurrency(
      SAMPLE_BASE_SNAPSHOT.present_value_total,
      SAMPLE_TVM_PROPS.currency_symbol,
      0,
    )} — the checks themselves didn't change`,
    correct: false,
  },
  {
    id: "rises_higher",
    label: "Rises above $900,000 — a higher rate means higher return",
    correct: false,
  },
] as const;

export const SAMPLE_TAKEAWAY =
  "Same cash flows, very different value today. A higher discount rate shrinks distant dollars faster — that is why adding up future checks without discounting leads you to overpay.";

export interface SampleTvmState {
  discountRatePct: number;
  horizonYears: number;
  annualCashFlow: number;
}

export interface SamplePredictionEvaluation {
  choiceId: SamplePredictionChoiceId;
  correct: boolean;
  headline: string;
  explanation: string;
  basePresentValue: number;
  targetPresentValue: number;
  differenceDollars: number;
  targetFinalYearPv: number;
  isViewingTargetRate: boolean;
}

export interface SampleTutorNote {
  heading: string;
  body: string;
  snapshot: TimeValueLineSnapshot;
}

/** Format a discount rate compactly: 0 -> "0%", 8.5 -> "8.5%", 8.25 -> "8.25%". */
export function formatRateCompact(ratePct: number): string {
  const rounded = Math.round(ratePct * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}%`;
  if (Math.round(rounded * 10) === rounded * 10) return `${rounded.toFixed(1)}%`;
  return `${rounded.toFixed(2)}%`;
}

/** Deterministically evaluate the visitor's prediction against exact computeTvmSnapshot math. */
export function evaluateSamplePrediction(
  choiceId: SamplePredictionChoiceId,
  currentSnapshot: TimeValueLineSnapshot = SAMPLE_BASE_SNAPSHOT,
  currentState?: Pick<SampleTvmState, "horizonYears" | "annualCashFlow">,
): SamplePredictionEvaluation {
  const currency = SAMPLE_TVM_PROPS.currency_symbol;
  const { snapshot: base } = computeTvmSnapshot({
    annual_cash_flow: SAMPLE_TVM_PROPS.annual_cash_flow,
    discount_rate_pct: SAMPLE_TVM_PROPS.discount_rate_pct,
    horizon_years: SAMPLE_TVM_PROPS.horizon_years,
  });
  const { snapshot: target } = computeTvmSnapshot({
    annual_cash_flow: SAMPLE_TVM_PROPS.annual_cash_flow,
    discount_rate_pct: SAMPLE_TARGET_RATE_PCT,
    horizon_years: SAMPLE_TVM_PROPS.horizon_years,
  });

  const differenceDollars = target.present_value_total - base.present_value_total;
  const basePvText = formatCurrency(base.present_value_total, currency, 0);
  const targetPvText = formatCurrency(target.present_value_total, currency, 0);
  const diffText = formatCurrency(differenceDollars, currency, 0);
  const year10PvText = formatCurrency(target.final_year_pv, currency, 0);
  const annualCheckText = formatCurrency(SAMPLE_TVM_PROPS.annual_cash_flow, currency, 0);
  const matchesBaselineExample = currentState
    ? currentState.annualCashFlow === SAMPLE_TVM_PROPS.annual_cash_flow &&
      currentState.horizonYears === SAMPLE_TVM_PROPS.horizon_years
    : Math.abs(currentSnapshot.nominal_total - base.nominal_total) < 0.01 &&
      Math.abs(currentSnapshot.present_value_total - target.present_value_total) < 1;
  const isViewingTargetRate =
    matchesBaselineExample &&
    Math.abs(currentSnapshot.discount_rate_pct - SAMPLE_TARGET_RATE_PCT) < 0.01;

  if (choiceId === "drops_sharply") {
    return {
      choiceId,
      correct: true,
      headline: "Spot on — today's value drops sharply.",
      explanation: `Raising the discount rate from 8.5% to 15% cuts today's value from ${basePvText} to ${targetPvText} (${diffText}). The ten ${annualCheckText} checks never changed, yet Year ${SAMPLE_TVM_PROPS.horizon_years} alone shrinks to ${year10PvText} in today's money.`,
      basePresentValue: base.present_value_total,
      targetPresentValue: target.present_value_total,
      differenceDollars,
      targetFinalYearPv: target.final_year_pv,
      isViewingTargetRate,
    };
  }

  if (choiceId === "stays_near_787k") {
    return {
      choiceId,
      correct: false,
      headline: "Not quite — the checks stayed the same, yet today's value falls sharply.",
      explanation: `At 15%, today's value drops from ${basePvText} to ${targetPvText} (${diffText}). Even with identical ${annualCheckText} checks, waiting now costs 15% a year instead of 8.5% — shrinking the Year ${SAMPLE_TVM_PROPS.horizon_years} check to ${year10PvText} today.`,
      basePresentValue: base.present_value_total,
      targetPresentValue: target.present_value_total,
      differenceDollars,
      targetFinalYearPv: target.final_year_pv,
      isViewingTargetRate,
    };
  }

  return {
    choiceId,
    correct: false,
    headline: "Opposite direction — a higher discount rate lowers today's price.",
    explanation: `To earn 15% a year from the same ${annualCheckText} checks, you have to pay less upfront. Today's value falls from ${basePvText} to ${targetPvText} (${diffText}), and Year ${SAMPLE_TVM_PROPS.horizon_years} is worth just ${year10PvText} today.`,
    basePresentValue: base.present_value_total,
    targetPresentValue: target.present_value_total,
    differenceDollars,
    targetFinalYearPv: target.final_year_pv,
    isViewingTargetRate,
  };
}

/** Deterministic plain-English (or everyday simpler) note synced with any TimeValueLine state. */
export function buildSampleTutorNote(state: SampleTvmState, simpler: boolean): SampleTutorNote {
  const currency = SAMPLE_TVM_PROPS.currency_symbol;
  const { snapshot } = computeTvmSnapshot({
    annual_cash_flow: state.annualCashFlow,
    discount_rate_pct: state.discountRatePct,
    horizon_years: state.horizonYears,
  });

  const rate = state.discountRatePct;
  const n = state.horizonYears;
  const rateText = formatRateCompact(rate);
  const pvText = formatCurrency(snapshot.present_value_total, currency, 0);
  const nominalText = formatCurrency(snapshot.nominal_total, currency, 0);
  const overpayText = formatCurrency(
    Math.max(0, snapshot.nominal_total - snapshot.present_value_total),
    currency,
    0,
  );
  const lossText = formatPercent(snapshot.discount_loss_pct, 1);
  const finalPvText = formatCurrency(snapshot.final_year_pv, currency, 0);
  const cfText = formatCurrency(state.annualCashFlow, currency, 0);
  const horizonPhrase = n === 1 ? "1 year" : `${n} years`;
  const allYearsPhrase = n === 1 ? "that 1 year adds up" : `all ${n} years add up`;
  const waitPhrase = n === 1 ? "next year" : `${n} years from now`;

  if (rate <= 0) {
    return simpler
      ? {
          heading: "Like getting paid later with zero penalty",
          body: `At 0%, a ${cfText} paycheck arriving ${waitPhrase} counts the exact same as ${cfText} in your pocket today, so ${allYearsPhrase} to ${nominalText}. Real money doesn't work that way — prices rise and waiting always carries a cost.`,
          snapshot,
        }
      : {
          heading: "At 0%, waiting costs nothing",
          body: `Every ${cfText} check across ${horizonPhrase} counts at full face value, so today's value matches the ${nominalText} raw sum. Ignoring inflation, opportunity cost, and risk makes future cash look larger than it is.`,
          snapshot,
        };
  }

  if (rate <= 5) {
    return simpler
      ? {
          heading: `Even a gentle ${rateText} rate shrinks later paychecks`,
          body: `Imagine a steady coffee shop promising ${cfText} each year for ${horizonPhrase}. If you could earn ${rateText} elsewhere, you'd pay ${pvText} today instead of ${nominalText}, because waiting trims the Year ${n} check down to ${finalPvText}.`,
          snapshot,
        }
      : {
          heading: `At ${rateText}, waiting trims ${lossText} off the raw sum`,
          body: `A modest ${rateText} rate brings ${nominalText} of future checks down to ${pvText} today — ${overpayText} less than adding the checks up. Even a small rate shrinks the Year ${n} check from ${cfText} to ${finalPvText}.`,
          snapshot,
        };
  }

  if (Math.abs(rate - SAMPLE_TVM_PROPS.discount_rate_pct) < 0.01) {
    return simpler
      ? {
          heading: "Why a dollar later isn't a dollar today",
          body: `Think of a business paying you ${cfText} each year for ${horizonPhrase}. Because cash today could already be earning 8.5% instead of waiting on a promise, those checks are worth ${pvText} upfront — and Year ${n}'s paycheck is worth ${finalPvText} today.`,
          snapshot,
        }
      : {
          heading: `Baseline 8.5%: waiting removes ${lossText} of the raw sum`,
          body: `At 8.5%, ${nominalText} arriving over ${horizonPhrase} is worth ${pvText} today (${overpayText} below the raw total). Notice how the bars step down each year: the Year ${n} check of ${cfText} is worth ${finalPvText} today.`,
          snapshot,
        };
  }

  if (Math.abs(rate - 12) < 0.01) {
    return simpler
      ? {
          heading: "Bumpier business, lower price upfront",
          body: `If a new coffee shop feels riskier than an established one, you ask for a 12% return before handing over cash. That pulls your fair upfront price down to ${pvText} instead of ${nominalText}, and shrinks the Year ${n} check to ${finalPvText}.`,
          snapshot,
        }
      : {
          heading: `At 12%, waiting cuts away ${lossText} of the raw total`,
          body: `A 12% hurdle rate lowers today's value to ${pvText} — ${overpayText} below the ${nominalText} sum of checks. Distant years take the steepest hit: Year ${n} drops from ${cfText} down to ${finalPvText}.`,
          snapshot,
        };
  }

  if (rate >= 15) {
    return simpler
      ? {
          heading: `At ${rateText}, distant paychecks barely move the needle`,
          body: `When waiting is that expensive, early cash matters far more than far-off promises. Out of ${nominalText} in total checks over ${horizonPhrase}, you'd pay ${pvText} upfront — and the Year ${n} ${cfText} check shrinks to just ${finalPvText} today.`,
          snapshot,
        }
      : {
          heading: `At ${rateText}, waiting removes ${lossText} of the raw checks`,
          body: `Demanding ${rateText} a year compresses ${nominalText} of future checks down to ${pvText} today — ${overpayText} less than the undiscounted sum. By Year ${n}, a ${cfText} check is worth just ${finalPvText} in today's money.`,
          snapshot,
        };
  }

  return simpler
    ? {
        heading: `At ${rateText}, today's fair price is ${pvText}`,
        body: `Instead of paying the ${nominalText} sticker total for ${horizonPhrase} of ${cfText} paychecks, asking for ${rateText} a year puts today's price at ${pvText}. The final check in Year ${n} counts for ${finalPvText} in today's dollars.`,
        snapshot,
      }
    : {
        heading: `At ${rateText}, today's value is ${pvText}`,
        body: `Discounting ${horizonPhrase} of ${cfText} checks at ${rateText} turns ${nominalText} into ${pvText} today (${lossText} lost to waiting). The Year ${n} check alone shrinks from ${cfText} to ${finalPvText}.`,
        snapshot,
      };
}
