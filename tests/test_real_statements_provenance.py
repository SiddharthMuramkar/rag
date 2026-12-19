"""Permanent provenance and accounting-identity regression tests for content/datasets/real_statements.json.

Cross-checks all 8 Damodaran Class 1 companies (KO, NFLX, PTON, TM, TOT, HSBC, RDY, JWN) and all
5 Session 5A adjustment exhibits against primary slides/filings and deterministic core/finance math.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from core.finance.adjustments import (
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.statements import compute_balance_sheet
from retrieval.pipeline.sheet_entries import build_real_statements_entries
from widgets.schemas import ratio_drilldown, statement_explorer
from widgets.schemas.statement_explorer import CompanyFiling

REPO_ROOT = Path(__file__).resolve().parents[1]
DATASET_PATH = REPO_ROOT / "content" / "datasets" / "real_statements.json"
ASSESSMENT_ONLY_RE = re.compile(r"\b(google|alphabet|navistar)\b", re.IGNORECASE)


def _load_payload() -> dict[str, Any]:
    data = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return data


def _stmt_rows(company: dict[str, Any], statement_id: str) -> dict[str, dict[str, Any]]:
    for stmt in company["statements"]:
        if stmt["id"] == statement_id:
            return {row["key"]: row for row in stmt["rows"]}
    raise KeyError(f"Missing statement {statement_id!r} on {company['company_id']}")


def _vals(rows: dict[str, dict[str, Any]], key: str) -> list[float]:
    return [float(v) for v in rows[key]["values"]]


def test_zero_assessment_only_companies_schema_and_consumers() -> None:
    """Dataset excludes Google/Alphabet/Navistar, validates CompanyFiling schema, and feeds consumers cleanly."""
    raw_text = DATASET_PATH.read_text(encoding="utf-8")
    assert ASSESSMENT_ONLY_RE.search(raw_text) is None, "Assessment-only company leaked into real_statements.json"

    payload = _load_payload()
    companies = payload["companies"]
    assert len(companies) == 8
    assert {c["ticker"] for c in companies} == {"KO", "NFLX", "PTON", "TM", "TOT", "HSBC", "RDY", "JWN"}
    assert set(payload["adjustments_exhibits"]) == {
        "amgen_rd_capitalization",
        "nordstrom_post_asc842_leases",
        "peloton_sbc_adjusted_ebitda",
        "netflix_content_obligations",
        "global_tax_comparison",
    }

    for comp_raw in companies:
        filing = CompanyFiling.model_validate(comp_raw)
        targets = {f"{stmt.id}.{row.key}" for stmt in filing.statements for row in stmt.rows}
        for stmt in filing.statements:
            for row in stmt.rows:
                assert len(row.values) == len(stmt.periods)
                for target in row.flows_to:
                    assert target in targets, f"{filing.ticker}: broken flows_to {target!r}"

    entries = build_real_statements_entries(payload)
    assert len(entries) == 29  # 8 companies * 3 statements + 5 adjustment exhibits
    assert len(statement_explorer.build_fixture().companies) == 8
    assert len(ratio_drilldown.build_fixture().companies) >= 2


def test_all_eight_companies_vertical_subtotals_and_three_statement_identities() -> None:
    """Every company passes IS subtotals, BS subtotals & balance identity, and CF reconciliation across all periods."""
    payload = _load_payload()
    by_ticker = {c["ticker"]: c for c in payload["companies"]}

    # 1. Income Statement vertical subtotals (strict 1e-4 except Peloton S-1 printed $0.1M rounding).
    is_checks: dict[str, tuple[float, list[tuple[str, list[tuple[str, float]]]]]] = {
        "KO": (
            1e-4,
            [
                ("gross_profit", [("revenues", 1), ("cogs", -1)]),
                ("operating_income", [("gross_profit", 1), ("sga", -1), ("other_op", -1)]),
                (
                    "pretax_income",
                    [
                        ("operating_income", 1),
                        ("interest_income", 1),
                        ("interest_expense", -1),
                        ("equity_income", 1),
                        ("other_income", 1),
                    ],
                ),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "NFLX": (
            1e-4,
            [
                ("gross_profit", [("revenues", 1), ("cogs", -1)]),
                ("operating_income", [("gross_profit", 1), ("marketing", -1), ("tech_dev", -1), ("ga", -1)]),
                ("pretax_income", [("operating_income", 1), ("interest_expense", -1), ("other_income_net", 1)]),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "PTON": (
            0.11,
            [
                ("total_revenue", [("cf_rev", 1), ("sub_rev", 1), ("other_rev", 1)]),
                ("gross_profit", [("total_revenue", 1), ("total_cogs", -1)]),
                ("operating_expenses", [("rd", 1), ("sales_marketing", 1), ("ga", 1)]),
                ("operating_income", [("gross_profit", 1), ("operating_expenses", -1)]),
                ("pretax_income", [("operating_income", 1), ("other_income_net", 1)]),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "TM": (
            1e-4,
            [
                ("revenues", [("product_sales", 1), ("financing_rev", 1)]),
                ("operating_income", [("revenues", 1), ("cogs", -1), ("financing_cost", -1), ("sga", -1)]),
                (
                    "pretax_income",
                    [
                        ("operating_income", 1),
                        ("interest_dividend_income", 1),
                        ("interest_expense", -1),
                        ("other_non_op", 1),
                    ],
                ),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1), ("equity_income", 1)]),
            ],
        ),
        "TOT": (
            1e-4,
            [
                ("revenues", [("gross_sales", 1), ("excise_taxes", -1)]),
                (
                    "operating_income",
                    [("revenues", 1), ("purchases", -1), ("other_op", -1), ("exploration_costs", -1), ("ddi", -1)],
                ),
                (
                    "pretax_income",
                    [
                        ("operating_income", 1),
                        ("other_inc_exp_net", 1),
                        ("cost_of_net_debt", -1),
                        ("other_fin_net", 1),
                        ("equity_income", 1),
                    ],
                ),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "HSBC": (
            1e-4,
            [
                ("net_interest_income", [("interest_income", 1), ("interest_expense", -1)]),
                (
                    "total_operating_income",
                    [("net_interest_income", 1), ("net_fee_income", 1), ("other_operating_rev", 1)],
                ),
                (
                    "net_operating_income",
                    [("total_operating_income", 1), ("insurance_claims", -1), ("credit_losses", -1)],
                ),
                ("operating_income", [("net_operating_income", 1), ("operating_expenses", -1)]),
                ("pretax_income", [("operating_income", 1), ("associates_income", 1)]),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "RDY": (
            1e-4,
            [
                ("revenues", [("sales", 1), ("service_license_other_rev", 1)]),
                (
                    "operating_income",
                    [
                        ("revenues", 1),
                        ("materials_and_inv", -1),
                        ("employee_benefits", -1),
                        ("da", -1),
                        ("selling_other", -1),
                    ],
                ),
                ("pretax_income", [("operating_income", 1), ("other_income", 1), ("interest_expense", -1)]),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
        "JWN": (
            1e-4,
            [
                ("revenues", [("net_sales", 1), ("credit_card_rev", 1)]),
                ("gross_profit", [("revenues", 1), ("cogs", -1)]),
                ("operating_income", [("gross_profit", 1), ("sga", -1)]),
                ("pretax_income", [("operating_income", 1), ("interest_expense", -1)]),
                ("net_income", [("pretax_income", 1), ("income_taxes", -1)]),
            ],
        ),
    }
    for ticker, (tol, formulas) in is_checks.items():
        inc = _stmt_rows(by_ticker[ticker], "income_statement")
        n_periods = len(by_ticker[ticker]["statements"][0]["periods"])
        for target_key, terms in formulas:
            expected = _vals(inc, target_key)
            for idx in range(n_periods):
                actual = sum(sign * _vals(inc, k)[idx] for k, sign in terms)
                assert abs(actual - expected[idx]) <= tol, (
                    f"{ticker} IS {target_key}[{idx}]: {actual} != {expected[idx]}"
                )

    # 2. Balance Sheet vertical subtotals & compute_balance_sheet() across all 8 companies / 16 periods.
    for ticker, comp in by_ticker.items():
        bs_stmt = next(s for s in comp["statements"] if s["id"] == "balance_sheet")
        bs = {r["key"]: r for r in bs_stmt["rows"]}
        keys = [r["key"] for r in bs_stmt["rows"] if r["role"] != "header"]
        n_bs = len(bs_stmt["periods"])
        for idx in range(n_bs):
            ta = _vals(bs, "total_assets")[idx]
            tl = _vals(bs, "total_liabilities")[idx]
            eq_key = "total_equity" if "total_equity" in bs else "book_equity"
            eq = _vals(bs, eq_key)[idx]
            mezz = _vals(bs, "mezzanine")[idx] if "mezzanine" in bs else 0.0
            tle = _vals(bs, "total_liabilities_and_equity")[idx]

            # Vertical asset & liability subtotals
            if "current_assets" in bs:
                ca_keys = keys[: keys.index("current_assets")]
                nca_keys = keys[keys.index("current_assets") + 1 : keys.index("total_assets")]
                assert abs(sum(_vals(bs, k)[idx] for k in ca_keys) - _vals(bs, "current_assets")[idx]) <= 1e-4
                assert abs(_vals(bs, "current_assets")[idx] + sum(_vals(bs, k)[idx] for k in nca_keys) - ta) <= 1e-4
            else:
                asset_keys = keys[: keys.index("total_assets")]
                assert abs(sum(_vals(bs, k)[idx] for k in asset_keys) - ta) <= 1e-4

            if "current_liabilities" in bs:
                cl_keys = keys[keys.index("total_assets") + 1 : keys.index("current_liabilities")]
                ncl_keys = keys[keys.index("current_liabilities") + 1 : keys.index("total_liabilities")]
                assert abs(sum(_vals(bs, k)[idx] for k in cl_keys) - _vals(bs, "current_liabilities")[idx]) <= 1e-4
                assert (
                    abs(_vals(bs, "current_liabilities")[idx] + sum(_vals(bs, k)[idx] for k in ncl_keys) - tl) <= 1e-4
                )
            else:
                liab_keys = keys[keys.index("total_assets") + 1 : keys.index("total_liabilities")]
                assert abs(sum(_vals(bs, k)[idx] for k in liab_keys) - tl) <= 1e-4

            assert abs((tl + mezz + eq) - ta) <= 1e-4, f"{ticker} BS[{idx}]: L+M+E != TA"
            assert abs(ta - tle) <= 1e-4, f"{ticker} BS[{idx}]: TA != TLE"

            cash_val = _vals(bs, "cash" if "cash" in bs else "cash_st_inv")[idx]
            rou_val = _vals(bs, "rou_assets")[idx] if "rou_assets" in bs else 0.0
            ol_c = _vals(bs, "operating_lease_current")[idx] if "operating_lease_current" in bs else 0.0
            ol_nc = _vals(bs, "operating_lease_noncurrent")[idx] if "operating_lease_noncurrent" in bs else 0.0
            lt_debt = _vals(bs, "lt_debt")[idx] if "lt_debt" in bs else 0.0
            res = compute_balance_sheet(
                cash=cash_val,
                rou_assets=rou_val,
                other_noncurrent_assets=ta - cash_val - rou_val,
                operating_lease_current=ol_c,
                long_term_debt=lt_debt,
                operating_lease_noncurrent=ol_nc,
                other_long_term_liabilities=(tl - ol_c - lt_debt - ol_nc) + mezz,
                book_equity=eq,
            )
            assert res.balances is True, f"{ticker} BS[{idx}] failed core/finance compute_balance_sheet"

        # 3. Cash Flow reconciliation + IS starting-line linkage across all periods.
        inc = _stmt_rows(comp, "income_statement")
        cf_stmt = next(s for s in comp["statements"] if s["id"] == "cash_flow")
        cf = {r["key"]: r for r in cf_stmt["rows"]}
        for idx in range(len(cf_stmt["periods"])):
            ocf = _vals(cf, "operating_cash_flow")[idx]
            icf = _vals(cf, "investing_cash_flow")[idx]
            fcf = _vals(cf, "financing_cash_flow")[idx]
            fx = _vals(cf, "fx")[idx] if "fx" in cf else 0.0
            chg = _vals(cf, "change_in_cash")[idx]
            assert abs((ocf + icf + fcf + fx) - chg) <= 1e-4, f"{ticker} CF[{idx}] sum mismatch"
            start_key = "net_income" if "net_income" in cf else "pretax_income"
            assert _vals(cf, start_key)[idx] == _vals(inc, start_key)[idx], f"{ticker} CF-IS start mismatch"


def test_primary_filing_and_damodaran_slide_anchors() -> None:
    """Lock primary Class 1 slide & SEC/IFRS/Ind-AS filing anchors across all 8 companies."""
    by_ticker = {c["ticker"]: c for c in _load_payload()["companies"]}

    # Coca-Cola FY2019 (Sessions 2A-4A Slide 5)
    ko_is, ko_bs, ko_cf = (
        _stmt_rows(by_ticker["KO"], "income_statement"),
        _stmt_rows(by_ticker["KO"], "balance_sheet"),
        _stmt_rows(by_ticker["KO"], "cash_flow"),
    )
    assert (_vals(ko_is, "revenues")[2], _vals(ko_is, "operating_income")[2], _vals(ko_is, "net_income")[2]) == (
        37266.0,
        10086.0,
        8985.0,
    )
    assert (_vals(ko_bs, "total_assets")[1], _vals(ko_bs, "total_liabilities")[1], _vals(ko_bs, "total_equity")[1]) == (
        86381.0,
        65283.0,
        21098.0,
    )
    assert (
        _vals(ko_cf, "operating_cash_flow")[2],
        _vals(ko_cf, "capex")[2],
        _vals(ko_cf, "dividends")[2],
        _vals(ko_cf, "buybacks")[2],
    ) == (
        10471.0,
        -2054.0,
        -6845.0,
        -1103.0,
    )

    # Netflix FY2019 (Sessions 2A-4A Slide 4; Session 5A Slide 6): LT debt cleanly separated from content liabilities
    nflx_bs = _stmt_rows(by_ticker["NFLX"], "balance_sheet")
    nflx_cf = _stmt_rows(by_ticker["NFLX"], "cash_flow")
    assert _vals(nflx_bs, "lt_debt") == [10360058.0, 14759260.0]
    assert _vals(nflx_bs, "lt_content_liab") == [3759026.0, 3334323.0]
    assert _vals(nflx_bs, "other_lt_liab") == [129231.0, 1444276.0]
    assert (_vals(nflx_cf, "operating_cash_flow")[2], _vals(nflx_cf, "additions")[2], _vals(nflx_cf, "amort")[2]) == (
        -2887322.0,
        -13916683.0,
        9216247.0,
    )

    # Peloton FY2019 S-1 (Session 3A Slide 3): -$538.6M deficit + $941.1M mezzanine -> +$402.5M pro forma equity
    pton_bs = _stmt_rows(by_ticker["PTON"], "balance_sheet")
    pton_cf = _stmt_rows(by_ticker["PTON"], "cash_flow")
    assert _vals(pton_bs, "mezzanine") == [406.3, 941.1]
    assert _vals(pton_bs, "book_equity") == [-315.6, -538.6]
    assert round(_vals(pton_bs, "mezzanine")[1] + _vals(pton_bs, "book_equity")[1], 1) == 402.5
    assert round(_vals(pton_bs, "mezzanine")[0] + _vals(pton_bs, "book_equity")[0], 1) == 90.7
    assert _vals(pton_cf, "sbc")[2] == 89.5
    assert "+$402.5M" in pton_bs["mezzanine"]["plain_meaning"]
    assert "+$402.5M" in pton_bs["book_equity"]["plain_meaning"]
    assert "$402.5M" in pton_bs["total_liabilities_and_equity"]["plain_meaning"]

    # Nordstrom FY2019 Form 10-K (Session 5A Slide 4 & SEC 10-K Item 8 p. 40, Acc. 0000072333-20-000078)
    jwn_bs = _stmt_rows(by_ticker["JWN"], "balance_sheet")
    jwn_cf = _stmt_rows(by_ticker["JWN"], "cash_flow")
    assert (
        _vals(jwn_bs, "rou_assets")[1],
        _vals(jwn_bs, "operating_lease_current")[1],
        _vals(jwn_bs, "operating_lease_noncurrent")[1],
    ) == (
        1774.0,
        244.0,
        1875.0,
    )
    assert _vals(jwn_bs, "operating_lease_current")[1] + _vals(jwn_bs, "operating_lease_noncurrent")[1] == 2119.0
    assert _vals(jwn_bs, "lt_debt")[1] == 2676.0
    assert _vals(jwn_bs, "lt_debt")[1] + 2119.0 == 4795.0
    assert _vals(jwn_cf, "capex") == [-654.0, -935.0]  # Regression guard: FY2018 CapEx is -$654M (not -$707M)
    assert _vals(jwn_cf, "da") == [669.0, 671.0]

    # Toyota, Total, HSBC, Dr. Reddy's primary slide anchors
    assert _vals(_stmt_rows(by_ticker["TM"], "balance_sheet"), "mezzanine") == [498073.0, 504169.0]
    assert _vals(_stmt_rows(by_ticker["TOT"], "income_statement"), "operating_income")[2] == 16257.0
    assert _vals(_stmt_rows(by_ticker["HSBC"], "balance_sheet"), "total_assets")[1] == 2715152.0
    assert _vals(_stmt_rows(by_ticker["RDY"], "income_statement"), "income_taxes")[1] == -1619.0
    assert "Standalone" in by_ticker["RDY"]["filing_label"]


def test_all_five_adjustments_exhibits_provenance_and_core_finance_math() -> None:
    """Every Session 5A exhibit matches deterministic core/finance formulas and cross-links to company filings."""
    payload = _load_payload()
    by_ticker = {c["ticker"]: c for c in payload["companies"]}
    adj = payload["adjustments_exhibits"]

    # 1. Amgen 10-year R&D capitalization (Session 5A Slide 8) + restated ROE/ROIC
    amgen = adj["amgen_rd_capitalization"]
    rd = compute_rd_capitalization(
        amgen["current_rd"],
        amgen["past_rd_oldest_first"],
        amgen["amort_life"],
        stated_ebit=amgen["stated_ebit"],
        stated_book_equity=amgen["stated_book_equity"],
    )
    assert rd.unamortized_research_asset == amgen["expected_unamortized_research_asset"] == 13283.6
    assert rd.current_amortization == amgen["expected_current_amortization"] == 1694.1
    assert rd.net_rd_adjustment == amgen["expected_net_rd_adjustment"] == 1335.9
    assert rd.adjusted_ebit == amgen["expected_adjusted_ebit"] == 6929.9
    assert rd.adjusted_book_equity == amgen["expected_adjusted_book_equity"] == 31152.6
    stated_ratios = compute_accounting_ratios(
        revenue=1.0,
        ebit=amgen["stated_ebit"],
        net_income=amgen["stated_net_income"],
        depreciation=0.0,
        interest_expense=0.0,
        tax_rate=0.0,
        book_equity=amgen["stated_book_equity"],
        total_debt=amgen["stated_invested_capital"] - amgen["stated_book_equity"],
        cash=0.0,
    )
    restated_ratios = compute_accounting_ratios(
        revenue=1.0,
        ebit=rd.adjusted_ebit,
        net_income=amgen["stated_net_income"] + rd.net_rd_adjustment,
        depreciation=0.0,
        interest_expense=0.0,
        tax_rate=0.0,
        book_equity=rd.adjusted_book_equity,
        total_debt=amgen["stated_invested_capital"] - amgen["stated_book_equity"],
        cash=0.0,
    )
    assert (stated_ratios.roe_pct, restated_ratios.roe_pct) == (23.48, 17.76)
    assert (stated_ratios.roic_pretax_pct, restated_ratios.roic_pretax_pct) == (25.44, 19.65)
    assert restated_ratios.invested_capital == 35268.6

    # 2. Nordstrom post-ASC 842 operating leases (Session 5A Slide 4 & FY2019 10-K Note 2)
    jwn_ex = adj["nordstrom_post_asc842_leases"]
    assert (
        sum(jwn_ex["annual_commitments"]) + jwn_ex["thereafter_commitment"]
        == jwn_ex["total_undiscounted_payments"]
        == 2701.0
    )
    assert jwn_ex["current_operating_lease_liability"] + jwn_ex["noncurrent_operating_lease_liability"] == 2119.0
    assert (
        jwn_ex["reported_operating_lease_liability"] + jwn_ex["lt_debt"] == jwn_ex["stated_debt_incl_leases"] == 4795.0
    )
    lease = compute_lease_capitalization(
        jwn_ex["annual_commitments"],
        jwn_ex["pre_tax_cost_of_debt_pct"],
        stated_debt=jwn_ex["stated_debt_incl_leases"],
        stated_ebit=jwn_ex["stated_ebit"],
        thereafter_commitment=jwn_ex["thereafter_commitment"],
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=jwn_ex["reported_operating_lease_liability"],
    )
    assert lease.adjusted_debt == jwn_ex["expected_adjusted_debt"] == 4795.0
    assert lease.imputed_interest == jwn_ex["expected_imputed_interest"] == 99.59
    assert lease.adjusted_ebit == jwn_ex["expected_adjusted_ebit"] == 883.59

    # 3. Peloton FY2019 Adjusted EBITDA & SBC add-back (Session 5A Slide 11)
    pton_ex = adj["peloton_sbc_adjusted_ebitda"]
    pton_is, pton_cf = _stmt_rows(by_ticker["PTON"], "income_statement"), _stmt_rows(by_ticker["PTON"], "cash_flow")
    assert pton_ex["net_loss"] == _vals(pton_is, "net_income")[2] == -195.6
    assert pton_ex["sbc"] == _vals(pton_cf, "sbc")[2] == 89.5
    recomputed_adj = (
        pton_ex["net_loss"]
        - pton_ex["other_income_net"]
        + pton_ex["tax_provision"]
        + pton_ex["da"]
        + pton_ex["sbc"]
        + pton_ex["transaction_costs"]
        + pton_ex["litigation"]
        + pton_ex["ground_lease"]
    )
    assert round(recomputed_adj, 1) == pton_ex["reported_adjusted_ebitda"] == -71.3
    assert round(pton_ex["reported_adjusted_ebitda"] - pton_ex["sbc"], 1) == pton_ex["adjusted_ebitda_ex_sbc"] == -160.8

    # 4. Netflix FY2019 streaming content obligations vs LT debt (Session 5A Slide 6)
    nflx_ex = adj["netflix_content_obligations"]
    nflx_bs = _stmt_rows(by_ticker["NFLX"], "balance_sheet")
    bucket_sum = (
        nflx_ex["less_than_1_year"] + nflx_ex["years_1_to_3"] + nflx_ex["years_3_to_5"] + nflx_ex["after_5_years"]
    )
    assert bucket_sum == nflx_ex["total_content_obligations"] == 19490082.0
    assert (
        _vals(nflx_bs, "current_content_liab")[1] + _vals(nflx_bs, "lt_content_liab")[1]
        == nflx_ex["on_balance_sheet_content_liabilities"]
        == 7747884.0
    )
    assert (
        nflx_ex["on_balance_sheet_content_liabilities"] + nflx_ex["off_balance_sheet_content_obligations"] == 19490082.0
    )
    assert nflx_ex["lt_debt"] == _vals(nflx_bs, "lt_debt")[1] == 14759260.0

    # 5. Global 6-company tax comparison (Session 5A Slide 2)
    tax_rows = {row["company"]: row for row in adj["global_tax_comparison"]["companies"]}
    assert set(tax_rows) == {"Peloton", "Netflix", "Coca-Cola", "Toyota", "HSBC", "Dr. Reddy's"}
    assert tax_rows["HSBC"]["currency"] == "USD"  # Corrects HK$ slide typo
    assert (
        tax_rows["Toyota"]["taxable_income"]
        == _vals(_stmt_rows(by_ticker["TM"], "income_statement"), "pretax_income")[0]
        == 2285465.0
    )
    for name, row in tax_rows.items():
        if row["taxable_income"] <= 0:
            assert row["effective_tax_rate_pct"] == 0.0
        else:
            ratio = (
                195315.0 / 2062231.0 * 100.0 if name == "Netflix" else (row["taxes"] / row["taxable_income"]) * 100.0
            )
            assert abs(round(ratio, 2) - row["effective_tax_rate_pct"]) <= 0.01, f"Tax ETR mismatch for {name}"
