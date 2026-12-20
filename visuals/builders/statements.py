"""@macro builder for Class 1 Lesson 1.01 — Three-Statement Map (KO, NFLX, PTON)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    ComparisonTable,
    ControlGroup,
    DataModelEntry,
    EquationBar,
    EquationTerm,
    FlowLinkSpec,
    MetricItem,
    MetricStrip,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    BalanceSheetResult,
    CashFlowResult,
    IncomeStatementResult,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_income_statement,
)
from visuals.builders.company_data import STATEMENT_BASELINES, StatementBaseline
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.pointers import computed_ref, input_ref
from visuals.validator import VisualValidationError


def _compute_company_statements(
    base: StatementBaseline,
    revenue_delta_pct: float,
) -> tuple[IncomeStatementResult, BalanceSheetResult, CashFlowResult]:
    scale = 1.0 + revenue_delta_pct / 100.0
    rev = base.revenue * scale
    cogs = base.cogs * (1.0 + (revenue_delta_pct / 100.0) * base.variable_cost_share)
    is_res = compute_income_statement(
        revenue=rev,
        cogs=cogs,
        sga=base.sga,
        rd=base.rd,
        interest_expense=base.interest_expense,
        non_operating_income=base.non_operating_income,
        tax_rate=base.tax_rate,
    )
    bs_res = compute_balance_sheet(
        cash=base.cash,
        short_term_investments=base.short_term_investments,
        accounts_receivable=base.accounts_receivable,
        inventory=base.inventory,
        other_current_assets=base.other_current_assets,
        ppe_net=base.ppe_net,
        intangibles=base.intangibles,
        goodwill=base.goodwill,
        other_noncurrent_assets=base.other_noncurrent_assets,
        accounts_payable=base.accounts_payable,
        deferred_revenue=base.deferred_revenue,
        short_term_debt=base.short_term_debt,
        other_current_liabilities=base.other_current_liabilities,
        long_term_debt=base.long_term_debt,
        other_long_term_liabilities=base.other_long_term_liabilities,
        mezzanine_equity=base.mezzanine_equity,
    )
    cf_res = compute_cash_flow_statement(
        net_income=is_res.net_income,
        depreciation=base.depreciation,
        amortization=base.amortization,
        stock_based_comp=base.stock_based_comp,
        delta_ncwc=base.delta_ncwc,
        other_operating_cash=base.other_operating_cash,
        capex=base.capex,
        debt_issued=base.debt_issued,
        equity_issued=base.equity_issued,
        dividends=base.dividends,
        buybacks=base.buybacks,
    )
    return is_res, bs_res, cf_res


@macro(
    name="three_statements",
    title="Three-Statement Linkage Map",
    summary="Explore real FY2019 Coca-Cola, Netflix, and Peloton statements with live cross-statement flow links.",
    mode="lesson",
    concept_ids=(
        "concept.income_statement",
        "concept.balance_sheet",
        "concept.cash_flow_statement",
        "concept.three_statement_links",
    ),
    default_params={
        "company": "KO",
        "compare_with": "NONE",
        "revenue_delta_pct": 0.0,
    },
)
def build_three_statements(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Three-Statement Linkage Map A2UI v1.0 VisualSurfaceSnapshot."""
    company = str(params["company"]).upper()
    compare_with = str(params["compare_with"]).upper()
    if company not in STATEMENT_BASELINES:
        raise VisualValidationError([f"three_statements unsupported company {company!r}"])
    if compare_with != "NONE" and compare_with not in STATEMENT_BASELINES:
        raise VisualValidationError([f"three_statements unsupported compare_with {compare_with!r}"])
    raw_delta = params["revenue_delta_pct"]
    if isinstance(raw_delta, bool) or not isinstance(raw_delta, (int, float)):
        raise VisualValidationError(["three_statements revenue_delta_pct must be numeric"])
    revenue_delta_pct = float(raw_delta)
    if not math.isfinite(revenue_delta_pct) or not (-100.0 <= revenue_delta_pct <= 1000.0):
        raise VisualValidationError(["three_statements revenue_delta_pct must be between -100.0 and 1000.0"])

    primary = STATEMENT_BASELINES[company]
    p_is, p_bs, p_cf = _compute_company_statements(primary, revenue_delta_pct)

    has_peer = compare_with != "NONE" and compare_with != company
    columns = ["Line Item ($M)", f"{primary.ticker} ({primary.filing_label.split()[0]})"]
    data_entries: list[DataModelEntry] = [
        DataModelEntry(path="/inputs/company", value=company),
        DataModelEntry(path="/inputs/compare_with", value=compare_with),
        DataModelEntry(path="/inputs/revenue_delta_pct", value=revenue_delta_pct),
        DataModelEntry(path="/computed/revenue", value=p_is.revenue),
        DataModelEntry(path="/computed/operating_income", value=p_is.operating_income),
        DataModelEntry(path="/computed/net_income", value=p_is.net_income),
        DataModelEntry(path="/computed/operating_cash_flow", value=p_cf.operating_cash_flow),
        DataModelEntry(path="/computed/free_cash_flow", value=p_cf.free_cash_flow),
        DataModelEntry(path="/computed/cash", value=p_bs.cash_and_short_term_investments),
        DataModelEntry(path="/computed/total_assets", value=p_bs.total_assets),
        DataModelEntry(path="/computed/total_liabilities", value=p_bs.total_liabilities),
        DataModelEntry(path="/computed/mezzanine_equity", value=p_bs.mezzanine_equity),
        DataModelEntry(path="/computed/book_equity", value=p_bs.book_equity),
        DataModelEntry(path="/computed/bs_balanced", value=p_bs.balances),
    ]

    peer_has_mezz = False
    if has_peer:
        peer = STATEMENT_BASELINES[compare_with]
        peer_is, peer_bs, peer_cf = _compute_company_statements(peer, 0.0)
        peer_has_mezz = peer_bs.mezzanine_equity != 0.0
        columns.append(f"{peer.ticker} ({peer.filing_label.split()[0]})")
        data_entries.extend(
            [
                DataModelEntry(path="/computed/peer_revenue", value=peer_is.revenue),
                DataModelEntry(path="/computed/peer_operating_income", value=peer_is.operating_income),
                DataModelEntry(path="/computed/peer_net_income", value=peer_is.net_income),
                DataModelEntry(path="/computed/peer_operating_cash_flow", value=peer_cf.operating_cash_flow),
                DataModelEntry(path="/computed/peer_free_cash_flow", value=peer_cf.free_cash_flow),
                DataModelEntry(path="/computed/peer_cash", value=peer_bs.cash_and_short_term_investments),
                DataModelEntry(path="/computed/peer_total_assets", value=peer_bs.total_assets),
                DataModelEntry(path="/computed/peer_mezzanine_equity", value=peer_bs.mezzanine_equity),
                DataModelEntry(path="/computed/peer_book_equity", value=peer_bs.book_equity),
            ]
        )

    row_defs = [
        ("row.revenue", "IS · Net Revenue", "/computed/revenue", "/computed/peer_revenue"),
        ("row.ebit", "IS · Operating Income (EBIT)", "/computed/operating_income", "/computed/peer_operating_income"),
        ("row.net_income", "IS · Net Income", "/computed/net_income", "/computed/peer_net_income"),
        ("row.ocf", "CF · Operating Cash Flow", "/computed/operating_cash_flow", "/computed/peer_operating_cash_flow"),
        ("row.fcf", "CF · Free Cash Flow", "/computed/free_cash_flow", "/computed/peer_free_cash_flow"),
        ("row.cash", "BS · Cash & Short-Term Inv.", "/computed/cash", "/computed/peer_cash"),
        ("row.total_assets", "BS · Total Assets", "/computed/total_assets", "/computed/peer_total_assets"),
    ]
    if p_bs.mezzanine_equity != 0.0 or peer_has_mezz:
        row_defs.append(
            (
                "row.mezzanine",
                "BS · Mezzanine Preferred",
                "/computed/mezzanine_equity",
                "/computed/peer_mezzanine_equity",
            )
        )
    row_defs.append(("row.book_equity", "BS · Book Equity", "/computed/book_equity", "/computed/peer_book_equity"))

    rows = [
        TableRowSpec(
            row_id=row_id,
            label=label,
            cells=([computed_ref(primary_path), computed_ref(peer_path)] if has_peer else [computed_ref(primary_path)]),
        )
        for row_id, label, primary_path, peer_path in row_defs
    ]

    return VisualSurfaceSnapshot(
        surface_id="surf.three_statements",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title=f"{primary.name} — Three-Statement Map",
        components=[
            VisualStage(
                id="stage_statements",
                title=f"{primary.name} — Three-Statement Map",
                subtitle=primary.filing_label,
                mode="lesson",
                children=["metrics_stmt", "tbl_stmt", "ctrl_stmt", "eq_stmt"],
            ),
            MetricStrip(
                id="metrics_stmt",
                items=[
                    MetricItem(label="Revenue ($M)", value=computed_ref("/computed/revenue"), unit="$M"),
                    MetricItem(label="EBIT ($M)", value=computed_ref("/computed/operating_income"), unit="$M"),
                    MetricItem(
                        label="Operating CF ($M)",
                        value=computed_ref("/computed/operating_cash_flow"),
                        unit="$M",
                        tone="positive" if p_cf.operating_cash_flow >= 0 else "negative",
                    ),
                    MetricItem(label="Total Assets ($M)", value=computed_ref("/computed/total_assets"), unit="$M"),
                ],
            ),
            ComparisonTable(
                id="tbl_stmt",
                title="Income Statement -> Cash Flow -> Balance Sheet Links",
                columns=columns,
                rows=rows,
                flow_links=[
                    FlowLinkSpec(from_row_id="row.net_income", to_row_id="row.ocf", label="Starts Cash Flow"),
                    FlowLinkSpec(from_row_id="row.ocf", to_row_id="row.cash", label="Builds Bank Cash"),
                    FlowLinkSpec(from_row_id="row.net_income", to_row_id="row.book_equity", label="Retained Earnings"),
                ],
            ),
            ControlGroup(
                id="ctrl_stmt",
                title="Switch Real Filing or Stress Revenue",
                controls=[
                    VisualControl(
                        control_id="ctrl.company",
                        control_kind="segmented",
                        label="Company",
                        binding=input_ref("/inputs/company"),
                        options=["KO", "NFLX", "PTON"],
                    ),
                    VisualControl(
                        control_id="ctrl.compare_with",
                        control_kind="segmented",
                        label="Compare With",
                        binding=input_ref("/inputs/compare_with"),
                        options=["NONE", "KO", "NFLX", "PTON"],
                    ),
                    VisualControl(
                        control_id="ctrl.revenue_delta_pct",
                        control_kind="slider",
                        label="Revenue Shock (%)",
                        binding=input_ref("/inputs/revenue_delta_pct"),
                        min_value=-30.0,
                        max_value=30.0,
                        step=5.0,
                        unit="%",
                    ),
                ],
            ),
            EquationBar(
                id="eq_stmt",
                left_label="Total Assets",
                left_value=computed_ref("/computed/total_assets"),
                operator="=",
                right_terms=[
                    EquationTerm(label="Total Liabilities", value=computed_ref("/computed/total_liabilities")),
                    *(
                        [EquationTerm(label="Mezzanine Preferred", value=computed_ref("/computed/mezzanine_equity"))]
                        if p_bs.mezzanine_equity != 0.0
                        else []
                    ),
                    EquationTerm(label="Book Equity", value=computed_ref("/computed/book_equity")),
                ],
                balanced=computed_ref("/computed/bs_balanced"),
            ),
        ],
        data_model=data_entries,
    )
