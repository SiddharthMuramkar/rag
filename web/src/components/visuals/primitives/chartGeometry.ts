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

/**
 * Builds a safe non-degenerate numeric domain with gentle breathing room.
 * Never returns `min === max` or non-finite bounds.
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

  if (Math.abs(max - min) < 1e-9) {
    if (Math.abs(max) < 1e-9) {
      return { min: 0, max: 1 };
    }
    const pad = Math.abs(max) * 0.25;
    min = includeZero ? Math.min(0, min - pad) : min - pad;
    max = includeZero ? Math.max(0, max + pad) : max + pad;
  } else {
    const span = max - min;
    const pad = span * 0.12;
    if (max > 0) max += pad;
    if (min < 0) min -= pad;
    if (!includeZero) {
      min -= pad * 0.5;
      max += pad * 0.5;
    }
  }

  return { min, max };
}

export function scaleLinear(
  value: number,
  domainMin: number,
  domainMax: number,
  rangeStart: number,
  rangeEnd: number,
): number {
  const span = domainMax - domainMin;
  if (!Number.isFinite(value) || !Number.isFinite(span) || Math.abs(span) < 1e-12) {
    return round2((rangeStart + rangeEnd) / 2);
  }
  const t = (value - domainMin) / span;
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
    const looksLikeClosingTotal =
      idx === points.length - 1 &&
      points.length > 1 &&
      Math.abs(point.value - running) <= Math.max(1e-6, Math.abs(running) * 1e-4);

    const isTotal = idx === 0 || explicitTotal || looksLikeClosingTotal;

    if (isTotal) {
      steps.push({ point, start: 0, end: point.value, isTotal: true });
      running = point.value;
    } else {
      const start = running;
      const end = running + point.value;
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
