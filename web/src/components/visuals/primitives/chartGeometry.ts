export interface ResolvedChartPoint {
  readonly index: number;
  readonly label: string;
  readonly series: string;
  readonly rawSeries: string | null;
  readonly value: number;
  readonly formatted: string;
}

export interface NumericDomain {
  readonly min: number;
  readonly max: number;
}

export interface WaterfallStep {
  readonly point: ResolvedChartPoint;
  readonly start: number;
  readonly end: number;
  readonly isTotal: boolean;
}

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function clampFinite(value: number): number {
  if (!Number.isFinite(value)) {
    return value > 0 ? Number.MAX_VALUE : value < 0 ? -Number.MAX_VALUE : 0;
  }
  return Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, value));
}

/**
 * Builds a safe non-degenerate numeric domain with gentle breathing room.
 * Never returns `min === max` or non-finite bounds, even for extreme ±1e308 inputs.
 */
export function computeSafeDomain(
  values: readonly number[],
  includeZero = true,
): NumericDomain {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) {
    return { min: 0, max: 1 };
  }
  let min = includeZero ? Math.min(0, ...finite) : Math.min(...finite);
  let max = includeZero ? Math.max(0, ...finite) : Math.max(...finite);

  const span = max - min;
  if (Number.isFinite(span) && Math.abs(span) < 1e-9) {
    if (Math.abs(max) < 1e-9) {
      return { min: 0, max: 1 };
    }
    const pad = Math.abs(max) * 0.25;
    const nextMin = clampFinite(min - pad);
    const nextMax = clampFinite(max + pad);
    min = includeZero ? Math.min(0, nextMin) : nextMin;
    max = includeZero ? Math.max(0, nextMax) : nextMax;
  } else if (Number.isFinite(span)) {
    const pad = span * 0.12;
    if (max > 0) max = clampFinite(max + pad);
    if (min < 0) min = clampFinite(min - pad);
    if (!includeZero) {
      min = clampFinite(min - pad * 0.5);
      max = clampFinite(max + pad * 0.5);
    }
  }

  return { min: clampFinite(min), max: clampFinite(max) };
}

export function scaleLinear(
  value: number,
  domainMin: number,
  domainMax: number,
  rangeStart: number,
  rangeEnd: number,
): number {
  if (!Number.isFinite(value) || !Number.isFinite(domainMin) || !Number.isFinite(domainMax)) {
    return round2((rangeStart + rangeEnd) / 2);
  }
  const span = domainMax - domainMin;
  let t: number;
  if (!Number.isFinite(span)) {
    const halfSpan = domainMax / 2 - domainMin / 2;
    if (!Number.isFinite(halfSpan) || Math.abs(halfSpan) < 1e-12) {
      return round2((rangeStart + rangeEnd) / 2);
    }
    t = (value / 2 - domainMin / 2) / halfSpan;
  } else if (Math.abs(span) < 1e-12) {
    return round2((rangeStart + rangeEnd) / 2);
  } else {
    const delta = value - domainMin;
    t = Number.isFinite(delta)
      ? delta / span
      : (value / 2 - domainMin / 2) / (span / 2);
  }
  if (!Number.isFinite(t)) {
    return round2((rangeStart + rangeEnd) / 2);
  }
  return round2(rangeStart + t * (rangeEnd - rangeStart));
}

export function computeWaterfallSteps(
  points: readonly ResolvedChartPoint[],
): WaterfallStep[] {
  const steps: WaterfallStep[] = [];
  let running = 0;

  points.forEach((point, idx) => {
    const tag = (point.rawSeries ?? "").trim().toLowerCase();
    const explicitTotal =
      tag === "total" || tag === "subtotal" || tag === "anchor" || tag === "start";
    const diff = point.value - running;
    const looksLikeClosingTotal =
      idx === points.length - 1 &&
      points.length > 1 &&
      Number.isFinite(diff) &&
      Math.abs(diff) <= Math.max(1e-6, Math.abs(running) * 1e-4);

    const isTotal = idx === 0 || explicitTotal || looksLikeClosingTotal;

    if (isTotal) {
      const safeVal = clampFinite(point.value);
      steps.push({ point, start: 0, end: safeVal, isTotal: true });
      running = safeVal;
    } else {
      const start = running;
      const end = clampFinite(running + point.value);
      steps.push({ point, start, end, isTotal: false });
      running = end;
    }
  });

  return steps;
}

export function extractDistinctSeries(
  points: readonly ResolvedChartPoint[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pt of points) {
    if (!seen.has(pt.series)) {
      seen.add(pt.series);
      out.push(pt.series);
    }
  }
  return out;
}

export function extractDistinctLabels(
  points: readonly ResolvedChartPoint[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pt of points) {
    if (!seen.has(pt.label)) {
      seen.add(pt.label);
      out.push(pt.label);
    }
  }
  return out;
}

export function truncateSvgLabel(label: string, maxChars = 16): string {
  if (label.length <= maxChars) return label;
  return `${label.slice(0, maxChars - 1)}…`;
}
