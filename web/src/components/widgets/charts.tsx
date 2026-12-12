// Pure-SVG chart primitives for the finance widgets: scales, ticks, a smooth monotone path and the
// mastery score ring. No chart library: every chart is plain <svg> with role="img" and an aria-label.
import type { ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import { cn, finColor, type FinAccent } from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

export type Scale = (value: number) => number;

/** Maps [d0, d1] onto [r0, r1]. A domain of zero width maps everything to the middle of the range. */
export function linearScale(domain: readonly [number, number], range: readonly [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (!Number.isFinite(d0) || !Number.isFinite(d1) || d1 === d0) {
    const middle = (r0 + r1) / 2;
    return () => middle;
  }
  const ratio = (r1 - r0) / (d1 - d0);
  return (value) => r0 + (value - d0) * ratio;
}

/** About `count` round tick values (1, 2 or 5 times a power of ten apart) that cover [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max < min) [min, max] = [max, min];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(1, count);
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw) ?? raw;
  const first = Math.floor(min / step) * step;
  const last = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= last + step / 2; value += step) {
    // Round away float noise such as 0.30000000000000004.
    ticks.push(Number(value.toFixed(10)));
    if (ticks.length > 50) break;
  }
  return ticks;
}

/** Extends [min, max] to include 0 and pads it by `pad` of its width on the open sides. */
export function paddedDomain(values: readonly number[], pad = 0.08, includeZero = true): [number, number] {
  const finite = values.filter((value) => Number.isFinite(value));
  let low = finite.length ? Math.min(...finite) : 0;
  let high = finite.length ? Math.max(...finite) : 1;
  if (includeZero) {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (high === low) {
    high = low + 1;
  }
  const span = high - low;
  return [low < 0 || !includeZero ? low - span * pad : low, high + span * pad];
}

type Point = readonly [number, number];

/**
 * A smooth SVG path through the points (sorted by x) that never overshoots between two of them:
 * monotone cubic interpolation (Fritsch-Carlson), so a U-curve keeps its true minimum.
 */
export function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const [x0, y0] = points[0];
  if (points.length === 1) return `M${round(x0)},${round(y0)}`;
  if (points.length === 2) {
    const [x1, y1] = points[1];
    return `M${round(x0)},${round(y0)}L${round(x1)},${round(y1)}`;
  }
  const n = points.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1][0] - points[i][0];
    slope[i] = dx[i] === 0 ? 0 : (points[i + 1][1] - points[i][1]) / dx[i];
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  tangent[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = Math.hypot(a, b);
    if (h > 3) {
      tangent[i] = (3 * a * slope[i]) / h;
      tangent[i + 1] = (3 * b * slope[i]) / h;
    }
  }
  let path = `M${round(x0)},${round(y0)}`;
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = points[i];
    const [xb, yb] = points[i + 1];
    const third = dx[i] / 3;
    path += `C${round(xa + third)},${round(ya + tangent[i] * third)} ${round(xb - third)},${round(
      yb - tangent[i + 1] * third,
    )} ${round(xb)},${round(yb)}`;
  }
  return path;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The points of a five-pointed star centred on (cx, cy), for the optimal-mix marker. */
export function starPoints(cx: number, cy: number, outer: number, inner = outer * 0.45): string {
  const corners: string[] = [];
  for (let index = 0; index < 10; index++) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    corners.push(`${round(cx + radius * Math.cos(angle))},${round(cy + radius * Math.sin(angle))}`);
  }
  return corners.join(" ");
}

/**
 * A chart that keeps its drawing at least `minWidth` CSS pixels wide (so SVG text never shrinks below its
 * size) and scrolls sideways in a narrow pane instead. A chart with no control inside passes `label`: while the
 * drawing is wider than the pane, the scroller is a named tab stop, so the keyboard can scroll it too.
 */
export function ChartScroller({
  minWidth,
  children,
  className,
  label,
  contentKey,
}: {
  minWidth?: number;
  children: ReactNode;
  className?: string;
  label?: string;
  contentKey?: unknown;
}) {
  const { ref, canScrollLeft, canScrollRight, focusProps } = useOverflowFocus(label, contentKey ?? minWidth);
  return (
    <div className="relative min-w-0 max-w-full">
      <div
        ref={ref}
        {...focusProps}
        className={cn("studio-scroll max-w-full overflow-x-auto overscroll-x-contain", className)}
      >
        <div className="relative" style={minWidth && minWidth > 0 ? { minWidth } : undefined}>
          {children}
        </div>
      </div>
      {canScrollLeft ? (
        <span
          aria-hidden
          data-scroll-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8"
          style={{ background: "linear-gradient(to left, transparent, var(--paper))" }}
        />
      ) : null}
      {canScrollRight ? (
        <span
          aria-hidden
          data-scroll-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8"
          style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
        />
      ) : null}
    </div>
  );
}

/** The domain of a score: emerald at or above the pass mark, amber within 25 points below it, coral further down. */
export function scoreAccent(score: number, passThreshold: number): FinAccent {
  if (score + 1e-9 >= passThreshold) return "cash";
  return score + 1e-9 >= passThreshold - 0.25 ? "debt" : "risk";
}

/**
 * The animated mastery score ring: the arc fills to `score` (0 to 1), a tick marks the pass threshold, and the
 * percentage sits in the middle. Emerald when passed, amber or coral when the lesson needs review.
 */
export function ScoreRing({
  score,
  passThreshold,
  size = 112,
  label,
}: {
  score: number;
  passThreshold: number;
  size?: number;
  label?: string;
}) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(score) ? score : 0));
  const threshold = Math.min(1, Math.max(0, passThreshold));
  const stroke = 8.5;
  const radius = 50 - stroke / 2 - 2;
  const length = 2 * Math.PI * radius;
  const accent = scoreAccent(clamped, threshold);
  const percent = Math.round(clamped * 100);
  const passPercent = Math.round(threshold * 100);
  const passed = accent === "cash";
  const angle = -Math.PI / 2 + threshold * 2 * Math.PI;
  const tick = (r: number) => [50 + r * Math.cos(angle), 50 + r * Math.sin(angle)] as const;
  const [tx1, ty1] = tick(radius - stroke / 2 - 2);
  const [tx2, ty2] = tick(radius + stroke / 2 + 2);
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div className="fin-score-medallion p-2">
        <svg
          role="img"
          aria-label={
            label ??
            `Score ${percent}%, pass mark ${passPercent}%: ${passed ? "passed" : "needs review"}`
          }
          viewBox="0 0 100 100"
          width={size}
          height={size}
          data-score-ring={accent}
          className="block shrink-0"
        >
          <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--track)" strokeWidth={stroke} />
          <circle
            data-ring-arc=""
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={finColor(accent)}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - clamped)}
            transform="rotate(-90 50 50)"
            className="animate-ring-draw"
            style={{ ["--ring-length" as string]: `${length}` }}
          />
          <line
            data-ring-threshold=""
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="var(--ink-2)"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <text
            x="50"
            y="47"
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="21"
            fontWeight="700"
            fill={finColor(accent, "ink")}
            className="font-mono"
          >
            {percent}%
          </text>
          <text
            x="50"
            y="66"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="0.04em"
            fill="var(--muted)"
            className="font-mono"
          >
            {passed ? "MASTERED" : "REVIEW"}
          </text>
        </svg>
      </div>
      <span className="fin-pill-glass px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-[var(--muted)]">
        Pass {passPercent}%
      </span>
    </div>
  );
}

function snapSliderStep(next: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, next));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)) + 1);
  return Number(clamped.toFixed(Math.min(10, decimals)));
}

/**
 * A labelled range slider with its live value, for the chart widgets. Supports formatted display
 * values (e.g. "$1,000", "10 years"), an optional baseline hairline mark on the track, optional
 * 44×44px −/+ precision steppers for touch devices, and an optional inline trailing slot (e.g. a
 * numeric input pill in ValuationCalculator).
 */
export function ChartSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  unit,
  accent,
  valueText,
  formatValue,
  baselineValue,
  description,
  descriptionId,
  trailing,
  showSteppers = false,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  accent: FinAccent;
  valueText?: string;
  /** Formats the visible value readout pill when units are prefixes (e.g. "$") or words ("10 years"). */
  formatValue?: (value: number) => string;
  /** Optional lesson starting value: draws a subtle hairline tick mark along the slider track. */
  baselineValue?: number;
  description?: string;
  descriptionId?: string;
  /** Optional custom right-aligned control replacing the read-only value pill (e.g. inline number input). */
  trailing?: ReactNode;
  /** Shows 44×44px −/+ fine-stepper buttons flanking the slider track for precise touch control. */
  showSteppers?: boolean;
  onChange: (value: number) => void;
}) {
  const span = max - min;
  const pct = span > 0 && Number.isFinite(value) ? Math.min(100, Math.max(0, ((value - min) / span) * 100)) : 0;
  const baselinePct =
    baselineValue !== undefined && span > 0 && Number.isFinite(baselineValue)
      ? Math.min(100, Math.max(0, ((baselineValue - min) / span) * 100))
      : null;
  const displayed = formatValue ? formatValue(value) : `${formatChartNumber(value)}${unit}`;
  const atMin = value <= min + 1e-9;
  const atMax = value >= max - 1e-9;
  const stepBy = (direction: -1 | 1) => {
    const next = snapSliderStep(value + direction * step, min, max, step);
    if (next !== value) {
      triggerHaptic("selection", { force: true });
      onChange(next);
    }
  };
  return (
    <div className="fin-metric-tile flex min-w-0 flex-col gap-1.5 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="min-w-0 truncate text-[13px] font-medium text-[var(--ink)]">
          {label}
        </label>
        {trailing ?? (
          <span
            className="fin-pill-glass shrink-0 px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums"
            style={{ color: finColor(accent, "ink") }}
          >
            {displayed}
          </span>
        )}
      </div>
      {description ? (
        <p id={descriptionId} className="text-[11.5px] leading-snug text-[var(--muted)]">
          {description}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        {showSteppers ? (
          <button
            type="button"
            aria-label={`Decrease ${label}`}
            disabled={atMin}
            onClick={() => stepBy(-1)}
            className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center @md:size-8 disabled:opacity-40"
          >
            <Minus aria-hidden className="size-4 @md:size-3.5" />
          </button>
        ) : null}
        <div className="relative flex min-w-0 flex-1 items-center">
          {baselinePct !== null ? (
            <span
              aria-hidden
              data-baseline-tick=""
              className="pointer-events-none absolute top-1/2 h-3.5 w-[1.5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--line)]"
              style={{
                left: `calc(var(--slider-thumb, 20px) / 2 + (100% - var(--slider-thumb, 20px)) * ${baselinePct / 100})`,
              }}
            />
          ) : null}
          <input
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-valuetext={valueText ?? displayed}
            aria-describedby={description ? descriptionId : undefined}
            onChange={(event) => {
              const raw = event.target.value;
              const next = Number(raw);
              if (raw !== "" && Number.isFinite(next)) onChange(next);
            }}
            className="fin-slider relative z-10 w-full"
            style={{
              accentColor: finColor(accent),
              ["--slider-accent" as string]: finColor(accent),
              ["--slider-pct" as string]: `${pct}%`,
            }}
          />
        </div>
        {showSteppers ? (
          <button
            type="button"
            aria-label={`Increase ${label}`}
            disabled={atMax}
            onClick={() => stepBy(1)}
            className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center @md:size-8 disabled:opacity-40"
          >
            <Plus aria-hidden className="size-4 @md:size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

const COMPACT_AXIS = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Compact axis tick label ("1.2M", "500K") for magnitudes >= 1,000; preserves precision for small numbers. */
export function formatCompactAxis(value: number, maxFractionDigits = 0): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-12) return "0";
  if (Math.abs(value) >= 1000) {
    const compact = COMPACT_AXIS.format(value);
    return compact === "-0" ? "0" : compact;
  }
  return formatNumber(value, maxFractionDigits);
}

/** Up to two decimals, en-US grouping. */
export function formatChartNumber(value: number, digits = 2): string {
  return formatNumber(value, digits);
}

/** "+4.1%" relative change of `next` against `base`, or null when the base is zero or a value is missing. */
export function relativeChange(next: number | null, base: number | null): number | null {
  if (next === null || base === null || base === 0) return null;
  const change = ((next - base) / Math.abs(base)) * 100;
  return Number.isFinite(change) ? change : null;
}
