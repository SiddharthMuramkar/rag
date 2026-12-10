import { useState } from "react";
import type { SensitivityMatrixProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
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
  SourceChunkChips,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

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
  sourceChunkIds,
  onAction,
}: Props) {
  const [picked, setPicked] = useState<{ basis: string; row: number; col: number } | null>(null);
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
      categoryLabel={GUIDE.categoryLabel}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={subtitle} />}
      className="flex flex-col gap-4"
    >

      {rowValues.length === 0 || colValues.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No grid values to show.</p>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-[8px] border border-[var(--line)]">
          <table className="w-full min-w-max border-collapse text-[13.5px]">
            <caption className="sr-only">
              {`${metricLabel} by ${rowAxisLabel} and ${colAxisLabel}`}
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className="border-b border-r border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium text-[var(--muted)]"
                >
                  {withUnit(rowAxisLabel, rowUnit)} ↓ · {withUnit(colAxisLabel, colUnit)} →
                </th>
                {colValues.map((value, colIndex) => (
                  <th
                    key={`col-${colIndex}`}
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-center font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink)]"
                  >
                    {formatNumber(value)}
                    {colUnit ? <span className="ml-0.5 text-[var(--muted)]">{colUnit}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowValues.map((rowValue, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  <th
                    scope="row"
                    className="border-r border-t border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-right font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink)]"
                  >
                    {formatNumber(rowValue)}
                    {rowUnit ? <span className="ml-0.5 text-[var(--muted)]">{rowUnit}</span> : null}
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
                        style={heat ? { backgroundColor: heatColor(heat) } : undefined}
                        className={cn(
                          "border-t border-[var(--rule)] p-0 text-center font-mono text-[13px] tabular-nums text-[var(--ink)]",
                          value === null && "px-3 py-2 text-[var(--muted)]",
                          isBase && "font-semibold ring-2 ring-inset ring-[var(--ink)]",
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
                            onClick={() => setPicked({ basis, row: rowIndex, col: colIndex })}
                            className="block w-full px-3 py-2 tabular-nums transition-colors duration-[120ms] hover:bg-[var(--ink)]/5"
                          >
                            {formatNumber(value)}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-1.5 text-[12px] text-[var(--muted)]">
        <p>
          <span className={sectionLabelClass()}>Metric</span>{" "}
          <span className="font-medium text-[var(--ink)]">
            {withUnit(metricLabel, metricUnit)}
          </span>
        </p>
        <p>
          Rows: {withUnit(rowAxisLabel, rowUnit)} · Columns: {withUnit(colAxisLabel, colUnit)}
        </p>
        {numeric.length > 0 ? (
          <p className="font-mono text-[11.5px] tabular-nums">
            Range {formatNumber(min)} to {formatNumber(max)} · outlined cell is the base case
          </p>
        ) : null}
        {numeric.length > 0 ? (
          <div aria-hidden className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em]">
            <span>Below base</span>
            <span
              className="h-2 w-28 rounded-full border border-[var(--rule)]"
              style={{
                background:
                  "linear-gradient(90deg, color-mix(in srgb, var(--fin-risk) 55%, var(--paper)), var(--paper), color-mix(in srgb, var(--fin-cash) 55%, var(--paper)))",
              }}
            />
            <span>Above base</span>
          </div>
        ) : null}
      </div>

      {selected && selectedValue !== null ? (
        <div
          aria-live="polite"
          data-testid="matrix-selection"
          className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-[13px]"
        >
          <span className="text-[var(--muted)]">
            {withUnit(rowAxisLabel, rowUnit)} {formatNumber(rowValues[selected.row])} ·{" "}
            {withUnit(colAxisLabel, colUnit)} {formatNumber(colValues[selected.col])}
          </span>
          <span className="font-mono font-semibold tabular-nums">{formatNumber(selectedValue)}</span>
          <DeltaBadge
            delta={baseValue === null ? null : selectedValue - baseValue}
            unit={metricUnit ? ` ${metricUnit}` : ""}
            label="vs. base case"
          />
        </div>
      ) : null}

      <WidgetInteractionBar interaction={interaction} accent="structure" />

      <SourceChunkChips ids={sourceChunkIds} />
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
