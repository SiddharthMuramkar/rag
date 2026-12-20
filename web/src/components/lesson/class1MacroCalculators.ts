/**
 * 60 fps deterministic browser mirrors for all 6 Class 1 Visual macros:
 * - `surf.clinic_scenario`     (`visuals/builders/clinic.py`)
 * - `surf.accrual_vs_cash`     (`visuals/builders/accrual.py`)
 * - `surf.three_statements`    (`visuals/builders/statements.py`)
 * - `surf.statement_sorter`    (`visuals/builders/sorter.py`)
 * - `surf.accounting_cleanup`  (`visuals/builders/cleanup.py`)
 * - `surf.ratio_stress`        (`visuals/builders/ratios.py`)
 */

import type { LocalVisualCalculator } from "@/components/visuals";
import type { DataModelEntry, DataModelValue } from "@/generated/visuals";
import {
  CLEANUP_BASELINES,
  RATIO_PROFILES,
  SORTER_PRESETS,
  STATEMENT_BASELINES,
  type CleanupCompany,
  type RatioCompany,
  type SorterPreset,
  type StatementBaseline,
  type StatementCompany,
} from "@/lib/finance/class1MacroBaselines";
import {
  computeAccountingRatios,
  computeBalanceSheet,
  computeCashFlowStatement,
  computeIncomeStatement,
  computeLeaseCapitalization,
  computeRdCapitalization,
  computeRevenueStress,
  computeSimplePnl,
  roundHalfToEven,
} from "@/lib/finance/class1Math";

const QUARTER_REVENUES = [30000, 35000, 40000, 45000] as const;
const QUARTER_OPEX = [12000, 14000, 16000, 18000] as const;

const CLEANUP_DEFAULT_KD_VALUES = new Set<number>([
  CLEANUP_BASELINES.AMGN.default_cost_of_debt_pct,
  CLEANUP_BASELINES.JWN.default_cost_of_debt_pct,
  CLEANUP_BASELINES.NVDA.default_cost_of_debt_pct,
]);

const PEER_COMPUTED_PATHS = [
  "/computed/peer_revenue",
  "/computed/peer_operating_income",
  "/computed/peer_net_income",
  "/computed/peer_operating_cash_flow",
  "/computed/peer_free_cash_flow",
  "/computed/peer_cash",
  "/computed/peer_total_assets",
  "/computed/peer_mezzanine_equity",
  "/computed/peer_book_equity",
] as const;

function readNonNegativeNum(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: number,
): number {
  const raw = inputs[path] ?? dataModel.get(path);
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  return fallback;
}

function readSignedNum(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = inputs[path] ?? dataModel.get(path);
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= min && raw <= max) {
    return raw;
  }
  return fallback;
}

function readBool(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: boolean,
): boolean {
  const raw = inputs[path] ?? dataModel.get(path);
  return typeof raw === "boolean" ? raw : fallback;
}

function readUpperString(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: string,
): string {
  const raw = inputs[path] ?? dataModel.get(path);
  return typeof raw === "string" && raw.trim() ? raw.trim().toUpperCase() : fallback;
}

function formatCommaFixed(value: number, fractionDigits: number): string {
  const rounded = roundHalfToEven(value, fractionDigits);
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(rounded);
}

function formatFixed(value: number, fractionDigits: number): string {
  return roundHalfToEven(value, fractionDigits).toFixed(fractionDigits);
}

/** 60 fps local browser mirror of `visuals/builders/clinic.py`. */
export const computeClinicSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const startingCash = readNonNegativeNum(inputs, dataModel, "/inputs/starting_cash", 100000);
    const bankLoan = readNonNegativeNum(inputs, dataModel, "/inputs/bank_loan", 0);
    const cashSales = readNonNegativeNum(inputs, dataModel, "/inputs/cash_sales", 10000);
    const billedInvoice = readNonNegativeNum(inputs, dataModel, "/inputs/billed_invoice", 20000);
    const variableCosts = readNonNegativeNum(inputs, dataModel, "/inputs/variable_costs", 0);
    const operatingExpenses = readNonNegativeNum(inputs, dataModel, "/inputs/operating_expenses", 12000);
    const equipmentPurchase = readNonNegativeNum(inputs, dataModel, "/inputs/equipment_purchase", 15000);
    const collectInvoice = readBool(inputs, dataModel, "/inputs/collect_invoice", false);

    const pnl = computeSimplePnl({
      revenue: cashSales + billedInvoice,
      variable_costs: variableCosts,
      fixed_costs: operatingExpenses,
      tax_rate: 0,
    });
    const accountsReceivable = collectInvoice ? 0 : billedInvoice;
    const cf = computeCashFlowStatement({
      net_income: pnl.net_profit,
      delta_ncwc: accountsReceivable,
      capex: equipmentPurchase,
      debt_issued: bankLoan,
    });
    const endingCash = roundHalfToEven(startingCash + cf.change_in_cash, 2);
    const bs = computeBalanceSheet({
      cash: endingCash,
      accounts_receivable: accountsReceivable,
      ppe_net: equipmentPurchase,
      long_term_debt: bankLoan,
      book_equity: roundHalfToEven(startingCash + pnl.net_profit, 2),
    });

    return [
      { path: "/computed/revenue", value: pnl.revenue },
      { path: "/computed/contribution_margin", value: pnl.contribution_margin },
      { path: "/computed/breakeven_revenue", value: pnl.breakeven_revenue ?? 0 },
      { path: "/computed/net_income", value: pnl.net_profit },
      { path: "/computed/accounts_receivable", value: bs.accounts_receivable },
      { path: "/computed/operating_cash_flow", value: cf.operating_cash_flow },
      { path: "/computed/investing_cash_flow", value: cf.investing_cash_flow },
      { path: "/computed/financing_cash_flow", value: cf.financing_cash_flow },
      { path: "/computed/change_in_cash", value: cf.change_in_cash },
      { path: "/computed/ending_cash", value: endingCash },
      { path: "/computed/total_assets", value: bs.total_assets },
      { path: "/computed/total_liabilities", value: bs.total_liabilities },
      { path: "/computed/book_equity", value: bs.book_equity },
      { path: "/computed/bs_balanced", value: bs.balances },
    ];
  } catch {
    return null;
  }
};

/** 60 fps local browser mirror of `visuals/builders/accrual.py`. */
export const computeAccrualSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const upfrontEquipment = readNonNegativeNum(inputs, dataModel, "/inputs/upfront_equipment", 15000);
    const rawLag =
      inputs["/inputs/collection_lag_quarters"] ?? dataModel.get("/inputs/collection_lag_quarters");
    const lag = rawLag === 0 || rawLag === "0" ? 0 : 1;
    const quarterlyDep = upfrontEquipment / 4;
    let priorAr = 0;
    const niList: number[] = [];
    const fcfList: number[] = [];

    for (let i = 0; i < QUARTER_REVENUES.length; i += 1) {
      const rev = QUARTER_REVENUES[i]!;
      const opex = QUARTER_OPEX[i]!;
      const endingAr = lag === 1 && i < 3 ? rev * 0.5 : 0;
      const deltaAr = endingAr - priorAr;
      priorAr = endingAr;
      const capex = i === 0 ? upfrontEquipment : 0;

      const pnl = computeIncomeStatement({
        revenue: rev,
        cogs: 0,
        sga: opex,
        depreciation: quarterlyDep,
        tax_rate: 0,
      });
      const cf = computeCashFlowStatement({
        net_income: pnl.net_income,
        depreciation: quarterlyDep,
        delta_ncwc: deltaAr,
        capex,
      });
      niList.push(pnl.net_income);
      fcfList.push(cf.free_cash_flow);
    }

    const cumNi = roundHalfToEven(
      niList.reduce((acc, v) => acc + v, 0),
      2,
    );
    const cumFcf = roundHalfToEven(
      fcfList.reduce((acc, v) => acc + v, 0),
      2,
    );

    return [
      { path: "/computed/q1_net_income", value: niList[0]! },
      { path: "/computed/q2_net_income", value: niList[1]! },
      { path: "/computed/q3_net_income", value: niList[2]! },
      { path: "/computed/q4_net_income", value: niList[3]! },
      { path: "/computed/q1_fcf", value: fcfList[0]! },
      { path: "/computed/q2_fcf", value: fcfList[1]! },
      { path: "/computed/q3_fcf", value: fcfList[2]! },
      { path: "/computed/q4_fcf", value: fcfList[3]! },
      { path: "/computed/cum_net_income", value: cumNi },
      { path: "/computed/cum_fcf", value: cumFcf },
    ];
  } catch {
    return null;
  }
};

function computeCompanyStatements(base: StatementBaseline, revenueDeltaPct: number) {
  const scale = 1 + revenueDeltaPct / 100;
  const rev = base.revenue * scale;
  const cogs = base.cogs * (1 + (revenueDeltaPct / 100) * base.variable_cost_share);
  const isRes = computeIncomeStatement({
    revenue: rev,
    cogs,
    sga: base.sga,
    rd: base.rd,
    interest_expense: base.interest_expense,
    non_operating_income: base.non_operating_income,
    tax_rate: base.tax_rate,
  });
  const bsRes = computeBalanceSheet({
    cash: base.cash,
    short_term_investments: base.short_term_investments,
    accounts_receivable: base.accounts_receivable,
    inventory: base.inventory,
    other_current_assets: base.other_current_assets,
    ppe_net: base.ppe_net,
    intangibles: base.intangibles,
    goodwill: base.goodwill,
    other_noncurrent_assets: base.other_noncurrent_assets,
    accounts_payable: base.accounts_payable,
    deferred_revenue: base.deferred_revenue,
    short_term_debt: base.short_term_debt,
    other_current_liabilities: base.other_current_liabilities,
    long_term_debt: base.long_term_debt,
    other_long_term_liabilities: base.other_long_term_liabilities,
    mezzanine_equity: base.mezzanine_equity,
  });
  const cfRes = computeCashFlowStatement({
    net_income: isRes.net_income,
    depreciation: base.depreciation,
    amortization: base.amortization,
    stock_based_comp: base.stock_based_comp,
    delta_ncwc: base.delta_ncwc,
    other_operating_cash: base.other_operating_cash,
    capex: base.capex,
    debt_issued: base.debt_issued,
    equity_issued: base.equity_issued,
    dividends: base.dividends,
    buybacks: base.buybacks,
  });
  return { isRes, bsRes, cfRes };
}

/** 60 fps local browser mirror of `visuals/builders/statements.py`. */
export const computeThreeStatementsSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const rawCompany = readUpperString(inputs, dataModel, "/inputs/company", "KO");
    if (!(rawCompany in STATEMENT_BASELINES)) return null;
    const company = rawCompany as StatementCompany;

    const rawCompare = readUpperString(inputs, dataModel, "/inputs/compare_with", "NONE");
    if (rawCompare !== "NONE" && !(rawCompare in STATEMENT_BASELINES)) return null;

    const revenueDeltaPct = readSignedNum(
      inputs,
      dataModel,
      "/inputs/revenue_delta_pct",
      0,
      -100,
      1000,
    );

    const { isRes, bsRes, cfRes } = computeCompanyStatements(
      STATEMENT_BASELINES[company],
      revenueDeltaPct,
    );

    const entries: DataModelEntry[] = [
      { path: "/computed/revenue", value: isRes.revenue },
      { path: "/computed/operating_income", value: isRes.operating_income },
      { path: "/computed/net_income", value: isRes.net_income },
      { path: "/computed/operating_cash_flow", value: cfRes.operating_cash_flow },
      { path: "/computed/free_cash_flow", value: cfRes.free_cash_flow },
      { path: "/computed/cash", value: bsRes.cash_and_short_term_investments },
      { path: "/computed/total_assets", value: bsRes.total_assets },
      { path: "/computed/total_liabilities", value: bsRes.total_liabilities },
      { path: "/computed/mezzanine_equity", value: bsRes.mezzanine_equity },
      { path: "/computed/book_equity", value: bsRes.book_equity },
      { path: "/computed/bs_balanced", value: bsRes.balances },
    ];

    const hasPeer = rawCompare !== "NONE" && rawCompare !== company;
    if (hasPeer) {
      const peer = computeCompanyStatements(
        STATEMENT_BASELINES[rawCompare as StatementCompany],
        0,
      );
      entries.push(
        { path: "/computed/peer_revenue", value: peer.isRes.revenue },
        { path: "/computed/peer_operating_income", value: peer.isRes.operating_income },
        { path: "/computed/peer_net_income", value: peer.isRes.net_income },
        { path: "/computed/peer_operating_cash_flow", value: peer.cfRes.operating_cash_flow },
        { path: "/computed/peer_free_cash_flow", value: peer.cfRes.free_cash_flow },
        { path: "/computed/peer_cash", value: peer.bsRes.cash_and_short_term_investments },
        { path: "/computed/peer_total_assets", value: peer.bsRes.total_assets },
        { path: "/computed/peer_mezzanine_equity", value: peer.bsRes.mezzanine_equity },
        { path: "/computed/peer_book_equity", value: peer.bsRes.book_equity },
      );
    } else if (dataModel.has("/computed/peer_revenue")) {
      for (const peerPath of PEER_COMPUTED_PATHS) {
        entries.push({ path: peerPath, value: null });
      }
    }

    return entries;
  } catch {
    return null;
  }
};

/** 60 fps local browser mirror of `visuals/builders/sorter.py`. */
export const computeStatementSorterSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const rawPreset = readUpperString(inputs, dataModel, "/inputs/preset", "KO");
    const hasNflxCards = "/inputs/card_interest" in inputs || dataModel.has("/inputs/card_interest");
    const hasKoCards = "/inputs/card_cogs" in inputs || dataModel.has("/inputs/card_cogs");

    let activePreset: SorterPreset;
    if (hasNflxCards && !hasKoCards) {
      activePreset = "NFLX";
    } else if (hasKoCards && !hasNflxCards) {
      activePreset = "KO";
    } else if (rawPreset === "KO" || rawPreset === "NFLX") {
      activePreset = rawPreset;
    } else {
      return null;
    }

    const items = SORTER_PRESETS[activePreset];
    let sortedCount = 0;
    let correctCount = 0;

    for (const item of items) {
      const rawChosen = inputs[item.input_path] ?? dataModel.get(item.input_path);
      const chosen = typeof rawChosen === "string" ? rawChosen : "";
      if (chosen) {
        sortedCount += 1;
        if (chosen === item.expected_bucket) {
          correctCount += 1;
        }
      }
    }

    const totalCards = items.length;
    const accuracyPct =
      sortedCount > 0 ? roundHalfToEven((correctCount / sortedCount) * 100, 2) : 0;

    let feedback: string;
    if (sortedCount === 0) {
      feedback =
        `Assign each ${activePreset} filing line item: flow of earned revenue/costs goes to Income Statement, ` +
        "point-in-time stocks go to Balance Sheet, and bank cash movements go to Cash Flow Statement.";
    } else if (correctCount === totalCards) {
      feedback = `All ${totalCards} ${activePreset} line items are placed in the right financial statement.`;
    } else {
      feedback =
        `${correctCount} of ${sortedCount} placed items match the ${activePreset} Form 10-K. ` +
        "Check whether each line measures a period flow, a point-in-time balance, or a cash check.";
    }

    return [
      { path: "/computed/sorted_count", value: sortedCount },
      { path: "/computed/correct_count", value: correctCount },
      { path: "/computed/total_cards", value: totalCards },
      { path: "/computed/accuracy_pct", value: accuracyPct },
      { path: "/annotations/sorter_feedback", value: feedback },
    ];
  } catch {
    return null;
  }
};

/** 60 fps local browser mirror of `visuals/builders/cleanup.py`. */
export const computeAccountingCleanupSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const rawCompany = readUpperString(inputs, dataModel, "/inputs/company", "AMGN");
    if (!(rawCompany in CLEANUP_BASELINES)) return null;
    const base = CLEANUP_BASELINES[rawCompany as CleanupCompany];

    const rawLife = inputs["/inputs/amort_life"] ?? dataModel.get("/inputs/amort_life");
    const amortLife =
      typeof rawLife === "number" && Number.isFinite(rawLife) && rawLife >= 1 && rawLife <= 50
        ? Math.trunc(rawLife)
        : 5;

    const rawKd = inputs["/inputs/cost_of_debt_pct"] ?? dataModel.get("/inputs/cost_of_debt_pct");
    const costOfDebtPct =
      typeof rawKd === "number" &&
      Number.isFinite(rawKd) &&
      rawKd > 0 &&
      rawKd <= 1000 &&
      !CLEANUP_DEFAULT_KD_VALUES.has(rawKd)
        ? rawKd
        : base.default_cost_of_debt_pct;

    const postAsc842 = readBool(inputs, dataModel, "/inputs/post_asc842", true);

    let researchAsset = 0;
    let rdCurrentAmort = 0;
    let rdNetAdj = 0;
    let rdAdjEbit = base.stated_ebit;
    let adjEquity = base.stated_book_equity;

    if (base.current_rd > 0 || base.past_rd_by_year.length > 0) {
      const rd = computeRdCapitalization({
        current_rd: base.current_rd,
        past_rd_by_year: base.past_rd_by_year,
        amort_life: amortLife,
        stated_ebit: base.stated_ebit,
        stated_book_equity: base.stated_book_equity,
      });
      researchAsset = rd.unamortized_research_asset;
      rdCurrentAmort = rd.current_amortization;
      rdNetAdj = rd.net_rd_adjustment;
      rdAdjEbit = rd.adjusted_ebit;
      adjEquity = rd.adjusted_book_equity;
    }

    const hasLeases = base.lease_commitments.length > 0 || base.reported_lease_liability > 0;
    let leasePv = 0;
    let leaseEbitUplift = 0;
    let leaseAdjDebt = base.stated_debt;

    if (hasLeases) {
      const lease = computeLeaseCapitalization({
        annual_commitments: base.lease_commitments,
        pre_tax_cost_of_debt_pct: costOfDebtPct,
        stated_debt: base.stated_debt,
        stated_ebit: base.stated_ebit,
        current_lease_expense: base.current_lease_expense,
        thereafter_commitment: base.thereafter_commitment,
        post_asc842: postAsc842,
        stated_debt_includes_operating_leases: postAsc842,
        reported_operating_lease_liability: postAsc842 ? base.reported_lease_liability : null,
      });
      leasePv = lease.pv_leases;
      leaseEbitUplift = lease.ebit_uplift;
      leaseAdjDebt = lease.adjusted_debt;
    }

    const combinedEbit = roundHalfToEven(rdAdjEbit + leaseEbitUplift, 2);
    const statedIc = roundHalfToEven(base.stated_book_equity + base.stated_debt - base.cash, 2);
    const rdOnlyIc = roundHalfToEven(adjEquity + base.stated_debt - base.cash, 2);
    const adjustedIc = roundHalfToEven(adjEquity + leaseAdjDebt - base.cash, 2);
    const statedRoic = statedIc > 0 ? roundHalfToEven((base.stated_ebit / statedIc) * 100, 2) : 0;
    const rdOnlyRoic = rdOnlyIc > 0 ? roundHalfToEven((rdAdjEbit / rdOnlyIc) * 100, 2) : 0;
    const adjustedRoic =
      adjustedIc > 0 ? roundHalfToEven((combinedEbit / adjustedIc) * 100, 2) : 0;

    let regimeNote: string;
    if (!hasLeases) {
      regimeNote =
        `${base.ticker} exhibit models R&D capitalization only (no operating lease schedule in this case). ` +
        `Capitalizing R&D over ${amortLife} yrs creates a $${formatCommaFixed(researchAsset, 1)}M Research Asset and ` +
        `adds +$${formatCommaFixed(rdNetAdj, 1)}M to EBIT.`;
    } else if (postAsc842) {
      regimeNote =
        `Post-ASC 842 active: ${base.ticker}'s operating lease liability ($${formatCommaFixed(base.reported_lease_liability, 0)}M) ` +
        `is already inside stated debt ($${formatCommaFixed(base.stated_debt, 0)}M), so we add zero duplicate debt and only ` +
        `reclassify +$${formatCommaFixed(leaseEbitUplift, 1)}M lease interest out of operating expenses. Capitalizing R&D over ` +
        `${amortLife} yrs creates a $${formatCommaFixed(researchAsset, 1)}M Research Asset.`;
    } else {
      regimeNote =
        `Pre-ASC 842 mode: PV of lease commitments ($${formatCommaFixed(leasePv, 1)}M) is capitalized onto debt ` +
        `(total debt rises to $${formatCommaFixed(leaseAdjDebt, 1)}M). Capitalizing R&D adds $${formatCommaFixed(researchAsset, 1)}M ` +
        `to Book Equity and +$${formatCommaFixed(rdNetAdj, 1)}M to EBIT.`;
    }

    return [
      { path: "/computed/stated_research_asset", value: 0 },
      { path: "/computed/research_asset", value: researchAsset },
      { path: "/computed/rd_current_amort", value: rdCurrentAmort },
      { path: "/computed/rd_net_ebit_adj", value: rdNetAdj },
      { path: "/computed/rd_adjusted_ebit", value: rdAdjEbit },
      { path: "/computed/rd_only_roic_pretax_pct", value: rdOnlyRoic },
      { path: "/computed/lease_pv", value: leasePv },
      { path: "/computed/lease_ebit_uplift", value: leaseEbitUplift },
      { path: "/computed/stated_ebit", value: base.stated_ebit },
      { path: "/computed/combined_adjusted_ebit", value: combinedEbit },
      { path: "/computed/stated_book_equity", value: base.stated_book_equity },
      { path: "/computed/adjusted_book_equity", value: adjEquity },
      { path: "/computed/stated_debt", value: base.stated_debt },
      { path: "/computed/adjusted_debt", value: leaseAdjDebt },
      { path: "/computed/stated_roic_pretax_pct", value: statedRoic },
      { path: "/computed/adjusted_roic_pretax_pct", value: adjustedRoic },
      { path: "/annotations/cleanup_note", value: regimeNote },
    ];
  } catch {
    return null;
  }
};

/** 60 fps local browser mirror of `visuals/builders/ratios.py`. */
export const computeRatioStressSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const rawCompany = readUpperString(inputs, dataModel, "/inputs/company", "KO");
    if (!(rawCompany in RATIO_PROFILES)) return null;
    const profile = RATIO_PROFILES[rawCompany as RatioCompany];

    const shockPct = readSignedNum(inputs, dataModel, "/inputs/revenue_shock_pct", 0, -100, 100);
    const bumpBps = readSignedNum(
      inputs,
      dataModel,
      "/inputs/interest_rate_bump_bps",
      0,
      0,
      10000,
    );

    const shared = {
      depreciation: profile.depreciation,
      tax_rate: profile.tax_rate,
      book_equity: profile.book_equity,
      total_debt: profile.total_debt,
      cash: profile.cash,
      short_term_investments: profile.short_term_investments,
      capitalized_interest: profile.capitalized_interest,
      imputed_lease_interest: profile.lease_interest,
    };

    const base = computeAccountingRatios({
      revenue: profile.revenue,
      ebit: profile.ebit,
      net_income: profile.net_income,
      interest_expense: profile.stated_interest,
      ...shared,
    });

    const stressedInt = profile.stated_interest + profile.total_debt * (bumpBps / 10000);
    const stress = computeRevenueStress({
      revenue: profile.revenue,
      variable_costs: profile.variable_costs,
      fixed_costs: profile.fixed_costs,
      shock_pct: shockPct,
      interest_expense: stressedInt,
      capitalized_interest: profile.capitalized_interest,
      imputed_lease_interest: profile.lease_interest,
    });

    const taxable = stress.stressed_ebit - stressedInt;
    const stressedNi = taxable - Math.max(0, taxable * profile.tax_rate);
    const stressed = computeAccountingRatios({
      revenue: stress.stressed_revenue,
      ebit: stress.stressed_ebit,
      net_income: stressedNi,
      interest_expense: stressedInt,
      ...shared,
    });

    const baseCov = base.all_in_interest_coverage ?? 0;
    const stressedCov = stress.stressed_all_in_interest_coverage ?? 0;
    const shockInt = roundHalfToEven(shockPct, 0);
    const shockLabel = `${shockInt >= 0 ? "+" : ""}${shockInt}%`;
    const bumpLabel = `+${roundHalfToEven(bumpBps, 0)} bps`;

    const note =
      profile.ticker === "CMG" && base.interest_coverage === null
        ? `CMG carries $0 financial debt (stated coverage = N/A), but $5,075.8M of ASC 842 restaurant leases ` +
          `imply $${formatCommaFixed(profile.lease_interest, 2)}M lease interest -> All-In Coverage is ${formatFixed(stressedCov, 2)}x.`
        : `With ${shockLabel} revenue shock and ${bumpLabel} rate bump, ${profile.ticker}'s ` +
          `operating margin moves from ${formatFixed(base.operating_margin_pct ?? 0, 1)}% to ` +
          `${formatFixed(stressed.operating_margin_pct ?? 0, 1)}% and All-In Coverage shifts to ${formatFixed(stressedCov, 2)}x.`;

    return [
      { path: "/computed/base_op_margin_pct", value: base.operating_margin_pct ?? 0 },
      { path: "/computed/base_roic_pct", value: base.roic_after_tax_pct ?? 0 },
      { path: "/computed/base_all_in_coverage", value: baseCov },
      {
        path: "/computed/stated_interest_coverage",
        value: base.interest_coverage !== null ? base.interest_coverage : "N/A",
      },
      { path: "/computed/stressed_op_margin_pct", value: stressed.operating_margin_pct ?? 0 },
      { path: "/computed/stressed_roic_pct", value: stressed.roic_after_tax_pct ?? 0 },
      { path: "/computed/stressed_all_in_coverage", value: stressedCov },
      {
        path: "/computed/stressed_debt_to_ebitda",
        value: stressed.debt_to_ebitda !== null ? stressed.debt_to_ebitda : "N/A",
      },
      {
        path: "/computed/degree_of_operating_leverage",
        value: stress.degree_of_operating_leverage ?? 0,
      },
      { path: "/annotations/stress_note", value: note },
    ];
  } catch {
    return null;
  }
};

export const CLASS1_MACRO_CALCULATORS: Readonly<Record<string, LocalVisualCalculator>> = {
  "surf.clinic_scenario": computeClinicSurfaceLocal,
  "surf.accrual_vs_cash": computeAccrualSurfaceLocal,
  "surf.three_statements": computeThreeStatementsSurfaceLocal,
  "surf.statement_sorter": computeStatementSorterSurfaceLocal,
  "surf.accounting_cleanup": computeAccountingCleanupSurfaceLocal,
  "surf.ratio_stress": computeRatioStressSurfaceLocal,
};
