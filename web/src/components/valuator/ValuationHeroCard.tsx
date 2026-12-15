"use client";

import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { FcffInputs, FcffOutput } from "@/lib/finance/fcffValuator";
import { cn } from "@/components/workspace/cn";
import { fmtAmount, fmtPct, fmtPrice, fmtSignedPct } from "./formatters";

interface ValuationHeroCardProps {
  inputs: FcffInputs;
  output: FcffOutput;
}

export function ValuationHeroCard({ inputs, output }: ValuationHeroCardProps) {
  const { currencySymbol: sym, unitScale } = inputs;
  const hasPositiveSum = output.sumOfPv > 0;
  const pv10Share = hasPositiveSum ? output.pvTenYearFcff / output.sumOfPv : null;
  const pvTermShare = hasPositiveSum ? output.pvTerminalValue / output.sumOfPv : null;
  const pv10BarShare = pv10Share !== null ? Math.max(0, Math.min(1, pv10Share)) : 0;
  const pvTermBarShare =
    pvTermShare !== null ? Math.max(0, Math.min(1 - pv10BarShare, pvTermShare)) : 0;
  const isValidValuation = output.verdict !== "invalid";

  const verdictConfig = {
    undervalued: {
      label: "Undervalued",
      icon: ArrowUpRight,
      pillStyle:
        "bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)] border-[var(--fin-cash-border)]",
      glowColor: "var(--fin-cash)",
    },
    overvalued: {
      label: "Overvalued",
      icon: ArrowDownRight,
      pillStyle:
        "bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)] border-[var(--fin-risk-border)]",
      glowColor: "var(--fin-risk)",
    },
    fair: {
      label: "Near Fair Value",
      icon: Minus,
      pillStyle:
        "bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)] border-[var(--fin-equity-border)]",
      glowColor: "var(--fin-equity)",
    },
    no_price: {
      label: "No Market Price",
      icon: Minus,
      pillStyle:
        "bg-[var(--fin-structure-bg)] text-[var(--fin-structure-ink)] border-[var(--fin-structure-border)]",
      glowColor: "var(--fin-structure)",
    },
    invalid: {
      label: "Check Terminal Spread",
      icon: AlertTriangle,
      pillStyle:
        "bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)] border-[var(--fin-risk-border)]",
      glowColor: "var(--fin-risk)",
    },
  }[output.verdict];

  const VerdictIcon = verdictConfig.icon;

  return (
    <section
      aria-label="Valuation verdict"
      className="lg-glass-card relative overflow-hidden p-5 sm:p-6"
    >
      {/* Subtle optical ambient wash tied to verdict semantics */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full opacity-[0.14] blur-3xl dark:opacity-[0.22]"
        style={{ background: verdictConfig.glowColor }}
      />

      <div className="relative flex flex-col gap-5">
        {/* Top Row: Company + Verdict Pill */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11.5px] font-medium uppercase tracking-[0.08em] text-[var(--ink-3)]">
              {inputs.companyName || "Untitled Company"} · {output.industry.name} · {output.country.name}
            </p>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2
                data-testid="valuator-intrinsic-value"
                className="font-display text-4xl font-semibold tracking-tight tabular-nums text-[var(--ink)] sm:text-[42px]"
              >
                {isValidValuation
                  ? fmtPrice(output.estimatedValuePerShare, sym)
                  : "Invalid"}
              </h2>
              {inputs.currentStockPrice > 0 ? (
                <div className="flex items-center gap-2 text-sm text-[var(--ink-2)]">
                  <span className="text-[var(--ink-3)]">vs. market price</span>
                  <span className="font-semibold tabular-nums text-[var(--ink)]">
                    {fmtPrice(inputs.currentStockPrice, sym)}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-[var(--ink-3)]">
                  Enter a positive market price to compare upside
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span
              data-testid="valuator-verdict-pill"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-tight",
                verdictConfig.pillStyle,
              )}
            >
              <VerdictIcon className="size-3.5" aria-hidden="true" />
              <span>{verdictConfig.label}</span>
              {output.upsidePct !== null && isValidValuation && (
                <span className="tabular-nums">({fmtSignedPct(output.upsidePct, 1)})</span>
              )}
            </span>
            {output.priceAsPctOfValue !== null && isValidValuation && (
              <span className="text-xs tabular-nums text-[var(--ink-3)]">
                Price is {fmtPct(output.priceAsPctOfValue, 0)} of intrinsic value
              </span>
            )}
          </div>
        </div>

        {/* 4 Summary Metric Tiles */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="lg-glass-tile p-3">
            <p className="text-[11px] font-medium text-[var(--ink-3)]">Operating Assets</p>
            <p
              data-testid="valuator-operating-assets"
              className="mt-1 text-base font-semibold tabular-nums text-[var(--ink)]"
            >
              {fmtAmount(output.valueOfOperatingAssets, sym)}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">{unitScale}</p>
          </div>
          <div className="lg-glass-tile p-3">
            <p className="text-[11px] font-medium text-[var(--ink-3)]">Common Equity</p>
            <p
              data-testid="valuator-common-equity"
              className="mt-1 text-base font-semibold tabular-nums text-[var(--ink)]"
            >
              {fmtAmount(output.valueOfCommonEquity, sym)}
            </p>
            <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">
              {inputs.sharesOutstanding.toLocaleString("en-US", { maximumFractionDigits: 1 })} sh
            </p>
          </div>
          <div className="lg-glass-tile p-3">
            <p className="text-[11px] font-medium text-[var(--ink-3)]">PV of 10-Yr Cash Flows</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-[var(--fin-cash-ink)]">
              {fmtAmount(output.pvTenYearFcff, sym)}
            </p>
            <p className="mt-0.5 text-[10.5px] tabular-nums text-[var(--ink-3)]">
              {pv10Share !== null ? `${fmtPct(pv10Share, 0)} of DCF value` : "—"}
            </p>
          </div>
          <div className="lg-glass-tile p-3">
            <p className="text-[11px] font-medium text-[var(--ink-3)]">PV of Terminal Value</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-[var(--fin-equity-ink)]">
              {fmtAmount(output.pvTerminalValue, sym)}
            </p>
            <p className="mt-0.5 text-[10.5px] tabular-nums text-[var(--ink-3)]">
              {pvTermShare !== null ? fmtPct(pvTermShare, 0) : "—"} · g={fmtPct(output.terminalGrowth, 2)}
            </p>
          </div>
        </div>

        {/* Value Split Bar: 10-Yr Explicit Cash Flows vs Terminal Value */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-[var(--ink-3)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-2 rounded-full bg-[var(--fin-cash)]"
              />
              <span>Explicit 10-Year FCFF ({pv10Share !== null ? fmtPct(pv10Share, 0) : "—"})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span>Terminal Value ({pvTermShare !== null ? fmtPct(pvTermShare, 0) : "—"})</span>
              <span
                aria-hidden="true"
                className="inline-block size-2 rounded-full bg-[var(--fin-equity)]"
              />
            </span>
          </div>
          <div className="lg-glass-progress-track flex h-2 w-full overflow-hidden rounded-full">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(pv10BarShare * 100).toFixed(1)}%`,
                background: "var(--fin-cash)",
              }}
            />
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(pvTermBarShare * 100).toFixed(1)}%`,
                background: "var(--fin-equity)",
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
