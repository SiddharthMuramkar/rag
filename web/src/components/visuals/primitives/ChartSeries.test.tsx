import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChartMode, VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VISUAL_CATALOG_ID } from "../catalog";
import { VisualRenderer } from "../VisualRenderer";

function assertNoNaNInSvg(container: HTMLElement) {
  const svg = container.querySelector("svg[role='img']");
  expect(svg).not.toBeNull();
  const attrs = ["x", "y", "width", "height", "cx", "cy", "x1", "y1", "x2", "y2", "points", "d"];
  for (const el of svg!.querySelectorAll("*")) {
    for (const attr of attrs) {
      const val = el.getAttribute(attr);
      if (val !== null) {
        expect(val).not.toContain("NaN");
        expect(val).not.toContain("Infinity");
      }
    }
  }
}

function makeChartSnapshot(
  mode: ChartMode,
  title: string,
  points: Array<{ label: string; path: string; value: number | null; series?: string | null }>,
): VisualSurfaceSnapshot {
  return {
    surface_id: `surf.chart-${mode.replace("_", "-")}`,
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Chart study",
    components: [
      {
        component: "VisualStage",
        id: "stage-root",
        title: "Chart study",
        subtitle: null,
        mode: "lesson",
        children: ["chart-main"],
      },
      {
        component: "ChartSeries",
        id: "chart-main",
        title,
        chart_mode: mode,
        points: points.map((p) => ({
          label: p.label,
          value: { "@path": p.path },
          series: p.series ?? null,
        })),
      },
    ],
    data_model: points.map((p) => ({ path: p.path, value: p.value })),
  };
}

describe("ChartSeries primitive", () => {
  it("renders grouped multi-series chart with legend, Abbrev expansion, and zero NaN", () => {
    const snap = makeChartSnapshot("grouped", "Cash vs Profit by Quarter", [
      { label: "Q1", path: "/computed/q1_ebit", value: 40, series: "EBIT" },
      { label: "Q1", path: "/computed/q1_ocf", value: 52, series: "OCF" },
      { label: "Q2", path: "/computed/q2_ebit", value: 48, series: "EBIT" },
      { label: "Q2", path: "/computed/q2_ocf", value: -12, series: "OCF" },
    ]);

    const { container } = render(<VisualRenderer snapshot={snap} />);
    expect(screen.getByRole("img", { name: /Cash vs Profit/i })).toBeInTheDocument();
    expect(container.querySelectorAll("rect[data-chart-bar='true']")).toHaveLength(4);
    expect(screen.getByText("EBIT").closest("abbr")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Earnings Before Interest and Taxes"),
    );
    expect(screen.getByText("OCF").closest("abbr")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Operating Cash Flow"),
    );
    assertNoNaNInSvg(container);
    assertNoJargon(container);
  });

  it("renders waterfall bridge chart with cumulative steps and total anchor", () => {
    const snap = makeChartSnapshot("waterfall", "Revenue to Operating Profit", [
      { label: "Revenue", path: "/computed/rev", value: 100, series: "total" },
      { label: "COGS", path: "/computed/cogs", value: -40, series: "delta" },
      { label: "Operating Expenses", path: "/computed/opex", value: -25, series: "delta" },
      { label: "EBIT", path: "/computed/ebit", value: 35, series: "total" },
    ]);

    const { container } = render(<VisualRenderer snapshot={snap} />);
    expect(screen.getByRole("img", { name: /Revenue to Operating Profit/i })).toBeInTheDocument();
    expect(container.querySelectorAll("rect[data-chart-bar='true']")).toHaveLength(4);
    expect(container.querySelectorAll("line[data-waterfall-connector='true']").length).toBeGreaterThanOrEqual(3);
    assertNoNaNInSvg(container);
    assertNoJargon(container);
  });

  it("renders diverging horizontal bar chart around a zero axis", () => {
    const snap = makeChartSnapshot("diverging", "Valuation Sensitivity Drivers", [
      { label: "Operating Margin", path: "/computed/d_margin", value: 18.5 },
      { label: "WACC", path: "/computed/d_wacc", value: -14.2 },
      { label: "Sales Growth", path: "/computed/d_growth", value: 9.4 },
    ]);

    const { container } = render(<VisualRenderer snapshot={snap} />);
    expect(screen.getByRole("img", { name: /Valuation Sensitivity/i })).toBeInTheDocument();
    expect(container.querySelectorAll("rect[data-chart-bar='true']")).toHaveLength(3);
    expect(container.querySelector("line[data-zero-axis='true']")).not.toBeNull();
    assertNoNaNInSvg(container);
    assertNoJargon(container);
  });

  it("renders timeline lollipop stems and markers", () => {
    const snap = makeChartSnapshot("timeline", "Cash Flow Timeline", [
      { label: "Year 0", path: "/computed/y0", value: -100 },
      { label: "Year 1", path: "/computed/y1", value: 45 },
      { label: "Year 2", path: "/computed/y2", value: 55 },
      { label: "Year 3", path: "/computed/y3", value: 65 },
    ]);

    const { container } = render(<VisualRenderer snapshot={snap} />);
    expect(screen.getByRole("img", { name: /Cash Flow Timeline/i })).toBeInTheDocument();
    expect(container.querySelectorAll("circle[data-chart-point='true']")).toHaveLength(4);
    expect(container.querySelectorAll("line[data-timeline-stem='true']")).toHaveLength(4);
    assertNoNaNInSvg(container);
    assertNoJargon(container);
  });

  it("renders line_curve polyline with interactive point selection and handles flat-zero edge cases safely", () => {
    const snap = makeChartSnapshot("line_curve", "ROIC Trajectory", [
      { label: "2022", path: "/computed/r22", value: 11.2, series: "ROIC" },
      { label: "2023", path: "/computed/r23", value: 13.8, series: "ROIC" },
      { label: "2024", path: "/computed/r24", value: 15.4, series: "ROIC" },
    ]);

    const { container, rerender } = render(<VisualRenderer snapshot={snap} />);
    expect(screen.getByRole("img", { name: /ROIC Trajectory/i })).toBeInTheDocument();
    expect(container.querySelectorAll("polyline[data-chart-line='true']")).toHaveLength(1);
    expect(container.querySelectorAll("circle[data-chart-point='true']")).toHaveLength(3);

    const pointBtn = screen.getByRole("button", { name: /2023/i });
    fireEvent.click(pointBtn);
    expect(pointBtn).toHaveAttribute("aria-pressed", "true");
    const liveReadout = container.querySelector("[aria-live='polite']");
    expect(liveReadout).toHaveTextContent(/2023.*13\.8/);
    assertNoNaNInSvg(container);
    assertNoJargon(container);

    // Edge case: all zeros / single point produces zero NaN
    const zeroSnap = makeChartSnapshot("line_curve", "Flat Zero Check", [
      { label: "Start", path: "/computed/z0", value: 0 },
    ]);
    rerender(<VisualRenderer snapshot={zeroSnap} />);
    assertNoNaNInSvg(container);
    assertNoJargon(container);
  });
});
