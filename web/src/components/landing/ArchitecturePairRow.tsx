"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Layers, RotateCcw, X } from "lucide-react";
import { DiversifiedBarsIcon, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";

type WidgetTabId = "calculators" | "matrices" | "formulas" | "quizzes";
type CalcPresetId = "mature" | "market" | "growth";
type FormulaVarId = "fcff" | "wacc" | "g";
type QuizChoiceId = "yes" | "no";

const WIDGET_TABS: readonly { id: WidgetTabId; label: string }[] = [
  { id: "calculators", label: "Calculators" },
  { id: "matrices", label: "Matrices" },
  { id: "formulas", label: "Formulas" },
  { id: "quizzes", label: "Quizzes" },
];

const CORPUS_CHIPS = ["Slides", "Transcripts", "Charts"] as const;

const CALC_RF = 4.2;
const CALC_ERP = 5.0;
const CALC_TAX = 0.25;
const CALC_FCFF1 = 120; // $M
const CALC_TERMINAL_G = 2.5; // %

interface CalcPreset {
  id: CalcPresetId;
  label: string;
  beta: number;
  debtWeight: number; // fraction D / (D + E)
  preTaxKd: number; // %
}

const CALC_PRESETS: readonly CalcPreset[] = [
  { id: "mature", label: "Mature 0.85β", beta: 0.85, debtWeight: 0.3, preTaxKd: 5.2 },
  { id: "market", label: "Market 1.00β", beta: 1.0, debtWeight: 0.2, preTaxKd: 5.4 },
  { id: "growth", label: "Growth 1.35β", beta: 1.35, debtWeight: 0.1, preTaxKd: 6.2 },
];

function computeWaccModel(preset: CalcPreset) {
  const ke = CALC_RF + preset.beta * CALC_ERP;
  const afterTaxKd = preset.preTaxKd * (1 - CALC_TAX);
  const equityWeight = 1 - preset.debtWeight;
  const wacc = equityWeight * ke + preset.debtWeight * afterTaxKd;
  const taxShield = preset.debtWeight * preset.preTaxKd * CALC_TAX;
  const impliedEv = Math.round(CALC_FCFF1 / ((wacc - CALC_TERMINAL_G) / 100));
  return { ke, afterTaxKd, equityWeight, wacc, taxShield, impliedEv };
}

const MATRIX_WACCS = [7.5, 8.5, 9.5] as const;
const MATRIX_GROWTHS = [2.0, 2.5, 3.0] as const;
const MATRIX_FCFF1 = 120; // $M
const BASE_WACC = 8.5;
const BASE_G = 2.5;
const BASE_EV = Math.round(MATRIX_FCFF1 / ((BASE_WACC - BASE_G) / 100)); // $2,000M
const MIN_EV = Math.round(MATRIX_FCFF1 / ((9.5 - 2.0) / 100)); // $1,600M
const MAX_EV = Math.round(MATRIX_FCFF1 / ((7.5 - 3.0) / 100)); // $2,667M

function computeMatrixEv(wacc: number, g: number): number {
  return Math.round(MATRIX_FCFF1 / ((wacc - g) / 100));
}

function formatMillions(amount: number): string {
  return `$${amount.toLocaleString("en-US")}M`;
}

interface FormulaVariable {
  id: FormulaVarId;
  symbol: string;
  name: string;
  unit: string;
  definition: string;
  rule: string;
}

const FORMULA_VARIABLES: readonly FormulaVariable[] = [
  {
    id: "fcff",
    symbol: "FCFF₁",
    name: "Next-Year Free Cash Flow to the Firm",
    unit: "$M / yr · pre-debt",
    definition: "EBIT(1 − t) minus net CapEx and Δ non-cash working capital in year 1 of stability.",
    rule: "Tie reinvestment directly to stable growth: Reinvestment Rate = g / ROIC.",
  },
  {
    id: "wacc",
    symbol: "WACC",
    name: "Weighted Average Cost of Capital",
    unit: "% nominal · annual",
    definition: "Market-value weighted cost of equity and after-tax debt matching cash flow risk.",
    rule: "Always weight by market values of equity and debt — never accounting book values.",
  },
  {
    id: "g",
    symbol: "g",
    name: "Stable Perpetual Growth Rate",
    unit: "% nominal · perpetuity",
    definition: "Constant long-run annual cash flow growth rate assumed once the business matures.",
    rule: "Cap perpetual g at or below the risk-free rate in the valuation currency.",
  },
];

const QUIZ_OPTIONS: readonly { id: QuizChoiceId; label: string; correct: boolean }[] = [
  { id: "yes", label: "Yes — convert lease commitments to debt", correct: true },
  { id: "no", label: "No — keep leases off-balance-sheet", correct: false },
];

export function ArchitecturePairRow() {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const firstQuizOptionRef = useRef<HTMLButtonElement>(null);

  const [activeTab, setActiveTab] = useState<WidgetTabId>("calculators");
  const [calcPresetId, setCalcPresetId] = useState<CalcPresetId>("market");
  const [selectedCell, setSelectedCell] = useState<{ wacc: number; g: number }>({
    wacc: BASE_WACC,
    g: BASE_G,
  });
  const [activeFormulaVar, setActiveFormulaVar] = useState<FormulaVarId>("fcff");
  const [quizChoice, setQuizChoice] = useState<QuizChoiceId | null>(null);
  const [expanded, setExpanded] = useState(false);

  const activePreset =
    CALC_PRESETS.find((preset) => preset.id === calcPresetId) ?? CALC_PRESETS[1];
  const calcResult = computeWaccModel(activePreset);
  const selectedEv = computeMatrixEv(selectedCell.wacc, selectedCell.g);
  const isBaseSelection = selectedCell.wacc === BASE_WACC && selectedCell.g === BASE_G;
  const deltaVsBasePct = ((selectedEv - BASE_EV) / BASE_EV) * 100;
  const selectedFormula =
    FORMULA_VARIABLES.find((item) => item.id === activeFormulaVar) ?? FORMULA_VARIABLES[0];

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % WIDGET_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + WIDGET_TABS.length) % WIDGET_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = WIDGET_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(WIDGET_TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <section
      aria-label="Interactive widgets and grounded corpus architecture"
      className="rex-pair-row"
    >
      {/* ── LEFT PANE: Interactive A2UI Widget Explorer (exactly 2 direct children for subgrid) ── */}
      <article id="widgets" className="rex-pane scroll-mt-[72px]">
        {/* Direct Child 1: Interactive Stage */}
        <div className="flex flex-col justify-between gap-5 px-[var(--pane-inset)] pb-6 pt-[clamp(2.5rem,4.5vw,3.75rem)]">
          {/* Top Picker Row: Segmented Tabs + Passive Corpus Chips */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            <div
              role="tablist"
              aria-label="A2UI widget families"
              className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-1"
            >
              {WIDGET_TABS.map((tab, index) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(node) => {
                      tabRefs.current[index] = node;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={cn(
                      "min-h-[36px] cursor-pointer rounded-full px-3 py-2 text-[12.5px] leading-none tracking-[-0.01em] transition-[background-color,color,box-shadow] duration-150 sm:min-h-0 sm:py-1.5",
                      selected
                        ? "bg-[var(--fill)] font-medium text-[var(--on-fill)] shadow-xs"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] text-[var(--muted)]">Grounded in:</span>
              {CORPUS_CHIPS.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex select-none items-center rounded-full border border-[var(--rule)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted)]"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          {/* Interactive Mini-Widget Preview Cards (keep all 4 aria-controls panels mounted) */}
          {WIDGET_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <div
                key={tab.id}
                role="tabpanel"
                id={`${baseId}-panel-${tab.id}`}
                aria-labelledby={`${baseId}-tab-${tab.id}`}
                hidden={!isActive}
                className={cn(
                  "@container min-h-[228px] min-w-0 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5 shadow-[0_1px_2px_rgba(24,29,22,0.04)] @[340px]:p-5",
                  isActive ? "flex flex-col justify-between" : "hidden",
                )}
              >
                {isActive && tab.id === "calculators" ? (
              <div className="flex flex-1 flex-col justify-between gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Beta and leverage profile presets"
                    className="inline-flex flex-wrap items-center gap-1.5"
                  >
                    {CALC_PRESETS.map((preset) => {
                      const active = preset.id === activePreset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCalcPresetId(preset.id)}
                          className={cn(
                            "min-h-[36px] cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[11.5px] tabular-nums transition-colors duration-150 sm:min-h-0",
                            active
                              ? "border-[var(--fill)] bg-[var(--fill)] font-medium text-[var(--on-fill)]"
                              : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--ink-2)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                    D/V {Math.round(activePreset.debtWeight * 100)}% · Rf {CALC_RF.toFixed(1)}%
                  </span>
                </div>

                {/* Live Computed Metrics */}
                <div className="grid grid-cols-1 gap-2 @[280px]:grid-cols-3">
                  <div className="min-w-0 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-2 @[360px]:px-3 @[360px]:py-2.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      Cost of Equity
                    </div>
                    <div className="mt-1 font-mono text-[14px] font-semibold tabular-nums text-[var(--ink)] @[340px]:text-[16px] @[400px]:text-[18px]">
                      {calcResult.ke.toFixed(2)}%
                    </div>
                  </div>
                  <div className="min-w-0 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-2 @[360px]:px-3 @[360px]:py-2.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      WACC
                    </div>
                    <div className="mt-1 font-mono text-[14px] font-semibold tabular-nums text-[var(--ink)] @[340px]:text-[16px] @[400px]:text-[18px]">
                      {calcResult.wacc.toFixed(2)}%
                    </div>
                  </div>
                  <div className="min-w-0 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-2 @[360px]:px-3 @[360px]:py-2.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      Implied EV
                    </div>
                    <div className="mt-1 font-mono text-[14px] font-semibold tabular-nums text-[var(--blue)] @[340px]:text-[16px] @[400px]:text-[18px]">
                      {formatMillions(calcResult.impliedEv)}
                    </div>
                  </div>
                </div>

                {/* Ke vs WACC Bar Comparison */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                    <span>
                      Ke = {CALC_RF.toFixed(1)}% + {activePreset.beta.toFixed(2)} ×{" "}
                      {CALC_ERP.toFixed(1)}%
                    </span>
                    <span>
                      Tax shield −{calcResult.taxShield.toFixed(2)}%
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 font-mono text-[11px] text-[var(--muted)]">Ke</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--track)]">
                        <div
                          className="h-full rounded-full bg-[var(--blue)] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                          style={{ width: `${Math.min(100, (calcResult.ke / 12.5) * 100)}%` }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-[11px] tabular-nums text-[var(--ink-2)]">
                        {calcResult.ke.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 font-mono text-[11px] text-[var(--muted)]">WACC</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--track)]">
                        <div
                          className="h-full rounded-full bg-[var(--ink)] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                          style={{ width: `${Math.min(100, (calcResult.wacc / 12.5) * 100)}%` }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-[11px] font-medium tabular-nums text-[var(--ink)]">
                        {calcResult.wacc.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {isActive && tab.id === "matrices" ? (
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--muted)]">
                    WACC × Terminal Growth (g)
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                    FCFF₁ $120M
                  </span>
                </div>

                {/* 3x3 Interactive Sensitivity Table */}
                <table
                  aria-label="Enterprise Value sensitivity by WACC and terminal growth"
                  className="-mx-1.5 w-[calc(100%+0.75rem)] table-fixed border-separate border-spacing-1.5"
                >
                  <thead>
                    <tr>
                      <th
                        scope="col"
                        className="w-[46px] text-left font-mono text-[10.5px] font-normal text-[var(--muted)] @[340px]:w-[58px]"
                      >
                        WACC \ g
                      </th>
                      {MATRIX_GROWTHS.map((g) => (
                        <th
                          key={g}
                          scope="col"
                          className="text-center font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]"
                        >
                          {g.toFixed(1)}%
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIX_WACCS.map((wacc) => (
                      <tr key={wacc}>
                        <th
                          scope="row"
                          className="text-left font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]"
                        >
                          {wacc.toFixed(1)}%
                        </th>
                        {MATRIX_GROWTHS.map((g) => {
                          const ev = computeMatrixEv(wacc, g);
                          const isSelected =
                            selectedCell.wacc === wacc && selectedCell.g === g;
                          const isBase = wacc === BASE_WACC && g === BASE_G;
                          const norm = (ev - MIN_EV) / (MAX_EV - MIN_EV);

                          let cellBg: string;
                          let cellBorder: string;
                          if (ev > BASE_EV) {
                            const pct = Math.round(10 + norm * 12);
                            cellBg = `color-mix(in srgb, var(--positive) ${pct}%, var(--paper))`;
                            cellBorder = `color-mix(in srgb, var(--positive) 30%, var(--rule))`;
                          } else if (ev < BASE_EV) {
                            const pct = Math.round(8 + (1 - norm) * 10);
                            cellBg = `color-mix(in srgb, var(--danger) ${pct}%, var(--paper))`;
                            cellBorder = `color-mix(in srgb, var(--danger) 28%, var(--rule))`;
                          } else {
                            cellBg = `color-mix(in srgb, var(--blue) 12%, var(--paper))`;
                            cellBorder = `color-mix(in srgb, var(--blue) 35%, var(--rule))`;
                          }

                          return (
                            <td key={`${wacc}-${g}`} className="p-0">
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                aria-label={`WACC ${wacc.toFixed(1)}%, terminal growth ${g.toFixed(1)}%, Enterprise Value ${formatMillions(ev)}${isBase ? ", Base Case" : ""}`}
                                onClick={() => setSelectedCell({ wacc, g })}
                                style={
                                  isSelected
                                    ? undefined
                                    : { backgroundColor: cellBg, borderColor: cellBorder }
                                }
                                className={cn(
                                  "w-full cursor-pointer rounded-[7px] border px-1 py-2 text-center font-mono text-[11px] tabular-nums transition-[transform,background-color,border-color,color] duration-150 @[340px]:px-2 @[340px]:text-[12px]",
                                  isSelected
                                    ? "border-[var(--fill)] bg-[var(--fill)] font-semibold text-[var(--on-fill)] shadow-xs"
                                    : "font-medium text-[var(--ink)] hover:brightness-95 dark:hover:brightness-110",
                                )}
                              >
                                {formatMillions(ev)}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div
                  aria-live="polite"
                  className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2 font-mono text-[11.5px] tabular-nums text-[var(--ink-2)]"
                >
                  Selected: WACC {selectedCell.wacc.toFixed(1)}% · g {selectedCell.g.toFixed(1)}%{" "}
                  -&gt; <span className="font-semibold text-[var(--ink)]">{formatMillions(selectedEv)}</span>{" "}
                  {isBaseSelection
                    ? "(Base Case)"
                    : `(${deltaVsBasePct >= 0 ? "+" : ""}${deltaVsBasePct.toFixed(1)}% vs base)`}
                </div>
              </div>
            ) : null}

            {isActive && tab.id === "formulas" ? (
              <div className="flex flex-1 flex-col justify-between gap-3.5">
                {/* Crisp Display Equation */}
                <div className="flex flex-col items-center justify-center rounded-[9px] border border-[var(--rule)] bg-[var(--wash)] px-4 py-3.5 text-center">
                  <div className="font-mono text-[15px] font-medium tracking-[-0.02em] text-[var(--ink)] @[340px]:text-[18px] @[400px]:text-[20px]">
                    <span className="text-[var(--muted)]">EV = </span>
                    <span
                      className={cn(
                        "rounded-[5px] px-1 py-0.5 transition-colors",
                        activeFormulaVar === "fcff"
                          ? "bg-[var(--fill)] text-[var(--on-fill)]"
                          : "text-[var(--ink)]",
                      )}
                    >
                      FCFF₁
                    </span>
                    <span className="text-[var(--muted)]"> / (</span>
                    <span
                      className={cn(
                        "rounded-[5px] px-1 py-0.5 transition-colors",
                        activeFormulaVar === "wacc"
                          ? "bg-[var(--fill)] text-[var(--on-fill)]"
                          : "text-[var(--ink)]",
                      )}
                    >
                      WACC
                    </span>
                    <span className="text-[var(--muted)]"> − </span>
                    <span
                      className={cn(
                        "rounded-[5px] px-1 py-0.5 transition-colors",
                        activeFormulaVar === "g"
                          ? "bg-[var(--fill)] text-[var(--on-fill)]"
                          : "text-[var(--ink)]",
                      )}
                    >
                      g
                    </span>
                    <span className="text-[var(--muted)]">)</span>
                  </div>

                  {/* Variable Inspector Pill Buttons */}
                  <div
                    role="group"
                    aria-label="Inspect formula variables"
                    className="mt-3 flex flex-wrap items-center justify-center gap-1.5"
                  >
                    {FORMULA_VARIABLES.map((item) => {
                      const active = item.id === activeFormulaVar;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setActiveFormulaVar(item.id)}
                          className={cn(
                            "min-h-[36px] cursor-pointer rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors duration-150 sm:min-h-0",
                            active
                              ? "border-[var(--fill)] bg-[var(--fill)] font-medium text-[var(--on-fill)]"
                              : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line)] hover:text-[var(--ink)]",
                          )}
                        >
                          {item.symbol}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Variable Inspector Detail */}
                <div className="space-y-1.5 text-[12.5px] leading-[1.45]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-[var(--ink)]">
                      {selectedFormula.symbol} · {selectedFormula.name}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      {selectedFormula.unit}
                    </span>
                  </div>
                  <p className="text-[var(--ink-2)]">{selectedFormula.definition}</p>
                  <p className="font-mono text-[11px] text-[var(--muted)]">
                    Damodaran rule: <span className="text-[var(--ink)]">{selectedFormula.rule}</span>
                  </p>
                </div>
              </div>
            ) : null}

            {isActive && tab.id === "quizzes" ? (
              <div className="flex flex-1 flex-col justify-between gap-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted)]">
                      Quick Drill · Cost of Capital
                    </span>
                    <p className="text-[14px] font-medium leading-[1.4] text-[var(--ink)]">
                      Should operating lease commitments be capitalized as debt when computing
                      WACC?
                    </p>
                  </div>
                  {quizChoice !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuizChoice(null);
                        firstQuizOptionRef.current?.focus();
                      }}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] transition-colors hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {QUIZ_OPTIONS.map((option, optionIndex) => {
                    const isPicked = quizChoice === option.id;
                    const isCorrectPick = isPicked && option.correct;
                    const isWrongPick = isPicked && !option.correct;

                    return (
                      <button
                        key={option.id}
                        ref={optionIndex === 0 ? firstQuizOptionRef : undefined}
                        type="button"
                        aria-pressed={isPicked}
                        onClick={() => setQuizChoice(option.id)}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-3 rounded-[9px] border px-3.5 py-2.5 text-left text-[13px] transition-colors duration-150",
                          isCorrectPick
                            ? "border-[#047857] bg-[#047857]/10 font-medium text-[var(--ink)] dark:border-[#3dd68c] dark:bg-[#3dd68c]/12"
                            : isWrongPick
                              ? "border-[#c8281d] bg-[#c8281d]/10 font-medium text-[var(--ink)] dark:border-[#ff7b72] dark:bg-[#ff7b72]/12"
                              : "border-[var(--rule)] bg-[var(--wash)] text-[var(--ink-2)] hover:border-[var(--line)] hover:text-[var(--ink)]",
                        )}
                      >
                        <span>{option.label}</span>
                        {isCorrectPick ? (
                          <Check
                            className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#3dd68c]"
                            aria-hidden="true"
                          />
                        ) : isWrongPick ? (
                          <X
                            className="h-4 w-4 shrink-0 text-[#c8281d] dark:text-[#ff7b72]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div aria-live="polite" className="min-h-[34px] text-[12px] leading-[1.45]">
                  {quizChoice === "yes" ? (
                    <p className="font-medium text-[#047857] dark:text-[#3dd68c]">
                      Correct — operating leases are contractual debt commitments; discount them at
                      the pre-tax cost of debt and include the PV in WACC weights.
                    </p>
                  ) : quizChoice === "no" ? (
                    <p className="font-medium text-[#c8281d] dark:text-[#ff7b72]">
                      Not quite — off-balance-sheet leases still carry fixed default risk and must
                      be capitalized into debt when computing WACC.
                    </p>
                  ) : (
                    <p className="font-mono text-[11px] text-[var(--muted)]">
                      Select an answer for instant Damodaran grading.
                    </p>
                  )}
                </div>
              </div>
            ) : null}
              </div>
            );
          })}
        </div>

        {/* Direct Child 2: Editorial Lead-In Copy */}
        <div className="flex flex-col justify-end px-[var(--pane-inset)] pb-[clamp(2.5rem,4.5vw,3.75rem)] pt-2">
          <div className="rex-lead-in text-[16.5px] leading-[1.52] sm:text-[17.5px]">
            <h2 className="rex-lead-head font-display font-medium tracking-[-0.02em]">
              {WIDGET_NAMES.length} interactive A2UI financial widgets.
            </h2>
            <p>
              When an explanation calls for math, sensitivity convexity, or practice drills, the
              tutor renders live calculators, two-way heatmaps, KaTeX breakdowns, and
              instant-grading quizzes directly in the right pane.
            </p>
            <p className="rex-lead-coda text-[14.5px]">
              <Link
                href="/learn/valuation-online"
                className="font-medium text-[var(--ink)] underline decoration-[var(--rule)] underline-offset-4 transition-colors hover:decoration-[var(--ink)]"
              >
                Open Valuation Studio →
              </Link>
            </p>
          </div>
        </div>
      </article>

      {/* ── RIGHT PANE: 3-Layer Hover-Lifting Grounded Corpus Stack (exactly 2 direct children) ── */}
      <article className="rex-pane group">
        {/* Direct Child 1: 3-Layer Stack Visual Stage */}
        <div className="flex flex-col items-center justify-between gap-4 px-[var(--pane-inset)] pb-6 pt-[clamp(2.5rem,4.5vw,3.75rem)]">
          {/* Keyboard & Touch Toggle */}
          <div className="flex w-full items-center justify-end">
            <button
              type="button"
              aria-pressed={expanded}
              aria-controls={`${baseId}-stack`}
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-3 py-1.5 text-[12px] font-medium leading-none text-[var(--ink-2)] transition-[background-color,color,border-color] duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] sm:min-h-0"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{expanded ? "Stack layers" : "Expand layers"}</span>
            </button>
          </div>

          {/* Centered 3-Layer Hover-Lifting Stack */}
          <div
            id={`${baseId}-stack`}
            data-expanded={expanded ? "true" : "false"}
            role="group"
            aria-label="Three-layer grounded corpus stack: archive, hybrid RAG index, and live studio UI"
            className="rex-stack-stage relative mx-auto my-auto flex h-[256px] w-full max-w-[340px] items-center justify-center"
          >
            {/* Soft Contact Shadow */}
            <div
              aria-hidden="true"
              className={cn(
                "rex-stack-shadow pointer-events-none absolute bottom-1.5 h-8 w-[240px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(24,29,22,0.22),transparent_72%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.6),transparent_72%)]",
                expanded &&
                  "[transform:scale(1.06)] blur-[8px] opacity-60 motion-reduce:blur-none motion-reduce:[transform:none]",
              )}
            />

            {/* Layer 1: Base — Course Archive */}
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="pointer-events-auto w-[280px] max-w-[calc(100%-8px)] translate-y-[70px] rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3 shadow-sm">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                  <span>LAYER 01 · ARCHIVE</span>
                  <span>PDF · MP4</span>
                </div>
                <p className="mt-1 text-[13px] font-medium leading-snug text-[var(--ink)]">
                  13 Courses · 400+ Lectures &amp; Slides
                </p>
              </div>
            </div>

            {/* Layer 2: Middle — Citation & Rerank Index */}
            <div
              className={cn(
                "rex-stack-mid pointer-events-none absolute inset-0 z-20 flex items-center justify-center",
                expanded && "[transform:translateY(-6%)]",
              )}
            >
              <div className="pointer-events-auto w-[280px] max-w-[calc(100%-8px)] translate-y-[16px] rounded-[14px] border border-[#b080f6]/40 bg-[color-mix(in_srgb,#b080f6_8%,var(--paper))] px-4 py-3 shadow-md backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--ink-2)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[linear-gradient(135deg,#8ab0ff,#b080f6)]"
                    />
                    <span>LAYER 02 · HYBRID RAG</span>
                  </span>
                  <span className="text-[var(--muted)]">TOP-K</span>
                </div>
                <p className="mt-1 text-[13px] font-medium leading-snug text-[var(--ink)]">
                  Vector + BM25 · Neural Reranker
                </p>
              </div>
            </div>

            {/* Layer 3: Top — Live Obsidian Studio Surface */}
            <div
              className={cn(
                "rex-stack-top pointer-events-none absolute inset-0 z-30 flex items-center justify-center",
                expanded && "[transform:translateY(-18%)]",
              )}
            >
              <div className="pointer-events-auto w-[280px] max-w-[calc(100%-8px)] -translate-y-[34px] rounded-[14px] border border-white/[0.14] bg-[#10120f] px-4 py-3.5 text-[#ececea] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.45)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#a3aa9f]">
                    <DiversifiedBarsIcon size={16} />
                    <span>LAYER 03 · STUDIO UI</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium text-[#3dd68c]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#3dd68c]"
                    />
                    <span>Cited</span>
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#ececea]">Valuation Studio</span>
                  <span className="inline-flex items-center rounded-full border border-[#8ab0ff]/35 bg-[#8ab0ff]/12 px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#8ab0ff]">
                    WACC 8.17%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-center font-mono text-[11px] text-[var(--muted)]">
            Hover or expand to inspect the 3-layer stack
          </p>
        </div>

        {/* Direct Child 2: Editorial Lead-In Copy */}
        <div className="flex flex-col justify-end px-[var(--pane-inset)] pb-[clamp(2.5rem,4.5vw,3.75rem)] pt-2">
          <div className="rex-lead-in text-[16.5px] leading-[1.52] sm:text-[17.5px]">
            <h2 className="rex-lead-head font-display font-medium tracking-[-0.02em]">
              Three-layer grounded studio architecture.
            </h2>
            <p>
              Professor Damodaran&apos;s raw syllabus archive feeds a hybrid citation index,
              driving live <VisionPill href="/learn/valuation-online">A2UI v1.0</VisionPill> models
              whenever a tutor answer calls for one — grounded citations, no static PDF walls.
            </p>
            <p className="rex-lead-coda text-[14.5px]">
              <a
                href="#curriculum"
                className="font-medium text-[var(--ink)] underline decoration-[var(--rule)] underline-offset-4 transition-colors hover:decoration-[var(--ink)]"
              >
                Explore all 13 courses →
              </a>
            </p>
          </div>
        </div>
      </article>
    </section>
  );
}
