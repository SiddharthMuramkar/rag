import { describe, expect, it } from "vitest";
import {
  ACTION_NAMES,
  ALL_WIDGET_SCHEMAS,
  CUSTOM_CATALOG_ID,
  ValuationCalculatorSchema,
} from "@/lib/a2ui/schemas";

const validValuationCalculator = {
  preset: "wacc",
  title: "WACC",
  subtitle: "Weighted average cost of capital",
  formulaLatex: "WACC = (1-D)k_e + Dk_d(1-t)",
  inputs: [
    {
      key: "riskFreeRate",
      label: "Risk-free rate",
      value: 4,
      min: 0,
      max: 10,
      step: 0.1,
      unit: "%",
      description: "Long-term government bond yield",
    },
  ],
  outputs: [
    {
      key: "wacc",
      label: "WACC",
      formulaKey: "wacc",
      unit: "%",
      highlight: true,
    },
  ],
  assumptionsNote: "Values taken from course slides.",
  sourceChunkIds: ["slide-7"],
};

describe("a2ui schemas smoke", () => {
  it("exposes the custom catalog id", () => {
    expect(CUSTOM_CATALOG_ID).toBe(
      "https://ragbot.local/a2ui/v1_0/damodaran_catalog.json",
    );
  });

  it("exposes exactly ten action names", () => {
    expect(ACTION_NAMES).toEqual([
      "ask_scenario_followup",
      "explain_quiz_item",
      "inspect_chunk",
      "apply_module_filter",
      "report_widget_interaction",
      "advance_lesson_step",
      "start_lesson_assessment",
      "submit_lesson_assessment",
      "remediate_concept",
      "request_simpler_widget",
    ]);
  });

  it("registers exactly seventeen widget schemas", () => {
    expect(Object.keys(ALL_WIDGET_SCHEMAS)).toHaveLength(17);
  });

  it("parses a valid ValuationCalculator props object", () => {
    expect(
      ValuationCalculatorSchema.safeParse(validValuationCalculator).success,
    ).toBe(true);
  });

  it("rejects a ValuationCalculator with an unknown preset", () => {
    expect(
      ValuationCalculatorSchema.safeParse({
        ...validValuationCalculator,
        preset: "nope",
      }).success,
    ).toBe(false);
  });
});
