"use client";

import { useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { CountryRiskMapEvent, WidgetComponentProps } from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";

export default function CountryRiskMap({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"CountryRiskMap">) {
  const initial =
    props.countries.find((c) => c.country === props.initial_country) ?? props.countries[0];
  const [selectedCountry, setSelectedCountry] = useState<string>(initial.country);
  const [exposurePct, setExposurePct] = useState<number>(props.initial_revenue_exposure_pct);

  const entry = props.countries.find((c) => c.country === selectedCountry) ?? props.countries[0];
  const weightedCrp = Number(((entry.country_risk_premium_pct * exposurePct) / 100).toFixed(2));
  const blendedErp = Number((props.mature_market_erp_pct + weightedCrp).toFixed(2));
  const maxErp = Math.max(...props.countries.map((c) => c.total_erp_pct), 1);

  const emitChange = (
    control: CountryRiskMapEvent["control"],
    oldValue: string | number,
    newValue: string | number,
    nextEntry: typeof entry,
    nextExposure: number,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const nextCrp = Number(((nextEntry.country_risk_premium_pct * nextExposure) / 100).toFixed(2));
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        country: nextEntry.country,
        moodys_rating: nextEntry.moodys_rating,
        mature_market_erp_pct: props.mature_market_erp_pct,
        country_risk_premium_pct: nextEntry.country_risk_premium_pct,
        revenue_exposure_pct: nextExposure,
        blended_erp_pct: Number((props.mature_market_erp_pct + nextCrp).toFixed(2)),
      },
    });
  };

  return (
    <WidgetFrame
      widgetName="CountryRiskMap"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`Damodaran Country Risk Dataset · ${props.as_of}`}
      accentColor="var(--fin-risk)"
      interactive={interactive}
    >
      {/* Headline buildup metrics */}
      <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
            Mature Base <Abbrev term="ERP" />
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
            {formatPercent(props.mature_market_erp_pct, 2)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-risk-border)] p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--fin-risk-ink)]">
            Weighted <Abbrev term="CRP" />
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--fin-risk-ink)]">
            +{formatPercent(weightedCrp, 2)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            {exposurePct.toFixed(0)}% × {formatPercent(entry.country_risk_premium_pct, 2)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--fin-cash-ink)]">
            Company <Abbrev term="ERP" />
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
            {formatPercent(blendedErp, 2)}
          </p>
        </div>
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
            Moody&apos;s / Tax Rate
          </p>
          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]">
            {entry.moodys_rating} · {formatPercent(entry.corporate_tax_rate_pct, 1)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">{entry.region}</p>
        </div>
      </div>

      {/* Country comparison bar matrix */}
      <div className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
          Click a country to compare its Total <Abbrev term="ERP" /> (Mature Base + <Abbrev term="CRP" />)
        </p>
        <div className="space-y-1.5">
          {props.countries.map((item) => {
            const active = item.country === entry.country;
            const baseWidth = (props.mature_market_erp_pct / maxErp) * 100;
            const crpWidth = (item.country_risk_premium_pct / maxErp) * 100;
            return (
              <button
                key={item.country}
                type="button"
                disabled={!interactive}
                aria-pressed={active}
                onClick={() => {
                  const prev = selectedCountry;
                  setSelectedCountry(item.country);
                  emitChange("country_select", prev, item.country, item, exposurePct);
                }}
                className={`flex w-full items-center gap-3 rounded-[10px] border px-3 py-2 text-left transition ${
                  active
                    ? "border-[var(--fin-risk)] bg-[var(--pane)]"
                    : "border-transparent hover:border-[var(--rule)] hover:bg-[var(--pane)]/60"
                } disabled:cursor-not-allowed`}
              >
                <span className="w-28 shrink-0 text-[12.5px] font-medium text-[var(--ink)]">
                  {item.country}
                </span>
                <span className="w-10 shrink-0 font-mono text-[11px] text-[var(--muted)]">
                  {item.moodys_rating}
                </span>
                <div className="flex h-4 flex-1 overflow-hidden rounded-full bg-[var(--rule)]/50">
                  <div
                    style={{ width: `${baseWidth}%` }}
                    className="bg-[var(--fin-equity)]"
                  />
                  {item.country_risk_premium_pct > 0 ? (
                    <div
                      style={{ width: `${crpWidth}%` }}
                      className="bg-[var(--fin-risk)]"
                    />
                  ) : null}
                </div>
                <span className="w-14 shrink-0 text-right font-mono text-[12px] font-semibold tabular-nums text-[var(--ink)]">
                  {formatPercent(item.total_erp_pct, 2)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Revenue exposure slider */}
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <WidgetSlider
          label={`Revenue earned inside ${entry.country} (vs. mature markets)`}
          ariaLabel="Country Revenue Exposure (%)"
          value={exposurePct}
          displayValue={`${exposurePct.toFixed(0)}% local / ${(100 - exposurePct).toFixed(0)}% mature`}
          min={0}
          max={100}
          step={5}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          helperText="A global company incorporated in Brazil that sells 70% into Europe/US should not pay 100% Brazilian CRP."
          onChange={(next) => {
            const prev = exposurePct;
            setExposurePct(next);
            emitChange("revenue_exposure_pct", prev, next, entry, next);
          }}
        />
      </div>

      {/* Consequence callout */}
      <div className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-risk-ink)]">
          How <Abbrev term="CRP" /> is built &amp; where analysts slip
        </p>
        <p className="mt-1">
          {renderTextWithAbbrevs(
            `${entry.country} carries a ${formatPercent(entry.default_spread_pct, 2)} sovereign default spread scaled by equity-to-bond volatility into a ${formatPercent(entry.country_risk_premium_pct, 2)} CRP. At ${exposurePct.toFixed(0)}% local revenue exposure, your blended ERP is ${formatPercent(blendedErp, 2)}. Assigning ERP strictly by headquarters location misprices multinationals.`,
          )}
        </p>
      </div>
    </WidgetFrame>
  );
}
