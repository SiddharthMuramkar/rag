import type { FinancialComparisonTableProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { cn, SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";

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
  sourceChunkIds,
}: Props) {
  return (
    <WidgetCard name="FinancialComparisonTable" className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1">
        <h3 className="break-words font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
          {title}
        </h3>
        {subtitle ? <p className="text-[14px] text-[var(--muted)]">{subtitle}</p> : null}
      </div>

      {columns.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No columns to show.</p>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-[8px] border border-[var(--line)]">
          <table className="w-full min-w-max border-collapse text-[13.5px]">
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
                        "border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]",
                        ALIGN_CLASS[alignOf(column.align)],
                        highlighted && "bg-[var(--blue-wash)] text-[var(--blue)]",
                      )}
                    >
                      {column.label}
                      {column.unit ? (
                        <span className="ml-1 normal-case tracking-normal">({column.unit})</span>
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
                  {columns.map((column) => {
                    const highlighted = column.key === highlightColumn;
                    const raw = row[column.key];
                    const isNumber = typeof raw === "number";
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          "border-t border-[var(--rule)] px-3 py-2.5 align-top text-[var(--ink)]",
                          ALIGN_CLASS[alignOf(column.align)],
                          isNumber && "font-mono tabular-nums",
                          highlighted && "bg-[var(--blue-wash)]/70 font-medium",
                        )}
                      >
                        {isNumber ? formatNumber(raw) : raw ?? "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {footnote ? (
        <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">{footnote}</p>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
