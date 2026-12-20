/**
 * Browser-side deterministic mirrors of Class 1, Rung 1, and Real-World Lab (1.1 & 1.2)
 * Python finance math (`core/finance/`).
 *
 * Parity with Python is verified on every CI run against the shared golden fixture
 * `tests/fixtures/finance_golden.json` (read by both pytest and Vitest).
 *
 * Zero React, zero network, zero third-party dependencies — safe to invoke on every slider drag.
 */

export const CLASS1_LOCAL_OPERATIONS = [
  "simple_pnl",
  "revenue_stress",
  "income_statement",
  "balance_sheet",
  "cash_flow_statement",
  "rd_capitalization",
  "lease_capitalization",
  "accounting_ratios",
  "lab1_1_cash_check",
  "lab1_2_stress_test",
  "lab1_2_screen",
] as const;

export type Class1LocalOperation = (typeof CLASS1_LOCAL_OPERATIONS)[number];

export function isClass1LocalOperation(op: string): op is Class1LocalOperation {
  return (CLASS1_LOCAL_OPERATIONS as readonly string[]).includes(op);
}

// ---------------------------------------------------------------------------
// Exact IEEE 754 round-half-to-even mirroring CPython's round(float(x), digits)
// ---------------------------------------------------------------------------

const _f64View = new DataView(new ArrayBuffer(8));
const BIG_ONE = BigInt(1);
const BIG_TEN = BigInt(10);
const BIG_32 = BigInt(32);
const BIG_52 = BigInt(52);

function pow10Big(exp: number): bigint {
  let acc = BIG_ONE;
  for (let i = 0; i < exp; i += 1) {
    acc *= BIG_TEN;
  }
  return acc;
}

export function roundHalfToEven(value: number, digits = 2): number {
  if (!Number.isFinite(value) || value === 0) {
    return 0;
  }
  const sign = value < 0 ? -1 : 1;
  const absX = Math.abs(value);
  _f64View.setFloat64(0, absX, false);
  const hi = _f64View.getUint32(0, false);
  const lo = _f64View.getUint32(4, false);
  const rawExp = (hi >>> 20) & 0x7ff;
  const frac = (BigInt(hi & 0xfffff) << BIG_32) | BigInt(lo);
  const mantissa = rawExp === 0 ? frac : (BIG_ONE << BIG_52) | frac;
  const exp2 = rawExp === 0 ? -1074 : rawExp - 1075;

  if (exp2 >= 0) {
    return value;
  }

  const shift = BigInt(-exp2);
  const num = mantissa * pow10Big(digits);
  let q = num >> shift;
  const rem = num - (q << shift);
  const half = BIG_ONE << (shift - BIG_ONE);
  if (rem > half || (rem === half && (q & BIG_ONE) === BIG_ONE)) {
    q += BIG_ONE;
  }
  const out = sign * (Number(q) / 10 ** digits);
  return Object.is(out, -0) || out === 0 ? 0 : out;
}

const r = (value: number, digits = 2): number => roundHalfToEven(value, digits);

function safeDiv(num: number, den: number, scale = 1, digits = 2): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-12) {
    return null;
  }
  return r((num / den) * scale, digits);
}

function requireNonNegative(name: string, value: number): number {
  const val = Number(value);
  if (!Number.isFinite(val) || val < 0) {
    throw new Error(`${name} must be finite and non-negative`);
  }
  return val;
}

// ---------------------------------------------------------------------------
// Rung 1: Simple P&L & Revenue Stress (`core/finance/simple_models.py`)
// ---------------------------------------------------------------------------

export interface SimplePnlInput {
  revenue: number;
  variable_costs: number;
  fixed_costs: number;
  interest_expense?: number;
  tax_rate?: number;
  units_sold?: number | null;
}

export interface SimplePnlResult {
  revenue: number;
  variable_costs: number;
  fixed_costs: number;
  contribution_margin: number;
  contribution_margin_pct: number | null;
  operating_profit: number;
  operating_margin_pct: number | null;
  interest_expense: number;
  pre_tax_profit: number;
  taxes: number;
  net_profit: number;
  net_margin_pct: number | null;
  breakeven_revenue: number | null;
  margin_of_safety_pct: number | null;
  degree_of_operating_leverage: number | null;
  revenue_per_unit: number | null;
  variable_cost_per_unit: number | null;
  contribution_per_unit: number | null;
  breakeven_units: number | null;
}

export function computeSimplePnl(input: SimplePnlInput): SimplePnlResult {
  const rev = requireNonNegative("revenue", input.revenue);
  const vari = requireNonNegative("variable_costs", input.variable_costs);
  const fix = requireNonNegative("fixed_costs", input.fixed_costs);
  const interest = requireNonNegative("interest_expense", input.interest_expense ?? 0);
  const taxRate = input.tax_rate ?? 0;
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1) {
    throw new Error("tax_rate must be between 0.0 and 1.0");
  }
  const unitsSold = input.units_sold ?? null;
  if (unitsSold !== null && (!Number.isFinite(unitsSold) || unitsSold <= 0)) {
    throw new Error("units_sold must be positive when provided");
  }

  const cm = rev - vari;
  const cmRatio = rev > 1e-12 ? cm / rev : null;
  const ebit = cm - fix;
  const preTax = ebit - interest;
  const taxes = Math.max(0, preTax * taxRate);
  const net = preTax - taxes;

  let breakevenRev: number | null = null;
  let marginOfSafety: number | null = null;
  if (cmRatio !== null && cmRatio > 1e-12) {
    breakevenRev = fix / cmRatio;
    marginOfSafety = ((rev - breakevenRev) / rev) * 100;
  }

  const dol = ebit > 1e-12 ? safeDiv(cm, ebit, 1, 2) : null;

  let revUnit: number | null = null;
  let varUnit: number | null = null;
  let cmUnit: number | null = null;
  let beUnits: number | null = null;
  if (unitsSold !== null) {
    revUnit = r(rev / unitsSold);
    varUnit = r(vari / unitsSold);
    const cmPerUnit = cm / unitsSold;
    cmUnit = r(cmPerUnit);
    if (cmPerUnit > 1e-12) {
      beUnits = r(fix / cmPerUnit);
    }
  }

  return {
    revenue: r(rev),
    variable_costs: r(vari),
    fixed_costs: r(fix),
    contribution_margin: r(cm),
    contribution_margin_pct: safeDiv(cm, rev, 100, 2),
    operating_profit: r(ebit),
    operating_margin_pct: safeDiv(ebit, rev, 100, 2),
    interest_expense: r(interest),
    pre_tax_profit: r(preTax),
    taxes: r(taxes),
    net_profit: r(net),
    net_margin_pct: safeDiv(net, rev, 100, 2),
    breakeven_revenue: breakevenRev !== null ? r(breakevenRev) : null,
    margin_of_safety_pct: marginOfSafety !== null ? r(marginOfSafety) : null,
    degree_of_operating_leverage: dol,
    revenue_per_unit: revUnit,
    variable_cost_per_unit: varUnit,
    contribution_per_unit: cmUnit,
    breakeven_units: beUnits,
  };
}

export interface RevenueStressInput {
  revenue: number;
  variable_costs: number;
  fixed_costs: number;
  shock_pct?: number;
  interest_expense?: number;
  capitalized_interest?: number;
  imputed_lease_interest?: number;
}

export interface RevenueStressResult {
  base_revenue: number;
  shock_pct: number;
  stressed_revenue: number;
  variable_costs: number;
  stressed_variable_costs: number;
  fixed_costs: number;
  base_ebit: number;
  stressed_ebit: number;
  ebit_change: number;
  ebit_change_pct: number | null;
  base_operating_margin_pct: number | null;
  stressed_operating_margin_pct: number | null;
  degree_of_operating_leverage: number | null;
  interest_expense: number;
  all_in_interest: number;
  base_gross_interest_coverage: number | null;
  stressed_gross_interest_coverage: number | null;
  base_all_in_interest_coverage: number | null;
  stressed_all_in_interest_coverage: number | null;
  breaks_operating_profit: boolean;
  breaks_all_in_coverage: boolean;
}

export function computeRevenueStress(input: RevenueStressInput): RevenueStressResult {
  const rev = requireNonNegative("revenue", input.revenue);
  const vari = requireNonNegative("variable_costs", input.variable_costs);
  const fix = requireNonNegative("fixed_costs", input.fixed_costs);
  const interest = requireNonNegative("interest_expense", input.interest_expense ?? 0);
  const capInt = requireNonNegative("capitalized_interest", input.capitalized_interest ?? 0);
  const leaseInt = requireNonNegative("imputed_lease_interest", input.imputed_lease_interest ?? 0);
  const shockPct = input.shock_pct ?? -20;
  if (!Number.isFinite(shockPct) || shockPct < -100 || shockPct > 100) {
    throw new Error("shock_pct must be between -100.0 and 100.0");
  }

  const factor = 1 + shockPct / 100;
  const stressedRev = rev * factor;
  const stressedVar = vari * factor;
  const baseEbit = rev - vari - fix;
  const stressedEbit = stressedRev - stressedVar - fix;
  const ebitChange = stressedEbit - baseEbit;
  const ebitChangePct = Math.abs(baseEbit) > 1e-12 ? safeDiv(ebitChange, Math.abs(baseEbit), 100, 2) : null;
  const dol = baseEbit > 1e-12 ? safeDiv(rev - vari, baseEbit, 1, 2) : null;

  const allInInt = interest + capInt + leaseInt;
  const baseGrossCov = safeDiv(baseEbit, interest, 1, 2);
  const stressedGrossCov = safeDiv(stressedEbit, interest, 1, 2);
  const baseAllInCov = safeDiv(baseEbit + leaseInt, allInInt, 1, 2);
  const stressedAllInCov = safeDiv(stressedEbit + leaseInt, allInInt, 1, 2);

  return {
    base_revenue: r(rev),
    shock_pct: r(shockPct),
    stressed_revenue: r(stressedRev),
    variable_costs: r(vari),
    stressed_variable_costs: r(stressedVar),
    fixed_costs: r(fix),
    base_ebit: r(baseEbit),
    stressed_ebit: r(stressedEbit),
    ebit_change: r(ebitChange),
    ebit_change_pct: ebitChangePct,
    base_operating_margin_pct: safeDiv(baseEbit, rev, 100, 2),
    stressed_operating_margin_pct: safeDiv(stressedEbit, stressedRev, 100, 2),
    degree_of_operating_leverage: dol,
    interest_expense: r(interest),
    all_in_interest: r(allInInt),
    base_gross_interest_coverage: baseGrossCov,
    stressed_gross_interest_coverage: stressedGrossCov,
    base_all_in_interest_coverage: baseAllInCov,
    stressed_all_in_interest_coverage: stressedAllInCov,
    breaks_operating_profit: stressedEbit < 0,
    breaks_all_in_coverage: stressedAllInCov !== null && stressedAllInCov < 1,
  };
}

// ---------------------------------------------------------------------------
// Class 1 Statements (`core/finance/statements.py` & `cash_flow.py`)
// ---------------------------------------------------------------------------

export interface IncomeStatementInput {
  revenue: number;
  cogs: number;
  sga?: number;
  depreciation?: number;
  rd?: number;
  interest_expense?: number;
  non_operating_income?: number;
  tax_rate?: number;
}

export interface IncomeStatementResult {
  revenue: number;
  cogs: number;
  gross_profit: number;
  sga: number;
  depreciation: number;
  rd: number;
  operating_expenses: number;
  operating_income: number;
  interest_expense: number;
  taxable_income: number;
  tax_rate: number;
  income_taxes: number;
  net_income: number;
  gross_margin_pct: number;
  operating_margin_pct: number;
  net_margin_pct: number;
  non_operating_income: number;
}

export function computeIncomeStatement(input: IncomeStatementInput): IncomeStatementResult {
  const revenue = input.revenue;
  const cogs = input.cogs;
  const sga = input.sga ?? 0;
  const depreciation = input.depreciation ?? 0;
  const rd = input.rd ?? 0;
  const interestExpense = input.interest_expense ?? 0;
  const nonOperatingIncome = input.non_operating_income ?? 0;
  const taxRate = input.tax_rate ?? 0.25;

  const grossProfit = revenue - cogs;
  const operatingExpenses = sga + depreciation + rd;
  const operatingIncome = grossProfit - operatingExpenses;
  const taxableIncome = operatingIncome - interestExpense + nonOperatingIncome;
  const incomeTaxes = Math.max(0, taxableIncome * taxRate);
  const netIncome = taxableIncome - incomeTaxes;
  const grossMargin = revenue !== 0 ? (grossProfit / revenue) * 100 : 0;
  const opMargin = revenue !== 0 ? (operatingIncome / revenue) * 100 : 0;
  const netMargin = revenue !== 0 ? (netIncome / revenue) * 100 : 0;

  return {
    revenue: r(revenue),
    cogs: r(cogs),
    gross_profit: r(grossProfit),
    sga: r(sga),
    depreciation: r(depreciation),
    rd: r(rd),
    operating_expenses: r(operatingExpenses),
    operating_income: r(operatingIncome),
    interest_expense: r(interestExpense),
    taxable_income: r(taxableIncome),
    tax_rate: r(taxRate, 4),
    income_taxes: r(incomeTaxes),
    net_income: r(netIncome),
    gross_margin_pct: r(grossMargin),
    operating_margin_pct: r(opMargin),
    net_margin_pct: r(netMargin),
    non_operating_income: r(nonOperatingIncome),
  };
}

export interface BalanceSheetInput {
  cash?: number;
  short_term_investments?: number;
  restricted_cash?: number;
  accounts_receivable?: number;
  inventory?: number;
  other_current_assets?: number;
  ppe_net?: number;
  rou_assets?: number;
  intangibles?: number;
  goodwill?: number;
  other_noncurrent_assets?: number;
  accounts_payable?: number;
  deferred_revenue?: number;
  short_term_debt?: number;
  operating_lease_current?: number;
  other_current_liabilities?: number;
  long_term_debt?: number;
  operating_lease_noncurrent?: number;
  finance_lease_liabilities?: number;
  other_long_term_liabilities?: number;
  mezzanine_equity?: number;
  book_equity?: number | null;
  noncontrolling_interest?: number;
}

export interface BalanceSheetResult {
  cash: number;
  accounts_receivable: number;
  inventory: number;
  other_current_assets: number;
  current_assets: number;
  ppe_net: number;
  intangibles: number;
  goodwill: number;
  total_assets: number;
  accounts_payable: number;
  deferred_revenue: number;
  short_term_debt: number;
  other_current_liabilities: number;
  current_liabilities: number;
  long_term_debt: number;
  other_long_term_liabilities: number;
  total_liabilities: number;
  book_equity: number;
  total_liabilities_and_equity: number;
  balances: boolean;
  non_cash_working_capital: number;
  total_debt: number;
  invested_capital: number;
  current_ratio: number | null;
  quick_ratio: number | null;
  short_term_investments: number;
  restricted_cash: number;
  rou_assets: number;
  other_noncurrent_assets: number;
  operating_lease_current: number;
  operating_lease_noncurrent: number;
  finance_lease_liabilities: number;
  mezzanine_equity: number;
  noncontrolling_interest: number;
  parent_book_equity: number;
  headline_debt: number;
  lease_liabilities: number;
  cash_and_short_term_investments: number;
  cash_and_restricted_cash: number;
  net_debt: number;
}

export function computeBalanceSheet(input: BalanceSheetInput): BalanceSheetResult {
  const cash = input.cash ?? 0;
  const shortTermInvestments = input.short_term_investments ?? 0;
  const restrictedCash = input.restricted_cash ?? 0;
  const accountsReceivable = input.accounts_receivable ?? 0;
  const inventory = input.inventory ?? 0;
  const otherCurrentAssets = input.other_current_assets ?? 0;
  const ppeNet = input.ppe_net ?? 0;
  const rouAssets = input.rou_assets ?? 0;
  const intangibles = input.intangibles ?? 0;
  const goodwill = input.goodwill ?? 0;
  const otherNoncurrentAssets = input.other_noncurrent_assets ?? 0;
  const accountsPayable = input.accounts_payable ?? 0;
  const deferredRevenue = input.deferred_revenue ?? 0;
  const shortTermDebt = input.short_term_debt ?? 0;
  const operatingLeaseCurrent = input.operating_lease_current ?? 0;
  const otherCurrentLiabilities = input.other_current_liabilities ?? 0;
  const longTermDebt = input.long_term_debt ?? 0;
  const operatingLeaseNoncurrent = input.operating_lease_noncurrent ?? 0;
  const financeLeaseLiabilities = input.finance_lease_liabilities ?? 0;
  const otherLongTermLiabilities = input.other_long_term_liabilities ?? 0;
  const mezzanineEquity = input.mezzanine_equity ?? 0;
  const noncontrollingInterest = input.noncontrolling_interest ?? 0;

  const cashSt = cash + shortTermInvestments;
  const currentAssets = cashSt + accountsReceivable + inventory + otherCurrentAssets;
  const totalAssets =
    currentAssets + ppeNet + rouAssets + intangibles + goodwill + restrictedCash + otherNoncurrentAssets;
  const currentLiabilities =
    accountsPayable + deferredRevenue + shortTermDebt + operatingLeaseCurrent + otherCurrentLiabilities;
  const totalLiabilities =
    currentLiabilities +
    longTermDebt +
    operatingLeaseNoncurrent +
    financeLeaseLiabilities +
    otherLongTermLiabilities;
  const equity =
    input.book_equity == null ? totalAssets - totalLiabilities - mezzanineEquity : input.book_equity;
  const totalLe = totalLiabilities + mezzanineEquity + equity;
  const ncwc =
    accountsReceivable + inventory + otherCurrentAssets - (accountsPayable + deferredRevenue + otherCurrentLiabilities);
  const headlineDebt = shortTermDebt + longTermDebt;
  const leaseLiabs = operatingLeaseCurrent + operatingLeaseNoncurrent + financeLeaseLiabilities;
  const totalDebt = headlineDebt + leaseLiabs;
  const netDebt = totalDebt - cashSt;
  const investedCapital = equity + mezzanineEquity + totalDebt - cashSt;
  const cur = safeDiv(currentAssets, currentLiabilities, 1, 4);
  const quick = safeDiv(cashSt + accountsReceivable, currentLiabilities, 1, 4);

  return {
    cash: r(cash),
    accounts_receivable: r(accountsReceivable),
    inventory: r(inventory),
    other_current_assets: r(otherCurrentAssets),
    current_assets: r(currentAssets),
    ppe_net: r(ppeNet),
    intangibles: r(intangibles),
    goodwill: r(goodwill),
    total_assets: r(totalAssets),
    accounts_payable: r(accountsPayable),
    deferred_revenue: r(deferredRevenue),
    short_term_debt: r(shortTermDebt),
    other_current_liabilities: r(otherCurrentLiabilities),
    current_liabilities: r(currentLiabilities),
    long_term_debt: r(longTermDebt),
    other_long_term_liabilities: r(otherLongTermLiabilities),
    total_liabilities: r(totalLiabilities),
    book_equity: r(equity),
    total_liabilities_and_equity: r(totalLe),
    balances: Math.abs(totalAssets - totalLe) <= 1e-4,
    non_cash_working_capital: r(ncwc),
    total_debt: r(totalDebt),
    invested_capital: r(investedCapital),
    current_ratio: cur !== null ? r(cur) : null,
    quick_ratio: quick !== null ? r(quick) : null,
    short_term_investments: r(shortTermInvestments),
    restricted_cash: r(restrictedCash),
    rou_assets: r(rouAssets),
    other_noncurrent_assets: r(otherNoncurrentAssets),
    operating_lease_current: r(operatingLeaseCurrent),
    operating_lease_noncurrent: r(operatingLeaseNoncurrent),
    finance_lease_liabilities: r(financeLeaseLiabilities),
    mezzanine_equity: r(mezzanineEquity),
    noncontrolling_interest: r(noncontrollingInterest),
    parent_book_equity: r(equity - noncontrollingInterest),
    headline_debt: r(headlineDebt),
    lease_liabilities: r(leaseLiabs),
    cash_and_short_term_investments: r(cashSt),
    cash_and_restricted_cash: r(cash + restrictedCash),
    net_debt: r(netDebt),
  };
}

export interface CashFlowStatementInput {
  net_income: number;
  depreciation?: number;
  amortization?: number;
  stock_based_comp?: number;
  non_cash_gains?: number;
  delta_ncwc?: number;
  other_operating_cash?: number;
  capex?: number;
  acquisitions?: number;
  other_investing_cash?: number;
  debt_issued?: number;
  debt_repaid?: number;
  equity_issued?: number;
  dividends?: number;
  buybacks?: number;
  rsu_tax_withholdings?: number;
  other_financing_cash?: number;
  beginning_cash_and_restricted?: number;
  fx_effect_on_cash?: number;
}

export interface CashFlowStatementResult {
  net_income: number;
  depreciation: number;
  amortization: number;
  stock_based_comp: number;
  delta_ncwc: number;
  operating_cash_flow: number;
  capex: number;
  acquisitions: number;
  investing_cash_flow: number;
  debt_issued: number;
  debt_repaid: number;
  equity_issued: number;
  dividends: number;
  buybacks: number;
  financing_cash_flow: number;
  change_in_cash: number;
  free_cash_flow: number;
  non_cash_gains: number;
  other_operating_cash: number;
  rsu_tax_withholdings: number;
  other_investing_cash: number;
  other_financing_cash: number;
  beginning_cash_and_restricted: number;
  fx_effect_on_cash: number;
  sbc_adjusted_fcf: number;
  rsu_tax_adjusted_fcf: number;
  sbc_pct_of_fcf: number | null;
  total_shareholder_payout: number;
  payout_funding_gap: number;
  ending_cash_and_restricted: number;
}

export function computeCashFlowStatement(input: CashFlowStatementInput): CashFlowStatementResult {
  const netIncome = input.net_income;
  const depreciation = input.depreciation ?? 0;
  const amortization = input.amortization ?? 0;
  const stockBasedComp = input.stock_based_comp ?? 0;
  const nonCashGains = input.non_cash_gains ?? 0;
  const deltaNcwc = input.delta_ncwc ?? 0;
  const otherOperatingCash = input.other_operating_cash ?? 0;
  const capex = input.capex ?? 0;
  const acquisitions = input.acquisitions ?? 0;
  const otherInvestingCash = input.other_investing_cash ?? 0;
  const debtIssued = input.debt_issued ?? 0;
  const debtRepaid = input.debt_repaid ?? 0;
  const equityIssued = input.equity_issued ?? 0;
  const dividends = input.dividends ?? 0;
  const buybacks = input.buybacks ?? 0;
  const rsuTaxWithholdings = input.rsu_tax_withholdings ?? 0;
  const otherFinancingCash = input.other_financing_cash ?? 0;
  const beginningCashAndRestricted = input.beginning_cash_and_restricted ?? 0;
  const fxEffectOnCash = input.fx_effect_on_cash ?? 0;

  const cfo =
    netIncome + depreciation + amortization + stockBasedComp - nonCashGains - deltaNcwc + otherOperatingCash;
  const cfi = -(capex + acquisitions) + otherInvestingCash;
  const cff =
    debtIssued - debtRepaid + equityIssued - dividends - buybacks - rsuTaxWithholdings + otherFinancingCash;
  const changeInCash = cfo + cfi + cff + fxEffectOnCash;
  const fcf = cfo - capex;
  const payout = dividends + buybacks;
  const sbcPct = fcf > 0 ? r((stockBasedComp / fcf) * 100) : null;

  return {
    net_income: r(netIncome),
    depreciation: r(depreciation),
    amortization: r(amortization),
    stock_based_comp: r(stockBasedComp),
    delta_ncwc: r(deltaNcwc),
    operating_cash_flow: r(cfo),
    capex: r(capex),
    acquisitions: r(acquisitions),
    investing_cash_flow: r(cfi),
    debt_issued: r(debtIssued),
    debt_repaid: r(debtRepaid),
    equity_issued: r(equityIssued),
    dividends: r(dividends),
    buybacks: r(buybacks),
    financing_cash_flow: r(cff),
    change_in_cash: r(changeInCash),
    free_cash_flow: r(fcf),
    non_cash_gains: r(nonCashGains),
    other_operating_cash: r(otherOperatingCash),
    rsu_tax_withholdings: r(rsuTaxWithholdings),
    other_investing_cash: r(otherInvestingCash),
    other_financing_cash: r(otherFinancingCash),
    beginning_cash_and_restricted: r(beginningCashAndRestricted),
    fx_effect_on_cash: r(fxEffectOnCash),
    sbc_adjusted_fcf: r(fcf - stockBasedComp),
    rsu_tax_adjusted_fcf: r(fcf - rsuTaxWithholdings),
    sbc_pct_of_fcf: sbcPct,
    total_shareholder_payout: r(payout),
    payout_funding_gap: r(payout - fcf),
    ending_cash_and_restricted: r(beginningCashAndRestricted + changeInCash),
  };
}

// ---------------------------------------------------------------------------
// Accounting Adjustments & Ratios (`core/finance/adjustments.py`)
// ---------------------------------------------------------------------------

export interface RdCapitalizationInput {
  current_rd: number;
  past_rd_by_year: readonly number[];
  amort_life: number;
  stated_ebit?: number;
  stated_book_equity?: number;
}

export interface RdCapitalizationResult {
  current_rd: number;
  past_rd_by_year: number[];
  amort_life: number;
  current_amortization: number;
  unamortized_research_asset: number;
  net_rd_adjustment: number;
  stated_ebit: number;
  adjusted_ebit: number;
  stated_book_equity: number;
  adjusted_book_equity: number;
}

export function computeRdCapitalization(input: RdCapitalizationInput): RdCapitalizationResult {
  const amortLife = input.amort_life;
  if (!Number.isInteger(amortLife) || amortLife <= 0) {
    throw new Error("amort_life must be positive");
  }
  const currentRd = Number(input.current_rd);
  const statedEbit = input.stated_ebit ?? 0;
  const statedBookEquity = input.stated_book_equity ?? 0;
  const relevant = input.past_rd_by_year.slice(-amortLife).map(Number);

  let currentAmort = 0;
  for (const v of relevant) {
    currentAmort += v / amortLife;
  }

  let unamortized = currentRd;
  const reversed = [...relevant].reverse();
  for (let idx = 0; idx < reversed.length; idx += 1) {
    const yearsAgo = idx + 1;
    if (yearsAgo < amortLife) {
      unamortized += reversed[idx] * ((amortLife - yearsAgo) / amortLife);
    }
  }
  const netAdj = currentRd - currentAmort;

  return {
    current_rd: r(currentRd),
    past_rd_by_year: relevant.map((v) => r(v)),
    amort_life: amortLife,
    current_amortization: r(currentAmort),
    unamortized_research_asset: r(unamortized),
    net_rd_adjustment: r(netAdj),
    stated_ebit: r(statedEbit),
    adjusted_ebit: r(statedEbit + netAdj),
    stated_book_equity: r(statedBookEquity),
    adjusted_book_equity: r(statedBookEquity + unamortized),
  };
}

export interface LeaseCapitalizationInput {
  annual_commitments: readonly number[];
  pre_tax_cost_of_debt_pct: number;
  stated_debt?: number;
  stated_ebit?: number;
  current_lease_expense?: number | null;
  thereafter_commitment?: number;
  post_asc842?: boolean;
  stated_debt_includes_operating_leases?: boolean;
  reported_operating_lease_liability?: number | null;
  hidden_finance_lease_liability?: number;
  uncommenced_lease_commitments?: number;
}

export interface LeaseCapitalizationResult {
  annual_commitments: number[];
  pre_tax_cost_of_debt_pct: number;
  pv_leases: number;
  imputed_interest: number;
  lease_depreciation: number;
  stated_debt: number;
  adjusted_debt: number;
  stated_ebit: number;
  adjusted_ebit: number;
  post_asc842: boolean;
  stated_debt_includes_operating_leases: boolean;
  discounted_pv_leases: number | null;
  spread_years_after: number;
  hidden_finance_lease_liability: number;
  uncommenced_lease_commitments: number;
  ebit_uplift: number;
  ebit_uplift_pct: number | null;
}

function expandLeaseCommitments(
  annualCommitments: readonly number[],
  thereafterCommitment: number,
): [number[], number] {
  const base = annualCommitments.map(Number);
  if (base.some((c) => c < 0)) {
    throw new Error("annual_commitments must be non-negative");
  }
  if (thereafterCommitment < 0) {
    throw new Error("thereafter_commitment must be non-negative");
  }
  if (thereafterCommitment === 0) {
    return [base, 0];
  }
  if (base.length === 0) {
    return [[thereafterCommitment], 1];
  }
  const avgBase = base.reduce((acc, c) => acc + c, 0) / base.length;
  const spreadYears = avgBase > 0 ? Math.max(1, roundHalfToEven(thereafterCommitment / avgBase, 0)) : 1;
  const perYear = thereafterCommitment / spreadYears;
  const expanded = [...base];
  for (let i = 0; i < spreadYears; i += 1) {
    expanded.push(perYear);
  }
  return [expanded, spreadYears];
}

export function computeLeaseCapitalization(input: LeaseCapitalizationInput): LeaseCapitalizationResult {
  const preTaxKd = input.pre_tax_cost_of_debt_pct;
  const statedDebt = input.stated_debt ?? 0;
  const statedEbit = input.stated_ebit ?? 0;
  const currentLeaseExpense = input.current_lease_expense ?? null;
  const thereafterCommitment = input.thereafter_commitment ?? 0;
  const postAsc842 = input.post_asc842 ?? false;
  const statedDebtIncludesOpLeases = input.stated_debt_includes_operating_leases ?? true;
  const reportedOpLease = input.reported_operating_lease_liability ?? null;
  const hiddenFinanceLease = input.hidden_finance_lease_liability ?? 0;
  const uncommenced = input.uncommenced_lease_commitments ?? 0;

  if (preTaxKd < 0) {
    throw new Error("pre_tax_cost_of_debt_pct must be non-negative");
  }
  if (hiddenFinanceLease < 0 || uncommenced < 0) {
    throw new Error("lease liabilities and uncommenced commitments must be non-negative");
  }
  if (reportedOpLease !== null && reportedOpLease < 0) {
    throw new Error("reported_operating_lease_liability must be non-negative");
  }

  const [expanded, spreadYears] = expandLeaseCommitments(input.annual_commitments, thereafterCommitment);
  const rate = preTaxKd / 100;
  let discountedPv: number | null = null;
  if (expanded.length > 0) {
    let sum = 0;
    for (let i = 0; i < expanded.length; i += 1) {
      sum += expanded[i] / (1 + rate) ** (i + 1);
    }
    discountedPv = sum;
  } else if (!(postAsc842 && reportedOpLease !== null)) {
    throw new Error("annual_commitments must not be empty");
  }

  const effectivePv = postAsc842 && reportedOpLease !== null ? Number(reportedOpLease) : Number(discountedPv ?? 0);
  const imputedInterest = effectivePv * rate;

  let leaseDep: number;
  let adjustedDebt: number;
  let ebitUplift: number;
  let includesOpFlag: boolean;

  if (postAsc842) {
    if (currentLeaseExpense !== null) {
      leaseDep = Number(currentLeaseExpense) - imputedInterest;
    } else {
      leaseDep = expanded.length > 0 ? effectivePv / expanded.length : 0;
    }
    const opLeaseAdded = statedDebtIncludesOpLeases ? 0 : effectivePv;
    adjustedDebt = statedDebt + opLeaseAdded + hiddenFinanceLease;
    ebitUplift = imputedInterest;
    includesOpFlag = statedDebtIncludesOpLeases;
  } else {
    leaseDep = effectivePv / expanded.length;
    const leaseExp = currentLeaseExpense === null ? expanded[0] : Number(currentLeaseExpense);
    adjustedDebt = statedDebt + effectivePv + hiddenFinanceLease;
    ebitUplift = leaseExp - leaseDep;
    includesOpFlag = false;
  }

  const adjustedEbit = statedEbit + ebitUplift;
  const upliftPct = safeDiv(ebitUplift, statedEbit, 100, 4);

  return {
    annual_commitments: expanded.map((v) => r(v)),
    pre_tax_cost_of_debt_pct: r(preTaxKd),
    pv_leases: r(effectivePv),
    imputed_interest: r(imputedInterest),
    lease_depreciation: r(leaseDep),
    stated_debt: r(statedDebt),
    adjusted_debt: r(adjustedDebt),
    stated_ebit: r(statedEbit),
    adjusted_ebit: r(adjustedEbit),
    post_asc842: postAsc842,
    stated_debt_includes_operating_leases: includesOpFlag,
    discounted_pv_leases: discountedPv !== null ? r(discountedPv) : null,
    spread_years_after: spreadYears,
    hidden_finance_lease_liability: r(hiddenFinanceLease),
    uncommenced_lease_commitments: r(uncommenced),
    ebit_uplift: r(ebitUplift),
    ebit_uplift_pct: upliftPct !== null ? r(upliftPct) : null,
  };
}

export interface AccountingRatiosInput {
  revenue: number;
  ebit: number;
  net_income: number;
  depreciation: number;
  interest_expense: number;
  tax_rate: number;
  book_equity: number;
  total_debt: number;
  cash: number;
  short_term_investments?: number;
  current_assets?: number | null;
  accounts_receivable?: number | null;
  current_liabilities?: number | null;
  capitalized_interest?: number;
  imputed_lease_interest?: number;
}

export interface AccountingRatiosResult {
  roe_pct: number | null;
  roic_pretax_pct: number | null;
  roic_after_tax_pct: number | null;
  invested_capital: number;
  operating_margin_pct: number | null;
  capital_turnover: number | null;
  interest_coverage: number | null;
  debt_to_ebitda: number | null;
  current_ratio: number | null;
  quick_ratio: number | null;
  net_debt: number;
  all_in_interest: number;
  all_in_interest_coverage: number | null;
}

export function computeAccountingRatios(input: AccountingRatiosInput): AccountingRatiosResult {
  const shortTermInvestments = input.short_term_investments ?? 0;
  const capitalizedInterest = input.capitalized_interest ?? 0;
  const imputedLeaseInterest = input.imputed_lease_interest ?? 0;
  const currentAssets = input.current_assets ?? null;
  const accountsReceivable = input.accounts_receivable ?? null;
  const currentLiabilities = input.current_liabilities ?? null;

  const totalCash = input.cash + shortTermInvestments;
  const netDebt = input.total_debt - totalCash;
  const investedCapital = input.book_equity + input.total_debt - totalCash;
  const nopat = input.ebit * (1 - input.tax_rate);
  const ebitda = input.ebit + input.depreciation;

  const roe = safeDiv(input.net_income, input.book_equity, 100, 4);
  const roicPre = safeDiv(input.ebit, investedCapital, 100, 4);
  const roicAfter = safeDiv(nopat, investedCapital, 100, 4);
  const opMargin = safeDiv(input.ebit, input.revenue, 100, 4);
  const turnover = safeDiv(input.revenue, investedCapital, 1, 4);
  const coverage = safeDiv(input.ebit, input.interest_expense, 1, 4);
  const allInInt = input.interest_expense + capitalizedInterest + imputedLeaseInterest;
  const allInCov = safeDiv(input.ebit + imputedLeaseInterest, allInInt, 1, 4);
  const debtEbitda = safeDiv(input.total_debt, ebitda, 1, 4);
  const cur =
    currentAssets !== null && currentLiabilities !== null ? safeDiv(currentAssets, currentLiabilities, 1, 4) : null;
  const quick =
    accountsReceivable !== null && currentLiabilities !== null
      ? safeDiv(totalCash + accountsReceivable, currentLiabilities, 1, 4)
      : null;

  return {
    roe_pct: roe !== null ? r(roe) : null,
    roic_pretax_pct: roicPre !== null ? r(roicPre) : null,
    roic_after_tax_pct: roicAfter !== null ? r(roicAfter) : null,
    invested_capital: r(investedCapital),
    operating_margin_pct: opMargin !== null ? r(opMargin) : null,
    capital_turnover: turnover !== null ? r(turnover) : null,
    interest_coverage: coverage !== null ? r(coverage) : null,
    debt_to_ebitda: debtEbitda !== null ? r(debtEbitda) : null,
    current_ratio: cur !== null ? r(cur) : null,
    quick_ratio: quick !== null ? r(quick) : null,
    net_debt: r(netDebt),
    all_in_interest: r(allInInt),
    all_in_interest_coverage: allInCov !== null ? r(allInCov) : null,
  };
}

// ---------------------------------------------------------------------------
// Real-World Lab 1.1 & Lab 1.2 (`core/finance/lab_checks.py` & `lab_screen.py`)
// ---------------------------------------------------------------------------

export interface Lab11CashCheckInput {
  net_income: number;
  operating_cash_flow: number;
  capex: number;
  dividends?: number;
  buybacks?: number;
  bs_cash?: number;
  bs_restricted_cash?: number;
  cf_ending_cash_and_restricted?: number | null;
  depreciation?: number;
  stock_based_comp?: number;
  non_cash_gains?: number;
  delta_ncwc?: number;
  other_operating_cash?: number;
}

export interface Lab11CashCheckResult {
  net_income: number;
  operating_cash_flow: number;
  ocf_minus_ni: number;
  ocf_to_ni_pct: number | null;
  bridge_reconstructed_ocf: number;
  ocf_bridge_gap: number;
  capex: number;
  headline_fcf: number;
  dividends: number;
  buybacks: number;
  total_shareholder_payout: number;
  payout_to_fcf_pct: number | null;
  payout_funding_gap: number;
  payout_exceeds_fcf: boolean;
  bs_cash_and_restricted: number;
  cf_ending_cash_and_restricted: number;
  cash_reconciliation_diff: number;
  cash_reconciles: boolean;
}

export function computeLab11CashCheck(input: Lab11CashCheckInput): Lab11CashCheckResult {
  const capex = requireNonNegative("capex", input.capex);
  const dividends = requireNonNegative("dividends", input.dividends ?? 0);
  const buybacks = requireNonNegative("buybacks", input.buybacks ?? 0);
  const bsCash = requireNonNegative("bs_cash", input.bs_cash ?? 0);
  const bsRestrictedCash = requireNonNegative("bs_restricted_cash", input.bs_restricted_cash ?? 0);
  const depreciation = input.depreciation ?? 0;
  const stockBasedComp = input.stock_based_comp ?? 0;
  const nonCashGains = input.non_cash_gains ?? 0;
  const deltaNcwc = input.delta_ncwc ?? 0;
  const otherOperatingCash = input.other_operating_cash ?? 0;

  const ocfMinusNi = input.operating_cash_flow - input.net_income;
  const ocfToNi =
    input.net_income > 1e-12 ? safeDiv(input.operating_cash_flow, input.net_income, 100, 2) : null;
  const bridgeOcf =
    input.net_income + depreciation + stockBasedComp - nonCashGains - deltaNcwc + otherOperatingCash;
  const fcf = input.operating_cash_flow - capex;
  const payout = dividends + buybacks;
  const payoutPct = fcf > 1e-12 ? safeDiv(payout, fcf, 100, 2) : null;
  const fundingGap = payout - fcf;
  const bsTotalCash = bsCash + bsRestrictedCash;
  const cfEnding =
    input.cf_ending_cash_and_restricted == null ? bsTotalCash : Number(input.cf_ending_cash_and_restricted);
  const reconDiff = bsTotalCash - cfEnding;

  return {
    net_income: r(input.net_income),
    operating_cash_flow: r(input.operating_cash_flow),
    ocf_minus_ni: r(ocfMinusNi),
    ocf_to_ni_pct: ocfToNi,
    bridge_reconstructed_ocf: r(bridgeOcf),
    ocf_bridge_gap: r(input.operating_cash_flow - bridgeOcf),
    capex: r(capex),
    headline_fcf: r(fcf),
    dividends: r(dividends),
    buybacks: r(buybacks),
    total_shareholder_payout: r(payout),
    payout_to_fcf_pct: payoutPct,
    payout_funding_gap: r(fundingGap),
    payout_exceeds_fcf: payout > fcf + 1e-9,
    bs_cash_and_restricted: r(bsTotalCash),
    cf_ending_cash_and_restricted: r(cfEnding),
    cash_reconciliation_diff: r(reconDiff),
    cash_reconciles: Math.abs(reconDiff) <= 1,
  };
}

export interface Lab12StressTestInput extends RevenueStressInput {
  min_shock_pct?: number;
  max_shock_pct?: number;
}

export function stressTestRevenueShock(input: Lab12StressTestInput): RevenueStressResult {
  const minShock = input.min_shock_pct ?? -30;
  const maxShock = input.max_shock_pct ?? 0;
  const shockPct = input.shock_pct ?? -20;
  if (!Number.isFinite(shockPct) || shockPct < minShock || shockPct > maxShock) {
    throw new Error(`shock_pct must be between ${minShock} and ${maxShock}`);
  }
  return computeRevenueStress({ ...input, shock_pct: shockPct });
}

export interface Lab12ScreenInput {
  revenue: number;
  ebit: number;
  net_income: number;
  depreciation: number;
  interest_expense: number;
  tax_rate: number;
  book_equity: number;
  headline_debt: number;
  cash: number;
  short_term_investments?: number;
  current_assets?: number | null;
  accounts_receivable?: number | null;
  current_liabilities?: number | null;
  operating_lease_liability?: number;
  hidden_finance_lease_liability?: number;
  lease_discount_rate_pct?: number;
  lease_commitments?: readonly number[];
  thereafter_lease_commitment?: number;
  uncommenced_lease_commitments?: number;
  capitalized_interest?: number;
  operating_cash_flow?: number;
  capex?: number;
  stock_based_comp?: number;
  rsu_tax_withholdings?: number;
  current_rd?: number;
  past_rd_by_year?: readonly number[];
  rd_amort_life?: number;
  variable_costs?: number | null;
  fixed_costs?: number | null;
  shock_pct?: number;
}

export interface Lab12ScreenResult {
  roe_pct: number | null;
  operating_margin_pct: number | null;
  basis_a_debt: number;
  basis_a_net_debt: number;
  basis_a_invested_capital: number;
  basis_a_roic_after_tax_pct: number | null;
  basis_a_debt_to_ebitda: number | null;
  basis_b_debt: number;
  basis_b_net_debt: number;
  basis_b_invested_capital: number;
  basis_b_roic_after_tax_pct: number | null;
  basis_b_capital_turnover: number | null;
  basis_b_debt_to_ebitda: number | null;
  roic_basis_shift_pp: number | null;
  imputed_lease_interest: number;
  lease_adjusted_ebit: number;
  uncommenced_lease_commitments: number;
  gross_interest_coverage: number | null;
  all_in_interest: number;
  all_in_interest_coverage: number | null;
  current_ratio: number | null;
  quick_ratio: number | null;
  headline_fcf: number;
  sbc_adjusted_fcf: number;
  rsu_tax_adjusted_fcf: number;
  sbc_pct_of_fcf: number | null;
  rd_research_asset: number | null;
  rd_net_ebit_adjustment: number | null;
  rd_adjusted_ebit: number | null;
  rd_adjusted_operating_margin_pct: number | null;
  rd_adjusted_invested_capital: number | null;
  rd_adjusted_roic_after_tax_pct: number | null;
  stress_shock_pct: number | null;
  stressed_revenue: number | null;
  stressed_ebit: number | null;
  stressed_ebit_change_pct: number | null;
  stressed_operating_margin_pct: number | null;
  degree_of_operating_leverage: number | null;
  stressed_gross_interest_coverage: number | null;
  stressed_all_in_interest_coverage: number | null;
  stress_breaks_operating_profit: boolean | null;
  stress_breaks_all_in_coverage: boolean | null;
}

export function computeLab12Screen(input: Lab12ScreenInput): Lab12ScreenResult {
  const shortTermInvestments = input.short_term_investments ?? 0;
  const operatingLeaseLiability = input.operating_lease_liability ?? 0;
  const hiddenFinanceLeaseLiability = input.hidden_finance_lease_liability ?? 0;
  const leaseDiscountRatePct = input.lease_discount_rate_pct ?? 0;
  const leaseCommitments = input.lease_commitments ?? [];
  const thereafterLeaseCommitment = input.thereafter_lease_commitment ?? 0;
  const uncommencedLeaseCommitments = input.uncommenced_lease_commitments ?? 0;
  const capitalizedInterest = input.capitalized_interest ?? 0;
  const operatingCashFlow = input.operating_cash_flow ?? 0;
  const capex = input.capex ?? 0;
  const stockBasedComp = input.stock_based_comp ?? 0;
  const rsuTaxWithholdings = input.rsu_tax_withholdings ?? 0;
  const currentRd = input.current_rd ?? 0;
  const pastRdByYear = input.past_rd_by_year ?? [];
  const rdAmortLife = input.rd_amort_life ?? 5;
  const variableCosts = input.variable_costs ?? null;
  const fixedCosts = input.fixed_costs ?? null;
  const shockPct = input.shock_pct ?? -20;

  const basisA = computeAccountingRatios({
    revenue: input.revenue,
    ebit: input.ebit,
    net_income: input.net_income,
    depreciation: input.depreciation,
    interest_expense: input.interest_expense,
    tax_rate: input.tax_rate,
    book_equity: input.book_equity,
    total_debt: input.headline_debt,
    cash: input.cash,
    short_term_investments: shortTermInvestments,
    current_assets: input.current_assets,
    accounts_receivable: input.accounts_receivable,
    current_liabilities: input.current_liabilities,
    capitalized_interest: capitalizedInterest,
  });

  const hasLease =
    leaseCommitments.length > 0 || operatingLeaseLiability > 0 || hiddenFinanceLeaseLiability > 0;
  let basisBDebt: number;
  let imputedLeaseInt: number;
  let leaseAdjEbit: number;

  if (hasLease) {
    const reportedOp =
      operatingLeaseLiability > 0 || leaseCommitments.length === 0 ? operatingLeaseLiability : null;
    const lease = computeLeaseCapitalization({
      annual_commitments: leaseCommitments,
      pre_tax_cost_of_debt_pct: leaseDiscountRatePct,
      stated_debt: input.headline_debt,
      stated_ebit: input.ebit,
      thereafter_commitment: thereafterLeaseCommitment,
      post_asc842: true,
      stated_debt_includes_operating_leases: false,
      reported_operating_lease_liability: reportedOp,
      hidden_finance_lease_liability: hiddenFinanceLeaseLiability,
      uncommenced_lease_commitments: uncommencedLeaseCommitments,
    });
    basisBDebt = lease.adjusted_debt;
    imputedLeaseInt = lease.imputed_interest;
    leaseAdjEbit = lease.adjusted_ebit;
  } else {
    basisBDebt = r(input.headline_debt);
    imputedLeaseInt = 0;
    leaseAdjEbit = r(input.ebit);
  }

  const basisB = computeAccountingRatios({
    revenue: input.revenue,
    ebit: input.ebit,
    net_income: input.net_income,
    depreciation: input.depreciation,
    interest_expense: input.interest_expense,
    tax_rate: input.tax_rate,
    book_equity: input.book_equity,
    total_debt: basisBDebt,
    cash: input.cash,
    short_term_investments: shortTermInvestments,
    current_assets: input.current_assets,
    accounts_receivable: input.accounts_receivable,
    current_liabilities: input.current_liabilities,
    capitalized_interest: capitalizedInterest,
    imputed_lease_interest: imputedLeaseInt,
  });

  const roicShift =
    basisA.roic_after_tax_pct !== null && basisB.roic_after_tax_pct !== null
      ? r(basisB.roic_after_tax_pct - basisA.roic_after_tax_pct)
      : null;

  let rdAsset: number | null = null;
  let rdNetAdj: number | null = null;
  let rdEbit: number | null = null;
  let rdMargin: number | null = null;
  let rdIc: number | null = null;
  let rdRoic: number | null = null;

  if (currentRd > 0 || pastRdByYear.length > 0) {
    const rd = computeRdCapitalization({
      current_rd: currentRd,
      past_rd_by_year: pastRdByYear,
      amort_life: rdAmortLife,
      stated_ebit: input.ebit,
      stated_book_equity: input.book_equity,
    });
    rdAsset = rd.unamortized_research_asset;
    rdNetAdj = rd.net_rd_adjustment;
    rdEbit = rd.adjusted_ebit;
    rdMargin = safeDiv(rd.adjusted_ebit, input.revenue, 100, 2);
    const adjIc = basisB.invested_capital + rd.unamortized_research_asset;
    rdIc = r(adjIc);
    rdRoic = safeDiv(rd.adjusted_ebit * (1 - input.tax_rate), adjIc, 100, 2);
  }

  const fcf = operatingCashFlow - capex;
  const sbcPct = fcf > 1e-12 ? safeDiv(stockBasedComp, fcf, 100, 2) : null;

  let stress: RevenueStressResult | null = null;
  if (variableCosts !== null && fixedCosts !== null) {
    stress = stressTestRevenueShock({
      revenue: input.revenue,
      variable_costs: variableCosts,
      fixed_costs: fixedCosts,
      shock_pct: shockPct,
      interest_expense: input.interest_expense,
      capitalized_interest: capitalizedInterest,
      imputed_lease_interest: imputedLeaseInt,
    });
  }

  return {
    roe_pct: basisB.roe_pct,
    operating_margin_pct: basisB.operating_margin_pct,
    basis_a_debt: r(input.headline_debt),
    basis_a_net_debt: basisA.net_debt,
    basis_a_invested_capital: basisA.invested_capital,
    basis_a_roic_after_tax_pct: basisA.roic_after_tax_pct,
    basis_a_debt_to_ebitda: basisA.debt_to_ebitda,
    basis_b_debt: basisBDebt,
    basis_b_net_debt: basisB.net_debt,
    basis_b_invested_capital: basisB.invested_capital,
    basis_b_roic_after_tax_pct: basisB.roic_after_tax_pct,
    basis_b_capital_turnover: basisB.capital_turnover,
    basis_b_debt_to_ebitda: basisB.debt_to_ebitda,
    roic_basis_shift_pp: roicShift,
    imputed_lease_interest: imputedLeaseInt,
    lease_adjusted_ebit: leaseAdjEbit,
    uncommenced_lease_commitments: r(uncommencedLeaseCommitments),
    gross_interest_coverage: basisB.interest_coverage,
    all_in_interest: basisB.all_in_interest,
    all_in_interest_coverage: basisB.all_in_interest_coverage,
    current_ratio: basisB.current_ratio,
    quick_ratio: basisB.quick_ratio,
    headline_fcf: r(fcf),
    sbc_adjusted_fcf: r(fcf - stockBasedComp),
    rsu_tax_adjusted_fcf: r(fcf - rsuTaxWithholdings),
    sbc_pct_of_fcf: sbcPct,
    rd_research_asset: rdAsset,
    rd_net_ebit_adjustment: rdNetAdj,
    rd_adjusted_ebit: rdEbit,
    rd_adjusted_operating_margin_pct: rdMargin,
    rd_adjusted_invested_capital: rdIc,
    rd_adjusted_roic_after_tax_pct: rdRoic,
    stress_shock_pct: stress ? stress.shock_pct : null,
    stressed_revenue: stress ? stress.stressed_revenue : null,
    stressed_ebit: stress ? stress.stressed_ebit : null,
    stressed_ebit_change_pct: stress ? stress.ebit_change_pct : null,
    stressed_operating_margin_pct: stress ? stress.stressed_operating_margin_pct : null,
    degree_of_operating_leverage: stress ? stress.degree_of_operating_leverage : null,
    stressed_gross_interest_coverage: stress ? stress.stressed_gross_interest_coverage : null,
    stressed_all_in_interest_coverage: stress ? stress.stressed_all_in_interest_coverage : null,
    stress_breaks_operating_profit: stress ? stress.breaks_operating_profit : null,
    stress_breaks_all_in_coverage: stress ? stress.breaks_all_in_coverage : null,
  };
}

// ---------------------------------------------------------------------------
// Unified browser-side dispatcher matching `visuals/calculators.py`
// ---------------------------------------------------------------------------

export function computeLocalClass1Finance(
  operation: Class1LocalOperation,
  params: Record<string, unknown>,
): Record<string, unknown> {
  switch (operation) {
    case "simple_pnl":
      return { ...computeSimplePnl(params as unknown as SimplePnlInput) };
    case "revenue_stress":
      return { ...computeRevenueStress(params as unknown as RevenueStressInput) };
    case "income_statement":
      return { ...computeIncomeStatement(params as unknown as IncomeStatementInput) };
    case "balance_sheet":
      return { ...computeBalanceSheet(params as unknown as BalanceSheetInput) };
    case "cash_flow_statement":
      return { ...computeCashFlowStatement(params as unknown as CashFlowStatementInput) };
    case "rd_capitalization":
      return { ...computeRdCapitalization(params as unknown as RdCapitalizationInput) };
    case "lease_capitalization":
      return { ...computeLeaseCapitalization(params as unknown as LeaseCapitalizationInput) };
    case "accounting_ratios":
      return { ...computeAccountingRatios(params as unknown as AccountingRatiosInput) };
    case "lab1_1_cash_check":
      return { ...computeLab11CashCheck(params as unknown as Lab11CashCheckInput) };
    case "lab1_2_stress_test":
      return { ...stressTestRevenueShock(params as unknown as Lab12StressTestInput) };
    case "lab1_2_screen":
      return { ...computeLab12Screen(params as unknown as Lab12ScreenInput) };
    default:
      throw new Error(`Unsupported local Class 1 finance operation: ${String(operation)}`);
  }
}
