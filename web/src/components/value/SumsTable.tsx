"use client";

// Every step of the sums, folded away until someone wants to check them.

import { Plus } from "lucide-react";
import { useId } from "react";
import { SUMS, VALUE } from "@/copy/value";
import { cn } from "@/lib/cn";
import type { Shown } from "./pictures";
import { addedUp, rangeLines, yearLines } from "./sums";

export function SumsTable(shown: Shown) {
  const id = useId();
  const { result, money } = shown;
  return (
    <details className="group lg-glass-card mt-4 overflow-hidden">
      <summary className="flex! min-h-[52px]! w-full cursor-pointer list-none items-center justify-between gap-3 rounded-none! px-4! py-3! text-left text-sm! font-semibold! text-[var(--ink)] transition-colors hover:bg-[var(--fill-soft)] sm:px-5! [&::-webkit-details-marker]:hidden">
        <span className="font-display text-sm font-semibold text-[var(--ink)]">{SUMS.title}</span>
        <Plus
          className="size-4 shrink-0 text-[var(--ink-3)] transition-transform duration-200 group-open:rotate-45"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-4 border-t border-[var(--glass-divider-color)] px-3.5 pb-5 pt-4 sm:px-5">
        {/* Big numbers on a small phone may not fit, so the table moves inside its own frame and the page stays still. */}
        <div
          className="overflow-x-auto rounded-xl border border-[var(--glass-divider-color)] bg-[var(--glass-tile-bg)]"
          role="region"
          aria-labelledby={id}
          tabIndex={0}
        >
          <table className="w-full border-collapse text-right text-xs sm:text-[13px]">
            <caption
              id={id}
              className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-left font-display text-xs font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)]"
            >
              {SUMS.heading}
            </caption>
            <thead>
              <tr className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-3)]">
                <td className="px-3.5 py-2 text-left" />
                {result.years.map((_, n) => (
                  <th key={n} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                    {VALUE.year(n + 1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-divider-color)]">
              {yearLines(result).map((l) => (
                <tr
                  key={l.label}
                  data-total={l.total}
                  className={cn(
                    "transition-colors hover:bg-[var(--fill-soft)]",
                    l.total && "bg-[var(--fin-equity-bg)]/50",
                  )}
                >
                  <th
                    scope="row"
                    className={cn(
                      "px-3.5 py-2 text-left",
                      l.total ? "font-semibold text-[var(--ink)]" : "font-medium text-[var(--ink-2)]",
                    )}
                  >
                    {l.label}
                  </th>
                  {l.amounts.map((a, n) => (
                    <td
                      key={n}
                      className={cn(
                        "whitespace-nowrap px-3 py-2 font-mono tabular-nums",
                        l.total ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-2)]",
                      )}
                    >
                      {money.exact(a)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--glass-divider-color)] bg-[var(--glass-tile-bg)]">
          <table className="w-full border-collapse text-right text-xs sm:text-[13px]">
            <caption className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-left font-display text-xs font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)]">
              {SUMS.added}
            </caption>
            <tbody className="divide-y divide-[var(--glass-divider-color)]">
              {addedUp(shown).map((l) => (
                <tr
                  key={l.label}
                  data-total={l.total}
                  className={cn(
                    "transition-colors hover:bg-[var(--fill-soft)]",
                    l.total && "bg-[var(--fin-equity-bg)]/50",
                  )}
                >
                  <th
                    scope="row"
                    className={cn(
                      "px-3.5 py-2 text-left",
                      l.total ? "font-semibold text-[var(--ink)]" : "font-medium text-[var(--ink-2)]",
                    )}
                  >
                    {l.label}
                  </th>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3.5 py-2 font-mono tabular-nums",
                      l.total ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-2)]",
                    )}
                  >
                    {money.exact(l.amounts[0])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--glass-divider-color)] bg-[var(--glass-tile-bg)]">
          <table className="w-full border-collapse text-right text-xs sm:text-[13px]">
            <caption className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-left font-display text-xs font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)]">
              {SUMS.range}
            </caption>
            <tbody className="divide-y divide-[var(--glass-divider-color)]">
              {rangeLines(shown).map(([label, worth]) => (
                <tr key={label} className="transition-colors hover:bg-[var(--fill-soft)]">
                  <th scope="row" className="px-3.5 py-2 text-left font-medium text-[var(--ink-2)]">
                    {label}
                  </th>
                  <td className="whitespace-nowrap px-3.5 py-2 font-mono font-semibold tabular-nums text-[var(--ink)]">
                    {worth}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
