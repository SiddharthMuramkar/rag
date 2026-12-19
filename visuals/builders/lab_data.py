"""Audited FY2025/FY2026 SEC 10-K baselines ($M) aligned with #89 finance golden fixtures."""

from __future__ import annotations

from dataclasses import dataclass

from core.finance import compute_lab1_1_cash_check, compute_lab1_2_screen, compute_revenue_stress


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
    rsu_tax_withholdings: float
    dividends: float
    buybacks: float
    financial_debt: float
    lease_liabilities: float
    lease_discount_rate_pct: float
    cash: float
    short_term_investments: float
    restricted_cash: float
    book_equity: float
    stated_interest: float
    capitalized_interest: float
    tax_rate: float
    current_rd: float
    past_rd_by_year: tuple[float, ...]
    variable_costs: float
    fixed_costs: float
    sector_note: str

    @property
    def cash_and_st(self) -> float:
        return round(self.cash + self.short_term_investments, 2)

    @property
    def lease_imputed_interest(self) -> float:
        return round(self.lease_liabilities * (self.lease_discount_rate_pct / 100.0), 2)

    @property
    def variable_cost_share(self) -> float:
        total_costs = self.variable_costs + self.fixed_costs
        return (self.variable_costs / total_costs) if total_costs > 0 else 0.0


LAB_COMPANIES: dict[str, LabCompanyBaseline] = {
    "COST": LabCompanyBaseline(
        ticker="COST",
        name="Costco Wholesale Corporation",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=275235.0,
        ebit=10383.0,
        net_income=8099.0,
        depreciation=2345.0,
        ocf=13335.0,
        capex=5498.0,
        sbc=864.0,
        rsu_tax_withholdings=0.0,
        dividends=2200.0,
        buybacks=900.0,
        financial_debt=5794.0,
        lease_liabilities=2773.0,
        lease_discount_rate_pct=4.2,
        cash=14161.0,
        short_term_investments=1152.0,
        restricted_cash=0.0,
        book_equity=29164.0,
        stated_interest=160.0,
        capitalized_interest=0.0,
        tax_rate=0.246,
        current_rd=0.0,
        past_rd_by_year=(),
        variable_costs=230000.0,
        fixed_costs=34852.0,
        sector_note="Low-margin, high-turnover membership retailer (12.28x capital turnover) with net cash.",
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
        rsu_tax_withholdings=0.0,
        dividends=980.0,
        buybacks=40080.0,
        financial_debt=8468.0,
        lease_liabilities=2944.0,
        lease_discount_rate_pct=4.38,
        cash=11486.0,
        short_term_investments=51070.0,
        restricted_cash=0.0,
        book_equity=157293.0,
        stated_interest=259.0,
        capitalized_interest=0.0,
        tax_rate=0.151,
        current_rd=18497.0,
        past_rd_by_year=(3924.0, 5268.0, 7339.0, 8675.0, 12914.0),
        variable_costs=22243.0,
        fixed_costs=63308.0,
        sector_note="Fabless AI silicon leader where 5-yr R&D cap adds $38.0B Research Asset and SBC trims FCF.",
    ),
    "XOM": LabCompanyBaseline(
        ticker="XOM",
        name="Exxon Mobil Corporation",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=332238.0,
        ebit=42516.0,
        net_income=28844.0,
        depreciation=24500.0,
        ocf=51970.0,
        capex=28358.0,
        sbc=1000.0,
        rsu_tax_withholdings=0.0,
        dividends=17504.0,
        buybacks=20000.0,
        financial_debt=44266.0,
        lease_liabilities=6834.0,
        lease_discount_rate_pct=2.71,
        cash=10681.0,
        short_term_investments=0.0,
        restricted_cash=0.0,
        book_equity=264000.0,
        stated_interest=1002.0,
        capitalized_interest=1200.0,
        tax_rate=0.30,
        current_rd=1200.0,
        past_rd_by_year=(1016.0, 843.0, 824.0, 900.0, 1000.0),
        variable_costs=197000.0,
        fixed_costs=92722.0,
        sector_note="Capital-intensive integrated energy producer where capitalized interest ($1,200M) trims all-in coverage.",
    ),
    "CMG": LabCompanyBaseline(
        ticker="CMG",
        name="Chipotle Mexican Grill, Inc.",
        filing_label="FY2025 Form 10-K ($M)",
        revenue=11925.6,
        ebit=1935.8,
        net_income=1535.8,
        depreciation=361.4,
        ocf=2113.9,
        capex=666.3,
        sbc=105.0,
        rsu_tax_withholdings=36.1,
        dividends=0.0,
        buybacks=2425.5,
        financial_debt=0.0,
        lease_liabilities=5075.8,
        lease_discount_rate_pct=5.48,
        cash=350.6,
        short_term_investments=698.5,
        restricted_cash=35.4,
        book_equity=2830.6,
        stated_interest=0.0,
        capitalized_interest=0.0,
        tax_rate=0.236,
        current_rd=0.0,
        past_rd_by_year=(),
        variable_costs=5900.7,
        fixed_costs=4089.1,
        sector_note="Zero financial debt yet $5,075.8M ASC 842 leases drop ROIC 83.0% -> 21.6% and set all-in coverage at 7.96x.",
    ),
}


def compute_lab_diagnostics(
    base: LabCompanyBaseline,
    *,
    revenue_shock_pct: float,
    rate_bump_bps: float,
    rd_amort_life: int,
    post_asc842: bool,
) -> dict[str, float | str | bool]:
    """Compute Real-World Lab 1.1 & 1.2 deterministic diagnostics via core.finance.lab_checks."""
    cash_check = compute_lab1_1_cash_check(
        net_income=base.net_income,
        operating_cash_flow=base.ocf,
        capex=base.capex,
        dividends=base.dividends,
        buybacks=base.buybacks,
        bs_cash=base.cash,
        bs_restricted_cash=base.restricted_cash,
        depreciation=base.depreciation,
        stock_based_comp=base.sbc,
    )
    screen = compute_lab1_2_screen(
        revenue=base.revenue,
        ebit=base.ebit,
        net_income=base.net_income,
        depreciation=base.depreciation,
        interest_expense=base.stated_interest,
        tax_rate=base.tax_rate,
        book_equity=base.book_equity,
        headline_debt=base.financial_debt,
        cash=base.cash,
        short_term_investments=base.short_term_investments,
        operating_lease_liability=base.lease_liabilities,
        lease_discount_rate_pct=base.lease_discount_rate_pct,
        capitalized_interest=base.capitalized_interest,
        operating_cash_flow=base.ocf,
        capex=base.capex,
        stock_based_comp=base.sbc,
        rsu_tax_withholdings=base.rsu_tax_withholdings,
        current_rd=base.current_rd,
        past_rd_by_year=base.past_rd_by_year,
        rd_amort_life=rd_amort_life,
        variable_costs=base.variable_costs,
        fixed_costs=base.fixed_costs,
        shock_pct=revenue_shock_pct,
    )
    stressed_rev = screen.stressed_revenue if screen.stressed_revenue is not None else base.revenue
    stressed_ebit = screen.stressed_ebit if screen.stressed_ebit is not None else base.ebit
    adj_ebit = round(stressed_ebit + (screen.rd_net_ebit_adjustment or 0.0), 2)

    if abs(revenue_shock_pct) < 1e-9:
        net_income, ocf = cash_check.net_income, cash_check.operating_cash_flow
        fcf, fcf_ex_sbc = screen.headline_fcf, screen.sbc_adjusted_fcf
    else:
        delta_after_tax = (stressed_ebit - base.ebit) * (1.0 - base.tax_rate)
        net_income = round(base.net_income + delta_after_tax, 2)
        ocf = round(base.ocf + delta_after_tax, 2)
        fcf = round(ocf - base.capex, 2)
        fcf_ex_sbc = round(fcf - base.sbc, 2)
    fcf_to_ni_pct = round((fcf / net_income) * 100.0, 2) if abs(net_income) > 1e-6 else 0.0

    basis_a_roic = screen.basis_a_roic_after_tax_pct or 0.0
    basis_b_roic = screen.basis_b_roic_after_tax_pct or 0.0
    active_debt = screen.basis_b_debt if post_asc842 else screen.basis_a_debt
    active_net_debt = screen.basis_b_net_debt if post_asc842 else screen.basis_a_net_debt
    active_roic = (
        (screen.rd_adjusted_roic_after_tax_pct if screen.rd_adjusted_roic_after_tax_pct is not None else basis_b_roic)
        if post_asc842
        else basis_a_roic
    )

    if rate_bump_bps > 0.0:
        raw_cov = compute_revenue_stress(
            base.revenue,
            base.variable_costs,
            base.fixed_costs,
            shock_pct=revenue_shock_pct,
            interest_expense=base.stated_interest + active_debt * (rate_bump_bps / 10000.0),
            capitalized_interest=base.capitalized_interest,
            imputed_lease_interest=screen.imputed_lease_interest,
        ).stressed_all_in_interest_coverage
    elif abs(revenue_shock_pct) < 1e-9:
        raw_cov = screen.all_in_interest_coverage
    else:
        raw_cov = screen.stressed_all_in_interest_coverage

    return {
        "revenue": stressed_rev,
        "ebit": adj_ebit,
        "net_income": net_income,
        "ocf": ocf,
        "fcf": fcf,
        "fcf_ex_sbc": fcf_ex_sbc,
        "fcf_to_ni_pct": fcf_to_ni_pct,
        "net_debt_leases": active_net_debt,
        "roic_after_tax_pct": active_roic,
        "basis_a_roic_pct": basis_a_roic,
        "basis_b_roic_pct": basis_b_roic,
        "roic_basis_shift_pp": screen.roic_basis_shift_pp or 0.0,
        "all_in_coverage": raw_cov if raw_cov is not None else "N/A",
        "payout_funding_gap": cash_check.payout_funding_gap,
        "payout_exceeds_fcf": cash_check.payout_exceeds_fcf,
        "cash_reconciles": cash_check.cash_reconciles,
    }
