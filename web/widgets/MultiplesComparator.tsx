"use client";

import { useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type {
  MultiplesComparatorEvent,
  MultiplesComparatorProps,
  WidgetComponentProps,
} from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";

type MultipleMetricKey = MultiplesComparatorProps["initial_metric"];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export default function MultiplesComparator({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"MultiplesComparator">) {
  const [metric, setMetric] = useState<MultipleMetricKey>(props.initial_metric);
  const [targetTicker, setTargetTicker] = useState<string>(props.initial_target_ticker);
  const [adjustFundamentals, setAdjustFundamentals] = useState<boolean>(
    props.adjust_for_fundamentals,
  );
  const initialPeer =
    props.peers.find((p) => p.ticker === props.initial_target_ticker) ?? props.peers[0];
  const [growthOverride, setGrowthOverride] = useState<number>(initialPeer.expected_growth_pct);
  const [waccOverride, setWaccOverride] = useState<number>(initialPeer.wacc_pct);

  const computeStats = (
    m: MultipleMetricKey,
    ticker: string,
    gOverride: number,
    wOverride: number,
  ) => {
    const rawValues = props.peers.map((p) => (m === "pe" ? p.pe_ratio : p.ev_ebitda));
    const medRaw = Number(median(rawValues).toFixed(2));
    const meanRaw = Number((rawValues.reduce((a, b) => a + b, 0) / rawValues.length).toFixed(2));

    const adjustedFor = (p: (typeof props.peers)[number], isTarget: boolean) => {
      const g = Math.max(0.5, isTarget ? gOverride : p.expected_growth_pct);
      const w = isTarget ? wOverride : p.wacc_pct;
      if (m === "pe") {
        // PEG ratio = P/E divided by expected annual growth (%)
        return Number((p.pe_ratio / g).toFixed(2));
      }
      // Growth- & risk-adjusted EV/EBITDA normalized by (ROIC / WACC)
      const spreadFactor = Math.max(0.35, p.roic_pct / w);
      return Number((p.ev_ebitda / spreadFactor).toFixed(2));
    };

    const peerAdjVals = props.peers.map((p) => adjustedFor(p, p.ticker === ticker));
    const medAdj = Number(median(peerAdjVals).toFixed(2));
    const target = props.peers.find((p) => p.ticker === ticker) ?? props.peers[0];
    const targetRaw = m === "pe" ? target.pe_ratio : target.ev_ebitda;
    const targetAdj = adjustedFor(target, true);

    return {
      target,
      targetRaw,
      medRaw,
      meanRaw,
      targetAdj,
      medAdj,
      looksCheapRaw: targetRaw < medRaw,
      looksCheapAdjusted: targetAdj < medAdj,
      adjustedMap: Object.fromEntries(
        props.peers.map((p, idx) => [p.ticker, peerAdjVals[idx]]),
      ),
    };
  };

  const stats = computeStats(metric, targetTicker, growthOverride, waccOverride);
  const isCheapTrap = stats.looksCheapRaw && !stats.looksCheapAdjusted;

  const emitChange = (
    control: MultiplesComparatorEvent["control"],
    oldValue: string | number | boolean,
    newValue: string | number | boolean,
    nextMetric: MultipleMetricKey,
    nextTicker: string,
    nextGrowth: number,
    nextWacc: number,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const s = computeStats(nextMetric, nextTicker, nextGrowth, nextWacc);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        metric: nextMetric,
        target_ticker: s.target.ticker,
        target_multiple: s.targetRaw,
        peer_median_multiple: s.medRaw,
        peer_mean_multiple: s.meanRaw,
        target_peg_or_ev_adj: s.targetAdj,
        peer_median_adjusted: s.medAdj,
        looks_cheap_raw: s.looksCheapRaw,
        looks_cheap_adjusted: s.looksCheapAdjusted,
      },
    });
  };

  const metricLabel = metric === "pe" ? "P/E" : "EV/EBITDA";
  const adjLabel = metric === "pe" ? "PEG (P/E ÷ Growth)" : "Quality-Adjusted EV/EBITDA";

  return (
    <WidgetFrame
      widgetName="MultiplesComparator"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${props.sector_label} · ${props.as_of}`}
      accentColor="var(--fin-equity)"
      interactive={interactive}
    >
      {/* Metric toggle + companion adjustment switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5" role="tablist" aria-label="Multiple selector">
          {(["pe", "ev_ebitda"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={metric === m}
              disabled={!interactive}
              onClick={() => {
                const prev = metric;
                setMetric(m);
                emitChange("metric_toggle", prev, m, m, targetTicker, growthOverride, waccOverride);
              }}
              className={`rounded-full border px-3.5 py-1 font-mono text-[11.5px] font-medium transition ${
                metric === m
                  ? "border-[var(--fin-equity)] bg-[var(--fin-equity)] text-white"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]"
              } disabled:cursor-not-allowed`}
            >
              {m === "pe" ? <Abbrev term="P/E" /> : <Abbrev term="EV/EBITDA" />}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={!interactive}
          aria-pressed={adjustFundamentals}
          onClick={() => {
            const next = !adjustFundamentals;
            setAdjustFundamentals(next);
            emitChange(
              "adjust_for_fundamentals",
              adjustFundamentals,
              next,
              metric,
              targetTicker,
              growthOverride,
              waccOverride,
            );
          }}
          className={`rounded-full border px-3.5 py-1 font-mono text-[11.5px] font-semibold transition ${
            adjustFundamentals
              ? "border-[var(--fin-risk)] bg-[var(--fin-risk)] text-white"
              : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink)]"
          } disabled:cursor-not-allowed`}
        >
          {adjustFundamentals ? "Companion Adjustment: ON" : "Adjust for Growth & Quality"}
        </button>
      </div>

      {/* Headline verdict strip */}
      <div className="grid gap-2.5 @sm:grid-cols-3">
        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase text-[var(--muted)]">
            {stats.target.ticker} Headline {metricLabel}
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--ink)]">
            {stats.targetRaw.toFixed(1)}×
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Peer median {stats.medRaw.toFixed(1)}× (mean {stats.meanRaw.toFixed(1)}×)
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-equity-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase text-[var(--fin-equity-ink)]">
            {adjLabel}
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
            {stats.targetAdj.toFixed(2)}×
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Peer median adjusted: {stats.medAdj.toFixed(2)}×
          </p>
        </div>

        <div
          className={`fin-metric-tile p-3.5 ${
            isCheapTrap ? "border-[var(--fin-risk-border)]" : "border-[var(--fin-cash-border)]"
          }`}
        >
          <p className="font-mono text-[11px] uppercase text-[var(--muted)]">Screening Verdict</p>
          <p
            className={`mt-1 text-[14px] font-semibold ${
              isCheapTrap ? "text-[var(--fin-risk-ink)]" : "text-[var(--ink)]"
            }`}
          >
            {isCheapTrap
              ? "Cheap Trap Detected"
              : stats.looksCheapAdjusted
                ? "Attractive after adjustment"
                : "Priced above peer median"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Raw: {stats.looksCheapRaw ? "Below median" : "Above median"}
          </p>
        </div>
      </div>

      {/* Comparable table */}
      <div className="overflow-x-auto rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3">
        <table className="w-full min-w-[520px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-[var(--line)] text-left font-mono text-[11px] text-[var(--muted)]">
              <th className="py-1.5 pr-2">Peer</th>
              <th className="px-2 py-1.5 text-right">{metricLabel}</th>
              <th className="px-2 py-1.5 text-right">Exp. Growth</th>
              <th className="px-2 py-1.5 text-right">
                <Abbrev term="ROIC" />
              </th>
              <th className="px-2 py-1.5 text-right">
                <Abbrev term="WACC" />
              </th>
              <th className="pl-2 py-1.5 text-right">
                {adjustFundamentals ? adjLabel : "Companion Note"}
              </th>
            </tr>
          </thead>
          <tbody>
            {props.peers.map((peer) => {
              const selected = peer.ticker === targetTicker;
              const rawVal = metric === "pe" ? peer.pe_ratio : peer.ev_ebitda;
              const shownGrowth = selected ? growthOverride : peer.expected_growth_pct;
              const shownWacc = selected ? waccOverride : peer.wacc_pct;
              return (
                <tr
                  key={peer.ticker}
                  onClick={() => {
                    if (!interactive) return;
                    const prev = targetTicker;
                    setTargetTicker(peer.ticker);
                    setGrowthOverride(peer.expected_growth_pct);
                    setWaccOverride(peer.wacc_pct);
                    emitChange(
                      "target_ticker",
                      prev,
                      peer.ticker,
                      metric,
                      peer.ticker,
                      peer.expected_growth_pct,
                      peer.wacc_pct,
                    );
                  }}
                  className={`cursor-pointer border-b border-[var(--rule)]/70 transition ${
                    selected ? "bg-[var(--pane)] font-semibold" : "hover:bg-[var(--pane)]/60"
                  }`}
                >
                  <td className="py-2 pr-2 text-[var(--ink)]">
                    <span className="font-mono font-semibold">{peer.ticker}</span>{" "}
                    <span className="text-[11.5px] text-[var(--muted)]">{peer.name}</span>
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{rawVal.toFixed(1)}×</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">
                    {formatPercent(shownGrowth, 1)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">
                    {formatPercent(peer.roic_pct, 1)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">
                    {formatPercent(shownWacc, 1)}
                  </td>
                  <td className="pl-2 py-2 text-right font-mono tabular-nums text-[var(--fin-equity-ink)]">
                    {adjustFundamentals
                      ? `${stats.adjustedMap[peer.ticker].toFixed(2)}×`
                      : rawVal < stats.medRaw
                        ? "Below median"
                        : "Above median"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Stress companion inputs on selected target */}
      <div className="grid gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 @md:grid-cols-2">
        <WidgetSlider
          label={`${stats.target.ticker} Expected Growth Assumption`}
          ariaLabel="Target Expected Growth (%)"
          value={growthOverride}
          displayValue={formatPercent(growthOverride, 1)}
          min={0.5}
          max={25}
          step={0.5}
          accentColor="var(--fin-cash)"
          disabled={!interactive}
          helperText="Higher sustainable earnings growth justifies a higher P/E ratio."
          onChange={(next) => {
            const prev = growthOverride;
            setGrowthOverride(next);
            emitChange(
              "target_growth_override_pct",
              prev,
              next,
              metric,
              targetTicker,
              next,
              waccOverride,
            );
          }}
        />
        <WidgetSlider
          label={
            <>
              {stats.target.ticker} Discount Rate (<Abbrev term="WACC" />)
            </>
          }
          ariaLabel="Target WACC (%)"
          value={waccOverride}
          displayValue={formatPercent(waccOverride, 1)}
          min={4.5}
          max={14}
          step={0.2}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          helperText="Higher business risk reduces the multiple investors should pay."
          onChange={(next) => {
            const prev = waccOverride;
            setWaccOverride(next);
            emitChange(
              "target_wacc_override_pct",
              prev,
              next,
              metric,
              targetTicker,
              growthOverride,
              next,
            );
          }}
        />
      </div>

      {/* Consequence callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          isCheapTrap
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            isCheapTrap ? "text-[var(--fin-risk-ink)]" : "text-[var(--fin-debt-ink)]"
          }`}
        >
          {isCheapTrap
            ? `Why ${stats.target.ticker} stops looking cheap once adjusted`
            : `${stats.target.ticker} companion-variable takeaway`}
        </p>
        <p className="mt-1">
          {isCheapTrap
            ? renderTextWithAbbrevs(
                `${stats.target.name} trades at ${stats.targetRaw.toFixed(1)}× ${metricLabel} — below the peer median (${stats.medRaw.toFixed(1)}×). Yet once you account for its companion fundamentals (${formatPercent(growthOverride, 1)} growth, ${formatPercent(stats.target.roic_pct, 1)} ROIC vs. ${formatPercent(waccOverride, 1)} WACC), its adjusted multiple (${stats.targetAdj.toFixed(2)}×) is MORE expensive than peers (${stats.medAdj.toFixed(2)}×).`,
              )
            : renderTextWithAbbrevs(stats.target.story_note)}
        </p>
      </div>
    </WidgetFrame>
  );
}
