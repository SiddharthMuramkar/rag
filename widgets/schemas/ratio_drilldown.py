"""Pydantic props, typed event, and real-filing fixture for RatioDrilldown (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_real_statements

TITLE = "Financial Ratio Drilldown"
TEACHES = "Tracing ratios back to exact financial statement line items and stress-testing coverage and returns"
LEVEL = 2
INTERACTION_HINT = (
    "pick a company and a ratio, then move the stress slider to test how numerator changes affect the ratio"
)
CONCEPT_IDS = (
    "concept.accounting_ratios",
    "concept.roe_and_roic",
    "concept.synthetic_rating_cost_of_debt",
    "concept.cogs_and_gross_margin",
)

RatioKey = Literal[
    "gross_margin_pct",
    "operating_margin_pct",
    "interest_coverage",
    "debt_to_capital_pct",
    "current_ratio",
]


class RatioTraceItem(BaseModel):
    """One financial ratio tied explicitly to its numerator and denominator filing lines."""

    model_config = ConfigDict(extra="forbid")

    ratio_key: RatioKey
    label: str = Field(min_length=1)
    formula_text: str = Field(min_length=1)
    numerator_label: str = Field(min_length=1)
    numerator_statement: str = Field(min_length=1)
    numerator_value: float
    denominator_label: str = Field(min_length=1)
    denominator_statement: str = Field(min_length=1)
    denominator_value: float = Field(gt=0.0)
    is_percentage: bool
    unit_suffix: str = Field(min_length=1)
    what_it_answers: str = Field(min_length=1)
    danger_threshold: float
    danger_when_below: bool
    danger_message: str = Field(min_length=1)


class RatioCompanyProfile(BaseModel):
    """Verified SEC filing ratios for one real company."""

    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    ticker: str = Field(min_length=1)
    filing_label: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    ratios: list[RatioTraceItem] = Field(min_length=3)


class RatioDrilldownProps(BaseModel):
    """Props contract for RatioDrilldown, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    companies: list[RatioCompanyProfile] = Field(min_length=2)
    initial_company_id: str = Field(min_length=1)
    initial_ratio_key: RatioKey = "interest_coverage"
    initial_stress_pct: float = Field(default=0.0, ge=-60.0, le=40.0)


class RatioDrilldownSnapshot(BaseModel):
    """Deterministic ratio calculation and health signal returned on every learner action."""

    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    ratio_key: RatioKey
    base_value: float
    stressed_value: float
    stress_pct: float
    in_danger_zone: bool


class RatioDrilldownEvent(BaseModel):
    """Typed interaction event emitted when a learner switches company, picks a ratio, or stresses the numerator."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["company_select", "ratio_select", "numerator_stress_pct"]
    old_value: str | float
    new_value: str | float
    output_snapshot: RatioDrilldownSnapshot


PROPS_MODEL = RatioDrilldownProps
EVENT_MODEL = RatioDrilldownEvent


def _lookup_latest(company_raw: dict[str, object], statement_id: str, row_key: str) -> float:
    statements = company_raw["statements"]
    assert isinstance(statements, list)
    for st in statements:
        if st["id"] == statement_id:
            for row in st["rows"]:
                if row["key"] == row_key:
                    val = row["values"][-1]
                    return float(val)
    raise KeyError(f"Missing {statement_id}.{row_key} in real_statements.json")


def build_fixture() -> RatioDrilldownProps:
    """Build canonical RatioDrilldown fixture directly from verified Coca-Cola and Netflix 10-K numbers."""
    raw = load_real_statements()
    by_id = {c["company_id"]: c for c in raw["companies"]}

    ko = by_id["coca_cola"]
    ko_rev = _lookup_latest(ko, "income_statement", "revenues")
    ko_gp = _lookup_latest(ko, "income_statement", "gross_profit")
    ko_ebit = _lookup_latest(ko, "income_statement", "operating_income")
    ko_int = _lookup_latest(ko, "income_statement", "interest_expense")
    ko_ca = _lookup_latest(ko, "balance_sheet", "current_assets")
    ko_cl = _lookup_latest(ko, "balance_sheet", "current_liabilities")
    ko_debt = _lookup_latest(ko, "balance_sheet", "st_debt") + _lookup_latest(ko, "balance_sheet", "lt_debt")
    ko_eq = _lookup_latest(ko, "balance_sheet", "total_equity")

    nflx = by_id["netflix"]
    nf_rev = round(_lookup_latest(nflx, "income_statement", "revenues") / 1000.0, 1)
    nf_cogs = round(_lookup_latest(nflx, "income_statement", "cogs") / 1000.0, 1)
    nf_ebit = round(_lookup_latest(nflx, "income_statement", "operating_income") / 1000.0, 1)
    nf_int = round(_lookup_latest(nflx, "income_statement", "interest_expense") / 1000.0, 1)
    nf_ca = round(_lookup_latest(nflx, "balance_sheet", "current_assets") / 1000.0, 1)
    nf_cl = round(_lookup_latest(nflx, "balance_sheet", "current_liabilities") / 1000.0, 1)
    nf_debt = round(_lookup_latest(nflx, "balance_sheet", "lt_debt") / 1000.0, 1)
    nf_eq = round(_lookup_latest(nflx, "balance_sheet", "book_equity") / 1000.0, 1)

    def _build_ratios(
        rev: float, gp: float, ebit: float, interest: float, ca: float, cl: float, debt: float, eq: float
    ) -> list[RatioTraceItem]:
        return [
            RatioTraceItem(
                ratio_key="interest_coverage",
                label="Interest Coverage Ratio (ICR)",
                formula_text="Operating Income (EBIT) ÷ Interest Expense",
                numerator_label="Operating Income (EBIT)",
                numerator_statement="Income Statement",
                numerator_value=ebit,
                denominator_label="Interest Expense",
                denominator_statement="Income Statement",
                denominator_value=interest,
                is_percentage=False,
                unit_suffix="x",
                what_it_answers="How many times operating profit covers annual interest payments — directly drives synthetic credit rating.",
                danger_threshold=3.0,
                danger_when_below=True,
                danger_message="Coverage below 3.0x pushes a large company toward speculative-grade default spreads.",
            ),
            RatioTraceItem(
                ratio_key="operating_margin_pct",
                label="Operating Margin (EBIT Margin)",
                formula_text="Operating Income (EBIT) ÷ Net Revenues",
                numerator_label="Operating Income (EBIT)",
                numerator_statement="Income Statement",
                numerator_value=ebit,
                denominator_label="Net Revenues",
                denominator_statement="Income Statement",
                denominator_value=rev,
                is_percentage=True,
                unit_suffix="%",
                what_it_answers="How many cents of core pre-financing profit survive from every dollar of sales.",
                danger_threshold=8.0,
                danger_when_below=True,
                danger_message="Thin operating margins leave little cushion against cost inflation or revenue dips.",
            ),
            RatioTraceItem(
                ratio_key="gross_margin_pct",
                label="Gross Margin",
                formula_text="Gross Profit ÷ Net Revenues",
                numerator_label="Gross Profit",
                numerator_statement="Income Statement",
                numerator_value=gp,
                denominator_label="Net Revenues",
                denominator_statement="Income Statement",
                denominator_value=rev,
                is_percentage=True,
                unit_suffix="%",
                what_it_answers="Pricing power and unit economics after direct cost of goods or content delivery.",
                danger_threshold=25.0,
                danger_when_below=True,
                danger_message="Low gross margin means little room to fund overhead, R&D, and capital costs.",
            ),
            RatioTraceItem(
                ratio_key="debt_to_capital_pct",
                label="Book Debt-to-Capital",
                formula_text="Total Debt ÷ (Total Debt + Book Equity)",
                numerator_label="Total Debt (Short-Term + Long-Term)",
                numerator_statement="Balance Sheet",
                numerator_value=debt,
                denominator_label="Book Debt + Book Equity",
                denominator_statement="Balance Sheet",
                denominator_value=round(debt + eq, 1),
                is_percentage=True,
                unit_suffix="%",
                what_it_answers="Book financing mix — remember WACC must replace book equity with market cap!",
                danger_threshold=65.0,
                danger_when_below=False,
                danger_message="High book leverage signals heavier fixed obligations; check interest coverage immediately.",
            ),
            RatioTraceItem(
                ratio_key="current_ratio",
                label="Current Ratio",
                formula_text="Total Current Assets ÷ Total Current Liabilities",
                numerator_label="Total Current Assets",
                numerator_statement="Balance Sheet",
                numerator_value=ca,
                denominator_label="Total Current Liabilities",
                denominator_statement="Balance Sheet",
                denominator_value=cl,
                is_percentage=False,
                unit_suffix="x",
                what_it_answers="Short-term liquidity buffer covering obligations coming due within 12 months.",
                danger_threshold=1.0,
                danger_when_below=True,
                danger_message="A current ratio below 1.0x warrants checking whether cash flows or credit lines bridge short-term payables.",
            ),
        ]

    return RatioDrilldownProps(
        title="Trace Any Ratio Back to the Filing",
        explanation=(
            "Pick Coca-Cola or Netflix and select a ratio to trace its numerator and denominator straight back "
            "to the 10-K statement lines. Stress the numerator down to see where credit or liquidity risk appears."
        ),
        companies=[
            RatioCompanyProfile(
                company_id="coca_cola",
                name="The Coca-Cola Company",
                ticker="KO",
                filing_label="FY2019 Form 10-K",
                unit_label="$ in millions",
                ratios=_build_ratios(ko_rev, ko_gp, ko_ebit, ko_int, ko_ca, ko_cl, ko_debt, ko_eq),
            ),
            RatioCompanyProfile(
                company_id="netflix",
                name="Netflix, Inc.",
                ticker="NFLX",
                filing_label="FY2019 Form 10-K ($M normalized)",
                unit_label="$ in millions",
                ratios=_build_ratios(nf_rev, round(nf_rev - nf_cogs, 1), nf_ebit, nf_int, nf_ca, nf_cl, nf_debt, nf_eq),
            ),
        ],
        initial_company_id="netflix",
        initial_ratio_key="interest_coverage",
        initial_stress_pct=0.0,
    )
