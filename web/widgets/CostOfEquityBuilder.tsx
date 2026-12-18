"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type {
  CapmInputGuide,
  CostOfEquityBuilderEvent,
  WidgetComponentProps,
} from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";
import { computeCostOfEquity } from "@/lib/valuationMath";

export default function CostOfEquityBuilder({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"CostOfEquityBuilder">) {
  const [rfPct, setRfPct] = useState<number>(props.risk_free_rate_pct);
  const [beta, setBeta] = useState<number>(props.beta);
  const [erpPct, setErpPct] = useState<number>(props.equity_risk_premium_pct);
  const [activeGuideControl, setActiveGuideControl] = useState<CapmInputGuide["control"]>(
    props.guides[0]?.control ?? "risk_free_rate_pct",
  );

  const calc = useMemo(
    () =>
      computeCostOfEquity({
        risk_free_rate_pct: rfPct,
        beta,
        equity_risk_premium_pct: erpPct,
      }),
    [beta, erpPct, rfPct],
  );

  const activeGuide =
    props.guides.find((g) => g.control === activeGuideControl) ?? props.guides[0];

  const emitChange = (
    control: CostOfEquityBuilderEvent["control"],
    oldValue: number | string,
    newValue: number | string,
    nextRf: number,
    nextBeta: number,
    nextErp: number,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const nextCalc = computeCostOfEquity({
      risk_free_rate_pct: nextRf,
      beta: nextBeta,
      equity_risk_premium_pct: nextErp,
    });
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: {
        risk_free_rate_pct: nextRf,
        beta: nextBeta,
        equity_risk_premium_pct: nextErp,
        risk_premium_component_pct: nextCalc.risk_premium_component_pct,
        cost_of_equity_pct: nextCalc.cost_of_equity_pct,
      },
    });
  };

  const rfShare = calc.cost_of_equity_pct > 0 ? (rfPct / calc.cost_of_equity_pct) * 100 : 0;
  const spreadShare = Math.max(0, 100 - rfShare);

  return (
    <WidgetFrame
      widgetName="CostOfEquityBuilder"
      title={props.title}
      explanation={props.explanation}
      contextBadge={props.company_label}
      accentColor="var(--fin-equity)"
      interactive={interactive}
    >
      {/* Formula + KPI strip */}
      <div className="grid gap-2.5 @sm:grid-cols-3">
        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Base Return (<Abbrev term="Rf" />)
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {formatPercent(rfPct, 2)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-risk-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-risk-ink)]">
            Risk Spread (β × <Abbrev term="ERP" />)
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-risk-ink)]">
            +{formatPercent(calc.risk_premium_component_pct, 2)}
          </p>
        </div>
        <div className="fin-metric-tile border-[var(--fin-equity-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-equity-ink)]">
            Cost of Equity (<Abbrev term="Ke" />)
          </p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
            {formatPercent(calc.cost_of_equity_pct, 2)}
          </p>
        </div>
      </div>

      {/* Visual stacked bar */}
      <div className="space-y-1.5 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5">
        <p className="font-mono text-[12px] text-[var(--ink)]">
          <Abbrev term="Ke" /> = {formatPercent(rfPct, 2)} + ({beta.toFixed(2)} ×{" "}
          {formatPercent(erpPct, 2)}) = <strong>{formatPercent(calc.cost_of_equity_pct, 2)}</strong>
        </p>
        <div
          role="img"
          aria-label={`Cost of equity buildup: ${formatPercent(rfPct, 2)} risk-free plus ${formatPercent(calc.risk_premium_component_pct, 2)} risk spread`}
          className="flex h-6 w-full overflow-hidden rounded-[8px] border border-[var(--rule)]"
        >
          <div
            style={{ width: `${rfShare}%` }}
            className="flex items-center justify-center bg-[var(--fin-debt)] px-1 font-mono text-[10.5px] font-semibold text-white"
          >
            {rfShare >= 22 ? `Rf ${formatPercent(rfPct, 1)}` : null}
          </div>
          <div
            style={{ width: `${spreadShare}%` }}
            className="flex items-center justify-center bg-[var(--fin-equity)] px-1 font-mono text-[10.5px] font-semibold text-white"
          >
            {spreadShare >= 22 ? `β×ERP +${formatPercent(calc.risk_premium_component_pct, 1)}` : null}
          </div>
        </div>
      </div>

      {/* Controls with inline "Where does this come from?" buttons */}
      <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4">
        <div className="space-y-1">
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={!interactive}
              onClick={() => {
                const prev = activeGuideControl;
                setActiveGuideControl("risk_free_rate_pct");
                emitChange("inspect_guide", prev, "risk_free_rate_pct", rfPct, beta, erpPct);
              }}
              className="font-mono text-[11px] text-[var(--fin-equity-ink)] underline underline-offset-2 disabled:opacity-50"
            >
              Where does Rf come from?
            </button>
          </div>
          <WidgetSlider
            label={
              <>
                Risk-Free Rate (<Abbrev term="Rf" />)
              </>
            }
            ariaLabel="Risk-Free Rate (%)"
            value={rfPct}
            displayValue={formatPercent(rfPct, 2)}
            min={0}
            max={12}
            step={0.25}
            accentColor="var(--fin-debt)"
            disabled={!interactive}
            onChange={(next) => {
              const prev = rfPct;
              setRfPct(next);
              emitChange("risk_free_rate_pct", prev, next, next, beta, erpPct);
            }}
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={!interactive}
              onClick={() => {
                const prev = activeGuideControl;
                setActiveGuideControl("beta");
                emitChange("inspect_guide", prev, "beta", rfPct, beta, erpPct);
              }}
              className="font-mono text-[11px] text-[var(--fin-equity-ink)] underline underline-offset-2 disabled:opacity-50"
            >
              Where does Beta come from?
            </button>
          </div>
          <WidgetSlider
            label="Levered Bottom-Up Beta (β)"
            ariaLabel="Company Beta"
            value={beta}
            displayValue={beta.toFixed(2)}
            min={0.2}
            max={2.5}
            step={0.05}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            onChange={(next) => {
              const prev = beta;
              setBeta(next);
              emitChange("beta", prev, next, rfPct, next, erpPct);
            }}
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={!interactive}
              onClick={() => {
                const prev = activeGuideControl;
                setActiveGuideControl("equity_risk_premium_pct");
                emitChange("inspect_guide", prev, "equity_risk_premium_pct", rfPct, beta, erpPct);
              }}
              className="font-mono text-[11px] text-[var(--fin-equity-ink)] underline underline-offset-2 disabled:opacity-50"
            >
              Where does ERP come from?
            </button>
          </div>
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
            onChange={(next) => {
              const prev = erpPct;
              setErpPct(next);
              emitChange("equity_risk_premium_pct", prev, next, rfPct, beta, next);
            }}
          />
        </div>
      </div>

      {/* Active input provenance + consequence card */}
      {activeGuide ? (
        <div className="rounded-[12px] border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-equity-ink)]">
            Input source · {renderTextWithAbbrevs(activeGuide.label)}
          </p>
          <p className="mt-1">{renderTextWithAbbrevs(activeGuide.where_it_comes_from)}</p>
          <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">
            <strong>What goes wrong if you guess it:</strong>{" "}
            {renderTextWithAbbrevs(activeGuide.common_mistake)}
          </p>
        </div>
      ) : null}
    </WidgetFrame>
  );
}
