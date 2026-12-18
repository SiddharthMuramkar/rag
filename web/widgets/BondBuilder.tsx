"use client";

import { useMemo, useState } from "react";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import { WidgetSlider } from "@/components/widgets/WidgetSlider";
import type { BondBuilderEvent, WidgetComponentProps } from "@/generated/widgets";
import { computeBondSnapshot, formatCurrency, formatPercent } from "@/lib/financeMath";

const STATUS_STYLE = {
  premium: {
    label: "Trading at a Premium",
    classes:
      "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
  },
  par: {
    label: "Trading at Par",
    classes:
      "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]",
  },
  discount: {
    label: "Trading at a Discount",
    classes:
      "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
  },
} as const;

export default function BondBuilder({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"BondBuilder">) {
  const [faceValue, setFaceValue] = useState<number>(props.face_value);
  const [couponRatePct, setCouponRatePct] = useState<number>(props.coupon_rate_pct);
  const [maturityYears, setMaturityYears] = useState<number>(props.maturity_years);
  const [yieldPct, setYieldPct] = useState<number>(props.yield_pct);

  const faceMax = Math.max(10000, props.face_value * 2);

  const { snapshot, priced } = useMemo(
    () =>
      computeBondSnapshot({
        face_value: faceValue,
        coupon_rate_pct: couponRatePct,
        maturity_years: maturityYears,
        yield_pct: yieldPct,
      }),
    [couponRatePct, faceValue, maturityYears, yieldPct],
  );

  const emitChange = (
    control: BondBuilderEvent["control"],
    oldValue: number,
    newValue: number,
    nextParams: {
      face_value: number;
      coupon_rate_pct: number;
      maturity_years: number;
      yield_pct: number;
    },
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    const { snapshot: nextSnapshot } = computeBondSnapshot(nextParams);
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: nextSnapshot,
    });
  };

  const handleFaceChange = (nextFace: number) => {
    const prev = faceValue;
    setFaceValue(nextFace);
    emitChange("face_value", prev, nextFace, {
      face_value: nextFace,
      coupon_rate_pct: couponRatePct,
      maturity_years: maturityYears,
      yield_pct: yieldPct,
    });
  };

  const handleCouponChange = (nextCoupon: number) => {
    const prev = couponRatePct;
    setCouponRatePct(nextCoupon);
    emitChange("coupon_rate_pct", prev, nextCoupon, {
      face_value: faceValue,
      coupon_rate_pct: nextCoupon,
      maturity_years: maturityYears,
      yield_pct: yieldPct,
    });
  };

  const handleMaturityChange = (nextMaturity: number) => {
    const prev = maturityYears;
    setMaturityYears(nextMaturity);
    emitChange("maturity_years", prev, nextMaturity, {
      face_value: faceValue,
      coupon_rate_pct: couponRatePct,
      maturity_years: nextMaturity,
      yield_pct: yieldPct,
    });
  };

  const handleYieldChange = (nextYield: number) => {
    const prev = yieldPct;
    setYieldPct(nextYield);
    emitChange("yield_pct", prev, nextYield, {
      face_value: faceValue,
      coupon_rate_pct: couponRatePct,
      maturity_years: maturityYears,
      yield_pct: nextYield,
    });
  };

  const shockDollarChange = snapshot.price_if_yield_up_1pct - snapshot.price;
  const shockPctChange = snapshot.price > 0 ? (shockDollarChange / snapshot.price) * 100 : 0;
  const statusMeta = STATUS_STYLE[snapshot.pricing_status];

  const chartWidth = 640;
  const chartHeight = 210;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const maxCashFlow = Math.max(...priced.schedule.map((row) => row.cash_flow), 1);
  const slotWidth = plotW / Math.max(priced.schedule.length, 1);
  const barWidth = Math.min(28, Math.max(6, slotWidth * 0.6));

  return (
    <WidgetFrame
      widgetName="BondBuilder"
      title={props.title}
      explanation={props.explanation}
      contextBadge={props.issuer_label}
      accentColor="var(--fin-debt)"
      interactive={interactive}
    >
      {/* Headline metrics */}
      <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-4">
        <div className="fin-metric-tile border-[var(--fin-debt-border)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Bond Price Today
            </p>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusMeta.classes}`}
            >
              {snapshot.pricing_status.toUpperCase()}
            </span>
          </div>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {formatCurrency(snapshot.price, props.currency_symbol, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">{statusMeta.label}</p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Price as % of Par
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
            {formatPercent(snapshot.price_as_pct_of_par, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            Face value: {formatCurrency(snapshot.face_value, props.currency_symbol, 0)}
          </p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Annual Coupon Check
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-debt-ink)]">
            {formatCurrency(snapshot.annual_coupon, props.currency_symbol, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            {formatPercent(couponRatePct, 2)} ×{" "}
            {formatCurrency(snapshot.face_value, props.currency_symbol, 0)}
          </p>
        </div>

        <div className="fin-metric-tile p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fin-risk-ink)]">
            If <Abbrev term="YTM" /> Rises +1.0%
          </p>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--fin-risk-ink)]">
            {formatCurrency(snapshot.price_if_yield_up_1pct, props.currency_symbol, 2)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
            {formatCurrency(shockDollarChange, props.currency_symbol, 2)} (
            {shockPctChange.toFixed(1)}%)
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="grid gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 @md:grid-cols-2">
        <WidgetSlider
          label="Face Value (Principal Repaid at Maturity)"
          ariaLabel="Face Value"
          value={faceValue}
          displayValue={formatCurrency(faceValue, props.currency_symbol, 0)}
          min={100}
          max={faceMax}
          step={100}
          accentColor="var(--fin-equity)"
          disabled={!interactive}
          helperText="The fixed principal returned on the final maturity date."
          onChange={handleFaceChange}
        />

        <WidgetSlider
          label="Annual Coupon Rate (Fixed Contractual Interest)"
          ariaLabel="Annual Coupon Rate (%)"
          value={couponRatePct}
          displayValue={formatPercent(couponRatePct, 2)}
          min={0}
          max={15}
          step={0.25}
          accentColor="var(--fin-debt)"
          disabled={!interactive}
          helperText="Fixed by the bond contract — does not change when market rates move."
          onChange={handleCouponChange}
        />

        <WidgetSlider
          label="Years to Maturity"
          ariaLabel="Years to Maturity"
          value={maturityYears}
          displayValue={`${maturityYears} ${maturityYears === 1 ? "year" : "years"}`}
          min={1}
          max={30}
          step={1}
          accentColor="var(--fin-structure)"
          disabled={!interactive}
          helperText="Longer maturities lock in fixed coupons longer, magnifying rate sensitivity."
          onChange={handleMaturityChange}
        />

        <WidgetSlider
          label={
            <>
              Market Yield (<Abbrev term="YTM" />)
            </>
          }
          ariaLabel="Market Yield (YTM %)"
          value={yieldPct}
          displayValue={formatPercent(yieldPct, 2)}
          min={0}
          max={15}
          step={0.25}
          accentColor="var(--fin-risk)"
          disabled={!interactive}
          helperText="What buyers demand today for bonds of similar risk."
          onChange={handleYieldChange}
        />
      </div>

      {/* Cash flow schedule SVG */}
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-mono uppercase tracking-[0.06em] text-[var(--muted)]">
            Promised Bond Cash Flows vs Present Value (<Abbrev term="PV" />)
          </span>
          <div className="flex items-center gap-4 text-[var(--ink-2)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--dim)]" />
              Scheduled payment (coupon + maturity principal)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--fin-debt)]" />
              Discounted <Abbrev term="PV" />
            </span>
          </div>
        </div>

        <svg
          role="img"
          aria-label={`Bond payment schedule over ${maturityYears} years`}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="fin-geometry h-auto w-full"
        >
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH * (1 - frac);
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
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {formatCurrency(maxCashFlow * frac, props.currency_symbol, 0)}
                </text>
              </g>
            );
          })}

          {priced.schedule.map((row, idx) => {
            const centerX = padLeft + slotWidth * idx + slotWidth / 2;
            const x = centerX - barWidth / 2;
            const nominalH = (row.cash_flow / maxCashFlow) * plotH;
            const pvH = (row.present_value / maxCashFlow) * plotH;
            const showLabel =
              priced.schedule.length <= 12 ||
              row.year === 1 ||
              row.year === priced.schedule.length ||
              row.year % 5 === 0;
            return (
              <g key={row.year}>
                <rect
                  x={x}
                  y={padTop + plotH - nominalH}
                  width={barWidth}
                  height={Math.max(1, nominalH)}
                  rx={2.5}
                  fill="var(--dim)"
                  opacity={0.75}
                />
                <rect
                  x={x}
                  y={padTop + plotH - pvH}
                  width={barWidth}
                  height={Math.max(1, pvH)}
                  rx={2.5}
                  fill="var(--fin-debt)"
                />
                {showLabel ? (
                  <text
                    x={centerX}
                    y={chartHeight - 12}
                    textAnchor="middle"
                    fill="var(--ink-2)"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    Y{row.year}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Consequence of confusing coupon vs yield / rate shock */}
      <div className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3.5 text-[13px] leading-[1.55] text-[var(--ink)]">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-risk-ink)]">
          Consequence when market rates move
        </p>
        <p className="mt-1">
          {renderTextWithAbbrevs(
            `This bond's coupon (${formatPercent(couponRatePct, 2)}) stays fixed, so when market YTM moves to ${formatPercent(yieldPct, 2)}, price adjusts to ${formatCurrency(snapshot.price, props.currency_symbol, 2)} (${snapshot.pricing_status}). If rates jump another +1.00% tomorrow, a holder selling before maturity loses ${formatCurrency(Math.abs(shockDollarChange), props.currency_symbol, 2)} (${Math.abs(shockPctChange).toFixed(1)}%).`,
          )}
        </p>
      </div>
    </WidgetFrame>
  );
}
