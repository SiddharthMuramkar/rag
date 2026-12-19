"""Audited FY2025/FY2026 SEC 10-K baselines ($M) for Class 1 Real-World Lab workspaces."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class LabCompanyBaseline:
    """Audited SEC 10-K financial snapshot ($M) for Real-World Lab workspaces."""

    ticker: str
    name: str
    filing_label: str
    revenue: float
    ebit: float
    net_income: float
    depreciation: float
    ocf: float
    capex: float
    sbc: float
    payout: float
    financial_debt: float
    lease_liabilities: float
    cash_and_st: float
    book_equity: float
    stated_interest: float
    capitalized_interest: float
    lease_imputed_interest: float
    tax_rate: float
    current_rd: float
    past_rd_by_year: tuple[float, ...]
    variable_cost_share: float
    sector_note: str


LAB_COMPANIES: dict[str, LabCompanyBaseline] = {
    "COST": LabCompanyBaseline(
        ticker="COST",
        name="Costco Wholesale Corporation",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=303154.0,
        ebit=11685.0,
        net_income=9226.0,
        depreciation=2420.0,
        ocf=15817.0,
        capex=6435.0,
        sbc=924.0,
        payout=3306.0,
        financial_debt=6162.0,
        lease_liabilities=4019.0,
        cash_and_st=21301.0,
        book_equity=35803.0,
        stated_interest=145.0,
        capitalized_interest=0.0,
        lease_imputed_interest=83.4,
        tax_rate=0.247,
        current_rd=0.0,
        past_rd_by_year=(),
        variable_cost_share=0.87,
        sector_note="Low-margin, ultra-high-turnover membership retailer with net cash and negative working capital.",
    ),
    "NVDA": LabCompanyBaseline(
        ticker="NVDA",
        name="NVIDIA Corporation",
        filing_label="FY2026 Form 10-K ($M)",
        revenue=215938.0,
        ebit=130387.0,
        net_income=120067.0,
        depreciation=1864.0,
        ocf=102718.0,
        capex=6042.0,
        sbc=6386.0,
        payout=41060.0,
        financial_debt=8468.0,
        lease_liabilities=2944.0,
        cash_and_st=62556.0,
        book_equity=157293.0,
        stated_interest=259.0,
        capitalized_interest=0.0,
        lease_imputed_interest=128.9,
        tax_rate=0.151,
        current_rd=18497.0,
        past_rd_by_year=(3924.0, 5268.0, 7339.0, 8675.0, 12914.0),
        variable_cost_share=0.26,
        sector_note="Fabless AI silicon leader where R&D capitalization reshapes invested capital and SBC trims FCF.",
    ),
    "XOM": LabCompanyBaseline(
        ticker="XOM",
        name="Exxon Mobil Corporation",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=323905.0,
        ebit=33538.0,
        net_income=29764.0,
        depreciation=23400.0,
        ocf=51970.0,
        capex=28358.0,
        sbc=1000.0,
        payout=37504.0,
        financial_debt=43537.0,
        lease_liabilities=6834.0,
        cash_and_st=10681.0,
        book_equity=266626.0,
        stated_interest=603.0,
        capitalized_interest=1534.0,
        lease_imputed_interest=321.2,
        tax_rate=0.279,
        current_rd=1200.0,
        past_rd_by_year=(1016.0, 843.0, 824.0, 900.0, 1000.0),
        variable_cost_share=0.68,
        sector_note="Capital-intensive integrated energy producer where capitalized interest ($1,534M) matters for coverage.",
    ),
    "CMG": LabCompanyBaseline(
        ticker="CMG",
        name="Chipotle Mexican Grill, Inc.",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=11925.6,
        ebit=1935.8,
        net_income=1535.8,
        depreciation=345.0,
        ocf=2113.9,
        capex=666.3,
        sbc=119.5,
        payout=2425.5,
        financial_debt=0.0,
        lease_liabilities=5075.8,
        cash_and_st=1049.1,
        book_equity=2830.6,
        stated_interest=0.0,
        capitalized_interest=0.0,
        lease_imputed_interest=278.1,
        tax_rate=0.236,
        current_rd=0.0,
        past_rd_by_year=(),
        variable_cost_share=0.62,
        sector_note="Zero financial debt yet $5,075.8M ASC 842 restaurant leases make all-in interest coverage 6.96x.",
    ),
}
