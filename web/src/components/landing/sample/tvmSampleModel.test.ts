import { describe, expect, it } from "vitest";
import { computeTvmSnapshot, formatCurrency } from "@/lib/financeMath";
import {
  SAMPLE_BASE_SNAPSHOT,
  SAMPLE_PREDICTION_CHOICES,
  SAMPLE_PRESETS,
  SAMPLE_TAKEAWAY,
  SAMPLE_TARGET_SNAPSHOT,
  SAMPLE_TVM_PROPS,
  buildSampleTutorNote,
  evaluateSamplePrediction,
  formatRateCompact,
} from "./tvmSampleModel";

describe("tvmSampleModel", () => {
  it("matches exact computeTvmSnapshot present values for every preset rate", () => {
    const expectedByRate: Record<number, string> = {
      0: "$1,200,000",
      5: "$926,608",
      8.5: "$787,362",
      12: "$678,027",
      15: "$602,252",
    };

    for (const rate of SAMPLE_PRESETS) {
      const { snapshot } = computeTvmSnapshot({
        annual_cash_flow: SAMPLE_TVM_PROPS.annual_cash_flow,
        discount_rate_pct: rate,
        horizon_years: SAMPLE_TVM_PROPS.horizon_years,
      });
      expect(formatCurrency(snapshot.present_value_total, "$", 0)).toBe(expectedByRate[rate]);
    }
  });

  it("evaluates all three prediction choices using exact computed figures", () => {
    expect(SAMPLE_PREDICTION_CHOICES).toHaveLength(3);

    const correctEval = evaluateSamplePrediction("drops_sharply", SAMPLE_BASE_SNAPSHOT);
    expect(correctEval.correct).toBe(true);
    expect(correctEval.isViewingTargetRate).toBe(false);
    expect(correctEval.explanation).toContain("$787,362");
    expect(correctEval.explanation).toContain("$602,252");
    expect(correctEval.explanation).toContain("-$185,110");
    expect(correctEval.explanation).toContain("$29,662");

    const flatEval = evaluateSamplePrediction("stays_near_787k", SAMPLE_TARGET_SNAPSHOT);
    expect(flatEval.correct).toBe(false);
    expect(flatEval.isViewingTargetRate).toBe(true);
    expect(flatEval.explanation).toContain("$787,362");
    expect(flatEval.explanation).toContain("$602,252");
    expect(flatEval.explanation).toContain("-$185,110");
    expect(flatEval.explanation).toContain("$29,662");

    const upEval = evaluateSamplePrediction("rises_higher", SAMPLE_BASE_SNAPSHOT);
    expect(upEval.correct).toBe(false);
    expect(upEval.explanation).toContain("$787,362");
    expect(upEval.explanation).toContain("$602,252");
    expect(upEval.explanation).toContain("-$185,110");
    expect(upEval.explanation).toContain("$29,662");
  });

  it("produces distinct plain and simpler deterministic tutor notes across all rate bands", () => {
    const cases: ReadonlyArray<{ rate: number; expectedPv: string }> = [
      { rate: 0, expectedPv: "$1,200,000" },
      { rate: 5, expectedPv: "$926,608" },
      { rate: 8.5, expectedPv: "$787,362" },
      { rate: 10, expectedPv: "$737,348" },
      { rate: 12, expectedPv: "$678,027" },
      { rate: 15, expectedPv: "$602,252" },
      { rate: 18, expectedPv: "$539,290" },
    ];

    for (const { rate, expectedPv } of cases) {
      const state = {
        discountRatePct: rate,
        horizonYears: SAMPLE_TVM_PROPS.horizon_years,
        annualCashFlow: SAMPLE_TVM_PROPS.annual_cash_flow,
      };
      const plain = buildSampleTutorNote(state, false);
      const simpler = buildSampleTutorNote(state, true);

      expect(plain.heading).not.toBe(simpler.heading);
      expect(plain.body).not.toBe(simpler.body);
      expect(plain.body).toContain(expectedPv);
      expect(simpler.body).toContain(expectedPv);
    }
  });

  it("handles singular 1-year horizon and custom cash flows cleanly", () => {
    const note = buildSampleTutorNote(
      { discountRatePct: 0, horizonYears: 1, annualCashFlow: 150000 },
      true,
    );
    expect(note.body).toContain("next year");
    expect(note.body).toContain("$150,000");
    expect(note.body).not.toContain("1 years");
  });

  it("formats rates compactly and exposes plain takeaway copy", () => {
    expect(formatRateCompact(0)).toBe("0%");
    expect(formatRateCompact(8.5)).toBe("8.5%");
    expect(formatRateCompact(8.25)).toBe("8.25%");
    expect(SAMPLE_TAKEAWAY).toContain("discount rate");
  });
});
