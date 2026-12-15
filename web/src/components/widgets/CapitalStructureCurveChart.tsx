import { useId, useState } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import type { CapitalStructureCurveChartProps } from "@/lib/a2ui/schemas";
import { computeCapitalStructureCurve, type CurvePoint } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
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
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = CapitalStructureCurveChartProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.CapitalStructureCurveChart;

const WIDTH = 560;
const GUTTER = 56;
const RIGHT = 12;
const CURVE_HEIGHT = 220;
const VALUE_HEIGHT = 140;
const TOP = 14;
const BOTTOM = 12;
const COLUMN_MIN = 58;

/** The x position of a debt ratio: each listed point sits at the centre of its column, linear in between. */
export function debtRatioX(points: readonly CurvePoint[], debtRatio: number, band: number): number {
  const center = (index: number) => GUTTER + band * (index + 0.5);
  if (points.length === 0) return GUTTER;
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
  const sorted = [...points].sort((a, b) => a.debtRatio - b.debtRatio);
  const low = sorted[0]?.debtRatio ?? 0;
  const high = sorted[sorted.length - 1]?.debtRatio ?? 100;
  const start = Math.min(high, Math.max(low, currentDebtRatio));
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

  const band = (WIDTH - GUTTER - RIGHT) / sorted.length;
  const xOf = (debtRatio: number) => debtRatioX(sorted, debtRatio, band);
  const [rateLow, rateHigh] = curve.rateDomain;
  const rateSpan = Math.max(rateHigh - rateLow, 1);
  const rateDomain: [number, number] = [Math.max(0, rateLow - rateSpan * 0.12), rateHigh + rateSpan * 0.12];
  const yRate = linearScale(rateDomain, [CURVE_HEIGHT - BOTTOM, TOP]);
  const rateTicks = niceTicks(rateDomain[0], rateDomain[1], 4).filter(
    (tick) => tick >= rateDomain[0] && tick <= rateDomain[1],
  );
  const valueTop = Math.max(curve.valueDomain[1], unleveredValue, 1) * 1.1;
  const yValue = linearScale([0, valueTop], [VALUE_HEIGHT - BOTTOM, TOP]);
  const valueTicks = niceTicks(0, valueTop, 3).filter((tick) => tick <= valueTop);

  const line = (key: "wacc" | "costOfEquity" | "afterTaxCostOfDebt") =>
    smoothPath(sorted.map((point) => [xOf(point.debtRatio), yRate(point[key])] as const));
  const waccLine = line("wacc");
  const firstX = xOf(sorted[0].debtRatio);
  const lastX = xOf(sorted[sorted.length - 1].debtRatio);
  const waccArea = `${waccLine}L${lastX},${CURVE_HEIGHT - BOTTOM}L${firstX},${CURVE_HEIGHT - BOTTOM}Z`;
  const selectedX = xOf(current.debt);
  const todayX = xOf(start);
  const barWidth = Math.min(28, band * 0.5);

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
      className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
      disabled={!changed}
      onClick={() => update({ debt: start, method: "slider_change" })}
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
      <p className="text-[13px] text-[var(--muted)]">
        {firmName}: debt ratio today {pct(currentDebtRatio)}
        {today ? `, WACC ${pct(today.wacc)}` : ""} · value with no debt {formatNumber(unleveredValue)}
      </p>

      <ChartSlider
        id={`${idBase}-debt`}
        label="Debt ratio"
        value={current.debt}
        min={low}
        max={high}
        step={high - low <= 20 ? 0.5 : 1}
        unit="%"
        accent="debt"
        baselineValue={start}
        valueText={
          selected
            ? `${pct(selected.debtRatio)} debt, WACC ${pct(selected.wacc)}, rating ${selected.creditRating}`
            : pct(current.debt)
        }
        onChange={(next) => update({ debt: next, method: "slider_change" })}
      />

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

      <ChartScroller minWidth={Math.max(WIDTH, GUTTER + RIGHT + sorted.length * COLUMN_MIN)}>
        <p aria-hidden className={cn("pb-1 pl-1", sectionLabelClass())}>
          Cost of capital (%)
        </p>
        <svg
          role="img"
          aria-label={curveLabel}
          viewBox={`0 0 ${WIDTH} ${CURVE_HEIGHT}`}
          className="block h-auto w-full overflow-visible"
          data-chart="wacc-curve"
        >
          {rateTicks.map((tick) => (
            <g key={tick}>
              <line x1={GUTTER} x2={WIDTH - RIGHT} y1={yRate(tick)} y2={yRate(tick)} stroke="var(--rule)" />
              <text
                x={GUTTER - 8}
                y={yRate(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize="10"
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
          {sorted.map((point) => (
            <circle
              key={point.debtRatio}
              cx={xOf(point.debtRatio)}
              cy={yRate(point.wacc)}
              r="3.5"
              fill="var(--paper)"
              stroke="var(--fin-risk)"
              strokeWidth="2"
              className="cursor-pointer"
              data-point={point.debtRatio}
              onClick={() => update({ debt: point.debtRatio, method: "scenario_select" })}
            />
          ))}
          <line
            x1={todayX}
            x2={todayX}
            y1={TOP}
            y2={CURVE_HEIGHT - BOTTOM}
            stroke="var(--muted)"
            strokeDasharray="3 3"
            data-marker="today"
          />
          <line
            x1={selectedX}
            x2={selectedX}
            y1={TOP}
            y2={CURVE_HEIGHT - BOTTOM}
            stroke="var(--fin-debt)"
            strokeWidth="1.5"
            className="fin-geometry"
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
              className="fin-geometry"
              data-marker="selected-wacc"
            />
          ) : null}
          {optimal ? (
            <polygon
              points={starPoints(xOf(optimal.debtRatio), Math.max(TOP + 10, yRate(optimal.wacc) - 16), 9)}
              fill="var(--fin-debt)"
              stroke="var(--paper)"
              strokeWidth="1.5"
              data-marker="optimal"
            />
          ) : null}
        </svg>
        <p aria-hidden className={cn("pb-1 pl-1 pt-2", sectionLabelClass())}>
          Firm value
        </p>
        <svg
          role="img"
          aria-label={valueLabel}
          viewBox={`0 0 ${WIDTH} ${VALUE_HEIGHT}`}
          className="block h-auto w-full overflow-visible"
          data-chart="firm-value"
        >
          {valueTicks.map((tick) => (
            <g key={tick}>
              <line x1={GUTTER} x2={WIDTH - RIGHT} y1={yValue(tick)} y2={yValue(tick)} stroke="var(--rule)" />
              <text
                x={GUTTER - 8}
                y={yValue(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize="10"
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
            return (
              <rect
                key={point.debtRatio}
                x={xOf(point.debtRatio) - barWidth / 2}
                y={top}
                width={barWidth}
                height={Math.max(0, VALUE_HEIGHT - BOTTOM - top)}
                rx="3"
                fill={isOptimal ? "var(--fin-cash)" : "var(--fin-cash-border)"}
                stroke={point.debtRatio === current.debt ? "var(--fin-debt)" : "none"}
                strokeWidth="1.75"
                className="fin-geometry cursor-pointer"
                data-bar="firm-value"
                data-optimal={isOptimal ? "true" : undefined}
                onClick={() => update({ debt: point.debtRatio, method: "scenario_select" })}
              />
            );
          })}
          {unleveredValue > 0 ? (
            <line
              x1={GUTTER}
              x2={WIDTH - RIGHT}
              y1={yValue(unleveredValue)}
              y2={yValue(unleveredValue)}
              stroke="var(--fin-equity)"
              strokeDasharray="5 4"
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
              className="fin-geometry"
              data-marker="selected-value"
            />
          ) : null}
          <line
            x1={GUTTER}
            x2={WIDTH - RIGHT}
            y1={VALUE_HEIGHT - BOTTOM}
            y2={VALUE_HEIGHT - BOTTOM}
            stroke="var(--ink)"
          />
        </svg>
        <div
          className="pt-1.5"
          style={{
            paddingLeft: `${(GUTTER / WIDTH) * 100}%`,
            paddingRight: `${(RIGHT / WIDTH) * 100}%`,
          }}
        >
          <div
            role="group"
            aria-label="Debt ratios"
            className="lg-glass-segment grid gap-1 rounded-[10px] p-1"
            style={{
              gridTemplateColumns: `repeat(${sorted.length}, minmax(0, 1fr))`,
            }}
          >
            {sorted.map((point, index) => {
              const isOptimal = optimal !== null && point.debtRatio === optimal.debtRatio;
              const isSelected = point.debtRatio === current.debt;
              const isTransition = index > 0 && sorted[index - 1]?.creditRating !== point.creditRating;
              const accent = ratingAccent(point.creditRating);
              return (
                <button
                  key={point.debtRatio}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => update({ debt: point.debtRatio, method: "scenario_select" })}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-0.5 rounded-[7px] px-0.5 py-1 transition-all duration-[140ms]",
                    isSelected
                      ? "lg-glass-segment-active"
                      : "border border-transparent hover:bg-[var(--paper)]/50 dark:hover:bg-[var(--wash)]/60",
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

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span aria-hidden className="h-[3px] w-4 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </li>
  );
}
