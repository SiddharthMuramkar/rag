import { useEffect, useId, useRef, useState } from "react";
import { RotateCcw, Star, TriangleAlert } from "lucide-react";
import type { CapitalStructureCurveChartProps } from "@/lib/a2ui/schemas";
import { computeCapitalStructureCurve, type CurvePoint } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import {
  ChartScroller,
  ChartSlider,
  formatCompactAxis,
  linearScale,
  niceTicks,
  relativeChange,
  smoothPath,
  starPoints,
} from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  cn,
  DeltaBadge,
  finColor,
  MetricTile,
  sectionLabelClass,
  useNarrowContainer,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";
import { useChartScrub } from "./useChartScrub";

type Props = CapitalStructureCurveChartProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.CapitalStructureCurveChart;

const WIDTH = 560;
const GUTTER = 56;
const RIGHT = 12;
const CURVE_HEIGHT = 220;
const VALUE_HEIGHT = 140;
const PORTRAIT_WIDTH = 340;
const PORTRAIT_GUTTER = 42;
const PORTRAIT_RIGHT = 8;
const PORTRAIT_CURVE_HEIGHT = 185;
const PORTRAIT_VALUE_HEIGHT = 105;
const TOP = 14;
const BOTTOM = 12;
const COLUMN_MIN = 58;

/** The x position of a debt ratio: each listed point sits at the centre of its column, linear in between. */
export function debtRatioX(
  points: readonly CurvePoint[],
  debtRatio: number,
  band: number,
  gutter = GUTTER,
): number {
  const center = (index: number) => gutter + band * (index + 0.5);
  if (points.length === 0) return gutter;
  if (debtRatio <= points[0].debtRatio) return center(0);
  const last = points.length - 1;
  if (debtRatio >= points[last].debtRatio) return center(last);
  for (let index = 0; index < last; index++) {
    const low = points[index].debtRatio;
    const high = points[index + 1].debtRatio;
    if (low <= debtRatio && debtRatio <= high) {
      const share = high === low ? 0 : (debtRatio - low) / (high - low);
      return center(index) + share * band;
    }
  }
  return center(last);
}

const pct = (value: number) => `${formatNumber(value)}%`;

type CurveState = { basis: string; debt: number; method: "slider_change" | "scenario_select" };

/**
 * Damodaran's cost-of-capital approach: the WACC U-curve with the cost of equity and the after-tax cost
 * of debt, the optimal mix starred, firm value by debt ratio, and a debt-ratio slider and clickable points
 * that show the change in value and the rating cliff (pure SVG).
 */
export function CapitalStructureCurveChart({
  title,
  subtitle,
  firmName,
  currentDebtRatio,
  unleveredValue,
  points,
  experimentPrompt,
  onAction,
}: Props) {
  const idBase = useId();
  const { ref: containerRef, isNarrow } = useNarrowContainer<HTMLDivElement>(448);
  const [portraitPanel, setPortraitPanel] = useState<"both" | "wacc" | "value">("both");
  const pillRefs = useRef(new Map<number, HTMLButtonElement>());
  const sorted = [...points].sort((a, b) => a.debtRatio - b.debtRatio);
  const low = sorted[0]?.debtRatio ?? 0;
  const high = sorted[sorted.length - 1]?.debtRatio ?? 100;
  const start = Math.min(high, Math.max(low, currentDebtRatio));
  const debtStep = high - low <= 20 ? 0.5 : 1;
  const basis = `${currentDebtRatio}|${points.map((point) => `${point.debtRatio}:${point.wacc}`).join(",")}`;
  const fresh = (): CurveState => ({ basis, debt: start, method: "slider_change" });
  const [state, setState] = useState<CurveState>(fresh);
  const current = state.basis === basis ? state : fresh();
  const update = (patch: Partial<CurveState>) =>
    setState((previous) => ({ ...(previous.basis === basis ? previous : fresh()), ...patch }));

  const curve = computeCapitalStructureCurve({
    points,
    currentDebtRatio: start,
    selectedDebtRatio: current.debt,
  });
  const { optimal, selected, current: today } = curve;
  const changed = current.debt !== start;

  const commitDebt = (nextDebt: number, method: CurveState["method"]) => {
    const clamped = Math.min(high, Math.max(low, nextDebt));
    if (Math.abs(clamped - current.debt) < 1e-9) {
      if (method !== current.method) update({ method });
      return;
    }
    const nextCurve = computeCapitalStructureCurve({
      points,
      currentDebtRatio: start,
      selectedDebtRatio: clamped,
    });
    const prevRating = selected?.creditRating;
    const nextRating = nextCurve.selected?.creditRating;
    if (prevRating && nextRating && prevRating !== nextRating) {
      triggerHaptic("credit_cliff");
    } else if (optimal && Math.abs(clamped - optimal.debtRatio) < 1e-6) {
      triggerHaptic("optimal_star");
    } else if (Math.abs(clamped - start) < 1e-6) {
      triggerHaptic("baseline_snap");
    } else {
      triggerHaptic("selection");
    }
    update({ debt: clamped, method });
  };

  useEffect(() => {
    if (!isNarrow) return;
    const target = pillRefs.current.get(current.debt);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ inline: "center", block: "nearest" });
    }
  }, [current.debt, isNarrow]);

  const svgWidth = isNarrow ? PORTRAIT_WIDTH : WIDTH;
  const gutter = isNarrow ? PORTRAIT_GUTTER : GUTTER;
  const right = isNarrow ? PORTRAIT_RIGHT : RIGHT;
  const curveHeight = isNarrow ? PORTRAIT_CURVE_HEIGHT : CURVE_HEIGHT;
  const valueHeight = isNarrow ? PORTRAIT_VALUE_HEIGHT : VALUE_HEIGHT;

  const {
    ref: scrubRef,
    scrubbing,
    scrubProps,
  } = useChartScrub<HTMLDivElement>({
    disabled: sorted.length === 0,
    paddingLeft: gutter,
    paddingRight: right,
    haptics: false,
    onScrubRatio: (ratio) => {
      const rawDebt = low + ratio * (high - low);
      const snapped = Math.round(rawDebt / debtStep) * debtStep;
      commitDebt(Number(snapped.toFixed(4)), "slider_change");
    },
  });

  const report: InteractionReport | null =
    changed && selected && today
      ? {
          widget: "CapitalStructureCurveChart",
          interactionType: current.method,
          summary: curveSummary(selected, today, curve.ratingChanged),
          inputs: { debtRatio: selected.debtRatio },
          outputs: pointOutputs(selected),
          baselineOutputs: pointOutputs(today),
        }
      : null;
  const interaction = useWidgetInteraction(report, onAction);

  if (sorted.length === 0) {
    return (
      <WidgetCard
        name="CapitalStructureCurveChart"
        accent={GUIDE.accent}
        heading={<WidgetHeading title={title} subtitle={subtitle} />}
        className="flex flex-col gap-4"
      >
        <p className="text-[14px] text-[var(--muted)]">No capital structure points to chart.</p>
      </WidgetCard>
    );
  }

  const band = (svgWidth - gutter - right) / sorted.length;
  const xOf = (debtRatio: number) => debtRatioX(sorted, debtRatio, band, gutter);
  const [rateLow, rateHigh] = curve.rateDomain;
  const rateSpan = Math.max(rateHigh - rateLow, 1);
  const rateDomain: [number, number] = [Math.max(0, rateLow - rateSpan * 0.12), rateHigh + rateSpan * 0.12];
  const yRate = linearScale(rateDomain, [curveHeight - BOTTOM, TOP]);
  const allRateTicks = niceTicks(rateDomain[0], rateDomain[1], isNarrow ? 3 : 4).filter(
    (tick) => tick >= rateDomain[0] && tick <= rateDomain[1],
  );
  const rateTicks =
    isNarrow && allRateTicks.length > 4
      ? allRateTicks.filter((_, idx) => idx % 2 === 0 || idx === allRateTicks.length - 1)
      : allRateTicks;
  const valueTop = Math.max(curve.valueDomain[1], unleveredValue, 1) * 1.1;
  const yValue = linearScale([0, valueTop], [valueHeight - BOTTOM, TOP]);
  const valueTicks = niceTicks(0, valueTop, isNarrow ? 2 : 3).filter((tick) => tick <= valueTop);

  const line = (key: "wacc" | "costOfEquity" | "afterTaxCostOfDebt") =>
    smoothPath(sorted.map((point) => [xOf(point.debtRatio), yRate(point[key])] as const));
  const waccLine = line("wacc");
  const firstX = xOf(sorted[0].debtRatio);
  const lastX = xOf(sorted[sorted.length - 1].debtRatio);
  const waccArea = `${waccLine}L${lastX},${curveHeight - BOTTOM}L${firstX},${curveHeight - BOTTOM}Z`;
  const selectedX = xOf(current.debt);
  const todayX = xOf(start);
  const barWidth = Math.min(isNarrow ? 20 : 28, band * 0.5);
  const showWaccSvg = !isNarrow || portraitPanel !== "value";
  const showValueSvg = !isNarrow || portraitPanel !== "wacc";
  const atOptimal = optimal !== null && Math.abs(current.debt - optimal.debtRatio) < 1e-6;

  const curveLabel =
    `WACC by debt ratio for ${firmName}: ` +
    sorted.map((point) => `${pct(point.debtRatio)} debt ${pct(point.wacc)}`).join(", ") +
    (optimal ? `. Lowest WACC ${pct(optimal.wacc)} at ${pct(optimal.debtRatio)} debt.` : ".");
  const valueLabel =
    `Firm value by debt ratio for ${firmName}: ` +
    sorted.map((point) => `${pct(point.debtRatio)} debt ${formatNumber(point.firmValue)} (${point.creditRating})`).join(", ") +
    ".";

  const resetAction = (
    <button
      type="button"
      className={buttonClass("secondary", "py-2 @md:py-1 text-[12.5px]")}
      disabled={!changed}
      onClick={() => commitDebt(start, "slider_change")}
    >
      <RotateCcw aria-hidden className="size-3.5" />
      Reset
    </button>
  );

  return (
    <WidgetCard
      name="CapitalStructureCurveChart"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={experimentPrompt.trim() || GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={subtitle} accent={GUIDE.accent} />}
    >
      <div ref={containerRef} className="flex min-w-0 flex-col gap-4">
      <p className="text-[13px] text-[var(--muted)]">
        {firmName}: debt ratio today {pct(currentDebtRatio)}
        {today ? `, WACC ${pct(today.wacc)}` : ""} · value with no debt {formatNumber(unleveredValue)}
      </p>

      <div className="flex flex-col gap-2">
        <ChartSlider
          id={`${idBase}-debt`}
          label="Debt ratio"
          value={current.debt}
          min={low}
          max={high}
          step={debtStep}
          unit="%"
          accent="debt"
          baselineValue={start}
          showSteppers
          valueText={
            selected
              ? `${pct(selected.debtRatio)} debt, WACC ${pct(selected.wacc)}, rating ${selected.creditRating}`
              : pct(current.debt)
          }
          onChange={(next) => commitDebt(next, "slider_change")}
        />
        {optimal ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={atOptimal}
              onClick={() => commitDebt(optimal.debtRatio, "scenario_select")}
              className={buttonClass("secondary", "min-h-[44px] @md:min-h-8 h-auto px-3 py-2 @md:py-1 text-[12.5px]")}
            >
              <Star aria-hidden className="size-3.5 text-fin-debt-ink" />
              Jump to Optimal ★ ({pct(optimal.debtRatio)})
            </button>
            {isNarrow ? (
              <div
                role="group"
                aria-label="Chart panels"
                className="lg-glass-segment inline-flex items-center gap-1 rounded-[10px] p-1"
              >
                {(
                  [
                    ["both", "Both"],
                    ["wacc", "WACC"],
                    ["value", "Firm Value"],
                  ] as const
                ).map(([key, labelText]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={portraitPanel === key}
                    onClick={() => {
                      triggerHaptic("selection");
                      setPortraitPanel(key);
                    }}
                    className={cn(
                      "min-h-[44px] rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[140ms]",
                      portraitPanel === key
                        ? "lg-glass-segment-active text-[var(--ink)]"
                        : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                    )}
                  >
                    {labelText}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {selected && today ? (
        <div aria-live="polite" className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
          <MetricTile label="Debt ratio" accent="debt" testId="curve-debt">
            {pct(selected.debtRatio)}
          </MetricTile>
          <MetricTile label="WACC" accent="risk" testId="curve-wacc">
            {pct(selected.wacc)}
            <DeltaBadge
              delta={selected.wacc - today.wacc}
              unit=" pts"
              label="vs. today"
              lowerIsBetter
            />
          </MetricTile>
          <MetricTile label="Firm value" accent="cash" testId="curve-value">
            {formatNumber(selected.firmValue, 1)}
            <DeltaBadge
              delta={relativeChange(selected.firmValue, today.firmValue)}
              unit="%"
              label="vs. today"
              digits={1}
            />
          </MetricTile>
          <MetricTile label="Credit rating" accent={curve.ratingChanged ? "risk" : "equity"} testId="curve-rating">
            {selected.creditRating}
            {curve.ratingChanged ? (
              <span className="text-[11.5px] font-medium text-[var(--muted)]">from {today.creditRating}</span>
            ) : null}
          </MetricTile>
        </div>
      ) : null}

      {curve.ratingChanged && selected && today ? (
        <p
          data-testid="curve-rating-cliff"
          className={cn(
            "flex items-start gap-2 rounded-[12px] border px-3.5 py-2.5 text-[13px] text-[var(--ink)]",
            ACCENT_CLASS.risk.soft,
          )}
        >
          <TriangleAlert aria-hidden className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
          <span>
            Rating cliff: at {pct(selected.debtRatio)} debt the rating moves from {today.creditRating} to{" "}
            {selected.creditRating}, and the cost of debt jumps with it.
          </span>
        </p>
      ) : null}

      <ChartScroller minWidth={isNarrow ? undefined : Math.max(WIDTH, GUTTER + RIGHT + sorted.length * COLUMN_MIN)}>
        <div ref={scrubRef} {...scrubProps} className="relative">
          {scrubbing && selected ? (
            <div
              data-testid="curve-scrub-callout"
              className="pointer-events-none sticky left-2 top-0 z-20 mb-1.5 inline-flex flex-wrap items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--paper)] px-3 py-1 font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)] shadow-xs"
            >
              <span>{pct(selected.debtRatio)} debt</span>
              <span className="text-fin-risk-ink">WACC {pct(selected.wacc)}</span>
              <span className="text-fin-cash-ink">Val {formatNumber(selected.firmValue, 1)}</span>
              <span className="text-[var(--muted)]">{selected.creditRating}</span>
            </div>
          ) : null}
          {showWaccSvg ? (
            <>
              <p aria-hidden className={cn("pb-1 pl-1", sectionLabelClass())}>
                Cost of capital (%)
              </p>
              <svg
                role="img"
                aria-label={curveLabel}
                viewBox={`0 0 ${svgWidth} ${curveHeight}`}
                className="block h-auto w-full overflow-visible"
                data-chart="wacc-curve"
              >
                {rateTicks.map((tick) => (
                  <g key={tick}>
                    <line x1={gutter} x2={svgWidth - right} y1={yRate(tick)} y2={yRate(tick)} stroke="var(--rule)" />
                    <text
                      x={gutter - 6}
                      y={yRate(tick)}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fontSize="11"
                      fill="var(--muted)"
                      className="font-mono"
                    >
                      {formatNumber(tick, 1)}%
                    </text>
                  </g>
                ))}
                <path d={waccArea} fill="var(--fin-risk-bg)" opacity="0.85" data-area="wacc" />
                <path
                  d={line("costOfEquity")}
                  fill="none"
                  stroke="var(--fin-equity)"
                  strokeWidth="2"
                  data-line="cost-of-equity"
                />
                <path
                  d={line("afterTaxCostOfDebt")}
                  fill="none"
                  stroke="var(--fin-debt)"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  data-line="after-tax-cost-of-debt"
                />
                <path
                  d={waccLine}
                  fill="none"
                  stroke="var(--fin-risk)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  data-line="wacc"
                />
                {sorted.map((point) => {
                  const cx = xOf(point.debtRatio);
                  return (
                    <g
                      key={point.debtRatio}
                      className="cursor-pointer"
                      onClick={() => commitDebt(point.debtRatio, "scenario_select")}
                    >
                      <rect
                        x={cx - band / 2}
                        y={TOP}
                        width={band}
                        height={curveHeight - TOP - BOTTOM}
                        fill="transparent"
                        data-hit-column={point.debtRatio}
                      />
                      <circle
                        cx={cx}
                        cy={yRate(point.wacc)}
                        r="3.5"
                        fill="var(--paper)"
                        stroke="var(--fin-risk)"
                        strokeWidth="2"
                        data-point={point.debtRatio}
                      />
                    </g>
                  );
                })}
                <line
                  x1={todayX}
                  x2={todayX}
                  y1={TOP}
                  y2={curveHeight - BOTTOM}
                  stroke="var(--muted)"
                  strokeDasharray="3 3"
                  className="pointer-events-none"
                  data-marker="today"
                />
                <line
                  x1={selectedX}
                  x2={selectedX}
                  y1={TOP}
                  y2={curveHeight - BOTTOM}
                  stroke="var(--fin-debt)"
                  strokeWidth="1.5"
                  className="fin-geometry pointer-events-none"
                  data-marker="selected"
                />
                {selected ? (
                  <circle
                    cx={selectedX}
                    cy={yRate(selected.wacc)}
                    r="6"
                    fill="var(--fin-risk)"
                    stroke="var(--paper)"
                    strokeWidth="2"
                    className="fin-geometry pointer-events-none"
                    data-marker="selected-wacc"
                  />
                ) : null}
                {optimal ? (
                  <polygon
                    points={starPoints(xOf(optimal.debtRatio), Math.max(TOP + 10, yRate(optimal.wacc) - 16), 9)}
                    fill="var(--fin-debt)"
                    stroke="var(--paper)"
                    strokeWidth="1.5"
                    className="pointer-events-none"
                    data-marker="optimal"
                  />
                ) : null}
              </svg>
            </>
          ) : null}
          {showValueSvg ? (
            <>
              <p aria-hidden className={cn("pb-1 pl-1 pt-2", sectionLabelClass())}>
                Firm value
              </p>
              <svg
                role="img"
                aria-label={valueLabel}
                viewBox={`0 0 ${svgWidth} ${valueHeight}`}
                className="block h-auto w-full overflow-visible"
                data-chart="firm-value"
              >
                {valueTicks.map((tick) => (
                  <g key={tick}>
                    <line x1={gutter} x2={svgWidth - right} y1={yValue(tick)} y2={yValue(tick)} stroke="var(--rule)" />
                    <text
                      x={gutter - 6}
                      y={yValue(tick)}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fontSize="11"
                      fill="var(--muted)"
                      className="font-mono"
                    >
                      {formatCompactAxis(tick, 0)}
                    </text>
                  </g>
                ))}
                {sorted.map((point) => {
                  const isOptimal = optimal !== null && point.debtRatio === optimal.debtRatio;
                  const top = yValue(Math.max(0, point.firmValue));
                  const cx = xOf(point.debtRatio);
                  return (
                    <g
                      key={point.debtRatio}
                      className="cursor-pointer"
                      onClick={() => commitDebt(point.debtRatio, "scenario_select")}
                    >
                      <rect
                        x={cx - band / 2}
                        y={TOP}
                        width={band}
                        height={valueHeight - TOP - BOTTOM}
                        fill="transparent"
                        data-hit-column={point.debtRatio}
                      />
                      <rect
                        x={cx - barWidth / 2}
                        y={top}
                        width={barWidth}
                        height={Math.max(0, valueHeight - BOTTOM - top)}
                        rx="3"
                        fill={isOptimal ? "var(--fin-cash)" : "var(--fin-cash-border)"}
                        stroke={point.debtRatio === current.debt ? "var(--fin-debt)" : "none"}
                        strokeWidth="1.75"
                        className="fin-geometry"
                        data-bar="firm-value"
                        data-optimal={isOptimal ? "true" : undefined}
                      />
                    </g>
                  );
                })}
                {unleveredValue > 0 ? (
                  <line
                    x1={gutter}
                    x2={svgWidth - right}
                    y1={yValue(unleveredValue)}
                    y2={yValue(unleveredValue)}
                    stroke="var(--fin-equity)"
                    strokeDasharray="5 4"
                    className="pointer-events-none"
                    data-marker="unlevered-value"
                  />
                ) : null}
                {selected ? (
                  <circle
                    cx={selectedX}
                    cy={yValue(Math.max(0, selected.firmValue))}
                    r="5"
                    fill="var(--fin-debt)"
                    stroke="var(--paper)"
                    strokeWidth="2"
                    className="fin-geometry pointer-events-none"
                    data-marker="selected-value"
                  />
                ) : null}
                <line
                  x1={gutter}
                  x2={svgWidth - right}
                  y1={valueHeight - BOTTOM}
                  y2={valueHeight - BOTTOM}
                  stroke="var(--ink)"
                />
              </svg>
            </>
          ) : null}
        </div>
        <div
          className="pt-1.5"
          style={
            isNarrow
              ? undefined
              : {
                  paddingLeft: `${(gutter / svgWidth) * 100}%`,
                  paddingRight: `${(right / svgWidth) * 100}%`,
                }
          }
        >
          <div
            role="group"
            aria-label="Debt ratios"
            className={cn(
              "lg-glass-segment rounded-[10px] p-1",
              isNarrow
                ? "studio-scroll flex snap-x snap-mandatory gap-1.5 overflow-x-auto overscroll-x-contain"
                : "grid gap-1",
            )}
            style={
              isNarrow
                ? undefined
                : {
                    gridTemplateColumns: `repeat(${sorted.length}, minmax(0, 1fr))`,
                  }
            }
          >
            {sorted.map((point, index) => {
              const isOptimal = optimal !== null && point.debtRatio === optimal.debtRatio;
              const isSelected = point.debtRatio === current.debt;
              const isTransition = index > 0 && sorted[index - 1]?.creditRating !== point.creditRating;
              const accent = ratingAccent(point.creditRating);
              return (
                <button
                  key={point.debtRatio}
                  ref={(el) => {
                    if (el) pillRefs.current.set(point.debtRatio, el);
                    else pillRefs.current.delete(point.debtRatio);
                  }}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => commitDebt(point.debtRatio, "scenario_select")}
                  className={cn(
                    "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[7px] px-1.5 py-1.5 transition-all duration-[140ms] @md:min-h-[38px] @md:px-0.5 @md:py-1",
                    isNarrow ? "min-w-[58px] shrink-0 snap-center" : "min-w-0",
                    isSelected
                      ? "lg-glass-segment-active"
                      : "border border-transparent [@media(hover:hover)]:hover:bg-[var(--paper)]/50",
                  )}
                >
                  <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
                    {formatNumber(point.debtRatio)}%
                  </span>
                  <span
                    className={cn(
                      "inline-flex max-w-full items-center gap-1 truncate font-mono text-[10px] font-semibold leading-[1.4]",
                      isSelected || isTransition
                        ? cn("fin-pill-glass border px-1.5", ACCENT_CLASS[accent].pill)
                        : "text-[var(--muted)]",
                    )}
                  >
                    {!(isSelected || isTransition) ? (
                      <span
                        aria-hidden
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: finColor(accent) }}
                      />
                    ) : null}
                    <span className="truncate">{point.creditRating}</span>
                  </span>
                  {isOptimal ? <span className="sr-only">(lowest WACC)</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      </ChartScroller>

      <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)]">
        <LegendItem color="var(--fin-risk)" label="WACC" />
        <LegendItem color="var(--fin-equity)" label="Cost of equity" />
        <LegendItem color="var(--fin-debt)" label="After-tax cost of debt" />
        <LegendItem color="var(--fin-cash)" label="Firm value" />
        <LegendItem color="var(--muted)" label="Today" dashed />
        {optimal ? <LegendItem color="var(--fin-debt)" label="Optimal ★" /> : null}
      </ul>

      {optimal ? (
        <p className="text-[13.5px] text-[var(--ink)]" data-testid="curve-optimal">
          The WACC is lowest, {pct(optimal.wacc)}, at a {pct(optimal.debtRatio)} debt ratio ({optimal.creditRating}{" "}
          rating), where firm value is {formatNumber(optimal.firmValue, 1)}.
        </p>
      ) : null}

      <WidgetInteractionBar
        interaction={interaction}
        accent="debt"
        secondaryAction={resetAction}
      />
      </div>
    </WidgetCard>
  );
}

/**
 * The color of a credit rating: investment grade (AAA to BBB, Aaa to Baa) emerald, BB and B (Ba and B)
 * amber, CCC and below coral. Notches (+, -, 1-3) are ignored.
 */
export function ratingAccent(rating: string): FinAccent {
  const grade = rating.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (/^(AAA|AA|A|BBB|BAA)$/.test(grade)) return "cash";
  if (/^(BB|BA|B)$/.test(grade)) return "debt";
  return "risk";
}

function pointOutputs(point: CurvePoint): Record<string, number | string> {
  return {
    wacc: point.wacc,
    costOfEquity: point.costOfEquity,
    afterTaxCostOfDebt: point.afterTaxCostOfDebt,
    firmValue: point.firmValue,
    creditRating: point.creditRating,
  };
}

function curveSummary(selected: CurvePoint, today: CurvePoint, ratingChanged: boolean): string {
  const waccChange = selected.wacc - today.wacc;
  const wacc =
    Math.abs(waccChange) < 0.005
      ? `WACC stays at ${pct(selected.wacc)}`
      : `WACC ${waccChange < 0 ? "fell" : "rose"} to ${pct(selected.wacc)} (${waccChange < 0 ? "−" : "+"}${formatNumber(
          Math.abs(waccChange),
        )} pts vs. today's ${pct(today.debtRatio)} mix)`;
  const valueChange = relativeChange(selected.firmValue, today.firmValue);
  const value =
    valueChange === null || Math.abs(valueChange) < 0.05
      ? `firm value ${formatNumber(selected.firmValue, 1)}`
      : `firm value ${valueChange > 0 ? "rose" : "fell"} to ${formatNumber(selected.firmValue, 1)} (${
          valueChange > 0 ? "+" : "−"
        }${formatNumber(Math.abs(valueChange), 1)}%)`;
  const rating = ratingChanged
    ? `rating ${selected.creditRating} (was ${today.creditRating})`
    : `rating ${selected.creditRating}`;
  return `You moved the debt ratio to ${pct(selected.debtRatio)} → ${wacc}, ${value}, ${rating}.`;
}

function LegendItem({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      {dashed ? (
        <span aria-hidden className="w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : (
        <span aria-hidden className="h-[3px] w-4 rounded-full" style={{ backgroundColor: color }} />
      )}
      {label}
    </li>
  );
}
