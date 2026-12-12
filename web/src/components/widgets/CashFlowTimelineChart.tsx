import { useId, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { CashFlowTimelineChartProps } from "@/lib/a2ui/schemas";
import { computeCashFlowTimeline, type CashFlowTimeline } from "@/lib/finance/calculators";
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
  paddedDomain,
  relativeChange,
} from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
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

type Props = CashFlowTimelineChartProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.CashFlowTimelineChart;

// Drawing geometry (SVG user units; the chart never renders narrower than WIDTH CSS pixels on wide panes).
const WIDTH = 560;
const HEIGHT = 230;
const GUTTER = 56; // y-axis labels
const RIGHT = 10;
const PORTRAIT_WIDTH = 340;
const PORTRAIT_HEIGHT = 195;
const PORTRAIT_GUTTER = 40;
const PORTRAIT_RIGHT = 8;
const TOP = 12;
const BOTTOM = 10;
const COLUMN_MIN = 64;

/** What a column stands for: the outflow spent today, an operating cash flow, a negative one, or the terminal value. */
export type TimelineColumnKind = "outflow" | "operating" | "negative" | "terminal";

export type TimelineColumn = {
  label: string;
  year: number;
  kind: TimelineColumnKind;
  nominal: number | null;
  presentValue: number | null;
  /** The final-year cash flow the terminal value grows from (terminal column only). */
  cashFlow: number;
};

/** The chart's columns: the year-0 outflow (when there is one), then every period of the timeline. */
export function timelineColumns(
  timeline: CashFlowTimeline,
  initialOutflow: number,
  periods: CashFlowTimelineChartProps["periods"],
): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  const outflow = Math.abs(initialOutflow);
  if (outflow > 0) {
    columns.push({
      label: "Today",
      year: 0,
      kind: "outflow",
      nominal: -outflow,
      presentValue: -outflow,
      cashFlow: -outflow,
    });
  }
  timeline.bars.forEach((bar, index) => {
    const kind: TimelineColumnKind = bar.isTerminal
      ? "terminal"
      : (bar.nominal ?? 0) < 0
        ? "negative"
        : "operating";
    columns.push({
      label: bar.label || `Year ${bar.year}`,
      year: bar.year,
      kind,
      nominal: bar.nominal,
      presentValue: bar.presentValue,
      cashFlow: periods[index]?.cashFlow ?? 0,
    });
  });
  return columns;
}

/** The pale nominal bar and the vivid present-value bar of each kind of column (SPEC 6.4). */
export const TIMELINE_COLORS: Record<TimelineColumnKind, { nominal: string; presentValue: string; accent: FinAccent }> = {
  operating: { nominal: "var(--fin-equity-border)", presentValue: "var(--fin-cash)", accent: "cash" },
  terminal: { nominal: "var(--fin-growth-border)", presentValue: "var(--fin-growth)", accent: "growth" },
  negative: { nominal: "var(--fin-risk-border)", presentValue: "var(--fin-risk)", accent: "risk" },
  outflow: { nominal: "var(--fin-risk-border)", presentValue: "var(--fin-risk)", accent: "risk" },
};

const pct = (value: number) => `${formatNumber(value)}%`;

/** The discounting math of one column, in words and numbers: CF / (1 + r)^t. */
export function columnMath(column: TimelineColumn, rate: number, growth: number, unit: string): string {
  const u = unit ? ` ${unit}` : "";
  const factor = `(1 + ${pct(rate)})^${column.year}`;
  if (column.kind === "outflow") {
    return `${column.label}: the initial outflow of ${formatNumber(Math.abs(column.cashFlow))}${u} is spent now, so it counts in full: present value ${formatNumber(column.presentValue ?? 0)}${u}.`;
  }
  if (column.kind === "terminal") {
    if (column.nominal === null || column.presentValue === null) {
      return `${column.label}: the terminal value is not defined, because terminal growth (${pct(growth)}) is not below the discount rate (${pct(rate)}).`;
    }
    return `${column.label}: terminal value = ${formatNumber(column.cashFlow)} × (1 + ${pct(growth)}) ÷ (${pct(rate)} − ${pct(growth)}) = ${formatNumber(column.nominal)}${u}; present value = ${formatNumber(column.nominal)} ÷ ${factor} = ${formatNumber(column.presentValue)}${u}.`;
  }
  if (column.nominal === null || column.presentValue === null) {
    return `${column.label}: this cash flow cannot be discounted at a rate of ${pct(rate)}.`;
  }
  return `${column.label}: present value = ${formatNumber(column.nominal)} ÷ ${factor} = ${formatNumber(column.presentValue)}${u}.`;
}

type ChartState = { basis: string; rate: number; growth: number; active: number | null };

/**
 * Each year's cash flow beside what it is worth today, with live discount-rate and terminal-growth sliders
 * that recompute every present value, the total and the terminal value's share (pure SVG).
 */
export function CashFlowTimelineChart({
  title,
  subtitle,
  unit,
  discountRate,
  terminalGrowth,
  initialOutflow,
  periods,
  experimentPrompt,
  onAction,
}: Props) {
  const idBase = useId();
  const { ref: containerRef, isNarrow } = useNarrowContainer<HTMLDivElement>(448);
  const colButtonRefs = useRef(new Map<number, HTMLButtonElement>());
  const basis = `${discountRate}|${terminalGrowth}|${initialOutflow}|${periods.length}`;
  const fresh = (): ChartState => ({ basis, rate: discountRate, growth: terminalGrowth, active: null });
  const [state, setState] = useState<ChartState>(fresh);
  const [hovered, setHovered] = useState<number | null>(null);
  const current = state.basis === basis ? state : fresh();
  const update = (patch: Partial<ChartState>) =>
    setState((previous) => ({ ...(previous.basis === basis ? previous : fresh()), ...patch }));

  const { rate, growth, active } = current;
  const hasTerminal = periods.some((period, index) => period.isTerminal === true && index === periods.length - 1);
  const timeline = computeCashFlowTimeline({ discountRate: rate, terminalGrowth: growth, initialOutflow, periods });
  const baseline = computeCashFlowTimeline({ discountRate, terminalGrowth, initialOutflow, periods });
  const columns = timelineColumns(timeline, initialOutflow, periods);
  const changed = rate !== discountRate || growth !== terminalGrowth;
  const outflow = Math.abs(initialOutflow) > 0;
  const fitPortrait = isNarrow && columns.length <= 7;
  const svgWidth = fitPortrait ? PORTRAIT_WIDTH : WIDTH;
  const svgHeight = fitPortrait ? PORTRAIT_HEIGHT : HEIGHT;
  const gutter = fitPortrait ? PORTRAIT_GUTTER : GUTTER;
  const right = fitPortrait ? PORTRAIT_RIGHT : RIGHT;

  const updateRateOrGrowth = (nextRate: number, nextGrowth: number) => {
    const wasUndefined = hasTerminal && rate <= growth;
    const willBeUndefined = hasTerminal && nextRate <= nextGrowth;
    if (!wasUndefined && willBeUndefined) {
      triggerHaptic("error");
    } else if (
      (nextRate !== rate && Math.abs(nextRate - discountRate) < 1e-6) ||
      (nextGrowth !== growth && Math.abs(nextGrowth - terminalGrowth) < 1e-6)
    ) {
      triggerHaptic("baseline_snap");
    } else if (
      Math.floor(nextRate) !== Math.floor(rate) ||
      Math.floor(nextGrowth) !== Math.floor(growth)
    ) {
      triggerHaptic("selection");
    }
    update({ rate: nextRate, growth: nextGrowth });
  };

  const selectColumn = (index: number, fireHaptic = true) => {
    if (fireHaptic && active !== index) triggerHaptic("selection");
    update({ active: index });
  };

  const { ref: scrubRef, scrubProps } = useChartScrub<HTMLDivElement>({
    count: columns.length,
    paddingLeft: gutter,
    paddingRight: right,
    disabled: columns.length === 0,
    onScrub: (index) => selectColumn(index, false),
  });

  // Value axis over every drawn bar (zero included).
  const drawn = columns.flatMap((column) => [column.nominal, column.presentValue]).filter(
    (value): value is number => value !== null,
  );
  const domain = paddedDomain(drawn);
  const y = linearScale(domain, [svgHeight - BOTTOM, TOP]);
  const ticks = niceTicks(domain[0], domain[1], fitPortrait ? 3 : 4).filter(
    (tick) => tick >= domain[0] && tick <= domain[1],
  );
  const plotWidth = svgWidth - gutter - right;
  const band = columns.length ? plotWidth / columns.length : plotWidth;
  const barWidth = Math.min(fitPortrait ? 18 : 26, band * 0.32);
  const zero = y(0);

  const bar = (value: number | null, x: number) => {
    if (value === null) return null;
    const top = Math.min(y(value), zero);
    const height = Math.max(Math.abs(y(value) - zero), value === 0 ? 0 : 1);
    return { x, y: top, width: barWidth, height };
  };

  const share = timeline.terminalShare;
  const report: InteractionReport | null = changed
    ? {
        widget: "CashFlowTimelineChart",
        interactionType: "slider_change",
        summary: timelineSummary({
          rate,
          growth,
          hasTerminal,
          total: timeline.totalPresentValue,
          baseTotal: baseline.totalPresentValue,
          share,
          unit,
        }),
        inputs: hasTerminal ? { discountRate: rate, terminalGrowth: growth } : { discountRate: rate },
        outputs: {
          enterpriseValue: timeline.totalPresentValue,
          terminalValueShare: share,
          ...(outflow ? { netPresentValue: timeline.netPresentValue } : {}),
        },
        baselineOutputs: {
          enterpriseValue: baseline.totalPresentValue,
          terminalValueShare: baseline.terminalShare,
          ...(outflow ? { netPresentValue: baseline.netPresentValue } : {}),
        },
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);
  const terminalIndex = columns.findIndex((column) => column.kind === "terminal");
  const defaultPreviewIndex =
    terminalIndex !== -1 ? terminalIndex : columns.findIndex((column) => column.kind === "operating");
  const shownIndex = hovered ?? active ?? (defaultPreviewIndex >= 0 ? defaultPreviewIndex : null);
  const shownColumn = shownIndex !== null ? columns[shownIndex] ?? null : null;

  const total = timeline.totalPresentValue;
  const ariaLabel =
    `Cash flow timeline at a ${pct(rate)} discount rate: ` +
    columns
      .map(
        (column) =>
          `${column.label} ${column.nominal === null ? "not defined" : formatNumber(column.nominal)} now worth ${
            column.presentValue === null ? "not defined" : formatNumber(column.presentValue)
          }`,
      )
      .join("; ") +
    `. Total present value ${total === null ? "not defined" : formatNumber(total)}${unit ? ` ${unit}` : ""}.`;

  const maxUndefH = (svgHeight - TOP - BOTTOM) * 0.35;
  const undefY = Math.max(TOP, zero - maxUndefH);
  const undefH = Math.max(18, Math.min(maxUndefH, svgHeight - BOTTOM - undefY));

  const resetAction = (
    <button
      type="button"
      className={buttonClass("secondary", "py-2 @md:py-1 text-[12.5px]")}
      disabled={!changed}
      onClick={() => {
        triggerHaptic("baseline_snap");
        update({ rate: discountRate, growth: terminalGrowth });
      }}
    >
      <RotateCcw aria-hidden className="size-3.5" />
      Reset to lesson values
    </button>
  );

  return (
    <WidgetCard
      name="CashFlowTimelineChart"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={experimentPrompt.trim() || GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={subtitle} accent={GUIDE.accent} />}
    >
      <div ref={containerRef} className="flex min-w-0 flex-col gap-4">
        <div className="order-3 grid grid-cols-1 gap-3 @md:order-1 @md:grid-cols-2">
          <ChartSlider
            id={`${idBase}-rate`}
            label="Discount rate"
            value={rate}
            min={Math.min(0, discountRate)}
            max={Math.max(25, Math.ceil(discountRate + 10))}
            step={0.25}
            unit="%"
            accent="cash"
            baselineValue={discountRate}
            showSteppers
            onChange={(next) => updateRateOrGrowth(next, growth)}
          />
          {hasTerminal ? (
            <ChartSlider
              id={`${idBase}-growth`}
              label="Terminal growth"
              value={growth}
              min={Math.min(-3, Math.floor(terminalGrowth - 3))}
              max={Math.max(10, Math.ceil(terminalGrowth + 5))}
              step={0.25}
              unit="%"
              accent="growth"
              baselineValue={terminalGrowth}
              showSteppers
              onChange={(next) => updateRateOrGrowth(rate, next)}
            />
          ) : null}
        </div>

        <div aria-live="polite" className="order-1 grid grid-cols-2 gap-2.5 @md:order-2 @lg:grid-cols-3 @lg:gap-3">
          <MetricTile
            label="Value today"
            accent="cash"
            testId="timeline-total"
            size="lg"
            className={outflow && hasTerminal ? "col-span-2 @lg:col-span-1" : undefined}
          >
            {total === null ? (
              <span className="text-[13.5px] font-medium text-fin-risk-ink">not defined</span>
            ) : (
              <span>
                {formatNumber(total)}
                {unit ? <span className="ml-1 text-[12px] font-normal text-[var(--muted)]">{unit}</span> : null}
              </span>
            )}
            <DeltaBadge
              delta={relativeChange(total, baseline.totalPresentValue)}
              unit="%"
              label="vs. lesson"
              digits={1}
            />
          </MetricTile>
          {outflow ? (
            <MetricTile label="Net present value" accent="equity" testId="timeline-npv">
              {timeline.netPresentValue === null ? "—" : formatNumber(timeline.netPresentValue)}
              <DeltaBadge
                delta={relativeChange(timeline.netPresentValue, baseline.netPresentValue)}
                unit="%"
                label="vs. lesson"
                digits={1}
              />
            </MetricTile>
          ) : null}
          {hasTerminal ? (
            <MetricTile label="Terminal value share" accent="growth" testId="timeline-tv-share">
              {share === null ? "—" : `${formatNumber(share, 1)}%`}
              <DeltaBadge
                delta={share !== null && baseline.terminalShare !== null ? share - baseline.terminalShare : null}
                unit=" pts"
                label="vs. lesson"
                digits={1}
                lowerIsBetter
              />
            </MetricTile>
          ) : null}
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-3 @md:order-3">
          {isNarrow && columns.length > 7 && terminalIndex >= 0 ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  selectColumn(terminalIndex);
                  colButtonRefs.current.get(terminalIndex)?.scrollIntoView?.({ inline: "center", block: "nearest" });
                }}
                className={buttonClass("secondary", "min-h-[44px] px-3 py-1.5 text-[12px]")}
              >
                Jump to Terminal Value
              </button>
            </div>
          ) : null}
          {columns.length === 0 ? (
            <p className="text-[14px] text-[var(--muted)]">No cash flows to chart.</p>
          ) : (
            <ChartScroller
              minWidth={fitPortrait ? undefined : Math.max(WIDTH, GUTTER + RIGHT + columns.length * COLUMN_MIN)}
            >
              <div ref={scrubRef} {...scrubProps}>
                <p aria-hidden className={cn("pb-1 pl-1", sectionLabelClass())}>
                  Cash flow vs. present value{unit ? ` (${unit})` : ""}
                </p>
                <svg
                  role="img"
                  aria-label={ariaLabel}
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="block h-auto w-full overflow-visible"
                  data-chart="cash-flow-timeline"
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") setHovered(null);
                  }}
                >
                  {ticks.map((tick) => (
                    <g key={tick}>
                      <line
                        x1={gutter}
                        x2={svgWidth - right}
                        y1={y(tick)}
                        y2={y(tick)}
                        stroke="var(--rule)"
                        strokeWidth="1"
                      />
                      <text
                        x={gutter - 6}
                        y={y(tick)}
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
                  {columns.map((column, index) => {
                    const x = gutter + band * index;
                    const center = x + band / 2;
                    const colors = TIMELINE_COLORS[column.kind];
                    const nominal = bar(column.nominal, center - barWidth - 1.5);
                    const present = bar(column.presentValue, center + 1.5);
                    const isHighlighted = (hovered ?? active) === index;
                    return (
                      <g
                        key={`${index}-${column.label}`}
                        data-column={column.kind}
                        className="cursor-pointer"
                        onPointerEnter={(event) => {
                          if (event.pointerType === "mouse") setHovered(index);
                        }}
                        onClick={() => selectColumn(index)}
                      >
                        <rect
                          x={x + 2}
                          y={TOP}
                          width={Math.max(4, band - 4)}
                          height={svgHeight - TOP - BOTTOM}
                          rx="6"
                          fill={isHighlighted ? "var(--wash)" : "transparent"}
                        />
                        {nominal ? (
                          <rect
                            data-bar="nominal"
                            className="fin-geometry"
                            {...nominal}
                            rx="2"
                            fill={colors.nominal}
                          />
                        ) : null}
                        {present ? (
                          <rect
                            data-bar="present-value"
                            className="fin-geometry"
                            {...present}
                            rx="2"
                            fill={colors.presentValue}
                          />
                        ) : (
                          <rect
                            data-bar="undefined"
                            x={center - barWidth}
                            y={undefY}
                            width={barWidth * 2}
                            height={undefH}
                            rx="3"
                            fill="none"
                            stroke={colors.presentValue}
                            strokeDasharray="4 3"
                          />
                        )}
                      </g>
                    );
                  })}
                  <line
                    x1={gutter}
                    x2={svgWidth - right}
                    y1={zero}
                    y2={zero}
                    stroke="var(--ink)"
                    strokeWidth="1"
                    data-zero-line=""
                  />
                </svg>
              </div>
              <div
                className="pt-1.5"
                style={{
                  paddingLeft: `${(gutter / svgWidth) * 100}%`,
                  paddingRight: `${(right / svgWidth) * 100}%`,
                }}
              >
                <div
                  className="lg-glass-segment grid gap-1 rounded-[10px] p-1"
                  style={{
                    gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
                  }}
                >
                  {columns.map((column, index) => (
                    <button
                      key={`${index}-${column.label}`}
                      ref={(el) => {
                        if (el) colButtonRefs.current.set(index, el);
                        else colButtonRefs.current.delete(index);
                      }}
                      type="button"
                      aria-pressed={active === index}
                      onClick={() => selectColumn(index)}
                      onFocus={() => update({ active: index })}
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") setHovered(index);
                      }}
                      onPointerLeave={(event) => {
                        if (event.pointerType === "mouse") setHovered(null);
                      }}
                      className={cn(
                        "flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[7px] px-1 py-1.5 text-center transition-all duration-[140ms] @md:min-h-[40px] @md:py-1",
                        active === index
                          ? "lg-glass-segment-active"
                          : "border border-transparent [@media(hover:hover)]:hover:bg-[var(--paper)]/50",
                      )}
                    >
                      <span className="line-clamp-2 w-full break-words text-[11.5px] font-medium leading-tight text-[var(--ink)]">
                        {column.label}
                      </span>
                      <span
                        className="font-mono text-[11px] font-semibold tabular-nums"
                        style={{ color: finColor(TIMELINE_COLORS[column.kind].accent, "ink") }}
                      >
                        {column.presentValue === null ? "n/a" : formatNumber(column.presentValue, 1)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </ChartScroller>
          )}
        </div>

        <div className="order-4 flex min-w-0 flex-col gap-3">
          <Legend />

          {shownColumn ? (
            <p
              aria-live="polite"
              data-testid="timeline-math"
              className="fin-metric-tile px-3.5 py-2.5 font-mono text-[12px] leading-relaxed text-[var(--ink-2)]"
            >
              {columnMath(shownColumn, rate, growth, unit)}
            </p>
          ) : null}

          <WidgetInteractionBar
            interaction={interaction}
            accent="cash"
            secondaryAction={resetAction}
          />
        </div>
      </div>
    </WidgetCard>
  );
}

function timelineSummary({
  rate,
  growth,
  hasTerminal,
  total,
  baseTotal,
  share,
  unit,
}: {
  rate: number;
  growth: number;
  hasTerminal: boolean;
  total: number | null;
  baseTotal: number | null;
  share: number | null;
  unit: string;
}): string {
  const moved = hasTerminal
    ? `You set the discount rate to ${pct(rate)} and terminal growth to ${pct(growth)}`
    : `You set the discount rate to ${pct(rate)}`;
  if (total === null) {
    return `${moved} → the value today is not defined, because growth is not below the discount rate.`;
  }
  const u = unit ? ` ${unit}` : "";
  const change = relativeChange(total, baseTotal);
  const direction = change === null || change === 0 ? "is" : change > 0 ? "rose to" : "fell to";
  const versus =
    change === null || baseTotal === null
      ? ""
      : ` (${change > 0 ? "+" : change < 0 ? "−" : ""}${formatNumber(Math.abs(change), 1)}% vs. the lesson's ${formatNumber(baseTotal)})`;
  const tail = share === null ? "" : `; the terminal value is ${formatNumber(share, 1)}% of it`;
  return `${moved} → the value today ${direction} ${formatNumber(total)}${u}${versus}${tail}.`;
}

function Legend() {
  const items: { label: string; color: string }[] = [
    { label: "Cash flow", color: "var(--fin-equity-border)" },
    { label: "Present value", color: "var(--fin-cash)" },
    { label: "Terminal value", color: "var(--fin-growth)" },
    { label: "Outflow", color: "var(--fin-risk)" },
  ];
  return (
    <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)]">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
