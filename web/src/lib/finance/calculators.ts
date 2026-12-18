// Pure finance formulas behind the ValuationCalculator widget (contract section 8), and the
// numbers behind the three chart widgets.
//
// Conventions:
// - Inputs keyed exactly as contract section 8 (percent inputs are whole numbers, e.g. 4 = 4%).
// - Percent inputs are divided by 100 inside the formula. Percent outputs are returned as whole numbers.
// - Any non-finite result (NaN, Infinity) is returned as null: "not computable for these inputs".
// - No network, no React, no A2UI. Safe to call on every keystroke.

export type CalculatorPreset =
  | "wacc"
  | "capm_beta"
  | "dcf_tv"
  | "npv_irr"
  | "debt_tradeoff"
  | "tvm_pv_fv"
  | "bond_valuation"
  | "fcff_reinvestment"
  | "custom";

export type BridgeStepKind = "start" | "add" | "subtract" | "subtotal" | "total";

export type CalculatorInputs = Record<string, number>;
export type FormulaResults = Record<string, number | null>;

const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

const finiteOrNull = (value: number): number | null =>
  Number.isFinite(value) ? value : null;

/** Turn the widget's input list (key + value) into the flat record the formulas read. */
export function inputsToRecord(
  inputs: ReadonlyArray<{ key: string; value: number }>,
): CalculatorInputs {
  const record: CalculatorInputs = {};
  for (const input of inputs) record[input.key] = input.value;
  return record;
}

// ---------------------------------------------------------------------------
// WACC: cost of equity, after-tax cost of debt, weighted average cost of capital
// ---------------------------------------------------------------------------

export function evaluateWacc(i: CalculatorInputs): FormulaResults {
  const ke = i.riskFreeRate + i.beta * i.equityRiskPremium;
  const kdAfterTax = i.preTaxCostOfDebt * (1 - i.taxRate / 100);
  const debtWeight = i.debtRatio / 100;
  const wacc = (1 - debtWeight) * ke + debtWeight * kdAfterTax;
  return {
    costOfEquity: finiteOrNull(ke),
    afterTaxCostOfDebt: finiteOrNull(kdAfterTax),
    wacc: finiteOrNull(wacc),
  };
}

// ---------------------------------------------------------------------------
// CAPM with beta relevered for leverage (Hamada): bL = bU * (1 + (1 - t) * D/E)
// ---------------------------------------------------------------------------

export function evaluateCapmBeta(i: CalculatorInputs): FormulaResults {
  const debtToEquity = i.debtToEquity / 100;
  const leveredBeta =
    i.unleveredBeta * (1 + (1 - i.taxRate / 100) * debtToEquity);
  const capmCostOfEquity = i.riskFreeRate + leveredBeta * i.equityRiskPremium;
  return {
    leveredBeta: finiteOrNull(leveredBeta),
    capmCostOfEquity: finiteOrNull(capmCostOfEquity),
  };
}

// ---------------------------------------------------------------------------
// Gordon growth terminal value and its present value
// ---------------------------------------------------------------------------

export function evaluateDcfTerminalValue(i: CalculatorInputs): FormulaResults {
  const growth = i.terminalGrowth / 100;
  const wacc = i.wacc / 100;
  // Gordon growth needs wacc > g. Otherwise the terminal value is undefined.
  if (!(wacc > growth)) {
    return { terminalValue: null, pvTerminalValue: null };
  }
  const terminalValue = (i.finalYearFcf * (1 + growth)) / (wacc - growth);
  const pvTerminalValue =
    terminalValue / Math.pow(1 + wacc, i.yearsToTerminal);
  return {
    terminalValue: finiteOrNull(terminalValue),
    pvTerminalValue: finiteOrNull(pvTerminalValue),
  };
}

// ---------------------------------------------------------------------------
// NPV and IRR of an annuity project: NPV = -I + CF * annuityFactor(r, n)
// ---------------------------------------------------------------------------

/** Present value of 1 per year for n years at rate r (decimal). r = 0 gives n. */
export function annuityFactor(rate: number, years: number): number {
  if (Math.abs(rate) < 1e-12) return years;
  return (1 - Math.pow(1 + rate, -years)) / rate;
}

export function npvAtRate(
  initialInvestment: number,
  annualCashFlow: number,
  projectLife: number,
  rate: number,
): number {
  return -initialInvestment + annualCashFlow * annuityFactor(rate, projectLife);
}

const IRR_LOWER = -0.99;
const IRR_UPPER = 10;

/**
 * IRR as a percent, found by bisection on [-0.99, 10] (decimal rates).
 * Returns null when NPV has no sign change on that bracket (no IRR in range), and when the
 * project is indeterminate: no outlay with no cash flow, or zero years.
 */
export function irrPercent(
  initialInvestment: number,
  annualCashFlow: number,
  projectLife: number,
): number | null {
  if ((initialInvestment === 0 && annualCashFlow === 0) || projectLife === 0) return null;

  const npvOf = (rate: number) =>
    npvAtRate(initialInvestment, annualCashFlow, projectLife, rate);

  let lo = IRR_LOWER;
  let hi = IRR_UPPER;
  let fLo = npvOf(lo);
  let fHi = npvOf(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) return null;
  if (fLo === 0) return lo * 100;
  if (fHi === 0) return hi * 100;
  if (fLo * fHi > 0) return null;

  for (let step = 0; step < 200 && hi - lo > 1e-12; step++) {
    const mid = (lo + hi) / 2;
    const fMid = npvOf(mid);
    if (!Number.isFinite(fMid)) return null;
    if (fMid === 0) return mid * 100;
    if (fMid * fLo > 0) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
      fHi = fMid;
    }
  }
  return ((lo + hi) / 2) * 100;
}

export function evaluateNpvIrr(i: CalculatorInputs): FormulaResults {
  const rate = i.discountRate / 100;
  const npv = npvAtRate(i.initialInvestment, i.annualCashFlow, i.projectLife, rate);
  const irr = irrPercent(i.initialInvestment, i.annualCashFlow, i.projectLife);
  return {
    npv: finiteOrNull(npv),
    irr: irr === null ? null : finiteOrNull(irr),
  };
}

// ---------------------------------------------------------------------------
// Debt tax shield (Modigliani-Miller with taxes): VL = Vu + t * D
// ---------------------------------------------------------------------------

export function evaluateDebtTradeoff(i: CalculatorInputs): FormulaResults {
  const taxRate = i.taxRate / 100;
  const costOfDebt = i.costOfDebt / 100;
  const annualTaxShield = taxRate * costOfDebt * i.debtAmount;
  const leveredFirmValue = i.unleveredFirmValue + taxRate * i.debtAmount;
  const debtToValue =
    leveredFirmValue === 0 ? null : (i.debtAmount / leveredFirmValue) * 100;
  return {
    annualTaxShield: finiteOrNull(annualTaxShield),
    leveredFirmValue: finiteOrNull(leveredFirmValue),
    debtToValue: debtToValue === null ? null : finiteOrNull(debtToValue),
  };
}

// ---------------------------------------------------------------------------
// Time value of money: one cash flow moved in time, a level annuity, a growing perpetuity
// ---------------------------------------------------------------------------

export function evaluateTvmPvFv(i: CalculatorInputs): FormulaResults {
  const rate = i.discountRate / 100;
  const growth = i.growthRate / 100;
  const compound = Math.pow(1 + rate, i.years);
  return {
    presentValue: finiteOrNull(i.cashFlow / compound),
    futureValue: finiteOrNull(i.cashFlow * compound),
    annuityPv: finiteOrNull(i.cashFlow * annuityFactor(rate, i.years)),
    // A growing perpetuity needs r > g. Otherwise its value is undefined.
    perpetuityPv: rate > growth ? finiteOrNull(i.cashFlow / (rate - growth)) : null,
  };
}

// ---------------------------------------------------------------------------
// Bond price: P = C * annuityFactor(y, n) + F / (1 + y)^n, C = coupon rate * F
// ---------------------------------------------------------------------------

export function evaluateBondValuation(i: CalculatorInputs): FormulaResults {
  const coupon = (i.faceValue * i.couponRate) / 100;
  const rate = i.yieldToMaturity / 100;
  const price =
    coupon * annuityFactor(rate, i.yearsToMaturity) +
    i.faceValue / Math.pow(1 + rate, i.yearsToMaturity);
  return {
    annualCoupon: finiteOrNull(coupon),
    bondPrice: finiteOrNull(price),
    // The current yield needs a positive price.
    currentYield: price > 0 ? finiteOrNull((coupon / price) * 100) : null,
  };
}

// ---------------------------------------------------------------------------
// FCFF and fundamental growth: FCFF = EBIT(1 - t) - reinvestment, g = reinvestment rate * ROC
// ---------------------------------------------------------------------------

export function evaluateFcffReinvestment(i: CalculatorInputs): FormulaResults {
  const nopat = i.ebit * (1 - i.taxRate / 100);
  const reinvestment = (nopat * i.reinvestmentRate) / 100;
  return {
    nopat: finiteOrNull(nopat),
    reinvestment: finiteOrNull(reinvestment),
    fcff: finiteOrNull(nopat - reinvestment),
    expectedGrowth: finiteOrNull((i.reinvestmentRate / 100) * i.returnOnCapital),
  };
}

// ---------------------------------------------------------------------------
// Custom grammar: sum:a,b | product:a,b | ratio:a,b (a/b) | difference:a,b (a-b)
// Keys name input keys. Anything else (bad op, missing key, wrong arity, non-finite,
// division by zero) returns null.
// ---------------------------------------------------------------------------

export function evaluateCustomFormula(
  formulaKey: string,
  inputs: CalculatorInputs,
): number | null {
  const separator = formulaKey.indexOf(":");
  if (separator < 0) return null;
  const operation = formulaKey.slice(0, separator).trim();
  const keys = formulaKey
    .slice(separator + 1)
    .split(",")
    .map((key) => key.trim());
  if (keys.length === 0 || keys.some((key) => key === "")) return null;

  const values: number[] = [];
  for (const key of keys) {
    if (!hasOwn(inputs, key)) return null;
    const value = inputs[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    values.push(value);
  }

  switch (operation) {
    case "sum":
      return finiteOrNull(values.reduce((acc, value) => acc + value, 0));
    case "product":
      return finiteOrNull(values.reduce((acc, value) => acc * value, 1));
    case "ratio": {
      if (values.length !== 2 || values[1] === 0) return null;
      return finiteOrNull(values[0] / values[1]);
    }
    case "difference":
      if (values.length !== 2) return null;
      return finiteOrNull(values[0] - values[1]);
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

/**
 * All formula results for a named preset, keyed by formulaKey (contract section 8).
 * The "custom" preset has no fixed formulas, so it returns {}. Use evaluateOutput for it.
 */
export function evaluatePreset(
  preset: CalculatorPreset,
  inputs: CalculatorInputs,
): FormulaResults {
  switch (preset) {
    case "wacc":
      return evaluateWacc(inputs);
    case "capm_beta":
      return evaluateCapmBeta(inputs);
    case "dcf_tv":
      return evaluateDcfTerminalValue(inputs);
    case "npv_irr":
      return evaluateNpvIrr(inputs);
    case "debt_tradeoff":
      return evaluateDebtTradeoff(inputs);
    case "tvm_pv_fv":
      return evaluateTvmPvFv(inputs);
    case "bond_valuation":
      return evaluateBondValuation(inputs);
    case "fcff_reinvestment":
      return evaluateFcffReinvestment(inputs);
    case "custom":
      return {};
  }
}

/** One output's value: a formulaKey of a named preset, or a custom grammar string. */
export function evaluateOutput(
  preset: CalculatorPreset,
  formulaKey: string,
  inputs: CalculatorInputs,
): number | null {
  if (preset === "custom") return evaluateCustomFormula(formulaKey, inputs);
  const results = evaluatePreset(preset, inputs);
  return hasOwn(results, formulaKey) ? (results[formulaKey] ?? null) : null;
}

// ---------------------------------------------------------------------------
// Chart helpers: the numbers behind CashFlowTimelineChart, CapitalStructureCurveChart and
// FinancialStatementBridge. Rates are whole percents, like the calculator inputs.
// ---------------------------------------------------------------------------

export type TimelinePeriodInput = {
  year: number;
  label: string;
  cashFlow: number;
  isTerminal?: boolean;
};

export type TimelineBar = {
  year: number;
  label: string;
  isTerminal: boolean;
  /** The cash flow of that year; for the terminal period, the terminal value (null when r <= g). */
  nominal: number | null;
  presentValue: number | null;
};

export type CashFlowTimeline = {
  bars: TimelineBar[];
  /** Present value of the operating cash flows: every period but the terminal one. */
  pvOfCashFlows: number | null;
  /** Present value of the terminal value: 0 without a terminal period, null when it is not computable. */
  pvOfTerminalValue: number | null;
  /** pvOfCashFlows + pvOfTerminalValue: what the cash flows are worth today. */
  totalPresentValue: number | null;
  /** totalPresentValue minus the initial outflow spent at year 0. */
  netPresentValue: number | null;
  /** The terminal value's share of totalPresentValue, in percent (null without a positive total). */
  terminalShare: number | null;
};

/**
 * Discount each period's cash flow at `discountRate`. Only the last period may be the terminal one: its
 * cashFlow is the final-year cash flow, grown at `terminalGrowth` into a Gordon terminal value
 * CF * (1 + g) / (r - g), which needs r > g. The initial outflow is spent at year 0.
 */
export function computeCashFlowTimeline(input: {
  discountRate: number;
  terminalGrowth: number;
  initialOutflow: number;
  periods: ReadonlyArray<TimelinePeriodInput>;
}): CashFlowTimeline {
  const rate = input.discountRate / 100;
  const growth = input.terminalGrowth / 100;
  const last = input.periods.length - 1;
  const bars: TimelineBar[] = [];
  let pvOfCashFlows: number | null = 0;
  let pvOfTerminalValue: number | null = 0;
  for (const [index, period] of input.periods.entries()) {
    const isTerminal = period.isTerminal === true && index === last;
    let nominal: number | null = finiteOrNull(period.cashFlow);
    if (isTerminal) {
      nominal =
        rate > growth
          ? finiteOrNull((period.cashFlow * (1 + growth)) / (rate - growth))
          : null;
    }
    const presentValue =
      nominal === null || !(rate > -1)
        ? null
        : finiteOrNull(nominal / Math.pow(1 + rate, period.year));
    if (isTerminal) {
      pvOfTerminalValue = presentValue;
    } else if (pvOfCashFlows !== null) {
      pvOfCashFlows = presentValue === null ? null : pvOfCashFlows + presentValue;
    }
    bars.push({ year: period.year, label: period.label, isTerminal, nominal, presentValue });
  }
  const total =
    pvOfCashFlows === null || pvOfTerminalValue === null
      ? null
      : finiteOrNull(pvOfCashFlows + pvOfTerminalValue);
  return {
    bars,
    pvOfCashFlows,
    pvOfTerminalValue,
    totalPresentValue: total,
    netPresentValue:
      total === null ? null : finiteOrNull(total - Math.abs(input.initialOutflow)),
    terminalShare:
      total !== null && total > 0 && pvOfTerminalValue !== null
        ? (pvOfTerminalValue / total) * 100
        : null,
  };
}

export type CurvePoint = {
  debtRatio: number;
  wacc: number;
  costOfEquity: number;
  afterTaxCostOfDebt: number;
  firmValue: number;
  creditRating: string;
};

export type CapitalStructureCurve = {
  /** The points in increasing debt-ratio order. */
  points: CurvePoint[];
  /** The point with the lowest WACC; on a tie, the lower debt ratio. */
  optimal: CurvePoint | null;
  /** The curve read at the current debt ratio. */
  current: CurvePoint | null;
  /** The curve read at the selected debt ratio (the current one when none is selected). */
  selected: CurvePoint | null;
  /** selected minus current: WACC in percentage points, firm value in its unit. */
  waccChange: number | null;
  firmValueChange: number | null;
  ratingChanged: boolean;
  debtDomain: [number, number];
  /** Spans the WACC, the cost of equity and the after-tax cost of debt. */
  rateDomain: [number, number];
  /** From 0 to the highest firm value. */
  valueDomain: [number, number];
};

/**
 * The curve at `debtRatio`: rates and value interpolated linearly between the two points around it, and the
 * rating of the lower one (a rating holds until the next listed ratio). Outside the points, the nearest end.
 */
export function readCurveAt(
  points: ReadonlyArray<CurvePoint>,
  debtRatio: number,
): CurvePoint | null {
  if (points.length === 0 || !Number.isFinite(debtRatio)) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (debtRatio <= first.debtRatio) return { ...first };
  if (debtRatio >= last.debtRatio) return { ...last };
  let lower = first;
  let upper = last;
  for (let index = 0; index < points.length - 1; index++) {
    if (points[index].debtRatio <= debtRatio && debtRatio < points[index + 1].debtRatio) {
      lower = points[index];
      upper = points[index + 1];
      break;
    }
  }
  const share = (debtRatio - lower.debtRatio) / (upper.debtRatio - lower.debtRatio);
  const between = (from: number, to: number) => from + (to - from) * share;
  return {
    debtRatio,
    wacc: between(lower.wacc, upper.wacc),
    costOfEquity: between(lower.costOfEquity, upper.costOfEquity),
    afterTaxCostOfDebt: between(lower.afterTaxCostOfDebt, upper.afterTaxCostOfDebt),
    firmValue: between(lower.firmValue, upper.firmValue),
    creditRating: lower.creditRating,
  };
}

export function computeCapitalStructureCurve(input: {
  points: ReadonlyArray<CurvePoint>;
  currentDebtRatio: number;
  selectedDebtRatio?: number;
}): CapitalStructureCurve {
  const points = [...input.points].sort((a, b) => a.debtRatio - b.debtRatio);
  let optimal: CurvePoint | null = null;
  for (const point of points) {
    if (optimal === null || point.wacc < optimal.wacc) optimal = point;
  }
  const current = readCurveAt(points, input.currentDebtRatio);
  const selected = readCurveAt(points, input.selectedDebtRatio ?? input.currentDebtRatio);
  const rates = points.flatMap((point) => [
    point.wacc,
    point.costOfEquity,
    point.afterTaxCostOfDebt,
  ]);
  return {
    points,
    optimal,
    current,
    selected,
    waccChange: current && selected ? selected.wacc - current.wacc : null,
    firmValueChange: current && selected ? selected.firmValue - current.firmValue : null,
    ratingChanged:
      current !== null && selected !== null && current.creditRating !== selected.creditRating,
    debtDomain: points.length
      ? [points[0].debtRatio, points[points.length - 1].debtRatio]
      : [0, 100],
    rateDomain: rates.length ? [Math.min(...rates), Math.max(...rates)] : [0, 0],
    valueDomain: [0, Math.max(0, ...points.map((point) => point.firmValue))],
  };
}

export type BridgeStepInput = {
  id: string;
  label: string;
  amount: number;
  kind: BridgeStepKind;
};

export type BridgeBar = {
  id: string;
  label: string;
  kind: BridgeStepKind;
  /** The signed move of an add or subtract step; the level of the other kinds. */
  value: number;
  /** Where the bar starts and ends on the value axis (a level bar starts at 0). */
  from: number;
  to: number;
  /** The running total after this step. */
  runningTotal: number;
  /** A subtotal or total equals the running total (within the tolerance); the other kinds always do. */
  consistent: boolean;
};

export type StatementBridge = {
  bars: BridgeBar[];
  /** The total step's amount (null without one). */
  total: number | null;
  /** Every subtotal and the total equal the running total, and every amount is finite. */
  consistent: boolean;
  /** The value axis: spans 0 and every bar. */
  domain: [number, number];
};

// A subtotal or total may differ from the running total by rounding: at most 1 unit or 1% of the larger
// (BRIDGE_TOLERANCE_ABS and BRIDGE_TOLERANCE_REL in ragbot/a2ui_composer.py).
export const BRIDGE_TOLERANCE_ABS = 1;
export const BRIDGE_TOLERANCE_REL = 0.01;

/**
 * Walk a bridge: a start step sets the running total, add and subtract steps move it by the size of their
 * amount (a sign is ignored), subtotal and total steps restate it.
 */
export function computeStatementBridge(
  steps: ReadonlyArray<BridgeStepInput>,
): StatementBridge {
  const bars: BridgeBar[] = [];
  let running = 0;
  let total: number | null = null;
  let consistent = true;
  let low = 0;
  let high = 0;
  for (const step of steps) {
    const finite = Number.isFinite(step.amount);
    const amount = finite ? step.amount : 0;
    let value = amount;
    let from = 0;
    let to = amount;
    let ok = finite;
    if (step.kind === "start") {
      running = amount;
    } else if (step.kind === "add" || step.kind === "subtract") {
      value = step.kind === "add" ? Math.abs(amount) : -Math.abs(amount);
      from = running;
      running += value;
      to = running;
    } else {
      const tolerance = Math.max(
        BRIDGE_TOLERANCE_ABS,
        BRIDGE_TOLERANCE_REL * Math.max(Math.abs(amount), Math.abs(running)),
      );
      ok = ok && Math.abs(amount - running) <= tolerance;
      if (step.kind === "total") total = amount;
    }
    consistent = consistent && ok;
    low = Math.min(low, from, to);
    high = Math.max(high, from, to);
    bars.push({
      id: step.id,
      label: step.label,
      kind: step.kind,
      value,
      from,
      to,
      runningTotal: running,
      consistent: ok,
    });
  }
  return { bars, total, consistent, domain: [low, high] };
}

// ---------------------------------------------------------------------------
// 3-Statement Scenario (mirrors ragbot/finance/math_engine.py:compute_statement_scenario)
// ---------------------------------------------------------------------------

export type StatementScenarioInputs = {
  revenue?: number;
  cogs?: number;
  sga?: number;
  depreciation?: number;
  interestExpense?: number;
  taxRate?: number; // decimal, e.g. 0.20
  beginningCash?: number;
  beginningPpe?: number;
  beginningDebt?: number;
  beginningEquity?: number;
  creditSalesUncollected?: number;
  inventoryIncrease?: number;
  upfrontGiftCardsCash?: number;
  capex?: number;
  dividends?: number;
};

export type StatementScenarioResult = {
  revenue: number;
  cogs: number;
  grossProfit: number;
  sga: number;
  depreciation: number;
  operatingIncome: number;
  interestExpense: number;
  taxableIncome: number;
  incomeTaxes: number;
  netIncome: number;
  deltaNcwc: number;
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  changeInCash: number;
  freeCashFlow: number;
  endCash: number;
  accountsReceivable: number;
  inventory: number;
  endPpe: number;
  totalAssets: number;
  deferredRevenue: number;
  longTermDebt: number;
  totalLiabilities: number;
  bookEquity: number;
  totalLiabilitiesAndEquity: number;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Deterministic 3-statement bridge mirroring Python's `compute_statement_scenario`.
 * Keeps `Assets == Liabilities + Equity` exact to 2 decimal places.
 */
export function computeStatementScenario(
  params: StatementScenarioInputs = {},
): StatementScenarioResult {
  const revenue = params.revenue ?? 120;
  const cogs = params.cogs ?? 45;
  const sga = params.sga ?? 40;
  const depreciation = params.depreciation ?? 5;
  const interestExpense = params.interestExpense ?? 2;
  const taxRate = params.taxRate ?? 0.2;
  const beginningCash = params.beginningCash ?? 25;
  const beginningPpe = params.beginningPpe ?? 50;
  const beginningDebt = params.beginningDebt ?? 20;
  const beginningEquity = params.beginningEquity ?? 55;
  const creditSalesUncollected = params.creditSalesUncollected ?? 15;
  const inventoryIncrease = params.inventoryIncrease ?? 5;
  const upfrontGiftCardsCash = params.upfrontGiftCardsCash ?? 8;
  const capex = params.capex ?? 18;
  const dividends = params.dividends ?? 4;

  const grossProfit = revenue - cogs;
  const operatingExpenses = sga + depreciation;
  const operatingIncome = grossProfit - operatingExpenses;
  const taxableIncome = operatingIncome - interestExpense;
  const incomeTaxes = Math.max(0, taxableIncome * taxRate);
  const netIncome = taxableIncome - incomeTaxes;

  const deltaNcwc = creditSalesUncollected + inventoryIncrease - upfrontGiftCardsCash;
  const operatingCashFlow = netIncome + depreciation - deltaNcwc;
  const investingCashFlow = -capex;
  const financingCashFlow = -dividends;
  const changeInCash = operatingCashFlow + investingCashFlow + financingCashFlow;
  const freeCashFlow = operatingCashFlow - capex;

  const endCash = beginningCash + changeInCash;
  const endPpe = beginningPpe + capex - depreciation;
  const totalAssets = endCash + creditSalesUncollected + inventoryIncrease + endPpe;
  const totalLiabilities = upfrontGiftCardsCash + beginningDebt;
  const bookEquity = beginningEquity + netIncome - dividends;
  const totalLiabilitiesAndEquity = totalLiabilities + bookEquity;

  return {
    revenue: round2(revenue),
    cogs: round2(cogs),
    grossProfit: round2(grossProfit),
    sga: round2(sga),
    depreciation: round2(depreciation),
    operatingIncome: round2(operatingIncome),
    interestExpense: round2(interestExpense),
    taxableIncome: round2(taxableIncome),
    incomeTaxes: round2(incomeTaxes),
    netIncome: round2(netIncome),
    deltaNcwc: round2(deltaNcwc),
    operatingCashFlow: round2(operatingCashFlow),
    investingCashFlow: round2(investingCashFlow),
    financingCashFlow: round2(financingCashFlow),
    changeInCash: round2(changeInCash),
    freeCashFlow: round2(freeCashFlow),
    endCash: round2(endCash),
    accountsReceivable: round2(creditSalesUncollected),
    inventory: round2(inventoryIncrease),
    endPpe: round2(endPpe),
    totalAssets: round2(totalAssets),
    deferredRevenue: round2(upfrontGiftCardsCash),
    longTermDebt: round2(beginningDebt),
    totalLiabilities: round2(totalLiabilities),
    bookEquity: round2(bookEquity),
    totalLiabilitiesAndEquity: round2(totalLiabilitiesAndEquity),
  };
}
