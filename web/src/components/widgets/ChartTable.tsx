import type { ReactNode } from "react";
import { cn } from "./shared";

// The plain table the M5 chart shells share: a caption for screen readers, a header row and body rows.
// The pure-SVG charts that replace these tables keep the same numbers.

export const headCellClass =
  "border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-right font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)] first:text-left";

export const bodyCellClass =
  "border-t border-[var(--rule)] px-3 py-2 text-right font-mono tabular-nums text-[var(--ink)]";

export const rowHeadClass =
  "border-t border-[var(--rule)] px-3 py-2 text-left font-medium text-[var(--ink)]";

export function ChartTable({
  caption,
  head,
  children,
}: {
  caption: string;
  head: readonly string[];
  children: ReactNode;
}) {
  return (
    <div className="max-w-full overflow-x-auto rounded-[8px] border border-[var(--line)]">
      <table className="w-full min-w-max border-collapse text-[13.5px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((label) => (
              <th key={label} scope="col" className={headCellClass}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function WidgetHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="break-words font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
        {title}
      </h3>
      {subtitle ? <p className="text-[14px] text-[var(--muted)]">{subtitle}</p> : null}
    </div>
  );
}

export function ExperimentPrompt({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <p className="rounded-[8px] border border-[var(--line)] bg-[var(--blue-wash)] px-3 py-2 text-[13.5px] text-[var(--ink)]">
      <span className="font-semibold">Try this: </span>
      {text}
    </p>
  );
}

export function Highlighted({ on, children }: { on: boolean; children: ReactNode }) {
  return <span className={cn(on && "font-semibold text-[var(--blue)]")}>{children}</span>;
}
