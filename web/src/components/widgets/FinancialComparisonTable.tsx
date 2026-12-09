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
    <WidgetCard name="FinancialComparisonTable" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="break-words font-serif text-xl leading-snug text-foreground">{title}</h3>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>

      {columns.length === 0 ? (
        <p className="text-sm text-muted-foreground">No columns to show.</p>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-max border-collapse text-sm">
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
                        "border-b border-border bg-surface-muted px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground",
                        ALIGN_CLASS[alignOf(column.align)],
                        highlighted && "bg-highlight/40 text-foreground",
                      )}
                    >
                      {column.label}
                      {column.unit ? <span className="ml-1 normal-case tracking-normal">({column.unit})</span> : null}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`row-${rowIndex}`} className="hover:bg-surface-muted/60">
                  {columns.map((column) => {
                    const highlighted = column.key === highlightColumn;
                    const raw = row[column.key];
                    const isNumber = typeof raw === "number";
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          "border-t border-border px-3 py-2 align-top text-foreground",
                          ALIGN_CLASS[alignOf(column.align)],
                          isNumber && "font-mono tabular-nums",
                          highlighted && "bg-highlight/30 font-medium",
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

      {footnote ? <p className="text-xs leading-relaxed text-muted-foreground">{footnote}</p> : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
