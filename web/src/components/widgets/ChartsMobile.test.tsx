import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CapitalStructureCurveChartProps,
  CashFlowTimelineChartProps,
  CompoundGrowthVisualizerProps,
  ConceptBreakdownMapProps,
  CorporateLifeCycleMapProps,
  DistributionChartProps,
  FinancialStatementBridgeProps,
} from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import { CapitalStructureCurveChart } from "./CapitalStructureCurveChart";
import { CashFlowTimelineChart } from "./CashFlowTimelineChart";
import { CompoundGrowthVisualizer, yearTicks } from "./CompoundGrowthVisualizer";
import { ConceptBreakdownMap } from "./ConceptBreakdownMap";
import { CorporateLifeCycleMap } from "./CorporateLifeCycleMap";
import { DistributionChart } from "./DistributionChart";
import { FinancialStatementBridge } from "./FinancialStatementBridge";

const curveProps: CapitalStructureCurveChartProps = {
  title: "Optimal capital structure",
  subtitle: "Cost of capital",
  firmName: "Acme",
  currentDebtRatio: 10,
  unleveredValue: 1000,
  points: [
    { debtRatio: 0, wacc: 9.0, costOfEquity: 9.0, afterTaxCostOfDebt: 3.0, firmValue: 1000, creditRating: "AAA" },
    { debtRatio: 10, wacc: 8.6, costOfEquity: 9.3, afterTaxCostOfDebt: 3.2, firmValue: 1046, creditRating: "AA" },
    { debtRatio: 20, wacc: 8.3, costOfEquity: 9.7, afterTaxCostOfDebt: 3.4, firmValue: 1084, creditRating: "A" },
    { debtRatio: 30, wacc: 8.1, costOfEquity: 10.2, afterTaxCostOfDebt: 3.6, firmValue: 1111, creditRating: "A" },
    { debtRatio: 40, wacc: 8.4, costOfEquity: 11.0, afterTaxCostOfDebt: 4.5, firmValue: 1071, creditRating: "BBB" },
  ],
  experimentPrompt: "",
  sourceChunkIds: [],
};

const timelineProps: CashFlowTimelineChartProps = {
  title: "DCF timeline",
  subtitle: "Three years",
  unit: "$m",
  discountRate: 10,
  terminalGrowth: 2,
  initialOutflow: 500,
  periods: [
    { year: 1, label: "Year 1", cashFlow: 100 },
    { year: 2, label: "Year 2", cashFlow: 110 },
    { year: 3, label: "Year 3", cashFlow: 120, isTerminal: true },
  ],
  experimentPrompt: "",
  sourceChunkIds: [],
};

const growthProps: CompoundGrowthVisualizerProps = {
  title: "$100 compounding",
  subtitle: "40 years",
  mode: "future_value",
  principal: 100,
  annualRatePct: 8,
  years: 40,
  currency: "$",
  assumptionsNote: "",
  sourceChunkId: "",
};

const distProps: DistributionChartProps = {
  title: "Return distribution",
  subtitle: "Annual",
  preset: "skewed_right",
  mean: 10,
  stdDev: 20,
  skewness: 1,
  unit: "%",
  highlightLabel: "Crash",
  assumptionsNote: "",
  sourceChunkId: "",
};

const bridgeProps: FinancialStatementBridgeProps = {
  title: "Revenue to cash flow",
  subtitle: "Operating view",
  unit: "$m",
  modeLabel: "Income to cash",
  steps: [
    { id: "rev", label: "Revenue", amount: 1000, kind: "start", explanation: "Sales." },
    { id: "cogs", label: "COGS", amount: 600, kind: "subtract", explanation: "Direct cost." },
    { id: "ebit", label: "EBIT", amount: 400, kind: "subtotal", explanation: "Operating income." },
    { id: "fcf", label: "FCF", amount: 400, kind: "total", explanation: "Free cash flow." },
  ],
  experimentPrompt: "",
  sourceChunkIds: [],
};

const lifeCycleProps: CorporateLifeCycleMapProps = {
  title: "Corporate life cycle",
  activeStages: ["high_growth"],
  focusDimension: "financing",
  stageInsights: [
    { stage: "high_growth", headline: "Equity funded", detail: "Growth firms use equity.", keyMetric: "Debt 10%" },
  ],
  sourceChunkIds: [],
};

const mapProps: ConceptBreakdownMapProps = {
  title: "Drivers of WACC",
  centralConcept: "WACC",
  plainEnglishAnalogy: "Like a blended rate on two loans.",
  nodes: [
    { id: "ke", label: "Cost of equity", role: "input", plainExplanation: "Return equity requires." },
    { id: "w", label: "Market weights", role: "driver", plainExplanation: "Share of debt and equity." },
    { id: "wacc", label: "WACC", role: "output", plainExplanation: "Hurdle rate." },
    { id: "bv", label: "Book weights", role: "pitfall", plainExplanation: "Stale accounting figures." },
  ],
  edges: [
    { from: "ke", to: "wacc", relationship: "weighted" },
    { from: "w", to: "wacc", relationship: "blends" },
    { from: "bv", to: "w", relationship: "distorts" },
  ],
  tryThisPrompt: "",
  sourceChunkId: "",
};

function stubNativeHaptics() {
  const postMessage = vi.fn();
  (window as unknown as { webkit?: unknown }).webkit = {
    messageHandlers: { diversifiedBridge: { postMessage } },
  };
  return () =>
    postMessage.mock.calls.map((c) => (c[0] as { payload?: { pattern?: string } }).payload?.pattern);
}

describe("Portrait iPhone & touch ergonomics across charts and maps", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    _resetHapticThrottleForTests();
    delete (window as unknown as { webkit?: unknown }).webkit;
  });

  it("CapitalStructureCurveChart: fits portrait width, exposes Jump to Optimal ★, full-column hit rects, and haptics", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    const patterns = stubNativeHaptics();
    const { container } = render(<CapitalStructureCurveChart {...curveProps} />);

    expect(container.querySelector('svg[data-chart="wacc-curve"]')).toHaveAttribute("viewBox", "0 0 340 185");
    expect(container.querySelector('svg[data-chart="firm-value"]')).toHaveAttribute("viewBox", "0 0 340 105");
    expect(container.querySelectorAll('rect[data-hit-column]').length).toBe(10);

    fireEvent.click(screen.getByRole("button", { name: /Jump to Optimal/ }));
    expect(screen.getByRole("slider", { name: "Debt ratio" })).toHaveValue("30");
    // Moving from AA (10%) to A (30%) triggers credit_cliff haptic.
    expect(patterns()).toContain("credit_cliff");

    // Portrait panel switcher lets users focus WACC or Firm Value.
    fireEvent.click(screen.getByRole("button", { name: "Firm Value" }));
    expect(container.querySelector('svg[data-chart="wacc-curve"]')).toBeNull();
    expect(container.querySelector('svg[data-chart="firm-value"]')).not.toBeNull();
  });

  it("CashFlowTimelineChart: fits <=7 cols in 340×195 on portrait, guards touch hover, and fires error haptic on r<=g", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    const patterns = stubNativeHaptics();
    const { container } = render(<CashFlowTimelineChart {...timelineProps} />);

    expect(container.querySelector('svg[data-chart="cash-flow-timeline"]')).toHaveAttribute("viewBox", "0 0 340 195");

    // Touch pointerenter must NOT override hovered preview.
    const year1Btn = screen.getByRole("button", { name: /^Year 1/ });
    fireEvent.pointerEnter(year1Btn, { pointerType: "touch" });
    expect(screen.getByTestId("timeline-math")).not.toHaveTextContent("Year 1:");

    // Driving terminal growth to discount rate fires error haptic.
    fireEvent.change(screen.getByRole("slider", { name: "Terminal growth" }), { target: { value: "10" } });
    expect(patterns()).toContain("error");
  });

  it("CompoundGrowthVisualizer: fits 340×205 portrait SVG with <=5 x-ticks, 44px year steppers, and doubling haptics", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    const patterns = stubNativeHaptics();
    const { container } = render(<CompoundGrowthVisualizer {...growthProps} />);

    expect(container.querySelector('svg[data-chart="compound-growth"]')).toHaveAttribute("viewBox", "0 0 340 205");
    expect(yearTicks(40, 5).length).toBeLessThanOrEqual(5);

    const prevBtn = screen.getByRole("button", { name: "Previous year" });
    expect(prevBtn.className).toContain("size-11");
    fireEvent.click(prevBtn);
    expect(screen.getByTestId("growth-year-inspector")).toHaveTextContent("Year 39:");
    expect(patterns()).toContain("selection");

    // Changing rate across doubling tiers fires doubling_milestone.
    fireEvent.change(screen.getByRole("slider", { name: "Annual Rate (%)" }), { target: { value: "12" } });
    expect(patterns()).toContain("doubling_milestone");
  });

  it("DistributionChart: fits 340×200 portrait SVG with centered unit, Symmetric (0) pill, and preserves visual invariants", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    const patterns = stubNativeHaptics();
    const { container } = render(
      <DistributionChart {...distProps} preset="skewed_left" skewness={-1} />,
    );

    expect(container.querySelector('svg[data-chart="distribution"]')).toHaveAttribute("viewBox", "0 0 340 200");
    expect(container.querySelector("[data-axis-unit]")).toHaveTextContent("Outcomes (%)");
    expect(container.querySelector('path[data-area="sigma-band"]')).not.toBeNull();
    expect(container.querySelector('path[data-area="tail-risk"]')).not.toBeNull();
    expect(container.querySelector('text[data-label="tail"]')).toHaveAttribute("stroke", "var(--paper)");

    fireEvent.click(screen.getByRole("button", { name: "Symmetric (0)" }));
    expect(screen.getByRole("slider", { name: "Skewness" })).toHaveValue("0");
    expect(patterns()).toContain("baseline_snap");

    // Widening spread dramatically increases tail risk -> warning haptic.
    fireEvent.change(screen.getByRole("slider", { name: "Spread (σ)" }), { target: { value: "50" } });
    expect(patterns()).toContain("warning");
  });

  it("FinancialStatementBridge: defaults narrow portrait to Vertical Waterfall List with List|Chart toggle and checkpoint haptics", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    const patterns = stubNativeHaptics();
    render(<FinancialStatementBridge {...bridgeProps} />);

    expect(screen.getByTestId("bridge-vertical-list")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /EBIT/ }));
    expect(patterns()).toContain("impact_medium");

    fireEvent.click(screen.getByRole("button", { name: "Chart" }));
    expect(screen.queryByTestId("bridge-vertical-list")).toBeNull();
    expect(screen.getByRole("button", { name: "Next line item" })).toBeInTheDocument();
  });

  it("CorporateLifeCycleMap: uses >=84px silhouette with non-scaling-stroke, r>=4.5, 2-col mobile grid, and synced stage summary", () => {
    const { container } = render(<CorporateLifeCycleMap {...lifeCycleProps} />);
    const svg = container.querySelector('svg[data-chart="life-cycle"]');
    expect(svg?.getAttribute("class")).toContain("min-h-[84px]");
    expect(svg?.querySelector('path[data-line="revenue"]')).toHaveAttribute("vector-effect", "non-scaling-stroke");
    for (const dot of Array.from(svg?.querySelectorAll("circle") ?? [])) {
      expect(Number(dot.getAttribute("r"))).toBeGreaterThanOrEqual(4.5);
    }
    expect(container.querySelector("ol")?.className).toContain("grid-cols-2");

    fireEvent.click(screen.getByRole("button", { name: "High growth" }));
    expect(screen.getByTestId("stage-detail")).toHaveTextContent("Growth firms use equity.");
  });

  it("ConceptBreakdownMap: uses zero-CLS CSS role-grouped portrait layout with inline accordion and preserves dimmed SVG shapes", () => {
    const { container } = render(<ConceptBreakdownMap {...mapProps} />);
    expect(container.querySelector('[data-layout="portrait-groups"]')?.className).toContain("@md:hidden");
    expect(container.querySelector('svg[data-chart="concept-map"]')).not.toBeNull();

    // Tapping portrait card opens inline accordion directly under it AND dims unrelated SVG shapes.
    fireEvent.click(screen.getByRole("button", { name: "Cost of equity, input card" }));
    expect(container.querySelector('[data-inline-detail="ke"]')).toHaveTextContent("Return equity requires.");
    expect(container.querySelectorAll('rect[data-card][opacity="0.45"]').length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Close card details" }).className).toContain("size-11");
  });
});
