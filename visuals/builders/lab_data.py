"""Audited Core-8 SEC Form 10-K baselines ($M) loaded directly from real_world_lab_library.json."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from core.finance import compute_lab1_1_cash_check, compute_lab1_2_screen, compute_revenue_stress

_LAB_LIBRARY_PATH: Path = Path(__file__).resolve().parents[2] / "content" / "datasets" / "real_world_lab_library.json"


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
    is_starter: bool = False
    default_rd_amort_life: int = 5
    hidden_finance_lease_liability: float = 0.0
    lease_commitments: tuple[float, ...] = ()
    thereafter_lease_commitment: float = 0.0
    uncommenced_lease_commitments: float = 0.0
    cf_ending_cash_and_restricted: float | None = None
    non_cash_gains: float = 0.0
    current_assets: float | None = None
    accounts_receivable: float | None = None
    current_liabilities: float | None = None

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


def _parse_company_baseline(raw: dict[str, Any]) -> LabCompanyBaseline:
    filing = raw["filing"]
    inc = raw["income_statements"][-1]
    bs = raw["balance_sheets"][-1]
    cf = raw["cash_flows"][-1]
    rd = raw["rd_history"]
    ls = raw["lease_schedule"]
    split = raw["revenue_shock_split"]

    headline_debt = float(bs.get("short_term_debt", 0.0)) + float(bs.get("long_term_debt", 0.0))
    op_lease_total = float(bs.get("operating_lease_current", 0.0)) + float(bs.get("operating_lease_noncurrent", 0.0))
    fin_lease_total = float(bs.get("finance_lease_current", 0.0)) + float(bs.get("finance_lease_noncurrent", 0.0))
    hidden_fin_leases = 0.0 if bs.get("finance_lease_in_headline_debt", True) else fin_lease_total
    rd_applicable = bool(rd.get("applicable", False))
    default_rd_life = int(rd.get("default_amort_life_years") or 5)

    return LabCompanyBaseline(
        ticker=str(raw["ticker"]),
        name=str(raw["name"]),
        filing_label=f"{filing['fiscal_year_label']} Form 10-K ($M)",
        revenue=float(inc["revenue"]),
        ebit=float(inc["ebit"]),
        net_income=float(inc["net_income_consolidated"]),
        depreciation=float(cf["depreciation_amortization"]),
        ocf=float(cf["operating_cash_flow"]),
        capex=float(cf["capex"]),
        sbc=float(cf["stock_based_compensation"]),
        rsu_tax_withholdings=float(cf.get("rsu_tax_withholdings", 0.0)),
        dividends=float(cf["dividends_paid"]),
        buybacks=float(cf["buybacks"]),
        financial_debt=headline_debt,
        lease_liabilities=op_lease_total,
        lease_discount_rate_pct=float(ls["discount_rate_pct"]),
        cash=float(bs["cash"]),
        short_term_investments=float(bs.get("short_term_investments", 0.0)),
        restricted_cash=float(bs.get("restricted_cash", 0.0)),
        book_equity=float(bs["book_equity"]),
        stated_interest=float(inc.get("gross_interest_expense", 0.0)),
        capitalized_interest=float(inc.get("capitalized_interest", 0.0)),
        tax_rate=float(inc["effective_tax_rate"]),
        current_rd=float(rd["current_rd"]) if rd_applicable else 0.0,
        past_rd_by_year=tuple(float(v) for v in rd.get("past_rd_oldest_to_newest", [])) if rd_applicable else (),
        variable_costs=float(split["variable_cost"]),
        fixed_costs=float(split["fixed_cost"]),
        sector_note=str(raw.get("complexity_note") or raw["sector"]),
        is_starter=bool(raw.get("is_starter", False)),
        default_rd_amort_life=default_rd_life,
        hidden_finance_lease_liability=hidden_fin_leases,
        lease_commitments=tuple(float(v) for v in ls.get("y1_to_y5_commitments", [])),
        thereafter_lease_commitment=float(ls.get("thereafter_commitment", 0.0)),
        uncommenced_lease_commitments=float(ls.get("uncommenced_lease_commitments", 0.0)),
        cf_ending_cash_and_restricted=float(cf["ending_cash_and_restricted"]),
        non_cash_gains=float(inc.get("non_cash_investment_gains", 0.0)),
        current_assets=float(bs["current_assets"]),
        accounts_receivable=float(bs["accounts_receivable"]),
        current_liabilities=float(bs["current_liabilities"]),
    )


def _load_lab_companies(path: Path = _LAB_LIBRARY_PATH) -> dict[str, LabCompanyBaseline]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    raw_companies = payload["companies"]
    starters = sorted(
        (entry for entry in raw_companies if entry.get("is_starter")),
        key=lambda entry: int(entry.get("starter_order") or 99),
    )
    non_starters = [entry for entry in raw_companies if not entry.get("is_starter")]
    return {entry["ticker"]: _parse_company_baseline(entry) for entry in (*starters, *non_starters)}


LAB_COMPANIES: dict[str, LabCompanyBaseline] = _load_lab_companies()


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
        cf_ending_cash_and_restricted=base.cf_ending_cash_and_restricted,
        depreciation=base.depreciation,
        stock_based_comp=base.sbc,
        non_cash_gains=base.non_cash_gains,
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
        current_assets=base.current_assets,
        accounts_receivable=base.accounts_receivable,
        current_liabilities=base.current_liabilities,
        operating_lease_liability=base.lease_liabilities,
        hidden_finance_lease_liability=base.hidden_finance_lease_liability,
        lease_discount_rate_pct=base.lease_discount_rate_pct,
        lease_commitments=base.lease_commitments,
        thereafter_lease_commitment=base.thereafter_lease_commitment,
        uncommenced_lease_commitments=base.uncommenced_lease_commitments,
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
        fcf_ex_rsu_tax = screen.rsu_tax_adjusted_fcf
    else:
        delta_after_tax = (stressed_ebit - base.ebit) * (1.0 - base.tax_rate)
        net_income = round(base.net_income + delta_after_tax, 2)
        ocf = round(base.ocf + delta_after_tax, 2)
        fcf = round(ocf - base.capex, 2)
        fcf_ex_sbc = round(fcf - base.sbc, 2)
        fcf_ex_rsu_tax = round(fcf - base.rsu_tax_withholdings, 2)
    fcf_to_ni_pct = round((fcf / net_income) * 100.0, 2) if abs(net_income) > 1e-6 else 0.0

    basis_a_roic = screen.basis_a_roic_after_tax_pct or 0.0
    basis_b_roic = screen.basis_b_roic_after_tax_pct or 0.0
    if post_asc842:
        active_debt = screen.basis_b_debt
        active_net_debt = screen.basis_b_net_debt
        active_roic = (
            screen.rd_adjusted_roic_after_tax_pct if screen.rd_adjusted_roic_after_tax_pct is not None else basis_b_roic
        )
        effective_lease_interest = screen.imputed_lease_interest
    else:
        active_debt = screen.basis_a_debt
        active_net_debt = screen.basis_a_net_debt
        if screen.rd_adjusted_ebit is not None and screen.rd_research_asset is not None:
            basis_a_rd_ic = screen.basis_a_invested_capital + screen.rd_research_asset
            active_roic = (
                round(((screen.rd_adjusted_ebit * (1.0 - base.tax_rate)) / basis_a_rd_ic) * 100.0, 2)
                if abs(basis_a_rd_ic) > 1e-12
                else 0.0
            )
        else:
            active_roic = basis_a_roic
        effective_lease_interest = 0.0

    if rate_bump_bps > 0.0 or not post_asc842:
        raw_cov = compute_revenue_stress(
            base.revenue,
            base.variable_costs,
            base.fixed_costs,
            shock_pct=revenue_shock_pct,
            interest_expense=base.stated_interest + active_debt * (rate_bump_bps / 10000.0),
            capitalized_interest=base.capitalized_interest,
            imputed_lease_interest=effective_lease_interest,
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
        "fcf_ex_rsu_tax": fcf_ex_rsu_tax,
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
