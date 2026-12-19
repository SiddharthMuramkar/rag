"use client";

import { useMemo, useState } from "react";
import type { ChartSeries as ChartSeriesSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { asFiniteNumber, formatVisualValue, resolveComputed } from "../pointer";
import { SERIES_PALETTE } from "../tones";
import type { PrimitiveRenderContext } from "../types";
import {
  computeSafeDomain,
  computeWaterfallSteps,
  extractDistinctLabels,
  extractDistinctSeries,
  round2,
  scaleLinear,
  truncateSvgLabel,
  type ResolvedChartPoint,
} from "./chartGeometry";

export interface ChartSeriesProps {
  component: ChartSeriesSpec;
  ctx: PrimitiveRenderContext;
}

const SVG_W = 560;
const SVG_H = 220;
const PAD_LEFT = 48;
const PAD_RIGHT = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 38;
const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_H - PAD_TOP - PAD_BOTTOM;

function seriesColor(index: number): string {
  return SERIES_PALETTE[index % SERIES_PALETTE.length] ?? "var(--fin-equity)";
}

function GroupedSvg({
  points,
  seriesList,
  selectedIndex,
  onSelect,
}: {
  points: readonly ResolvedChartPoint[];
  seriesList: readonly string[];
  selectedIndex: number | null;
  onSelect: (idx: number) => void;
}) {
  const labels = extractDistinctLabels(points);
  const domain = computeSafeDomain(
    points.map((p) => p.value),
    true,
  );
  const zeroY = scaleLinear(0, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
  const groupSlotW = PLOT_W / Math.max(1, labels.length);
  const innerPad = Math.min(18, groupSlotW * 0.16);
  const usableGroupW = Math.max(8, groupSlotW - innerPad * 2);
  const barGap = seriesList.length > 1 ? 4 : 0;
  const barW = Math.max(
    6,
    Math.min(
      44,
      (usableGroupW - barGap * Math.max(0, seriesList.length - 1)) /
        Math.max(1, seriesList.length),
    ),
  );
  const clusterW = barW * seriesList.length + barGap * Math.max(0, seriesList.length - 1);

  return (
    <g>
      <line
        x1={PAD_LEFT}
        y1={zeroY}
        x2={SVG_W - PAD_RIGHT}
        y2={zeroY}
        stroke="var(--line-strong)"
        strokeWidth="1"
        data-zero-axis="true"
      />
      {labels.map((label, groupIdx) => {
        const groupCenterX = PAD_LEFT + groupSlotW * (groupIdx + 0.5);
        const startX = groupCenterX - clusterW / 2;
        return (
          <g key={`${label}-${groupIdx}`}>
            {seriesList.map((seriesName, sIdx) => {
              const match = points.find(
                (p) => p.label === label && p.series === seriesName,
              );
              if (!match) return null;
              const valY = scaleLinear(
                match.value,
                domain.min,
                domain.max,
                PAD_TOP + PLOT_H,
                PAD_TOP,
              );
              const barY = Math.min(valY, zeroY);
              const barH = Math.max(2, Math.abs(zeroY - valY));
              const x = round2(startX + sIdx * (barW + barGap));
              const fill =
                seriesList.length === 1
                  ? match.value < 0
                    ? "var(--fin-risk)"
                    : "var(--fin-equity)"
                  : seriesColor(sIdx);
              const isSelected = selectedIndex === match.index;
              return (
                <g key={`${label}-${seriesName}`}>
                  <rect
                    data-chart-bar="true"
                    x={x}
                    y={round2(barY)}
                    width={round2(barW)}
                    height={round2(barH)}
                    rx="4"
                    fill={fill}
                    fillOpacity={selectedIndex === null || isSelected ? 0.92 : 0.45}
                    stroke={isSelected ? "var(--ink)" : "none"}
                    strokeWidth={isSelected ? "1.5" : "0"}
                    className="cursor-pointer transition-opacity"
                    onClick={() => onSelect(match.index)}
                  />
                  <text
                    x={round2(x + barW / 2)}
                    y={round2(match.value >= 0 ? barY - 5 : barY + barH + 12)}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--muted)"
                  >
                    {truncateSvgLabel(match.formatted, 14)}
                  </text>
                </g>
              );
            })}
            <text
              x={round2(groupCenterX)}
              y={SVG_H - 12}
              textAnchor="middle"
              fontSize="11"
              fill="var(--ink-2)"
            >
              {truncateSvgLabel(label, 14)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function WaterfallSvg({
  points,
  selectedIndex,
  onSelect,
}: {
  points: readonly ResolvedChartPoint[];
  selectedIndex: number | null;
  onSelect: (idx: number) => void;
}) {
  const steps = computeWaterfallSteps(points);
  const bounds: number[] = [0];
  for (const s of steps) {
    bounds.push(s.start, s.end);
  }
  const domain = computeSafeDomain(bounds, true);
  const zeroY = scaleLinear(0, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
  const slotW = PLOT_W / Math.max(1, steps.length);
  const barW = Math.max(14, Math.min(54, slotW * 0.62));

  return (
    <g>
      <line
        x1={PAD_LEFT}
        y1={zeroY}
        x2={SVG_W - PAD_RIGHT}
        y2={zeroY}
        stroke="var(--line-strong)"
        strokeWidth="1"
        data-zero-axis="true"
      />
      {steps.map((step, idx) => {
        const cx = PAD_LEFT + slotW * (idx + 0.5);
        const x = round2(cx - barW / 2);
        const yStart = scaleLinear(step.start, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
        const yEnd = scaleLinear(step.end, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
        const topY = Math.min(yStart, yEnd);
        const h = Math.max(2, Math.abs(yEnd - yStart));
        const fill = step.isTotal
          ? step.point.value < 0
            ? "var(--fin-risk)"
            : "var(--fin-equity)"
          : step.point.value >= 0
            ? "var(--fin-cash)"
            : "var(--fin-risk)";
        const isSelected = selectedIndex === step.point.index;
        const nextStep = steps[idx + 1];
        const nextX = nextStep ? round2(PAD_LEFT + slotW * (idx + 1.5) - barW / 2) : null;

        return (
          <g key={`${step.point.label}-${idx}`}>
            {nextX !== null ? (
              <line
                data-waterfall-connector="true"
                x1={round2(x + barW)}
                y1={round2(yEnd)}
                x2={nextX}
                y2={round2(yEnd)}
                stroke="var(--line-strong)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            ) : null}
            <rect
              data-chart-bar="true"
              x={x}
              y={round2(topY)}
              width={round2(barW)}
              height={round2(h)}
              rx="4"
              fill={fill}
              fillOpacity={selectedIndex === null || isSelected ? 0.92 : 0.45}
              stroke={isSelected ? "var(--ink)" : "none"}
              strokeWidth={isSelected ? "1.5" : "0"}
              className="cursor-pointer transition-opacity"
              onClick={() => onSelect(step.point.index)}
            />
            <text
              x={round2(cx)}
              y={round2(step.point.value >= 0 ? topY - 5 : topY + h + 12)}
              textAnchor="middle"
              fontSize="10"
              fill="var(--muted)"
            >
              {truncateSvgLabel(step.point.formatted, 14)}
            </text>
            <text
              x={round2(cx)}
              y={SVG_H - 12}
              textAnchor="middle"
              fontSize="11"
              fill="var(--ink-2)"
            >
              {truncateSvgLabel(step.point.label, 14)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function DivergingSvg({
  points,
  selectedIndex,
  onSelect,
}: {
  points: readonly ResolvedChartPoint[];
  selectedIndex: number | null;
  onSelect: (idx: number) => void;
}) {
  const rowH = 34;
  const labelW = 148;
  const valuePad = 56;
  const barAreaW = SVG_W - labelW - valuePad - 20;
  const zeroX = round2(labelW + barAreaW / 2);
  const maxAbs = Math.max(1e-6, ...points.map((p) => Math.abs(p.value)));
  const totalH = Math.max(88, points.length * rowH + 24);

  return (
    <g>
      <line
        data-zero-axis="true"
        x1={zeroX}
        y1={12}
        x2={zeroX}
        y2={totalH - 12}
        stroke="var(--line-strong)"
        strokeWidth="1.2"
      />
      {points.map((pt, idx) => {
        const yCenter = 16 + idx * rowH + rowH / 2;
        const barH = 18;
        const rawW = (Math.abs(pt.value) / maxAbs) * (barAreaW / 2);
        const w = Math.max(2, round2(rawW));
        const x = pt.value >= 0 ? zeroX : round2(zeroX - w);
        const fill = pt.value >= 0 ? "var(--fin-cash)" : "var(--fin-risk)";
        const isSelected = selectedIndex === pt.index;
        const textX = pt.value >= 0 ? round2(x + w + 6) : round2(x - 6);

        return (
          <g key={`${pt.label}-${idx}`}>
            <text
              x={labelW - 10}
              y={round2(yCenter + 4)}
              textAnchor="end"
              fontSize="11.5"
              fill="var(--ink)"
            >
              {truncateSvgLabel(pt.label, 20)}
            </text>
            <rect
              data-chart-bar="true"
              x={x}
              y={round2(yCenter - barH / 2)}
              width={w}
              height={barH}
              rx="4"
              fill={fill}
              fillOpacity={selectedIndex === null || isSelected ? 0.9 : 0.45}
              stroke={isSelected ? "var(--ink)" : "none"}
              strokeWidth={isSelected ? "1.5" : "0"}
              className="cursor-pointer transition-opacity"
              onClick={() => onSelect(pt.index)}
            />
            <text
              x={textX}
              y={round2(yCenter + 4)}
              textAnchor={pt.value >= 0 ? "start" : "end"}
              fontSize="10.5"
              fill="var(--muted)"
            >
              {truncateSvgLabel(pt.formatted, 14)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function TimelineSvg({
  points,
  selectedIndex,
  onSelect,
}: {
  points: readonly ResolvedChartPoint[];
  selectedIndex: number | null;
  onSelect: (idx: number) => void;
}) {
  const domain = computeSafeDomain(
    points.map((p) => p.value),
    true,
  );
  const zeroY = scaleLinear(0, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
  const count = points.length;

  return (
    <g>
      <line
        data-zero-axis="true"
        x1={PAD_LEFT}
        y1={zeroY}
        x2={SVG_W - PAD_RIGHT}
        y2={zeroY}
        stroke="var(--line-strong)"
        strokeWidth="1.4"
      />
      {points.map((pt, idx) => {
        const cx =
          count === 1
            ? round2(PAD_LEFT + PLOT_W / 2)
            : round2(PAD_LEFT + (PLOT_W * idx) / (count - 1));
        const cy = scaleLinear(pt.value, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP);
        const stroke =
          pt.value > 0
            ? "var(--fin-cash)"
            : pt.value < 0
              ? "var(--fin-risk)"
              : "var(--fin-equity)";
        const isSelected = selectedIndex === pt.index;

        return (
          <g key={`${pt.label}-${idx}`}>
            <line
              data-timeline-stem="true"
              x1={cx}
              y1={round2(zeroY)}
              x2={cx}
              y2={round2(cy)}
              stroke={stroke}
              strokeWidth={isSelected ? "3" : "2.2"}
              strokeLinecap="round"
            />
            <circle
              data-chart-point="true"
              cx={cx}
              cy={round2(cy)}
              r={isSelected ? 6.5 : 5}
              fill={stroke}
              stroke="var(--paper)"
              strokeWidth="2"
              className="cursor-pointer"
              onClick={() => onSelect(pt.index)}
            />
            <text
              x={cx}
              y={round2(pt.value >= 0 ? cy - 10 : cy + 16)}
              textAnchor="middle"
              fontSize="10"
              fill="var(--muted)"
            >
              {truncateSvgLabel(pt.formatted, 14)}
            </text>
            <text
              x={cx}
              y={SVG_H - 12}
              textAnchor="middle"
              fontSize="11"
              fill="var(--ink-2)"
            >
              {truncateSvgLabel(pt.label, 12)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function LineCurveSvg({
  points,
  seriesList,
  selectedIndex,
  onSelect,
}: {
  points: readonly ResolvedChartPoint[];
  seriesList: readonly string[];
  selectedIndex: number | null;
  onSelect: (idx: number) => void;
}) {
  const labels = extractDistinctLabels(points);
  const labelIndexMap = new Map(labels.map((lbl, idx) => [lbl, idx]));
  const domain = computeSafeDomain(
    points.map((p) => p.value),
    false,
  );
  const zeroY =
    domain.min <= 0 && domain.max >= 0
      ? scaleLinear(0, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP)
      : null;

  const xForLabel = (label: string): number => {
    const idx = labelIndexMap.get(label) ?? 0;
    if (labels.length <= 1) return round2(PAD_LEFT + PLOT_W / 2);
    return round2(PAD_LEFT + (PLOT_W * idx) / (labels.length - 1));
  };

  return (
    <g>
      {zeroY !== null ? (
        <line
          data-zero-axis="true"
          x1={PAD_LEFT}
          y1={round2(zeroY)}
          x2={SVG_W - PAD_RIGHT}
          y2={round2(zeroY)}
          stroke="var(--line-strong)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      ) : null}

      {seriesList.map((seriesName, sIdx) => {
        const seriesPts = points.filter((p) => p.series === seriesName);
        const color = seriesColor(sIdx);
        const coords = seriesPts.map((pt) => ({
          pt,
          cx: xForLabel(pt.label),
          cy: scaleLinear(pt.value, domain.min, domain.max, PAD_TOP + PLOT_H, PAD_TOP),
        }));
        const polyPoints = coords.map((c) => `${c.cx},${c.cy}`).join(" ");

        return (
          <g key={seriesName}>
            {coords.length >= 2 ? (
              <polyline
                data-chart-line="true"
                points={polyPoints}
                fill="none"
                stroke={color}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {coords.map(({ pt, cx, cy }) => {
              const isSelected = selectedIndex === pt.index;
              return (
                <g key={`${seriesName}-${pt.label}-${pt.index}`}>
                  <circle
                    data-chart-point="true"
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 6.5 : 4.5}
                    fill={color}
                    stroke="var(--paper)"
                    strokeWidth="2"
                    className="cursor-pointer"
                    onClick={() => onSelect(pt.index)}
                  />
                  <text
                    x={cx}
                    y={round2(cy - 9)}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--muted)"
                  >
                    {truncateSvgLabel(pt.formatted, 14)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}

      {labels.map((label, idx) => (
        <text
          key={`${label}-${idx}`}
          x={xForLabel(label)}
          y={SVG_H - 12}
          textAnchor="middle"
          fontSize="11"
          fill="var(--ink-2)"
        >
          {truncateSvgLabel(label, 12)}
        </text>
      ))}
    </g>
  );
}

export function ChartSeries({ component, ctx }: ChartSeriesProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const resolvedPoints = useMemo<ResolvedChartPoint[]>(() => {
    return component.points.map((pt, idx) => {
      const raw = resolveComputed(ctx.dataModel, pt.value);
      const numeric = asFiniteNumber(raw) ?? 0;
      return {
        index: idx,
        label: pt.label,
        series: pt.series ?? "Value",
        rawSeries: pt.series,
        value: numeric,
        formatted: formatVisualValue(raw ?? 0),
      };
    });
  }, [component.points, ctx.dataModel]);

  const seriesList = useMemo(
    () => extractDistinctSeries(resolvedPoints),
    [resolvedPoints],
  );

  const showLegend =
    (component.chart_mode === "grouped" || component.chart_mode === "line_curve") &&
    seriesList.length > 1;

  const chartTitle = component.title ?? "Financial chart";
  const viewHeight =
    component.chart_mode === "diverging"
      ? Math.max(88, resolvedPoints.length * 34 + 24)
      : SVG_H;

  const selectedPoint =
    selectedIndex !== null ? (resolvedPoints[selectedIndex] ?? null) : null;

  const handleToggleSelect = (idx: number) => {
    setSelectedIndex((curr) => (curr === idx ? null : idx));
  };

  return (
    <section
      aria-label={chartTitle}
      className="min-w-0 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {component.title ? (
          <h4
            data-course-content="true"
            className="min-w-0 break-words text-[14px] font-medium text-[var(--ink)]"
          >
            <PlainText text={component.title} />
          </h4>
        ) : (
          <span />
        )}

        {showLegend ? (
          <div className="flex flex-wrap items-center gap-3">
            {seriesList.map((seriesName, idx) => (
              <span
                key={seriesName}
                data-course-content="true"
                className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: seriesColor(idx) }}
                />
                <PlainText text={seriesName} />
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <svg
        role="img"
        aria-label={chartTitle}
        viewBox={`0 0 ${SVG_W} ${viewHeight}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto overflow-hidden"
      >
        <title>{chartTitle}</title>
        {component.chart_mode === "grouped" ? (
          <GroupedSvg
            points={resolvedPoints}
            seriesList={seriesList}
            selectedIndex={selectedIndex}
            onSelect={handleToggleSelect}
          />
        ) : null}
        {component.chart_mode === "waterfall" ? (
          <WaterfallSvg
            points={resolvedPoints}
            selectedIndex={selectedIndex}
            onSelect={handleToggleSelect}
          />
        ) : null}
        {component.chart_mode === "diverging" ? (
          <DivergingSvg
            points={resolvedPoints}
            selectedIndex={selectedIndex}
            onSelect={handleToggleSelect}
          />
        ) : null}
        {component.chart_mode === "timeline" ? (
          <TimelineSvg
            points={resolvedPoints}
            selectedIndex={selectedIndex}
            onSelect={handleToggleSelect}
          />
        ) : null}
        {component.chart_mode === "line_curve" ? (
          <LineCurveSvg
            points={resolvedPoints}
            seriesList={seriesList}
            selectedIndex={selectedIndex}
            onSelect={handleToggleSelect}
          />
        ) : null}
      </svg>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-2.5">
        {resolvedPoints.map((pt) => {
          const isSelected = selectedIndex === pt.index;
          const chipLabel =
            showLegend && pt.rawSeries
              ? `${pt.label} (${pt.rawSeries}): ${pt.formatted}`
              : `${pt.label}: ${pt.formatted}`;
          return (
            <button
              key={`${pt.label}-${pt.series}-${pt.index}`}
              type="button"
              aria-pressed={isSelected}
              aria-label={chipLabel}
              onClick={() => handleToggleSelect(pt.index)}
              className="inline-flex min-h-[26px] max-w-full flex-wrap items-center gap-1.5 break-words rounded-full border px-2.5 py-0.5 text-left text-[11.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)]"
              style={{
                backgroundColor: isSelected
                  ? "var(--fin-equity-bg)"
                  : "var(--paper)",
                borderColor: isSelected
                  ? "var(--fin-equity-border)"
                  : "var(--rule)",
                color: isSelected ? "var(--fin-equity-ink)" : "var(--ink-2)",
              }}
            >
              <span data-course-content="true" className="min-w-0 break-words">
                <PlainText text={pt.label} interactive={false} />
              </span>
              <span className="font-medium tabular-nums text-[var(--ink)]">
                {pt.formatted}
              </span>
            </button>
          );
        })}
      </div>

      {selectedPoint ? (
        <p
          aria-live="polite"
          className="min-w-0 break-words text-[12.5px] text-[var(--ink-2)]"
        >
          <span data-course-content="true" className="font-medium text-[var(--ink)]">
            <PlainText text={selectedPoint.label} />
          </span>
          {showLegend && selectedPoint.rawSeries ? (
            <span data-course-content="true">
              {" "}
              (<PlainText text={selectedPoint.rawSeries} />)
            </span>
          ) : null}
          {": "}
          <span className="font-semibold tabular-nums text-[var(--ink)]">
            {selectedPoint.formatted}
          </span>
        </p>
      ) : null}
    </section>
  );
}
