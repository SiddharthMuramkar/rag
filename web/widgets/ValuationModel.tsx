"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type {
  ValuationCompanyPreset,
  ValuationModelEvent,
  ValuationModelSnapshot,
  WidgetComponentProps,
} from "@/generated/widgets";
import { formatPercent } from "@/lib/financeMath";
import { computeFcffModel, type FcffModelParams } from "@/lib/valuationMath";

const ROW_EXPLAINERS: Record<string, string> = {
  revenue: "Prior-year revenue grown by your Year 1–5 compound annual revenue growth assumption.",
  ebit: "Revenue multiplied by your operating margin assumption (profit before interest and taxes).",
  after_tax_ebit: "EBIT × (1 − Tax Rate): core after-tax operating cash profit before reinvestment.",
  reinvestment: "Incremental revenue divided by your Sales-to-Capital ratio — growth always costs capital.",
  fcff: "After-Tax EBIT minus Reinvestment: spendable cash available to lenders and shareholders.",
  pv_fcff: "Each year's FCFF discounted back to today at WACC: FCFF ÷ (1 + WACC)^Year.",
};

function fmtMoney(symbol: string, value: number, decimals = 0): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}${symbol}${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export default function ValuationModel({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"ValuationModel">) {
  const [presetId, setPresetId] = useState<string>(props.active_preset_id);
  const [companyName, setCompanyName] = useState<string>(props.company_name);
  const [ticker, setTicker] = useState<string>(props.ticker);
  const [filingSource, setFilingSource] = useState<string>(props.filing_source);
  const [unitLabel, setUnitLabel] = useState<string>(props.unit_label);
  const [shareUnitLabel, setShareUnitLabel] = useState<string>(props.share_unit_label);

  const [baseRevenue, setBaseRevenue] = useState<number>(props.base_revenue);
  const [growthPct, setGrowthPct] = useState<number>(props.revenue_growth_yr1_5_pct);
  const [marginPct, setMarginPct] = useState<number>(props.target_operating_margin_pct);
  const [taxRatePct, setTaxRatePct] = useState<number>(props.tax_rate_pct);
  const [salesToCap, setSalesToCap] = useState<number>(props.sales_to_capital_ratio);
  const [waccPct, setWaccPct] = useState<number>(props.wacc_pct);
  const [termGrowthPct, setTermGrowthPct] = useState<number>(props.terminal_growth_pct);
  const [termRoicPct, setTermRoicPct] = useState<number>(props.terminal_roic_pct);
  const [excessCash, setExcessCash] = useState<number>(props.excess_cash);
  const [debt, setDebt] = useState<number>(props.debt);
  const [shares, setShares] = useState<number>(props.shares_outstanding);
  const [currentPrice, setCurrentPrice] = useState<number>(props.current_market_price);
  const [activeRowKey, setActiveRowKey] = useState<string>("fcff");

  const inputs: FcffModelParams = useMemo(
    () => ({
      base_revenue: baseRevenue,
      revenue_growth_yr1_5_pct: growthPct,
      target_operating_margin_pct: marginPct,
      tax_rate_pct: taxRatePct,
      sales_to_capital_ratio: salesToCap,
      wacc_pct: waccPct,
      terminal_growth_pct: termGrowthPct,
      terminal_roic_pct: termRoicPct,
      excess_cash: excessCash,
      debt,
      shares_outstanding: shares,
      current_market_price: currentPrice,
    }),
    [
      baseRevenue,
      currentPrice,
      debt,
      excessCash,
      growthPct,
      marginPct,
      salesToCap,
      shares,
      taxRatePct,
      termGrowthPct,
      termRoicPct,
      waccPct,
    ],
  );

  const invalidTerminal = waccPct <= termGrowthPct;
  const unsustainableReinvestment = termGrowthPct > termRoicPct;
  const stressedTerminal = invalidTerminal || unsustainableReinvestment;
  const aboveRiskFree = termGrowthPct > props.risk_free_rate_reference_pct;

  const detail = useMemo(() => {
    if (invalidTerminal) return null;
    return computeFcffModel(inputs);
  }, [inputs, invalidTerminal]);

  const toSnapshot = (nextInputs: FcffModelParams): ValuationModelSnapshot => {
    const res = computeFcffModel(nextInputs);
    if (
      res.valuation_status === "invalid_terminal_growth" ||
      res.value_per_share === null ||
      res.operating_value === null ||
      res.equity_value === null ||
      res.pv_terminal_value === null ||
      res.gap_to_price_pct === null ||
      res.terminal_share_pct === null
    ) {
      return {
        valid_model: false,
        pv_explicit_fcff: res.pv_explicit_fcff,
        pv_terminal_value: 0,
        operating_value: 0,
        equity_value: 0,
        value_per_share: 0,
        current_market_price: nextInputs.current_market_price,
        gap_to_price_pct: -100,
        terminal_share_pct: 0,
        valuation_status: "invalid_terminal_growth",
      };
    }
    return {
      valid_model: true,
      pv_explicit_fcff: res.pv_explicit_fcff,
      pv_terminal_value: res.pv_terminal_value,
      operating_value: res.operating_value,
      equity_value: res.equity_value,
      value_per_share: res.value_per_share,
      current_market_price: nextInputs.current_market_price,
      gap_to_price_pct: res.gap_to_price_pct,
      terminal_share_pct: res.terminal_share_pct,
      valuation_status: res.valuation_status,
    };
  };

  const emitChange = (
    control: ValuationModelEvent["control"],
    oldValue: string | number,
    newValue: string | number,
    nextInputs: FcffModelParams,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: toSnapshot(nextInputs),
    });
  };

  const applyPreset = (preset: ValuationCompanyPreset) => {
    const prev = presetId;
    setPresetId(preset.preset_id);
    setCompanyName(preset.company_name);
    setTicker(preset.ticker);
    setFilingSource(preset.filing_source);
    setUnitLabel(preset.unit_label);
    setShareUnitLabel(preset.share_unit_label);
    setBaseRevenue(preset.base_revenue);
    setGrowthPct(preset.revenue_growth_yr1_5_pct);
    setMarginPct(preset.target_operating_margin_pct);
    setTaxRatePct(preset.tax_rate_pct);
    setSalesToCap(preset.sales_to_capital_ratio);
    setWaccPct(preset.wacc_pct);
    setTermGrowthPct(preset.terminal_growth_pct);
    setTermRoicPct(preset.terminal_roic_pct);
    setExcessCash(preset.excess_cash);
    setDebt(preset.debt);
    setShares(preset.shares_outstanding);
    setCurrentPrice(preset.current_market_price);

    emitChange("preset_id", prev, preset.preset_id, {
      base_revenue: preset.base_revenue,
      revenue_growth_yr1_5_pct: preset.revenue_growth_yr1_5_pct,
      target_operating_margin_pct: preset.target_operating_margin_pct,
      tax_rate_pct: preset.tax_rate_pct,
      sales_to_capital_ratio: preset.sales_to_capital_ratio,
      wacc_pct: preset.wacc_pct,
      terminal_growth_pct: preset.terminal_growth_pct,
      terminal_roic_pct: preset.terminal_roic_pct,
      excess_cash: preset.excess_cash,
      debt: preset.debt,
      shares_outstanding: preset.shares_outstanding,
      current_market_price: preset.current_market_price,
    });
  };

  const validDetail = useMemo(
    () =>
      detail &&
      detail.value_per_share !== null &&
      detail.operating_value !== null &&
      detail.equity_value !== null &&
      detail.pv_terminal_value !== null &&
      detail.terminal_share_pct !== null &&
      detail.gap_to_price_pct !== null
        ? {
            ...detail,
            value_per_share: detail.value_per_share,
            operating_value: detail.operating_value,
            equity_value: detail.equity_value,
            pv_terminal_value: detail.pv_terminal_value,
            terminal_share_pct: detail.terminal_share_pct,
            gap_to_price_pct: detail.gap_to_price_pct,
          }
        : null,
    [detail],
  );

  const terminalPreview = useMemo(() => {
    if (!validDetail || validDetail.years.length === 0) return null;
    const lastYear = validDetail.years[validDetail.years.length - 1];
    const termRev = lastYear.revenue * (1 + termGrowthPct / 100);
    const termEbit = termRev * (marginPct / 100);
    const termAfterTax = termEbit > 0 ? termEbit * (1 - taxRatePct / 100) : termEbit;
    const termReinvest = termAfterTax * (validDetail.terminal_reinvestment_rate_pct / 100);
    return {
      revenue: termRev,
      ebit: termEbit,
      afterTaxEbit: termAfterTax,
      reinvestment: termReinvest,
    };
  }, [marginPct, taxRatePct, termGrowthPct, validDetail]);

  const sym = props.currency_symbol;
  const maxCashDebt = Math.max(baseRevenue * 2, excessCash * 1.5, debt * 1.5, 5000);

  return (
    <WidgetFrame
      widgetName="ValuationModel"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${companyName} (${ticker}) · ${filingSource} · ${unitLabel}`}
      accentColor="var(--fin-cash)"
      interactive={interactive}
    >
      {/* Company / Practice Preset Switcher */}
      {props.presets.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Company preset">
          <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Case:
          </span>
          {props.presets.map((preset) => {
            const active = preset.preset_id === presetId;
            return (
              <button
                key={preset.preset_id}
                type="button"
                disabled={!interactive}
                aria-pressed={active}
                onClick={() => applyPreset(preset)}
                className={`rounded-full border px-3 py-1 font-mono text-[11.5px] font-medium transition ${
                  active
                    ? "border-[var(--fin-cash)] bg-[var(--fin-cash)] text-white"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)]"
                } disabled:cursor-not-allowed`}
              >
                {preset.company_name} ({preset.ticker})
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Valuation Verdict Banner */}
      <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile border-[var(--fin-cash-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-cash-ink)]">
            Intrinsic Value ({shareUnitLabel})
          </p>
          <p
            data-testid="valuation-value-per-share"
            className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-[var(--ink)]"
          >
            {validDetail ? fmtMoney(sym, validDetail.value_per_share, 2) : "Undefined"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            vs. benchmark {fmtMoney(sym, currentPrice, 2)}
          </p>
        </div>

        <div
          className={`fin-metric-tile p-3.5 ${
            !validDetail
              ? "border-[var(--fin-risk-border)]"
              : validDetail.valuation_status === "undervalued"
                ? "border-[var(--fin-cash-border)]"
                : validDetail.valuation_status === "overvalued"
                  ? "border-[var(--fin-risk-border)]"
                  : "border-[var(--fin-debt-border)]"
          }`}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Gap to Market / Offer
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {validDetail
              ? `${validDetail.gap_to_price_pct >= 0 ? "+" : ""}${validDetail.gap_to_price_pct.toFixed(1)}%`
              : "Invalid"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] uppercase text-[var(--ink-2)]">
            {validDetail
              ? validDetail.valuation_status === "undervalued"
                ? "Undervalued vs. price"
                : validDetail.valuation_status === "overvalued"
                  ? "Overvalued vs. price"
                  : "Near fair value"
              : "g ≥ WACC breaks model"}
          </p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Operating Value (<Abbrev term="EV" />)
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {validDetail ? fmtMoney(sym, validDetail.operating_value, 0) : "—"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            <Abbrev term="TV" /> share:{" "}
            {validDetail ? formatPercent(validDetail.terminal_share_pct, 1) : "—"}
          </p>
        </div>

        <div className="fin-metric-tile border-[var(--fin-equity-border)] p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-equity-ink)]">
            Equity Value Bridge
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
            {validDetail ? fmtMoney(sym, validDetail.equity_value, 0) : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            + Cash {fmtMoney(sym, excessCash, 0)} − Debt {fmtMoney(sym, debt, 0)}
          </p>
        </div>
      </div>

      {/* Assumption Controls — grouped into Operating Story, Terminal & Risk, Balance Sheet Bridge */}
      <div className="grid gap-4 @lg:grid-cols-3">
        <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-cash-ink)]">
            1. Growth &amp; Operating Story
          </p>
          <WidgetSlider
            label="Revenue Growth (Yrs 1–5)"
            ariaLabel="Revenue Growth Yr 1-5 (%)"
            value={growthPct}
            displayValue={formatPercent(growthPct, 1)}
            min={-5}
            max={35}
            step={0.5}
            accentColor="var(--fin-cash)"
            disabled={!interactive}
            helperText="Annual sales growth (sane mature range: 2%–8%; high growth: 10%–25%)."
            onChange={(next) => {
              const prev = growthPct;
              setGrowthPct(next);
              emitChange("revenue_growth_yr1_5_pct", prev, next, {
                ...inputs,
                revenue_growth_yr1_5_pct: next,
              });
            }}
          />
          <WidgetSlider
            label={
              <>
                Target Operating Margin (<Abbrev term="EBIT" />)
              </>
            }
            ariaLabel="Target Operating Margin (%)"
            value={marginPct}
            displayValue={formatPercent(marginPct, 1)}
            min={0}
            max={50}
            step={0.5}
            accentColor="var(--fin-cash)"
            disabled={!interactive}
            helperText="Pre-tax operating margin from core business."
            onChange={(next) => {
              const prev = marginPct;
              setMarginPct(next);
              emitChange("target_operating_margin_pct", prev, next, {
                ...inputs,
                target_operating_margin_pct: next,
              });
            }}
          />
          <WidgetSlider
            label="Sales-to-Capital Ratio"
            ariaLabel="Sales to Capital Ratio"
            value={salesToCap}
            displayValue={`${salesToCap.toFixed(2)}x`}
            min={0.5}
            max={5.0}
            step={0.1}
            accentColor="var(--fin-structure)"
            disabled={!interactive}
            helperText="Dollars of new sales per $1 reinvested. Lower = more capital-intensive."
            onChange={(next) => {
              const prev = salesToCap;
              setSalesToCap(next);
              emitChange("sales_to_capital_ratio", prev, next, {
                ...inputs,
                sales_to_capital_ratio: next,
              });
            }}
          />
        </div>

        <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-equity-ink)]">
            2. Risk, Tax &amp; Terminal Value
          </p>
          <WidgetSlider
            label={
              <>
                Discount Rate (<Abbrev term="WACC" />)
              </>
            }
            ariaLabel="WACC (%)"
            value={waccPct}
            displayValue={formatPercent(waccPct, 2)}
            min={3.5}
            max={18}
            step={0.1}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            helperText="Blended cost of capital reflecting operating & financial risk."
            onChange={(next) => {
              const prev = waccPct;
              setWaccPct(next);
              emitChange("wacc_pct", prev, next, { ...inputs, wacc_pct: next });
            }}
          />
          <WidgetSlider
            label={
              <>
                Terminal Growth Rate (cap ≤ <Abbrev term="Rf" />{" "}
                {formatPercent(props.risk_free_rate_reference_pct, 2)})
              </>
            }
            ariaLabel="Terminal Growth Rate (%)"
            value={termGrowthPct}
            displayValue={formatPercent(termGrowthPct, 2)}
            min={0}
            max={10}
            step={0.25}
            accentColor={aboveRiskFree || invalidTerminal ? "var(--fin-risk)" : "var(--fin-equity)"}
            disabled={!interactive}
            helperText="Perpetual growth after Year 5; cannot outgrow the economy forever."
            onChange={(next) => {
              const prev = termGrowthPct;
              setTermGrowthPct(next);
              emitChange("terminal_growth_pct", prev, next, {
                ...inputs,
                terminal_growth_pct: next,
              });
            }}
          />
          <WidgetSlider
            label={
              <>
                Terminal <Abbrev term="ROIC" /> &amp; Tax Rate
              </>
            }
            ariaLabel="Terminal ROIC (%)"
            value={termRoicPct}
            displayValue={`ROIC ${formatPercent(termRoicPct, 1)}`}
            min={4}
            max={35}
            step={0.5}
            accentColor="var(--fin-equity)"
            disabled={!interactive}
            helperText="Sets perpetual reinvestment = g ÷ ROIC in Terminal Value."
            onChange={(next) => {
              const prev = termRoicPct;
              setTermRoicPct(next);
              emitChange("terminal_roic_pct", prev, next, {
                ...inputs,
                terminal_roic_pct: next,
              });
            }}
          />
        </div>

        <div className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-debt-ink)]">
            3. Tax &amp; Equity Value Bridge
          </p>
          <WidgetSlider
            label="Effective / Marginal Tax Rate"
            ariaLabel="Tax Rate (%)"
            value={taxRatePct}
            displayValue={formatPercent(taxRatePct, 0)}
            min={0}
            max={45}
            step={1}
            accentColor="var(--fin-debt)"
            disabled={!interactive}
            helperText="Converges toward the marginal corporate statutory tax rate."
            onChange={(next) => {
              const prev = taxRatePct;
              setTaxRatePct(next);
              emitChange("tax_rate_pct", prev, next, { ...inputs, tax_rate_pct: next });
            }}
          />
          <WidgetSlider
            label={`Excess Cash & Securities (${unitLabel})`}
            ariaLabel="Excess Cash"
            value={excessCash}
            displayValue={fmtMoney(sym, excessCash, 0)}
            min={0}
            max={Math.round(maxCashDebt)}
            step={Math.max(10, Math.round(maxCashDebt / 200))}
            accentColor="var(--fin-cash)"
            disabled={!interactive}
            helperText="Added to operating value because non-operating cash belongs to owners."
            onChange={(next) => {
              const prev = excessCash;
              setExcessCash(next);
              emitChange("excess_cash", prev, next, { ...inputs, excess_cash: next });
            }}
          />
          <WidgetSlider
            label={`Market Value of Debt (${unitLabel})`}
            ariaLabel="Market Value of Debt"
            value={debt}
            displayValue={fmtMoney(sym, debt, 0)}
            min={0}
            max={Math.round(maxCashDebt)}
            step={Math.max(10, Math.round(maxCashDebt / 200))}
            accentColor="var(--fin-risk)"
            disabled={!interactive}
            helperText="Subtracted from firm value before dividing by diluted shares."
            onChange={(next) => {
              const prev = debt;
              setDebt(next);
              emitChange("debt", prev, next, { ...inputs, debt: next });
            }}
          />
        </div>
      </div>

      {/* Explicit 5-year + Terminal Year spreadsheet table */}
      {validDetail && terminalPreview ? (
        <div className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
              5-Year <Abbrev term="FCFF" /> Schedule ({unitLabel}) — click any row to inspect formula
            </p>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              Terminal Reinvestment Rate: {formatPercent(validDetail.terminal_reinvestment_rate_pct, 1)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse font-mono text-[12px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--line)] text-left text-[11px] text-[var(--muted)]">
                  <th className="py-1.5 pr-3">Line Item</th>
                  {validDetail.years.map((yr) => (
                    <th key={yr.year} className="px-2 py-1.5 text-right">
                      Yr {yr.year}
                    </th>
                  ))}
                  <th className="pl-3 py-1.5 text-right text-[var(--fin-equity-ink)]">Terminal</th>
                </tr>
              </thead>
              <tbody>
                {[
                  {
                    key: "revenue",
                    label: "Revenue",
                    vals: validDetail.years.map((y) => y.revenue),
                    term: terminalPreview.revenue,
                  },
                  {
                    key: "ebit",
                    label: "Operating Income (EBIT)",
                    vals: validDetail.years.map((y) => y.ebit),
                    term: terminalPreview.ebit,
                  },
                  {
                    key: "after_tax_ebit",
                    label: "After-Tax EBIT",
                    vals: validDetail.years.map((y) => y.ebit_after_tax),
                    term: terminalPreview.afterTaxEbit,
                  },
                  {
                    key: "reinvestment",
                    label: "− Reinvestment",
                    vals: validDetail.years.map((y) => -y.reinvestment),
                    term: -terminalPreview.reinvestment,
                  },
                  {
                    key: "fcff",
                    label: "Free Cash Flow (FCFF)",
                    vals: validDetail.years.map((y) => y.fcff),
                    term: validDetail.terminal_fcff,
                  },
                  {
                    key: "pv_fcff",
                    label: "PV of Cash Flow",
                    vals: validDetail.years.map((y) => y.pv_fcff),
                    term: validDetail.pv_terminal_value,
                  },
                ].map((row) => {
                  const selected = activeRowKey === row.key;
                  return (
                    <tr
                      key={row.key}
                      onClick={() => setActiveRowKey(row.key)}
                      title={ROW_EXPLAINERS[row.key]}
                      className={`cursor-pointer border-b border-[var(--rule)]/70 transition ${
                        selected ? "bg-[var(--pane)] font-semibold" : "hover:bg-[var(--pane)]/60"
                      }`}
                    >
                      <td className="py-1.5 pr-3 font-sans text-[12.5px] text-[var(--ink)]">
                        {renderTextWithAbbrevs(row.label)}
                      </td>
                      {row.vals.map((val, idx) => (
                        <td
                          key={idx}
                          className={`px-2 py-1.5 text-right ${
                            val < 0 ? "text-[var(--fin-risk-ink)]" : "text-[var(--ink)]"
                          }`}
                        >
                          {fmtMoney(sym, val, 0)}
                        </td>
                      ))}
                      <td className="pl-3 py-1.5 text-right text-[var(--fin-equity-ink)]">
                        {fmtMoney(sym, row.term, 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="rounded-[10px] bg-[var(--pane)] px-3 py-2 text-[12px] text-[var(--ink-2)]">
            <strong>Row explanation:</strong> {renderTextWithAbbrevs(ROW_EXPLAINERS[activeRowKey])}
          </p>
        </div>
      ) : null}

      {/* Economic reality & consequence callout */}
      <div
        className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
          stressedTerminal || aboveRiskFree || (validDetail && validDetail.terminal_share_pct > 80)
            ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
            : "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
        }`}
      >
        <p
          className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
            stressedTerminal || aboveRiskFree || (validDetail && validDetail.terminal_share_pct > 80)
              ? "text-[var(--fin-risk-ink)]"
              : "text-[var(--fin-cash-ink)]"
          }`}
        >
          {invalidTerminal
            ? "Terminal growth must be below WACC"
            : unsustainableReinvestment
              ? "Stable growth requires more cash than the business earns"
              : aboveRiskFree
                ? "Economic reality check: Terminal growth exceeds the risk-free rate"
                : validDetail && validDetail.terminal_share_pct > 80
                  ? "Concentration alert: Over 80% of value sits in Terminal Value"
                  : "Valuation bridge summary"}
        </p>
        <p className="mt-1">
          {invalidTerminal
            ? renderTextWithAbbrevs(
                `With terminal growth (${formatPercent(termGrowthPct, 2)}) at or above WACC (${formatPercent(waccPct, 2)}), the Gordon Growth denominator (WACC − g) is zero or negative, making the perpetuity calculation invalid. Lower g below WACC and below Rf.`,
              )
            : unsustainableReinvestment
              ? renderTextWithAbbrevs(
                  `The assumed growth and ROIC require reinvesting ${formatPercent((termGrowthPct / termRoicPct) * 100, 1)} of after-tax operating earnings in perpetuity. Try a lower growth assumption or revisit terminal ROIC.`,
                )
              : aboveRiskFree
                ? renderTextWithAbbrevs(
                    `You set terminal growth to ${formatPercent(termGrowthPct, 2)} — above the currency's risk-free rate (${formatPercent(props.risk_free_rate_reference_pct, 2)}). No single company can outgrow the economy forever; cap stable growth at or below Rf.`,
                  )
                : validDetail
                  ? renderTextWithAbbrevs(
                      `PV of Years 1–5 FCFF (${fmtMoney(sym, validDetail.pv_explicit_fcff, 0)}) + PV of Terminal Value (${fmtMoney(sym, validDetail.pv_terminal_value, 0)}, ${formatPercent(validDetail.terminal_share_pct, 1)} of EV) = Operating Value ${fmtMoney(sym, validDetail.operating_value, 0)}. Adding ${fmtMoney(sym, excessCash, 0)} cash and subtracting ${fmtMoney(sym, debt, 0)} debt yields ${fmtMoney(sym, validDetail.equity_value, 0)} equity, or ${fmtMoney(sym, validDetail.value_per_share, 2)} ${shareUnitLabel}.`,
                    )
                  : null}
        </p>
      </div>
    </WidgetFrame>
  );
}
