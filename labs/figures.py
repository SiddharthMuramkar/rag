"""A company's filed figures under plain names, and the written words of a lab with those figures filled in."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from datetime import date
from functools import cache
from pathlib import Path
from typing import Any

from core.scene.expr import FormulaError, Value, evaluate, parse_formula
from core.scene.functions import FUNCTIONS
from core.scene.text import format_value
from labs.library import list_all_companies, verify_company_lab1_2
from labs.library_models import Core8CompanyEntry

WORDS_FOLDER = Path(__file__).resolve().parents[1] / "content" / "labs"
_HOLE = re.compile(r"\{([^{}|]+)(?:\|([^{}]+))?\}")


@cache
def read_words(name: str) -> Any:
    """One file of content/labs."""
    return json.loads((WORDS_FOLDER / f"{name}.json").read_text(encoding="utf-8"))


@cache
def card_of(ticker: str) -> Mapping[str, str]:
    """What people call a company, what it sells, and the name of its page."""
    return next(card for card in read_words("companies") if card["ticker"] == ticker)


def fill(written: Any, known: Mapping[str, Value]) -> Any:
    """The same words with the figures in place. A hole that depends on a control is left for the picture to fill."""
    if isinstance(written, str):
        return _HOLE.sub(lambda hole: _figure(hole, known), written)
    if isinstance(written, list):
        return [fill(item, known) for item in written]
    if isinstance(written, dict):
        return {key: fill(value, known) for key, value in written.items()}
    return written


def _figure(hole: re.Match[str], known: Mapping[str, Value]) -> str:
    try:
        return format_value(evaluate(parse_formula(hole[1]), known, FUNCTIONS), hole[2] or "n")
    except FormulaError:
        return hole[0]


def year_of(company: Core8CompanyEntry) -> str:
    """The year its report covers, the way a person would say it."""
    end = date.fromisoformat(company.filing.fiscal_year_end)
    return str(end.year) if end.month == 12 else f"the year to {end:%B} {end.year}"


def last_day_of(company: Core8CompanyEntry) -> str:
    """The day its balance sheet was drawn up."""
    end = date.fromisoformat(company.filing.fiscal_year_end)
    return f"{end:%B} {end.day}, {end.year}"


@cache
def figures_of(ticker: str) -> Mapping[str, Value]:
    """Every figure the words and pictures may use for this company. Another company's have its letters in front."""
    known: dict[str, Value] = {}
    for company in list_all_companies():
        filed = _in_dollars(company)
        known.update({f"{company.ticker}_{name}": value for name, value in filed.items()})
        if company.ticker == ticker:
            known.update(filed)
            known.update(name=card_of(ticker)["name"], when=f"in {year_of(company)}")
    return known


def _in_dollars(company: Core8CompanyEntry) -> dict[str, float]:
    return {
        **{name: millions * 1e6 for name, millions in {**_the_year(company), **_what_it_has(company)}.items()},
        **_worked_out(company),
    }


def _the_year(company: Core8CompanyEntry) -> dict[str, float]:
    """What it earned and where its cash moved, in $ millions as filed."""
    inc, cash = company.latest_income_statement, company.latest_cash_flow
    profit, cash_in, left = inc.net_income_consolidated, cash.operating_cash_flow, cash.free_cash_flow
    paid = cash.dividends_paid + cash.buybacks
    return {
        "sales": inc.revenue,
        "sales_before": company.income_statements[-2].revenue,
        "profit": profit,
        "profit_before": company.income_statements[-2].net_income_consolidated,
        "costs": inc.revenue - profit,
        "research": inc.rd_expense,
        "interest": inc.gross_interest_expense,
        "shrinking": company.revenue_shock_split.variable_cost,
        "staying": company.revenue_shock_split.fixed_cost,
        "all_costs": company.revenue_shock_split.variable_cost + company.revenue_shock_split.fixed_cost,
        "usual": inc.ebit - inc.gross_interest_expense,
        "cash_in": cash_in,
        "gap": abs(cash_in - profit),
        "wear": cash.depreciation_amortization,
        "shares": cash.stock_based_compensation,
        "gains": inc.non_cash_investment_gains,
        "equipment": cash.capex,
        "equipment_2y": company.cash_flows[-3].capex,
        "left": left,
        "paid": paid,
        "stays": left - paid,
        "short": paid - left,
    }


def _what_it_has(company: Core8CompanyEntry) -> dict[str, float]:
    """What it has and what it owes on the last day of the year, in $ millions as filed."""
    before, now = company.balance_sheets
    rent = now.operating_lease_total + now.extra_finance_leases
    return {
        "assets": now.total_assets,
        "debts": now.total_liabilities,
        "equity": now.book_equity,
        "customers": now.accounts_receivable,
        "customers_before": before.accounts_receivable,
        "stock": now.inventories,
        "stock_before": before.inventories,
        "suppliers": now.accounts_payable,
        "prepaid": now.deferred_revenue_current,
        "plants": now.ppe_net,
        "bank": now.cash_and_st_investments,
        "bank_before": before.cash_and_st_investments,
        "loans": now.headline_debt,
        "loans_before": before.headline_debt,
        "rent": rent,
        "owes": now.headline_debt + rent,
        "not_begun": company.lease_schedule.uncommenced_lease_commitments,
    }


def _worked_out(company: Core8CompanyEntry) -> dict[str, float]:
    """Shares, dollars per dollar, and dollars on every $100. The returns count signed rent as money put in."""
    inc, cash = company.latest_income_statement, company.latest_cash_flow
    before, now = company.balance_sheets
    screen = verify_company_lab1_2(company)
    kept_per_sale = inc.revenue - company.revenue_shock_split.variable_cost
    worked_out = {
        "per_dollar": cash.operating_cash_flow / inc.net_income_consolidated,
        "paid_per_left": (cash.dividends_paid + cash.buybacks) / cash.free_cash_flow,
        "sales_growth": inc.revenue / company.income_statements[-2].revenue - 1,
        "customers_growth": now.accounts_receivable / before.accounts_receivable - 1,
        "limit": (inc.ebit - inc.gross_interest_expense) / kept_per_sale,
        "limit_no_interest": inc.ebit / kept_per_sale,
        "keeps": screen.operating_margin_pct,
        "makes": screen.basis_b_roic_after_tax_pct,
        "makes_no_rent": screen.basis_a_roic_after_tax_pct,
        "makes_research": screen.rd_adjusted_roic_after_tax_pct,
        "round": screen.basis_b_capital_turnover,
    }
    # What a company doesn't have is left out, so words that ask for it fail to build instead of saying zero.
    return {name: value for name, value in worked_out.items() if value is not None}
