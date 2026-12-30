// Deterministic Class 1 accounting and basic finance formulas.
// Mirrored 1:1 with core/finance/basics.py (rates and ratios are decimal shares, e.g. 0.25 for 25%).

const EPS = 1e-12;

export type CapitalStructureWeights = {
  debtWeight: number;
  equityWeight: number;
};

function finiteOrThrow(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`);
  }
  return value;
}

function withinReach(answer: number): number {
  if (!Number.isFinite(answer)) {
    throw new RangeError("the answer is too big to write down");
  }
  return answer;
}

function safeRatio(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < EPS) {
    return null;
  }
  const out = num / den;
  return Number.isFinite(out) ? out : null;
}

/** Total assets implied by liabilities plus equity. */
export function accountingIdentity(input: { liabilities: number; equity: number }): number {
  return withinReach(finiteOrThrow(input.liabilities, "liabilities") + finiteOrThrow(input.equity, "equity"));
}

/** Ending book equity after net income, shareholder payouts, and new stock issuance. */
export function equityRollforward(input: {
  beginningEquity: number;
  netIncome: number;
  dividends?: number;
  buybacks?: number;
  newStock?: number;
}): number {
  return withinReach(
    finiteOrThrow(input.beginningEquity, "beginningEquity") +
      finiteOrThrow(input.netIncome, "netIncome") -
      finiteOrThrow(input.dividends ?? 0, "dividends") -
      finiteOrThrow(input.buybacks ?? 0, "buybacks") +
      finiteOrThrow(input.newStock ?? 0, "newStock"),
  );
}

/** Annual straight-line depreciation expense, or null when useful life is not positive. */
export function straightLineDepreciation(input: {
  assetCost: number;
  salvageValue?: number;
  usefulLifeYears: number;
}): number | null {
  const cost = finiteOrThrow(input.assetCost, "assetCost");
  const salvage = finiteOrThrow(input.salvageValue ?? 0, "salvageValue");
  const life = finiteOrThrow(input.usefulLifeYears, "usefulLifeYears");
  if (life <= 0) {
    return null;
  }
  return safeRatio(cost - salvage, life);
}

/** Operating income (EBIT) before interest and taxes. */
export function operatingIncomeEbit(input: {
  revenue: number;
  cogs: number;
  operatingExpenses: number;
}): number {
  return withinReach(
    finiteOrThrow(input.revenue, "revenue") -
      finiteOrThrow(input.cogs, "cogs") -
      finiteOrThrow(input.operatingExpenses, "operatingExpenses"),
  );
}

/** Gross margin as a decimal share of revenue, or null when revenue is zero. */
export function grossMargin(input: { revenue: number; cogs: number }): number | null {
  const rev = finiteOrThrow(input.revenue, "revenue");
  return safeRatio(rev - finiteOrThrow(input.cogs, "cogs"), rev);
}

/** Acquisition goodwill floored at zero when purchase price does not exceed fair net assets. */
export function goodwillValue(input: { purchasePrice: number; fairValueNetAssets: number }): number {
  return Math.max(
    0,
    withinReach(
      finiteOrThrow(input.purchasePrice, "purchasePrice") -
        finiteOrThrow(input.fairValueNetAssets, "fairValueNetAssets"),
    ),
  );
}

/** Net change in cash across operating, investing, and financing activities. */
export function cashFlowIdentity(input: { cfo: number; cfi: number; cff: number }): number {
  return withinReach(
    finiteOrThrow(input.cfo, "cfo") + finiteOrThrow(input.cfi, "cfi") + finiteOrThrow(input.cff, "cff"),
  );
}

/** Operating current assets minus operating current liabilities (excluding cash and debt). */
export function nonCashWorkingCapital(input: {
  currentAssets: number;
  cash: number;
  currentLiabilities: number;
  shortTermInvestments?: number;
  shortTermDebt?: number;
  currentLeases?: number;
}): number {
  const opCa =
    finiteOrThrow(input.currentAssets, "currentAssets") -
    finiteOrThrow(input.cash, "cash") -
    finiteOrThrow(input.shortTermInvestments ?? 0, "shortTermInvestments");
  const opCl =
    finiteOrThrow(input.currentLiabilities, "currentLiabilities") -
    finiteOrThrow(input.shortTermDebt ?? 0, "shortTermDebt") -
    finiteOrThrow(input.currentLeases ?? 0, "currentLeases");
  return withinReach(opCa - opCl);
}

/** Headline free cash flow: operating cash flow minus capital expenditures. */
export function freeCashFlow(input: { operatingCashFlow: number; capex: number }): number {
  return withinReach(
    finiteOrThrow(input.operatingCashFlow, "operatingCashFlow") - finiteOrThrow(input.capex, "capex"),
  );
}

/** Free cash flow deducting stock-based compensation as a real economic expense. */
export function sbcAdjustedFcf(input: {
  operatingCashFlow: number;
  capex: number;
  stockBasedComp: number;
}): number {
  return withinReach(
    freeCashFlow({ operatingCashFlow: input.operatingCashFlow, capex: input.capex }) -
      finiteOrThrow(input.stockBasedComp, "stockBasedComp"),
  );
}

/** Effective tax rate as a decimal share of pre-tax income, or null when pre-tax income is zero. */
export function effectiveTaxRate(input: { incomeTaxExpense: number; pretaxIncome: number }): number | null {
  return safeRatio(
    finiteOrThrow(input.incomeTaxExpense, "incomeTaxExpense"),
    finiteOrThrow(input.pretaxIncome, "pretaxIncome"),
  );
}

/** Operating margin (EBIT / Revenue) as a decimal ratio, or null when revenue is zero. */
export function operatingMargin(input: { ebit: number; revenue: number }): number | null {
  return safeRatio(finiteOrThrow(input.ebit, "ebit"), finiteOrThrow(input.revenue, "revenue"));
}

/** After-tax return on invested capital as a decimal ratio. */
export function roicAfterTax(input: {
  ebit: number;
  taxRate: number;
  bookEquity: number;
  totalDebt: number;
  cash: number;
  shortTermInvestments?: number;
}): number | null {
  const ebit = finiteOrThrow(input.ebit, "ebit");
  const taxRate = finiteOrThrow(input.taxRate, "taxRate");
  const investedCapital =
    finiteOrThrow(input.bookEquity, "bookEquity") +
    finiteOrThrow(input.totalDebt, "totalDebt") -
    (finiteOrThrow(input.cash, "cash") + finiteOrThrow(input.shortTermInvestments ?? 0, "shortTermInvestments"));
  return safeRatio(ebit * (1 - taxRate), investedCapital);
}

/** Gross or all-in interest coverage multiple, or null when total interest is zero. */
export function interestCoverage(input: {
  ebit: number;
  interestExpense: number;
  capitalizedInterest?: number;
  imputedLeaseInterest?: number;
}): number | null {
  const impLease = finiteOrThrow(input.imputedLeaseInterest ?? 0, "imputedLeaseInterest");
  const totalInterest =
    finiteOrThrow(input.interestExpense, "interestExpense") +
    finiteOrThrow(input.capitalizedInterest ?? 0, "capitalizedInterest") +
    impLease;
  return safeRatio(finiteOrThrow(input.ebit, "ebit") + impLease, totalInterest);
}

/** Return on equity (Net Income / Book Equity) as a decimal ratio, or null when equity is zero. */
export function roeReturnOnEquity(input: { netIncome: number; bookEquity: number }): number | null {
  return safeRatio(finiteOrThrow(input.netIncome, "netIncome"), finiteOrThrow(input.bookEquity, "bookEquity"));
}

/** Debt and equity financing weights, or null when inputs are negative or sum to zero. */
export function capitalStructureWeights(input: {
  debt: number;
  equity: number;
}): CapitalStructureWeights | null {
  const d = finiteOrThrow(input.debt, "debt");
  const e = finiteOrThrow(input.equity, "equity");
  const total = d + e;
  if (d < 0 || e < 0 || total <= EPS) {
    return null;
  }
  return { debtWeight: d / total, equityWeight: e / total };
}
