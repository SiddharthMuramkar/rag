"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { CashFlowWaterfallEvent, WidgetComponentProps } from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";
import { computeCashFlowWaterfall } from "@/lib/valuationMath";

function fmtAmt(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export default function CashFlowWaterfall({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"CashFlowWaterfall">) {
  const [revenue, setRevenue] = useState<number>(props.revenue);
  const [marginPct, setMarginPct] = useState<number>(props.operating_margin_pct);
  const [taxRatePct, setTaxRatePct] = useState<number>(props.tax_rate_pct);
  const [daPct, setDaPct] = useState<number>(props.da_pct_of_revenue);
  const [capexPct, setCapexPct] = useState<number>(props.capex_pct_of_revenue);
  const [wcPct, setWcPct] = useState<number>(props.wc_change_pct_of_revenue);

  const calc = useMemo(
    () =>
      computeCashFlowWaterfall({
        revenue,
        operating_margin_pct: marginPct,
        tax_rate_pct: taxRatePct,
        da_pct_of_revenue: daPct,
        capex_pct_of_revenue: capexPct,
        wc_change_pct_of_revenue: wcPct,
      }),
    [capexPct, daPct, marginPct, revenue, taxRatePct, wcPct],
  );

  const currentParams = {
    revenue,
    operating_margin_pct: marginPct,
    tax_rate_pct: taxRatePct,
    da_pct_of_revenue: daPct,
    capex_pct_of_revenue: capexPct,
    wc_change_pct_of_revenue: wcPct,
  };

  const emitChange = (
    control: CashFlowWaterfallEvent["control"],
    oldValue: number,
    newValue: number,
    nextParams: typeof currentParams,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const next = computeCashFlowWaterfall(nextParams);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        ebit: next.ebit,
        taxes_on_ebit: next.taxes_on_ebit,
        after_tax_ebit: next.after_tax_ebit,
        net_reinvestment: next.net_reinvestment,
        fcff: next.fcff,
        fcff_margin_pct: next.fcff_margin_pct,
        reinvestment_rate_pct: next.reinvestment_rate_pct,
      },
    });
  };

  const maxBar = Math.max(revenue, Math.abs(calc.fcff), 1);
  const steps: {
    label: string;
    value: number;
    tone: string;
    kind: "base" | "minus" | "plus" | "subtotal" | "final";
  }[] = [
    { label: "Net Revenue", value: revenue, tone: "bg-[var(--fin-structure)]", kind: "base" },
    { label: "Operating Income (EBIT)", value: calc.ebit, tone: "bg-[var(--fin-equity)]", kind: "subtotal" },
    { label: "Taxes on Operating Income", value: -calc.taxes_on_ebit, tone: "bg-[var(--fin-risk)]", kind: "minus" },
    { label: "After-Tax EBIT", value: calc.after_tax_ebit, tone: "bg-[var(--fin-equity)]", kind: "subtotal" },
    { label: "+ Depreciation & Amortization (D&A)", value: calc.da_addback, tone: "bg-[var(--fin-cash)]", kind: "plus" },
    { label: "− Capital Expenditures (CapEx)", value: -calc.capex_outflow, tone: "bg-[var(--fin-risk)]", kind: "minus" },
    { label: "− Change in Non-Cash WC", value: -calc.wc_change_outflow, tone: "bg-[var(--fin-debt)]", kind: "minus" },
    { label: "Free Cash Flow to the Firm (FCFF)", value: calc.fcff, tone: "bg-[var(--fin-cash)]", kind: "final" },
  ];

  return (
    <WidgetFrame
      widgetName="CashFlowWaterfall"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${props.company_label} · ${props.unit_label}`}
      accentColor="var(--fin-cash)"
      interactive={interactive}
    >
      {/* Headline KPIs */}
      <div className="grid gap-2.5 @sm:grid-cols-3">
        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase text-[var(--muted)]">
            After-Tax <Abbrev term="EBIT" />
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {fmtAmt(calc.after_tax_ebit)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-debt-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase text-[var(--fin-debt-ink)]">
            Net Reinvestment
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-debt-ink)]">
            {fmtAmt(calc.net_reinvestment)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            Reinvestment rate: {formatPercent(calc.reinvestment_rate_pct, 1)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase text-[var(--fin-cash-ink)]">
            Spendable <Abbrev term="FCFF" />
          </p>
          <p
            className={`mt-1 font-mono text-[22px] font-semibold tabular-nums ${
              calc.fcff >= 0 ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]"
            }`}
          >
            {fmtAmt(calc.fcff)}
          </p>
        </div>
      </div>

      {/* Waterfall bars */}
      <div className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
          Revenue → <Abbrev term="FCFF" /> Bridge ({props.unit_label})
        </p>
        <div className="space-y-2">
          {steps.map((step) => {
            const pct = Math.min(100, (Math.abs(step.value) / maxBar) * 100);
            return (
              <div
                key={step.label}
                className={`grid grid-cols-[minmax(140px,1.2fr)_1fr_92px] items-center gap-3 ${
                  step.kind === "final" ? "border-t border-[var(--line)] pt-2 font-semibold" : ""
                }`}
              >
                <span className="text-[12.5px] text-[var(--ink)]">
                  {renderTextWithAbbrevs(step.label)}
                </span>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-[var(--pane)]">
                  <div
                    style={{ width: `${Math.max(2, pct)}%` }}
                    className={`h-full rounded-full ${step.tone}`}
                  />
                </div>
                <span
                  className={`text-right font-mono text-[12.5px] tabular-nums ${
                    step.value < 0 ? "text-[var(--fin-risk-ink)]" : "text-[var(--ink)]"
                  }`}
                >
                  {fmtAmt(step.value)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive sliders */}
      <div className="grid gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 @md:grid-cols-2">
        <WidgetSlider
          label="Operating Margin (EBIT %)"
          ariaLabel="Operating Margin (%)"
          value={marginPct}
          displayValue={formatPercent(marginPct, 1)}
          min={-5}
          max={50}
          step={0.5}
          accentColor="var(--fin-equity)"
          disabled={!interactive}
          onChange={(next) => {
            const prev = marginPct;
            setMarginPct(next);
            emitChange("operating_margin_pct", prev, next, {
              ...currentParams,
              operating_margin_pct: next,
            });
          }}
        />
        <WidgetSlider
          label="Operating Tax Rate"
          ariaLabel="Operating Tax Rate (%)"
          value={taxRatePct}
          displayValue={formatPercent(taxRatePct, 0)}
          min={0}
          max={45}
          step={1}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          onChange={(next) => {
            const prev = taxRatePct;
            setTaxRatePct(next);
            emitChange("tax_rate_pct", prev, next, { ...currentParams, tax_rate_pct: next });
          }}
        />
        <WidgetSlider
          label={
            <>
              Capital Expenditures (<Abbrev term="CapEx" /> % of Revenue)
            </>
          }
          ariaLabel="Capital Expenditures (% of Revenue)"
          value={capexPct}
          displayValue={`${formatPercent(capexPct, 1)} (${fmtAmt(calc.capex_outflow)})`}
          min={0}
          max={35}
          step={0.5}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          onChange={(next) => {
            const prev = capexPct;
            setCapexPct(next);
            emitChange("capex_pct_of_revenue", prev, next, {
              ...currentParams,
              capex_pct_of_revenue: next,
            });
          }}
        />
        <WidgetSlider
          label={
            <>
              Change in Non-Cash <Abbrev term="WC" /> (% of Revenue)
            </>
          }
          ariaLabel="Change in Working Capital (% of Revenue)"
          value={wcPct}
          displayValue={`${formatPercent(wcPct, 1)} (${fmtAmt(calc.wc_change_outflow)})`}
          min={-5}
          max={15}
          step={0.5}
          accentColor="var(--fin-debt)"
          disabled={!interactive}
          helperText="Positive WC change means more cash tied up in inventory/receivables."
          onChange={(next) => {
            const prev = wcPct;
            setWcPct(next);
            emitChange("wc_change_pct_of_revenue", prev, next, {
              ...currentParams,
              wc_change_pct_of_revenue: next,
            });
          }}
        />
        <WidgetSlider
          label={
            <>
              Depreciation &amp; Amortization (<Abbrev term="D&A" /> % of Revenue)
            </>
          }
          ariaLabel="Depreciation and Amortization (% of Revenue)"
          value={daPct}
          displayValue={`${formatPercent(daPct, 1)} (${fmtAmt(calc.da_addback)})`}
          min={0}
          max={25}
          step={0.5}
          accentColor="var(--fin-cash)"
          disabled={!interactive}
          helperText="Added back because D&A reduced EBIT without leaving the bank account."
          onChange={(next) => {
            const prev = daPct;
            setDaPct(next);
            emitChange("da_pct_of_revenue", prev, next, {
              ...currentParams,
              da_pct_of_revenue: next,
            });
          }}
        />
        <WidgetSlider
          label={`Revenue (${props.unit_label})`}
          ariaLabel="Revenue"
          value={revenue}
          displayValue={fmtAmt(revenue)}
          min={Math.max(1000, Math.round(props.revenue * 0.5))}
          max={Math.round(props.revenue * 1.5)}
          step={250}
          accentColor="var(--fin-structure)"
          disabled={!interactive}
          onChange={(next) => {
            const prev = revenue;
            setRevenue(next);
            emitChange("revenue", prev, next, { ...currentParams, revenue: next });
          }}
        />
      </div>

      {/* Consequence callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          calc.fcff < 0
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            calc.fcff < 0 ? "text-[var(--fin-risk-ink)]" : "text-[var(--fin-cash-ink)]"
          }`}
        >
          {calc.fcff < 0
            ? "Cash burn warning: Reinvestment exceeds after-tax operating profit"
            : "Why EBITDA is not Free Cash Flow"}
        </p>
        <p className="mt-1">
          {calc.fcff < 0
            ? renderTextWithAbbrevs(
                `At ${fmtAmt(calc.capex_outflow)} CapEx and ${fmtAmt(calc.wc_change_outflow)} WC growth, net reinvestment (${fmtAmt(calc.net_reinvestment)}) exceeds After-Tax EBIT (${fmtAmt(calc.after_tax_ebit)}), making FCFF negative (${fmtAmt(calc.fcff)}). High-growth firms must raise external debt or equity to cover the gap.`,
              )
            : renderTextWithAbbrevs(
                `Treating EBITDA (${fmtAmt(calc.ebit + calc.da_addback)}) as free cash flow ignores ${fmtAmt(calc.taxes_on_ebit)} in taxes and ${fmtAmt(calc.capex_outflow + calc.wc_change_outflow)} in capital and working-capital reinvestment — overstating true FCFF (${fmtAmt(calc.fcff)}, ${formatPercent(calc.fcff_margin_pct, 1)} margin) by ${fmtAmt(calc.ebit + calc.da_addback - calc.fcff)}.`,
              )}
        </p>
      </div>
    </WidgetFrame>
  );
}
