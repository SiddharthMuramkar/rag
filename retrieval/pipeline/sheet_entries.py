"""Structured sheet entry builders binding verified exhibits to multi-Lesson session_ids."""

from __future__ import annotations

import re
from typing import Any

_SLUG_SAFE_RE = re.compile(r"[^a-z0-9]+")

_FEATURED_COUNTRIES = (
    "United States",
    "India",
    "Brazil",
    "Germany",
    "Japan",
    "China",
    "United Kingdom",
    "Mexico",
    "Italy",
    "Argentina",
    "Canada",
    "South Korea",
)

_STATEMENT_BINDINGS: dict[str, tuple[list[str], list[str]]] = {
    "income_statement": (
        [
            "session.1_02_income_statements",
            "session.1_02a_income_statements_illustrations",
            "session.1_01_financial_statements_overview",
            "session.1_06a_financial_ratios_illustrations",
        ],
        ["concept.income_statement", "concept.operating_income_ebit"],
    ),
    "balance_sheet": (
        [
            "session.1_03_balance_sheets",
            "session.1_03a_balance_sheets_illustrations",
            "session.1_01_financial_statements_overview",
            "session.1_06a_financial_ratios_illustrations",
        ],
        ["concept.balance_sheet", "concept.debt_vs_equity"],
    ),
    "cash_flow": (
        [
            "session.1_04_cashflow_statements",
            "session.1_04a_cashflow_statements_illustrations",
            "session.1_01_financial_statements_overview",
        ],
        ["concept.cash_flow_statement", "concept.accrual_vs_cash"],
    ),
}

_ADJUSTMENT_SESSIONS = [
    "session.1_05_accounting_inconsistencies",
    "session.1_05a_accounting_inconsistencies_illustrations",
    "session.1_06a_financial_ratios_illustrations",
]


def _slugify(value: str) -> str:
    slug = _SLUG_SAFE_RE.sub("_", value.lower()).strip("_")
    return slug or "doc"


def build_damodaran_sheet_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Build session-bound entries for damodaran_2026.json ERP, country risk, and synthetic rating tables."""
    as_of = str(payload.get("as_of", "2026"))
    mature_erp = float(payload.get("mature_market_erp", 0.0423)) * 100
    entries: list[dict[str, Any]] = [
        {
            "key": "mature_erp_overview",
            "locator": f"damodaran_2026.json · summary!mature_market_erp ({as_of})",
            "title": f"Mature Market Equity Risk Premium ({as_of})",
            "session_ids": [
                "session.3_11_interest_rates",
                "session.4_05_hurdle_rates_risk_free",
                "session.4_06_hurdle_rates_erp_basics",
                "session.5_03_risk_free_rate",
                "session.5_04_equity_risk_premium",
            ],
            "default_concept_ids": ["concept.risk_free_rate", "concept.equity_risk_premium"],
            "text": (
                f"As of {as_of} ({payload.get('source', 'Damodaran dataset')}), the mature market equity risk "
                f"premium (ERP) is {mature_erp:.2f}%. Clean risk-free rates for each currency start from the "
                "long-term local government bond yield minus the sovereign default spread for that country's rating."
            ),
        }
    ]
    by_name = {c["name"]: c for c in payload.get("countries", []) if isinstance(c, dict) and "name" in c}
    country_sessions = [
        "session.3_11_interest_rates",
        "session.4_05_hurdle_rates_risk_free",
        "session.4_07_hurdle_rates_implied_country_erp",
        "session.5_03_risk_free_rate",
        "session.5_04_equity_risk_premium",
    ]
    for name in _FEATURED_COUNTRIES:
        row = by_name.get(name)
        if not row:
            continue
        spread = float(row["defaultSpread"]) * 100
        erp = float(row["erp"]) * 100
        crp = float(row["crp"]) * 100
        tax = float(row["corporateTaxRate"]) * 100
        entries.append(
            {
                "key": f"country_{_slugify(name)}",
                "locator": f"damodaran_2026.json · country_risk!{name}",
                "title": f"Country Risk & Sovereign Default Spread: {name}",
                "session_ids": list(country_sessions),
                "default_concept_ids": [
                    "concept.risk_free_rate",
                    "concept.country_risk_premium",
                    "concept.default_spread",
                ],
                "text": (
                    f"{name} ({as_of}): Moody's sovereign rating {row['moodysRating']}, sovereign default spread "
                    f"{spread:.2f}%, country risk premium (CRP) {crp:.2f}%, total equity risk premium (ERP) "
                    f"{erp:.2f}%, marginal corporate tax rate {tax:.2f}%. To estimate a clean local-currency "
                    f"risk-free rate for {name}, subtract the {spread:.2f}% default spread from its 10-year "
                    "government bond yield."
                ),
            }
        )
    large_rows = payload.get("synthetic_rating_large", [])
    if large_rows:
        lines = [
            f"ICR {r['minCoverage']:.2f} to {r['maxCoverage']:.2f} -> {r['rating']} (spread {r['spread'] * 100:.2f}%)"
            for r in large_rows
        ]
        entries.append(
            {
                "key": "synthetic_ratings_large",
                "locator": "damodaran_2026.json · synthetic_ratings!large_firms",
                "title": "Synthetic Credit Ratings & Default Spreads (Large Firms)",
                "session_ids": [
                    "session.4_12_hurdle_rates_debt_and_cost",
                    "session.5_06_costs_of_debt_and_capital",
                    "session.1_06_financial_ratios",
                ],
                "default_concept_ids": ["concept.synthetic_rating_cost_of_debt", "concept.after_tax_cost_of_debt"],
                "text": (
                    "Damodaran synthetic credit rating table mapping Interest Coverage Ratio (EBIT / Interest Expense) "
                    "to credit rating and corporate default spread for estimating pre-tax cost of debt:\n"
                    + "\n".join(lines)
                ),
            }
        )
    return entries


def _build_adjustments_entries(exhibits: dict[str, Any]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    if "amgen_rd_capitalization" in exhibits:
        a = exhibits["amgen_rd_capitalization"]
        entries.append(
            {
                "key": "amgen_rd_capitalization",
                "locator": f"real_statements.json · adjustments!amgen_rd_capitalization ({a['source_slide']})",
                "title": "Amgen R&D Capitalization Exhibit (Session 5A)",
                "session_ids": list(_ADJUSTMENT_SESSIONS),
                "default_concept_ids": ["concept.rd_and_lease_capitalization", "concept.operating_income_ebit"],
                "text": (
                    f"Amgen R&D capitalization ({a['source_slide']}, {a['unit_label']}): "
                    f"current R&D ${a['current_rd']:,.1f}M, {a['amort_life']}-year amortizable life, "
                    f"10-year historical R&D schedule (oldest first) {a['past_rd_oldest_first']}. "
                    f"Unamortized research asset = ${a['expected_unamortized_research_asset']:,.1f}M; "
                    f"current-year R&D amortization = ${a['expected_current_amortization']:,.1f}M; "
                    f"net R&D adjustment to operating income = +${a['expected_net_rd_adjustment']:,.1f}M. "
                    f"Stated EBIT ${a['stated_ebit']:,.1f}M -> Adjusted EBIT ${a['expected_adjusted_ebit']:,.1f}M; "
                    f"Stated Book Equity ${a['stated_book_equity']:,.1f}M -> Adjusted Book Equity "
                    f"${a['expected_adjusted_book_equity']:,.1f}M."
                ),
            }
        )
    if "nordstrom_post_asc842_leases" in exhibits:
        j = exhibits["nordstrom_post_asc842_leases"]
        entries.append(
            {
                "key": "nordstrom_post_asc842_leases",
                "locator": f"real_statements.json · adjustments!nordstrom_post_asc842_leases ({j['source_slide']})",
                "title": "Nordstrom Post-ASC 842 Operating Lease Adjustment Exhibit (Session 5A)",
                "session_ids": list(_ADJUSTMENT_SESSIONS),
                "default_concept_ids": ["concept.rd_and_lease_capitalization", "concept.debt_vs_equity"],
                "text": (
                    f"Nordstrom post-ASC 842 operating lease capitalization ({j['source_slide']}, {j['unit_label']}): "
                    f"years 1-5 undiscounted lease commitments {j['annual_commitments']}, thereafter "
                    f"${j['thereafter_commitment']:,.1f}M (total ${j['total_undiscounted_payments']:,.1f}M), "
                    f"pre-tax cost of debt {j['pre_tax_cost_of_debt_pct']}%. Post-ASC 842 balance sheet already "
                    f"carries operating lease liabilities of ${j['reported_operating_lease_liability']:,.1f}M "
                    f"(current ${j['current_operating_lease_liability']:,.1f}M + noncurrent "
                    f"${j['noncurrent_operating_lease_liability']:,.1f}M) alongside long-term debt "
                    f"${j['lt_debt']:,.1f}M -> Adjusted Debt = ${j['expected_adjusted_debt']:,.1f}M (no double count). "
                    f"Imputed lease interest = ${j['expected_imputed_interest']:,.2f}M; Stated EBIT "
                    f"${j['stated_ebit']:,.1f}M -> Adjusted EBIT ${j['expected_adjusted_ebit']:,.2f}M."
                ),
            }
        )
    if "peloton_sbc_adjusted_ebitda" in exhibits:
        p = exhibits["peloton_sbc_adjusted_ebitda"]
        entries.append(
            {
                "key": "peloton_sbc_adjusted_ebitda",
                "locator": f"real_statements.json · adjustments!peloton_sbc_adjusted_ebitda ({p['source_slide']})",
                "title": "Peloton Stock-Based Compensation & Adjusted EBITDA Exhibit (Session 5A)",
                "session_ids": list(_ADJUSTMENT_SESSIONS),
                "default_concept_ids": ["concept.operating_income_ebit", "concept.rd_and_lease_capitalization"],
                "text": (
                    f"Peloton ({p['period']}, {p['source_slide']}, {p['unit_label']}): "
                    f"Net Loss ${p['net_loss']:,.1f}M, D&A ${p['da']:,.1f}M, Stock-Based Compensation (SBC) "
                    f"${p['sbc']:,.1f}M. Management's reported Adjusted EBITDA adds back SBC to reach "
                    f"${p['reported_adjusted_ebitda']:,.1f}M; treating SBC as a real equity-dilution expense yields "
                    f"Adjusted EBITDA ex-SBC of ${p['adjusted_ebitda_ex_sbc']:,.1f}M."
                ),
            }
        )
    if "netflix_content_obligations" in exhibits:
        n = exhibits["netflix_content_obligations"]
        entries.append(
            {
                "key": "netflix_content_obligations",
                "locator": f"real_statements.json · adjustments!netflix_content_obligations ({n['source_slide']})",
                "title": "Netflix Content Obligations & Debt Separation Exhibit (Session 3A/5A)",
                "session_ids": [
                    "session.1_03a_balance_sheets_illustrations",
                    "session.1_04a_cashflow_statements_illustrations",
                    *_ADJUSTMENT_SESSIONS,
                ],
                "default_concept_ids": ["concept.debt_vs_equity", "concept.rd_and_lease_capitalization"],
                "text": (
                    f"Netflix ({n['period']}, {n['source_slide']}, {n['unit_label']}): "
                    f"long-term debt ${n['lt_debt']:,.0f}K is separate from streaming content obligations totaling "
                    f"${n['total_content_obligations']:,.0f}K (${n['on_balance_sheet_content_liabilities']:,.0f}K "
                    f"on balance sheet + ${n['off_balance_sheet_content_obligations']:,.0f}K off balance sheet: "
                    f"<1yr ${n['less_than_1_year']:,.0f}K, 1-3yr ${n['years_1_to_3']:,.0f}K, "
                    f"3-5yr ${n['years_3_to_5']:,.0f}K, >5yr ${n['after_5_years']:,.0f}K)."
                ),
            }
        )
    if "global_tax_comparison" in exhibits:
        g = exhibits["global_tax_comparison"]
        rows = "; ".join(
            f"{c['company']} ({c['currency']} {c['unit']}): taxable income {c['taxable_income']:,.1f}, "
            f"taxes {c['taxes']:,.1f}, effective tax rate {c['effective_tax_rate_pct']}%, "
            f"net deferred tax {c['deferred_tax_asset_or_liab']:,.1f}"
            for c in g.get("companies", [])
        )
        entries.append(
            {
                "key": "global_tax_comparison",
                "locator": f"real_statements.json · adjustments!global_tax_comparison ({g['source_slide']})",
                "title": "Effective Tax Rates & Deferred Taxes Across Damodaran Slide Companies (Session 5A)",
                "session_ids": list(_ADJUSTMENT_SESSIONS),
                "default_concept_ids": ["concept.effective_vs_marginal_tax"],
                "text": f"Effective tax rates and deferred taxes ({g['source_slide']}): {rows}.",
            }
        )
    return entries


def build_real_statements_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Build session-bound entries for all 8 verified Accounting slide companies and 1_05a exhibits."""
    entries: list[dict[str, Any]] = []
    for comp in payload.get("companies", []):
        ticker = str(comp["ticker"])
        name = str(comp["name"])
        filing = str(comp["filing_label"])
        unit = str(comp["unit_label"])
        for stmt in comp.get("statements", []):
            stmt_id = str(stmt["id"])
            periods = ", ".join(stmt.get("periods", []))
            lines = [f"{name} ({ticker}) — {stmt['label']} ({filing}, {unit}; periods: {periods}):"]
            for row in stmt.get("rows", []):
                vals = ", ".join(f"{v:,.1f}" if v is not None else "n/a" for v in row.get("values", []))
                flows = f" [flows to: {', '.join(row['flows_to'])}]" if row.get("flows_to") else ""
                lines.append(f"- {row['label']}: [{vals}] — {row.get('plain_meaning', '')}{flows}")
            base_sessions, base_concepts = _STATEMENT_BINDINGS.get(
                stmt_id, (["session.1_01_financial_statements_overview"], ["concept.accounting_identity"])
            )
            sessions = list(base_sessions)
            concepts = list(base_concepts)
            if stmt_id == "balance_sheet" and ticker in {"JWN", "NFLX"}:
                sessions.append("session.1_05a_accounting_inconsistencies_illustrations")
                concepts.append("concept.rd_and_lease_capitalization")
            entries.append(
                {
                    "key": f"{_slugify(ticker)}_{_slugify(stmt_id)}",
                    "locator": f"real_statements.json · {ticker}!{stmt_id}",
                    "title": f"{name} ({ticker}) {stmt['label']}",
                    "session_ids": sessions,
                    "default_concept_ids": concepts,
                    "text": "\n".join(lines),
                }
            )
    entries.extend(_build_adjustments_entries(payload.get("adjustments_exhibits", {})))
    return entries
