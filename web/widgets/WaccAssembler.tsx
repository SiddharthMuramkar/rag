"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { WaccAssemblerEvent, WidgetComponentProps } from "@/generated/widgets";
import { computeWaccSnapshot, formatPercent } from "@/lib/financeMath";

export default function WaccAssembler({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"WaccAssembler">) {
  const [riskFreeRatePct, setRiskFreeRatePct] = useState<number>(props.risk_free_rate_pct);
  const [beta, setBeta] = useState<number>(props.beta);
  const [erpPct, setErpPct] = useState<number>(props.equity_risk_premium_pct);
  const [preTaxDebtPct, setPreTaxDebtPct] = useState<number>(props.pre_tax_cost_of_debt_pct);
  const [taxRatePct, setTaxRatePct] = useState<number>(props.tax_rate_pct);
  const [debtWeightPct, setDebtWeightPct] = useState<number>(props.debt_weight_pct);

  const snapshot = useMemo(
    () =>
      computeWaccSnapshot({
        risk_free_rate_pct: riskFreeRatePct,
        beta,
        equity_risk_premium_pct: erpPct,
        pre_tax_cost_of_debt_pct: preTaxDebtPct,
        tax_rate_pct: taxRatePct,
        debt_weight_pct: debtWeightPct,
      }),
    [beta, debtWeightPct, erpPct, preTaxDebtPct, riskFreeRatePct, taxRatePct],
  );

  const emitChange = (
    control: WaccAssemblerEvent["control"],
    oldValue: number,
    newValue: number,
    nextParams: {
      risk_free_rate_pct: number;
      beta: number;
      equity_risk_premium_pct: number;
      pre_tax_cost_of_debt_pct: number;
      tax_rate_pct: number;
      debt_weight_pct: number;
    },
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: computeWaccSnapshot(nextParams),
    });
  };

  const currentParams = {
    risk_free_rate_pct: riskFreeRatePct,
    beta,
    equity_risk_premium_pct: erpPct,
    pre_tax_cost_of_debt_pct: preTaxDebtPct,
    tax_rate_pct: taxRatePct,
    debt_weight_pct: debtWeightPct,
  };

  const equityContribution = (snapshot.equity_weight_pct / 100) * snapshot.cost_of_equity_pct;
  const debtContribution = (snapshot.debt_weight_pct / 100) * snapshot.after_tax_cost_of_debt_pct;
  const waccWithoutTaxShield =
    (snapshot.equity_weight_pct / 100) * snapshot.cost_of_equity_pct +
    (snapshot.debt_weight_pct / 100) * snapshot.pre_tax_cost_of_debt_pct;
  const waccTaxShieldDrop = Math.max(0, waccWithoutTaxShield - snapshot.wacc_pct);

  return (
    <WidgetFrame
      widgetName="WaccAssembler"
      title={props.title}
      explanation={props.explanation}
      contextBadge={props.company_label}
      accentColor="var(--fin-equity)"
      interactive={interactive}
    >
      {/* Headline metrics */}
      <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile border-[var(--fin-equity-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-equity-ink)]">
            Cost of Equity (<Abbrev term="Ke" />)
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
            {formatPercent(snapshot.cost_of_equity_pct, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Weight: {formatPercent(snapshot.equity_weight_pct, 0)}
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-debt-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-debt-ink)]">
            After-Tax <Abbrev term="Kd" />
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-debt-ink)]">
            {formatPercent(snapshot.after_tax_cost_of_debt_pct, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Weight: {formatPercent(snapshot.debt_weight_pct, 0)} (shield -
            {formatPercent(snapshot.tax_shield_benefit_pct, 2)})
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3.5 @sm:col-span-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-cash-ink)]">
            Blended Hurdle Rate (<Abbrev term="WACC" />)
          </p>
          <p className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-[var(--ink)]">
            {formatPercent(snapshot.wacc_pct, 2)}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--muted)]">
            Equity contributes {formatPercent(equityContribution, 2)} + After-tax debt contributes{" "}
            {formatPercent(debtContribution, 2)}
          </p>
        </div>
      </div>

      {/* Live capital structure bar */}
      <div className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="font-medium text-[var(--ink)]">
            Market-Value Capital Structure Mix
          </span>
          <span className="font-mono text-[11.5px] text-[var(--muted)]">
            Equity {formatPercent(snapshot.equity_weight_pct, 0)} · Debt{" "}
            {formatPercent(snapshot.debt_weight_pct, 0)}
          </span>
        </div>
        <div
          role="img"
          aria-label={`Capital structure: ${snapshot.equity_weight_pct}% equity and ${snapshot.debt_weight_pct}% debt`}
          className="flex h-7 w-full overflow-hidden rounded-[8px] border border-[var(--rule)]"
        >
          {snapshot.equity_weight_pct > 0 ? (
            <div
              style={{ width: `${snapshot.equity_weight_pct}%` }}
              className="flex items-center justify-center bg-[var(--fin-equity)] px-2 font-mono text-[11px] font-semibold text-white transition-all"
            >
              {snapshot.equity_weight_pct >= 18
                ? `Equity ${snapshot.equity_weight_pct.toFixed(0)}%`
                : null}
            </div>
          ) : null}
          {snapshot.debt_weight_pct > 0 ? (
            <div
              style={{ width: `${snapshot.debt_weight_pct}%` }}
              className="flex items-center justify-center bg-[var(--fin-debt)] px-2 font-mono text-[11px] font-semibold text-white transition-all"
            >
              {snapshot.debt_weight_pct >= 18
                ? `Debt ${snapshot.debt_weight_pct.toFixed(0)}%`
                : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Live formula readout filling in as sliders move */}
      <div className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 font-mono text-[12.5px] leading-[1.6] text-[var(--ink)]">
        <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          Live Formula Assembly (<Abbrev term="CAPM" /> + After-Tax Debt → <Abbrev term="WACC" />)
        </p>
        <p>
          <span className="text-[var(--fin-equity-ink)]">
            <Abbrev term="Ke" />
          </span>{" "}
          = <Abbrev term="Rf" /> ({formatPercent(riskFreeRatePct, 2)}) + β ({beta.toFixed(2)}) ×{" "}
          <Abbrev term="ERP" /> ({formatPercent(erpPct, 2)}) ={" "}
          <strong>{formatPercent(snapshot.cost_of_equity_pct, 2)}</strong>
        </p>
        <p>
          <span className="text-[var(--fin-debt-ink)]">
            After-Tax <Abbrev term="Kd" />
          </span>{" "}
          = {formatPercent(preTaxDebtPct, 2)} × (1 − {formatPercent(taxRatePct, 0)}) ={" "}
          <strong>{formatPercent(snapshot.after_tax_cost_of_debt_pct, 2)}</strong>
        </p>
        <p className="border-t border-[var(--rule)] pt-2">
          <span className="text-[var(--fin-cash-ink)]">
            <Abbrev term="WACC" />
          </span>{" "}
          = ({formatPercent(snapshot.equity_weight_pct, 0)} ×{" "}
          {formatPercent(snapshot.cost_of_equity_pct, 2)}) + (
          {formatPercent(snapshot.debt_weight_pct, 0)} ×{" "}
          {formatPercent(snapshot.after_tax_cost_of_debt_pct, 2)}) ={" "}
          <strong className="text-[14px]">{formatPercent(snapshot.wacc_pct, 2)}</strong>
        </p>
      </div>

      {/* Six interactive inputs grouped cleanly by capital source */}
      <div className="grid gap-4 @md:grid-cols-2">
        <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-equity-ink)]">
            Equity Cost Inputs (<Abbrev term="CAPM" />)
          </p>
          <WidgetSlider
            label={
              <>
                Risk-Free Rate (<Abbrev term="Rf" />)
              </>
            }
            ariaLabel="Risk-Free Rate (%)"
            value={riskFreeRatePct}
            displayValue={formatPercent(riskFreeRatePct, 2)}
            min={0}
            max={12}
            step={0.25}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            helperText="Clean default-free government bond rate in the valuation currency."
            onChange={(next) => {
              const prev = riskFreeRatePct;
              setRiskFreeRatePct(next);
              emitChange("risk_free_rate_pct", prev, next, {
                ...currentParams,
                risk_free_rate_pct: next,
              });
            }}
          />
          <WidgetSlider
            label="Company Beta (β — Relative Risk)"
            ariaLabel="Company Beta"
            value={beta}
            displayValue={beta.toFixed(2)}
            min={0.2}
            max={2.5}
            step={0.05}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            helperText="1.00 = average market risk; below 1 is defensive, above 1 is cyclical."
            onChange={(next) => {
              const prev = beta;
              setBeta(next);
              emitChange("beta", prev, next, { ...currentParams, beta: next });
            }}
          />
          <WidgetSlider
            label={
              <>
                Equity Risk Premium (<Abbrev term="ERP" />)
              </>
            }
            ariaLabel="Equity Risk Premium (%)"
            value={erpPct}
            displayValue={formatPercent(erpPct, 2)}
            min={1}
            max={12}
            step={0.1}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            helperText="Extra annual return demanded for holding equities over risk-free bonds."
            onChange={(next) => {
              const prev = erpPct;
              setErpPct(next);
              emitChange("equity_risk_premium_pct", prev, next, {
                ...currentParams,
                equity_risk_premium_pct: next,
              });
            }}
          />
        </div>

        <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
            Debt Cost & Market-Value Weight
          </p>
          <WidgetSlider
            label={
              <>
                Pre-Tax Cost of Debt (<Abbrev term="Kd" />)
              </>
            }
            ariaLabel="Pre-Tax Cost of Debt (%)"
            value={preTaxDebtPct}
            displayValue={formatPercent(preTaxDebtPct, 2)}
            min={0.5}
            max={15}
            step={0.25}
            accentColor="var(--fin-debt)"
            disabled={!interactive}
            helperText="Current borrowing rate (Risk-Free Rate + company default spread)."
            onChange={(next) => {
              const prev = preTaxDebtPct;
              setPreTaxDebtPct(next);
              emitChange("pre_tax_cost_of_debt_pct", prev, next, {
                ...currentParams,
                pre_tax_cost_of_debt_pct: next,
              });
            }}
          />
          <WidgetSlider
            label="Marginal Corporate Tax Rate"
            ariaLabel="Marginal Corporate Tax Rate (%)"
            value={taxRatePct}
            displayValue={formatPercent(taxRatePct, 0)}
            min={0}
            max={45}
            step={1}
            accentColor="var(--fin-debt)"
            disabled={!interactive}
            helperText="Interest is tax-deductible, creating a tax shield on debt."
            onChange={(next) => {
              const prev = taxRatePct;
              setTaxRatePct(next);
              emitChange("tax_rate_pct", prev, next, {
                ...currentParams,
                tax_rate_pct: next,
              });
            }}
          />
          <WidgetSlider
            label={
              <>
                Debt Weight (<Abbrev term="D/E" /> Financing Mix)
              </>
            }
            ariaLabel="Debt Weight (%)"
            value={debtWeightPct}
            displayValue={`${formatPercent(debtWeightPct, 0)} debt / ${formatPercent(snapshot.equity_weight_pct, 0)} equity`}
            min={0}
            max={85}
            step={1}
            accentColor="var(--fin-structure)"
            disabled={!interactive}
            helperText="Always use market values of debt and equity — never accounting book weights."
            onChange={(next) => {
              const prev = debtWeightPct;
              setDebtWeightPct(next);
              emitChange("debt_weight_pct", prev, next, {
                ...currentParams,
                debt_weight_pct: next,
              });
            }}
          />
        </div>
      </div>

      {/* Consequence callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          debtWeightPct >= 55
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            debtWeightPct >= 55 ? "text-[var(--fin-risk-ink)]" : "text-[var(--fin-debt-ink)]"
          }`}
        >
          {debtWeightPct >= 55
            ? "Warning: High-leverage trap"
            : "Consequence of getting WACC inputs wrong"}
        </p>
        <p className="mt-1">
          {debtWeightPct >= 55
            ? renderTextWithAbbrevs(
                `At ${formatPercent(debtWeightPct, 0)} debt weight, naive arithmetic makes WACC look cheaper because Kd is lower than Ke. In reality, high leverage spikes default risk (raising Kd) and equity volatility (raising Beta), pushing true WACC back up.`,
              )
            : renderTextWithAbbrevs(
                `Ignoring the interest tax shield would overstate WACC by ${formatPercent(waccTaxShieldDrop, 2)} (${formatPercent(waccWithoutTaxShield, 2)} instead of ${formatPercent(snapshot.wacc_pct, 2)}), systematically undervaluing cash flows. Using accounting book weights instead of market values causes the same distortion.`,
              )}
        </p>
      </div>
    </WidgetFrame>
  );
}
