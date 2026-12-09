import type { SensitivityMatrixProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import {
  cn,
  sectionLabelClass,
  SourceChunkChips,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = SensitivityMatrixProps & { onAction?: WidgetActionHandler };

// Five intensity steps. Literal class names so Tailwind generates them. Dark text on the light
// steps, accent-foreground on the strongest step, so every cell stays readable in both themes.
const INTENSITY_CLASSES = [
  "bg-accent/5 text-foreground",
  "bg-accent/15 text-foreground",
  "bg-accent/30 text-foreground",
  "bg-accent/50 text-foreground",
  "bg-accent/75 text-accent-foreground",
] as const;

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
  const index = Math.round(ratio * (INTENSITY_CLASSES.length - 1));
  return Math.min(INTENSITY_CLASSES.length - 1, Math.max(0, index));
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
}: Props) {
  const grid = rowValues.map((_, rowIndex) =>
    colValues.map((_, colIndex) => cellValue(cells, rowIndex, colIndex)),
  );
  const numeric = grid.flat().filter((value): value is number => value !== null);
  const min = numeric.length > 0 ? Math.min(...numeric) : 0;
  const max = numeric.length > 0 ? Math.max(...numeric) : 0;

  return (
    <WidgetCard name="SensitivityMatrix" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="break-words font-serif text-xl leading-snug text-foreground">{title}</h3>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>

      {rowValues.length === 0 || colValues.length === 0 ? (
        <p className="text-sm text-muted-foreground">No grid values to show.</p>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-max border-collapse text-sm">
            <caption className="sr-only">
              {`${metricLabel} by ${rowAxisLabel} and ${colAxisLabel}`}
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className="border-b border-r border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground"
                >
                  {withUnit(rowAxisLabel, rowUnit)} ↓ · {withUnit(colAxisLabel, colUnit)} →
                </th>
                {colValues.map((value, colIndex) => (
                  <th
                    key={`col-${colIndex}`}
                    scope="col"
                    className="border-b border-border bg-surface-muted px-3 py-2 text-center font-mono text-xs tabular-nums text-foreground"
                  >
                    {formatNumber(value)}
                    {colUnit ? <span className="ml-0.5 text-muted-foreground">{colUnit}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowValues.map((rowValue, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  <th
                    scope="row"
                    className="border-r border-border bg-surface-muted px-3 py-2 text-right font-mono text-xs tabular-nums text-foreground"
                  >
                    {formatNumber(rowValue)}
                    {rowUnit ? <span className="ml-0.5 text-muted-foreground">{rowUnit}</span> : null}
                  </th>
                  {colValues.map((_, colIndex) => {
                    const value = grid[rowIndex]?.[colIndex] ?? null;
                    const isBase = rowIndex === baseRowIdx && colIndex === baseColIdx;
                    const tone =
                      value === null
                        ? "text-muted-foreground"
                        : INTENSITY_CLASSES[intensityIndex(value, min, max)];
                    return (
                      <td
                        key={`cell-${rowIndex}-${colIndex}`}
                        data-base={isBase ? "true" : undefined}
                        title={isBase ? "Base case" : undefined}
                        className={cn(
                          "border-t border-border px-3 py-2 text-center font-mono tabular-nums",
                          tone,
                          isBase && "font-semibold ring-2 ring-inset ring-brass",
                        )}
                      >
                        {value === null ? "—" : formatNumber(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-2 text-xs text-muted-foreground">
        <p>
          <span className={sectionLabelClass()}>Metric</span>{" "}
          <span className="text-foreground">{withUnit(metricLabel, metricUnit)}</span>
        </p>
        <p>
          Rows: {withUnit(rowAxisLabel, rowUnit)} · Columns: {withUnit(colAxisLabel, colUnit)}
        </p>
        {numeric.length > 0 ? (
          <p className="font-mono tabular-nums">
            Range {formatNumber(min)} to {formatNumber(max)} · outlined cell is the base case
          </p>
        ) : null}
      </div>

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
