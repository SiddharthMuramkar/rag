import { useId, useState } from "react";
import { RotateCcw } from "lucide-react";
import { GROWTH_MODES, type CompoundGrowthVisualizerProps, type GrowthMode } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartScroller, ChartSlider, linearScale, niceTicks, relativeChange, smoothPath } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  buttonClass,
  cn,
  DeltaBadge,
  finColor,
  MetricTile,
  sectionLabelClass,
  signedNumber,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = CompoundGrowthVisualizerProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.CompoundGrowthVisualizer;

// Drawing geometry (SVG user units, the SPEC 8.3 viewBox). The chart never renders narrower than MIN_WIDTH CSS
// pixels, so its LABEL_SIZE text stays at 10px or more; a narrower pane scrolls it sideways.
const WIDTH = 680;
const HEIGHT = 260;
const GUTTER = 64; // y-axis labels (fits compact trillion labels like $700.5T)
const RIGHT = 12;
const TOP = 14;
const BOTTOM = 28; // year labels
const MIN_WIDTH = 560;
const LABEL_SIZE = 12.5;

// The SPEC 8.3 ranges: an annual rate of 0 to 40% over 1 to 40 whole years.
const MIN_RATE = 0;
const MAX_RATE = 40;
const MIN_YEARS = 1;
const MAX_YEARS = 40;
const RATE_STEP = 0.25;
/** Stands in for a principal that is not a positive number. */
const DEFAULT_PRINCIPAL = 100;
/** Keeps every value printable: a principal above a trillion is capped there. */
const MAX_PRINCIPAL = 1e12;

/** The colors of the chart (SPEC 8.3): principal indigo, growth emerald, discount erosion amber, the second rate violet. */
export const GROWTH_ACCENT = {
  principal: "equity",
  compounded: "cash",
  erosion: "debt",
  compare: "growth",
} as const satisfies Record<string, FinAccent>;

const MODE_LABEL: Record<GrowthMode, string> = {
  future_value: "Future value",
  present_value: "Present value",
  compare_rates: "Comparing two rates",
};

// ---------------------------------------------------------------------------
// Money math (annual compounding)
// ---------------------------------------------------------------------------

/** How many times money multiplies over `years` at `ratePct` a year: (1 + r)^n. */
export function growthMultiple(ratePct: number, years: number): number {
  return Math.pow(1 + ratePct / 100, years);
}

/** What `principal` grows to after `years` at `ratePct` a year: P × (1 + r)^n. */
export function futureValue(principal: number, ratePct: number, years: number): number {
  return principal * growthMultiple(ratePct, years);
}

/** What `amount` received in `years` is worth today at `ratePct` a year: P ÷ (1 + r)^n. */
export function presentValue(amount: number, ratePct: number, years: number): number {
  return amount / growthMultiple(ratePct, years);
}

/** The Rule of 72: money doubles in about 72 ÷ r years. Null at 0%, where it never doubles. */
export function doublingTime(ratePct: number): number | null {
  return ratePct > 0 ? 72 / ratePct : null;
}

const CENTS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * "$1,234.50" for a one-character currency symbol, "1,234.50 USD" for a code, "1,234.50" without one. Amounts are
 * shown to the cent, and whole amounts without cents ("$100").
 */
export function formatMoney(value: number, currency: string): string {
  const number = Math.round(value * 100) % 100 === 0 ? formatNumber(value, 0) : CENTS.format(value);
  if (!currency) return number;
  return [...currency].length === 1 ? `${currency}${number}` : `${number} ${currency}`;
}

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** A short y-axis label such as "$1.5K"; a currency code is left to the badges, so long labels never overflow. */
function axisMoney(value: number, currency: string): string {
  const number = COMPACT.format(value);
  return [...currency].length === 1 ? `${currency}${number}` : number;
}

const pct = (value: number) => `${formatNumber(value)}%`;
const yearsText = (years: number) => `${years} ${years === 1 ? "year" : "years"}`;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

// ---------------------------------------------------------------------------
// Inputs, outputs and bars
// ---------------------------------------------------------------------------

export type GrowthInputs = {
  mode: GrowthMode;
  /** The starting amount, or in present_value mode the amount received at the end. */
  principal: number;
  ratePct: number;
  years: number;
  /** The second rate of compare_rates; null in the other modes. */
  compareRatePct: number | null;
};

/**
 * The lesson's values inside the SPEC 8.3 ranges, never throwing: a positive principal (100 when it is not one),
 * a rate of 0 to 40%, whole years from 1 to 40. compare_rates without a usable second rate falls back to
 * future_value, and the other modes drop a second rate.
 */
export function normalizeGrowthInputs(props: {
  mode: GrowthMode;
  principal: number;
  annualRatePct: number;
  years: number;
  compareRatePct?: number;
}): GrowthInputs {
  const principal =
    Number.isFinite(props.principal) && props.principal > 0
      ? Math.min(props.principal, MAX_PRINCIPAL)
      : DEFAULT_PRINCIPAL;
  const ratePct = Number.isFinite(props.annualRatePct) ? clamp(props.annualRatePct, MIN_RATE, MAX_RATE) : MIN_RATE;
  const years = Number.isFinite(props.years) ? clamp(Math.round(props.years), MIN_YEARS, MAX_YEARS) : MIN_YEARS;
  const mode = GROWTH_MODES.includes(props.mode) ? props.mode : "future_value";
  const second = props.compareRatePct;
  if (mode === "compare_rates") {
    return typeof second === "number" && Number.isFinite(second)
      ? { mode, principal, ratePct, years, compareRatePct: clamp(second, MIN_RATE, MAX_RATE) }
      : { mode: "future_value", principal, ratePct, years, compareRatePct: null };
  }
  return { mode, principal, ratePct, years, compareRatePct: null };
}

export type GrowthOutputs = {
  /** The ending value, or the present value in present_value mode. */
  value: number;
  /** What compounding adds (value − principal), or what discounting takes away (principal − value). */
  difference: number;
  multiple: number;
  doublingYears: number | null;
  /** The ending value, multiple and doubling time at the second rate (compare_rates only). */
  compareValue: number | null;
  compareMultiple: number | null;
  compareDoublingYears: number | null;
};

export function growthOutputs({ mode, principal, ratePct, years, compareRatePct }: GrowthInputs): GrowthOutputs {
  const discounting = mode === "present_value";
  const value = discounting ? presentValue(principal, ratePct, years) : futureValue(principal, ratePct, years);
  return {
    value,
    difference: discounting ? principal - value : value - principal,
    multiple: growthMultiple(ratePct, years),
    doublingYears: doublingTime(ratePct),
    compareValue: compareRatePct === null ? null : futureValue(principal, compareRatePct, years),
    compareMultiple: compareRatePct === null ? null : growthMultiple(compareRatePct, years),
    compareDoublingYears: compareRatePct === null ? null : doublingTime(compareRatePct),
  };
}

export type GrowthBar = {
  year: number;
  /** The lower segment: the original principal, or in present_value mode what the amount is worth today. */
  base: number;
  /** The upper segment: compounded growth, or in present_value mode the discount erosion. */
  top: number;
  /** The value at the second rate (compare_rates only). */
  compare: number | null;
};

/** One stacked bar per year, from today (year 0) to the horizon. */
export function growthBars({ mode, principal, ratePct, years, compareRatePct }: GrowthInputs): GrowthBar[] {
  return Array.from({ length: years + 1 }, (_, year) => {
    const compare = compareRatePct === null ? null : futureValue(principal, compareRatePct, year);
    if (mode === "present_value") {
      const today = presentValue(principal, ratePct, year);
      return { year, base: today, top: principal - today, compare };
    }
    return { year, base: principal, top: futureValue(principal, ratePct, year) - principal, compare };
  });
}

/** The years labelled under the bars: every 1, 2 or 5 years and always the last, without two crowding each other. */
export function yearTicks(years: number): number[] {
  const step = years <= 10 ? 1 : years <= 20 ? 2 : 5;
  const ticks: number[] = [];
  for (let year = 0; year <= years - step / 2; year += step) ticks.push(year);
  ticks.push(years);
  return ticks;
}

/** The amount slider: from a tenth of the principal's order of magnitude to ten times it (or twice the principal). */
export function amountSliderRange(principal: number): { min: number; max: number; step: number } {
  const magnitude = 10 ** Math.floor(Math.log10(principal));
  const step = magnitude / 10;
  return { min: step, max: Math.max(magnitude * 10, Math.ceil((principal * 2) / magnitude) * magnitude), step };
}

/** The outputs the tutor sees, in cents and hundredths, named for what they mean in this mode. */
function reportOutputs(mode: GrowthMode, outputs: GrowthOutputs): Record<string, number | null> {
  const discounting = mode === "present_value";
  const years = (value: number | null) => (value === null ? null : round(value, 2));
  return {
    [discounting ? "presentValue" : "endingValue"]: round(outputs.value, 2),
    [discounting ? "discountErosion" : "compoundedGrowth"]: round(outputs.difference, 2),
    growthMultiple: round(outputs.multiple, 4),
    doublingTimeYears: years(outputs.doublingYears),
    ...(outputs.compareValue === null
      ? {}
      : {
          compareEndingValue: round(outputs.compareValue, 2),
          compareGrowthMultiple: outputs.compareMultiple === null ? null : round(outputs.compareMultiple, 4),
          compareDoublingTimeYears: years(outputs.compareDoublingYears),
        }),
  };
}

/** One sentence for the tutor: what the learner set and what it did to the value. */
function growthSummary(inputs: GrowthInputs, outputs: GrowthOutputs, baseline: GrowthOutputs, currency: string): string {
  const money = (value: number) => formatMoney(value, currency);
  const change = relativeChange(outputs.value, baseline.value);
  const delta = change === null ? "0" : signedNumber(change, 1);
  const direction = delta === "0" ? "is" : delta.startsWith("+") ? "rose to" : "fell to";
  const versus = delta === "0" ? "" : ` (${delta}% vs. the lesson's ${money(baseline.value)})`;
  if (inputs.mode === "present_value") {
    return (
      `You set ${money(inputs.principal)} arriving in ${yearsText(inputs.years)} at ${pct(inputs.ratePct)} → ` +
      `its present value ${direction} ${money(outputs.value)}${versus}; discounting takes away ${money(outputs.difference)}.`
    );
  }
  const compare =
    inputs.compareRatePct === null || outputs.compareValue === null
      ? ""
      : `, vs. ${money(outputs.compareValue)} at ${pct(inputs.compareRatePct)}`;
  const pace =
    outputs.doublingYears === null
      ? "at 0% it never grows or doubles"
      : `it grows ${formatNumber(outputs.multiple, 2)}× and doubles about every ${formatNumber(outputs.doublingYears, 1)} years`;
  return (
    `You set ${money(inputs.principal)} at ${pct(inputs.ratePct)} for ${yearsText(inputs.years)} → ` +
    `the ending value ${direction} ${money(outputs.value)}${versus}${compare}; ${pace}.`
  );
}

/** The chart in words, for screen readers. */
function chartLabel(inputs: GrowthInputs, outputs: GrowthOutputs, currency: string): string {
  const money = (value: number) => formatMoney(value, currency);
  if (inputs.mode === "present_value") {
    return (
      `Bar chart: what ${money(inputs.principal)} arriving in 0 to ${yearsText(inputs.years)} is worth today at ` +
      `${pct(inputs.ratePct)} a year. Arriving in ${yearsText(inputs.years)}, it is worth ${money(outputs.value)} today; ` +
      `discounting erodes ${money(outputs.difference)}.`
    );
  }
  const compare =
    inputs.compareRatePct === null || outputs.compareValue === null
      ? ""
      : ` At ${pct(inputs.compareRatePct)} the same money would grow to ${money(outputs.compareValue)}.`;
  return (
    `Bar chart: ${money(inputs.principal)} compounding at ${pct(inputs.ratePct)} a year for ${yearsText(inputs.years)}. ` +
    `The original principal stays ${money(inputs.principal)} while compounded growth adds ${money(outputs.difference)}, ` +
    `for an ending value of ${money(outputs.value)}.${compare}`
  );
}

/** The formula with the learner's numbers: FV = P × (1 + r)^n or PV = P ÷ (1 + r)^n. */
function formulaText(inputs: GrowthInputs, outputs: GrowthOutputs, currency: string): string {
  const money = (value: number) => formatMoney(value, currency);
  const { principal, ratePct, years, compareRatePct } = inputs;
  if (inputs.mode === "present_value") {
    return `Present value = ${money(principal)} ÷ (1 + ${pct(ratePct)})^${years} = ${money(outputs.value)}`;
  }
  const main = `Ending value = ${money(principal)} × (1 + ${pct(ratePct)})^${years} = ${money(outputs.value)}`;
  if (compareRatePct === null || outputs.compareValue === null) return main;
  return `${main}; at ${pct(compareRatePct)}: ${money(principal)} × (1 + ${pct(compareRatePct)})^${years} = ${money(outputs.compareValue)}`;
}

/** How the doubling time is worked out (Rule of 72), and the second rate's doubling time in compare_rates. */
function doublingCaption(inputs: GrowthInputs, outputs: GrowthOutputs): string {
  const own =
    outputs.doublingYears === null ? "At 0% the money never doubles" : `Rule of 72: 72 ÷ ${formatNumber(inputs.ratePct)}`;
  if (inputs.compareRatePct === null) return own;
  const other =
    outputs.compareDoublingYears === null ? "never" : `≈ ${formatNumber(outputs.compareDoublingYears, 1)} years`;
  return `${own}; at ${pct(inputs.compareRatePct)}: ${other}`;
}

/** The hover text of one year's bar. */
function barTitle(bar: GrowthBar, inputs: GrowthInputs, currency: string): string {
  const money = (value: number) => formatMoney(value, currency);
  if (inputs.mode === "present_value") {
    return `${money(inputs.principal)} arriving in ${yearsText(bar.year)} is worth ${money(bar.base)} today (${money(bar.top)} eroded)`;
  }
  const compare =
    bar.compare === null || inputs.compareRatePct === null ? "" : `; at ${pct(inputs.compareRatePct)}: ${money(bar.compare)}`;
  return `Year ${bar.year}: ${money(bar.base + bar.top)} (${money(bar.base)} principal + ${money(bar.top)} growth)${compare}`;
}

// ---------------------------------------------------------------------------
// The widget
// ---------------------------------------------------------------------------

type VisualizerState = { basis: string; principal: number; ratePct: number; years: number };

/**
 * Money compounding over the years (or a future amount discounted back to today) as stacked SVG bars, with live
 * Starting Amount, Annual Rate and Years sliders that recompute the bars and the ending value, growth multiple and
 * Rule-of-72 doubling-time badges (SPEC 8.3, pure SVG).
 */
export function CompoundGrowthVisualizer({
  title,
  subtitle,
  mode,
  principal,
  annualRatePct,
  years,
  compareRatePct,
  currency,
  assumptionsNote,
  onAction,
}: Props) {
  const idBase = useId();
  const lesson = normalizeGrowthInputs({ mode, principal, annualRatePct, years, compareRatePct });
  const unit = typeof currency === "string" ? currency.trim() : "$";
  const basis = `${lesson.mode}|${lesson.principal}|${lesson.ratePct}|${lesson.years}|${lesson.compareRatePct}`;
  const fresh = (): VisualizerState => ({
    basis,
    principal: lesson.principal,
    ratePct: lesson.ratePct,
    years: lesson.years,
  });
  const [state, setState] = useState<VisualizerState>(fresh);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);
  const current = state.basis === basis ? state : fresh();
  const update = (patch: Partial<Omit<VisualizerState, "basis">>) =>
    setState((previous) => ({ ...(previous.basis === basis ? previous : fresh()), ...patch }));

  const inputs: GrowthInputs = {
    ...lesson,
    principal: current.principal,
    ratePct: current.ratePct,
    years: current.years,
  };
  const outputs = growthOutputs(inputs);
  const baseline = growthOutputs(lesson);
  const changed =
    inputs.principal !== lesson.principal || inputs.ratePct !== lesson.ratePct || inputs.years !== lesson.years;
  const discounting = inputs.mode === "present_value";
  const compareRate = inputs.compareRatePct;
  const money = (value: number) => formatMoney(value, unit);

  const report: InteractionReport | null = changed
    ? {
        widget: "CompoundGrowthVisualizer",
        interactionType: "slider_change",
        summary: growthSummary(inputs, outputs, baseline, unit),
        inputs: {
          mode: inputs.mode,
          principal: inputs.principal,
          annualRatePct: inputs.ratePct,
          years: inputs.years,
          ...(compareRate === null ? {} : { compareRatePct: compareRate }),
        },
        outputs: reportOutputs(inputs.mode, outputs),
        baselineOutputs: reportOutputs(lesson.mode, baseline),
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);

  // Slider ranges follow the lesson's values, so they hold still while the learner drags.
  const amount = amountSliderRange(lesson.principal);
  const rateMax = Math.min(
    MAX_RATE,
    Math.max(20, Math.ceil((Math.max(lesson.ratePct, lesson.compareRatePct ?? 0) + 10) / 5) * 5),
  );

  // Value axis from zero to a round number above the tallest bar or comparison point.
  const bars = growthBars(inputs);
  const peak = Math.max(...bars.map((bar) => Math.max(bar.base + bar.top, bar.compare ?? 0)));
  const ticks = niceTicks(0, peak * 1.05, 4);
  const domainTop = ticks.length > 1 ? ticks[ticks.length - 1] : peak * 1.1;
  const y = linearScale([0, domainTop], [HEIGHT - BOTTOM, TOP]);
  const floor = y(0);
  const band = (WIDTH - GUTTER - RIGHT) / bars.length;
  const barWidth = Math.min(48, band * 0.64);
  const centerX = (index: number) => GUTTER + band * (index + 0.5);
  const lastBar = bars[bars.length - 1];
  const comparePath =
    compareRate === null ? "" : smoothPath(bars.map((bar, index) => [centerX(index), y(bar.compare ?? 0)] as const));

  const legend: LegendItem[] = discounting
    ? [
        { label: "Value today", color: finColor(GROWTH_ACCENT.principal) },
        { label: "Discount erosion", color: finColor(GROWTH_ACCENT.erosion) },
      ]
    : [
        { label: "Original principal", color: finColor(GROWTH_ACCENT.principal) },
        {
          label: compareRate === null ? "Compounded growth" : `Compounded growth at ${pct(inputs.ratePct)}`,
          color: finColor(GROWTH_ACCENT.compounded),
        },
        ...(compareRate === null
          ? []
          : [{ label: `Same money at ${pct(compareRate)}`, color: finColor(GROWTH_ACCENT.compare), dashed: true }]),
      ];

  const subtitleText = typeof subtitle === "string" ? subtitle.trim() : "";
  const validSelectedYear = selectedYear !== null && selectedYear <= inputs.years ? selectedYear : null;
  const inspectedYear =
    hoveredYear !== null && hoveredYear <= inputs.years ? hoveredYear : validSelectedYear;
  const inspectedBar = inspectedYear !== null ? bars[inspectedYear] ?? null : null;

  const resetAction = (
    <button
      type="button"
      className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
      disabled={!changed}
      onClick={() => update({ principal: lesson.principal, ratePct: lesson.ratePct, years: lesson.years })}
    >
      <RotateCcw aria-hidden className="size-3.5" />
      Reset to lesson values
    </button>
  );

  return (
    <WidgetCard
      name="CompoundGrowthVisualizer"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={
        <WidgetHeading
          title={title}
          accent={GUIDE.accent}
          subtitle={
            <>
              {subtitleText ? (
                <>
                  <span>{subtitleText}</span>
                  <span aria-hidden> · </span>
                </>
              ) : null}
              <span>{MODE_LABEL[inputs.mode]}</span>
            </>
          }
        />
      }
    >
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
        <ChartSlider
          id={`${idBase}-amount`}
          label={discounting ? "Future Amount" : "Starting Amount"}
          value={inputs.principal}
          min={amount.min}
          max={amount.max}
          step={amount.step}
          unit=""
          accent={GROWTH_ACCENT.principal}
          baselineValue={lesson.principal}
          formatValue={money}
          valueText={money(inputs.principal)}
          onChange={(next) => update({ principal: clamp(next, amount.min, amount.max) })}
        />
        <ChartSlider
          id={`${idBase}-rate`}
          label="Annual Rate (%)"
          value={inputs.ratePct}
          min={MIN_RATE}
          max={rateMax}
          step={RATE_STEP}
          unit="%"
          accent={discounting ? GROWTH_ACCENT.erosion : GROWTH_ACCENT.compounded}
          baselineValue={lesson.ratePct}
          onChange={(next) => update({ ratePct: clamp(next, MIN_RATE, MAX_RATE) })}
        />
        <ChartSlider
          id={`${idBase}-years`}
          label="Years"
          value={inputs.years}
          min={MIN_YEARS}
          max={MAX_YEARS}
          step={1}
          unit=""
          accent="structure"
          baselineValue={lesson.years}
          formatValue={yearsText}
          valueText={yearsText(inputs.years)}
          onChange={(next) => update({ years: clamp(Math.round(next), MIN_YEARS, MAX_YEARS) })}
        />
      </div>

      <div aria-live="polite" className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
        <MetricTile
          label={discounting ? "Present Value" : "Ending Value"}
          accent={discounting ? GROWTH_ACCENT.principal : GROWTH_ACCENT.compounded}
          testId="growth-value"
          captionTestId="growth-value-caption"
          caption={
            compareRate !== null && outputs.compareValue !== null
              ? `vs. ${money(outputs.compareValue)} at ${pct(compareRate)}`
              : discounting
                ? `${money(inputs.principal)} in ${yearsText(inputs.years)} − ${money(outputs.difference)} erosion`
                : `${money(inputs.principal)} start + ${money(outputs.difference)} growth`
          }
        >
          {money(outputs.value)}
          <DeltaBadge delta={relativeChange(outputs.value, baseline.value)} unit="%" label="vs. lesson" digits={1} />
        </MetricTile>
        <MetricTile
          label="Total Growth Multiple"
          accent="growth"
          testId="growth-multiple"
          captionTestId="growth-multiple-caption"
          caption={
            compareRate !== null && outputs.compareMultiple !== null
              ? `vs. ${formatNumber(outputs.compareMultiple, 2)}× at ${pct(compareRate)}`
              : discounting
                ? "Future amount ÷ present value"
                : "Ending value ÷ starting amount"
          }
        >
          {`${formatNumber(outputs.multiple, 2)}×`}
        </MetricTile>
        <MetricTile
          label="Doubling Time (~72 / r)"
          accent="structure"
          testId="growth-doubling"
          captionTestId="growth-doubling-caption"
          caption={doublingCaption(inputs, outputs)}
        >
          {outputs.doublingYears === null ? (
            "—"
          ) : (
            <>
              {`≈ ${formatNumber(outputs.doublingYears, 1)} `}
              <span className="text-[12px] font-normal text-[var(--muted)]">years</span>
            </>
          )}
        </MetricTile>
      </div>

      <ChartScroller minWidth={MIN_WIDTH} label="Growth chart">
        <svg
          role="img"
          aria-label={chartLabel(inputs, outputs, unit)}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block h-auto w-full"
          data-chart="compound-growth"
          data-mode={inputs.mode}
          onMouseLeave={() => setHoveredYear(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={GUTTER} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--rule)" strokeWidth="1" />
              <text
                data-tick=""
                x={GUTTER - 8}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={LABEL_SIZE}
                fill="var(--muted)"
                className="font-mono"
              >
                {axisMoney(tick, unit)}
              </text>
            </g>
          ))}
          {bars.map((bar, index) => {
            const x = centerX(index) - barWidth / 2;
            const baseTop = y(bar.base);
            const totalTop = y(bar.base + bar.top);
            const isInspected = inspectedYear === bar.year;
            return (
              <g
                key={bar.year}
                data-year={bar.year}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredYear(bar.year)}
                onClick={() => setSelectedYear(bar.year)}
              >
                <title>{barTitle(bar, inputs, unit)}</title>
                <rect
                  x={centerX(index) - band / 2 + 1}
                  y={TOP}
                  width={Math.max(4, band - 2)}
                  height={floor - TOP}
                  rx="4"
                  fill={isInspected ? "var(--wash)" : "transparent"}
                />
                <rect
                  data-bar={discounting ? "present-value" : "principal"}
                  className="fin-geometry"
                  x={x}
                  y={baseTop}
                  width={barWidth}
                  height={Math.max(0, floor - baseTop)}
                  rx="1.5"
                  fill={finColor(GROWTH_ACCENT.principal)}
                />
                {baseTop - totalTop > 0.01 ? (
                  <rect
                    data-bar={discounting ? "erosion" : "growth"}
                    className="fin-geometry"
                    x={x}
                    y={totalTop}
                    width={barWidth}
                    height={baseTop - totalTop}
                    rx="1.5"
                    fill={finColor(discounting ? GROWTH_ACCENT.erosion : GROWTH_ACCENT.compounded)}
                  />
                ) : null}
              </g>
            );
          })}
          {compareRate !== null && lastBar.compare !== null ? (
            <g data-series="compare">
              <path
                data-line="compare"
                d={comparePath}
                fill="none"
                stroke={finColor(GROWTH_ACCENT.compare)}
                strokeWidth="2.5"
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <circle
                cx={centerX(bars.length - 1)}
                cy={y(lastBar.compare)}
                r="4.5"
                fill={finColor(GROWTH_ACCENT.compare)}
                stroke="var(--paper)"
                strokeWidth="1.5"
              />
            </g>
          ) : null}
          <line x1={GUTTER} x2={WIDTH - RIGHT} y1={floor} y2={floor} stroke="var(--ink)" strokeWidth="1" />
          {yearTicks(inputs.years).map((year) => (
            <text
              key={year}
              x={centerX(year)}
              y={floor + 17}
              textAnchor="middle"
              fontSize={LABEL_SIZE}
              fill="var(--muted)"
              className="font-mono"
            >
              {year}
            </text>
          ))}
        </svg>
        <p
          aria-hidden
          className="pt-1 text-right font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]"
        >
          {discounting ? "Years until the money arrives →" : "Years from today →"}
        </p>
      </ChartScroller>

      <div
        role="group"
        aria-label="Inspect year"
        className="lg-glass-segment studio-scroll flex items-center gap-1 overflow-x-auto rounded-[10px] p-1"
      >
        {bars.map((bar) => {
          const active = validSelectedYear === bar.year;
          return (
            <button
              key={bar.year}
              type="button"
              aria-pressed={active}
              aria-label={barTitle(bar, inputs, unit)}
              onClick={() => setSelectedYear((cur) => (cur === bar.year ? null : bar.year))}
              onMouseEnter={() => setHoveredYear(bar.year)}
              onMouseLeave={() => setHoveredYear(null)}
              className={cn(
                "shrink-0 rounded-[7px] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums transition-colors duration-[140ms]",
                active
                  ? "lg-glass-segment-active font-semibold"
                  : "text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              Y{bar.year}
            </button>
          );
        })}
      </div>

      {inspectedBar ? (
        <p
          aria-live="polite"
          className="fin-metric-tile px-3.5 py-2 font-mono text-[12px] leading-relaxed text-[var(--ink)]"
        >
          {barTitle(inspectedBar, inputs, unit)}
        </p>
      ) : null}

      <Legend items={legend} />

      <p
        data-testid="growth-formula"
        className="fin-metric-tile px-3.5 py-2 font-mono text-[12px] leading-relaxed text-[var(--ink-2)]"
      >
        {formulaText(inputs, outputs, unit)}
      </p>

      <WidgetInteractionBar
        interaction={interaction}
        accent={GUIDE.accent}
        secondaryAction={resetAction}
      />

      {typeof assumptionsNote === "string" && assumptionsNote.trim() ? (
        <div className="flex flex-col gap-1 border-t border-[var(--rule)] pt-3">
          <span className={sectionLabelClass()}>Assumptions</span>
          <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{assumptionsNote}</p>
        </div>
      ) : null}
    </WidgetCard>
  );
}

type LegendItem = { label: string; color: string; dashed?: boolean };

function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)]">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          {item.dashed ? (
            <span aria-hidden className="w-4 border-t-2 border-dashed" style={{ borderColor: item.color }} />
          ) : (
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}
