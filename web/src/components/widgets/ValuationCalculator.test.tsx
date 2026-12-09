import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ValuationCalculatorProps } from "@/lib/a2ui/schemas";
import { ValuationCalculator } from "./ValuationCalculator";

// WACC course values: rf 4, beta 1.2, ERP 5, Kd 5, t 25, D 30 -> ke 10, WACC 8.125 (shows 8.13).
const waccProps: ValuationCalculatorProps = {
  preset: "wacc",
  title: "WACC",
  subtitle: "Weighted average cost of capital",
  formulaLatex: "WACC = (1-D)k_e + Dk_d(1-t)",
  inputs: [
    { key: "riskFreeRate", label: "Risk-free rate", value: 4, min: 0, max: 10, step: 0.5, unit: "%", description: "Government bond yield" },
    { key: "beta", label: "Beta", value: 1.2, min: 0, max: 2, step: 0.1, unit: "", description: "Equity beta" },
    { key: "equityRiskPremium", label: "Equity risk premium", value: 5, min: 0, max: 10, step: 0.5, unit: "%", description: "Premium over the risk-free rate" },
    { key: "preTaxCostOfDebt", label: "Pre-tax cost of debt", value: 5, min: 0, max: 12, step: 0.5, unit: "%", description: "Yield on debt" },
    { key: "taxRate", label: "Tax rate", value: 25, min: 0, max: 50, step: 1, unit: "%", description: "Marginal tax rate" },
    { key: "debtRatio", label: "Debt ratio", value: 30, min: 0, max: 90, step: 5, unit: "%", description: "D / (D + E)" },
  ],
  outputs: [
    { key: "wacc", label: "WACC", formulaKey: "wacc", unit: "%", highlight: true },
    { key: "costOfEquity", label: "Cost of equity", formulaKey: "costOfEquity", unit: "%", highlight: false },
  ],
  assumptionsNote: "Course slide values.",
  sourceChunkIds: ["chunk-wacc-1"],
};

describe("ValuationCalculator", () => {
  it("shows the course value outputs on first render", () => {
    render(<ValuationCalculator {...waccProps} />);
    expect(screen.getByTestId("output-wacc")).toHaveTextContent("8.13%");
    expect(screen.getByTestId("output-costOfEquity")).toHaveTextContent("10%");
  });

  it("recalculates the output when a range slider changes", () => {
    render(<ValuationCalculator {...waccProps} />);
    fireEvent.change(screen.getByRole("slider", { name: "Tax rate" }), { target: { value: "0" } });
    // Tax 0 -> kd after tax 5 -> WACC 0.7 * 10 + 0.3 * 5 = 8.5
    expect(screen.getByTestId("output-wacc")).toHaveTextContent("8.5%");
    expect(screen.getByRole("spinbutton", { name: "Tax rate value" })).toHaveValue(0);
  });

  it("keeps the number input and the slider bound to the same value", () => {
    render(<ValuationCalculator {...waccProps} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Tax rate value" }), { target: { value: "0" } });
    expect(screen.getByRole("slider", { name: "Tax rate" })).toHaveValue("0");
    expect(screen.getByTestId("output-wacc")).toHaveTextContent("8.5%");
  });

  it("Reset to Course Values restores the prop values", () => {
    render(<ValuationCalculator {...waccProps} />);
    fireEvent.change(screen.getByRole("slider", { name: "Tax rate" }), { target: { value: "0" } });
    expect(screen.getByTestId("output-wacc")).toHaveTextContent("8.5%");

    fireEvent.click(screen.getByRole("button", { name: "Reset to Course Values" }));
    expect(screen.getByTestId("output-wacc")).toHaveTextContent("8.13%");
    expect(screen.getByRole("slider", { name: "Tax rate" })).toHaveValue("25");
  });

  it("Ask Agent About This Scenario sends the live inputs and outputs", () => {
    const onAction = vi.fn();
    render(<ValuationCalculator {...waccProps} onAction={onAction} />);
    fireEvent.change(screen.getByRole("slider", { name: "Tax rate" }), { target: { value: "0" } });

    fireEvent.click(screen.getByRole("button", { name: "Ask Agent About This Scenario" }));

    expect(onAction).toHaveBeenCalledTimes(1);
    const [name, context] = onAction.mock.calls[0] as [string, { preset: string; title: string; inputs: Record<string, number>; outputs: Record<string, number | null> }];
    expect(name).toBe("ask_scenario_followup");
    expect(context.preset).toBe("wacc");
    expect(context.title).toBe("WACC");
    expect(context.inputs).toEqual({
      riskFreeRate: 4,
      beta: 1.2,
      equityRiskPremium: 5,
      preTaxCostOfDebt: 5,
      taxRate: 0,
      debtRatio: 30,
    });
    expect(context.outputs.wacc).toBeCloseTo(8.5, 10);
    expect(context.outputs.costOfEquity).toBeCloseTo(10, 10);
  });

  it("shows 'not defined for these inputs' and sends null when WACC is at or below g", () => {
    const onAction = vi.fn();
    render(
      <ValuationCalculator
        {...waccProps}
        onAction={onAction}
        preset="dcf_tv"
        title="Terminal value"
        formulaLatex="TV = \frac{FCF(1+g)}{wacc-g}"
        inputs={[
          { key: "finalYearFcf", label: "Final-year FCF", value: 100, min: 0, max: 500, step: 1, unit: "", description: "FCF" },
          { key: "terminalGrowth", label: "Terminal growth", value: 3, min: 0, max: 10, step: 0.5, unit: "%", description: "g" },
          { key: "wacc", label: "WACC", value: 8, min: 0, max: 15, step: 0.5, unit: "%", description: "wacc" },
          { key: "yearsToTerminal", label: "Years", value: 5, min: 1, max: 10, step: 1, unit: "", description: "n" },
        ]}
        outputs={[{ key: "tv", label: "Terminal value", formulaKey: "terminalValue", unit: "", highlight: true }]}
      />,
    );
    fireEvent.change(screen.getByRole("slider", { name: "Terminal growth" }), { target: { value: "8" } });
    fireEvent.change(screen.getByRole("slider", { name: "WACC" }), { target: { value: "8" } });
    expect(screen.getByTestId("output-tv")).toHaveTextContent("not defined for these inputs");

    fireEvent.click(screen.getByRole("button", { name: "Ask Agent About This Scenario" }));
    const context = onAction.mock.calls[0]?.[1] as { outputs: Record<string, number | null> };
    expect(context.outputs.tv).toBeNull();
  });

  it("renders the assumptions note and source chips", () => {
    render(<ValuationCalculator {...waccProps} />);
    expect(screen.getByText("Course slide values.")).toBeInTheDocument();
    const chips = screen.getByText("Sources").parentElement;
    expect(chips).not.toBeNull();
    expect(within(chips as HTMLElement).getByText("chunk-wacc-1")).toBeInTheDocument();
  });
});

// Terminal value: FCF 100, g 3%, WACC 8%, 5 years -> TV = 100 * 1.03 / 0.05 = 2060.
const dcfProps: ValuationCalculatorProps = {
  ...waccProps,
  preset: "dcf_tv",
  title: "Terminal value",
  formulaLatex: "TV = \\frac{FCF(1+g)}{wacc-g}",
  inputs: [
    { key: "finalYearFcf", label: "Final-year FCF", value: 100, min: 0, max: 500, step: 1, unit: "", description: "FCF" },
    { key: "terminalGrowth", label: "Terminal growth", value: 3, min: 0, max: 10, step: 0.5, unit: "%", description: "g" },
    { key: "wacc", label: "WACC", value: 8, min: 0, max: 15, step: 0.5, unit: "%", description: "wacc" },
    { key: "yearsToTerminal", label: "Years", value: 5, min: 1, max: 10, step: 1, unit: "", description: "n" },
  ],
  outputs: [{ key: "tv", label: "Terminal value", formulaKey: "terminalValue", unit: "", highlight: true }],
};

describe("ValuationCalculator number boxes", () => {
  it("commits a negative value typed one keystroke at a time", () => {
    const onAction = vi.fn();
    render(<ValuationCalculator {...dcfProps} onAction={onAction} />);
    const box = screen.getByRole("spinbutton", { name: "Terminal growth value" });

    // fireEvent.change stands in for typing, since @testing-library/user-event is not installed.
    // The "-" alone is not a number, so it must not commit or reset the box.
    fireEvent.change(box, { target: { value: "-" } });
    fireEvent.change(box, { target: { value: "-2" } });
    expect(box).toHaveValue(-2);

    fireEvent.click(screen.getByRole("button", { name: "Ask Agent About This Scenario" }));
    const context = onAction.mock.calls[0]?.[1] as { inputs: Record<string, number>; outputs: Record<string, number | null> };
    expect(context.inputs.terminalGrowth).toBe(-2);
    // TV = 100 * (1 - 0.02) / (0.08 + 0.02) = 980
    expect(context.outputs.tv).toBeCloseTo(980, 6);
  });

  it("restores the committed value when the box is left empty and blurred", () => {
    const onAction = vi.fn();
    render(<ValuationCalculator {...dcfProps} onAction={onAction} />);
    const box = screen.getByRole("spinbutton", { name: "Terminal growth value" });

    fireEvent.change(box, { target: { value: "" } });
    fireEvent.blur(box);
    expect(box).toHaveValue(3);

    fireEvent.click(screen.getByRole("button", { name: "Ask Agent About This Scenario" }));
    const context = onAction.mock.calls[0]?.[1] as { inputs: Record<string, number> };
    expect(context.inputs.terminalGrowth).toBe(3);
  });
});
