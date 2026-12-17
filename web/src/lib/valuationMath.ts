/**
 * Deterministic FCFF valuation, sensitivity tornado, cash-flow waterfall, CAPM, and multiples math.
 * Mirrors core/finance/dcf.py, core/finance/sensitivity.py, core/finance/wacc.py, and core/finance/multiples.py.
 */

export interface FcffModelParams {
  base_revenue: number;
  revenue_growth_yr1_5_pct: number;
  target_operating_margin_pct: number;
  tax_rate_pct: number;
  sales_to_capital_ratio: number;
  wacc_pct: number;
  terminal_growth_pct: number;
  terminal_roic_pct: number;
  excess_cash: number;
  debt: number;
  shares_outstanding: number;
  current_market_price: number;
  projection_years?: number;
}

export interface FcffYearRow {
  year: number;
  revenue: number;
  ebit: number;
  ebit_after_tax: number;
  reinvestment: number;
  fcff: number;
  pv_fcff: number;
}

export type ValuationStatus =
  | "invalid_terminal_growth"
  | "undervalued"
  | "fairly_valued"
  | "overvalued";

export interface FcffModelOutput {
  years: FcffYearRow[];
  pv_explicit_fcff: number;
  terminal_fcff: number;
  terminal_reinvestment_rate_pct: number;
  terminal_value: number | null;
  pv_terminal_value: number | null;
  operating_value: number | null;
  equity_value: number | null;
  value_per_share: number | null;
  terminal_share_pct: number | null;
  gap_to_price_pct: number | null;
  valuation_status: ValuationStatus;
}

export type TornadoDriverKey =
  | "wacc_pct"
  | "target_operating_margin_pct"
  | "revenue_growth_yr1_5_pct"
  | "terminal_growth_pct"
  | "sales_to_capital_ratio"
  | "tax_rate_pct";

export interface TornadoBar {
  driver_key: TornadoDriverKey;
  label: string;
  unit: string;
  base_input: number;
  shock_delta: number;
  low_input: number;
  high_input: number;
  low_value_per_share: number | null;
  high_value_per_share: number | null;
  min_value_per_share: number | null;
  max_value_per_share: number | null;
  swing_dollars: number;
  swing_pct_of_base: number;
}

export interface TornadoAnalysisOutput {
  base_value_per_share: number | null;
  bars: TornadoBar[];
  top_driver_key: TornadoDriverKey;
  top_driver_label: string;
}

export interface CashFlowWaterfallOutput {
  revenue: number;
  ebit: number;
  taxes_on_ebit: number;
  after_tax_ebit: number;
  da_addback: number;
  capex_outflow: number;
  wc_change_outflow: number;
  net_reinvestment: number;
  fcff: number;
  fcff_margin_pct: number;
  reinvestment_rate_pct: number;
}

export const DEFAULT_TORNADO_DRIVERS: ReadonlyArray<{
  key: TornadoDriverKey;
  label: string;
  unit: string;
  defaultDelta: number;
}> = [
  { key: "wacc_pct", label: "Discount Rate (WACC)", unit: "%", defaultDelta: 1.0 },
  {
    key: "target_operating_margin_pct",
    label: "Target Operating Margin",
    unit: "%",
    defaultDelta: 2.0,
  },
  {
    key: "revenue_growth_yr1_5_pct",
    label: "Year 1-5 Revenue Growth",
    unit: "%",
    defaultDelta: 2.0,
  },
  { key: "terminal_growth_pct", label: "Terminal Growth Rate", unit: "%", defaultDelta: 0.5 },
  {
    key: "sales_to_capital_ratio",
    label: "Sales-to-Capital Ratio",
    unit: "x",
    defaultDelta: 0.5,
  },
  { key: "tax_rate_pct", label: "Effective Tax Rate", unit: "%", defaultDelta: 3.0 },
];

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Deterministic 5-year FCFF valuation matching core/finance/sensitivity.py. */
export function computeFcffModel(params: FcffModelParams): FcffModelOutput {
  const nYears = Math.max(1, Math.min(params.projection_years ?? 5, 10));
  if (params.sales_to_capital_ratio <= 0) {
    throw new Error("sales_to_capital_ratio must be positive");
  }
  const rate = params.wacc_pct / 100;
  const tax = params.tax_rate_pct / 100;
  let prevRev = params.base_revenue;
  const years: FcffYearRow[] = [];
  let pvSum = 0;

  for (let yr = 1; yr <= nYears; yr += 1) {
    const rev = prevRev * (1 + params.revenue_growth_yr1_5_pct / 100);
    const ebit = rev * (params.target_operating_margin_pct / 100);
    const ebitAfterTax = ebit > 0 ? ebit * (1 - tax) : ebit;
    const reinvestment = Math.max(0, rev - prevRev) / params.sales_to_capital_ratio;
    const fcff = ebitAfterTax - reinvestment;
    const pvFcff = fcff / (1 + rate) ** yr;
    pvSum += pvFcff;
    years.push({
      year: yr,
      revenue: roundTo(rev, 2),
      ebit: roundTo(ebit, 2),
      ebit_after_tax: roundTo(ebitAfterTax, 2),
      reinvestment: roundTo(reinvestment, 2),
      fcff: roundTo(fcff, 2),
      pv_fcff: roundTo(pvFcff, 2),
    });
    prevRev = rev;
  }

  const termG = params.terminal_growth_pct / 100;
  const roicT = params.terminal_roic_pct / 100;
  const reinvRatio = roicT > 1e-6 ? params.terminal_growth_pct / params.terminal_roic_pct : 0;
  const lastYear = years[years.length - 1];
  const terminalFcff = roundTo(lastYear.ebit_after_tax * (1 + termG) * (1 - reinvRatio), 2);
  const pvExplicit = roundTo(pvSum, 2);

  if (rate <= termG) {
    return {
      years,
      pv_explicit_fcff: pvExplicit,
      terminal_fcff: terminalFcff,
      terminal_reinvestment_rate_pct: roundTo(reinvRatio * 100, 2),
      terminal_value: null,
      pv_terminal_value: null,
      operating_value: null,
      equity_value: null,
      value_per_share: null,
      terminal_share_pct: null,
      gap_to_price_pct: null,
      valuation_status: "invalid_terminal_growth",
    };
  }

  const nextEbitAt = lastYear.ebit_after_tax * (1 + termG);
  const exactTerminalFcff = nextEbitAt * (1 - reinvRatio);
  const tv = exactTerminalFcff / (rate - termG);
  const pvTv = tv / (1 + rate) ** nYears;
  const opVal = pvSum + pvTv;
  const eqVal = opVal + params.excess_cash - params.debt;
  const vps =
    params.shares_outstanding > 0 ? roundTo(eqVal / params.shares_outstanding, 2) : null;
  const termShare = opVal > 0 ? roundTo((pvTv / opVal) * 100, 2) : null;

  let gapPct: number | null = null;
  let status: ValuationStatus = "fairly_valued";
  if (vps !== null && params.current_market_price > 0) {
    gapPct = roundTo(((vps - params.current_market_price) / params.current_market_price) * 100, 2);
    if (gapPct > 5) status = "undervalued";
    else if (gapPct < -5) status = "overvalued";
    else status = "fairly_valued";
  }

  return {
    years,
    pv_explicit_fcff: pvExplicit,
    terminal_fcff: terminalFcff,
    terminal_reinvestment_rate_pct: roundTo(reinvRatio * 100, 2),
    terminal_value: roundTo(tv, 2),
    pv_terminal_value: roundTo(pvTv, 2),
    operating_value: roundTo(opVal, 2),
    equity_value: roundTo(eqVal, 2),
    value_per_share: vps,
    terminal_share_pct: termShare,
    gap_to_price_pct: gapPct,
    valuation_status: status,
  };
}

function clampDriver(key: TornadoDriverKey, value: number, base: FcffModelParams): number {
  if (key === "wacc_pct") {
    const minimum = Math.min(base.wacc_pct, Math.max(2, base.terminal_growth_pct + 0.5));
    return roundTo(Math.max(minimum, Math.min(25, value)), 2);
  }
  if (key === "terminal_growth_pct") {
    const maximum = Math.min(15, Math.max(base.terminal_growth_pct, base.wacc_pct - 0.5));
    return roundTo(Math.max(-2, Math.min(maximum, value)), 2);
  }
  if (key === "sales_to_capital_ratio") {
    return roundTo(Math.max(0.3, Math.min(10, value)), 2);
  }
  if (key === "tax_rate_pct") {
    return roundTo(Math.max(0, Math.min(50, value)), 2);
  }
  if (key === "target_operating_margin_pct") {
    return roundTo(Math.max(-10, Math.min(60, value)), 2);
  }
  return roundTo(Math.max(-10, Math.min(50, value)), 2);
}

/** Rank 6 FCFF drivers by dollar swing in value per share, matching core/finance/sensitivity.py. */
export function computeFcffTornado(
  base: FcffModelParams,
  shockOverrides?: Partial<Record<TornadoDriverKey, number>>,
): TornadoAnalysisOutput {
  const baseOut = computeFcffModel(base);
  const baseVps = baseOut.value_per_share;
  const bars: TornadoBar[] = DEFAULT_TORNADO_DRIVERS.map((driver) => {
    const delta = Math.abs(shockOverrides?.[driver.key] ?? driver.defaultDelta);
    const baseInput = base[driver.key];
    const lowInput = clampDriver(driver.key, baseInput - delta, base);
    const highInput = clampDriver(driver.key, baseInput + delta, base);
    const lowOut = computeFcffModel({ ...base, [driver.key]: lowInput });
    const highOut = computeFcffModel({ ...base, [driver.key]: highInput });
    const lowVps = lowOut.value_per_share;
    const highVps = highOut.value_per_share;

    let minVps: number | null = null;
    let maxVps: number | null = null;
    let swing = 0;
    let swingPct = 0;
    if (lowVps !== null && highVps !== null) {
      minVps = roundTo(Math.min(lowVps, highVps), 2);
      maxVps = roundTo(Math.max(lowVps, highVps), 2);
      swing = roundTo(maxVps - minVps, 2);
      swingPct = baseVps && baseVps > 0 ? roundTo((swing / baseVps) * 100, 2) : 0;
    }
    return {
      driver_key: driver.key,
      label: driver.label,
      unit: driver.unit,
      base_input: roundTo(baseInput, 2),
      shock_delta: roundTo(delta, 2),
      low_input: lowInput,
      high_input: highInput,
      low_value_per_share: lowVps,
      high_value_per_share: highVps,
      min_value_per_share: minVps,
      max_value_per_share: maxVps,
      swing_dollars: swing,
      swing_pct_of_base: swingPct,
    };
  });

  bars.sort((a, b) => {
    if (b.swing_dollars !== a.swing_dollars) return b.swing_dollars - a.swing_dollars;
    return a.driver_key.localeCompare(b.driver_key);
  });
  const top = bars[0];
  return {
    base_value_per_share: baseVps,
    bars,
    top_driver_key: top.driver_key,
    top_driver_label: top.label,
  };
}

/** Deterministic Revenue -> FCFF waterfall matching core/finance/sensitivity.py. */
export function computeCashFlowWaterfall(params: {
  revenue: number;
  operating_margin_pct: number;
  tax_rate_pct: number;
  da_pct_of_revenue: number;
  capex_pct_of_revenue: number;
  wc_change_pct_of_revenue: number;
}): CashFlowWaterfallOutput {
  if (params.revenue <= 0) {
    throw new Error("revenue must be positive");
  }
  const ebit = params.revenue * (params.operating_margin_pct / 100);
  const taxes = ebit > 0 ? ebit * (params.tax_rate_pct / 100) : 0;
  const afterTaxEbit = ebit - taxes;
  const da = params.revenue * (params.da_pct_of_revenue / 100);
  const capex = params.revenue * (params.capex_pct_of_revenue / 100);
  const wcChange = params.revenue * (params.wc_change_pct_of_revenue / 100);
  const netReinvestment = capex - da + wcChange;
  const fcff = afterTaxEbit - netReinvestment;
  const fcffMargin = (fcff / params.revenue) * 100;
  const reinvRate = afterTaxEbit > 1e-6 ? (netReinvestment / afterTaxEbit) * 100 : 0;
  return {
    revenue: roundTo(params.revenue, 2),
    ebit: roundTo(ebit, 2),
    taxes_on_ebit: roundTo(taxes, 2),
    after_tax_ebit: roundTo(afterTaxEbit, 2),
    da_addback: roundTo(da, 2),
    capex_outflow: roundTo(capex, 2),
    wc_change_outflow: roundTo(wcChange, 2),
    net_reinvestment: roundTo(netReinvestment, 2),
    fcff: roundTo(fcff, 2),
    fcff_margin_pct: roundTo(fcffMargin, 2),
    reinvestment_rate_pct: roundTo(reinvRate, 2),
  };
}

/** Deterministic CAPM cost of equity matching core/finance/wacc.py. */
export function computeCostOfEquity(params: {
  risk_free_rate_pct: number;
  beta: number;
  equity_risk_premium_pct: number;
}): { risk_premium_component_pct: number; cost_of_equity_pct: number } {
  const riskComp = roundTo(params.beta * params.equity_risk_premium_pct, 4);
  const ke = roundTo(params.risk_free_rate_pct + params.beta * params.equity_risk_premium_pct, 4);
  return { risk_premium_component_pct: riskComp, cost_of_equity_pct: ke };
}

/** Deterministic fundamental P/E and EV/EBITDA matching core/finance/multiples.py. */
export function computeImpliedMultiples(params: {
  payout_ratio_pct: number;
  cost_of_equity_pct: number;
  stable_growth_pct: number;
  tax_rate_pct: number;
  reinvestment_rate_pct: number;
  depreciation_to_ebitda_pct: number;
  wacc_pct: number;
}): { implied_pe: number | null; implied_ev_to_ebitda: number | null } {
  const ke = params.cost_of_equity_pct / 100;
  const g = params.stable_growth_pct / 100;
  const wacc = params.wacc_pct / 100;
  const impliedPe = ke > g ? roundTo(params.payout_ratio_pct / 100 / (ke - g), 2) : null;
  let impliedEvEbitda: number | null = null;
  if (wacc > g) {
    const t = params.tax_rate_pct / 100;
    const reinv = params.reinvestment_rate_pct / 100;
    const ebitShare = 1 - params.depreciation_to_ebitda_pct / 100;
    const fcffToEbitda = ebitShare * (1 - t) * (1 - reinv);
    impliedEvEbitda = roundTo(fcffToEbitda / (wacc - g), 2);
  }
  return { implied_pe: impliedPe, implied_ev_to_ebitda: impliedEvEbitda };
}
