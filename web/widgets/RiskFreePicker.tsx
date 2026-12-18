"use client";

import { useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { RiskFreePickerEvent, WidgetComponentProps } from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";

export default function RiskFreePicker({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"RiskFreePicker">) {
  const initialEntry =
    props.countries.find((c) => c.country === props.initial_country) ?? props.countries[0];
  const [selectedCountry, setSelectedCountry] = useState<string>(initialEntry.country);
  const [bondYieldPct, setBondYieldPct] = useState<number>(initialEntry.govt_bond_yield_pct);
  const [deductSpread, setDeductSpread] = useState<boolean>(props.deduct_default_spread);

  const entry =
    props.countries.find((c) => c.country === selectedCountry) ?? props.countries[0];
  const cleanRf = Math.max(
    0,
    Number((bondYieldPct - (deductSpread ? entry.default_spread_pct : 0)).toFixed(2)),
  );
  const unadjustedRf = Number(bondYieldPct.toFixed(2));

  const emitChange = (
    control: RiskFreePickerEvent["control"],
    oldValue: string | number | boolean,
    newValue: string | number | boolean,
    nextEntry: typeof entry,
    nextYield: number,
    nextDeduct: boolean,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const nextClean = Math.max(
      0,
      Number((nextYield - (nextDeduct ? nextEntry.default_spread_pct : 0)).toFixed(2)),
    );
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        country: nextEntry.country,
        currency: nextEntry.currency,
        moodys_rating: nextEntry.moodys_rating,
        govt_bond_yield_pct: Number(nextYield.toFixed(2)),
        default_spread_pct: nextEntry.default_spread_pct,
        clean_risk_free_rate_pct: nextClean,
        deduct_default_spread: nextDeduct,
      },
    });
  };

  return (
    <WidgetFrame
      widgetName="RiskFreePicker"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`Damodaran Sovereign Ratings · ${props.as_of}`}
      accentColor="var(--fin-debt)"
      interactive={interactive}
    >
      {/* Country / currency selector */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Currency and country selector">
        {props.countries.map((c) => {
          const active = c.country === entry.country;
          return (
            <button
              key={c.country}
              type="button"
              disabled={!interactive}
              aria-pressed={active}
              onClick={() => {
                const prev = selectedCountry;
                setSelectedCountry(c.country);
                setBondYieldPct(c.govt_bond_yield_pct);
                emitChange("country_select", prev, c.country, c, c.govt_bond_yield_pct, deductSpread);
              }}
              className={`rounded-full border px-3 py-1 font-mono text-[11.5px] font-medium transition ${
                active
                  ? "border-[var(--fin-debt)] bg-[var(--fin-debt)] text-white"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)]"
              } disabled:cursor-not-allowed`}
            >
              {c.country} ({c.currency})
            </button>
          );
        })}
      </div>

      {/* Decomposition tiles */}
      <div className="grid gap-2.5 @sm:grid-cols-3">
        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            10-Yr Govt Bond (<Abbrev term={entry.currency} />)
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--ink)]">
            {formatPercent(bondYieldPct, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Moody&apos;s rating: <strong>{entry.moodys_rating}</strong>
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-risk-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-risk-ink)]">
            Sovereign Default Spread
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--fin-risk-ink)]">
            {deductSpread ? `−${formatPercent(entry.default_spread_pct, 2)}` : "0.00% (Ignored)"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Estimated from sovereign rating {entry.moodys_rating}
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-cash-ink)]">
            Clean <Abbrev term="Rf" /> ({entry.currency})
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--fin-cash-ink)]">
            {formatPercent(cleanRf, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Use ONLY with {entry.currency} cash flows
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="grid gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 @md:grid-cols-2">
        <WidgetSlider
          label={`Local 10-Yr Government Bond Yield (${entry.currency})`}
          ariaLabel="Local 10-Yr Government Bond Yield (%)"
          value={bondYieldPct}
          displayValue={formatPercent(bondYieldPct, 2)}
          min={0.5}
          max={30}
          step={0.1}
          accentColor="var(--fin-debt)"
          disabled={!interactive}
          helperText="Observed market yield on the 10-year local-currency sovereign bond."
          onChange={(next) => {
            const prev = bondYieldPct;
            setBondYieldPct(next);
            emitChange("govt_bond_yield_pct", prev, next, entry, next, deductSpread);
          }}
        />
        <div className="flex flex-col justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5">
          <div>
            <p className="text-[12.5px] font-semibold text-[var(--ink)]">
              Subtract sovereign default spread?
            </p>
            <p className="mt-1 text-[12px] text-[var(--muted)]">
              Turn off to see what goes wrong when analysts treat a risky government bond yield as
              risk-free.
            </p>
          </div>
          <button
            type="button"
            disabled={!interactive}
            aria-pressed={deductSpread}
            onClick={() => {
              const next = !deductSpread;
              setDeductSpread(next);
              emitChange("deduct_default_spread", deductSpread, next, entry, bondYieldPct, next);
            }}
            className={`self-start rounded-full border px-3.5 py-1.5 font-mono text-[11.5px] font-semibold transition ${
              deductSpread
                ? "border-[var(--fin-cash)] bg-[var(--fin-cash)] text-white"
                : "border-[var(--fin-risk)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
            } disabled:cursor-not-allowed`}
          >
            {deductSpread ? "Default spread deducted (Clean Rf)" : "Using raw bond yield (Biased!)"}
          </button>
        </div>
      </div>

      {/* Reasoning + consequence callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          !deductSpread && entry.default_spread_pct > 0
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            !deductSpread && entry.default_spread_pct > 0
              ? "text-[var(--fin-risk-ink)]"
              : "text-[var(--fin-debt-ink)]"
          }`}
        >
          {!deductSpread && entry.default_spread_pct > 0
            ? "Double-counting default risk"
            : `Why ${entry.country}'s ${entry.currency} risk-free rate is ${formatPercent(cleanRf, 2)}`}
        </p>
        <p className="mt-1">
          {!deductSpread && entry.default_spread_pct > 0
            ? renderTextWithAbbrevs(
                `Leaving ${entry.country}'s ${formatPercent(entry.default_spread_pct, 2)} sovereign spread inside Rf inflates the discount rate from ${formatPercent(Math.max(0, bondYieldPct - entry.default_spread_pct), 2)} to ${formatPercent(unadjustedRf, 2)} — and then adding Country Risk Premium inside ERP double-counts sovereign risk.`,
              )
            : renderTextWithAbbrevs(entry.reasoning)}
        </p>
      </div>
    </WidgetFrame>
  );
}
