"use client";

import { useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import type { FcffInputs, FcffOutput } from "@/lib/finance/fcffValuator";
import { cn } from "@/lib/cn";
import { fmtAmount, fmtPct } from "./formatters";

interface ProjectionTableProps {
  inputs: FcffInputs;
  output: FcffOutput;
  onExportCsv: () => void;
}

export function ProjectionTable({ inputs, output, onExportCsv }: ProjectionTableProps) {
  const [open, setOpen] = useState(false);
  const rows = [...output.projections, output.terminalYear];
  const sym = inputs.currencySymbol;

  return (
    <section aria-label="10-year financial projection schedule" className="lg-glass-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((prev) => !prev)}
              className="inline-flex min-h-[28px] items-center gap-2 text-left"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 text-[var(--ink-3)] transition-transform duration-200",
                  open && "rotate-180",
                )}
              />
              <span>Full 10-Year + Terminal Schedule</span>
            </button>
          </h3>
          <p className="pl-6 text-xs text-[var(--ink-3)]">
            {open ? "Hide" : "Show"} line-by-line revenues, tax, reinvestment, FCFF, and PV (
            {inputs.unitScale})
          </p>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          className="lg-btn-glass h-8 gap-1.5 px-3 text-xs font-medium"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      {open && (
        <div className="border-t border-[var(--glass-divider-color)] overflow-x-auto">
          <table className="w-full min-w-[780px] text-right text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[var(--glass-divider-color)] bg-[var(--fill-soft)] text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-3)]">
                <th scope="col" className="px-4 py-2.5 text-left">
                  Year
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Growth
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Revenues
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Margin
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Tax
                </th>
                <th scope="col" className="px-3 py-2.5">
                  EBIT(1-t)
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Reinvest
                </th>
                <th scope="col" className="px-3 py-2.5">
                  FCFF
                </th>
                <th scope="col" className="px-3 py-2.5">
                  WACC
                </th>
                <th scope="col" className="px-3 py-2.5">
                  PV(FCFF)
                </th>
                <th scope="col" className="px-4 py-2.5">
                  ROIC
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-divider-color)]">
              {rows.map((row) => (
                <tr
                  key={row.label}
                  className={cn(
                    "transition-colors hover:bg-[var(--fill-soft)]",
                    row.isTerminal && "bg-[var(--fin-equity-bg)]/50 font-semibold",
                  )}
                >
                  <td className="px-4 py-2 text-left font-semibold text-[var(--ink)]">
                    {row.label}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">{fmtPct(row.revenueGrowth, 2)}</td>
                  <td className="px-3 py-2 text-[var(--ink)]">{fmtAmount(row.revenues, sym)}</td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {fmtPct(row.operatingMargin, 1)}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-3)]">{fmtPct(row.taxRate, 1)}</td>
                  <td className="px-3 py-2 text-[var(--ink)]">
                    {fmtAmount(row.ebitAfterTax, sym)}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {fmtAmount(row.reinvestment, sym)}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-2 font-medium",
                      row.fcff >= 0 ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]",
                    )}
                  >
                    {fmtAmount(row.fcff, sym)}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">{fmtPct(row.costOfCapital, 2)}</td>
                  <td className="px-3 py-2 font-medium text-[var(--ink)]">
                    {fmtAmount(row.pvFcff, sym)}
                  </td>
                  <td className="px-4 py-2 text-[var(--ink-2)]">{fmtPct(row.roic, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
