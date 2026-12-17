"use client";

import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { FcffInputs, FcffOutput, QuartileComparison } from "@/lib/finance/fcffValuator";
import { DAMODARAN_DATA_AS_OF } from "@/lib/finance/damodaranData";
import { cn } from "@/components/workspace/cn";
import { fmtPct, fmtRatio } from "./formatters";

interface DiagnosticsPanelProps {
  inputs: FcffInputs;
  output: FcffOutput;
}

function formatMetric(value: number, format: QuartileComparison["format"]): string {
  return format === "percent" ? fmtPct(value, 1) : fmtRatio(value, 2);
}

function markerPercent(value: number, q1: number, q3: number): number {
  const iqr = Math.max(0.001, q3 - q1);
  const low = q1 - iqr * 0.75;
  const high = q3 + iqr * 0.75;
  const ratio = (value - low) / (high - low);
  return Math.max(4, Math.min(96, ratio * 100));
}

export function DiagnosticsPanel({ output }: DiagnosticsPanelProps) {
  const { diagnostics, industry } = output;

  return (
    <section aria-label="Model diagnostics and industry benchmarks" className="lg-glass-card p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
            Reality Check & Industry Benchmarks
          </h3>
          <p className="text-xs text-[var(--ink-3)]">
            Compared against {industry.name} ({industry.global.firms.toLocaleString("en-US")} global
            firms · {DAMODARAN_DATA_AS_OF})
          </p>
        </div>
      </div>

      {/* 4 Reinvestment & Return Health Pills */}
      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="lg-glass-tile p-3">
          <p className="text-[11px] font-medium text-[var(--ink-3)]">Reinvestment Drag</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--ink)]">
            {fmtPct(diagnostics.reinvestmentDragPct, 1)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">of PV EBIT(1-t)</p>
        </div>
        <div className="lg-glass-tile p-3">
          <p className="text-[11px] font-medium text-[var(--ink-3)]">Marginal ROIC (Y1–10)</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--fin-cash-ink)]">
            {diagnostics.marginalRoic1To10 !== null ? fmtPct(diagnostics.marginalRoic1To10, 1) : "—"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">return on new capital</p>
        </div>
        <div className="lg-glass-tile p-3">
          <p className="text-[11px] font-medium text-[var(--ink-3)]">10-Yr Blended WACC</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--ink)]">
            {fmtPct(diagnostics.compoundedWacc10Yr, 2)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">compounded discount</p>
        </div>
        <div className="lg-glass-tile p-3">
          <p className="text-[11px] font-medium text-[var(--ink-3)]">Base-Year ROIC</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--ink)]">
            {fmtPct(output.baseRoic, 1)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-[var(--ink-3)]">
            terminal {fmtPct(output.terminalRoic, 1)}
          </p>
        </div>
      </div>

      {/* Global Quartile Strips (Q1 - Median - Q3) */}
      <div className="space-y-3.5">
        {diagnostics.comparisons.map((item) => {
          const [q1, median, q3] = item.quartiles;
          const pos = markerPercent(item.companyValue, q1, q3);
          const q1Pos = markerPercent(q1, q1, q3);
          const medPos = markerPercent(median, q1, q3);
          const q3Pos = markerPercent(q3, q1, q3);
          const dotColor =
            item.band === "above_q3" || item.band === "below_q1"
              ? "bg-[var(--fin-debt)]"
              : "bg-[var(--fin-cash)]";

          return (
            <div key={item.id}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--ink-2)]">{item.label}</span>
                <span className="tabular-nums">
                  <span className="font-semibold text-[var(--ink)]">
                    {formatMetric(item.companyValue, item.format)}
                  </span>
                  <span className="ml-2 text-[11px] text-[var(--ink-3)]">
                    Q1 {formatMetric(q1, item.format)} · Med {formatMetric(median, item.format)} · Q3{" "}
                    {formatMetric(q3, item.format)}
                  </span>
                </span>
              </div>
              <div className="relative h-2.5 w-full rounded-full bg-[var(--fill-soft)]">
                {/* Interquartile range bar (Q1..Q3) */}
                <div
                  className="absolute top-0 h-full rounded-full bg-[var(--fin-equity)] opacity-25"
                  style={{
                    left: `${q1Pos}%`,
                    width: `${Math.max(4, q3Pos - q1Pos)}%`,
                  }}
                />
                {/* Median tick */}
                <div
                  aria-hidden="true"
                  className="absolute top-0 h-full w-0.5 bg-[var(--ink-3)] opacity-60"
                  style={{ left: `${medPos}%` }}
                />
                {/* Company assumption marker */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--paper)] shadow-sm",
                    dotColor,
                  )}
                  style={{ left: `${pos}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Contextual Reality Flags */}
      <div className="mt-5 space-y-2">
        {diagnostics.flags.map((flag) => {
          const styles = {
            danger: {
              wrap: "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
              Icon: AlertCircle,
            },
            caution: {
              wrap: "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] text-[var(--fin-debt-ink)]",
              Icon: Info,
            },
            info: {
              wrap: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
              Icon: CheckCircle2,
            },
          }[flag.severity];

          const Icon = styles.Icon;
          return (
            <div
              key={flag.title}
              className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs", styles.wrap)}
            >
              <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">{flag.title}</p>
                <p className="mt-0.5 opacity-90">{flag.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
