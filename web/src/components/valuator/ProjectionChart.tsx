"use client";

import { useState } from "react";
import type { FcffInputs, FcffOutput } from "@/lib/finance/fcffValuator";
import { cn } from "@/lib/cn";
import { fmtCompact, fmtPct } from "./formatters";

interface ProjectionChartProps {
  inputs: FcffInputs;
  output: FcffOutput;
}

type ChartMode = "cashflows" | "returns";

export function ProjectionChart({ inputs, output }: ProjectionChartProps) {
  const [mode, setMode] = useState<ChartMode>("cashflows");
  const [activeIndex, setActiveIndex] = useState<number>(9); // Default Y10 readout

  const rows = [...output.projections, output.terminalYear];
  const active = rows[activeIndex] ?? rows[rows.length - 1];
  const sym = inputs.currencySymbol;

  const width = 540;
  const height = 220;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = plotW / rows.length;

  // Cash-flow scale
  const cfValues = rows.flatMap((r) => [r.revenues, r.ebitAfterTax, r.fcff, 0]);
  const cfMin = Math.min(...cfValues);
  const cfMax = Math.max(...cfValues, 1);
  const cfSpan = Math.max(1, cfMax - cfMin);
  const yCf = (v: number) => padTop + ((cfMax - v) / cfSpan) * plotH;
  const zeroCfY = yCf(0);

  // Return-rate scale
  const rateValues = rows.flatMap((r) => [r.operatingMargin, r.roic, r.costOfCapital]);
  const rateMin = Math.min(0, ...rateValues) - 0.01;
  const rateMax = Math.max(0.12, ...rateValues) + 0.02;
  const rateSpan = Math.max(0.05, rateMax - rateMin);
  const yRate = (v: number) => padTop + ((rateMax - v) / rateSpan) * plotH;

  const buildPath = (getter: (r: (typeof rows)[number]) => number) =>
    rows
      .map((r, i) => {
        const x = padLeft + slotW * i + slotW / 2;
        const y = yRate(getter(r));
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <section aria-label="10-year projection chart" className="lg-glass-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
            10-Year + Terminal Trajectory
          </h3>
          <p className="text-xs text-[var(--ink-3)]">
            Hover or tap any year to inspect exact model numbers
          </p>
        </div>

        <div className="lg-glass-segment inline-flex p-0.5" role="group" aria-label="Chart metric view">
          <button
            type="button"
            aria-pressed={mode === "cashflows"}
            onClick={() => setMode("cashflows")}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              mode === "cashflows"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "text-[var(--ink-3)] hover:text-[var(--ink)]",
            )}
          >
            Cash Flows
          </button>
          <button
            type="button"
            aria-pressed={mode === "returns"}
            onClick={() => setMode("returns")}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              mode === "returns"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "text-[var(--ink-3)] hover:text-[var(--ink)]",
            )}
          >
            Returns
          </button>
        </div>
      </div>

      {/* Live readout strip */}
      <div
        aria-live="polite"
        className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-[var(--fill-soft)] px-3 py-1.5 text-[11.5px] tabular-nums"
      >
        <span className="font-semibold text-[var(--ink)]">{active.label}</span>
        {mode === "cashflows" ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-2)]">
              <span className="size-2 rounded-full bg-[var(--fin-structure)] opacity-60" />
              Rev {fmtCompact(active.revenues, sym)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-2)]">
              <span className="size-2 rounded-full bg-[var(--fin-equity)]" />
              EBIT(1-t) {fmtCompact(active.ebitAfterTax, sym)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--fin-cash-ink)] font-medium">
              <span className="size-2 rounded-full bg-[var(--fin-cash)]" />
              FCFF {fmtCompact(active.fcff, sym)}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 text-[var(--fin-growth-ink)] font-medium">
              <span className="size-2 rounded-full bg-[var(--fin-growth)]" />
              Margin {fmtPct(active.operatingMargin, 1)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--fin-cash-ink)] font-medium">
              <span className="size-2 rounded-full bg-[var(--fin-cash)]" />
              ROIC {fmtPct(active.roic, 1)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--fin-debt-ink)] font-medium">
              <span className="size-2 rounded-full bg-[var(--fin-debt)]" />
              WACC {fmtPct(active.costOfCapital, 2)}
            </span>
          </>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={mode === "cashflows" ? "Projected revenue, EBIT after tax, and FCFF" : "Projected operating margin, ROIC, and cost of capital"}
        className="h-auto w-full select-none"
      >
        {/* Horizontal grid ticks */}
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + frac * plotH;
          const val =
            mode === "cashflows"
              ? cfMax - frac * cfSpan
              : rateMax - frac * rateSpan;
          return (
            <g key={frac}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--rule)"
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[var(--ink-3)] text-[9.5px] tabular-nums"
              >
                {mode === "cashflows" ? fmtCompact(val) : fmtPct(val, 0)}
              </text>
            </g>
          );
        })}

        {mode === "cashflows" ? (
          <>
            <line
              x1={padLeft}
              y1={zeroCfY}
              x2={width - padRight}
              y2={zeroCfY}
              stroke="var(--line-strong)"
              strokeWidth={1}
            />
            {rows.map((r, i) => {
              const cx = padLeft + slotW * i + slotW / 2;
              const revW = Math.min(24, slotW * 0.62);
              const subW = Math.max(5, revW * 0.44);
              const isSelected = i === activeIndex;

              const revTop = yCf(Math.max(0, r.revenues));
              const revH = Math.max(1, Math.abs(zeroCfY - revTop));

              const ebitY = yCf(Math.max(0, r.ebitAfterTax));
              const ebitY2 = yCf(Math.min(0, r.ebitAfterTax));

              const fcffY = yCf(Math.max(0, r.fcff));
              const fcffY2 = yCf(Math.min(0, r.fcff));

              const yearName = r.isTerminal ? "Terminal Year" : `Year ${r.year}`;
              return (
                <g
                  key={r.label}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${yearName} cash flows`}
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveIndex(i)}
                  onFocus={() => setActiveIndex(i)}
                  onClick={() => setActiveIndex(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveIndex(i);
                    }
                  }}
                  className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                >
                  <rect
                    x={padLeft + slotW * i}
                    y={padTop}
                    width={slotW}
                    height={plotH}
                    fill="transparent"
                  />
                  {isSelected && (
                    <rect
                      x={padLeft + slotW * i + 2}
                      y={padTop}
                      width={slotW - 4}
                      height={plotH}
                      rx={6}
                      fill="var(--ink)"
                      fillOpacity={0.05}
                    />
                  )}
                  <rect
                    x={cx - revW / 2}
                    y={revTop}
                    width={revW}
                    height={revH}
                    rx={4}
                    fill="var(--fin-structure)"
                    fillOpacity={isSelected ? 0.34 : 0.22}
                  />
                  <rect
                    x={cx - subW - 1}
                    y={ebitY}
                    width={subW}
                    height={Math.max(2, ebitY2 - ebitY)}
                    rx={3}
                    fill="var(--fin-equity)"
                    fillOpacity={0.85}
                  />
                  <rect
                    x={cx + 1}
                    y={fcffY}
                    width={subW}
                    height={Math.max(2, fcffY2 - fcffY)}
                    rx={3}
                    fill={r.fcff >= 0 ? "var(--fin-cash)" : "var(--fin-risk)"}
                    fillOpacity={0.92}
                  />
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={cn(
                      "text-[9.5px] font-medium",
                      isSelected ? "fill-[var(--ink)] font-semibold" : "fill-[var(--ink-3)]",
                    )}
                  >
                    {r.isTerminal ? "Term" : r.label}
                  </text>
                </g>
              );
            })}
          </>
        ) : (
          <>
            <path
              d={buildPath((r) => r.operatingMargin)}
              fill="none"
              stroke="var(--fin-growth)"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <path
              d={buildPath((r) => r.roic)}
              fill="none"
              stroke="var(--fin-cash)"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <path
              d={buildPath((r) => r.costOfCapital)}
              fill="none"
              stroke="var(--fin-debt)"
              strokeWidth={2}
              strokeDasharray="4 3"
              strokeLinecap="round"
            />

            {rows.map((r, i) => {
              const cx = padLeft + slotW * i + slotW / 2;
              const isSelected = i === activeIndex;
              const yearName = r.isTerminal ? "Terminal Year" : `Year ${r.year}`;
              return (
                <g
                  key={r.label}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${yearName} returns`}
                  aria-pressed={isSelected}
                  onMouseEnter={() => setActiveIndex(i)}
                  onFocus={() => setActiveIndex(i)}
                  onClick={() => setActiveIndex(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveIndex(i);
                    }
                  }}
                  className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                >
                  <rect
                    x={padLeft + slotW * i}
                    y={padTop}
                    width={slotW}
                    height={plotH}
                    fill="transparent"
                  />
                  {isSelected && (
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={padTop + plotH}
                      stroke="var(--line-strong)"
                      strokeWidth={1}
                      strokeDasharray="2 2"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={yRate(r.operatingMargin)}
                    r={isSelected ? 4 : 2.5}
                    fill="var(--fin-growth)"
                  />
                  <circle
                    cx={cx}
                    cy={yRate(r.roic)}
                    r={isSelected ? 4 : 2.5}
                    fill="var(--fin-cash)"
                  />
                  <circle
                    cx={cx}
                    cy={yRate(r.costOfCapital)}
                    r={isSelected ? 4 : 2.5}
                    fill="var(--fin-debt)"
                  />
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={cn(
                      "text-[9.5px] font-medium",
                      isSelected ? "fill-[var(--ink)] font-semibold" : "fill-[var(--ink-3)]",
                    )}
                  >
                    {r.isTerminal ? "Term" : r.label}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>
    </section>
  );
}
