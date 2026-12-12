import { useId, useMemo, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import {
  DISTRIBUTION_PRESETS,
  type DistributionChartProps,
  type DistributionPreset,
} from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartScroller, ChartSlider, formatCompactAxis, linearScale, niceTicks, type Scale } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  buttonClass,
  DeltaBadge,
  finColor,
  MetricTile,
  sectionLabelClass,
  signedNumber,
  useNarrowContainer,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";
import { useChartScrub } from "./useChartScrub";

type Props = DistributionChartProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.DistributionChart;

// ---------------------------------------------------------------------------
// Density math (SPEC 8.2), pure TypeScript: a normal or Student-t base, skewed in two pieces
// ---------------------------------------------------------------------------

/** The skewness setting runs from −2 to 2. */
export const SKEWNESS_LIMIT = 2;
const SKEWNESS_STEP = 0.05;

const SQRT_TWO_PI = Math.sqrt(2 * Math.PI);

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / SQRT_TWO_PI;
}

/** The standard normal CDF (Abramowitz and Stegun 7.1.26, absolute error below 1e-7). */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z < 0 ? 0.5 * (1 - erf) : 0.5 * (1 + erf);
}

/** The Student-t density with 4 degrees of freedom: a finite variance (2), but tails that fall off only as |z|^−5. */
function studentT4Pdf(z: number): number {
  return 0.375 * Math.pow(1 + (z * z) / 4, -2.5);
}

/** Its CDF, in closed form. */
function studentT4Cdf(z: number): number {
  if (Math.abs(z) > 1e8) return z < 0 ? 0 : 1;
  const u = 1 + (z * z) / 4;
  return 0.5 + 0.375 * (z / Math.sqrt(u)) * (1 - (z * z) / (12 * u));
}

/** A symmetric base density with its CDF, E|Z| and E[Z²]. */
type TailFamily = {
  pdf: (z: number) => number;
  cdf: (z: number) => number;
  meanAbs: number;
  meanSquare: number;
};

const THIN_TAILS: TailFamily = { pdf: normalPdf, cdf: normalCdf, meanAbs: Math.sqrt(2 / Math.PI), meanSquare: 1 };
const FAT_TAILS: TailFamily = { pdf: studentT4Pdf, cdf: studentT4Cdf, meanAbs: 1, meanSquare: 2 };

/** A curve: its mean and standard deviation, normal or fat (Student-t) tails, and a skewness setting from −2 to 2. */
export type DistributionModel = {
  mean: number;
  stdDev: number;
  fatTails: boolean;
  skewness: number;
};

export type DistributionCurve = DistributionModel & {
  /** Probability density at outcome x. */
  pdf: (x: number) => number;
  /** Probability of an outcome at or below x. */
  cdf: (x: number) => number;
  median: number;
};

/** How much wider the long side of the curve is than the short side: 2^(skewness / 2), so ±2 doubles one side. */
export function sideWidthRatio(skewness: number): number {
  return Math.pow(2, clamp(Number.isFinite(skewness) ? skewness : 0, -SKEWNESS_LIMIT, SKEWNESS_LIMIT) / 2);
}

/** Where an increasing CDF reaches `probability`, by bisection between `low` and `high`. */
function solveCdf(cdf: (z: number) => number, probability: number, low: number, high: number): number {
  let below = low;
  let above = high;
  for (let step = 0; step < 64; step++) {
    const middle = (below + above) / 2;
    if (cdf(middle) < probability) below = middle;
    else above = middle;
  }
  return (below + above) / 2;
}

/**
 * The curve of a model. The base density (normal, or Student-t for fat tails) is widened on one side of its
 * peak and narrowed on the other by the side-width ratio (the two-piece skew-normal approximation, which keeps
 * fat tails fat on both sides), then shifted and scaled so that its mean and standard deviation are exactly
 * the model's. Skewness 0 gives the plain normal or Student-t curve.
 */
export function distributionCurve(model: DistributionModel): DistributionCurve {
  const family = model.fatTails ? FAT_TAILS : THIN_TAILS;
  const ratio = sideWidthRatio(model.skewness);
  const inverse = 1 / ratio;
  // The unscaled two-piece shape (Fernández and Steel, 1998): its mean and standard deviation, its height
  // factor and the probability left of its peak.
  const center = family.meanAbs * (ratio - inverse);
  const spread = Math.sqrt(family.meanSquare * (ratio * ratio - 1 + inverse * inverse) - center * center);
  const height = 2 / (ratio + inverse);
  const leftMass = 1 / (1 + ratio * ratio);
  const shapePdf = (z: number) => height * family.pdf(z < 0 ? z * ratio : z * inverse);
  const shapeCdf = (z: number) =>
    z < 0
      ? 2 * leftMass * family.cdf(z * ratio)
      : leftMass + 2 * ratio * ratio * leftMass * (family.cdf(z * inverse) - 0.5);
  const perUnit = spread / model.stdDev;
  const toShape = (x: number) => center + (x - model.mean) * perUnit;
  const median =
    ratio === 1
      ? model.mean
      : model.mean + (solveCdf(shapeCdf, 0.5, center - 2 * spread, center + 2 * spread) - center) / perUnit;
  return {
    ...model,
    pdf: (x) => shapePdf(toShape(x)) * perUnit,
    cdf: (x) => shapeCdf(toShape(x)),
    median,
  };
}

export type DistributionStats = {
  mean: number;
  median: number;
  stdDev: number;
  /** Probability of an outcome below the tail-risk threshold. */
  tailProbability: number;
  /** Probability of an outcome within one standard deviation of the mean. */
  withinOneSigma: number;
  /** Probability of an outcome more than three standard deviations from the mean. */
  beyondThreeSigma: number;
};

export function distributionStats(curve: DistributionCurve, threshold: number): DistributionStats {
  const { mean, stdDev } = curve;
  return {
    mean,
    median: curve.median,
    stdDev,
    tailProbability: curve.cdf(threshold),
    withinOneSigma: curve.cdf(mean + stdDev) - curve.cdf(mean - stdDev),
    beyondThreeSigma: 1 - (curve.cdf(mean + 3 * stdDev) - curve.cdf(mean - 3 * stdDev)),
  };
}

/** How often a normal curve lands beyond ±3σ (about 0.27%), the yardstick for fat tails. */
const NORMAL_BEYOND_THREE_SIGMA = 2 * normalCdf(-3);

/** The lesson's starting curve and the preset it came from. */
export type LessonDistribution = DistributionModel & { preset: DistributionPreset };

/** Outcomes beyond ±1e12 are not plausible; clamping keeps the drawing math finite. */
const VALUE_LIMIT = 1e12;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, -VALUE_LIMIT, VALUE_LIMIT) : fallback;
}

/**
 * The starting curve from the props, clamped to SPEC 8.2's ranges: a finite mean, a positive spread and a
 * skewness from −2 to 2. The preset sets the tails (fat_tails is the Student-t) and the lean: normal starts
 * symmetric, and a skewed preset whose skewness is missing or leans the other way starts from ±1. An unknown
 * preset falls back to normal, a missing spread to 1.
 */
export function lessonDistribution(
  props: Pick<DistributionChartProps, "preset" | "mean" | "stdDev" | "skewness">,
): LessonDistribution {
  const preset: DistributionPreset = DISTRIBUTION_PRESETS.includes(props.preset) ? props.preset : "normal";
  const mean = finiteOr(props.mean, 0);
  const spread = finiteOr(props.stdDev, 0);
  // A spread this small next to the mean would vanish in floating point.
  const stdDev = Math.max(spread > 0 ? spread : 1, Math.max(1, Math.abs(mean)) * 1e-6);
  const raw = props.skewness;
  const given =
    typeof raw === "number" && Number.isFinite(raw) ? clamp(raw, -SKEWNESS_LIMIT, SKEWNESS_LIMIT) : null;
  const skewness =
    preset === "skewed_right"
      ? (given !== null && given > 0 ? given : 1)
      : preset === "skewed_left"
        ? (given !== null && given < 0 ? given : -1)
        : preset === "fat_tails"
          ? (given ?? 0)
          : 0;
  return { preset, mean, stdDev, fatTails: preset === "fat_tails", skewness };
}

/** Which way a skewness setting leans; anything below half a slider step counts as symmetric. */
function leanOf(skewness: number): "left" | "right" | null {
  if (!(Math.abs(skewness) >= SKEWNESS_STEP / 2)) return null;
  return skewness > 0 ? "right" : "left";
}

/** "Normal", "Skewed right", "Fat tails, skewed left" and so on. */
export function shapeLabel(fatTails: boolean, skewness: number): string {
  const lean = leanOf(skewness);
  if (fatTails) return lean ? `Fat tails, skewed ${lean}` : "Fat tails";
  return lean ? `Skewed ${lean}` : "Normal";
}

/** A probability as a percentage with one decimal: "2.3%", or "<0.1%" and ">99.9%" near the ends. */
export function percentText(probability: number): string {
  if (!Number.isFinite(probability)) return "—";
  const percent = clamp(probability * 100, 0, 100);
  if (percent > 0 && percent < 0.05) return "<0.1%";
  if (percent < 100 && percent >= 99.95) return ">99.9%";
  return `${formatNumber(percent, 1)}%`;
}

// ---------------------------------------------------------------------------
// Sliders and drawing
// ---------------------------------------------------------------------------

type SliderRange = { min: number; max: number; step: number };

/** Drops floating-point noise such as 0.30000000000000004. */
function tidy(value: number): number {
  return Number(value.toPrecision(12));
}

/** A round step near `raw`: 1, 2 or 5 times a power of ten. */
function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const factor = raw / power;
  return tidy((factor < 1.5 ? 1 : factor < 3.5 ? 2 : factor < 7.5 ? 5 : 10) * power);
}

/**
 * The sliders around the lesson's curve: the mean moves two lesson σ either way, σ runs from about a quarter to
 * three times the lesson's, and the skewness from −2 to 2. Steps are round numbers, with the lesson's values on
 * the step grid.
 */
export function sliderRanges(lesson: DistributionModel): Record<"mean" | "stdDev" | "skewness", SliderRange> {
  const step = niceStep(lesson.stdDev / 20);
  const reach = Math.ceil((2 * lesson.stdDev) / step - 1e-9);
  const down = Math.floor((0.75 * lesson.stdDev) / step + 1e-9);
  return {
    mean: { min: tidy(lesson.mean - reach * step), max: tidy(lesson.mean + reach * step), step },
    stdDev: { min: tidy(lesson.stdDev - down * step), max: tidy(lesson.stdDev + reach * step), step },
    skewness: { min: -SKEWNESS_LIMIT, max: SKEWNESS_LIMIT, step: SKEWNESS_STEP },
  };
}

// Drawing geometry: the SPEC 8.2 viewBox, never narrower than MIN_WIDTH CSS pixels (the chart scrolls instead).
const WIDTH = 680;
const HEIGHT = 260;
const LEFT = 16;
const RIGHT = 16;
const TOP = 40; // room for staggered mean and median labels above the peak
const BOTTOM = 36; // the outcome axis
const BASELINE = HEIGHT - BOTTOM;
const MIN_WIDTH = 560;
const SAMPLES = 325; // one sample every 2 units across the plot
const LABEL_CHAR_WIDTH = 7.4; // a 12-unit mono glyph, generously
/**
 * How the ±1σ band and the tail-risk zone are drawn (WCAG 1.4.11, non-text contrast). A translucent tint alone
 * sits far below 3:1 on the card in both themes, so each region has an outline and a hatch in its `ink` token
 * (at least 4.5:1 on paper, light and dark) over a faint tint: the hatch leans one way for the band and the
 * other way, closer set, for the tail, so the two are told apart without color. `step` is the distance between
 * hatch lines, `angle` their lean in degrees, `tint` the opacity of the color beneath them.
 */
export const SIGMA_HATCH = { step: 11, angle: 45, tint: 0.14 } as const;
export const TAIL_HATCH = { step: 8, angle: -45, tint: 0.18 } as const;
const HATCH_LINE_WIDTH = 1.5;
const AREA_OUTLINE_WIDTH = 1.5;
/** The outcome axis spans the lesson's mean ± 4.5 lesson σ and stays put, so the sliders visibly move the curve. */
const AXIS_SPAN = 4.5;
/** The tail-risk zone: outcomes more than two lesson σ below the lesson's mean (a fixed loss level). */
const TAIL_SIGMAS = 2;

type Point = readonly [number, number];

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A polyline path through the points, skipping any that are not finite. */
function outline(points: readonly Point[]): string {
  let path = "";
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    path += `${path ? "L" : "M"}${round(x)},${round(y)}`;
  }
  return path;
}

type PlotGeo = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  baseline: number;
  tickCount: number;
  labelCharWidth: number;
  tickFontSize: number;
  labelFontSize: number;
};

const DESKTOP_GEO: PlotGeo = {
  width: WIDTH,
  height: HEIGHT,
  left: LEFT,
  right: RIGHT,
  top: TOP,
  bottom: BOTTOM,
  baseline: BASELINE,
  tickCount: 7,
  labelCharWidth: LABEL_CHAR_WIDTH,
  tickFontSize: 11.5,
  labelFontSize: 12,
};

const PORTRAIT_GEO: PlotGeo = {
  width: 340,
  height: 200,
  left: 10,
  right: 10,
  top: 36,
  bottom: 34,
  baseline: 166,
  tickCount: 4,
  labelCharWidth: 6.8,
  tickFontSize: 11,
  labelFontSize: 11,
};

type Plot = {
  toX: Scale;
  toY: Scale;
  ticks: number[];
  density: string;
  reference: string;
  band: string;
  tail: string;
};

/**
 * The paths of the chart: the live curve, the normal reference, the ±1σ band and the tail-risk zone under the
 * curve. The height scale fits the tallest of the live, reference and lesson curves, so a wider spread flattens
 * the curve instead of rescaling it.
 */
function plotDistribution({
  curve,
  reference,
  lesson,
  domain,
  threshold,
  geo,
}: {
  curve: DistributionCurve;
  reference: DistributionCurve | null;
  lesson: DistributionCurve;
  domain: readonly [number, number];
  threshold: number;
  geo: PlotGeo;
}): Plot {
  const [low, high] = domain;
  const toX = linearScale(domain, [geo.left, geo.width - geo.right]);
  const samples = Array.from({ length: SAMPLES }, (_, index) => low + ((high - low) * index) / (SAMPLES - 1));
  const live = samples.map((value) => curve.pdf(value));
  const normal = reference ? samples.map((value) => reference.pdf(value)) : [];
  const start = lesson === curve ? [] : samples.map((value) => lesson.pdf(value));
  const peak = Math.max(0, ...[...live, ...normal, ...start].filter((value) => Number.isFinite(value)));
  const toY = linearScale([0, peak > 0 ? peak * 1.08 : 1], [geo.baseline, geo.top]);
  const line = (values: readonly number[]) =>
    outline(samples.map((value, index) => [toX(value), toY(values[index])] as const));
  const area = (from: number, to: number) => {
    const first = Math.max(from, low);
    const last = Math.min(to, high);
    if (!(last > first)) return "";
    const points: Point[] = [[toX(first), toY(curve.pdf(first))]];
    samples.forEach((value, index) => {
      if (value > first && value < last) points.push([toX(value), toY(live[index])]);
    });
    points.push([toX(last), toY(curve.pdf(last))]);
    const top = outline(points);
    return top ? `M${round(toX(first))},${geo.baseline}L${top.slice(1)}L${round(toX(last))},${geo.baseline}Z` : "";
  };
  const margin = (high - low) * 0.03;
  return {
    toX,
    toY,
    ticks: niceTicks(low, high, geo.tickCount).filter((tick) => tick >= low + margin && tick <= high - margin),
    density: line(live),
    reference: reference ? line(normal) : "",
    band: area(curve.mean - curve.stdDev, curve.mean + curve.stdDev),
    tail: area(low, threshold),
  };
}

/** A label beside a marker line, on its `side`, kept inside the drawing (its width estimated from its length). */
function sideLabel(
  at: number,
  text: string,
  side: "left" | "right",
  geo: PlotGeo = DESKTOP_GEO,
): { x: number; anchor: "start" | "end" } {
  const width = text.length * geo.labelCharWidth;
  return side === "right"
    ? { x: Math.min(at + 6, geo.width - geo.right - width), anchor: "start" }
    : { x: Math.max(at - 6, geo.left + width), anchor: "end" };
}

/** A short label for display: trimmed, and cut to `max` characters with an ellipsis. */
function shortLabel(value: unknown, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** "10%" for a percent unit, "10 $m" for another unit, "10" without one. */
function withUnit(text: string, unit: string): string {
  if (!unit) return text;
  return unit === "%" ? `${text}%` : `${text} ${unit}`;
}

/** "2.1% below the mean", or "same as the mean" when the gap rounds away. */
function medianGap(stats: DistributionStats, format: (value: number) => string): string {
  const gap = stats.mean - stats.median;
  const size = format(Math.abs(gap));
  if (size === format(0)) return "same as the mean";
  return `${size} ${gap > 0 ? "below" : "above"} the mean`;
}

/** One or two plain sentences on what the curve's shape means. */
function shapeInsight(stats: DistributionStats, model: DistributionModel, format: (value: number) => string): string {
  const parts: string[] = [];
  const lean = leanOf(model.skewness);
  if (lean) {
    parts.push(
      `The long ${lean} tail pulls the mean (${format(stats.mean)}) ${lean === "right" ? "above" : "below"} the median (${format(
        stats.median,
      )}).`,
    );
  }
  if (model.fatTails) {
    parts.push(
      `Fat tails: moves beyond ±3σ happen ${percentText(stats.beyondThreeSigma)} of the time, against ${percentText(
        NORMAL_BEYOND_THREE_SIGMA,
      )} on a normal curve with the same σ.`,
    );
  }
  if (parts.length === 0) {
    parts.push(
      `A normal curve: the mean and the median coincide, and ${percentText(stats.withinOneSigma)} of outcomes fall within ±1σ of the mean.`,
    );
  }
  return parts.join(" ");
}

function distributionSummary({
  live,
  lesson,
  model,
  threshold,
  tailLabel,
  format,
}: {
  live: DistributionStats;
  lesson: DistributionStats;
  model: DistributionModel;
  threshold: number;
  tailLabel: string;
  format: (value: number) => string;
}): string {
  const moved = `You set the mean to ${format(live.mean)}, the spread (σ) to ${format(live.stdDev)} and the skewness to ${signedNumber(
    model.skewness,
  )} (${shapeLabel(model.fatTails, model.skewness).toLowerCase()})`;
  const zone = `the tail-risk zone (${tailLabel ? `${tailLabel}: ` : ""}below ${format(threshold)})`;
  const now = percentText(live.tailProbability);
  const before = percentText(lesson.tailProbability);
  const tail =
    now === before
      ? `${zone} still holds ${now} of outcomes`
      : `${zone} now holds ${now} of outcomes, ${live.tailProbability > lesson.tailProbability ? "up" : "down"} from ${before}`;
  return `${moved} → the median is ${format(live.median)}, ${medianGap(live, format)}; ${tail}.`;
}

/** What the tutor gets for a curve: rounded so the numbers read cleanly, probabilities in percent. */
function reportOutputs(stats: DistributionStats): Record<string, number> {
  return {
    mean: stats.mean,
    median: Number(stats.median.toPrecision(6)),
    stdDev: stats.stdDev,
    tailProbabilityPct: Math.round(stats.tailProbability * 10000) / 100,
    withinOneSigmaPct: Math.round(stats.withinOneSigma * 10000) / 100,
  };
}

type ChartState = { basis: string; mean: number; stdDev: number; skewness: number };

/**
 * A probability curve with live Mean, Spread (σ) and Skewness sliders: the ±1σ band in emerald,
 * the tail-risk zone below the lesson's mean − 2σ in rose, and the mean and median markers, all recomputed on
 * every slider move (pure SVG).
 */
export function DistributionChart({
  title,
  subtitle,
  preset,
  mean,
  stdDev,
  skewness,
  unit,
  highlightLabel,
  assumptionsNote,
  onAction,
}: Props) {
  const idBase = useId();
  const { ref: containerRef, isNarrow } = useNarrowContainer<HTMLDivElement>(448);
  const geo = isNarrow ? PORTRAIT_GEO : DESKTOP_GEO;
  // One pair of hatch patterns per mounted chart: two charts on a page never share a pattern id.
  const patternBase = idBase.replace(/[^A-Za-z0-9_-]/g, "");
  const sigmaPatternId = `dist-sigma-${patternBase}`;
  const tailPatternId = `dist-tail-${patternBase}`;
  const lesson = useMemo(
    () => lessonDistribution({ preset, mean, stdDev, skewness }),
    [preset, mean, stdDev, skewness],
  );
  const ranges = useMemo(() => sliderRanges(lesson), [lesson]);
  const basis = `${lesson.preset}|${lesson.mean}|${lesson.stdDev}|${lesson.skewness}`;
  const fresh = (): ChartState => ({
    basis,
    mean: lesson.mean,
    stdDev: lesson.stdDev,
    skewness: lesson.skewness,
  });
  const [state, setState] = useState<ChartState>(fresh);
  const [probeRatio, setProbeRatio] = useState<number | null>(null);
  const lastSigmaBucketRef = useRef<number | null>(null);
  const current = state.basis === basis ? state : fresh();
  const update = (patch: Partial<Omit<ChartState, "basis">>) =>
    setState((previous) => ({ ...(previous.basis === basis ? previous : fresh()), ...patch }));

  const unitText = typeof unit === "string" ? unit.trim().slice(0, 12) : "";
  const digits = clamp(2 - Math.floor(Math.log10(lesson.stdDev)), 0, 6);
  const format = (value: number) => withUnit(formatNumber(value, digits), unitText);
  const sliderUnit = unitText === "" || unitText === "%" ? unitText : ` ${unitText}`;
  const tailLabel = shortLabel(highlightLabel, 60);

  const lessonModel: DistributionModel = useMemo(
    () => ({
      mean: lesson.mean,
      stdDev: lesson.stdDev,
      fatTails: lesson.fatTails,
      skewness: lesson.skewness,
    }),
    [lesson.mean, lesson.stdDev, lesson.fatTails, lesson.skewness],
  );
  const model: DistributionModel = useMemo(
    () => ({
      ...lessonModel,
      mean: current.mean,
      stdDev: current.stdDev,
      skewness: current.skewness,
    }),
    [lessonModel, current.mean, current.stdDev, current.skewness],
  );
  const changed =
    model.mean !== lessonModel.mean || model.stdDev !== lessonModel.stdDev || model.skewness !== lessonModel.skewness;
  const curve = useMemo(() => distributionCurve(model), [model]);
  const lessonCurve = useMemo(
    () => (changed ? distributionCurve(lessonModel) : curve),
    [changed, lessonModel, curve],
  );
  // The dashed normal curve with the same mean and σ, whenever the live curve is not that normal curve itself.
  const reference = useMemo(
    () =>
      model.fatTails || leanOf(model.skewness)
        ? distributionCurve({ ...model, fatTails: false, skewness: 0 })
        : null,
    [model],
  );
  const threshold = lesson.mean - TAIL_SIGMAS * lesson.stdDev;
  const live = useMemo(() => distributionStats(curve, threshold), [curve, threshold]);
  const start = useMemo(
    () => (changed ? distributionStats(lessonCurve, threshold) : live),
    [changed, lessonCurve, threshold, live],
  );
  const shape = shapeLabel(model.fatTails, model.skewness);

  const domainLow = lesson.mean - AXIS_SPAN * lesson.stdDev;
  const domainHigh = lesson.mean + AXIS_SPAN * lesson.stdDev;

  const plot = useMemo(
    () =>
      plotDistribution({
        curve,
        reference,
        lesson: lessonCurve,
        domain: [domainLow, domainHigh],
        threshold,
        geo,
      }),
    [curve, reference, lessonCurve, domainLow, domainHigh, threshold, geo],
  );

  const updateModel = (patch: Partial<Omit<ChartState, "basis">>) => {
    const nextMean = patch.mean ?? model.mean;
    const nextStdDev = patch.stdDev ?? model.stdDev;
    const nextSkew = patch.skewness ?? model.skewness;
    const nextCurve = distributionCurve({ ...lessonModel, mean: nextMean, stdDev: nextStdDev, skewness: nextSkew });
    const nextTail = nextCurve.cdf(threshold);
    const wasHighTail = start.tailProbability > 0 && live.tailProbability >= start.tailProbability * 2;
    const isHighTail = start.tailProbability > 0 && nextTail >= start.tailProbability * 2;

    if (!wasHighTail && isHighTail) {
      triggerHaptic("warning");
    } else if (
      (patch.skewness !== undefined && Math.abs(nextSkew) < SKEWNESS_STEP / 2 && Math.abs(model.skewness) >= SKEWNESS_STEP / 2) ||
      (patch.mean !== undefined && Math.abs(nextMean - lesson.mean) < 1e-6) ||
      (patch.stdDev !== undefined && Math.abs(nextStdDev - lesson.stdDev) < 1e-6) ||
      (patch.skewness !== undefined && Math.abs(nextSkew - lesson.skewness) < 1e-6)
    ) {
      triggerHaptic("baseline_snap");
    } else {
      triggerHaptic("selection");
    }
    update(patch);
  };

  const { ref: scrubRef, scrubProps } = useChartScrub<HTMLDivElement>({
    paddingLeft: geo.left,
    paddingRight: geo.right,
    haptics: false,
    onScrubRatio: (ratio) => {
      setProbeRatio(ratio);
      const probedX = domainLow + ratio * (domainHigh - domainLow);
      const z = (probedX - live.mean) / live.stdDev;
      const bucket = Math.round(z);
      if (bucket >= -3 && bucket <= 3 && bucket !== lastSigmaBucketRef.current) {
        lastSigmaBucketRef.current = bucket;
        triggerHaptic("selection", { force: true });
      }
    },
    onScrubEnd: () => {
      lastSigmaBucketRef.current = null;
    },
  });

  const probeX = probeRatio !== null ? domainLow + probeRatio * (domainHigh - domainLow) : null;
  const probeZ = probeX !== null ? (probeX - live.mean) / live.stdDev : null;
  const probeCdf = probeX !== null ? curve.cdf(probeX) : null;
  const probePdf = probeX !== null ? curve.pdf(probeX) : null;

  const markerX = (value: number) => round(clamp(plot.toX(value), geo.left, geo.width - geo.right));
  const meanX = markerX(live.mean);
  const medianX = markerX(live.median);
  const thresholdX = markerX(threshold);
  const meanText = `Mean ${format(live.mean)}`;
  const medianText = `Median ${format(live.median)}`;
  const markersEqual = Math.abs(meanX - medianX) < 4 && format(live.mean) === format(live.median);
  const combinedText = `Mean = Median ${format(live.mean)}`;
  const combinedHalf = (combinedText.length * geo.labelCharWidth) / 2;
  const combinedX = clamp(meanX, geo.left + combinedHalf, geo.width - geo.right - combinedHalf);
  const staggerMarkers = !markersEqual && Math.abs(meanX - medianX) < (isNarrow ? 105 : 120);
  // The labels point away from each other; when close, stagger vertically so they never collide.
  const meanLabel = sideLabel(meanX, meanText, live.mean >= live.median ? "right" : "left", geo);
  const medianLabel = sideLabel(medianX, medianText, live.mean >= live.median ? "left" : "right", geo);
  const tailFlipRight = thresholdX < (isNarrow ? 115 : 180);
  const tailLabelX = tailFlipRight ? thresholdX + 6 : thresholdX - 6;
  const tailLabelAnchor = tailFlipRight ? "start" : "end";
  const zoneName = tailLabel || "Tail risk";
  const zoneText = shortLabel(zoneName, isNarrow ? 18 : 24);
  const formatAxisTick = (tick: number) =>
    isNarrow ? formatCompactAxis(tick, digits) : withUnit(formatCompactAxis(tick, digits), unitText);
  const isSkewed = Math.abs(model.skewness) >= SKEWNESS_STEP / 2;

  const report: InteractionReport | null = changed
    ? {
        widget: "DistributionChart",
        interactionType: "slider_change",
        summary: distributionSummary({ live, lesson: start, model, threshold, tailLabel, format }),
        inputs: {
          mean: model.mean,
          stdDev: model.stdDev,
          skewness: model.skewness,
          preset: lesson.preset,
          tailThreshold: threshold,
        },
        outputs: reportOutputs(live),
        baselineOutputs: reportOutputs(start),
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);

  const ariaLabel =
    `Probability curve of outcomes (${shape.toLowerCase()}): mean ${format(live.mean)}, median ${format(
      live.median,
    )}, standard deviation ${format(live.stdDev)}. ${percentText(live.withinOneSigma)} of outcomes fall within ` +
    `one standard deviation of the mean; ${percentText(live.tailProbability)} fall below ${format(threshold)}` +
    `${tailLabel ? ` (${tailLabel})` : ""}.`;
  const note = typeof assumptionsNote === "string" ? assumptionsNote.trim() : "";
  const subtitleText = typeof subtitle === "string" ? subtitle.trim() : "";

  const resetAction = (
    <button
      type="button"
      className={buttonClass("secondary", "py-2 @md:py-1 text-[12.5px]")}
      disabled={!changed}
      onClick={() => {
        triggerHaptic("baseline_snap");
        setProbeRatio(null);
        update({ mean: lesson.mean, stdDev: lesson.stdDev, skewness: lesson.skewness });
      }}
    >
      <RotateCcw aria-hidden className="size-3.5" />
      Reset to lesson values
    </button>
  );

  return (
    <WidgetCard
      name="DistributionChart"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={
        <WidgetHeading
          title={typeof title === "string" ? title : ""}
          accent={GUIDE.accent}
          subtitle={
            <>
              {subtitleText ? (
                <>
                  <span>{subtitleText}</span>
                  <span aria-hidden> · </span>
                </>
              ) : null}
              <span>{shape}</span>
            </>
          }
        />
      }
    >
      <div ref={containerRef} className="flex min-w-0 flex-col gap-4">
        <div className="order-3 flex flex-col gap-2.5 @lg:order-1">
          <div className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
            <ChartSlider
              id={`${idBase}-mean`}
              label="Mean"
              value={model.mean}
              min={ranges.mean.min}
              max={ranges.mean.max}
              step={ranges.mean.step}
              unit={sliderUnit}
              accent="equity"
              baselineValue={lesson.mean}
              formatValue={format}
              valueText={format(model.mean)}
              showSteppers
              onChange={(next) => updateModel({ mean: clamp(next, ranges.mean.min, ranges.mean.max) })}
            />
            <ChartSlider
              id={`${idBase}-spread`}
              label="Spread (σ)"
              value={model.stdDev}
              min={ranges.stdDev.min}
              max={ranges.stdDev.max}
              step={ranges.stdDev.step}
              unit={sliderUnit}
              accent="cash"
              baselineValue={lesson.stdDev}
              formatValue={format}
              valueText={format(model.stdDev)}
              showSteppers
              onChange={(next) => updateModel({ stdDev: clamp(next, ranges.stdDev.min, ranges.stdDev.max) })}
            />
            <ChartSlider
              id={`${idBase}-skew`}
              label="Skewness"
              value={model.skewness}
              min={ranges.skewness.min}
              max={ranges.skewness.max}
              step={ranges.skewness.step}
              unit=""
              accent="growth"
              baselineValue={lesson.skewness}
              formatValue={(next) => signedNumber(next)}
              valueText={`${signedNumber(model.skewness)}, ${shape.toLowerCase()}`}
              showSteppers
              onChange={(next) => updateModel({ skewness: clamp(next, -SKEWNESS_LIMIT, SKEWNESS_LIMIT) })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isSkewed}
              onClick={() => updateModel({ skewness: 0 })}
              className={buttonClass("secondary", "min-h-[44px] @md:min-h-8 h-auto px-3 py-2 @md:py-1 text-[12px]")}
            >
              Symmetric (0)
            </button>
          </div>
        </div>

        <div aria-live="polite" className="order-1 grid grid-cols-2 gap-2.5 @lg:order-2 @lg:grid-cols-4 @lg:gap-3">
          <MetricTile label="Mean" accent="equity" testId="distribution-mean" caption="the balance point">
            {format(live.mean)}
          </MetricTile>
          <MetricTile label="Median" accent="debt" testId="distribution-median" caption={medianGap(live, format)}>
            {format(live.median)}
          </MetricTile>
          <MetricTile
            label="Spread (σ)"
            accent="cash"
            testId="distribution-sigma"
            caption={`${percentText(live.withinOneSigma)} within ±1σ`}
          >
            {format(live.stdDev)}
          </MetricTile>
          <MetricTile
            label="Tail risk"
            accent="risk"
            testId="distribution-tail"
            caption={`${tailLabel ? `${tailLabel}: an` : "An"} outcome below ${format(threshold)}`}
          >
            {percentText(live.tailProbability)}
            <DeltaBadge
              delta={(live.tailProbability - start.tailProbability) * 100}
              unit=" pts"
              label="vs. lesson"
              digits={1}
              lowerIsBetter
            />
          </MetricTile>
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-2 @lg:order-3">
          <ChartScroller minWidth={isNarrow ? undefined : MIN_WIDTH} label="Distribution chart" contentKey={isNarrow}>
            <div ref={scrubRef} {...scrubProps}>
              <svg
                role="img"
                aria-label={ariaLabel}
                viewBox={`0 0 ${geo.width} ${geo.height}`}
                className="block h-auto w-full"
                data-chart="distribution"
              >
                {/* The two shaded regions are told apart without relying on a faint tint (WCAG 1.4.11): each is a
                    hatch of ink-strength lines, leaning one way for the band and the other, closer set, for the tail. */}
                <defs>
                  <pattern
                    id={sigmaPatternId}
                    patternUnits="userSpaceOnUse"
                    width={SIGMA_HATCH.step}
                    height={SIGMA_HATCH.step}
                    patternTransform={`rotate(${SIGMA_HATCH.angle})`}
                    data-hatch="sigma-band"
                  >
                    <rect
                      width={SIGMA_HATCH.step}
                      height={SIGMA_HATCH.step}
                      fill={finColor("cash")}
                      fillOpacity={SIGMA_HATCH.tint}
                    />
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2={SIGMA_HATCH.step}
                      stroke={finColor("cash", "ink")}
                      strokeWidth={HATCH_LINE_WIDTH}
                    />
                  </pattern>
                  <pattern
                    id={tailPatternId}
                    patternUnits="userSpaceOnUse"
                    width={TAIL_HATCH.step}
                    height={TAIL_HATCH.step}
                    patternTransform={`rotate(${TAIL_HATCH.angle})`}
                    data-hatch="tail-risk"
                  >
                    <rect width={TAIL_HATCH.step} height={TAIL_HATCH.step} fill={finColor("risk")} fillOpacity={TAIL_HATCH.tint} />
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2={TAIL_HATCH.step}
                      stroke={finColor("risk", "ink")}
                      strokeWidth={HATCH_LINE_WIDTH}
                    />
                  </pattern>
                </defs>
                <line x1={geo.left} x2={geo.width - geo.right} y1={geo.baseline} y2={geo.baseline} stroke="var(--line)" strokeWidth="1" />
                {plot.ticks.map((tick) => (
                  <g key={tick}>
                    <line
                      x1={plot.toX(tick)}
                      x2={plot.toX(tick)}
                      y1={geo.baseline}
                      y2={geo.baseline + 5}
                      stroke="var(--line)"
                      strokeWidth="1"
                    />
                    <text
                      x={plot.toX(tick)}
                      y={geo.baseline + 17}
                      textAnchor="middle"
                      fontSize={geo.tickFontSize}
                      fill="var(--muted)"
                      className="font-mono"
                    >
                      {formatAxisTick(tick)}
                    </text>
                  </g>
                ))}
                {isNarrow && unitText ? (
                  <text
                    x={geo.width / 2}
                    y={geo.height - 3}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--muted)"
                    className="font-mono"
                    data-axis-unit=""
                  >
                    Outcomes ({unitText})
                  </text>
                ) : null}
                {plot.band ? (
                  <path
                    d={plot.band}
                    fill={`url(#${sigmaPatternId})`}
                    stroke={finColor("cash", "ink")}
                    strokeWidth={AREA_OUTLINE_WIDTH}
                    strokeLinejoin="round"
                    data-area="sigma-band"
                  />
                ) : null}
                {plot.tail ? (
                  <path
                    d={plot.tail}
                    fill={`url(#${tailPatternId})`}
                    stroke={finColor("risk", "ink")}
                    strokeWidth={AREA_OUTLINE_WIDTH}
                    strokeLinejoin="round"
                    data-area="tail-risk"
                  />
                ) : null}
                <line
                  x1={thresholdX}
                  x2={thresholdX}
                  y1={geo.top}
                  y2={geo.baseline}
                  stroke={finColor("risk")}
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  data-marker="tail-threshold"
                />
                <text
                  x={tailLabelX}
                  y={geo.top + 16}
                  textAnchor={tailLabelAnchor}
                  fontSize={geo.labelFontSize}
                  fontWeight="600"
                  fill={finColor("risk", "ink")}
                  // A paper halo: with the mean dragged down to the threshold, the shaded tail rises behind this label.
                  stroke="var(--paper)"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  data-label="tail"
                >
                  <tspan x={tailLabelX}>{zoneText}</tspan>
                  <tspan x={tailLabelX} dy="14" fontWeight="400" className="font-mono">
                    below {format(threshold)}
                  </tspan>
                </text>
                {plot.reference ? (
                  <path
                    d={plot.reference}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                    data-curve="normal-reference"
                  />
                ) : null}
                <path
                  d={plot.density}
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth="2.25"
                  strokeLinejoin="round"
                  data-curve="density"
                />
                <line
                  x1={medianX}
                  x2={medianX}
                  y1={geo.top - 6}
                  y2={geo.baseline}
                  stroke={finColor("debt")}
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  data-marker="median"
                />
                <line
                  x1={meanX}
                  x2={meanX}
                  y1={geo.top - 6}
                  y2={geo.baseline}
                  stroke={finColor("equity")}
                  strokeWidth="2"
                  data-marker="mean"
                />
                {probeX !== null && probePdf !== null ? (
                  <g data-marker="probe" className="pointer-events-none">
                    <line
                      x1={markerX(probeX)}
                      x2={markerX(probeX)}
                      y1={geo.top}
                      y2={geo.baseline}
                      stroke={finColor("growth")}
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                    <circle
                      cx={markerX(probeX)}
                      cy={plot.toY(probePdf)}
                      r="4.5"
                      fill={finColor("growth")}
                      stroke="var(--paper)"
                      strokeWidth="1.5"
                    />
                  </g>
                ) : null}
                {markersEqual ? (
                  <text
                    x={combinedX}
                    y={geo.top - 14}
                    textAnchor="middle"
                    fontSize={geo.labelFontSize}
                    fontWeight="600"
                    fill={finColor("equity", "ink")}
                    className="font-mono"
                    data-label="mean-median"
                  >
                    {combinedText}
                  </text>
                ) : (
                  <>
                    <text
                      x={meanLabel.x}
                      y={staggerMarkers ? 13 : geo.top - 14}
                      textAnchor={meanLabel.anchor}
                      fontSize={geo.labelFontSize}
                      fontWeight="600"
                      fill={finColor("equity", "ink")}
                      className="font-mono"
                      data-label="mean"
                    >
                      {meanText}
                    </text>
                    <text
                      x={medianLabel.x}
                      y={staggerMarkers ? 27 : geo.top - 14}
                      textAnchor={medianLabel.anchor}
                      fontSize={geo.labelFontSize}
                      fontWeight="600"
                      fill={finColor("debt", "ink")}
                      className="font-mono"
                      data-label="median"
                    >
                      {medianText}
                    </text>
                  </>
                )}
              </svg>
            </div>
          </ChartScroller>

          {probeX !== null && probeCdf !== null && probeZ !== null ? (
            <div
              aria-live="polite"
              data-testid="distribution-probe"
              className="fin-metric-tile flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-[12px] tabular-nums text-[var(--ink)]"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  x = <strong>{format(probeX)}</strong>
                </span>
                <span className="text-fin-growth-ink">
                  P(X ≤ x) = <strong>{percentText(probeCdf)}</strong>
                </span>
                <span className="text-[var(--muted)]">
                  z = {signedNumber(probeZ, 2)}σ
                </span>
              </div>
              <button
                type="button"
                aria-label="Clear probe"
                onClick={() => setProbeRatio(null)}
                className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center @md:size-8"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        <div className="order-4 flex min-w-0 flex-col gap-3">
          <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)]">
            <LegendItem swatch="line" color="var(--ink)" label="Probability curve" />
            <LegendItem
              swatch="fill"
              color={finColor("cash", "ink")}
              hatchAngle={SIGMA_HATCH.angle}
              label={`±1σ band: ${percentText(live.withinOneSigma)} of outcomes`}
            />
            <LegendItem
              swatch="fill"
              color={finColor("risk", "ink")}
              hatchAngle={TAIL_HATCH.angle}
              label={`${zoneName}: below ${format(threshold)}`}
            />
            <LegendItem swatch="line" color={finColor("equity")} label="Mean" />
            <LegendItem swatch="dash" color={finColor("debt")} label="Median" />
            {reference ? <LegendItem swatch="dash" color="var(--muted)" label="Normal curve, same mean and σ" /> : null}
          </ul>

          <p
            aria-live="polite"
            data-testid="distribution-insight"
            className="fin-metric-tile px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink-2)]"
          >
            {shapeInsight(live, model, format)}
          </p>

          <WidgetInteractionBar
            interaction={interaction}
            accent={GUIDE.accent}
            secondaryAction={resetAction}
          />

          {note ? (
            <div className="flex flex-col gap-1 border-t border-[var(--rule)] pt-3">
              <span className={sectionLabelClass()}>Assumptions</span>
              <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{note}</p>
            </div>
          ) : null}
        </div>
      </div>
    </WidgetCard>
  );
}

function LegendItem({
  swatch,
  color,
  label,
  hatchAngle = SIGMA_HATCH.angle,
}: {
  swatch: "line" | "dash" | "fill";
  color: string;
  label: string;
  /** For a `fill` swatch: the way its hatch leans, as the region it stands for is hatched in the chart. */
  hatchAngle?: number;
}) {
  return (
    <li className="inline-flex min-w-0 items-center gap-1.5">
      {swatch === "fill" ? (
        // The region's own marks at full strength: its outline and its hatch, leaning the same way.
        <span
          aria-hidden
          data-swatch="fill"
          className="size-3 shrink-0 rounded-[3px] border-[1.5px]"
          style={{
            borderColor: color,
            // The pattern's lines are upright ones turned by `hatchAngle`; a CSS gradient's stripes lie across
            // its direction, so the direction that gives the same lean is a quarter turn further on.
            backgroundImage: `repeating-linear-gradient(${hatchAngle + 90}deg, ${color} 0 1.5px, transparent 1.5px 4px)`,
          }}
        />
      ) : swatch === "dash" ? (
        <span aria-hidden className="w-4 shrink-0 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : (
        <span aria-hidden className="h-[3px] w-4 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      )}
      <span className="min-w-0 break-words">{label}</span>
    </li>
  );
}
