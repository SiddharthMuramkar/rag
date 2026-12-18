"use client";

import { useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import type { AccrualVsCashEvent, WidgetComponentProps } from "@/generated/widgets";

function formatK(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toFixed(0)}k`;
}

export default function AccrualVsCash({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"AccrualVsCash">) {
  const safeInitial = Math.min(props.initial_period_index, props.periods.length - 1);
  const [periodIdx, setPeriodIdx] = useState<number>(safeInitial);
  const [cumulative, setCumulative] = useState<boolean>(false);

  const activePeriod = props.periods[periodIdx] ?? props.periods[0];
  const slice = cumulative ? props.periods.slice(0, periodIdx + 1) : [activePeriod];

  const accrualRev = slice.reduce((acc, p) => acc + p.accrual_revenue, 0);
  const accrualExp = slice.reduce((acc, p) => acc + p.accrual_expense, 0);
  const accrualProfit = slice.reduce((acc, p) => acc + p.accrual_profit, 0);
  const cashIn = slice.reduce((acc, p) => acc + p.cash_inflow, 0);
  const cashOut = slice.reduce((acc, p) => acc + p.cash_outflow, 0);
  const netCash = slice.reduce((acc, p) => acc + p.net_cash_flow, 0);
  const timingGap = Number((netCash - accrualProfit).toFixed(2));

  const emitChange = (
    control: AccrualVsCashEvent["control"],
    oldValue: intOrBool,
    newValue: intOrBool,
    nextIdx: number,
    nextCumulative: boolean,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const p = props.periods[nextIdx] ?? props.periods[0];
    const items = nextCumulative ? props.periods.slice(0, nextIdx + 1) : [p];
    const ap = items.reduce((acc, item) => acc + item.accrual_profit, 0);
    const nc = items.reduce((acc, item) => acc + item.net_cash_flow, 0);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        period_id: p.period_id,
        period_index: nextIdx,
        cumulative_mode: nextCumulative,
        accrual_profit: Number(ap.toFixed(2)),
        net_cash_flow: Number(nc.toFixed(2)),
        timing_gap: Number((nc - ap).toFixed(2)),
      },
    });
  };

  return (
    <WidgetFrame
      widgetName="AccrualVsCash"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${props.business_label} · ${props.unit_label}`}
      accentColor="var(--fin-cash)"
      interactive={interactive}
    >
      {/* Period stepper + cumulative toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Quarter selector">
          {props.periods.map((period, idx) => (
            <button
              key={period.period_id}
              type="button"
              role="tab"
              aria-selected={idx === periodIdx}
              disabled={!interactive}
              onClick={() => {
                const prev = periodIdx;
                setPeriodIdx(idx);
                emitChange("step_period", prev, idx, idx, cumulative);
              }}
              className={`rounded-full border px-3 py-1 font-mono text-[11.5px] font-medium transition ${
                idx === periodIdx
                  ? "border-[var(--fin-cash)] bg-[var(--fin-cash)] text-white"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)]"
              } disabled:cursor-not-allowed`}
            >
              {period.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={!interactive}
          aria-pressed={cumulative}
          onClick={() => {
            const next = !cumulative;
            setCumulative(next);
            emitChange("toggle_cumulative", cumulative, next, periodIdx, next);
          }}
          className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition ${
            cumulative
              ? "border-[var(--fin-equity)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]"
              : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)]"
          } disabled:cursor-not-allowed`}
        >
          {cumulative ? "Showing Cumulative (Q1 → Current)" : "Show Cumulative Totals"}
        </button>
      </div>

      {/* Period transactions */}
      <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5">
        <p className="text-[13px] font-semibold text-[var(--ink)]">{activePeriod.headline}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[12.5px] leading-[1.5] text-[var(--ink-2)]">
          {activePeriod.transactions.map((tx, i) => (
            <li key={i}>{renderTextWithAbbrevs(tx)}</li>
          ))}
        </ul>
      </div>

      {/* Side-by-side comparison */}
      <div className="grid gap-3 @md:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--fin-equity-border)] bg-[var(--paper)] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-equity-ink)]">
            Accrual Income Statement ({cumulative ? `Q1–${activePeriod.period_id.toUpperCase()}` : activePeriod.period_id.toUpperCase()})
          </p>
          <dl className="mt-3 space-y-1.5 font-mono text-[13px] tabular-nums">
            <div className="flex justify-between">
              <dt className="text-[var(--ink-2)]">Revenue earned</dt>
              <dd className="text-[var(--ink)]">{formatK(accrualRev)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--ink-2)]">Matched expenses</dt>
              <dd className="text-[var(--fin-risk-ink)]">-{formatK(accrualExp)}</dd>
            </div>
            <div className="flex justify-between border-t border-[var(--rule)] pt-2 text-[15px] font-semibold">
              <dt className="text-[var(--ink)]">Accrual Profit</dt>
              <dd className={accrualProfit >= 0 ? "text-[var(--fin-equity-ink)]" : "text-[var(--fin-risk-ink)]"}>
                {formatK(accrualProfit)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-[14px] border border-[var(--fin-cash-border)] bg-[var(--paper)] p-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-cash-ink)]">
            Cash Flow View ({cumulative ? `Q1–${activePeriod.period_id.toUpperCase()}` : activePeriod.period_id.toUpperCase()})
          </p>
          <dl className="mt-3 space-y-1.5 font-mono text-[13px] tabular-nums">
            <div className="flex justify-between">
              <dt className="text-[var(--ink-2)]">Cash collected</dt>
              <dd className="text-[var(--ink)]">{formatK(cashIn)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--ink-2)]">Cash paid out</dt>
              <dd className="text-[var(--fin-risk-ink)]">-{formatK(cashOut)}</dd>
            </div>
            <div className="flex justify-between border-t border-[var(--rule)] pt-2 text-[15px] font-semibold">
              <dt className="text-[var(--ink)]">Net Cash Flow</dt>
              <dd className={netCash >= 0 ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]"}>
                {formatK(netCash)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Balance sheet bridge counters */}
      <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">Cash − Profit Gap</p>
          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]">
            {timingGap === 0 ? "$0k (Reconciled)" : formatK(timingGap)}
          </p>
        </div>
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">Ending Cash</p>
          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--fin-cash-ink)]">
            {formatK(activePeriod.ending_cash)}
          </p>
        </div>
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">Accounts Receivable</p>
          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]">
            {formatK(activePeriod.ending_receivables)}
          </p>
        </div>
        <div className="fin-metric-tile p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">Deferred Revenue</p>
          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[var(--fin-debt-ink)]">
            {formatK(activePeriod.ending_deferred_revenue)}
          </p>
        </div>
      </div>

      {/* Explanation & consequence */}
      <div className="rounded-[12px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
          Why the two numbers disagree here
        </p>
        <p className="mt-1">{renderTextWithAbbrevs(activePeriod.gap_explanation)}</p>
        <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">
          <strong>Consequence of confusing them:</strong>{" "}
          {renderTextWithAbbrevs(activePeriod.consequence_note)}
        </p>
      </div>
    </WidgetFrame>
  );
}

type intOrBool = number | boolean;
