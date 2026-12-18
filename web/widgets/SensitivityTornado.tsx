"use client";

import { useMemo, useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type {
  SensitivityTornadoEvent,
  SensitivityTornadoProps,
  WidgetComponentProps,
} from "@/generated/widgets";
import {
  computeFcffTornado,
  DEFAULT_TORNADO_DRIVERS,
  type TornadoDriverKey as MathDriverKey,
} from "@/lib/valuationMath";

type TornadoDriverKey = SensitivityTornadoProps["selected_driver"];

function buildShockOverrides(scale: number): Partial<Record<MathDriverKey, number>> {
  const overrides: Partial<Record<MathDriverKey, number>> = {};
  for (const d of DEFAULT_TORNADO_DRIVERS) {
    overrides[d.key] = Number((d.defaultDelta * scale).toFixed(4));
  }
  return overrides;
}

function fmtVal(sym: string, val: number): string {
  const sign = val < 0 ? "-" : "";
  return `${sign}${sym}${Math.abs(val).toFixed(2)}`;
}

export default function SensitivityTornado({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"SensitivityTornado">) {
  const [shockScale, setShockScale] = useState<number>(props.shock_scale);
  const [selectedDriver, setSelectedDriver] = useState<TornadoDriverKey>(props.selected_driver);

  const baseInputs = useMemo(
    () => ({
      base_revenue: props.base_revenue,
      revenue_growth_yr1_5_pct: props.revenue_growth_yr1_5_pct,
      target_operating_margin_pct: props.target_operating_margin_pct,
      tax_rate_pct: props.tax_rate_pct,
      sales_to_capital_ratio: props.sales_to_capital_ratio,
      wacc_pct: props.wacc_pct,
      terminal_growth_pct: props.terminal_growth_pct,
      terminal_roic_pct: props.terminal_roic_pct,
      excess_cash: props.excess_cash,
      debt: props.debt,
      shares_outstanding: props.shares_outstanding,
      current_market_price: props.current_market_price,
    }),
    [props],
  );

  const analysis = useMemo(
    () => computeFcffTornado(baseInputs, buildShockOverrides(shockScale)),
    [baseInputs, shockScale],
  );

  const baseValue = analysis.base_value_per_share ?? 0;
  const topThree = analysis.bars.slice(0, 3);
  const activeBar =
    analysis.bars.find((b) => b.driver_key === selectedDriver) ?? analysis.bars[0];

  const maxHalfSpan = Math.max(
    ...analysis.bars.map((b) =>
      Math.max(
        Math.abs((b.low_value_per_share ?? baseValue) - baseValue),
        Math.abs((b.high_value_per_share ?? baseValue) - baseValue),
      ),
    ),
    1,
  );

  const emitChange = (
    control: SensitivityTornadoEvent["control"],
    oldValue: string | number,
    newValue: string | number,
    nextDriver: TornadoDriverKey,
    nextScale: number,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const nextAnalysis = computeFcffTornado(baseInputs, buildShockOverrides(nextScale));
    const nextBase = nextAnalysis.base_value_per_share ?? 0;
    const top = nextAnalysis.bars[0];
    const sel = nextAnalysis.bars.find((b) => b.driver_key === nextDriver) ?? top;
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        base_value_per_share: nextBase,
        top_driver_key: top.driver_key,
        top_driver_label: top.label,
        top_driver_swing_dollars: top.swing_dollars,
        selected_driver_key: nextDriver,
        selected_low_value: sel.low_value_per_share ?? nextBase,
        selected_high_value: sel.high_value_per_share ?? nextBase,
        shock_scale: nextScale,
      },
    });
  };

  const sym = props.currency_symbol;

  return (
    <WidgetFrame
      widgetName="SensitivityTornado"
      title={props.title}
      explanation={props.explanation}
      contextBadge={props.company_label}
      accentColor="var(--fin-risk)"
      interactive={interactive}
    >
      {/* Top 3 drivers summary strip */}
      <div className="grid gap-2.5 @sm:grid-cols-3">
        {topThree.map((bar, idx) => (
          <div
            key={bar.driver_key}
            className="fin-metric-tile border-[var(--fin-risk-border)] p-3"
          >
            <p className="font-mono text-[10.5px] uppercase text-[var(--fin-risk-ink)]">
              #{idx + 1} Value Driver
            </p>
            <p className="mt-0.5 text-[13px] font-semibold text-[var(--ink)]">
              {renderTextWithAbbrevs(bar.label)}
            </p>
            <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]">
              {fmtVal(sym, bar.swing_dollars)} swing
            </p>
          </div>
        ))}
      </div>

      {/* Diverging tornado bars */}
      <div className="space-y-2.5 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
            Base value: <strong className="text-[var(--ink)]">{fmtVal(sym, baseValue)}</strong>{" "}
            {props.share_unit_label}
          </span>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            Red = downside · Green = upside
          </span>
        </div>

        <div className="space-y-2">
          {analysis.bars.map((bar) => {
            const isSelected = bar.driver_key === activeBar.driver_key;
            const lowV = bar.low_value_per_share ?? baseValue;
            const highV = bar.high_value_per_share ?? baseValue;
            const lowDelta = Math.min(lowV, highV) - baseValue;
            const highDelta = Math.max(lowV, highV) - baseValue;
            const leftWidthPct = Math.min(50, (Math.abs(Math.min(0, lowDelta)) / maxHalfSpan) * 48);
            const rightWidthPct = Math.min(50, (Math.max(0, highDelta) / maxHalfSpan) * 48);
            return (
              <button
                key={bar.driver_key}
                type="button"
                disabled={!interactive}
                aria-pressed={isSelected}
                onClick={() => {
                  const prev = selectedDriver;
                  setSelectedDriver(bar.driver_key as TornadoDriverKey);
                  emitChange(
                    "select_driver",
                    prev,
                    bar.driver_key,
                    bar.driver_key as TornadoDriverKey,
                    shockScale,
                  );
                }}
                className={`grid w-full grid-cols-[minmax(145px,1.1fr)_1fr_110px] items-center gap-3 rounded-[10px] border px-3 py-2 text-left transition ${
                  isSelected
                    ? "border-[var(--fin-risk)] bg-[var(--pane)]"
                    : "border-transparent hover:border-[var(--rule)] hover:bg-[var(--pane)]/60"
                } disabled:cursor-not-allowed`}
              >
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--ink)]">
                    {renderTextWithAbbrevs(bar.label)}
                  </p>
                  <p className="font-mono text-[10.5px] text-[var(--muted)]">
                    {bar.low_input} → {bar.high_input} {bar.unit}
                  </p>
                </div>
                <div className="relative h-5 w-full rounded bg-[var(--pane)]">
                  <div className="absolute left-1/2 top-0 h-full w-px bg-[var(--line-strong)]" />
                  <div
                    style={{
                      right: "50%",
                      width: `${Math.max(1, leftWidthPct)}%`,
                    }}
                    className="absolute top-1 h-3 rounded-l bg-[var(--fin-risk)]"
                  />
                  <div
                    style={{
                      left: "50%",
                      width: `${Math.max(1, rightWidthPct)}%`,
                    }}
                    className="absolute top-1 h-3 rounded-r bg-[var(--fin-cash)]"
                  />
                </div>
                <span className="text-right font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
                  {fmtVal(sym, Math.min(lowV, highV))} – {fmtVal(sym, Math.max(lowV, highV))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Uncertainty scale control */}
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <WidgetSlider
          label="Uncertainty Shock Scale (Multiplier on Base ± Range)"
          ariaLabel="Uncertainty Shock Scale"
          value={shockScale}
          displayValue={`${shockScale.toFixed(2)}×`}
          min={0.5}
          max={2.0}
          step={0.25}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          helperText="Widen shocks for young or uncertain businesses; tighten for mature cash cows."
          onChange={(next) => {
            const prev = shockScale;
            setShockScale(next);
            emitChange("shock_scale", prev, next, selectedDriver, next);
          }}
        />
      </div>

      {/* Selected driver explanation & defense prompt */}
      <div className="rounded-[12px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
          Selected driver · {renderTextWithAbbrevs(activeBar.label)}
        </p>
        <p className="mt-1">
          {renderTextWithAbbrevs(
            `Moving ${activeBar.label} from ${activeBar.low_input}${activeBar.unit} to ${activeBar.high_input}${activeBar.unit} swings intrinsic value from ${fmtVal(sym, activeBar.low_value_per_share ?? baseValue)} to ${fmtVal(sym, activeBar.high_value_per_share ?? baseValue)} (${fmtVal(sym, activeBar.swing_dollars)} total spread around base ${fmtVal(sym, baseValue)}). Spend your research time defending the top 3 bars — tweaking low-impact assumptions changes almost nothing.`,
          )}
        </p>
      </div>
    </WidgetFrame>
  );
}
