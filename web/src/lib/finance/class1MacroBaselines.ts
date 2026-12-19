/**
 * Audited real-company filing baselines ($M) mirrored from
 * `visuals/builders/company_data.py`, `visuals/builders/lab_data.py`,
 * `visuals/builders/ratios.py`, and `visuals/builders/sorter.py`.
 *
 * Parity with `content/datasets/real_statements.json` and
 * `content/datasets/real_world_lab_library.json` is enforced by
 * `web/src/components/lesson/class1MacroSync.test.tsx`.
 */

export type StatementCompany = "KO" | "NFLX" | "PTON";
export type CleanupCompany = "AMGN" | "JWN" | "NVDA";
export type RatioCompany = "KO" | "NFLX" | "CMG";
export type SorterPreset = "KO" | "NFLX";

export interface StatementBaseline {
  readonly ticker: StatementCompany;
  readonly name: string;
  readonly filing_label: string;
  readonly revenue: number;
  readonly cogs: number;
  readonly sga: number;
  readonly depreciation: number;
  readonly cash: number;
  readonly short_term_investments: number;
  readonly accounts_receivable: number;
  readonly inventory: number;
  readonly other_current_assets: number;
  readonly ppe_net: number;
  readonly intangibles: number;
  readonly goodwill: number;
  readonly other_noncurrent_assets: number;
  readonly accounts_payable: number;
  readonly deferred_revenue: number;
  readonly short_term_debt: number;
  readonly other_current_liabilities: number;
  readonly long_term_debt: number;
  readonly other_long_term_liabilities: number;
  readonly mezzanine_equity: number;
  readonly stock_based_comp: number;
  readonly other_operating_cash: number;
  readonly capex: number;
  readonly variable_cost_share: number;
  readonly rd: number;
  readonly interest_expense: number;
  readonly non_operating_income: number;
  readonly tax_rate: number;
  readonly amortization: number;
  readonly delta_ncwc: number;
  readonly debt_issued: number;
  readonly equity_issued: number;
  readonly dividends: number;
  readonly buybacks: number;
}

export const STATEMENT_BASELINES: Readonly<Record<StatementCompany, StatementBaseline>> = {
  KO: {
    ticker: "KO",
    name: "The Coca-Cola Company",
    filing_label: "FY2019 Form 10-K ($M)",
    revenue: 37266,
    cogs: 14619,
    sga: 12561,
    depreciation: 1365,
    cash: 7947,
    short_term_investments: 3228,
    accounts_receivable: 3971,
    inventory: 3379,
    other_current_assets: 1886,
    ppe_net: 10838,
    intangibles: 10002,
    goodwill: 16764,
    other_noncurrent_assets: 28366,
    accounts_payable: 11312,
    deferred_revenue: 0,
    short_term_debt: 15247,
    other_current_liabilities: 414,
    long_term_debt: 27516,
    other_long_term_liabilities: 10794,
    mezzanine_equity: 0,
    stock_based_comp: 201,
    other_operating_cash: -80,
    capex: 2054,
    variable_cost_share: 0.52,
    rd: 0,
    interest_expense: 946,
    non_operating_income: 1646,
    tax_rate: 0.166976,
    amortization: 0,
    delta_ncwc: 0,
    debt_issued: 0,
    equity_issued: 0,
    dividends: 6845,
    buybacks: 1103,
  },
  NFLX: {
    ticker: "NFLX",
    name: "Netflix, Inc.",
    filing_label: "FY2019 Form 10-K ($M)",
    revenue: 20156.447,
    cogs: 12440.213,
    sga: 3566.831,
    depreciation: 103.579,
    cash: 5018.437,
    short_term_investments: 0,
    accounts_receivable: 0,
    inventory: 0,
    other_current_assets: 1160.067,
    ppe_net: 565.221,
    intangibles: 24504.567,
    goodwill: 0,
    other_noncurrent_assets: 2727.42,
    accounts_payable: 674.347,
    deferred_revenue: 924.745,
    short_term_debt: 0,
    other_current_liabilities: 5256.604,
    long_term_debt: 14759.26,
    other_long_term_liabilities: 4778.599,
    mezzanine_equity: 0,
    stock_based_comp: 405.376,
    other_operating_cash: -562.76,
    capex: 253.035,
    variable_cost_share: 0.25,
    rd: 1545.149,
    interest_expense: 626.023,
    non_operating_income: 84,
    tax_rate: 0.094711,
    amortization: 9216.247,
    delta_ncwc: 13916.683,
    debt_issued: 4469.306,
    equity_issued: 0,
    dividends: 0,
    buybacks: 0,
  },
  PTON: {
    ticker: "PTON",
    name: "Peloton Interactive, Inc.",
    filing_label: "FY2019 Form S-1 ($M)",
    revenue: 915,
    cogs: 531.4,
    sga: 531,
    depreciation: 21.7,
    cash: 162.1,
    short_term_investments: 216,
    accounts_receivable: 18.6,
    inventory: 136.6,
    other_current_assets: 48.4,
    ppe_net: 249.7,
    intangibles: 23.8,
    goodwill: 0,
    other_noncurrent_assets: 9.3,
    accounts_payable: 196.7,
    deferred_revenue: 90.8,
    short_term_debt: 0,
    other_current_liabilities: 3.3,
    long_term_debt: 0,
    other_long_term_liabilities: 171.2,
    mezzanine_equity: 941.1,
    stock_based_comp: 89.5,
    other_operating_cash: -24.3,
    capex: 83,
    variable_cost_share: 0.58,
    rd: 54.8,
    interest_expense: 0,
    non_operating_income: 6.7,
    tax_rate: 0,
    amortization: 0,
    delta_ncwc: 0,
    debt_issued: 0,
    equity_issued: 417.2,
    dividends: 0,
    buybacks: 0,
  },
};

export interface CleanupBaseline {
  readonly ticker: CleanupCompany;
  readonly name: string;
  readonly filing_label: string;
  readonly stated_ebit: number;
  readonly stated_book_equity: number;
  readonly stated_debt: number;
  readonly cash: number;
  readonly current_rd: number;
  readonly past_rd_by_year: readonly number[];
  readonly lease_commitments: readonly number[];
  readonly thereafter_commitment: number;
  readonly current_lease_expense: number | null;
  readonly reported_lease_liability: number;
  readonly default_cost_of_debt_pct: number;
}

export const CLEANUP_BASELINES: Readonly<Record<CleanupCompany, CleanupBaseline>> = {
  AMGN: {
    ticker: "AMGN",
    name: "Amgen Inc.",
    filing_label: "Damodaran 10-Yr R&D Case ($M, session5A#p8)",
    stated_ebit: 5594,
    stated_book_equity: 17869,
    stated_debt: 9784,
    cash: 5668,
    current_rd: 3030,
    past_rd_by_year: [663, 823, 845, 864, 1117, 1655, 2028, 2314, 3366, 3266],
    lease_commitments: [],
    thereafter_commitment: 0,
    current_lease_expense: null,
    reported_lease_liability: 0,
    default_cost_of_debt_pct: 4.5,
  },
  JWN: {
    ticker: "JWN",
    name: "Nordstrom, Inc.",
    filing_label: "FY2019 Form 10-K ($M, Post-ASC 842 Lease Exhibit)",
    stated_ebit: 784,
    stated_book_equity: 979,
    stated_debt: 4795,
    cash: 853,
    current_rd: 0,
    past_rd_by_year: [],
    lease_commitments: [333, 353, 327, 300, 252],
    thereafter_commitment: 1136,
    current_lease_expense: null,
    reported_lease_liability: 2119,
    default_cost_of_debt_pct: 4.7,
  },
  NVDA: {
    ticker: "NVDA",
    name: "NVIDIA Corporation",
    filing_label: "FY2026 Form 10-K ($M)",
    stated_ebit: 130387,
    stated_book_equity: 157293,
    stated_debt: 11412,
    cash: 62556,
    current_rd: 18497,
    past_rd_by_year: [3924, 5268, 7339, 8675, 12914],
    lease_commitments: [493, 485, 457, 381, 314],
    thereafter_commitment: 1494,
    current_lease_expense: null,
    reported_lease_liability: 2944,
    default_cost_of_debt_pct: 4.38,
  },
};

export interface RatioProfile {
  readonly ticker: RatioCompany;
  readonly name: string;
  readonly revenue: number;
  readonly variable_costs: number;
  readonly fixed_costs: number;
  readonly ebit: number;
  readonly net_income: number;
  readonly depreciation: number;
  readonly stated_interest: number;
  readonly lease_interest: number;
  readonly capitalized_interest: number;
  readonly tax_rate: number;
  readonly book_equity: number;
  readonly total_debt: number;
  readonly cash: number;
  readonly short_term_investments: number;
}

export const RATIO_PROFILES: Readonly<Record<RatioCompany, RatioProfile>> = {
  KO: {
    ticker: "KO",
    name: "The Coca-Cola Company",
    revenue: 37266,
    variable_costs: 14133.6,
    fixed_costs: 13046.4,
    ebit: 10086,
    net_income: 8985,
    depreciation: 1365,
    stated_interest: 946,
    lease_interest: 0,
    capitalized_interest: 0,
    tax_rate: 0.166976,
    book_equity: 21098,
    total_debt: 42763,
    cash: 7947,
    short_term_investments: 3228,
  },
  NFLX: {
    ticker: "NFLX",
    name: "Netflix, Inc.",
    revenue: 20156.447,
    variable_costs: 4388.05,
    fixed_costs: 13164.15,
    ebit: 2604.25,
    net_income: 1866.92,
    depreciation: 103.579,
    stated_interest: 626.023,
    lease_interest: 0,
    capitalized_interest: 0,
    tax_rate: 0.094711,
    book_equity: 7582.16,
    total_debt: 14759.26,
    cash: 5018.437,
    short_term_investments: 0,
  },
  CMG: {
    ticker: "CMG",
    name: "Chipotle Mexican Grill, Inc.",
    revenue: 11925.601,
    variable_costs: 5900.744,
    fixed_costs: 4089.059,
    ebit: 1935.798,
    net_income: 1535.761,
    depreciation: 361.382,
    stated_interest: 0,
    lease_interest: 278.15,
    capitalized_interest: 0,
    tax_rate: 0.235757,
    book_equity: 2830.607,
    total_debt: 5075.81,
    cash: 350.545,
    short_term_investments: 698.591,
  },
};

export interface SorterCardAnswer {
  readonly input_path: string;
  readonly expected_bucket: "Income Statement" | "Balance Sheet" | "Cash Flow Statement";
}

export const SORTER_PRESETS: Readonly<Record<SorterPreset, readonly SorterCardAnswer[]>> = {
  KO: [
    { input_path: "/inputs/card_revenues", expected_bucket: "Income Statement" },
    { input_path: "/inputs/card_cogs", expected_bucket: "Income Statement" },
    { input_path: "/inputs/card_receivables", expected_bucket: "Balance Sheet" },
    { input_path: "/inputs/card_lt_debt", expected_bucket: "Balance Sheet" },
    { input_path: "/inputs/card_capex", expected_bucket: "Cash Flow Statement" },
    { input_path: "/inputs/card_dividends", expected_bucket: "Cash Flow Statement" },
  ],
  NFLX: [
    { input_path: "/inputs/card_revenues", expected_bucket: "Income Statement" },
    { input_path: "/inputs/card_interest", expected_bucket: "Income Statement" },
    { input_path: "/inputs/card_deferred_rev", expected_bucket: "Balance Sheet" },
    { input_path: "/inputs/card_content_assets", expected_bucket: "Balance Sheet" },
    { input_path: "/inputs/card_content_adds", expected_bucket: "Cash Flow Statement" },
    { input_path: "/inputs/card_debt_proceeds", expected_bucket: "Cash Flow Statement" },
  ],
};
