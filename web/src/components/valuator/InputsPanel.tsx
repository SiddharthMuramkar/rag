"use client";

import { useState } from "react";
import { ChevronDown, SlidersHorizontal, Sparkles } from "lucide-react";
import {
  COUNTRY_BENCHMARKS,
  CREDIT_RATING_ORDER,
  INDUSTRY_BENCHMARKS,
} from "@/lib/finance/damodaranData";
import type {
  AdvancedOverrides,
  FcffInputs,
  FcffOutput,
  GuidedWaccInputs,
  ReinvestmentLag,
} from "@/lib/finance/fcffValuator";
import { cn } from "@/components/workspace/cn";
import { fmtPct, fmtRatio } from "./formatters";

interface InputsPanelProps {
  inputs: FcffInputs;
  output: FcffOutput;
  onChange: (next: FcffInputs) => void;
}

function NumberField({
  id,
  label,
  value,
  onChange,
  suffix,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number | "any";
  suffix?: string;
  min?: number;
  max?: number;
}) {
  const formatted = Number.isFinite(value) ? String(Number(value.toFixed(4))) : "0";
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(formatted);
  const displayValue = focused ? draft : formatted;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-medium text-[var(--ink-3)]">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onFocus={() => {
            setFocused(true);
            setDraft(formatted);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const trimmed = raw.trim();
            if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
              return;
            }
            const parsed = Number(trimmed);
            if (Number.isFinite(parsed)) onChange(parsed);
          }}
          className={cn(
            "lg-glass-input h-8 w-full rounded-lg px-2.5 text-xs font-medium tabular-nums text-[var(--ink)]",
            suffix && "pr-7",
          )}
        />
        {suffix && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 text-[11px] text-[var(--ink-3)]"
          >
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

function DriverSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  benchmarkText,
  onApplyBenchmark,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: "percent" | "ratio" | "integer";
  onChange: (next: number) => void;
  benchmarkText?: string;
  onApplyBenchmark?: () => void;
}) {
  const display =
    format === "percent"
      ? fmtPct(value, 2)
      : format === "ratio"
        ? fmtRatio(value, 2)
        : `Year ${Math.round(value)}`;

  const sliderVal = Math.min(max, Math.max(min, value));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-[var(--ink-2)]">
          {label}
        </label>
        <div className="flex items-center gap-2">
          {benchmarkText && onApplyBenchmark && (
            <button
              type="button"
              onClick={onApplyBenchmark}
              className="rounded-full bg-[var(--fill-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-3)] transition-colors hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
              title="Apply industry benchmark"
            >
              {benchmarkText}
            </button>
          )}
          <span className="min-w-[54px] text-right text-xs font-semibold tabular-nums text-[var(--ink)]">
            {display}
          </span>
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={sliderVal}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--blue)]"
      />
    </div>
  );
}

export function InputsPanel({ inputs, output, onChange }: InputsPanelProps) {
  const [financialsOpen, setFinancialsOpen] = useState(true);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const patch = (partial: Partial<FcffInputs>) => onChange({ ...inputs, ...partial });
  const patchGuided = (partial: Partial<GuidedWaccInputs>) =>
    patch({ guidedWacc: { ...inputs.guidedWacc, ...partial } });
  const patchOverrides = (partial: Partial<AdvancedOverrides>) =>
    patch({ overrides: { ...inputs.overrides, ...partial } });

  const regionBench =
    inputs.benchmarkRegion === "us" ? output.industry.us : output.industry.global;

  return (
    <div className="space-y-4">
      {/* Section 1: Company, Country, Industry & Base Financials */}
      <section aria-label="Company and base financials" className="lg-glass-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[var(--ink)]">
            1. Company & Base Year
          </h2>
          <button
            type="button"
            aria-expanded={financialsOpen}
            onClick={() => setFinancialsOpen((p) => !p)}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-3)] hover:text-[var(--ink)]"
          >
            <span>{financialsOpen ? "Compact" : "Edit numbers"}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn("size-3.5 transition-transform", financialsOpen && "rotate-180")}
            />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="val-company" className="text-[11px] font-medium text-[var(--ink-3)]">
              Company Name
            </label>
            <input
              id="val-company"
              type="text"
              value={inputs.companyName}
              onChange={(e) => patch({ companyName: e.target.value })}
              className="lg-glass-input h-8 rounded-lg px-2.5 text-xs font-medium text-[var(--ink)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="val-country" className="text-[11px] font-medium text-[var(--ink-3)]">
              Country of Incorporation
            </label>
            <select
              id="val-country"
              value={output.country.name}
              onChange={(e) => patch({ country: e.target.value })}
              className="lg-glass-input h-8 rounded-lg px-2 text-xs font-medium text-[var(--ink)]"
            >
              {COUNTRY_BENCHMARKS.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="val-industry" className="text-[11px] font-medium text-[var(--ink-3)]">
              Industry Benchmark
            </label>
            <select
              id="val-industry"
              value={output.industry.name}
              onChange={(e) => patch({ industry: e.target.value })}
              className="lg-glass-input h-8 rounded-lg px-2 text-xs font-medium text-[var(--ink)]"
            >
              {INDUSTRY_BENCHMARKS.map((ind) => (
                <option key={ind.name} value={ind.name}>
                  {ind.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Benchmark Context Pill */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--fill-soft)] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums text-[var(--ink-2)]">
            <span>
              ERP <strong className="text-[var(--ink)]">{fmtPct(output.country.erp, 2)}</strong>
            </span>
            <span>
              Beta <strong className="text-[var(--ink)]">{regionBench.unleveredBeta.toFixed(2)}</strong>
            </span>
            <span>
              Ind. Margin{" "}
              <strong className="text-[var(--ink)]">{fmtPct(regionBench.operatingMargin, 1)}</strong>
            </span>
          </div>
          <div className="inline-flex rounded-full bg-[var(--paper)]/70 p-0.5 text-[10.5px]">
            {(["global", "us"] as const).map((reg) => (
              <button
                key={reg}
                type="button"
                aria-pressed={inputs.benchmarkRegion === reg}
                onClick={() => patch({ benchmarkRegion: reg })}
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium transition-colors",
                  inputs.benchmarkRegion === reg
                    ? "bg-[var(--fill)] text-[var(--on-fill)]"
                    : "text-[var(--ink-3)] hover:text-[var(--ink)]",
                )}
              >
                {reg === "us" ? "US" : "Global"}
              </button>
            ))}
          </div>
        </div>

        {financialsOpen && (
          <div className="mt-3.5 grid grid-cols-2 gap-2.5 border-t border-[var(--glass-divider-color)] pt-3.5">
            <NumberField
              id="val-revenues"
              label={`Revenues (${inputs.unitScale})`}
              value={inputs.revenues}
              onChange={(v) => patch({ revenues: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-ebit"
              label="Operating Income (EBIT)"
              value={inputs.ebit}
              onChange={(v) => patch({ ebit: v })}
            />
            <NumberField
              id="val-interest"
              label="Interest Expense"
              value={inputs.interestExpense}
              onChange={(v) => patch({ interestExpense: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-price"
              label={`Stock Price (${inputs.currencySymbol.trim()})`}
              value={inputs.currentStockPrice}
              onChange={(v) => patch({ currentStockPrice: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-shares"
              label={`Shares (${inputs.unitScale})`}
              value={inputs.sharesOutstanding}
              onChange={(v) => patch({ sharesOutstanding: Math.max(0.01, v) })}
              min={0.01}
            />
            <NumberField
              id="val-cash"
              label="Cash & Securities"
              value={inputs.cash}
              onChange={(v) => patch({ cash: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-debt"
              label="Book Value of Debt"
              value={inputs.bookDebt}
              onChange={(v) => patch({ bookDebt: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-equity"
              label="Book Value of Equity"
              value={inputs.bookEquity}
              onChange={(v) => patch({ bookEquity: v })}
            />
            <NumberField
              id="val-cross"
              label="Non-Operating Assets"
              value={inputs.crossHoldings}
              onChange={(v) => patch({ crossHoldings: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-minority"
              label="Minority Interests"
              value={inputs.minorityInterests}
              onChange={(v) => patch({ minorityInterests: Math.max(0, v) })}
              min={0}
            />
            <NumberField
              id="val-eff-tax"
              label="Effective Tax Rate"
              value={inputs.effectiveTaxRate * 100}
              onChange={(v) => patch({ effectiveTaxRate: Math.min(70, Math.max(0, v)) / 100 })}
              suffix="%"
              min={0}
              max={70}
            />
            <NumberField
              id="val-marg-tax"
              label="Marginal Tax Rate"
              value={inputs.marginalTaxRate * 100}
              onChange={(v) => patch({ marginalTaxRate: Math.min(70, Math.max(0, v)) / 100 })}
              suffix="%"
              min={0}
              max={70}
            />
          </div>
        )}
      </section>

      {/* Section 2: The 4 Value Drivers */}
      <section aria-label="Core value drivers" className="lg-glass-card p-4 sm:p-5">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[var(--ink)]">
            2. The 4 Value Drivers
          </h2>
          <button
            type="button"
            onClick={() =>
              patch({
                cagr2To5: regionBench.revGrowth,
                targetMargin: regionBench.operatingMargin,
                salesToCapital1To5: Math.max(0.25, regionBench.salesToCapital),
                salesToCapital6To10: Math.max(0.25, regionBench.salesToCapital),
              })
            }
            className="inline-flex items-center gap-1 rounded-full bg-[var(--fill-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-2)] transition-colors hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
          >
            <Sparkles className="size-3" aria-hidden="true" />
            <span>Fill Industry Avg</span>
          </button>
        </div>

        <div className="space-y-4">
          {/* Growth */}
          <div className="space-y-3">
            <DriverSlider
              id="val-g1"
              label="Revenue Growth — Next Year"
              value={inputs.nextYearGrowth}
              min={-0.15}
              max={0.5}
              step={0.005}
              format="percent"
              onChange={(v) => patch({ nextYearGrowth: v })}
            />
            <DriverSlider
              id="val-g25"
              label="Revenue Growth — Years 2–5"
              value={inputs.cagr2To5}
              min={-0.1}
              max={0.45}
              step={0.005}
              format="percent"
              onChange={(v) => patch({ cagr2To5: v })}
              benchmarkText={`Ind ${fmtPct(regionBench.revGrowth, 1)}`}
              onApplyBenchmark={() => patch({ cagr2To5: regionBench.revGrowth })}
            />
          </div>

          <hr className="lg-glass-divider" />

          {/* Profitability */}
          <div className="space-y-3">
            <DriverSlider
              id="val-m1"
              label="Operating Margin — Next Year"
              value={inputs.nextYearMargin}
              min={-0.2}
              max={0.6}
              step={0.005}
              format="percent"
              onChange={(v) => patch({ nextYearMargin: v })}
            />
            <DriverSlider
              id="val-mtarget"
              label="Target Operating Margin"
              value={inputs.targetMargin}
              min={-0.1}
              max={0.6}
              step={0.005}
              format="percent"
              onChange={(v) => patch({ targetMargin: v })}
              benchmarkText={`Ind ${fmtPct(regionBench.operatingMargin, 1)}`}
              onApplyBenchmark={() => patch({ targetMargin: regionBench.operatingMargin })}
            />
            <DriverSlider
              id="val-conv"
              label="Margin Convergence Year"
              value={Math.max(2, inputs.convergenceYear)}
              min={2}
              max={10}
              step={1}
              format="integer"
              onChange={(v) => patch({ convergenceYear: v })}
            />
          </div>

          <hr className="lg-glass-divider" />

          {/* Reinvestment Efficiency */}
          <div className="space-y-3">
            <DriverSlider
              id="val-s2c-1"
              label="Sales-to-Capital (Years 1–5)"
              value={inputs.salesToCapital1To5}
              min={0.25}
              max={6}
              step={0.05}
              format="ratio"
              onChange={(v) => patch({ salesToCapital1To5: v, salesToCapital6To10: v })}
              benchmarkText={`Ind ${fmtRatio(regionBench.salesToCapital, 2)}`}
              onApplyBenchmark={() =>
                patch({
                  salesToCapital1To5: Math.max(0.25, regionBench.salesToCapital),
                  salesToCapital6To10: Math.max(0.25, regionBench.salesToCapital),
                })
              }
            />
            <DriverSlider
              id="val-s2c-6"
              label="Sales-to-Capital (Years 6–10)"
              value={inputs.salesToCapital6To10}
              min={0.25}
              max={6}
              step={0.05}
              format="ratio"
              onChange={(v) => patch({ salesToCapital6To10: v })}
            />
          </div>

          <hr className="lg-glass-divider" />

          {/* Risk & Cost of Capital */}
          <div className="space-y-3">
            <DriverSlider
              id="val-rf"
              label="Risk-Free Rate"
              value={inputs.riskFreeRate}
              min={0.005}
              max={0.14}
              step={0.001}
              format="percent"
              onChange={(v) => patch({ riskFreeRate: v })}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--ink-2)]">Initial Cost of Capital</span>
              <div className="lg-glass-segment inline-flex p-0.5" role="group" aria-label="Cost of capital mode">
                <button
                  type="button"
                  aria-pressed={inputs.waccMode === "direct"}
                  onClick={() => patch({ waccMode: "direct" })}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    inputs.waccMode === "direct"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink)]",
                  )}
                >
                  Direct
                </button>
                <button
                  type="button"
                  aria-pressed={inputs.waccMode === "guided"}
                  onClick={() => patch({ waccMode: "guided" })}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    inputs.waccMode === "guided"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink)]",
                  )}
                >
                  Guided Builder
                </button>
              </div>
            </div>

            {inputs.waccMode === "direct" ? (
              <DriverSlider
                id="val-wacc-direct"
                label="Initial WACC (Years 1–5)"
                value={inputs.directInitialWacc}
                min={0.03}
                max={0.22}
                step={0.0025}
                format="percent"
                onChange={(v) => patch({ directInitialWacc: v })}
                benchmarkText={`Guided ${fmtPct(output.guidedWacc.wacc, 2)}`}
                onApplyBenchmark={() => patch({ directInitialWacc: output.guidedWacc.wacc })}
              />
            ) : (
              <div className="space-y-2.5 rounded-xl border border-[var(--glass-tile-border)] bg-[var(--fill-soft)] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-2)]">Computed Initial WACC</span>
                  <span
                    data-testid="valuator-guided-wacc"
                    className="font-semibold tabular-nums text-[var(--fin-equity-ink)]"
                  >
                    {fmtPct(output.guidedWacc.wacc, 2)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px] tabular-nums text-[var(--ink-3)]">
                  <div>
                    <span className="block">Cost of Equity</span>
                    <strong className="text-[var(--ink)]">
                      {fmtPct(output.guidedWacc.costOfEquity, 2)}
                    </strong>
                  </div>
                  <div>
                    <span className="block">Pre-Tax Debt</span>
                    <strong className="text-[var(--ink)]">
                      {fmtPct(output.guidedWacc.preTaxCostOfDebt, 2)}
                    </strong>
                  </div>
                  <div>
                    <span className="block">Rating / Beta</span>
                    <strong className="text-[var(--ink)]">
                      {output.guidedWacc.resolvedRating} · {output.guidedWacc.leveredBeta.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="val-debt-mode" className="text-[10.5px] font-medium text-[var(--ink-3)]">
                      Cost of Debt Source
                    </label>
                    <select
                      id="val-debt-mode"
                      value={inputs.guidedWacc.debtPricingMode}
                      onChange={(e) =>
                        patchGuided({
                          debtPricingMode: e.target.value as GuidedWaccInputs["debtPricingMode"],
                        })
                      }
                      className="lg-glass-input h-8 rounded-lg px-2 text-xs text-[var(--ink)]"
                    >
                      <option value="synthetic">Synthetic Coverage</option>
                      <option value="rating">Bond Rating</option>
                      <option value="direct">Direct Rate</option>
                    </select>
                  </div>

                  {inputs.guidedWacc.debtPricingMode === "synthetic" && (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="val-firm-size" className="text-[10.5px] font-medium text-[var(--ink-3)]">
                        Firm Profile
                      </label>
                      <select
                        id="val-firm-size"
                        value={inputs.guidedWacc.firmSizeForSynthetic}
                        onChange={(e) =>
                          patchGuided({
                            firmSizeForSynthetic: e.target.value as "large" | "small",
                          })
                        }
                        className="lg-glass-input h-8 rounded-lg px-2 text-xs text-[var(--ink)]"
                      >
                        <option value="large">Large Firm</option>
                        <option value="small">Smaller / Riskier</option>
                      </select>
                    </div>
                  )}

                  {inputs.guidedWacc.debtPricingMode === "rating" && (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="val-rating" className="text-[10.5px] font-medium text-[var(--ink-3)]">
                        Credit Rating
                      </label>
                      <select
                        id="val-rating"
                        value={inputs.guidedWacc.bondRating}
                        onChange={(e) => patchGuided({ bondRating: e.target.value })}
                        className="lg-glass-input h-8 rounded-lg px-2 text-xs text-[var(--ink)]"
                      >
                        {CREDIT_RATING_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {inputs.guidedWacc.debtPricingMode === "direct" && (
                    <NumberField
                      id="val-kd-direct"
                      label="Pre-Tax Cost of Debt"
                      value={inputs.guidedWacc.directPreTaxCostOfDebt * 100}
                      onChange={(v) => patchGuided({ directPreTaxCostOfDebt: Math.max(0, v) / 100 })}
                      suffix="%"
                      min={0}
                      max={40}
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="val-debt-mat"
                    label="Avg Debt Maturity (Yrs)"
                    value={inputs.guidedWacc.debtMaturityYears}
                    onChange={(v) => patchGuided({ debtMaturityYears: Math.max(0, v) })}
                    min={0}
                    max={30}
                  />
                  <div className="flex flex-col justify-end">
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--ink-2)]">
                      <input
                        type="checkbox"
                        checked={inputs.guidedWacc.useCustomBeta}
                        onChange={(e) => patchGuided({ useCustomBeta: e.target.checked })}
                        className="size-3.5 rounded accent-[var(--blue)]"
                      />
                      <span>Custom Beta</span>
                    </label>
                  </div>
                </div>

                {inputs.guidedWacc.useCustomBeta && (
                  <NumberField
                    id="val-custom-beta"
                    label="Custom Unlevered Beta"
                    value={inputs.guidedWacc.customUnleveredBeta}
                    onChange={(v) => patchGuided({ customUnleveredBeta: Math.max(0.05, v) })}
                    step={0.05}
                    min={0.05}
                    max={4}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: Advanced Overrides (Collapsed by default) */}
      <section aria-label="Advanced valuation overrides" className="lg-glass-card overflow-hidden">
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left sm:px-5"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
            <SlidersHorizontal className="size-3.5 text-[var(--ink-3)]" aria-hidden="true" />
            <span>3. Advanced Overrides</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 text-[var(--ink-3)] transition-transform duration-200",
              advancedOpen && "rotate-180",
            )}
          />
        </button>

        {advancedOpen && (
          <div className="space-y-4 border-t border-[var(--glass-divider-color)] px-4 pb-5 pt-4 sm:px-5">
            {/* Stable-Period Overrides */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
                Terminal & Tax Assumptions
              </p>

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inputs.overrides.overrideTerminalWacc}
                    onChange={(e) => patchOverrides({ overrideTerminalWacc: e.target.checked })}
                    className="size-3.5 accent-[var(--blue)]"
                  />
                  Override Stable Cost of Capital
                </span>
                <span className="text-[11px] tabular-nums text-[var(--ink-3)]">
                  Default {fmtPct(output.terminalWacc, 2)}
                </span>
              </label>
              {inputs.overrides.overrideTerminalWacc && (
                <NumberField
                  id="val-term-wacc"
                  label="Stable Cost of Capital"
                  value={inputs.overrides.terminalWacc * 100}
                  onChange={(v) => patchOverrides({ terminalWacc: Math.max(0.5, v) / 100 })}
                  suffix="%"
                />
              )}

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inputs.overrides.overrideTerminalRoic}
                    onChange={(e) => patchOverrides({ overrideTerminalRoic: e.target.checked })}
                    className="size-3.5 accent-[var(--blue)]"
                  />
                  Override Terminal ROIC
                </span>
                <span className="text-[11px] tabular-nums text-[var(--ink-3)]">
                  Default = Stable WACC
                </span>
              </label>
              {inputs.overrides.overrideTerminalRoic && (
                <NumberField
                  id="val-term-roic"
                  label="Stable-Period ROIC"
                  value={inputs.overrides.terminalRoic * 100}
                  onChange={(v) => patchOverrides({ terminalRoic: Math.max(0.5, v) / 100 })}
                  suffix="%"
                />
              )}

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inputs.overrides.overrideTerminalGrowth}
                    onChange={(e) => patchOverrides({ overrideTerminalGrowth: e.target.checked })}
                    className="size-3.5 accent-[var(--blue)]"
                  />
                  Override Terminal Growth Rate
                </span>
                <span className="text-[11px] tabular-nums text-[var(--ink-3)]">
                  Default = Risk-Free
                </span>
              </label>
              {inputs.overrides.overrideTerminalGrowth && (
                <NumberField
                  id="val-term-g"
                  label="Perpetual Growth Rate"
                  value={inputs.overrides.terminalGrowth * 100}
                  onChange={(v) => patchOverrides({ terminalGrowth: v / 100 })}
                  suffix="%"
                />
              )}

              <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={inputs.overrides.keepEffectiveTaxRate}
                  onChange={(e) => patchOverrides({ keepEffectiveTaxRate: e.target.checked })}
                  className="size-3.5 accent-[var(--blue)]"
                />
                <span>Keep effective tax rate in perpetuity</span>
              </label>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="flex flex-col gap-1">
                  <label htmlFor="val-lag" className="text-[11px] font-medium text-[var(--ink-3)]">
                    Reinvestment Lag
                  </label>
                  <select
                    id="val-lag"
                    value={inputs.overrides.reinvestmentLag}
                    onChange={(e) =>
                      patchOverrides({ reinvestmentLag: Number(e.target.value) as ReinvestmentLag })
                    }
                    className="lg-glass-input h-8 rounded-lg px-2 text-xs text-[var(--ink)]"
                  >
                    <option value={0}>0 Years (Same Year)</option>
                    <option value={1}>1 Year (Standard)</option>
                    <option value={2}>2 Years</option>
                    <option value={3}>3 Years</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 text-xs text-[var(--ink-2)]">
                    <input
                      type="checkbox"
                      checked={inputs.overrides.overrideNol}
                      onChange={(e) => patchOverrides({ overrideNol: e.target.checked })}
                      className="size-3.5 accent-[var(--blue)]"
                    />
                    <span>Starting NOL</span>
                  </label>
                </div>
              </div>

              {inputs.overrides.overrideNol && (
                <NumberField
                  id="val-nol"
                  label={`Starting Tax Loss Carryforward (${inputs.unitScale})`}
                  value={inputs.overrides.initialNol}
                  onChange={(v) => patchOverrides({ initialNol: Math.max(0, v) })}
                  min={0}
                />
              )}
            </div>

            <hr className="lg-glass-divider" />

            {/* Failure & Distress Risk */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
                Distress & Survival Risk
              </p>
              <DriverSlider
                id="val-pfail"
                label="Probability of Failure"
                value={inputs.overrides.failureProbability}
                min={0}
                max={0.6}
                step={0.01}
                format="percent"
                onChange={(v) => patchOverrides({ failureProbability: v })}
              />
              {inputs.overrides.failureProbability > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="val-distress-tie" className="text-[11px] font-medium text-[var(--ink-3)]">
                      Proceeds Tied To
                    </label>
                    <select
                      id="val-distress-tie"
                      value={inputs.overrides.distressProceedsTieTo}
                      onChange={(e) =>
                        patchOverrides({
                          distressProceedsTieTo: e.target.value as "book" | "fair",
                        })
                      }
                      className="lg-glass-input h-8 rounded-lg px-2 text-xs text-[var(--ink)]"
                    >
                      <option value="book">Book Capital</option>
                      <option value="fair">Fair Value</option>
                    </select>
                  </div>
                  <NumberField
                    id="val-distress-pct"
                    label="Recovery %"
                    value={inputs.overrides.distressProceedsPct * 100}
                    onChange={(v) =>
                      patchOverrides({ distressProceedsPct: Math.min(100, Math.max(0, v)) / 100 })
                    }
                    suffix="%"
                  />
                </div>
              )}
            </div>

            <hr className="lg-glass-divider" />

            {/* Employee Stock Options (Black-Scholes) */}
            <div className="space-y-2.5">
              <label className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink)]">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inputs.overrides.hasEmployeeOptions}
                    onChange={(e) => patchOverrides({ hasEmployeeOptions: e.target.checked })}
                    className="size-3.5 accent-[var(--blue)]"
                  />
                  Employee Stock Options (Black-Scholes)
                </span>
                {inputs.overrides.hasEmployeeOptions && (
                  <span className="text-[11px] tabular-nums text-[var(--fin-growth-ink)]">
                    -{inputs.currencySymbol}
                    {output.options.totalOptionValue.toFixed(1)}
                  </span>
                )}
              </label>

              {inputs.overrides.hasEmployeeOptions && (
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    id="val-opt-count"
                    label={`Options (${inputs.unitScale})`}
                    value={inputs.overrides.optionsCount}
                    onChange={(v) => patchOverrides({ optionsCount: Math.max(0, v) })}
                    min={0}
                  />
                  <NumberField
                    id="val-opt-strike"
                    label="Avg Strike Price"
                    value={inputs.overrides.optionsStrikePrice}
                    onChange={(v) => patchOverrides({ optionsStrikePrice: Math.max(0, v) })}
                    min={0}
                  />
                  <NumberField
                    id="val-opt-mat"
                    label="Avg Maturity (Yrs)"
                    value={inputs.overrides.optionsMaturityYears}
                    onChange={(v) => patchOverrides({ optionsMaturityYears: Math.max(0.1, v) })}
                    min={0.1}
                  />
                  <NumberField
                    id="val-opt-vol"
                    label="Stock Volatility"
                    value={inputs.overrides.optionsVolatility * 100}
                    onChange={(v) => patchOverrides({ optionsVolatility: Math.max(1, v) / 100 })}
                    suffix="%"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
