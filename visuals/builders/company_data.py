"""Audited real-company filing baselines ($M) loaded from frozen JSON datasets (zero fabricated data)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from core.finance import (
    BalanceSheetResult,
    IncomeStatementResult,
    compute_balance_sheet,
    compute_income_statement,
)

_DATASETS_DIR = Path(__file__).resolve().parents[2] / "content" / "datasets"
_REAL_STATEMENTS_PATH = _DATASETS_DIR / "real_statements.json"
_LAB_LIBRARY_PATH = _DATASETS_DIR / "real_world_lab_library.json"

# Modeling elasticity used only for interactive revenue-shock sliders (not a reported line item).
_VARIABLE_COST_SHARES: dict[str, float] = {"KO": 0.52, "NFLX": 0.25, "PTON": 0.58}
# Damodaran Amgen FY2007 case sheet debt & cash ($9,784M - $5,668M = $4,116M net debt -> $21,985M stated IC).
_AMGN_STATED_DEBT = 9784.0
_AMGN_CASH = 5668.0


@dataclass(frozen=True)
class StatementBaseline:
    """Audited FY2019 three-statement baseline ($M) matching Damodaran Class 1 exhibits."""

    ticker: str
    name: str
    filing_label: str
    revenue: float
    cogs: float
    sga: float
    depreciation: float
    cash: float
    ppe_net: float
    accounts_payable: float
    other_current_liabilities: float
    other_long_term_liabilities: float
    stock_based_comp: float
    other_operating_cash: float
    capex: float
    variable_cost_share: float
    rd: float = 0.0
    interest_expense: float = 0.0
    non_operating_income: float = 0.0
    tax_rate: float = 0.0
    short_term_investments: float = 0.0
    accounts_receivable: float = 0.0
    inventory: float = 0.0
    other_current_assets: float = 0.0
    intangibles: float = 0.0
    goodwill: float = 0.0
    other_noncurrent_assets: float = 0.0
    deferred_revenue: float = 0.0
    short_term_debt: float = 0.0
    long_term_debt: float = 0.0
    mezzanine_equity: float = 0.0
    amortization: float = 0.0
    delta_ncwc: float = 0.0
    debt_issued: float = 0.0
    equity_issued: float = 0.0
    dividends: float = 0.0
    buybacks: float = 0.0
    lease_imputed_interest: float = 0.0


@dataclass(frozen=True)
class CleanupBaseline:
    """Audited R&D and operating lease baseline ($M) for accounting cleanup macro."""

    ticker: str
    name: str
    filing_label: str
    stated_ebit: float
    stated_book_equity: float
    stated_debt: float
    cash: float
    current_rd: float = 0.0
    past_rd_by_year: tuple[float, ...] = ()
    lease_commitments: tuple[float, ...] = ()
    thereafter_commitment: float = 0.0
    current_lease_expense: float | None = None
    reported_lease_liability: float = 0.0
    default_cost_of_debt_pct: float = 4.5


def _latest_rows(company: dict[str, Any], stmt_id: str, *, scale: float = 1.0) -> dict[str, float]:
    stmt = next(s for s in company["statements"] if s["id"] == stmt_id)
    return {
        str(row["key"]): round(float(row["values"][-1]) / scale, 6)
        for row in stmt["rows"]
        if row.get("values") and row["values"][-1] is not None
    }


def _map_rows(src: dict[str, float], spec: str, *, take_abs: bool = False) -> dict[str, float]:
    out: dict[str, float] = {}
    for token in spec.split():
        dst, expr = token.split("=") if "=" in token else (token, token)
        val = round(sum(src[k] for k in expr.split("+")), 6)
        out[dst] = abs(val) if take_abs else val
    return out


def _make_statement(
    ticker: str,
    raw: dict[str, Any],
    filing_label: str,
    *,
    scale: float = 1.0,
    is_spec: str,
    bs_spec: str,
    cf_spec: str,
    cf_abs_spec: str,
    use_tax_rate: bool = True,
) -> StatementBaseline:
    is_rows = _latest_rows(raw, "income_statement", scale=scale)
    bs_rows = _latest_rows(raw, "balance_sheet", scale=scale)
    cf_rows = _latest_rows(raw, "cash_flow", scale=scale)
    fields: dict[str, float] = {
        **_map_rows(is_rows, is_spec),
        **_map_rows(bs_rows, bs_spec),
        **_map_rows(cf_rows, cf_spec),
        **_map_rows(cf_rows, cf_abs_spec, take_abs=True),
    }
    if use_tax_rate:
        fields["tax_rate"] = round(is_rows["income_taxes"] / is_rows["pretax_income"], 6)
    is_r = compute_income_statement(
        fields["revenue"],
        fields["cogs"],
        sga=fields["sga"],
        rd=fields.get("rd", 0.0),
        interest_expense=fields.get("interest_expense", 0.0),
        non_operating_income=fields.get("non_operating_income", 0.0),
        tax_rate=fields.get("tax_rate", 0.0),
    )
    ocf_parts = (
        is_r.net_income
        + fields["depreciation"]
        + fields.get("amortization", 0.0)
        + fields["stock_based_comp"]
        - fields.get("delta_ncwc", 0.0)
    )
    return StatementBaseline(
        ticker=ticker,
        name=str(raw["name"]),
        filing_label=filing_label,
        other_operating_cash=round(cf_rows["operating_cash_flow"] - ocf_parts, 2),
        variable_cost_share=_VARIABLE_COST_SHARES[ticker],
        **fields,
    )


def _load_statement_baselines(real_statements: dict[str, Any]) -> dict[str, StatementBaseline]:
    by_ticker = {str(c["ticker"]): c for c in real_statements["companies"]}
    return {
        "KO": _make_statement(
            "KO",
            by_ticker["KO"],
            "FY2019 Form 10-K ($M)",
            is_spec=(
                "revenue=revenues cogs sga=sga+other_op interest_expense "
                "non_operating_income=interest_income+equity_income+other_income"
            ),
            bs_spec=(
                "cash=cash_st_inv short_term_investments=mkt_sec accounts_receivable inventory "
                "other_current_assets=prepaid ppe_net intangibles=trademarks+other_intangibles goodwill "
                "other_noncurrent_assets=eq_method+other_inv+other_assets accounts_payable=ap_accrued "
                "short_term_debt=st_debt other_current_liabilities=accrued_taxes "
                "long_term_debt=lt_debt other_long_term_liabilities=other_lt_liab"
            ),
            cf_spec="depreciation=da stock_based_comp=sbc",
            cf_abs_spec="capex dividends buybacks",
        ),
        "NFLX": _make_statement(
            "NFLX",
            by_ticker["NFLX"],
            "FY2019 Form 10-K ($M)",
            scale=1000.0,
            is_spec="revenue=revenues cogs sga=marketing+ga rd=tech_dev interest_expense non_operating_income=other_income_net",
            bs_spec=(
                "cash other_current_assets ppe_net intangibles=content_nca other_noncurrent_assets=other_nca "
                "accounts_payable deferred_revenue other_current_liabilities=current_content_liab+accrued_liab "
                "long_term_debt=lt_debt other_long_term_liabilities=lt_content_liab+other_lt_liab"
            ),
            cf_spec="depreciation=da_ppe amortization=amort stock_based_comp=sbc debt_issued",
            cf_abs_spec="delta_ncwc=additions capex",
        ),
        "PTON": _make_statement(
            "PTON",
            by_ticker["PTON"],
            "FY2019 Form S-1 ($M)",
            is_spec="revenue=total_revenue cogs=total_cogs sga=sales_marketing+ga rd non_operating_income=other_income_net",
            bs_spec=(
                "cash short_term_investments=mkt_sec accounts_receivable inventory other_current_assets=prepaid "
                "ppe_net intangibles=intangibles_goodwill other_noncurrent_assets=other_assets accounts_payable "
                "deferred_revenue other_current_liabilities=other_current_liab "
                "other_long_term_liabilities=lt_liab mezzanine_equity=mezzanine"
            ),
            cf_spec="depreciation=da stock_based_comp=sbc equity_issued=financing_cash_flow",
            cf_abs_spec="capex",
            use_tax_rate=False,
        ),
    }


def _load_cleanup_baselines(real_statements: dict[str, Any], lab_library: dict[str, Any]) -> dict[str, CleanupBaseline]:
    exhibits = real_statements["adjustments_exhibits"]
    amgn, jwn_ex = exhibits["amgen_rd_capitalization"], exhibits["nordstrom_post_asc842_leases"]
    jwn_bs = _latest_rows(next(c for c in real_statements["companies"] if c["ticker"] == "JWN"), "balance_sheet")
    nvda = next(c for c in lab_library["companies"] if c["ticker"] == "NVDA")
    n_is, n_bs, n_rd, n_ls = (
        nvda["income_statements"][-1],
        nvda["balance_sheets"][-1],
        nvda["rd_history"],
        nvda["lease_schedule"],
    )
    nvda_debt = float(
        n_bs["short_term_debt"]
        + n_bs["long_term_debt"]
        + n_bs["operating_lease_current"]
        + n_bs["operating_lease_noncurrent"]
    )
    return {
        "AMGN": CleanupBaseline(
            ticker="AMGN",
            name="Amgen Inc.",
            filing_label="Damodaran 10-Yr R&D Case ($M, session5A#p8)",
            current_rd=float(amgn["current_rd"]),
            past_rd_by_year=tuple(float(v) for v in amgn["past_rd_oldest_first"]),
            stated_ebit=float(amgn["stated_ebit"]),
            stated_book_equity=float(amgn["stated_book_equity"]),
            stated_debt=_AMGN_STATED_DEBT,
            cash=_AMGN_CASH,
        ),
        "JWN": CleanupBaseline(
            ticker="JWN",
            name="Nordstrom, Inc.",
            filing_label="FY2019 Form 10-K ($M, Post-ASC 842 Lease Exhibit)",
            stated_ebit=float(jwn_ex["stated_ebit"]),
            stated_book_equity=jwn_bs["total_equity"],
            stated_debt=float(jwn_ex["stated_debt_incl_leases"]),
            cash=jwn_bs["cash"],
            lease_commitments=tuple(float(v) for v in jwn_ex["annual_commitments"]),
            thereafter_commitment=float(jwn_ex["thereafter_commitment"]),
            reported_lease_liability=float(jwn_ex["reported_operating_lease_liability"]),
            default_cost_of_debt_pct=float(jwn_ex["pre_tax_cost_of_debt_pct"]),
        ),
        "NVDA": CleanupBaseline(
            ticker="NVDA",
            name=str(nvda["filing"]["company_legal_name"]),
            filing_label=f"{nvda['filing']['fiscal_year_label']} Form 10-K ($M)",
            current_rd=float(n_rd["current_rd"]),
            past_rd_by_year=tuple(float(v) for v in n_rd["past_rd_oldest_to_newest"]),
            stated_ebit=float(n_is["ebit"]),
            stated_book_equity=float(n_bs["book_equity"]),
            stated_debt=nvda_debt,
            cash=float(n_bs["cash"] + n_bs["short_term_investments"]),
            lease_commitments=tuple(float(v) for v in n_ls["y1_to_y5_commitments"]),
            thereafter_commitment=float(n_ls["thereafter_commitment"]),
            reported_lease_liability=float(n_ls["reported_operating_lease_pv"]),
            default_cost_of_debt_pct=float(n_ls["discount_rate_pct"]),
        ),
    }


_REAL_STATEMENTS_JSON: dict[str, Any] = json.loads(_REAL_STATEMENTS_PATH.read_text(encoding="utf-8"))
_LAB_LIBRARY_JSON: dict[str, Any] = json.loads(_LAB_LIBRARY_PATH.read_text(encoding="utf-8"))

STATEMENT_BASELINES: dict[str, StatementBaseline] = _load_statement_baselines(_REAL_STATEMENTS_JSON)
CLEANUP_BASELINES: dict[str, CleanupBaseline] = _load_cleanup_baselines(_REAL_STATEMENTS_JSON, _LAB_LIBRARY_JSON)

_BS_FIELDS: tuple[str, ...] = tuple(
    (
        "cash short_term_investments accounts_receivable inventory other_current_assets "
        "ppe_net intangibles goodwill other_noncurrent_assets accounts_payable deferred_revenue "
        "short_term_debt other_current_liabilities long_term_debt other_long_term_liabilities mezzanine_equity"
    ).split()
)


def compute_baseline_income_and_bs(b: StatementBaseline) -> tuple[IncomeStatementResult, BalanceSheetResult]:
    """Compute typed income statement and balance sheet for a StatementBaseline."""
    is_r = compute_income_statement(
        b.revenue,
        b.cogs,
        sga=b.sga,
        rd=b.rd,
        interest_expense=b.interest_expense,
        non_operating_income=b.non_operating_income,
        tax_rate=b.tax_rate,
    )
    bs_r = compute_balance_sheet(**{k: getattr(b, k) for k in _BS_FIELDS})
    return is_r, bs_r
