"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { TimeValueLineEvent, WidgetComponentProps } from "@/generated/widgets";
import { computeTvmSnapshot, formatCurrency, formatPercent } from "@/lib/financeMath";

export interface TimeValueLineLocalState {
  discountRatePct: number;
  horizonYears: number;
  annualCashFlow: number;
  control: TimeValueLineEvent["control"];
}

export interface TimeValueLineExtendedProps extends WidgetComponentProps<"TimeValueLine"> {
  /** Optional external rate sync (e.g. public sample presets) without unmounting sliders. */
  externalDiscountRatePct?: number;
  /** Optional external horizon sync (e.g. restoring named example inputs alongside a preset). */
  externalHorizonYears?: number;
  /** Optional external annual cash-flow sync alongside a named example comparison. */
  externalAnnualCashFlow?: number;
  /** Incrementing token paired with external sync props so re-selecting after dragging always re-syncs. */
  externalSyncToken?: number;
  /** Incrementing token to reset all three sliders smoothly back to initial props. */
  resetToken?: number;
  /** Local-only state callback invoked even when reportEvents is false (zero network). */
  onLocalChange?: (state: TimeValueLineLocalState) => void;
}

export default function TimeValueLine({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
  externalDiscountRatePct,
  externalHorizonYears,
  externalAnnualCashFlow,
  externalSyncToken,
  resetToken,
  onLocalChange,
}: TimeValueLineExtendedProps) {
  const [discountRatePct, setDiscountRatePct] = useState<number>(
    typeof externalDiscountRatePct === "number" && Number.isFinite(externalDiscountRatePct)
      ? externalDiscountRatePct
      : props.discount_rate_pct,
  );
  const [horizonYears, setHorizonYears] = useState<number>(
    typeof externalHorizonYears === "number" && Number.isFinite(externalHorizonYears)
      ? externalHorizonYears
      : props.horizon_years,
  );
  const [annualCashFlow, setAnnualCashFlow] = useState<number>(
    typeof externalAnnualCashFlow === "number" && Number.isFinite(externalAnnualCashFlow)
      ? externalAnnualCashFlow
      : props.annual_cash_flow,
  );

  const syncKey = `${externalSyncToken ?? ""}:${externalDiscountRatePct ?? ""}:${externalHorizonYears ?? ""}:${externalAnnualCashFlow ?? ""}`;
  const [prevSyncKey, setPrevSyncKey] = useState<string>(syncKey);
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (typeof externalDiscountRatePct === "number" && Number.isFinite(externalDiscountRatePct)) {
      setDiscountRatePct(externalDiscountRatePct);
    }
    if (typeof externalHorizonYears === "number" && Number.isFinite(externalHorizonYears)) {
      setHorizonYears(externalHorizonYears);
    }
    if (typeof externalAnnualCashFlow === "number" && Number.isFinite(externalAnnualCashFlow)) {
      setAnnualCashFlow(externalAnnualCashFlow);
    }
  }

  const currentResetToken = resetToken ?? 0;
  const [prevResetToken, setPrevResetToken] = useState<number>(currentResetToken);
  if (currentResetToken !== prevResetToken) {
    setPrevResetToken(currentResetToken);
    if (currentResetToken > 0) {
      setDiscountRatePct(props.discount_rate_pct);
      setHorizonYears(props.horizon_years);
      setAnnualCashFlow(props.annual_cash_flow);
    }
  }

  const cfStep = Math.max(1000, Math.round((props.annual_cash_flow * 0.05) / 1000) * 1000);
  const cfMin = Math.max(cfStep, Math.round((props.annual_cash_flow * 0.25) / cfStep) * cfStep);
  const cfMax = Math.max(props.annual_cash_flow * 2, cfMin + cfStep * 4);

  const { snapshot, rows } = useMemo(
    () =>
      computeTvmSnapshot({
        annual_cash_flow: annualCashFlow,
        discount_rate_pct: discountRatePct,
        horizon_years: horizonYears,
      }),
    [annualCashFlow, discountRatePct, horizonYears],
  );

  const emitChange = (
    control: TimeValueLineEvent["control"],
    oldValue: number,
    newValue: number,
    nextParams: { annual_cash_flow: number; discount_rate_pct: number; horizon_years: number },
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const { snapshot: nextSnapshot } = computeTvmSnapshot(nextParams);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: nextSnapshot,
    });
  };

  const handleRateChange = (nextRate: number) => {
    const prev = discountRatePct;
    setDiscountRatePct(nextRate);
    onLocalChange?.({
      discountRatePct: nextRate,
      horizonYears,
      annualCashFlow,
      control: "discount_rate_pct",
    });
    emitChange("discount_rate_pct", prev, nextRate, {
      annual_cash_flow: annualCashFlow,
      discount_rate_pct: nextRate,
      horizon_years: horizonYears,
    });
  };

  const handleHorizonChange = (nextHorizon: number) => {
    const prev = horizonYears;
    setHorizonYears(nextHorizon);
    onLocalChange?.({
      discountRatePct,
      horizonYears: nextHorizon,
      annualCashFlow,
      control: "horizon_years",
    });
    emitChange("horizon_years", prev, nextHorizon, {
      annual_cash_flow: annualCashFlow,
      discount_rate_pct: discountRatePct,
      horizon_years: nextHorizon,
    });
  };

  const handleCashFlowChange = (nextCashFlow: number) => {
    const prev = annualCashFlow;
    setAnnualCashFlow(nextCashFlow);
    onLocalChange?.({
      discountRatePct,
      horizonYears,
      annualCashFlow: nextCashFlow,
      control: "annual_cash_flow",
    });
    emitChange("annual_cash_flow", prev, nextCashFlow, {
      annual_cash_flow: nextCashFlow,
      discount_rate_pct: discountRatePct,
      horizon_years: horizonYears,
    });
  };

  const overpayIfUndiscounted = Math.max(0, snapshot.nominal_total - snapshot.present_value_total);
  const chartWidth = 460;
  const chartHeight = 212;
  const padLeft = 64;
  const padRight = 10;
  const padTop = 16;
  const padBottom = 32;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const maxBarVal = Math.max(annualCashFlow, 1);
  const slotWidth = plotW / Math.max(rows.length, 1);
  const barWidth = Math.min(28, Math.max(8, slotWidth * 0.62));
  const xLabelFontSize = rows.length > 12 ? "11.5" : "12.5";

  return (
    <WidgetFrame
      widgetName="TimeValueLine"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${props.scenario_label} · ${props.unit_label}`}
      accentColor="var(--fin-cash)"
      interactive={interactive}
    >
      {/* KPI summary tiles */}
      <div data-tvm-kpi-grid="" className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Undiscounted Sum
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
            {formatCurrency(snapshot.nominal_total, props.currency_symbol, 0)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            {horizonYears} yrs × {formatCurrency(annualCashFlow, props.currency_symbol, 0)}
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-cash-ink)]">
            Total <Abbrev term="PV" /> Today
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--fin-cash-ink)]">
            {formatCurrency(snapshot.present_value_total, props.currency_symbol, 0)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            At {formatPercent(discountRatePct, 2)} discount rate
          </p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Value Lost to Waiting
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--fin-risk-ink)]">
            {formatPercent(snapshot.discount_loss_pct, 1)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            -{formatCurrency(overpayIfUndiscounted, props.currency_symbol, 0)} vs raw sum
          </p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Year {horizonYears} <Abbrev term="PV" />
          </p>
          <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
            {formatCurrency(snapshot.final_year_pv, props.currency_symbol, 0)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            From {formatCurrency(annualCashFlow, props.currency_symbol, 0)} received in Year{" "}
            {horizonYears}
          </p>
        </div>
      </div>

      {/* Interactive sliders */}
      <div
        data-tvm-slider-grid=""
        className="grid gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 @md:grid-cols-3"
      >
        <WidgetSlider
          label="Discount Rate"
          ariaLabel="Discount Rate (%)"
          value={discountRatePct}
          displayValue={formatPercent(discountRatePct, 2)}
          min={props.min_rate_pct}
          max={props.max_rate_pct}
          step={0.25}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          helperText="Annual hurdle rate. Higher risk or higher rates shrink distant dollars faster."
          onChange={handleRateChange}
        />

        <WidgetSlider
          label="Time Horizon"
          ariaLabel="Time Horizon (Years)"
          value={horizonYears}
          displayValue={`${horizonYears} ${horizonYears === 1 ? "year" : "years"}`}
          min={props.min_horizon_years}
          max={props.max_horizon_years}
          step={1}
          accentColor="var(--fin-cash)"
          disabled={!interactive}
          helperText="Number of annual cash flows you expect to collect."
          onChange={handleHorizonChange}
        />

        <WidgetSlider
          label="Annual Expected Cash Flow"
          ariaLabel="Annual Expected Cash Flow"
          value={annualCashFlow}
          displayValue={`${formatCurrency(annualCashFlow, props.currency_symbol, 0)} / yr`}
          min={cfMin}
          max={cfMax}
          step={cfStep}
          accentColor="var(--fin-equity)"
          disabled={!interactive}
          helperText={renderTextWithAbbrevs(`Cash received each year (${props.unit_label}).`)}
          onChange={handleCashFlowChange}
        />
      </div>

      {/* Pure SVG cash flow timeline chart */}
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-mono uppercase tracking-[0.06em] text-[var(--muted)]">
            Cash Flow Timeline ({renderTextWithAbbrevs(props.unit_label)} per year)
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--ink-2)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[var(--dim)]" />
              Nominal future cash
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[var(--fin-cash)]" />
              Present Value (<Abbrev term="PV" />) today
            </span>
          </div>
        </div>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          At {formatPercent(discountRatePct, 2)} over {horizonYears} years, total present value is{" "}
          {formatCurrency(snapshot.present_value_total, props.currency_symbol, 0)} compared with{" "}
          {formatCurrency(snapshot.nominal_total, props.currency_symbol, 0)} undiscounted.
        </p>

        <svg
          role="img"
          aria-label={`Discounted cash flow timeline over ${horizonYears} years at ${formatPercent(discountRatePct, 2)}`}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-auto w-full"
        >
          {/* Y-axis gridlines and unit ticks */}
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH * (1 - frac);
            const labelVal = maxBarVal * frac;
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="var(--rule)"
                  strokeDasharray={frac === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--muted)"
                  fontSize="12.5"
                  fontFamily="var(--font-mono)"
                >
                  {formatCurrency(labelVal, props.currency_symbol, 0)}
                </text>
              </g>
            );
          })}

          {/* Per-year nominal shadow bar + PV filled bar */}
          {rows.map((row, idx) => {
            const centerX = padLeft + slotWidth * idx + slotWidth / 2;
            const x = centerX - barWidth / 2;
            const nominalH = (row.cash_flow / maxBarVal) * plotH;
            const pvH = (row.present_value / maxBarVal) * plotH;
            const nominalY = padTop + plotH - nominalH;
            const pvY = padTop + plotH - pvH;
            return (
              <g key={row.year}>
                <rect
                  x={x}
                  y={nominalY}
                  width={barWidth}
                  height={Math.max(1, nominalH)}
                  rx={3}
                  fill="var(--dim)"
                  opacity={0.7}
                  className="fin-geometry"
                />
                <rect
                  x={x}
                  y={pvY}
                  width={barWidth}
                  height={Math.max(1, pvH)}
                  rx={3}
                  fill="var(--fin-cash)"
                  className="fin-geometry"
                />
                <text
                  x={centerX}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  fill="var(--ink-2)"
                  fontSize={xLabelFontSize}
                  fontFamily="var(--font-mono)"
                >
                  Y{row.year}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Consequence of being wrong */}
      <div className="rounded-[12px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
          Consequence of ignoring the discount rate
        </p>
        {discountRatePct === 0 ? (
          <p className="mt-1">
            At <span className="font-mono font-semibold">0.00%</span>, you are treating a dollar
            received in Year {horizonYears} as identical to a dollar in your hand today. Raise the
            discount rate to reflect inflation, opportunity cost, and risk — otherwise you overpay
            for slow-arriving cash flows.
          </p>
        ) : (
          <p className="mt-1">
            If you simply summed the checks ({formatCurrency(snapshot.nominal_total, props.currency_symbol, 0)})
            without discounting at {formatPercent(discountRatePct, 2)}, you would overpay by{" "}
            <span className="font-mono font-semibold">
              {formatCurrency(overpayIfUndiscounted, props.currency_symbol, 0)}
            </span>{" "}
            ({formatPercent(snapshot.discount_loss_pct, 1)} too high). Year {horizonYears} alone
            shrinks from {formatCurrency(annualCashFlow, props.currency_symbol, 0)} down to{" "}
            <span className="font-mono font-semibold">
              {formatCurrency(snapshot.final_year_pv, props.currency_symbol, 0)}
            </span>{" "}
            today.
          </p>
        )}
      </div>
    </WidgetFrame>
  );
}
