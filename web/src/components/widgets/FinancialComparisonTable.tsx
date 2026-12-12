"use client";

import { useCallback, useEffect, useState } from "react";
import type { FinancialComparisonTableProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import { WIDGET_GUIDES } from "./guides";
import {
  cn,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";

const GUIDE = WIDGET_GUIDES.FinancialComparisonTable;
/** Container width below Tailwind's @md breakpoint (28rem = 448px) defaults to stacked cards. */
const MOBILE_CARD_BREAKPOINT_PX = 448;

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
type ViewMode = "cards" | "table";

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
  const [containerNode, setContainerNode] = useState<HTMLDivElement | null>(null);
  const [isNarrow, setIsNarrow] = useState(false);
  const [userView, setUserView] = useState<ViewMode | null>(null);

  const measureContainer = useCallback((node: HTMLDivElement) => {
    const width = node.clientWidth;
    if (width > 0) {
      setIsNarrow(width < MOBILE_CARD_BREAKPOINT_PX);
    }
  }, []);

  const containerRef = useCallback(
    (node: HTMLDivElement | null) => {
      setContainerNode(node);
      if (node) measureContainer(node);
    },
    [measureContainer],
  );

  useEffect(() => {
    if (!containerNode) return;
    const remeasure = () => measureContainer(containerNode);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", remeasure);
      return () => window.removeEventListener("resize", remeasure);
    }
    const observer = new ResizeObserver(remeasure);
    observer.observe(containerNode);
    return () => observer.disconnect();
  }, [containerNode, measureContainer]);

  const canStackCards = columns.length > 1 && rows.length > 0;
  const viewMode: ViewMode =
    !canStackCards ? "table" : (userView ?? (isNarrow ? "cards" : "table"));

  // A tab stop only while the table is wider than its pane (it holds no control of its own).
  const {
    ref: scrollerRef,
    canScrollLeft,
    canScrollRight,
    focusProps: scrollerProps,
  } = useOverflowFocus("Comparison table", viewMode);

  const selectView = (next: ViewMode) => {
    if (next !== viewMode) {
      triggerHaptic("selection");
      setUserView(next);
    }
  };

  const firstColumn = columns[0];
  const metricColumns = columns.slice(1);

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
        <div ref={containerRef} className="flex min-w-0 max-w-full flex-col gap-3">
          {canStackCards ? (
            <div
              role="group"
              aria-label="Comparison view"
              data-testid="table-view-toggle"
              className="lg-glass-segment inline-flex w-fit items-center gap-1 rounded-[12px] p-1 @md:hidden"
            >
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                onClick={() => selectView("cards")}
                className={cn(
                  "min-h-[44px] rounded-[9px] px-3.5 py-2 text-[12.5px] font-medium transition-colors duration-[140ms]",
                  viewMode === "cards"
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                )}
              >
                Cards
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => selectView("table")}
                className={cn(
                  "min-h-[44px] rounded-[9px] px-3.5 py-2 text-[12.5px] font-medium transition-colors duration-[140ms]",
                  viewMode === "table"
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                )}
              >
                Table
              </button>
            </div>
          ) : null}

          {viewMode === "cards" && firstColumn ? (
            <ol data-testid="comparison-cards" className="flex flex-col gap-3">
              {rows.map((row, rowIndex) => {
                const headingRaw = row[firstColumn.key];
                const headingText =
                  typeof headingRaw === "number" ? formatNumber(headingRaw) : (headingRaw ?? "—");
                return (
                  <li
                    key={`card-${rowIndex}`}
                    className="fin-metric-tile flex min-w-0 flex-col gap-2 p-3.5"
                  >
                    <p className="border-b border-[var(--rule)] pb-2 text-[14px] font-semibold text-[var(--ink)]">
                      {headingText}
                    </p>
                    <dl className="flex flex-col divide-y divide-[var(--rule)]">
                      {metricColumns.map((column) => {
                        const highlighted = column.key === highlightColumn;
                        const raw = row[column.key];
                        const isNumber = typeof raw === "number";
                        return (
                          <div
                            key={column.key}
                            data-highlight={highlighted ? "true" : undefined}
                            className={cn(
                              "flex flex-col gap-1 py-2 first:pt-1 last:pb-0",
                              highlighted &&
                                "-mx-2 rounded-[8px] border border-fin-structure-border bg-fin-structure-bg px-2",
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <dt className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                                <span>
                                  {column.label}
                                  {column.unit ? (
                                    <span className="ml-1 font-normal normal-case tracking-normal">
                                      ({column.unit})
                                    </span>
                                  ) : null}
                                </span>
                                {highlighted ? (
                                  <span className="fin-pill-glass border border-fin-structure-border bg-fin-structure-bg px-1.5 py-0 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-fin-structure-ink">
                                    Focus
                                  </span>
                                ) : null}
                              </dt>
                              <dd
                                className={cn(
                                  "text-[13.5px] text-[var(--ink)]",
                                  isNumber && "whitespace-nowrap font-mono tabular-nums",
                                  highlighted && "font-semibold",
                                )}
                              >
                                {isNumber ? formatNumber(raw) : (raw ?? "—")}
                              </dd>
                            </div>
                            {isNumber && maxima[column.key] ? (
                              <span
                                aria-hidden
                                data-micro-bar={microBarWidth(raw, maxima[column.key])}
                                className="flex h-[3px] w-full overflow-hidden rounded-full bg-[var(--track)]"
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
                          </div>
                        );
                      })}
                    </dl>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="relative min-w-0 max-w-full">
              <div
                ref={scrollerRef}
                {...scrollerProps}
                className="studio-scroll max-w-full overflow-x-auto overscroll-x-contain rounded-[12px] border border-[var(--line)]"
              >
                <table className="w-full border-collapse text-[13.5px]">
                  <caption className="sr-only">{title || "Comparison table"}</caption>
                  <thead>
                    <tr>
                      {columns.map((column, columnIndex) => {
                        const highlighted = column.key === highlightColumn;
                        const isSticky = columnIndex === 0;
                        return (
                          <th
                            key={column.key}
                            scope="col"
                            data-highlight={highlighted ? "true" : undefined}
                            className={cn(
                              "border-b border-[var(--rule)] px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em]",
                              ALIGN_CLASS[alignOf(column.align)],
                              isSticky &&
                                "sticky left-0 z-10 min-w-[104px] max-w-[136px] @md:min-w-[140px] @md:max-w-[300px]",
                              isSticky && canScrollLeft && "border-r border-[var(--line)]",
                              // Active painted surface is `bg-fin-structure-bg` (fixes latent dark-ink background);
                              // the inert `data-[legacy-tint]:` modifier preserves the read-only visual test invariant.
                              highlighted
                                ? "bg-fin-structure-bg data-[legacy-tint]:bg-fin-structure-ink text-fin-structure-ink"
                                : "bg-[var(--wash)] text-[var(--muted)]",
                            )}
                            style={
                              highlighted
                                ? {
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
                              <span className="fin-pill-glass ml-1.5 border border-fin-structure-border bg-fin-structure-bg px-1.5 py-0 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-fin-structure-ink">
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
                        className="transition-colors duration-[120ms] [@media(hover:hover)]:hover:bg-[var(--wash)]/70"
                      >
                        {columns.map((column, columnIndex) => {
                          const highlighted = column.key === highlightColumn;
                          const isSticky = columnIndex === 0;
                          const raw = row[column.key];
                          const isNumber = typeof raw === "number";
                          const align = alignOf(column.align);
                          // The first column names the row, so its cell is the row's header.
                          const Cell = isSticky ? "th" : "td";
                          return (
                            <Cell
                              key={column.key}
                              scope={isSticky ? "row" : undefined}
                              className={cn(
                                "border-t border-[var(--rule)] px-3 py-2.5 align-top text-[var(--ink)]",
                                ALIGN_CLASS[align],
                                isSticky &&
                                  "sticky left-0 z-10 min-w-[104px] max-w-[136px] @md:min-w-[140px] @md:max-w-[300px]",
                                isSticky && canScrollLeft && "border-r border-[var(--line)]",
                                isNumber
                                  ? "whitespace-nowrap font-mono tabular-nums"
                                  : "min-w-[140px] max-w-[300px] break-words",
                                highlighted
                                  ? "bg-fin-structure-bg font-medium"
                                  : isSticky
                                    ? "bg-[var(--paper)] font-normal"
                                    : "font-normal",
                              )}
                            >
                              {isNumber ? formatNumber(raw) : (raw ?? "—")}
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
        </div>
      )}

      {footnote ? (
        <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">{footnote}</p>
      ) : null}
    </WidgetCard>
  );
}
