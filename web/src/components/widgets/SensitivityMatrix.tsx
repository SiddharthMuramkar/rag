import { useState } from "react";
import type { SensitivityMatrixProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { WIDGET_GUIDES } from "./guides";
import {
  cn,
  DeltaBadge,
  sectionLabelClass,
  signedNumber,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

type Props = SensitivityMatrixProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.SensitivityMatrix;

// The number of intensity steps of intensityIndex.
const INTENSITY_STEPS = 5;

/** The grid value at (row, col), or null when the cell is missing, non-numeric or non-finite. */
export function cellValue(cells: unknown, row: number, col: number): number | null {
  if (!Array.isArray(cells)) return null;
  const cellRow: unknown = cells[row];
  if (!Array.isArray(cellRow)) return null;
  const value: unknown = cellRow[col];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function intensityIndex(value: number, min: number, max: number): number {
  if (max === min) return 2;
  const ratio = (value - min) / (max - min);
  const index = Math.round(ratio * (INTENSITY_STEPS - 1));
  return Math.min(INTENSITY_STEPS - 1, Math.max(0, index));
}

export type DivergingTone = { tone: "up" | "down" | "base"; strength: number };

/**
 * Where a cell sits against the base case: "up" (emerald) above it and "down" (coral) below it, with a
 * strength from 0 (at the base) to 1 (the grid's extreme on that side).
 */
export function divergingTone(value: number, base: number, min: number, max: number): DivergingTone {
  if (value > base && max > base) return { tone: "up", strength: Math.min(1, (value - base) / (max - base)) };
  if (value < base && min < base) return { tone: "down", strength: Math.min(1, (base - value) / (base - min)) };
  return { tone: "base", strength: 0 };
}

/**
 * The cell background: the domain color mixed into paper, at most 50%. The ink then holds 4.5:1 in both themes,
 * under the cell's hover wash too.
 */
export function heatColor({ tone, strength }: DivergingTone): string {
  if (tone === "base" || strength <= 0) return "var(--paper)";
  const color = tone === "up" ? "var(--fin-cash)" : "var(--fin-risk)";
  const share = Math.round(8 + strength * 42);
  return `color-mix(in srgb, ${color} ${share}%, var(--paper))`;
}

function withUnit(label: string, unit: string): string {
  return unit ? `${label} (${unit})` : label;
}

export function SensitivityMatrix({
  title,
  subtitle,
  rowAxisLabel,
  colAxisLabel,
  rowValues,
  colValues,
  rowUnit,
  colUnit,
  metricLabel,
  metricUnit,
  cells,
  baseRowIdx,
  baseColIdx,
  onAction,
}: Props) {
  const [picked, setPicked] = useState<{ basis: string; row: number; col: number } | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "explorer">("grid");
  const { ref: scrollerRef, canScrollLeft, canScrollRight } = useOverflowFocus(undefined, viewMode);
  const grid = rowValues.map((_, rowIndex) =>
    colValues.map((_, colIndex) => cellValue(cells, rowIndex, colIndex)),
  );
  const numeric = grid.flat().filter((value): value is number => value !== null);
  const min = numeric.length > 0 ? Math.min(...numeric) : 0;
  const max = numeric.length > 0 ? Math.max(...numeric) : 0;
  const baseValue = grid[baseRowIdx]?.[baseColIdx] ?? null;
  // Without a base value the grid diverges around its midpoint.
  const pivot = baseValue ?? (min + max) / 2;
  const basis = `${rowValues.join(",")}|${colValues.join(",")}|${JSON.stringify(cells)}`;
  const selected = picked !== null && picked.basis === basis ? picked : null;
  const selectedValue = selected ? (grid[selected.row]?.[selected.col] ?? null) : null;
  const canExplore = colValues.length > 4 && rowValues.length > 0;
  const effectiveView: "grid" | "explorer" = canExplore ? viewMode : "grid";
  const explorerRow = selected ? selected.row : Math.min(Math.max(0, baseRowIdx), Math.max(0, rowValues.length - 1));
  const explorerCol = selected ? selected.col : Math.min(Math.max(0, baseColIdx), Math.max(0, colValues.length - 1));
  const explorerValue = grid[explorerRow]?.[explorerCol] ?? null;
  const explorerHeat = explorerValue === null ? null : divergingTone(explorerValue, pivot, min, max);

  const pickCell = (row: number, col: number) => {
    const isBase = row === baseRowIdx && col === baseColIdx;
    const prevValue = selected ? (grid[selected.row]?.[selected.col] ?? null) : null;
    const nextValue = grid[row]?.[col] ?? null;
    const prevTone = prevValue === null ? null : divergingTone(prevValue, pivot, min, max).tone;
    const nextTone = nextValue === null ? null : divergingTone(nextValue, pivot, min, max).tone;
    if (isBase) {
      triggerHaptic("impact_medium");
    } else {
      const crossedZero =
        (prevTone === "up" && nextTone === "down") || (prevTone === "down" && nextTone === "up");
      triggerHaptic("selection", { force: crossedZero });
    }
    setPicked({ basis, row, col });
  };

  const metric = withUnit(metricLabel, metricUnit);
  const report: InteractionReport | null =
    selected && selectedValue !== null
      ? {
          widget: "SensitivityMatrix",
          interactionType: "scenario_select",
          summary: cellSummary({
            rowLabel: rowAxisLabel,
            rowValue: rowValues[selected.row],
            rowUnit,
            colLabel: colAxisLabel,
            colValue: colValues[selected.col],
            colUnit,
            metric: metricLabel,
            metricUnit,
            value: selectedValue,
            base: baseValue,
          }),
          inputs: {
            rowAxis: rowAxisLabel,
            rowValue: rowValues[selected.row],
            colAxis: colAxisLabel,
            colValue: colValues[selected.col],
          },
          outputs: { value: selectedValue, metric },
          baselineOutputs: { value: baseValue, metric },
        }
      : null;
  const interaction = useWidgetInteraction(report, onAction);

  return (
    <WidgetCard
      name="SensitivityMatrix"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={subtitle} accent={GUIDE.accent} />}
    >
      {canExplore ? (
        <div
          role="group"
          aria-label="Matrix view"
          data-testid="matrix-view-toggle"
          className="lg-glass-segment inline-flex w-fit items-center gap-1 rounded-[12px] p-1"
        >
          {(
            [
              ["grid", "Grid"],
              ["explorer", "Explorer"],
            ] as const
          ).map(([mode, labelText]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={effectiveView === mode}
              onClick={() => {
                if (effectiveView !== mode) {
                  triggerHaptic("selection");
                  setViewMode(mode);
                }
              }}
              className={cn(
                "min-h-[44px] @md:min-h-8 rounded-[9px] px-3.5 py-2 @md:py-1 text-[12.5px] font-medium transition-colors duration-[140ms]",
                effectiveView === mode
                  ? "lg-glass-segment-active text-[var(--ink)]"
                  : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
              )}
            >
              {labelText}
            </button>
          ))}
        </div>
      ) : null}

      {rowValues.length === 0 || colValues.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No grid values to show.</p>
      ) : effectiveView === "explorer" ? (
        <div data-testid="matrix-explorer" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className={sectionLabelClass()}>{withUnit(rowAxisLabel, rowUnit)}</span>
            <div
              role="group"
              aria-label={`Select ${rowAxisLabel}`}
              className="lg-glass-segment studio-scroll flex snap-x gap-1 overflow-x-auto overscroll-x-contain rounded-[10px] p-1"
            >
              {rowValues.map((rowVal, rIdx) => (
                <button
                  key={`exp-row-${rIdx}`}
                  type="button"
                  aria-pressed={explorerRow === rIdx}
                  onClick={() => pickCell(rIdx, explorerCol)}
                  className={cn(
                    "min-h-[44px] min-w-[56px] shrink-0 snap-center rounded-[7px] px-3 py-1.5 font-mono text-[12.5px] font-semibold tabular-nums transition-colors duration-[140ms]",
                    explorerRow === rIdx
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                  )}
                >
                  {formatNumber(rowVal)}
                  {rowUnit}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={sectionLabelClass()}>{withUnit(colAxisLabel, colUnit)}</span>
            <div
              role="group"
              aria-label={`Select ${colAxisLabel}`}
              className="lg-glass-segment studio-scroll flex snap-x gap-1 overflow-x-auto overscroll-x-contain rounded-[10px] p-1"
            >
              {colValues.map((colVal, cIdx) => (
                <button
                  key={`exp-col-${cIdx}`}
                  type="button"
                  aria-pressed={explorerCol === cIdx}
                  onClick={() => pickCell(explorerRow, cIdx)}
                  className={cn(
                    "min-h-[44px] min-w-[56px] shrink-0 snap-center rounded-[7px] px-3 py-1.5 font-mono text-[12.5px] font-semibold tabular-nums transition-colors duration-[140ms]",
                    explorerCol === cIdx
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                  )}
                >
                  {formatNumber(colVal)}
                  {colUnit}
                </button>
              ))}
            </div>
          </div>
          <div
            className="flex flex-col gap-2 rounded-[12px] border border-[var(--line)] p-4"
            style={explorerHeat ? { backgroundColor: heatColor(explorerHeat) } : undefined}
          >
            <span className={sectionLabelClass()}>{metric}</span>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono text-[24px] font-semibold tabular-nums text-[var(--ink)]">
                {explorerValue === null ? "—" : formatNumber(explorerValue)}
              </span>
              {explorerRow === baseRowIdx && explorerCol === baseColIdx ? (
                <span className="fin-pill-glass border border-fin-structure-border bg-fin-structure-bg px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] text-fin-structure-ink">
                  BASE
                </span>
              ) : (
                <DeltaBadge
                  delta={explorerValue === null || baseValue === null ? null : explorerValue - baseValue}
                  unit={metricUnit ? ` ${metricUnit}` : ""}
                  label="vs. base case"
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative min-w-0 max-w-full">
          <div
            ref={scrollerRef}
            className="studio-scroll max-w-full overflow-x-auto overscroll-x-contain rounded-[12px] border border-[var(--line)]"
          >
            <table className="w-full min-w-max border-collapse text-[13.5px]">
              <caption className="sr-only">
                {`${metricLabel} by ${rowAxisLabel} and ${colAxisLabel}`}
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className={cn(
                      "sticky left-0 z-10 max-w-[96px] @md:max-w-[180px] whitespace-normal border-b border-r border-[var(--rule)] bg-[var(--wash)] px-2.5 py-2 @md:px-3 text-left font-mono text-[11px] font-medium leading-snug text-[var(--muted)]",
                      canScrollLeft && "border-r-[var(--line)]",
                    )}
                  >
                    <span className="block">{withUnit(rowAxisLabel, rowUnit)} ↓</span>
                    <span className="block text-[var(--ink-2)]">{withUnit(colAxisLabel, colUnit)} →</span>
                  </th>
                  {colValues.map((value, colIndex) => {
                    const isColCrosshair = selected?.col === colIndex;
                    return (
                      <th
                        key={`col-${colIndex}`}
                        scope="col"
                        data-crosshair={isColCrosshair ? "true" : undefined}
                        className={cn(
                          "border-b border-[var(--rule)] px-3 py-2 text-center font-mono text-[11.5px] tabular-nums transition-colors duration-[120ms]",
                          isColCrosshair
                            ? "bg-[var(--blue-wash)] font-semibold text-[var(--blue-deep)]"
                            : "bg-[var(--wash)] font-medium text-[var(--ink)]",
                        )}
                      >
                        {formatNumber(value)}
                        {colUnit ? (
                          <span className={cn("ml-0.5", isColCrosshair ? "text-[var(--blue)]" : "text-[var(--muted)]")}>
                            {colUnit}
                          </span>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rowValues.map((rowValue, rowIndex) => {
                  const isRowCrosshair = selected?.row === rowIndex;
                  return (
                    <tr key={`row-${rowIndex}`}>
                      <th
                        scope="row"
                        data-crosshair={isRowCrosshair ? "true" : undefined}
                        className={cn(
                          "sticky left-0 z-10 border-r border-t border-[var(--rule)] px-2.5 py-2 @md:px-3 text-right font-mono text-[11.5px] tabular-nums transition-colors duration-[120ms]",
                          canScrollLeft && "border-r-[var(--line)]",
                          isRowCrosshair
                            ? "bg-[var(--blue-wash)] font-semibold text-[var(--blue-deep)]"
                            : "bg-[var(--wash)] font-medium text-[var(--ink)]",
                        )}
                      >
                        {formatNumber(rowValue)}
                        {rowUnit ? (
                          <span className={cn("ml-0.5", isRowCrosshair ? "text-[var(--blue)]" : "text-[var(--muted)]")}>
                            {rowUnit}
                          </span>
                        ) : null}
                      </th>
                      {colValues.map((colValue, colIndex) => {
                        const value = grid[rowIndex]?.[colIndex] ?? null;
                        const isBase = rowIndex === baseRowIdx && colIndex === baseColIdx;
                        const isSelected = selected?.row === rowIndex && selected.col === colIndex;
                        const heat = value === null ? null : divergingTone(value, pivot, min, max);
                        return (
                          <td
                            key={`cell-${rowIndex}-${colIndex}`}
                            data-base={isBase ? "true" : undefined}
                            data-tone={heat?.tone}
                            data-intensity={value === null ? undefined : intensityIndex(value, min, max)}
                            title={isBase ? "Base case" : undefined}
                            style={{
                              ...(heat ? { backgroundColor: heatColor(heat) } : {}),
                              ...(isBase && !isSelected
                                ? { boxShadow: "inset 0 0 0 2px var(--fin-structure)" }
                                : {}),
                            }}
                            className={cn(
                              "relative border-t border-[var(--rule)] p-0 text-center font-mono text-[13px] tabular-nums text-[var(--ink)]",
                              value === null && "min-h-[44px] min-w-[56px] px-3 py-2.5 text-[var(--muted)]",
                              isBase && "font-semibold",
                              isSelected && "ring-2 ring-inset ring-[var(--fin-equity)]",
                            )}
                          >
                            {value === null ? (
                              "—"
                            ) : (
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                aria-label={`${withUnit(rowAxisLabel, rowUnit)} ${formatNumber(rowValues[rowIndex])}, ${withUnit(colAxisLabel, colUnit)} ${formatNumber(colValue)}: ${metric} ${formatNumber(value)}${isBase ? " (base case)" : ""}`}
                                onClick={() => pickCell(rowIndex, colIndex)}
                                className="flex min-h-[44px] min-w-[56px] w-full items-center justify-center px-3 py-2.5 tabular-nums transition-colors duration-[120ms] [@media(hover:hover)]:hover:bg-[var(--ink)]/5"
                              >
                                {formatNumber(value)}
                              </button>
                            )}
                            {isBase ? (
                              <span
                                aria-hidden
                                data-base-indicator=""
                                className="pointer-events-none absolute right-1 top-0.5 font-mono text-[8.5px] font-bold leading-none tracking-[0.04em] text-fin-structure-ink after:content-['BASE']"
                              />
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canScrollLeft ? (
            <span
              aria-hidden
              data-scroll-fade="left"
              className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-[12px]"
              style={{ background: "linear-gradient(to left, transparent, var(--paper))" }}
            />
          ) : null}
          {canScrollRight ? (
            <span
              aria-hidden
              data-scroll-fade="right"
              className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-[12px]"
              style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
            />
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px] text-[var(--muted)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-[var(--ink)]">{withUnit(metricLabel, metricUnit)}</span>
          {selected && selectedValue !== null ? (
            <span
              aria-live="polite"
              data-testid="matrix-selection"
              className="inline-flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ink)]"
            >
              <span
                data-coord="row"
                className="fin-pill-glass border border-[var(--rule)] bg-[var(--wash)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-2)]"
              >
                {rowAxisLabel} {formatNumber(rowValues[selected.row])}
                {rowUnit}
              </span>
              <span
                data-coord="col"
                className="fin-pill-glass border border-[var(--rule)] bg-[var(--wash)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-2)]"
              >
                {colAxisLabel} {formatNumber(colValues[selected.col])}
                {colUnit}
              </span>
              <span className="fin-pill-glass px-2 py-0.5 font-mono font-semibold tabular-nums">
                {formatNumber(selectedValue)}
              </span>
              <DeltaBadge
                delta={baseValue === null ? null : selectedValue - baseValue}
                unit={metricUnit ? ` ${metricUnit}` : ""}
                label="vs. base case"
              />
            </span>
          ) : null}
        </div>
        {numeric.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
            <span>{formatNumber(min)}</span>
            <span
              aria-hidden
              className="h-2 w-24 rounded-full border border-[var(--rule)]"
              style={{
                background:
                  "linear-gradient(90deg, color-mix(in srgb, var(--fin-risk) 55%, var(--paper)), var(--paper), color-mix(in srgb, var(--fin-cash) 55%, var(--paper)))",
              }}
            />
            <span>{formatNumber(max)}</span>
            <span className="inline-flex items-center gap-1 text-[var(--muted)]">
              <span aria-hidden className="size-1.5 rounded-full bg-fin-structure" />
              Base
            </span>
          </div>
        ) : null}
      </div>

      <WidgetInteractionBar interaction={interaction} accent="structure" />
    </WidgetCard>
  );
}

function cellSummary(cell: {
  rowLabel: string;
  rowValue: number | undefined;
  rowUnit: string;
  colLabel: string;
  colValue: number | undefined;
  colUnit: string;
  metric: string;
  metricUnit: string;
  value: number;
  base: number | null;
}): string {
  const unit = cell.metricUnit ? ` ${cell.metricUnit}` : "";
  const at = `${cell.rowLabel} ${formatNumber(cell.rowValue ?? Number.NaN)}${cell.rowUnit} and ${cell.colLabel} ${formatNumber(
    cell.colValue ?? Number.NaN,
  )}${cell.colUnit}`;
  const versus =
    cell.base === null
      ? ""
      : cell.value === cell.base
        ? " (the base case)"
        : ` (${signedNumber(cell.value - cell.base)}${unit} vs. the base case ${formatNumber(cell.base)})`;
  return `You picked ${at} → ${cell.metric} ${formatNumber(cell.value)}${unit}${versus}.`;
}
