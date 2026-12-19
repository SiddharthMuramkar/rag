"""Audited real-company filing baselines ($M) for Class 1 lessons (zero placeholders)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class StatementBaseline:
    """Audited FY2019 three-statement baseline ($M) from content/datasets/real_statements.json."""

    ticker: str
    name: str
    filing_label: str
    revenue: float
    cogs: float
    sga: float
    depreciation: float
    interest_expense: float
    tax_rate: float
    cash: float
    accounts_receivable: float
    inventory: float
    other_current_assets: float
    ppe_net: float
    intangibles: float
    goodwill: float
    accounts_payable: float
    deferred_revenue: float
    short_term_debt: float
    other_current_liabilities: float
    long_term_debt: float
    other_long_term_liabilities: float
    amortization: float
    stock_based_comp: float
    delta_ncwc: float
    capex: float
    debt_issued: float
    equity_issued: float
    dividends: float
    buybacks: float
    variable_cost_share: float
    lease_imputed_interest: float


@dataclass(frozen=True)
class CleanupBaseline:
    """Audited R&D and operating lease baseline ($M) for accounting cleanup macro."""

    ticker: str
    name: str
    filing_label: str
    current_rd: float
    past_rd_by_year: tuple[float, ...]
    stated_ebit: float
    stated_book_equity: float
    stated_debt: float
    cash: float
    lease_commitments: tuple[float, ...]
    current_lease_expense: float
    reported_lease_liability: float
    default_cost_of_debt_pct: float


STATEMENT_BASELINES: dict[str, StatementBaseline] = {
    "KO": StatementBaseline(
        ticker="KO",
        name="The Coca-Cola Company",
        filing_label="FY2019 Form 10-K ($M)",
        revenue=37266.0,
        cogs=14619.0,
        sga=12561.0,
        depreciation=1365.0,
        interest_expense=946.0,
        tax_rate=0.167,
        cash=11175.0,
        accounts_receivable=3971.0,
        inventory=3379.0,
        other_current_assets=1886.0,
        ppe_net=10838.0,
        intangibles=38368.0,
        goodwill=16764.0,
        accounts_payable=11312.0,
        deferred_revenue=0.0,
        short_term_debt=15247.0,
        other_current_liabilities=414.0,
        long_term_debt=27516.0,
        other_long_term_liabilities=10794.0,
        amortization=0.0,
        stock_based_comp=201.0,
        delta_ncwc=-128.0,
        capex=2054.0,
        debt_issued=0.0,
        equity_issued=0.0,
        dividends=6845.0,
        buybacks=1103.0,
        variable_cost_share=0.52,
        lease_imputed_interest=48.0,
    ),
    "NFLX": StatementBaseline(
        ticker="NFLX",
        name="Netflix, Inc.",
        filing_label="FY2019 Form 10-K ($M)",
        revenue=20156.45,
        cogs=12440.21,
        sga=5111.98,
        depreciation=103.58,
        interest_expense=626.02,
        tax_rate=0.095,
        cash=5018.44,
        accounts_receivable=0.0,
        inventory=0.0,
        other_current_assets=1160.07,
        ppe_net=3292.64,
        intangibles=24504.57,
        goodwill=0.0,
        accounts_payable=0.0,
        deferred_revenue=924.75,
        short_term_debt=0.0,
        other_current_liabilities=5930.95,
        long_term_debt=19537.86,
        other_long_term_liabilities=0.0,
        amortization=9216.25,
        stock_based_comp=405.38,
        delta_ncwc=13916.68,
        capex=253.04,
        debt_issued=4469.31,
        equity_issued=0.0,
        dividends=0.0,
        buybacks=0.0,
        variable_cost_share=0.25,
        lease_imputed_interest=112.0,
    ),
    "PTON": StatementBaseline(
        ticker="PTON",
        name="Peloton Interactive, Inc.",
        filing_label="FY2019 Form S-1 ($M)",
        revenue=915.0,
        cogs=531.4,
        sga=579.2,
        depreciation=21.7,
        interest_expense=0.0,
        tax_rate=0.0,
        cash=378.1,
        accounts_receivable=0.0,
        inventory=136.6,
        other_current_assets=67.0,
        ppe_net=282.8,
        intangibles=0.0,
        goodwill=0.0,
        accounts_payable=92.2,
        deferred_revenue=90.8,
        short_term_debt=0.0,
        other_current_liabilities=107.8,
        long_term_debt=0.0,
        other_long_term_liabilities=171.2,
        amortization=0.0,
        stock_based_comp=89.5,
        delta_ncwc=24.2,
        capex=83.0,
        debt_issued=0.0,
        equity_issued=417.2,
        dividends=0.0,
        buybacks=0.0,
        variable_cost_share=0.58,
        lease_imputed_interest=14.0,
    ),
}

CLEANUP_BASELINES: dict[str, CleanupBaseline] = {
    "AMGN": CleanupBaseline(
        ticker="AMGN",
        name="Amgen Inc.",
        filing_label="FY2019 Form 10-K ($M, Damodaran R&D case)",
        current_rd=4116.0,
        past_rd_by_year=(3840.0, 3737.0, 3562.0, 3840.0, 4070.0),
        stated_ebit=9665.0,
        stated_book_equity=9673.0,
        stated_debt=29903.0,
        cash=8911.0,
        lease_commitments=(165.0, 152.0, 138.0, 121.0, 108.0),
        current_lease_expense=172.0,
        reported_lease_liability=602.0,
        default_cost_of_debt_pct=4.5,
    ),
    "NVDA": CleanupBaseline(
        ticker="NVDA",
        name="NVIDIA Corporation",
        filing_label="FY2026 Form 10-K ($M)",
        current_rd=18497.0,
        past_rd_by_year=(3924.0, 5268.0, 7339.0, 8675.0, 12914.0),
        stated_ebit=130387.0,
        stated_book_equity=157293.0,
        stated_debt=11412.0,
        cash=62556.0,
        lease_commitments=(680.0, 650.0, 610.0, 560.0, 520.0),
        current_lease_expense=705.0,
        reported_lease_liability=2944.0,
        default_cost_of_debt_pct=4.4,
    ),
}
