"use client";

// What only some people want to see, folded away: every one of the ten years, and where it all is in the spreadsheet.

import { ChevronDown, ExternalLink, FileSpreadsheet, Table2 } from "lucide-react";
import { useId } from "react";
import { signed } from "@/components/value/money";
import { SPREADSHEET as S, TEN_YEARS as T } from "@/copy/workbook";
import { cn } from "@/lib/cn";
import type { ProjectionYear } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { rowsOf, yearName } from "./saved";
import { share } from "./writing";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const amount = (n: number): string => signed(whole.format(n || 0));
const RATES = new Set<keyof ProjectionYear>([
  "revenueGrowth",
  "operatingMargin",
  "taxRate",
  "costOfCapital",
  "roic",
]);
const PRIMARY_AMOUNTS = new Set<keyof ProjectionYear>(["revenues", "ebitAfterTax", "pvFcff"]);
const COLUMNS = Object.keys(T.columns) as Array<keyof typeof T.columns>;

export function TenYears({ output }: Pick<Worked, "output">) {
  const id = useId();
  const rows = rowsOf({ output });

  return (
    <details className="group lg-glass-card mb-5 overflow-hidden">
      <summary className="flex min-h-[56px] w-full cursor-pointer list-none items-center justify-between gap-3 !rounded-none !px-5 !py-4 text-left transition-colors hover:bg-[var(--fill-soft)] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-3">
          <span className="lg-glass-tile flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-2)]">
            <Table2 className="size-4 !transform-none" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="font-display block text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]">
              {T.title}
            </span>
            <span className="mt-0.5 block text-xs font-normal text-[var(--ink-3)]">
              {T.caption}
            </span>
          </span>
        </span>
        <span className="lg-btn-icon pointer-events-none flex size-8 shrink-0 items-center justify-center text-[var(--ink-2)]">
          <ChevronDown
            className="size-4 ![transform:rotate(0deg)] transition-transform duration-200 group-open:![transform:rotate(180deg)]"
            aria-hidden="true"
          />
        </span>
      </summary>

      <div
        className="max-h-[560px] overflow-auto border-t border-[var(--glass-divider-color)]"
        role="region"
        aria-labelledby={id}
        tabIndex={0}
      >
        <table className="w-full min-w-[1060px] border-collapse text-right font-mono text-xs tabular-nums">
          <caption id={id} className="sr-only">
            {T.caption}
          </caption>
          <thead className="sticky top-0 z-20 shadow-[inset_0_-1px_0_var(--glass-divider-color)] backdrop-blur-md [background:var(--glass-bg-bar)]">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-30 whitespace-nowrap border-r border-[var(--glass-divider-color)] px-4 py-3 text-left align-bottom font-sans text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)] backdrop-blur-md [background:var(--glass-bg-thick)]"
              >
                {T.year}
              </th>
              {COLUMNS.map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="min-w-[82px] px-3.5 py-3 align-bottom font-sans text-[11px] font-semibold leading-tight text-balance text-[var(--ink-2)] last:pr-5"
                >
                  {T.columns[key]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-divider-color)]">
            {rows.map((y) => {
              const isTerminal = y.year > 10;
              return (
                <tr
                  key={y.year}
                  data-total={isTerminal}
                  className={cn(
                    "transition-colors hover:bg-[var(--fill-soft)]",
                    isTerminal && "bg-fin-equity-bg/60 font-semibold",
                  )}
                >
                  <th
                    scope="row"
                    className={cn(
                      "sticky left-0 z-10 whitespace-nowrap border-r border-[var(--glass-divider-color)] px-4 py-2.5 text-left font-sans text-xs font-semibold text-[var(--ink)]",
                      isTerminal ? "bg-fin-equity-bg" : "bg-[var(--paper)]",
                    )}
                  >
                    {yearName(y)}
                  </th>
                  {COLUMNS.map((key) => {
                    const isFcff = key === "fcff";
                    const isPrimary = PRIMARY_AMOUNTS.has(key);
                    const isMuted = key === "taxRate";
                    return (
                      <td
                        key={key}
                        className={cn(
                          "whitespace-nowrap px-3.5 py-2.5 last:pr-5",
                          isFcff
                            ? cn(
                                "font-semibold",
                                y.fcff >= 0
                                  ? "text-[var(--fin-cash-ink)]"
                                  : "text-[var(--fin-risk-ink)]",
                              )
                            : isPrimary || isTerminal
                              ? "font-medium text-[var(--ink)]"
                              : isMuted
                                ? "text-[var(--ink-3)]"
                                : "text-[var(--ink-2)]",
                        )}
                      >
                        {(RATES.has(key) ? share : amount)(y[key])}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function InSpreadsheet() {
  return (
    <details className="group lg-glass-card overflow-hidden">
      <summary className="flex min-h-[56px] w-full cursor-pointer list-none items-center justify-between gap-3 !rounded-none !px-5 !py-4 text-left transition-colors hover:bg-[var(--fill-soft)] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-3">
          <span className="lg-glass-tile flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-2)]">
            <FileSpreadsheet className="size-4 !transform-none" aria-hidden="true" />
          </span>
          <span className="font-display text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]">
            {S.title}
          </span>
        </span>
        <span className="lg-btn-icon pointer-events-none flex size-8 shrink-0 items-center justify-center text-[var(--ink-2)]">
          <ChevronDown
            className="size-4 ![transform:rotate(0deg)] transition-transform duration-200 group-open:![transform:rotate(180deg)]"
            aria-hidden="true"
          />
        </span>
      </summary>

      <div className="space-y-4 border-t border-[var(--glass-divider-color)] px-5 py-5">
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-2)]">{S.text}</p>

        <div
          className="overflow-x-auto rounded-xl border border-[var(--glass-divider-color)] bg-[var(--glass-tile-bg)]"
          role="region"
          aria-label={S.title}
          tabIndex={0}
        >
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-3)]">
                <th scope="col" className="w-1/2 px-4 py-2.5 text-left">
                  {S.what}
                </th>
                <th scope="col" className="px-4 py-2.5 text-left">
                  {S.where}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-divider-color)]">
              {S.places.map(([what, where]) => (
                <tr key={what} className="transition-colors hover:bg-[var(--fill-soft)]">
                  <th scope="row" className="px-4 py-2.5 font-medium text-[var(--ink)]">
                    {what}
                  </th>
                  <td className="px-4 py-2.5 font-mono text-xs text-[var(--ink-2)]">{where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {[S.sheet, S.notes].map(({ href, label }) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 !px-4 !py-2.5 text-xs font-medium !text-[var(--ink)] !no-underline sm:text-sm"
            >
              <span>{label}</span>
              <ExternalLink
                className="size-3.5 shrink-0 text-[var(--ink-3)]"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>
      </div>
    </details>
  );
}
