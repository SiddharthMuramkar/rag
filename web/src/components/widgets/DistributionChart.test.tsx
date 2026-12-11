import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi, type Mock } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import {
  REPORT_SUMMARY_MAX_CHARS,
  WidgetInteractionEventSchema,
  type DistributionChartProps,
  type DistributionPreset,
} from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import {
  DistributionChart,
  distributionCurve,
  distributionStats,
  lessonDistribution,
  percentText,
  shapeLabel,
  sideWidthRatio,
  sliderRanges,
  type DistributionCurve,
  type DistributionModel,
} from "./DistributionChart";
import { WIDGET_GUIDES } from "./guides";

const props: DistributionChartProps = {
  title: "Annual stock returns",
  subtitle: "A 10% mean with a 20% standard deviation",
  preset: "normal",
  mean: 10,
  stdDev: 20,
  unit: "%",
  highlightLabel: "A crash year",
  assumptionsNote: "Illustrative figures, not taken from the excerpts.",
  sourceChunkId: "slide-7",
};

const NORMAL: DistributionModel = { mean: 10, stdDev: 20, fatTails: false, skewness: 0 };
const LESSON = { lessonId: "stat-03-distributions-and-tails", stepId: "stat-03-s1" };

/** ∫ f over [low, high] by the trapezoid rule. */
function integrate(f: (x: number) => number, low: number, high: number, steps = 24000): number {
  const h = (high - low) / steps;
  let total = (f(low) + f(high)) / 2;
  for (let index = 1; index < steps; index++) total += f(low + index * h);
  return total * h;
}

function moments(curve: DistributionCurve, low: number, high: number) {
  const mass = integrate(curve.pdf, low, high);
  const mean = integrate((x) => x * curve.pdf(x), low, high) / mass;
  const variance = integrate((x) => (x - mean) ** 2 * curve.pdf(x), low, high) / mass;
  return { mass, mean, sd: Math.sqrt(variance) };
}

/** Probability of an outcome more than k standard deviations from the mean. */
function beyond(curve: DistributionCurve, k: number): number {
  return 1 - (curve.cdf(curve.mean + k * curve.stdDev) - curve.cdf(curve.mean - k * curve.stdDev));
}

/** The y coordinates of a path, to compare heights (smaller y is higher). */
function pathYs(d: string | null | undefined): number[] {
  return [...(d ?? "").matchAll(/-?[\d.]+,(-?[\d.]+)/g)].map((match) => Number(match[1]));
}

const pct = (value: number) => `${formatNumber(value, 1)}%`;

function inLesson(ui: ReactElement) {
  return render(<LessonWidgetProvider value={LESSON}>{ui}</LessonWidgetProvider>);
}

const REQUIRED_KEYS = ["lessonId", "stepId", "widget", "interactionType", "summary", "inputs", "outputs"];

/** The one report_widget_interaction context `onAction` received, checked against the course API's bounds. */
function sentReport(onAction: Mock) {
  const calls = onAction.mock.calls.filter(([name]) => name === "report_widget_interaction");
  expect(calls).toHaveLength(1);
  const context = calls[0][1] as Record<string, unknown>;
  for (const key of Object.keys(context)) expect([...REQUIRED_KEYS, "baselineOutputs"]).toContain(key);
  for (const key of REQUIRED_KEYS) expect(context[key]).toBeDefined();
  expect(context.lessonId).toBe(LESSON.lessonId);
  expect(context.stepId).toBe(LESSON.stepId);
  expect(context.widget).toBe("DistributionChart");
  expect(context.interactionType).toBe("slider_change");
  const summary = context.summary as string;
  expect(summary.length).toBeGreaterThan(0);
  expect(summary.length).toBeLessThanOrEqual(REPORT_SUMMARY_MAX_CHARS);
  WidgetInteractionEventSchema.parse({
    widget_name: context.widget,
    interaction_type: context.interactionType,
    summary,
    inputs: context.inputs,
    outputs: context.outputs,
    baseline_outputs: context.baselineOutputs ?? {},
  });
  return context as {
    summary: string;
    inputs: Record<string, unknown>;
    outputs: Record<string, number>;
    baselineOutputs: Record<string, number>;
  };
}

const density = (container: HTMLElement) =>
  container.querySelector('path[data-curve="density"]')?.getAttribute("d") ?? "";

describe("DistributionChart density math", () => {
  it("draws the normal curve peaked at the mean, symmetric, and integrating to 1 over ±6σ", () => {
    const curve = distributionCurve(NORMAL);
    expect(curve.pdf(10)).toBeCloseTo(1 / (20 * Math.sqrt(2 * Math.PI)), 12);
    for (const distance of [0.5, 5, 20, 47]) {
      expect(curve.pdf(10)).toBeGreaterThan(curve.pdf(10 + distance));
      expect(curve.pdf(10 + distance)).toBeCloseTo(curve.pdf(10 - distance), 14);
    }
    expect(integrate(curve.pdf, 10 - 6 * 20, 10 + 6 * 20)).toBeCloseTo(1, 6);
    expect(curve.median).toBe(10);
    expect(curve.cdf(10)).toBeCloseTo(0.5, 6);
    expect(curve.cdf(-30)).toBeCloseTo(0.02275, 4);
  });

  it.each([false, true])("keeps the chosen mean and σ for every skewness (fat tails: %s)", (fatTails) => {
    for (const skewness of [-2, -1, 0, 0.5, 2]) {
      const curve = distributionCurve({ ...NORMAL, fatTails, skewness });
      const result = moments(curve, 10 - 60 * 20, 10 + 60 * 20);
      expect(result.mass).toBeCloseTo(1, 4);
      expect(result.mean).toBeCloseTo(10, 1);
      expect(result.sd).toBeCloseTo(20, 1);
      // The closed-form CDF agrees with the density it integrates.
      expect(curve.cdf(-30)).toBeCloseTo(integrate(curve.pdf, -2000, -30, 40000), 4);
    }
  });

  it("gives fat tails more probability beyond ±2σ than the normal, and several times more beyond ±3σ", () => {
    const thin = distributionCurve(NORMAL);
    const fat = distributionCurve({ ...NORMAL, fatTails: true });
    expect(beyond(thin, 2)).toBeCloseTo(0.0455, 3);
    expect(beyond(fat, 2)).toBeGreaterThan(beyond(thin, 2));
    expect(beyond(fat, 3)).toBeGreaterThan(3 * beyond(thin, 3));
    // Same σ, so the extra tail mass comes from the shoulders: a taller, narrower peak.
    expect(fat.pdf(10)).toBeGreaterThan(thin.pdf(10));
    expect(fat.median).toBe(10);
  });

  it.each([false, true])("puts the median below the mean for a positive skew, above it for a negative one (fat tails: %s)", (fatTails) => {
    const right = distributionCurve({ ...NORMAL, fatTails, skewness: 1 });
    const left = distributionCurve({ ...NORMAL, fatTails, skewness: -1 });
    expect(right.median).toBeLessThan(right.mean);
    expect(left.median).toBeGreaterThan(left.mean);
    expect(right.cdf(right.median)).toBeCloseTo(0.5, 9);
    // Mirror images: the same gap on the other side.
    expect(10 - right.median).toBeCloseTo(left.median - 10, 9);
    expect(right.pdf(10 + 15)).toBeCloseTo(left.pdf(10 - 15), 12);
    // A stronger skew opens a wider gap.
    expect(distributionCurve({ ...NORMAL, fatTails, skewness: 2 }).median).toBeLessThan(right.median);
  });

  it("widens one side up to twice the other", () => {
    expect(sideWidthRatio(0)).toBe(1);
    expect(sideWidthRatio(2)).toBeCloseTo(2, 12);
    expect(sideWidthRatio(-2)).toBeCloseTo(0.5, 12);
    expect(sideWidthRatio(9)).toBeCloseTo(2, 12);
    expect(sideWidthRatio(Number.NaN)).toBe(1);
  });

  it("reads the ±1σ band, the tail risk and the far tails off the curve", () => {
    const stats = distributionStats(distributionCurve(NORMAL), -30);
    expect(stats.withinOneSigma).toBeCloseTo(0.6827, 4);
    expect(stats.tailProbability).toBeCloseTo(0.02275, 4);
    expect(stats.beyondThreeSigma).toBeCloseTo(0.0027, 4);
    expect(stats).toMatchObject({ mean: 10, median: 10, stdDev: 20 });
  });

  it("starts from the preset, clamps to the SPEC ranges and drops inconsistent values", () => {
    const start = (overrides: Partial<DistributionChartProps>) =>
      lessonDistribution({ preset: "normal", mean: 10, stdDev: 20, ...overrides });
    expect(start({})).toEqual({ preset: "normal", mean: 10, stdDev: 20, fatTails: false, skewness: 0 });
    // A normal curve is symmetric, so its skewness is dropped; fat tails can lean either way.
    expect(start({ skewness: 0.8 }).skewness).toBe(0);
    expect(start({ preset: "fat_tails", skewness: 0.5 })).toMatchObject({ fatTails: true, skewness: 0.5 });
    expect(start({ preset: "fat_tails" }).skewness).toBe(0);
    expect(start({ preset: "skewed_right" }).skewness).toBe(1);
    expect(start({ preset: "skewed_right", skewness: 1.5 }).skewness).toBe(1.5);
    expect(start({ preset: "skewed_right", skewness: -0.5 }).skewness).toBe(1);
    expect(start({ preset: "skewed_left" }).skewness).toBe(-1);
    expect(start({ preset: "skewed_left", skewness: 0.7 }).skewness).toBe(-1);
    expect(start({ preset: "skewed_left", skewness: -1.2 }).skewness).toBe(-1.2);
    expect(start({ preset: "fat_tails", skewness: 9 }).skewness).toBe(2);
    expect(start({ preset: "fat_tails", skewness: Number.NEGATIVE_INFINITY }).skewness).toBe(0);
    expect(
      start({ preset: "lognormal" as DistributionPreset, mean: Number.NaN, stdDev: -5 }),
    ).toEqual({ preset: "normal", mean: 0, stdDev: 1, fatTails: false, skewness: 0 });
    expect(start({ stdDev: 0 }).stdDev).toBe(1);
    expect(start({ mean: 1e300, stdDev: Number.POSITIVE_INFINITY })).toMatchObject({ mean: 1e12, stdDev: 1e6 });
  });

  it("gives the sliders round steps around the lesson's values", () => {
    expect(sliderRanges(NORMAL)).toEqual({
      mean: { min: -30, max: 50, step: 1 },
      stdDev: { min: 5, max: 60, step: 1 },
      skewness: { min: -2, max: 2, step: 0.05 },
    });
    const small = sliderRanges({ ...NORMAL, mean: 0.08, stdDev: 0.2 });
    expect(small.mean).toEqual({ min: -0.32, max: 0.48, step: 0.01 });
    expect(small.stdDev).toEqual({ min: 0.05, max: 0.6, step: 0.01 });
  });

  it("names the shape and formats probabilities", () => {
    expect(shapeLabel(false, 0)).toBe("Normal");
    expect(shapeLabel(false, 0.5)).toBe("Skewed right");
    expect(shapeLabel(true, -1)).toBe("Fat tails, skewed left");
    expect(shapeLabel(true, 0.01)).toBe("Fat tails");
    expect(percentText(0.02275)).toBe("2.3%");
    expect(percentText(0.0002)).toBe("<0.1%");
    expect(percentText(0.99999)).toBe(">99.9%");
    expect(percentText(0)).toBe("0%");
    expect(percentText(Number.NaN)).toBe("—");
  });
});

describe("DistributionChart", () => {
  it("shows its anatomy: heading, guide, the SPEC viewBox, the three sliders, live readouts and its source", () => {
    const { container } = render(<DistributionChart {...props} />);
    expect(screen.getByRole("heading", { name: "Annual stock returns" })).toBeInTheDocument();
    expect(screen.getByText("A 10% mean with a 20% standard deviation")).toBeInTheDocument();
    expect(screen.getByText("Shape: Normal")).toBeInTheDocument();
    const card = container.querySelector('[data-widget="DistributionChart"]');
    expect(card).toHaveAttribute("data-accent", "risk");
    expect(container.querySelector("[data-category]")).toHaveTextContent("Distribution");
    expect(container.querySelector("[data-how-to-read]")).toHaveTextContent(WIDGET_GUIDES.DistributionChart.howToRead);
    expect(container.querySelector("[data-experiment]")).toHaveTextContent(
      WIDGET_GUIDES.DistributionChart.experimentPrompt,
    );

    const svg = screen.getByRole("img", { name: /^Probability curve of outcomes \(normal\): mean 10%, median 10%/ });
    expect(svg).toHaveAttribute("viewBox", "0 0 680 260");
    expect(svg).toHaveClass("h-auto", "w-full");
    expect(svg).toHaveAccessibleName(/68\.3% of outcomes fall within one standard deviation of the mean; 2\.3% fall below -30% \(A crash year\)\.$/);

    for (const name of ["Mean", "Spread (σ)", "Skewness / Fat Tails"]) {
      expect(screen.getByRole("slider", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("slider", { name: "Skewness / Fat Tails" })).toHaveAttribute("aria-valuetext", "0, normal");

    expect(screen.getByTestId("distribution-mean")).toHaveTextContent("10%");
    expect(screen.getByTestId("distribution-median")).toHaveTextContent("10%");
    expect(screen.getByText("same as the mean")).toBeInTheDocument();
    expect(screen.getByTestId("distribution-sigma")).toHaveTextContent("20%");
    expect(screen.getByText("68.3% within ±1σ")).toBeInTheDocument();
    expect(screen.getByTestId("distribution-tail")).toHaveTextContent("2.3%");
    expect(screen.getByText("A crash year: an outcome below -30%")).toBeInTheDocument();
    expect(screen.getByTestId("distribution-mean").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByTestId("distribution-insight")).toHaveTextContent(
      "A normal curve: the mean and the median coincide, and 68.3% of outcomes fall within ±1σ of the mean.",
    );

    const legend = screen.getByRole("list", { name: "Chart legend" });
    expect(legend).toHaveTextContent("±1σ band: 68.3% of outcomes");
    expect(legend).toHaveTextContent("A crash year: below -30%");
    expect(screen.getByText("Illustrative figures, not taken from the excerpts.")).toBeInTheDocument();
    expect(screen.getByText("slide-7")).toBeInTheDocument();
  });

  it("shades the ±1σ band in emerald and the tail-risk zone in rose, with the mean and median marked", () => {
    const { container } = render(<DistributionChart {...props} />);
    // The axis spans the lesson's mean ± 4.5σ (−80 to 100) across x = 16 to 664.
    const band = container.querySelector('path[data-area="sigma-band"]');
    expect(band).toHaveAttribute("stroke", "var(--fin-cash-ink)");
    expect(container.querySelector('pattern[data-hatch="sigma-band"] rect')).toHaveAttribute("fill", "var(--fin-cash)");
    expect(band?.getAttribute("d")).toMatch(/^M268,224L268,[\d.]+L.*L412,[\d.]+L412,224Z$/);
    const tail = container.querySelector('path[data-area="tail-risk"]');
    expect(tail).toHaveAttribute("stroke", "var(--fin-risk-ink)");
    expect(container.querySelector('pattern[data-hatch="tail-risk"] rect')).toHaveAttribute("fill", "var(--fin-risk)");
    expect(tail?.getAttribute("d")).toMatch(/^M16,224L16,[\d.]+L.*L196,[\d.]+L196,224Z$/);
    expect(container.querySelector('line[data-marker="tail-threshold"]')).toHaveAttribute("x1", "196");
    expect(density(container)).toMatch(/^M16,[\d.]+(L[\d.]+,[\d.]+){324}$/);

    const mean = container.querySelector('line[data-marker="mean"]');
    const median = container.querySelector('line[data-marker="median"]');
    expect(mean).toHaveAttribute("stroke", "var(--fin-equity)");
    expect(median).toHaveAttribute("stroke", "var(--fin-debt)");
    expect(mean?.getAttribute("x1")).toBe("340");
    expect(median?.getAttribute("x1")).toBe("340");
    expect(container.querySelector('[data-label="mean"]')).toHaveTextContent("Mean 10%");
    expect(container.querySelector('[data-label="median"]')).toHaveTextContent("Median 10%");
    expect(container.querySelector('[data-label="tail"]')).toHaveTextContent("A crash year");
    // A normal curve needs no normal reference beside it.
    expect(container.querySelector('path[data-curve="normal-reference"]')).toBeNull();
  });

  it("outlines and hatches both shaded regions, each chart with patterns of its own", () => {
    const { container } = render(
      <>
        <DistributionChart {...props} />
        <DistributionChart {...props} />
      </>,
    );
    const ids = Array.from(container.querySelectorAll("pattern"), (pattern) => pattern.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(id).toMatch(/^dist-(sigma|tail)-[A-Za-z0-9_-]+$/);
    const charts = Array.from(container.querySelectorAll('svg[data-chart="distribution"]'));
    expect(charts).toHaveLength(2);
    for (const chart of charts) {
      for (const area of ["sigma-band", "tail-risk"]) {
        const path = chart.querySelector(`path[data-area="${area}"]`);
        // The region is filled by a pattern of its own chart, and outlined in the color of its hatch.
        const pattern = chart.querySelector(`pattern[data-hatch="${area}"]`);
        expect(path).toHaveAttribute("fill", `url(#${pattern?.id})`);
        expect(path).not.toHaveAttribute("fill-opacity");
        expect(Number(path?.getAttribute("stroke-width"))).toBeGreaterThanOrEqual(1.5);
        expect(pattern?.querySelector("line")?.getAttribute("stroke")).toBe(path?.getAttribute("stroke"));
      }
      // Both regions are drawn before the curve, so the curve stays on top of their hatch.
      const drawn = Array.from(chart.querySelectorAll("path:not(pattern path)"));
      const curve = drawn.findIndex((path) => path.getAttribute("stroke") === "var(--ink)");
      expect(curve).toBeGreaterThan(0);
      expect(drawn.findIndex((path) => path.getAttribute("data-area") === "tail-risk")).toBeLessThan(curve);
      expect(drawn.findIndex((path) => path.getAttribute("data-area") === "sigma-band")).toBeLessThan(curve);
    }
    // The hatches lean opposite ways, and the legend's swatches lean with them.
    expect(container.querySelector('pattern[data-hatch="sigma-band"]')).toHaveAttribute("patternTransform", "rotate(45)");
    expect(container.querySelector('pattern[data-hatch="tail-risk"]')).toHaveAttribute("patternTransform", "rotate(-45)");
    const swatches = Array.from(container.querySelectorAll('[data-swatch="fill"]'), (swatch) => swatch.getAttribute("style"));
    expect(swatches).toHaveLength(4);
    // Upright lines turned 45 degrees run "/", which a CSS gradient draws at 135 degrees; the tail's run the other way.
    expect(swatches[0]).toContain("repeating-linear-gradient(135deg, var(--fin-cash-ink)");
    expect(swatches[1]).toContain("repeating-linear-gradient(45deg, var(--fin-risk-ink)");
  });

  it.each([
    { preset: "normal", skewness: undefined, shape: "Normal", gap: "same as the mean", reference: false },
    { preset: "fat_tails", skewness: undefined, shape: "Fat tails", gap: "same as the mean", reference: true },
    { preset: "skewed_right", skewness: 1.5, shape: "Skewed right", gap: "below the mean", reference: true },
    { preset: "skewed_left", skewness: undefined, shape: "Skewed left", gap: "above the mean", reference: true },
  ] as const)("renders the $preset preset", ({ preset, skewness, shape, gap, reference }) => {
    const { container } = render(<DistributionChart {...props} preset={preset} skewness={skewness} />);
    expect(screen.getByText(`Shape: ${shape}`)).toBeInTheDocument();
    expect(screen.getByTestId("distribution-median").parentElement).toHaveTextContent(gap);
    expect(density(container)).toMatch(/^M16,[\d.]+(L[\d.]+,[\d.]+){324}$/);
    expect(container.querySelector('path[data-curve="normal-reference"]') !== null).toBe(reference);

    const lesson = lessonDistribution({ preset, mean: 10, stdDev: 20, skewness });
    const stats = distributionStats(distributionCurve(lesson), -30);
    expect(screen.getByTestId("distribution-median")).toHaveTextContent(`${formatNumber(stats.median, 1)}%`);
    expect(screen.getByTestId("distribution-tail")).toHaveTextContent(percentText(stats.tailProbability));
    if (preset === "fat_tails") {
      expect(screen.getByTestId("distribution-insight")).toHaveTextContent(
        `Fat tails: moves beyond ±3σ happen ${percentText(stats.beyondThreeSigma)} of the time, against 0.3% on a normal curve with the same σ.`,
      );
    }
  });

  it("draws a different curve for each preset", () => {
    const paths = (["normal", "fat_tails", "skewed_right", "skewed_left"] as const).map((preset) =>
      density(render(<DistributionChart {...props} preset={preset} />).container),
    );
    expect(new Set(paths).size).toBe(4);
  });

  it("moves the curve and the markers with the Mean slider", () => {
    const { container } = render(<DistributionChart {...props} />);
    const before = density(container);
    fireEvent.change(screen.getByRole("slider", { name: "Mean" }), { target: { value: "20" } });
    expect(density(container)).not.toBe(before);
    expect(screen.getByTestId("distribution-mean")).toHaveTextContent("20%");
    expect(screen.getByTestId("distribution-median")).toHaveTextContent("20%");
    expect(container.querySelector('line[data-marker="mean"]')).toHaveAttribute("x1", "376");
    // The tail-risk level stays at −30%, now 2.5σ below the mean.
    const tail = screen.getByTestId("distribution-tail");
    expect(tail).toHaveTextContent("0.6%");
    expect(tail.querySelector("[data-delta]")).toHaveAttribute("data-delta", "good");
    expect(tail).toHaveTextContent("−1.7 pts vs. lesson");
  });

  it("grows the rose tail zone and flattens the curve as the Spread (σ) slider widens", () => {
    const { container } = render(<DistributionChart {...props} />);
    const tailPath = () => container.querySelector('path[data-area="tail-risk"]')?.getAttribute("d");
    const tailTop = Math.min(...pathYs(tailPath()));
    const peak = Math.min(...pathYs(density(container)));
    fireEvent.change(screen.getByRole("slider", { name: "Spread (σ)" }), { target: { value: "40" } });
    expect(screen.getByTestId("distribution-sigma")).toHaveTextContent("40%");
    expect(screen.getByTestId("distribution-tail")).toHaveTextContent("15.9%");
    expect(screen.getByTestId("distribution-tail")).toHaveTextContent("+13.6 pts vs. lesson");
    expect(screen.getByTestId("distribution-tail").querySelector("[data-delta]")).toHaveAttribute("data-delta", "bad");
    expect(Math.min(...pathYs(tailPath()))).toBeLessThan(tailTop - 20);
    expect(Math.min(...pathYs(density(container)))).toBeGreaterThan(peak + 40);
  });

  it("bends the curve with the Skewness / Fat Tails slider, splitting the median from the mean", () => {
    const { container } = render(<DistributionChart {...props} />);
    const before = density(container);
    const slider = screen.getByRole("slider", { name: "Skewness / Fat Tails" });
    fireEvent.change(slider, { target: { value: "1" } });
    const median = distributionCurve({ ...NORMAL, skewness: 1 }).median;
    expect(density(container)).not.toBe(before);
    expect(slider).toHaveAttribute("aria-valuetext", "+1, skewed right");
    expect(screen.getByText("Shape: Skewed right")).toBeInTheDocument();
    expect(screen.getByTestId("distribution-mean")).toHaveTextContent("10%");
    expect(screen.getByTestId("distribution-median")).toHaveTextContent(pct(median));
    expect(screen.getByText(`${formatNumber(10 - median, 1)}% below the mean`)).toBeInTheDocument();
    const meanX = Number(container.querySelector('line[data-marker="mean"]')?.getAttribute("x1"));
    const medianX = Number(container.querySelector('line[data-marker="median"]')?.getAttribute("x1"));
    expect(medianX).toBeLessThan(meanX);
    expect(container.querySelector('path[data-curve="normal-reference"]')).not.toBeNull();
    expect(screen.getByTestId("distribution-insight")).toHaveTextContent(
      `The long right tail pulls the mean (10%) above the median (${pct(median)}).`,
    );

    fireEvent.change(slider, { target: { value: "-1" } });
    expect(screen.getByText("Shape: Skewed left")).toBeInTheDocument();
    expect(screen.getByText(`${formatNumber(10 - median, 1)}% above the mean`)).toBeInTheDocument();
  });

  it.each(["normal", "fat_tails"] as const)("stays finite at the smallest spread and at skewness ±2 (%s)", (preset) => {
    const { container } = render(<DistributionChart {...props} preset={preset} />);
    const spread = screen.getByRole("slider", { name: "Spread (σ)" });
    fireEvent.change(spread, { target: { value: spread.getAttribute("min") } });
    expect(screen.getByTestId("distribution-sigma")).toHaveTextContent("5%");
    for (const value of ["2", "-2"]) {
      fireEvent.change(screen.getByRole("slider", { name: "Skewness / Fat Tails" }), { target: { value } });
      expect(density(container)).toMatch(/^M16,[\d.]+(L[\d.]+,[\d.]+){324}$/);
      for (const area of ["sigma-band", "tail-risk"]) {
        expect(container.querySelector(`path[data-area="${area}"]`)?.getAttribute("d")).toMatch(/Z$/);
      }
      expect(container.querySelector("svg[data-chart]")?.getAttribute("aria-label")).not.toMatch(/NaN|Infinity|—/);
      for (const id of ["distribution-mean", "distribution-median", "distribution-sigma", "distribution-tail"]) {
        expect(screen.getByTestId(id).textContent).not.toMatch(/NaN|Infinity|—/);
      }
    }
  });

  it("works from the keyboard: focusable native sliders and a reset button", () => {
    render(<DistributionChart {...props} />);
    for (const slider of screen.getAllByRole("slider")) {
      slider.focus();
      expect(slider).toHaveFocus();
    }
    const mean = screen.getByRole("slider", { name: "Mean" });
    expect(mean).toHaveAttribute("min", "-30");
    expect(mean).toHaveAttribute("max", "50");
    expect(mean).toHaveAttribute("step", "1");
    mean.focus();
    // An arrow key on a focused range input changes its value.
    fireEvent.change(mean, { target: { value: "11" } });
    expect(mean).toHaveValue("11");
    expect(mean).toHaveAttribute("aria-valuetext", "11%");
    expect(screen.getByTestId("distribution-mean")).toHaveTextContent("11%");

    const reset = screen.getByRole("button", { name: "Reset to lesson values" });
    expect(reset).toBeEnabled();
    reset.focus();
    expect(reset).toHaveFocus();
    // Enter or Space on a focused native button clicks it.
    fireEvent.click(reset);
    expect(mean).toHaveValue("10");
    expect(reset).toBeDisabled();
  });

  it("has no report and no share bar before the learner moves anything", () => {
    const onAction = vi.fn();
    const { container } = inLesson(<DistributionChart {...props} onAction={onAction} />);
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Reset to lesson values" })).toBeDisabled();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("describes a move outside a lesson without a share button, and clears it on reset", () => {
    const { container } = render(<DistributionChart {...props} />);
    fireEvent.change(screen.getByRole("slider", { name: "Spread (σ)" }), { target: { value: "30" } });
    expect(container.querySelector("[data-interaction-bar]")).toHaveAttribute("data-interaction-bar", "slider_change");
    expect(container.querySelector("[data-interaction-summary]")).toHaveTextContent(
      "You set the mean to 10%, the spread (σ) to 30% and the skewness to 0 (normal) → the median is 10%, same as the mean; the tail-risk zone (A crash year: below -30%) now holds 9.1% of outcomes, up from 2.3%.",
    );
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset to lesson values" }));
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
  });

  it("shares the slider move with the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<DistributionChart {...props} preset="fat_tails" skewness={0.5} onAction={onAction} />);
    fireEvent.change(screen.getByRole("slider", { name: "Spread (σ)" }), { target: { value: "30" } });
    fireEvent.change(screen.getByRole("slider", { name: "Skewness / Fat Tails" }), { target: { value: "-0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));

    const context = sentReport(onAction);
    expect(context.inputs).toEqual({ mean: 10, stdDev: 30, skewness: -0.5, preset: "fat_tails", tailThreshold: -30 });
    const live = distributionStats(distributionCurve({ mean: 10, stdDev: 30, fatTails: true, skewness: -0.5 }), -30);
    const lesson = distributionStats(distributionCurve({ ...NORMAL, fatTails: true, skewness: 0.5 }), -30);
    expect(context.outputs).toMatchObject({ mean: 10, stdDev: 30 });
    expect(context.outputs.median).toBeCloseTo(live.median, 3);
    expect(context.outputs.tailProbabilityPct).toBeCloseTo(live.tailProbability * 100, 1);
    expect(context.outputs.withinOneSigmaPct).toBeCloseTo(live.withinOneSigma * 100, 1);
    expect(context.baselineOutputs).toMatchObject({ mean: 10, stdDev: 20 });
    expect(context.baselineOutputs.tailProbabilityPct).toBeCloseTo(lesson.tailProbability * 100, 1);
    expect(context.summary).toBe(
      `You set the mean to 10%, the spread (σ) to 30% and the skewness to −0.5 (fat tails, skewed left) → the median is ${pct(
        live.median,
      )}, ${formatNumber(live.median - 10, 1)}% above the mean; the tail-risk zone (A crash year: below -30%) now holds ${percentText(
        live.tailProbability,
      )} of outcomes, up from ${percentText(lesson.tailProbability)}.`,
    );

    expect(screen.getByRole("button", { name: "Sent to tutor" })).toBeDisabled();
    // A new move can be shared again.
    fireEvent.change(screen.getByRole("slider", { name: "Mean" }), { target: { value: "12" } });
    expect(screen.getByRole("button", { name: "Share with Tutor" })).toBeEnabled();
  });

  it("starts over when the lesson sends a new curve", () => {
    const { container, rerender } = render(<DistributionChart {...props} />);
    fireEvent.change(screen.getByRole("slider", { name: "Mean" }), { target: { value: "20" } });
    rerender(<DistributionChart {...props} mean={5} />);
    expect(screen.getByRole("slider", { name: "Mean" })).toHaveValue("5");
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
  });

  it("never throws on odd inputs", () => {
    const odd = {
      ...props,
      preset: "lognormal" as DistributionPreset,
      mean: Number.NaN,
      stdDev: -5,
      skewness: 9,
      unit: "   ",
      subtitle: undefined,
      highlightLabel: "x".repeat(400),
      assumptionsNote: "  ",
      sourceChunkId: "",
    };
    const { container } = render(<DistributionChart {...odd} />);
    expect(screen.getByText("Shape: Normal")).toBeInTheDocument();
    expect(screen.getByTestId("distribution-mean")).toHaveTextContent("0");
    expect(screen.getByTestId("distribution-sigma")).toHaveTextContent("1");
    expect(density(container)).toMatch(/^M16,[\d.]+(L[\d.]+,[\d.]+){324}$/);
    expect(container.querySelector('[data-label="tail"]')?.textContent).toMatch(/^x{23}…below -2$/);
    expect(screen.queryByText("Assumptions")).toBeNull();
    expect(screen.queryByText("Sources")).toBeNull();
    // The over-long highlight label is cut to 60 characters wherever it shows, so the report stays in bounds.
    expect(screen.getByText(`${"x".repeat(59)}…: an outcome below -2`)).toBeInTheDocument();
    const onAction = vi.fn();
    const lesson = inLesson(<DistributionChart {...odd} onAction={onAction} />);
    fireEvent.change(lesson.getAllByRole("slider", { name: "Mean" })[1], { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    expect(sentReport(onAction).summary).toContain(`zone (${"x".repeat(59)}…: below -2) now holds 0.1% of outcomes`);

    for (const extreme of [
      { mean: 1e9, stdDev: 1e-9 },
      { mean: 1e300, stdDev: 1e300 },
      { mean: -0.0004, stdDev: 0.0001 },
    ]) {
      const view = render(<DistributionChart {...props} preset="skewed_left" {...extreme} />);
      expect(density(view.container)).toMatch(/^M16,[\d.]+(L[\d.]+,[\d.]+){324}$/);
      expect(view.container.textContent).not.toMatch(/NaN|Infinity/);
      view.unmount();
    }
  });
});
