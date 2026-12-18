"use client";

import { useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type {
  RatioDrilldownEvent,
  RatioDrilldownProps,
  RatioTraceItem,
  WidgetComponentProps,
} from "@/generated/widgets";

type RatioKey = RatioDrilldownProps["initial_ratio_key"];

function computeRatioVal(item: RatioTraceItem, stressPct: number): number {
  const stressedNum = item.numerator_value * (1 + stressPct / 100);
  const raw = stressedNum / item.denominator_value;
  return Number((item.is_percentage ? raw * 100 : raw).toFixed(2));
}

function isDanger(item: RatioTraceItem, value: number): boolean {
  return item.danger_when_below ? value < item.danger_threshold : value > item.danger_threshold;
}

export default function RatioDrilldown({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"RatioDrilldown">) {
  const initialCompany =
    props.companies.find((c) => c.company_id === props.initial_company_id) ?? props.companies[0];
  const [companyId, setCompanyId] = useState<string>(initialCompany.company_id);
  const [ratioKey, setRatioKey] = useState<RatioKey>(props.initial_ratio_key);
  const [stressPct, setStressPct] = useState<number>(props.initial_stress_pct);

  const company = props.companies.find((c) => c.company_id === companyId) ?? props.companies[0];
  const ratio = company.ratios.find((r) => r.ratio_key === ratioKey) ?? company.ratios[0];

  const baseVal = computeRatioVal(ratio, 0);
  const stressedVal = computeRatioVal(ratio, stressPct);
  const stressedNum = Number((ratio.numerator_value * (1 + stressPct / 100)).toFixed(1));
  const inDanger = isDanger(ratio, stressedVal);

  const emitChange = (
    control: RatioDrilldownEvent["control"],
    oldValue: string | number,
    newValue: string | number,
    nextCompanyId: string,
    nextRatioKey: RatioKey,
    nextStress: number,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const c = props.companies.find((item) => item.company_id === nextCompanyId) ?? props.companies[0];
    const r = c.ratios.find((item) => item.ratio_key === nextRatioKey) ?? c.ratios[0];
    const b = computeRatioVal(r, 0);
    const s = computeRatioVal(r, nextStress);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        company_id: c.company_id,
        ratio_key: r.ratio_key,
        base_value: b,
        stressed_value: s,
        stress_pct: nextStress,
        in_danger_zone: isDanger(r, s),
      },
    });
  };

  return (
    <WidgetFrame
      widgetName="RatioDrilldown"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${company.name} (${company.ticker}) · ${company.filing_label} · ${company.unit_label}`}
      accentColor="var(--fin-structure)"
      interactive={interactive}
    >
      {/* Company tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Company selector">
        {props.companies.map((c) => (
          <button
            key={c.company_id}
            type="button"
            disabled={!interactive}
            aria-pressed={c.company_id === company.company_id}
            onClick={() => {
              const prev = companyId;
              setCompanyId(c.company_id);
              emitChange("company_select", prev, c.company_id, c.company_id, ratioKey, stressPct);
            }}
            className={`rounded-full border px-3 py-1 font-mono text-[11.5px] font-medium transition ${
              c.company_id === company.company_id
                ? "border-[var(--fin-structure)] bg-[var(--fin-structure)] text-white"
                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]"
            } disabled:cursor-not-allowed`}
          >
            {c.name} ({c.ticker})
          </button>
        ))}
      </div>

      {/* Ratio pills */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Financial ratio selector">
        {company.ratios.map((r) => (
          <button
            key={r.ratio_key}
            type="button"
            role="tab"
            aria-selected={r.ratio_key === ratio.ratio_key}
            disabled={!interactive}
            onClick={() => {
              const prev = ratioKey;
              setRatioKey(r.ratio_key);
              emitChange("ratio_select", prev, r.ratio_key, companyId, r.ratio_key, stressPct);
            }}
            className={`rounded-[10px] border px-3 py-1.5 text-[12px] font-medium transition ${
              r.ratio_key === ratio.ratio_key
                ? "border-[var(--fin-equity)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]"
                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]"
            } disabled:cursor-not-allowed`}
          >
            {renderTextWithAbbrevs(r.label)}
          </button>
        ))}
      </div>

      {/* Formula trace back to exact statement lines */}
      <div className="grid gap-3 @md:grid-cols-[1fr_auto_1fr_auto_1fr] items-center rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
        <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--fin-equity-ink)]">
            Numerator · {ratio.numerator_statement}
          </p>
          <p className="mt-0.5 text-[12.5px] font-semibold text-[var(--ink)]">
            {renderTextWithAbbrevs(ratio.numerator_label)}
          </p>
          <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-[var(--ink)]">
            ${stressedNum.toLocaleString("en-US", { maximumFractionDigits: 1 })}
          </p>
        </div>

        <span className="text-center font-mono text-[20px] font-semibold text-[var(--muted)]">÷</span>

        <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3">
          <p className="font-mono text-[10.5px] uppercase text-[var(--fin-debt-ink)]">
            Denominator · {ratio.denominator_statement}
          </p>
          <p className="mt-0.5 text-[12.5px] font-semibold text-[var(--ink)]">
            {renderTextWithAbbrevs(ratio.denominator_label)}
          </p>
          <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-[var(--ink)]">
            ${ratio.denominator_value.toLocaleString("en-US", { maximumFractionDigits: 1 })}
          </p>
        </div>

        <span className="text-center font-mono text-[20px] font-semibold text-[var(--muted)]">=</span>

        <div
          className={`rounded-[12px] border p-3 ${
            inDanger
              ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
              : "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
          }`}
        >
          <p className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
            {stressPct === 0 ? "Reported Ratio" : "Stressed Ratio"}
          </p>
          <p
            className={`mt-1 font-mono text-[22px] font-semibold tabular-nums ${
              inDanger ? "text-[var(--fin-risk-ink)]" : "text-[var(--fin-cash-ink)]"
            }`}
          >
            {stressedVal.toFixed(2)}
            {ratio.unit_suffix}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
            Reported: {baseVal.toFixed(2)}
            {ratio.unit_suffix}
          </p>
        </div>
      </div>

      {/* Stress-test slider */}
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <WidgetSlider
          label={`Stress-Test Numerator (${ratio.numerator_label})`}
          ariaLabel="Numerator Stress (%)"
          value={stressPct}
          displayValue={`${stressPct >= 0 ? "+" : ""}${stressPct.toFixed(0)}%`}
          min={-60}
          max={40}
          step={5}
          accentColor={inDanger ? "var(--fin-risk)" : "var(--fin-structure)"}
          disabled={!interactive}
          helperText="Drag left to simulate an earnings or asset downturn and watch the ratio cross risk thresholds."
          onChange={(next) => {
            const prev = stressPct;
            setStressPct(next);
            emitChange("numerator_stress_pct", prev, next, companyId, ratioKey, next);
          }}
        />
      </div>

      {/* Interpretation + danger callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          inDanger
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            inDanger ? "text-[var(--fin-risk-ink)]" : "text-[var(--fin-debt-ink)]"
          }`}
        >
          {inDanger ? "Threshold breached" : "What this ratio answers"}
        </p>
        <p className="mt-1">
          {renderTextWithAbbrevs(inDanger ? ratio.danger_message : ratio.what_it_answers)}
        </p>
      </div>
    </WidgetFrame>
  );
}
