// Pure finance formulas behind the ValuationCalculator widget (contract section 8).
//
// Conventions:
// - Inputs keyed exactly as contract section 8 (percent inputs are whole numbers, e.g. 4 = 4%).
// - Percent inputs are divided by 100 inside the formula. Percent outputs are returned as whole numbers.
// - Any non-finite result (NaN, Infinity) is returned as null: "not computable for these inputs".
// - No network, no React, no A2UI. Safe to call on every keystroke.

import type { CalculatorPreset } from "@/lib/a2ui/schemas";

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
