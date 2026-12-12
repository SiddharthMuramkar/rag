import type { FinancialComparisonTableProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { WIDGET_GUIDES } from "./guides";
import {
  cn,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

const GUIDE = WIDGET_GUIDES.FinancialComparisonTable;

/** The largest absolute number of each column (columns without a number are left out). */
export function columnMaxima(
  columns: FinancialComparisonTableProps["columns"],
  rows: FinancialComparisonTableProps["rows"],
): Record<string, number> {
  const maxima: Record<string, number> = {};
  for (const column of columns) {
    for (const row of rows) {
      const value = row[column.key];
      if (typeof value === "number" && Number.isFinite(value)) {
        maxima[column.key] = Math.max(maxima[column.key] ?? 0, Math.abs(value));
      }
    }
  }
  return maxima;
}

/** A cell's micro-bar width in percent of its column's largest absolute value. */
export function microBarWidth(value: number, max: number | undefined): number {
  if (!max || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.round((Math.abs(value) / max) * 1000) / 10);
}

type Props = FinancialComparisonTableProps & { onAction?: WidgetActionHandler };

type Align = "left" | "center" | "right";

const ALIGN_CLASS: Record<Align, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

export function alignOf(align: string): Align {
  return align === "right" || align === "center" ? align : "left";
}

export function FinancialComparisonTable({
  title,
  subtitle,
  columns,
  rows,
  highlightColumn,
  footnote,
}: Props) {
  const maxima = columnMaxima(columns, rows);
  // A tab stop only while the table is wider than its pane (it holds no control of its own).
  const {
    ref: scrollerRef,
    overflowing: scrollerOverflowing,
    focusProps: scrollerProps,
  } = useOverflowFocus("Comparison table");
  return (
    <WidgetCard
      name="FinancialComparisonTable"
      accent={GUIDE.accent}
      howToRead={columns.length > 0 ? GUIDE.howToRead : undefined}
      heading={<WidgetHeading title={title} subtitle={subtitle} accent={GUIDE.accent} />}
      className="gap-3.5"
    >
      {columns.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No columns to show.</p>
      ) : (
        <div className="relative min-w-0 max-w-full">
          <div
            ref={scrollerRef}
            {...scrollerProps}
            className="studio-scroll max-w-full overflow-x-auto rounded-[12px] border border-[var(--line)]"
          >
            <table className="w-full border-collapse text-[13.5px]">
              <caption className="sr-only">{title || "Comparison table"}</caption>
              <thead>
                <tr>
                  {columns.map((column) => {
                    const highlighted = column.key === highlightColumn;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        data-highlight={highlighted ? "true" : undefined}
                        className={cn(
                          "border-b border-[var(--rule)] px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]",
                          ALIGN_CLASS[alignOf(column.align)],
                          highlighted
                            ? "bg-fin-structure-ink text-fin-structure-ink"
                            : "bg-[var(--wash)] text-[var(--muted)]",
                        )}
                        style={
                          highlighted
                            ? {
                                backgroundColor: "var(--fin-structure-bg)",
                                boxShadow: "inset 0 2px 0 var(--fin-structure)",
                              }
                            : undefined
                        }
                      >
                        <span>
                          {column.label}
                          {column.unit ? (
                            <span className="ml-1 font-normal normal-case tracking-normal">
                              ({column.unit})
                            </span>
                          ) : null}
                        </span>
                        {highlighted ? (
                          <span className="fin-pill-glass ml-1.5 border border-fin-structure-border bg-fin-structure-bg px-1.5 py-0 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-fin-structure-ink">
                            Focus
                          </span>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr
                    key={`row-${rowIndex}`}
                    className="transition-colors duration-[120ms] hover:bg-[var(--wash)]/70"
                  >
                    {columns.map((column, columnIndex) => {
                      const highlighted = column.key === highlightColumn;
                      const raw = row[column.key];
                      const isNumber = typeof raw === "number";
                      const align = alignOf(column.align);
                      // The first column names the row, so its cell is the row's header.
                      const Cell = columnIndex === 0 ? "th" : "td";
                      return (
                        <Cell
                          key={column.key}
                          scope={columnIndex === 0 ? "row" : undefined}
                          className={cn(
                            "border-t border-[var(--rule)] px-3 py-2.5 align-top text-[var(--ink)]",
                            ALIGN_CLASS[align],
                            isNumber
                              ? "whitespace-nowrap font-mono tabular-nums"
                              : "min-w-[140px] max-w-[300px] break-words",
                            highlighted ? "bg-fin-structure-bg font-medium" : "font-normal",
                          )}
                        >
                          {isNumber ? formatNumber(raw) : raw ?? "—"}
                          {isNumber && maxima[column.key] ? (
                            <span
                              aria-hidden
                              data-micro-bar={microBarWidth(raw, maxima[column.key])}
                              className={cn(
                                "mt-1.5 flex h-[3px] w-full overflow-hidden rounded-full bg-[var(--track)]",
                                align === "right"
                                  ? "justify-end"
                                  : align === "center"
                                    ? "justify-center"
                                    : "justify-start",
                              )}
                            >
                              <span
                                className="h-full rounded-full transition-all duration-[180ms]"
                                style={{
                                  width: `${microBarWidth(raw, maxima[column.key])}%`,
                                  backgroundColor:
                                    raw < 0
                                      ? "var(--fin-risk)"
                                      : highlighted
                                        ? "var(--fin-structure)"
                                        : "var(--fin-structure-border)",
                                }}
                              />
                            </span>
                          ) : null}
                        </Cell>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {scrollerOverflowing ? (
            <span
              aria-hidden
              data-scroll-fade="right"
              className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-[12px]"
              style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
            />
          ) : null}
        </div>
      )}

      {footnote ? (
        <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">{footnote}</p>
      ) : null}
    </WidgetCard>
  );
}
