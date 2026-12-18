"use client";

import { useMemo, useState } from "react";
import {
  computeSensitivityGrid,
  type FcffInputs,
  type FcffOutput,
  type SensitivityPair,
} from "@/lib/finance/fcffValuator";
import { cn } from "@/lib/cn";
import { fmtPct, fmtPrice, fmtSignedPct } from "./formatters";

export type DivergingTone = { tone: "up" | "down" | "base"; strength: number };

/**
 * Where a cell sits against the base case: "up" (emerald) above it and "down" (coral) below it,
 * with a strength from 0 (at the base) to 1 (the grid's extreme on that side).
 */
export function divergingTone(
  value: number,
  base: number,
  min: number,
  max: number,
): DivergingTone {
  if (value > base && max > base) {
    return { tone: "up", strength: Math.min(1, (value - base) / (max - base)) };
  }
  if (value < base && min < base) {
    return { tone: "down", strength: Math.min(1, (base - value) / (base - min)) };
  }
  return { tone: "base", strength: 0 };
}

/**
 * Cell background: the domain color mixed into paper, at most 50%, so ink holds contrast in both themes.
 */
export function heatColor({ tone, strength }: DivergingTone): string {
  if (tone === "base" || strength <= 0) return "var(--paper)";
  const color = tone === "up" ? "var(--fin-cash)" : "var(--fin-risk)";
  const share = Math.round(8 + strength * 42);
  return `color-mix(in srgb, ${color} ${share}%, var(--paper))`;
}

interface SensitivityHeatmapProps {
  inputs: FcffInputs;
  output: FcffOutput;
}

export function SensitivityHeatmap({ inputs, output }: SensitivityHeatmapProps) {
  const [pair, setPair] = useState<SensitivityPair>("wacc_margin");
  const [selected, setSelected] = useState<{ row: number; col: number }>({ row: 2, col: 2 });

  const grid = useMemo(
    () => computeSensitivityGrid(inputs, output, pair),
    [inputs, output, pair],
  );

  const numeric = grid.cells.flat().filter((v): v is number => v !== null);
  const min = numeric.length > 0 ? Math.min(...numeric) : 0;
  const max = numeric.length > 0 ? Math.max(...numeric) : 0;
  const baseVal = grid.cells[grid.baseRowIdx]?.[grid.baseColIdx] ?? output.estimatedValuePerShare;
  const pickedVal = grid.cells[selected.row]?.[selected.col] ?? null;
  const deltaVsBase =
    pickedVal !== null && Math.abs(baseVal) > 1e-6 ? (pickedVal - baseVal) / Math.abs(baseVal) : null;
  const sym = inputs.currencySymbol;

  return (
    <section aria-label="Valuation sensitivity matrix" className="lg-glass-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
            Value-per-Share Sensitivity
          </h3>
          <p className="text-xs text-[var(--ink-3)]">
            {grid.rowAxisLabel} vs. {grid.colAxisLabel} — tap any cell to inspect
          </p>
        </div>

        <div className="lg-glass-segment inline-flex p-0.5" role="group" aria-label="Sensitivity axes">
          <button
            type="button"
            aria-pressed={pair === "wacc_margin"}
            onClick={() => {
              setPair("wacc_margin");
              setSelected({ row: 2, col: 2 });
            }}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              pair === "wacc_margin"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "text-[var(--ink-3)] hover:text-[var(--ink)]",
            )}
          >
            WACC × Margin
          </button>
          <button
            type="button"
            aria-pressed={pair === "growth_margin"}
            onClick={() => {
              setPair("growth_margin");
              setSelected({ row: 2, col: 2 });
            }}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors",
              pair === "growth_margin"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "text-[var(--ink-3)] hover:text-[var(--ink)]",
            )}
          >
            Growth × Margin
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-xs tabular-nums">
          <thead>
            <tr>
              <th className="px-2 py-1.5 text-left text-[10.5px] font-medium text-[var(--ink-3)]">
                {pair === "wacc_margin" ? "WACC \\ Margin" : "Growth \\ Margin"}
              </th>
              {grid.colValues.map((colVal, cIdx) => (
                <th
                  key={cIdx}
                  scope="col"
                  className={cn(
                    "px-2 py-1.5 text-center text-[11px] font-semibold",
                    cIdx === grid.baseColIdx ? "text-[var(--ink)]" : "text-[var(--ink-3)]",
                  )}
                >
                  {fmtPct(colVal, 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rowValues.map((rowVal, rIdx) => (
              <tr key={rIdx}>
                <th
                  scope="row"
                  className={cn(
                    "whitespace-nowrap px-2 py-1.5 text-left text-[11px] font-semibold",
                    rIdx === grid.baseRowIdx ? "text-[var(--ink)]" : "text-[var(--ink-3)]",
                  )}
                >
                  {fmtPct(rowVal, 2)}
                </th>
                {grid.cells[rIdx].map((cell, cIdx) => {
                  const isBase = rIdx === grid.baseRowIdx && cIdx === grid.baseColIdx;
                  const isPicked = rIdx === selected.row && cIdx === selected.col;
                  const colVal = grid.colValues[cIdx];
                  const rowLabel = pair === "wacc_margin" ? "WACC" : "Y2–5 growth";
                  const cellValueLabel = cell !== null ? fmtPrice(cell, sym) : "Invalid";
                  const cellAriaLabel = `${cellValueLabel} at ${fmtPct(rowVal, 2)} ${rowLabel} and ${fmtPct(colVal, 1)} target margin${isBase ? " (base case)" : ""}`;
                  const tone =
                    cell !== null
                      ? divergingTone(cell, baseVal, min, max)
                      : { tone: "base" as const, strength: 0 };

                  return (
                    <td key={cIdx} className="p-0">
                      <button
                        type="button"
                        aria-pressed={isPicked}
                        aria-label={cellAriaLabel}
                        onClick={() => setSelected({ row: rIdx, col: cIdx })}
                        style={{ backgroundColor: heatColor(tone) }}
                        className={cn(
                          "w-full rounded-lg px-2 py-2 text-center text-[12px] font-medium text-[var(--ink)] transition-transform duration-150 hover:scale-[1.02]",
                          isBase && "font-semibold ring-1 ring-[var(--ink)]",
                          isPicked && "ring-2 ring-[var(--blue)]",
                        )}
                      >
                        {cell !== null ? fmtPrice(cell, sym) : "—"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected Scenario Readout */}
      <div
        aria-live="polite"
        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--fill-soft)] px-3.5 py-2 text-xs"
      >
        <span className="text-[var(--ink-2)]">
          At{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {fmtPct(grid.rowValues[selected.row], 2)}
          </strong>{" "}
          {pair === "wacc_margin" ? "initial WACC" : "Y2–5 growth"} and{" "}
          <strong className="font-semibold text-[var(--ink)]">
            {fmtPct(grid.colValues[selected.col], 1)}
          </strong>{" "}
          target margin:
        </span>
        <span className="font-semibold tabular-nums text-[var(--ink)]">
          {pickedVal !== null ? fmtPrice(pickedVal, sym) : "Invalid"}
          {deltaVsBase !== null && !(selected.row === 2 && selected.col === 2) && (
            <span
              className={cn(
                "ml-1.5 text-[11px]",
                deltaVsBase >= 0 ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]",
              )}
            >
              ({fmtSignedPct(deltaVsBase, 1)} vs base)
            </span>
          )}
        </span>
      </div>
    </section>
  );
}
