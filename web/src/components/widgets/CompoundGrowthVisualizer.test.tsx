import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi, type Mock } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import {
  REPORT_SUMMARY_MAX_CHARS,
  WidgetInteractionEventSchema,
  type CompoundGrowthVisualizerProps,
  type GrowthMode,
} from "@/lib/a2ui/schemas";
import {
  amountSliderRange,
  CompoundGrowthVisualizer,
  doublingTime,
  formatMoney,
  futureValue,
  growthBars,
  growthMultiple,
  growthOutputs,
  normalizeGrowthInputs,
  presentValue,
  yearTicks,
} from "./CompoundGrowthVisualizer";
import { WIDGET_GUIDES } from "./guides";

const props: CompoundGrowthVisualizerProps = {
  title: "$100 compounding at 8%",
  subtitle: "Twenty years of growth",
  mode: "future_value",
  principal: 100,
  annualRatePct: 8,
  years: 20,
  currency: "$",
  assumptionsNote: "Illustrative figures, not taken from the excerpts.",
  sourceChunkId: "slide-7",
};

const GUIDE = WIDGET_GUIDES.CompoundGrowthVisualizer;
const LESSON = { lessonId: "fin-03-time-value-of-money", stepId: "fin-03-s1" };

function inLesson(ui: ReactElement) {
  return render(<LessonWidgetProvider value={LESSON}>{ui}</LessonWidgetProvider>);
}

/** The chart's year groups, year 0 first. */
function yearGroups(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll('svg[data-chart="compound-growth"] [data-year]'));
}

/** The drawn height of one segment of a year's bar (0 when the segment is not drawn). */
function segment(group: Element, part: string): number {
  return Number(group.querySelector(`rect[data-bar="${part}"]`)?.getAttribute("height") ?? 0);
}

const slider = (name: string) => screen.getByRole("slider", { name });
const move = (name: string, value: string) => fireEvent.change(slider(name), { target: { value } });
const badge = (id: "growth-value" | "growth-multiple" | "growth-doubling") => screen.getByTestId(id);

type SentContext = {
  summary: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  baselineOutputs?: Record<string, unknown>;
};

/** The one report_widget_interaction context `onAction` received, checked against the course event schema. */
function sentContext(onAction: Mock): SentContext {
  const calls = onAction.mock.calls.filter(([name]) => name === "report_widget_interaction");
  expect(calls).toHaveLength(1);
  const context = calls[0][1] as Record<string, unknown> & SentContext;
  expect(Object.keys(context).sort()).toEqual(
    ["baselineOutputs", "inputs", "interactionType", "lessonId", "outputs", "stepId", "summary", "widget"].sort(),
  );
  expect(context.lessonId).toBe(LESSON.lessonId);
  expect(context.stepId).toBe(LESSON.stepId);
  expect(context.widget).toBe("CompoundGrowthVisualizer");
  expect(context.interactionType).toBe("slider_change");
  expect(context.summary.trim()).not.toBe("");
  expect(context.summary.length).toBeLessThanOrEqual(REPORT_SUMMARY_MAX_CHARS);
  WidgetInteractionEventSchema.parse({
    widget_name: context.widget,
    interaction_type: context.interactionType,
    summary: context.summary,
    inputs: context.inputs,
    outputs: context.outputs,
    baseline_outputs: context.baselineOutputs ?? {},
  });
  return context;
}

describe("CompoundGrowthVisualizer money math", () => {
  it("compounds a future value as P × (1 + r)^n", () => {
    expect(futureValue(100, 8, 20)).toBeCloseTo(466.0957, 4);
    expect(futureValue(100, 8, 0)).toBe(100);
    expect(futureValue(250, 0, 30)).toBe(250);
  });

  it("discounts a present value as P ÷ (1 + r)^n", () => {
    expect(presentValue(100, 8, 20)).toBeCloseTo(21.4548, 4);
    expect(presentValue(100, 0, 15)).toBe(100);
    expect(presentValue(futureValue(100, 6, 12), 6, 12)).toBeCloseTo(100, 9);
  });

  it("measures the growth multiple and the Rule-of-72 doubling time", () => {
    expect(growthMultiple(8, 20)).toBeCloseTo(4.660957, 6);
    expect(growthMultiple(0, 40)).toBe(1);
    expect(doublingTime(8)).toBe(9);
    expect(doublingTime(6)).toBe(12);
    expect(doublingTime(0)).toBeNull();
  });

  it("splits each year's bar into principal and growth, or value today and erosion", () => {
    const grow = growthBars(normalizeGrowthInputs(props));
    expect(grow).toHaveLength(21);
    expect(grow[0]).toEqual({ year: 0, base: 100, top: 0, compare: null });
    expect(grow[20].top).toBeCloseTo(366.0957, 4);

    const discount = growthBars(normalizeGrowthInputs({ ...props, mode: "present_value" }));
    expect(discount[20].base).toBeCloseTo(21.4548, 4);
    for (const bar of discount) expect(bar.base + bar.top).toBeCloseTo(100, 9);

    const compare = growthBars(normalizeGrowthInputs({ ...props, mode: "compare_rates", compareRatePct: 5 }));
    expect(compare[20].compare).toBeCloseTo(265.3298, 4);
  });

  it("formats money to the cent with a symbol, a code or nothing", () => {
    expect(formatMoney(1234.567, "$")).toBe("$1,234.57");
    expect(formatMoney(466.0957, "$")).toBe("$466.10");
    expect(formatMoney(100, "$")).toBe("$100");
    expect(formatMoney(99.999, "$")).toBe("$100");
    expect(formatMoney(1234.5, "€")).toBe("€1,234.50");
    expect(formatMoney(1234.5, "USD")).toBe("1,234.50 USD");
    expect(formatMoney(1234.5, "")).toBe("1,234.50");
  });

  it("labels every 1, 2 or 5 years under the bars and always the last", () => {
    expect(yearTicks(1)).toEqual([0, 1]);
    expect(yearTicks(5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(yearTicks(20)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(yearTicks(21)).toEqual([0, 5, 10, 15, 21]);
    expect(yearTicks(40)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40]);
  });

  it("sizes the amount slider around the principal", () => {
    expect(amountSliderRange(100)).toEqual({ min: 10, max: 1000, step: 10 });
    expect(amountSliderRange(999)).toEqual({ min: 10, max: 2000, step: 10 });
  });

  it("keeps the lesson's values inside the SPEC ranges", () => {
    const base = { mode: "future_value" as GrowthMode, principal: 100, annualRatePct: 8, years: 20 };
    expect(normalizeGrowthInputs({ ...base, years: 9.6 }).years).toBe(10);
    expect(normalizeGrowthInputs({ ...base, years: 0.2 }).years).toBe(1);
    expect(normalizeGrowthInputs({ ...base, years: 400 }).years).toBe(40);
    expect(normalizeGrowthInputs({ ...base, annualRatePct: -3 }).ratePct).toBe(0);
    expect(normalizeGrowthInputs({ ...base, annualRatePct: 55 }).ratePct).toBe(40);
    for (const principal of [0, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(normalizeGrowthInputs({ ...base, principal }).principal).toBe(100);
    }
    // A second rate only counts in compare_rates; without a usable one that mode falls back to plain growth.
    expect(normalizeGrowthInputs({ ...base, compareRatePct: 5 }).compareRatePct).toBeNull();
    expect(normalizeGrowthInputs({ ...base, mode: "compare_rates", compareRatePct: 99 })).toMatchObject({
      mode: "compare_rates",
      compareRatePct: 40,
    });
    for (const compareRatePct of [undefined, Number.NaN]) {
      expect(normalizeGrowthInputs({ ...base, mode: "compare_rates", compareRatePct })).toMatchObject({
        mode: "future_value",
        compareRatePct: null,
      });
    }
    expect(normalizeGrowthInputs({ ...base, mode: "sideways" as unknown as GrowthMode }).mode).toBe("future_value");
  });
});

describe("CompoundGrowthVisualizer", () => {
  it("renders the anatomy: heading, guide, sliders, badges, the SPEC viewBox, legend and source", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} />);
    const card = container.querySelector('[data-widget="CompoundGrowthVisualizer"]');
    expect(card).toHaveAttribute("data-accent", GUIDE.accent);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText(/Twenty years of growth/)).toBeInTheDocument();
    expect(screen.getByText(/Future value/)).toBeInTheDocument();
    expect(container.querySelector("[data-category]")).toBeNull();
    const helpBtn = screen.getByRole("button", { name: "How to read this visual" });
    fireEvent.click(helpBtn);
    expect(container.querySelector("[data-how-to-read]")).toHaveTextContent(GUIDE.howToRead);
    expect(container.querySelector("[data-experiment]")).toHaveTextContent(GUIDE.experimentPrompt);

    const chart = screen.getByRole("img", { name: /\$100 compounding at 8% a year for 20 years/ });
    expect(chart.tagName.toLowerCase()).toBe("svg");
    expect(chart).toHaveAttribute("viewBox", "0 0 680 260");
    expect(chart).toHaveClass("h-auto", "w-full");

    expect(slider("Starting Amount")).toHaveAttribute("aria-valuetext", "$100");
    expect(slider("Annual Rate (%)")).toHaveAttribute("aria-valuetext", "8%");
    expect(slider("Years")).toHaveAttribute("aria-valuetext", "20 years");
    for (const label of ["Ending Value", "Total Growth Multiple", "Doubling Time (~72 / r)"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(badge("growth-value").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");

    const legend = screen.getByRole("list", { name: "Chart legend" });
    expect(legend).toHaveTextContent("Original principal");
    expect(legend).toHaveTextContent("Compounded growth");
    expect(screen.getByText(props.assumptionsNote ?? "")).toBeInTheDocument();
    expect(screen.queryByText("slide-7")).toBeNull();
  });

  it("future_value: stacks the principal under the compounded growth, year by year", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} />);
    const groups = yearGroups(container);
    expect(groups.map((group) => group.getAttribute("data-year"))).toEqual(
      Array.from({ length: 21 }, (_, year) => String(year)),
    );
    expect(container.querySelectorAll('rect[data-bar="principal"]')).toHaveLength(21);
    // Year 0 has nothing compounded yet.
    expect(container.querySelectorAll('rect[data-bar="growth"]')).toHaveLength(20);
    expect(container.querySelector('rect[data-bar="principal"]')).toHaveAttribute("fill", "var(--fin-equity)");
    expect(container.querySelector('rect[data-bar="growth"]')).toHaveAttribute("fill", "var(--fin-cash)");
    expect(segment(groups[20], "principal")).toBeCloseTo(segment(groups[0], "principal"), 6);
    expect(segment(groups[20], "growth") / segment(groups[20], "principal")).toBeCloseTo(growthMultiple(8, 20) - 1, 6);
    expect(segment(groups[20], "growth")).toBeGreaterThan(segment(groups[10], "growth") * 3);

    expect(badge("growth-value")).toHaveTextContent("$466.10");
    expect(screen.getByTestId("growth-value-caption")).toHaveTextContent("$100 start + $366.10 growth");
    expect(badge("growth-multiple")).toHaveTextContent("4.66×");
    expect(badge("growth-doubling")).toHaveTextContent("≈ 9 years");
    expect(screen.getByTestId("growth-doubling-caption")).toHaveTextContent("Rule of 72: 72 ÷ 8");
    expect(screen.getByTestId("growth-formula")).toHaveTextContent("Ending value = $100 × (1 + 8%)^20 = $466.10");
    expect(Array.from(container.querySelectorAll("[data-tick]")).map((tick) => tick.textContent)).toEqual([
      "$0",
      "$200",
      "$400",
      "$600",
    ]);
  });

  it("present_value: splits the future amount into its value today and the discount erosion", () => {
    const { container } = render(
      <CompoundGrowthVisualizer {...props} mode="present_value" title="What $100 in 20 years is worth today" />,
    );
    expect(slider("Future Amount")).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Starting Amount" })).toBeNull();
    expect(screen.getByText("Present Value")).toBeInTheDocument();
    expect(badge("growth-value")).toHaveTextContent("$21.45");
    expect(screen.getByTestId("growth-value-caption")).toHaveTextContent("$100 in 20 years − $78.55 erosion");
    expect(badge("growth-multiple")).toHaveTextContent("4.66×");
    expect(screen.getByTestId("growth-formula")).toHaveTextContent("Present value = $100 ÷ (1 + 8%)^20 = $21.45");

    const groups = yearGroups(container);
    expect(groups).toHaveLength(21);
    expect(container.querySelector('rect[data-bar="present-value"]')).toHaveAttribute("fill", "var(--fin-equity)");
    expect(container.querySelector('rect[data-bar="erosion"]')).toHaveAttribute("fill", "var(--fin-debt)");
    // Every bar is the same $100; the part still worth something today shrinks the later the money arrives.
    const total = (group: Element) => segment(group, "present-value") + segment(group, "erosion");
    expect(total(groups[20])).toBeCloseTo(total(groups[0]), 6);
    expect(segment(groups[20], "present-value")).toBeLessThan(segment(groups[5], "present-value"));
    expect(segment(groups[20], "erosion")).toBeGreaterThan(segment(groups[5], "erosion"));

    const legend = screen.getByRole("list", { name: "Chart legend" });
    expect(legend).toHaveTextContent("Value today");
    expect(legend).toHaveTextContent("Discount erosion");
    expect(screen.getByRole("img", { name: /it is worth \$21\.45 today; discounting erodes \$78\.55/ })).toBeInTheDocument();
  });

  it("compare_rates: draws the second rate as a dashed line and compares every badge", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} mode="compare_rates" compareRatePct={5} />);
    expect(screen.getByText(/Comparing two rates/)).toBeInTheDocument();
    const line = container.querySelector('path[data-line="compare"]');
    expect(line).toHaveAttribute("stroke", "var(--fin-growth)");
    expect(line).toHaveAttribute("stroke-dasharray", "6 4");
    expect(line?.getAttribute("d")).toMatch(/^M/);
    expect(badge("growth-value")).toHaveTextContent("$466.10");
    expect(screen.getByTestId("growth-value-caption")).toHaveTextContent("vs. $265.33 at 5%");
    expect(screen.getByTestId("growth-multiple-caption")).toHaveTextContent("vs. 2.65× at 5%");
    expect(screen.getByTestId("growth-doubling-caption")).toHaveTextContent("at 5%: ≈ 14.4 years");
    expect(screen.getByTestId("growth-formula")).toHaveTextContent("at 5%: $100 × (1 + 5%)^20 = $265.33");
    expect(screen.getByRole("list", { name: "Chart legend" })).toHaveTextContent("Same money at 5%");
    expect(screen.getByRole("img", { name: /At 5% the same money would grow to \$265\.33/ })).toBeInTheDocument();
  });

  it("compare_rates without a second rate falls back to plain compounding", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} mode="compare_rates" />);
    expect(container.querySelector('path[data-line="compare"]')).toBeNull();
    expect(screen.getByText(/Future value/)).toBeInTheDocument();
    expect(badge("growth-value")).toHaveTextContent("$466.10");
    expect(screen.getByTestId("growth-value-caption")).not.toHaveTextContent("vs.");
  });

  it("recomputes the bars and every badge live as each slider moves", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} />);
    const lastBar = () => {
      const groups = yearGroups(container);
      return groups[groups.length - 1];
    };

    // Two points more: growth outruns the principal and the doubling time shrinks.
    move("Annual Rate (%)", "10");
    expect(badge("growth-value")).toHaveTextContent("$672.75");
    expect(badge("growth-value").querySelector("[data-delta]")).toHaveAttribute("data-delta", "good");
    expect(badge("growth-doubling")).toHaveTextContent("≈ 7.2 years");
    expect(segment(lastBar(), "growth") / segment(lastBar(), "principal")).toBeCloseTo(growthMultiple(10, 20) - 1, 6);

    move("Annual Rate (%)", "12");
    expect(badge("growth-value")).toHaveTextContent("$964.63");
    expect(badge("growth-multiple")).toHaveTextContent("9.65×");
    expect(badge("growth-doubling")).toHaveTextContent("≈ 6 years");

    // Doubling the start doubles the end but not the multiple; the value axis rescales.
    const ticksBefore = Array.from(container.querySelectorAll("[data-tick]")).map((tick) => tick.textContent);
    move("Starting Amount", "200");
    expect(badge("growth-value")).toHaveTextContent(formatMoney(futureValue(200, 12, 20), "$"));
    expect(badge("growth-multiple")).toHaveTextContent("9.65×");
    expect(Array.from(container.querySelectorAll("[data-tick]")).map((tick) => tick.textContent)).not.toEqual(
      ticksBefore,
    );
    expect(screen.getByRole("img", { name: /\$200 compounding at 12% a year for 20 years/ })).toBeInTheDocument();

    move("Years", "10");
    expect(yearGroups(container)).toHaveLength(11);
    expect(badge("growth-value")).toHaveTextContent(formatMoney(futureValue(200, 12, 10), "$"));
    expect(screen.getByTestId("growth-formula")).toHaveTextContent("$200 × (1 + 12%)^10");

    move("Annual Rate (%)", "0");
    expect(container.querySelectorAll('rect[data-bar="growth"]')).toHaveLength(0);
    expect(badge("growth-value")).toHaveTextContent("$200");
    expect(badge("growth-doubling")).toHaveTextContent("—");
  });

  it("rounds a fractional years prop to whole years", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} years={9.6} />);
    expect(yearGroups(container)).toHaveLength(11);
    expect(slider("Years")).toHaveValue("10");
    expect(badge("growth-value")).toHaveTextContent("$215.89");
    expect(screen.getByTestId("growth-formula")).toHaveTextContent("(1 + 8%)^10 = $215.89");
  });

  it("handles a 0% rate over a single year: no growth and no doubling (a dash, not Infinity)", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} annualRatePct={0} years={1} />);
    expect(yearGroups(container)).toHaveLength(2);
    expect(container.querySelectorAll('rect[data-bar="growth"]')).toHaveLength(0);
    expect(badge("growth-value")).toHaveTextContent("$100");
    expect(badge("growth-multiple")).toHaveTextContent("1×");
    expect(badge("growth-doubling")).toHaveTextContent("—");
    expect(screen.getByTestId("growth-doubling-caption")).toHaveTextContent("never doubles");
    expect(container.innerHTML).not.toMatch(/Infinity|NaN/);
  });

  it("works from the keyboard: native, focusable range inputs and a reset button", () => {
    render(<CompoundGrowthVisualizer {...props} />);
    for (const name of ["Starting Amount", "Annual Rate (%)", "Years"]) {
      const control = slider(name);
      expect(control).toHaveAttribute("type", "range");
      control.focus();
      expect(control).toHaveFocus();
    }
    const rate = slider("Annual Rate (%)");
    rate.focus();
    fireEvent.change(rate, { target: { value: "10.5" } });
    expect(rate).toHaveFocus();
    expect(rate).toHaveAttribute("aria-valuetext", "10.5%");
    expect(badge("growth-value")).toHaveTextContent(formatMoney(futureValue(100, 10.5, 20), "$"));

    const reset = screen.getByRole("button", { name: "Reset to lesson values" });
    expect(reset).toBeEnabled();
    reset.focus();
    expect(reset).toHaveFocus();
    fireEvent.click(reset);
    expect(rate).toHaveAttribute("aria-valuetext", "8%");
    expect(badge("growth-value")).toHaveTextContent("$466.10");
    expect(reset).toBeDisabled();
  });

  it("shows no report and no share bar before any interaction", () => {
    const onAction = vi.fn();
    const { container } = inLesson(<CompoundGrowthVisualizer {...props} onAction={onAction} />);
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Reset to lesson values" })).toBeDisabled();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("shows the move without a share button in chat, and resets", () => {
    const { container } = render(<CompoundGrowthVisualizer {...props} />);
    move("Years", "30");
    expect(container.querySelector("[data-interaction-summary]")).toHaveTextContent(
      /You set \$100 at 8% for 30 years → the ending value rose to \$1,006\.27/,
    );
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset to lesson values" }));
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(yearGroups(container)).toHaveLength(21);
  });

  it("shares the slider move with the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<CompoundGrowthVisualizer {...props} onAction={onAction} />);
    move("Annual Rate (%)", "12");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));

    const context = sentContext(onAction);
    expect(context.inputs).toEqual({ mode: "future_value", principal: 100, annualRatePct: 12, years: 20 });
    expect(context.outputs).toEqual({
      endingValue: 964.63,
      compoundedGrowth: 864.63,
      growthMultiple: 9.6463,
      doublingTimeYears: 6,
    });
    expect(context.baselineOutputs).toEqual({
      endingValue: 466.1,
      compoundedGrowth: 366.1,
      growthMultiple: 4.661,
      doublingTimeYears: 9,
    });
    expect(context.summary).toBe(
      "You set $100 at 12% for 20 years → the ending value rose to $964.63 (+107% vs. the lesson's $466.10); " +
        "it grows 9.65× and doubles about every 6 years.",
    );
    expect(screen.getByRole("button", { name: "Sent to tutor" })).toBeDisabled();
    // A new move can be shared again.
    move("Years", "25");
    expect(screen.getByRole("button", { name: "Share with Tutor" })).toBeEnabled();
  });

  it("reports present-value and two-rate moves in their own terms", () => {
    const presentAction = vi.fn();
    const { unmount } = inLesson(
      <CompoundGrowthVisualizer {...props} mode="present_value" onAction={presentAction} />,
    );
    move("Years", "30");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const present = sentContext(presentAction);
    expect(present.inputs).toEqual({ mode: "present_value", principal: 100, annualRatePct: 8, years: 30 });
    expect(present.outputs.presentValue).toBeCloseTo(presentValue(100, 8, 30), 2);
    expect(present.outputs.discountErosion).toBeCloseTo(100 - presentValue(100, 8, 30), 2);
    expect(present.outputs).not.toHaveProperty("endingValue");
    expect(present.summary).toMatch(/^You set \$100 arriving in 30 years at 8% → its present value fell to \$9\.94/);
    unmount();

    const compareAction = vi.fn();
    inLesson(<CompoundGrowthVisualizer {...props} mode="compare_rates" compareRatePct={5} onAction={compareAction} />);
    move("Starting Amount", "300");
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    const compare = sentContext(compareAction);
    expect(compare.inputs).toEqual({
      mode: "compare_rates",
      principal: 300,
      annualRatePct: 8,
      years: 20,
      compareRatePct: 5,
    });
    const expected = growthOutputs(
      normalizeGrowthInputs({ ...props, mode: "compare_rates", compareRatePct: 5, principal: 300 }),
    );
    expect(compare.outputs.compareEndingValue).toBeCloseTo(expected.compareValue ?? 0, 2);
    expect(compare.outputs.compareDoublingTimeYears).toBe(14.4);
    expect(compare.summary).toContain(`, vs. ${formatMoney(expected.compareValue ?? 0, "$")} at 5%`);
  });

  it("never crashes on odd inputs: it clamps the numbers and drops what does not fit", () => {
    const { container } = render(
      <CompoundGrowthVisualizer
        {...props}
        mode="compare_rates"
        principal={Number.NaN}
        annualRatePct={99}
        years={-3}
        compareRatePct={Number.POSITIVE_INFINITY}
        currency=""
        assumptionsNote="   "
        sourceChunkId=""
      />,
    );
    // 100 at 40% (the cap) for 1 year (the floor), with no second rate, no currency, note or source.
    expect(yearGroups(container)).toHaveLength(2);
    expect(badge("growth-value")).toHaveTextContent("140");
    expect(badge("growth-value")).not.toHaveTextContent("$");
    expect(badge("growth-doubling")).toHaveTextContent("≈ 1.8 years");
    expect(container.querySelector('path[data-line="compare"]')).toBeNull();
    expect(screen.queryByText("Assumptions")).toBeNull();
    expect(screen.queryByText("Sources")).toBeNull();
    expect(container.innerHTML).not.toMatch(/Infinity|NaN/);
  });
});
