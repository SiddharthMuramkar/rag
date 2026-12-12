"""Step-specific deterministic fallbacks for ``ConceptBreakdownMap`` and ``FinancialComparisonTable``.

Every ``ConceptBreakdownMap`` step (23 across all 7 courses) and every ``FinancialComparisonTable`` step
(24 across all 7 courses) has an exact, Damodaran-grounded entry keyed by ``step_id``. A 3-tier lookup
resolves (1) exact ``step_id``, (2) step-level keyword match on request text (for adaptive swaps or turns
without a ``step_id``), and (3) broad topic fallbacks where the WACC capital-structure table is returned
only for WACC or capital-structure requests.

This module stays a pure-data leaf with zero ``pydantic_ai`` or ``ragbot.course.catalog`` imports.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

from ragbot.a2ui_contract import ConceptNodeRole

TableAlign = Literal["left", "center", "right"]


@dataclass(frozen=True)
class ConceptMapNodeSpec:
    """One card in a ``ConceptBreakdownMap``."""

    id: str
    label: str
    role: ConceptNodeRole
    plain_explanation: str
    formula_snippet: str | None = None

    def to_component_dict(self) -> dict[str, Any]:
        node: dict[str, Any] = {
            "id": self.id,
            "label": self.label,
            "role": self.role,
            "plainExplanation": self.plain_explanation,
        }
        if self.formula_snippet:
            node["formulaSnippet"] = self.formula_snippet
        return node


@dataclass(frozen=True)
class ConceptMapEdgeSpec:
    """One directed causal or contrast link in a ``ConceptBreakdownMap``."""

    from_id: str
    to_id: str
    relationship: str

    def to_component_dict(self) -> dict[str, str]:
        return {"from": self.from_id, "to": self.to_id, "relationship": self.relationship}


@dataclass(frozen=True)
class ConceptMapFallback:
    """A complete ``ConceptBreakdownMap`` fallback definition."""

    title: str
    central_concept: str
    analogy: str
    nodes: tuple[ConceptMapNodeSpec, ...]
    edges: tuple[ConceptMapEdgeSpec, ...]
    try_this_prompt: str
    keywords: tuple[str, ...] = ()

    def to_component(self, source_chunk_id: str) -> dict[str, Any]:
        return {
            "component": "ConceptBreakdownMap",
            "title": self.title,
            "centralConcept": self.central_concept,
            "plainEnglishAnalogy": self.analogy,
            "nodes": [node.to_component_dict() for node in self.nodes],
            "edges": [edge.to_component_dict() for edge in self.edges],
            "tryThisPrompt": self.try_this_prompt,
            "sourceChunkId": source_chunk_id,
        }


@dataclass(frozen=True)
class TableColumnSpec:
    """One column definition in a ``FinancialComparisonTable``."""

    key: str
    label: str
    align: TableAlign = "left"
    unit: str = ""

    def to_component_dict(self) -> dict[str, str]:
        return {"key": self.key, "label": self.label, "align": self.align, "unit": self.unit}


@dataclass(frozen=True)
class ComparisonTableFallback:
    """A complete ``FinancialComparisonTable`` fallback definition."""

    title: str
    subtitle: str
    columns: tuple[TableColumnSpec, ...]
    rows: tuple[Mapping[str, str | int | float], ...]
    highlight_column: str
    footnote: str
    keywords: tuple[str, ...] = ()

    def to_component(self, source_chunk_ids: Sequence[str]) -> dict[str, Any]:
        return {
            "component": "FinancialComparisonTable",
            "title": self.title,
            "subtitle": self.subtitle,
            "columns": [column.to_component_dict() for column in self.columns],
            "rows": [dict(row) for row in self.rows],
            "highlightColumn": self.highlight_column,
            "footnote": self.footnote,
            "sourceChunkIds": list(source_chunk_ids),
        }


@dataclass(frozen=True)
class FormulaVariableSpec:
    """One variable row in a ``FormulaBreakdownCard`` fallback."""

    symbol: str
    name: str
    meaning: str
    unit: str
    example_value: float

    def to_component_dict(self) -> dict[str, Any]:
        return {
            "symbol": self.symbol,
            "name": self.name,
            "meaning": self.meaning,
            "unit": self.unit,
            "exampleValue": self.example_value,
        }


@dataclass(frozen=True)
class FormulaCardFallback:
    """A domain-grounded ``FormulaBreakdownCard`` fallback for non-calculator steps."""

    title: str
    latex: str
    plain_summary: str
    variables: tuple[FormulaVariableSpec, ...]
    worked_example: str
    keywords: tuple[str, ...] = ()

    def to_component(self, source_chunk_ids: Sequence[str]) -> dict[str, Any]:
        return {
            "component": "FormulaBreakdownCard",
            "title": self.title,
            "latex": self.latex,
            "plainSummary": self.plain_summary,
            "variables": [var.to_component_dict() for var in self.variables],
            "workedExample": self.worked_example,
            "sourceChunkIds": list(source_chunk_ids),
        }


def _fvar(symbol: str, name: str, meaning: str, unit: str, example_value: float) -> FormulaVariableSpec:
    return FormulaVariableSpec(symbol, name, meaning, unit, example_value)


def _node(
    node_id: str,
    label: str,
    role: ConceptNodeRole,
    plain_explanation: str,
    formula_snippet: str | None = None,
) -> ConceptMapNodeSpec:
    return ConceptMapNodeSpec(node_id, label, role, plain_explanation, formula_snippet)


def _edge(from_id: str, to_id: str, relationship: str) -> ConceptMapEdgeSpec:
    return ConceptMapEdgeSpec(from_id, to_id, relationship)


def _col(key: str, label: str, align: TableAlign = "left", unit: str = "") -> TableColumnSpec:
    return TableColumnSpec(key, label, align, unit)


# ---------------------------------------------------------------------------------------------------
# All 23 ConceptBreakdownMap step fallbacks (keyed by exact catalog step_id)
# ---------------------------------------------------------------------------------------------------

STEP_CONCEPT_MAPS: dict[str, ConceptMapFallback] = {
    "acc-01-financial-statements-overview--s1": ConceptMapFallback(
        title="How Accounting Records History",
        central_concept="Accounting as a historical record",
        analogy=(
            "Like a ship's logbook tracking every port visited and cargo carried, accounting records where a "
            "business has been rather than predicting tomorrow's weather."
        ),
        nodes=(
            _node(
                "past_events",
                "Past business transactions",
                "input",
                "Sales completed, supplier bills, loans, and equipment purchases that have already happened.",
            ),
            _node(
                "rules",
                "Consistent accounting rules",
                "driver",
                "Shared standards that verify, classify, and organize every event the same way across periods.",
            ),
            _node(
                "statements",
                "Three core statements",
                "output",
                "Standard reports answering what the business owns, what it owes, and what it earned.",
            ),
            _node(
                "forecasting",
                "Asking statements to forecast",
                "pitfall",
                "Treating historical book reports as future forecasts or asset valuations belongs to the analyst.",
            ),
        ),
        edges=(
            _edge("past_events", "rules", "verified under"),
            _edge("rules", "statements", "organize into"),
            _edge("forecasting", "statements", "misleads"),
        ),
        try_this_prompt="Compare what historical accounting records capture against the forecasting work left to the analyst.",
        keywords=("why accounting exists", "historian", "what a business owns", "past transactions", "three questions"),
    ),
    "acc-02-income-statement--s1": ConceptMapFallback(
        title="Earned Revenue vs. Cash Paid",
        central_concept="Revenue recognition over delivery",
        analogy=(
            "Like an airline selling a ticket in March for a July flight, cash arrives early while the revenue "
            "is earned only when the plane flies."
        ),
        nodes=(
            _node(
                "upfront_cash",
                "Upfront customer cash",
                "input",
                "Money collected before the company finishes delivering the promised product or service.",
            ),
            _node(
                "delivery",
                "Delivery of service",
                "driver",
                "The point when the business fulfills its promise to the customer over the contract period.",
            ),
            _node(
                "revenue",
                "Recognized revenue",
                "output",
                "The earned slice recorded on the income statement for the period actually delivered.",
            ),
            _node(
                "deferred",
                "Deferred revenue",
                "output",
                "Unearned cash parked as a current liability until future service is provided.",
            ),
            _node(
                "book_early",
                "Booking cash immediately",
                "pitfall",
                "Counting multi-year upfront cash as today's revenue inflates current earnings.",
            ),
        ),
        edges=(
            _edge("upfront_cash", "delivery", "waits for"),
            _edge("delivery", "revenue", "earns"),
            _edge("upfront_cash", "deferred", "sits as"),
            _edge("book_early", "revenue", "overstates"),
        ),
        try_this_prompt="Trace why upfront cash splits between earned revenue today and an obligation owed tomorrow.",
        keywords=("revenue recognition", "deferred revenue", "multi-year contract", "unearned revenue"),
    ),
    "acc-04-cash-flow-statement--s1": ConceptMapFallback(
        title="From Profit to Operating Cash",
        central_concept="Net income versus operating cash",
        analogy=(
            "Like a bakery sending out catering invoices due in 60 days, its profit ledger looks full long "
            "before cash reaches the register."
        ),
        nodes=(
            _node(
                "net_income",
                "Accounting net income",
                "input",
                "Accrual profit after non-cash charges and credit sales that have not settled yet.",
            ),
            _node(
                "non_cash",
                "Depreciation add-back",
                "driver",
                "Non-cash wear-and-tear charges restored because no cash left the bank this year.",
            ),
            _node(
                "working_cap",
                "Working capital change",
                "driver",
                "Rising inventory and unpaid customer bills tie up cash until customers pay.",
            ),
            _node(
                "cfo",
                "Operating cash flow",
                "output",
                "Actual cash operations generated after adjusting profit for timing and non-cash items.",
                "NI + D&A - dWC",
            ),
            _node(
                "sbc_free",
                "Free stock-option add-back",
                "pitfall",
                "Treating employee stock compensation as a free cash add-back hides real share dilution.",
            ),
        ),
        edges=(
            _edge("net_income", "non_cash", "restores"),
            _edge("non_cash", "cfo", "lifts"),
            _edge("working_cap", "cfo", "reduces"),
            _edge("sbc_free", "cfo", "overstates"),
        ),
        try_this_prompt="Examine which adjustments genuinely restore cash and why stock-based pay is not free.",
        keywords=(
            "why profit is not cash",
            "cash flow from operations",
            "stock-based compensation",
            "non-cash charges",
        ),
    ),
    "acc-05-accounting-inconsistencies--s1": ConceptMapFallback(
        title="Treating R&D as Capital",
        central_concept="R&D as multi-year capital spending",
        analogy=(
            "Like planting a vineyard that takes years before the first bottle is sold, drug and software "
            "research is built to pay off over many seasons."
        ),
        nodes=(
            _node(
                "rd_spend",
                "Annual R&D spending",
                "input",
                "Money spent today on labs, clinical trials, and code aimed at future products.",
            ),
            _node(
                "multi_year",
                "Multi-year product payoffs",
                "driver",
                "Successful breakthroughs generate revenues for years, just like factories and machines.",
            ),
            _node(
                "research_asset",
                "Capitalized research asset",
                "output",
                "Restating R&D onto the balance sheet reveals true invested capital and operating profit.",
            ),
            _node(
                "expensing",
                "Expensing R&D immediately",
                "pitfall",
                "Writing off all research at once understates reinvestment and hides key balance-sheet assets.",
            ),
        ),
        edges=(
            _edge("rd_spend", "multi_year", "builds"),
            _edge("multi_year", "research_asset", "creates"),
            _edge("expensing", "research_asset", "hides value in"),
        ),
        try_this_prompt="See why spending aimed at multi-year returns belongs on the balance sheet instead of current costs.",
        keywords=("why r&d is really capex", "research asset", "r&d", "capital expense", "expensing r&d"),
    ),
    "stat-01-data-and-sampling--s1": ConceptMapFallback(
        title="Learning From a Sample",
        central_concept="Inferring population facts from samples",
        analogy=(
            "Like inspecting randomly pulled apples from every crate in a truckload, a fair slice reflects "
            "the whole shipment while checking only the top layer fools you."
        ),
        nodes=(
            _node(
                "population",
                "Full target population",
                "input",
                "Every company, investor, or return you actually want to draw conclusions about.",
            ),
            _node(
                "sample",
                "Representative random sample",
                "driver",
                "A practical, unbiased subset collected when measuring the whole universe costs too much.",
            ),
            _node(
                "sample_size",
                "Larger sample size",
                "driver",
                "Adding more unbiased observations shrinks random sampling noise around the true average.",
            ),
            _node(
                "inference",
                "Reliable population estimate",
                "output",
                "Conclusions you can generalize beyond your dataset with measurable confidence.",
            ),
            _node(
                "biased_slice",
                "Biased convenience sample",
                "pitfall",
                "Leaving out failed firms or cherry-picking easy cases yields findings you cannot generalize.",
            ),
        ),
        edges=(
            _edge("population", "sample", "drawn into"),
            _edge("sample", "inference", "supports"),
            _edge("sample_size", "inference", "sharpens"),
            _edge("biased_slice", "inference", "skews"),
        ),
        try_this_prompt="Compare how sample size shrinks random noise while a skewed slice breaks the conclusion.",
        keywords=("population vs. sample", "population versus sample", "sampling noise", "representative sample"),
    ),
    "stat-04-correlation-and-regression--s1": ConceptMapFallback(
        title="How Co-Movement Cuts Risk",
        central_concept="Covariance, correlation, and portfolio risk",
        analogy=(
            "Like owning both a snowplow service and a beach rental, weak months for one tend to land during "
            "peak months for the other."
        ),
        nodes=(
            _node(
                "asset_returns",
                "Two assets' returns",
                "input",
                "Individual ups and downs look noisy when viewed one company at a time.",
            ),
            _node(
                "correlation",
                "Return correlation",
                "driver",
                "Measures from -1 to +1 whether two investments swing together or offset each other.",
            ),
            _node(
                "market_link",
                "Market co-movement",
                "driver",
                "The shared swing with the broad market that stays even in a diversified portfolio.",
            ),
            _node(
                "portfolio_risk",
                "Diversified portfolio risk",
                "output",
                "Combining loosely linked holdings cancels firm-specific bumps, leaving mostly market risk.",
            ),
            _node(
                "fixed_corr",
                "Assuming fixed correlations",
                "pitfall",
                "Correlations often spike toward +1 during crashes right when diversification is needed most.",
            ),
        ),
        edges=(
            _edge("asset_returns", "correlation", "measured by"),
            _edge("correlation", "portfolio_risk", "governs"),
            _edge("market_link", "portfolio_risk", "sets floor for"),
            _edge("fixed_corr", "portfolio_risk", "understates"),
        ),
        try_this_prompt="Follow how pairing offsetting returns smooths bumpy swings and when that protection can fail.",
        keywords=("co-movement", "diversification", "covariance", "correlation"),
    ),
    "stat-05-probability-expected-value--s1": ConceptMapFallback(
        title="Independent vs. Conditional Odds",
        central_concept="Multiplying odds and updating on evidence",
        analogy=(
            "Like drawing cards from a deck without shuffling back, each revealed card changes the odds of "
            "what comes next."
        ),
        nodes=(
            _node(
                "base_odds",
                "Single-day up odds",
                "input",
                "The S&P 500 rose on 55.69% of trading days from 2016 through 2020.",
            ),
            _node(
                "independence",
                "Independent events",
                "driver",
                "When today's outcome leaves tomorrow's odds unchanged, joint probabilities multiply cleanly.",
                "P(A and B) = P(A) * P(B)",
            ),
            _node(
                "conditional",
                "Prior-event condition",
                "driver",
                "New evidence narrows the universe of outcomes and updates the remaining probability.",
                "P(A|B) = P(A and B) / P(B)",
            ),
            _node(
                "streak_odds",
                "Multi-day streak odds",
                "output",
                "Three independent up days happen 17.27% of the time; p-values test streaks against 50:50 luck.",
            ),
            _node(
                "blind_mult",
                "Multiplying linked events",
                "pitfall",
                "Multiplying dependent market events ignores clustering and misstates real tail odds.",
            ),
        ),
        edges=(
            _edge("base_odds", "independence", "repeats under"),
            _edge("independence", "streak_odds", "yields"),
            _edge("conditional", "streak_odds", "updates"),
            _edge("blind_mult", "streak_odds", "distorts"),
        ),
        try_this_prompt="Contrast when probabilities multiply cleanly against when prior events shift the remaining odds.",
        keywords=(
            "discrete & conditional probabilities",
            "conditional probability",
            "conditional probabilities",
            "55.69%",
            "p value",
            "coin toss",
        ),
    ),
    "stat-06-simulation-and-uncertainty--s1": ConceptMapFallback(
        title="From Single Numbers to Ranges",
        central_concept="Replacing point guesses with distributions",
        analogy=(
            "Like planning a cross-country flight with fuel reserves for headwinds rather than assuming "
            "average wind every mile, a range prepares you for surprises."
        ),
        nodes=(
            _node(
                "point_guess",
                "Single point estimates",
                "input",
                "Base guesses like 12% revenue growth and an 8% operating margin capture only one scenario.",
            ),
            _node(
                "distributions",
                "Assumption distributions",
                "driver",
                "Each forecast becomes a realistic range of plausible outcomes rather than one fixed number.",
            ),
            _node(
                "draws",
                "Thousands of trial runs",
                "driver",
                "Monte Carlo simulation samples every assumption repeatedly to trace how uncertainties combine.",
            ),
            _node(
                "value_range",
                "Full value distribution",
                "output",
                "Shows median value alongside downside and upside percentiles instead of false precision.",
            ),
            _node(
                "false_certainty",
                "False single-number certainty",
                "pitfall",
                "Treating one spreadsheet estimate as exact hides severe downside risk.",
            ),
        ),
        edges=(
            _edge("point_guess", "distributions", "expanded into"),
            _edge("distributions", "draws", "sampled across"),
            _edge("draws", "value_range", "maps out"),
            _edge("false_certainty", "value_range", "masks"),
        ),
        try_this_prompt="See how turning fixed assumptions into ranges reveals downside risk hidden by one headline number.",
        keywords=("point estimates vs. ranges", "point estimates", "monte carlo", "simulation"),
    ),
    "fin-01-first-steps-business-structure--s1": ConceptMapFallback(
        title="The Financial Balance Sheet",
        central_concept="Assets in place, growth assets, debt, equity",
        analogy=(
            "Like valuing a restaurant chain by both the diners already open and the profitable new locations "
            "it can still launch, funded by loans or owner cash."
        ),
        nodes=(
            _node(
                "in_place",
                "Assets in place",
                "input",
                "Existing operations built from past investments that generate cash flows today.",
            ),
            _node(
                "excess_return",
                "Returns above funding cost",
                "driver",
                "Future projects add value only when their return exceeds the cost of financing them.",
            ),
            _node(
                "funding_mix",
                "Debt and equity claims",
                "driver",
                "Every business is financed only two ways: fixed claims for lenders and residual claims for owners.",
            ),
            _node(
                "firm_value",
                "Total business value",
                "output",
                "Assets in place plus growth assets on the left equal debt plus equity on the right.",
            ),
            _node(
                "bad_growth",
                "Value-destroying growth",
                "pitfall",
                "Expanding into projects that earn less than their funding cost shrinks business value.",
            ),
        ),
        edges=(
            _edge("in_place", "firm_value", "anchors"),
            _edge("excess_return", "firm_value", "creates growth in"),
            _edge("funding_mix", "firm_value", "funds and splits"),
            _edge("bad_growth", "firm_value", "erodes"),
        ),
        try_this_prompt="Notice how past assets and future projects balance against lender and owner claims—and when growth hurts.",
        keywords=("financial balance sheet", "assets in place", "growth assets"),
    ),
    "fin-02-understanding-measuring-risk--s1": ConceptMapFallback(
        title="Risk: Danger and Opportunity",
        central_concept="Two-sided risk and risk premiums",
        analogy=(
            "Like a chef opening a bold new neighborhood bistro, uncertainty brings the chance of empty tables "
            "alongside the reward of a packed dining room."
        ),
        nodes=(
            _node(
                "uncertainty",
                "Uncertain future payoffs",
                "input",
                "Real investments can beat expectations or fall short, never following one guaranteed script.",
            ),
            _node(
                "upside_downside",
                "Two-sided outcomes",
                "driver",
                "Risk combines both downside loss and upside opportunity, not just bad scenarios.",
            ),
            _node(
                "risk_aversion",
                "Investor risk aversion",
                "driver",
                "People pay less for uncertain cash than for sure cash, demanding a reward for bearing risk.",
            ),
            _node(
                "risk_premium",
                "Expected risk reward",
                "output",
                "Higher expected returns compensate investors who choose smart, well-priced risks.",
            ),
            _node(
                "avoid_all",
                "Avoiding all risk",
                "pitfall",
                "Treating risk solely as danger forfeits upside and leaves wealth stuck at risk-free returns.",
            ),
        ),
        edges=(
            _edge("uncertainty", "upside_downside", "spans"),
            _edge("upside_downside", "risk_premium", "justifies"),
            _edge("risk_aversion", "risk_premium", "demands"),
            _edge("avoid_all", "risk_premium", "forfeits"),
        ),
        try_this_prompt="Explore why investors price uncertainty lower today and why dodging every risk gives up upside.",
        keywords=("risk as danger", "danger and opportunity", "risk averse", "risk-averse"),
    ),
    "fin-04-valuing-bonds-and-yields--s1": ConceptMapFallback(
        title="How a Bond Works",
        central_concept="Contractual coupons, maturity, and yield",
        analogy=(
            "Like a fixed-rent apartment lease with a deposit returned at the end, a bond promises set cash "
            "dates rather than a share of the landlord's profits."
        ),
        nodes=(
            _node(
                "promised_cf",
                "Coupons and face value",
                "input",
                "Contractual interest payments over the bond's life plus principal repaid at maturity.",
            ),
            _node(
                "market_yield",
                "Market interest rate",
                "driver",
                "The yield investors require today; when rates rise, existing bond prices fall.",
            ),
            _node(
                "time_maturity",
                "Years to maturity",
                "driver",
                "Longer maturities stretch repayments further out, making prices more sensitive to rate shifts.",
            ),
            _node(
                "bond_price",
                "Present value price",
                "output",
                "Today's bond value equals the discounted sum of its promised coupons and principal.",
            ),
            _node(
                "default_risk",
                "Unkept payment promise",
                "pitfall",
                "A struggling borrower may miss coupons or principal, pushing promised cash above expected cash.",
            ),
        ),
        edges=(
            _edge("promised_cf", "bond_price", "discounted into"),
            _edge("market_yield", "bond_price", "discounts"),
            _edge("time_maturity", "bond_price", "amplifies rate risk"),
            _edge("default_risk", "promised_cf", "undermines"),
        ),
        try_this_prompt="Compare a bond's fixed contractual promises against what happens when rates rise or default looms.",
        keywords=("anatomy of a bond", "contractual claim", "coupons", "face value", "residual claim"),
    ),
    "cf-01-objective-function-governance--s1": ConceptMapFallback(
        title="One Objective for Every Decision",
        central_concept="Maximizing business value as the north star",
        analogy=(
            "Like a hospital team aligning every department around patient recovery rather than juggling "
            "conflicting scorecards, one clear goal resolves trade-offs cleanly."
        ),
        nodes=(
            _node(
                "invest_choice",
                "Investment decisions",
                "input",
                "Picking projects that earn returns above their risk-adjusted hurdle rate.",
            ),
            _node(
                "finance_choice",
                "Financing decisions",
                "driver",
                "Choosing the debt and equity mix that minimizes the overall cost of funding.",
            ),
            _node(
                "payout_choice",
                "Dividend decisions",
                "driver",
                "Returning spare cash to owners whenever strong internal projects are scarce.",
            ),
            _node(
                "firm_value",
                "Maximum business value",
                "output",
                "The unifying scorecard—narrowed to stock price for public firms when markets price fairly.",
            ),
            _node(
                "mispriced_stock",
                "Chasing a mispriced stock",
                "pitfall",
                "When markets misread long-term value, managing for today's share price steers managers wrong.",
            ),
        ),
        edges=(
            _edge("invest_choice", "firm_value", "grows"),
            _edge("finance_choice", "firm_value", "lowers cost for"),
            _edge("payout_choice", "firm_value", "returns excess from"),
            _edge("mispriced_stock", "firm_value", "derails"),
        ),
        try_this_prompt="See how investment, financing, and payout choices serve one goal—and when stock prices can mislead.",
        keywords=("why maximize firm value", "maximize firm value", "objective function", "maximizing the stock price"),
    ),
    "cf-02-risk-free-rates-erp--s1": ConceptMapFallback(
        title="Defining a True Risk-Free Rate",
        central_concept="Zero default and zero reinvestment risk",
        analogy=(
            "Like locking an exact savings rate in a vault with zero chance of bank failure and no interim "
            "payouts to reinvest, actual return matches expected return."
        ),
        nodes=(
            _node(
                "zero_default",
                "Zero default risk",
                "input",
                "Only an issuer certain to honor its currency obligation has no default risk.",
            ),
            _node(
                "zero_reinvest",
                "Zero reinvestment risk",
                "driver",
                "A zero-coupon bond matching your horizon removes uncertainty about reinvesting coupons.",
            ),
            _node(
                "currency_match",
                "Same currency match",
                "driver",
                "The risk-free rate must match the exact currency of the cash flows you discount.",
            ),
            _node(
                "rf_rate",
                "True risk-free rate",
                "output",
                "The clean baseline return where realized return always equals expected return.",
                "Rf = Bond Yield - Default Spread",
            ),
            _node(
                "sovereign_spread",
                "Raw risky government yield",
                "pitfall",
                "Using a government yield with default risk overstates the risk-free rate until spread is removed.",
            ),
        ),
        edges=(
            _edge("zero_default", "rf_rate", "qualifies"),
            _edge("zero_reinvest", "rf_rate", "locks in"),
            _edge("currency_match", "rf_rate", "aligns"),
            _edge("sovereign_spread", "rf_rate", "inflates"),
        ),
        try_this_prompt="Check the conditions required for a risk-free rate and why raw government yields can mislead.",
        keywords=("truly risk-free", "risk-free asset", "reinvestment risk", "sovereign default spread", "renminbi"),
    ),
    "cf-06-financing-tradeoff-optimal-mix--s1": ConceptMapFallback(
        title="The Debt Trade-Off",
        central_concept="Balancing debt benefits against distress costs",
        analogy=(
            "Like adding turbo boost to a race car engine, moderate pressure speeds you up while pushing "
            "too far blows the head gasket."
        ),
        nodes=(
            _node(
                "tax_shield",
                "Interest tax savings",
                "input",
                "Tax-deductible interest lowers after-tax borrowing costs, especially at higher tax rates.",
            ),
            _node(
                "discipline",
                "Managerial discipline",
                "driver",
                "Fixed debt payments curb wasteful pet projects and force managers to protect cash.",
            ),
            _node(
                "volatility",
                "Earnings volatility",
                "driver",
                "Swinging operating cash flows raise the odds of missing debt payments in a downturn.",
            ),
            _node(
                "optimal_debt",
                "Value-maximizing debt mix",
                "output",
                "The balance where added tax and discipline gains still outweigh distress and lost flexibility.",
            ),
            _node(
                "distress",
                "Bankruptcy and agency costs",
                "pitfall",
                "Excess debt triggers distress costs, lender conflicts, and lost flexibility when downturns hit.",
            ),
        ),
        edges=(
            _edge("tax_shield", "optimal_debt", "raises"),
            _edge("discipline", "optimal_debt", "supports"),
            _edge("volatility", "distress", "amplifies"),
            _edge("distress", "optimal_debt", "drains"),
        ),
        try_this_prompt="Weigh how tax savings and discipline lift business value against how earnings swings magnify distress.",
        keywords=("debt tax shield", "bankruptcy distress", "expected bankruptcy costs", "lost flexibility"),
    ),
    "cf-07-designing-debt-moving-optimal--s1": ConceptMapFallback(
        title="Matching Debt to Your Assets",
        central_concept="Aligning debt payments with asset cash flows",
        analogy=(
            "Like a farmer whose loan payments flex with harvest prices rather than staying fixed during a "
            "drought, synced obligations cut default risk."
        ),
        nodes=(
            _node(
                "asset_cf",
                "Asset cash flows",
                "input",
                "The timing, currency, and inflation sensitivity of the cash your operations actually generate.",
            ),
            _node(
                "matched_debt",
                "Matched debt design",
                "driver",
                "Choosing maturity, currency, and rate type so debt obligations rise and fall with operations.",
            ),
            _node(
                "debt_capacity",
                "Higher safe debt capacity",
                "output",
                "Lower default odds let the firm borrow more safely at a lower cost of capital.",
            ),
            _node(
                "mismatch",
                "Mismatched debt obligations",
                "pitfall",
                "Short-term or foreign-currency loans stay rigid when asset values drop, triggering distress.",
            ),
        ),
        edges=(
            _edge("asset_cf", "matched_debt", "guides"),
            _edge("matched_debt", "debt_capacity", "expands"),
            _edge("mismatch", "debt_capacity", "shrinks"),
        ),
        try_this_prompt="Trace how syncing debt terms with operating cash flows lowers default odds and lifts borrowing capacity.",
        keywords=("matching debt cash flows", "asset cash flows", "debt capacity", "matched debt"),
    ),
    "val-01-intrinsic-value-narrative-numbers--s1": ConceptMapFallback(
        title="Three Ways to Value Assets",
        central_concept="Intrinsic, relative, and option-based valuation",
        analogy=(
            "Like judging a classic painting by its museum lease income, recent auction sales, or resale "
            "flexibility, each lens answers a distinct question."
        ),
        nodes=(
            _node(
                "intrinsic",
                "Intrinsic cash-flow value",
                "input",
                "Discounts expected future cash flows at a rate matching their risk.",
            ),
            _node(
                "relative",
                "Relative peer pricing",
                "driver",
                "Prices an asset off what the market currently pays for similar companies using multiples.",
            ),
            _node(
                "contingent",
                "Option-pricing value",
                "driver",
                "Captures extra value when payoffs depend on crossing a threshold, like patents or reserves.",
            ),
            _node(
                "verdict",
                "Informed valuation view",
                "output",
                "Picking the method that fits the asset's cash flows and knowing why estimates differ.",
            ),
            _node(
                "mixing_lenses",
                "Confusing price with value",
                "pitfall",
                "Treating peer market pricing as intrinsic worth hides sector-wide bubbles and mispricing.",
            ),
        ),
        edges=(
            _edge("intrinsic", "verdict", "grounds"),
            _edge("relative", "verdict", "benchmarks"),
            _edge("contingent", "verdict", "adds flexibility to"),
            _edge("mixing_lenses", "verdict", "distorts"),
        ),
        try_this_prompt="Compare what each valuation lens measures and why peer pricing can diverge from cash-flow value.",
        keywords=("three approaches to valuation", "contingent claim", "intrinsic valuation", "relative valuation"),
    ),
    "val-06-relative-valuation-multiples--s1": ConceptMapFallback(
        title="Value Process vs. Price Process",
        central_concept="Cash-flow value versus market pricing",
        analogy=(
            "Like a concert ticket whose face value reflects the show while scalper prices swing with hype "
            "and demand, market price can drift far from intrinsic worth."
        ),
        nodes=(
            _node(
                "fundamentals",
                "Cash flows and growth",
                "input",
                "Operating profits, reinvestment, and risk determine what a business can generate over time.",
            ),
            _node(
                "intrinsic_val",
                "Intrinsic value",
                "output",
                "The present value of expected cash flows—steady even when crowds get excited or scared.",
            ),
            _node(
                "mood_momentum",
                "Mood and momentum",
                "driver",
                "Supply, demand, headlines, and investor crowds push market multiples up or down.",
            ),
            _node(
                "market_price",
                "Market price",
                "output",
                "What another buyer will pay today, often moving faster than underlying fundamentals.",
            ),
            _node(
                "crowd_trap",
                "Calling pricing valuation",
                "pitfall",
                "Mistaking a popular multiple for intrinsic value leaves you exposed when sentiment turns.",
            ),
        ),
        edges=(
            _edge("fundamentals", "intrinsic_val", "determines"),
            _edge("mood_momentum", "market_price", "swings"),
            _edge("intrinsic_val", "market_price", "anchors long run"),
            _edge("crowd_trap", "intrinsic_val", "blurs"),
        ),
        try_this_prompt="Contrast the forces behind intrinsic cash-flow value with the crowd forces that move market price.",
        keywords=("pricing vs. intrinsic", "pricing versus intrinsic", "mood and momentum", "pricing process"),
    ),
    "val-08-real-options-synergy-acquisitions--s1": ConceptMapFallback(
        title="Real Options Beyond Static NPV",
        central_concept="Flexibility to delay, expand, or abandon",
        analogy=(
            "Like paying a refundable deposit to hold a storefront while testing foot traffic, strategic "
            "flexibility adds value even when committing today looks uncertain."
        ),
        nodes=(
            _node(
                "uncertainty",
                "Uncertain future payoffs",
                "input",
                "Big swings in future demand or prices make the right to adapt more valuable.",
            ),
            _node(
                "delay_expand",
                "Delay and expand options",
                "driver",
                "Exclusive rights like patents or staged rollouts let you invest only when odds turn favorable.",
            ),
            _node(
                "abandon",
                "Option to abandon",
                "driver",
                "An exit ramp caps downside losses if a project disappoints after launch.",
            ),
            _node(
                "total_value",
                "Value with flexibility",
                "output",
                "Static net present value plus the extra worth of adapting as new facts arrive.",
            ),
            _node(
                "wait_cost",
                "Cash lost while waiting",
                "pitfall",
                "Every year you delay forfeits interim cash flows and invites rivals, shrinking option value.",
            ),
        ),
        edges=(
            _edge("uncertainty", "delay_expand", "raises value of"),
            _edge("delay_expand", "total_value", "adds upside to"),
            _edge("abandon", "total_value", "caps losses in"),
            _edge("wait_cost", "total_value", "shrinks"),
        ),
        try_this_prompt="See how flexibility adds value beyond static NPV while waiting quietly eats into that gain.",
        keywords=("option to delay", "expand & abandon", "real options", "undeveloped reserve", "static npv"),
    ),
    "inv-01-risk-trading-costs-efficiency--s1": ConceptMapFallback(
        title="Philosophy Before Strategy",
        central_concept="Core market beliefs guiding every strategy",
        analogy=(
            "Like an architect's structural principles versus a single floor plan, your philosophy tells you "
            "what to build when one blueprint stops working."
        ),
        nodes=(
            _node(
                "market_beliefs",
                "Core market beliefs",
                "input",
                "Your reasoned view of human quirks, where markets misprice assets, and how prices adjust.",
            ),
            _node(
                "strategy",
                "Chosen investing strategy",
                "driver",
                "A specific rule—such as buying low-multiple stocks—that puts your beliefs into action.",
            ),
            _node(
                "edge",
                "Durable investing process",
                "output",
                "A consistent discipline you can return to and adapt when market regimes shift.",
            ),
            _node(
                "orphan_rule",
                "Strategy without beliefs",
                "pitfall",
                "Copying a hot screen without understanding why it works leaves you stranded when it stalls.",
            ),
        ),
        edges=(
            _edge("market_beliefs", "strategy", "shapes"),
            _edge("strategy", "edge", "executes"),
            _edge("orphan_rule", "edge", "derails"),
        ),
        try_this_prompt="Contrast a grounded set of market beliefs with chasing a single rule that breaks in new markets.",
        keywords=("what is an investment philosophy", "investment philosophy", "coherent set of beliefs"),
    ),
    "inv-02-momentum-technical-analysis--s1": ConceptMapFallback(
        title="How Crowd Psychology Moves Prices",
        central_concept="Behavioral quirks behind momentum and mistakes",
        analogy=(
            "Like commuters all switching into the lane that just moved faster, investors pile into recent "
            "winners and stubbornly stay stuck when their lane stalls."
        ),
        nodes=(
            _node(
                "biases",
                "Anchoring and stories",
                "input",
                "Investors cling to old prices, fall for vivid stories, and overestimate their own skill.",
            ),
            _node(
                "herding",
                "Crowd herding",
                "driver",
                "Buyers chase rising prices together, creating trends and bubbles that strategies try to exploit.",
            ),
            _node(
                "returns",
                "Realized investor returns",
                "output",
                "What you actually earn by exploiting crowd quirks while keeping your own discipline intact.",
            ),
            _node(
                "loss_denial",
                "Holding losers too long",
                "pitfall",
                "Unwillingness to admit mistakes keeps capital trapped in bad bets and drags down returns.",
            ),
        ),
        edges=(
            _edge("biases", "herding", "fuels"),
            _edge("herding", "returns", "creates edge for"),
            _edge("loss_denial", "returns", "drains"),
        ),
        try_this_prompt="See which crowd quirks create momentum opportunities and which personal bias erodes returns.",
        keywords=("investor psychology", "crowd behavior", "herd behavior", "anchoring", "admit mistakes"),
    ),
    "inv-03-value-investing-contrarian-activist--s2": ConceptMapFallback(
        title="Margin of Safety vs. Value Traps",
        central_concept="Buying below value without falling into traps",
        analogy=(
            "Like building a bridge rated for twice the heaviest truck, a margin of safety protects you from "
            "errors—unless the riverbed itself is washing away."
        ),
        nodes=(
            _node(
                "price_gap",
                "Price well below value",
                "input",
                "Demanding a wide discount to estimated worth gives you room to be wrong on forecasts.",
            ),
            _node(
                "quality_screens",
                "Risk and growth screens",
                "driver",
                "Checking for manageable debt, steady earnings, and real growth separates bargains from decay.",
            ),
            _node(
                "safety_margin",
                "True margin of safety",
                "output",
                "A cushioned entry point where fundamentals hold up while the price gap closes.",
            ),
            _node(
                "value_trap",
                "Cheap value trap",
                "pitfall",
                "A struggling business that looks cheap on multiples yet stays cheap or sinks further.",
            ),
        ),
        edges=(
            _edge("price_gap", "safety_margin", "provides buffer for"),
            _edge("quality_screens", "safety_margin", "protects"),
            _edge("value_trap", "safety_margin", "undermines"),
        ),
        try_this_prompt="See why a low price alone is not enough without quality checks to filter out stagnant businesses.",
        keywords=("margin of safety", "value traps", "value trap"),
    ),
    "clc-02-startups-young-growth-firms--s1": ConceptMapFallback(
        title="Turning a Story Into Numbers",
        central_concept="Linking startup narrative to valuation numbers",
        analogy=(
            "Like an architect sketching a house before pricing lumber and concrete, a young company's "
            "valuation starts with a clear story that guides every spreadsheet number."
        ),
        nodes=(
            _node(
                "narrative",
                "Core business story",
                "input",
                "Who the customers are, how big the market is, and what edge keeps rivals away.",
            ),
            _node(
                "growth_margin",
                "Revenue and margin path",
                "driver",
                "Market size sets revenue potential while competitive advantages set target operating margins.",
            ),
            _node(
                "reinvest_risk",
                "Reinvestment and survival risk",
                "driver",
                "Capital-light scaling trims reinvestment while young-firm uncertainty sets hurdle and failure risk.",
            ),
            _node(
                "young_value",
                "Grounded young-firm value",
                "output",
                "Every piece of the story shows up consistently in cash flows, discount rate, and survival odds.",
            ),
            _node(
                "fairy_tale",
                "Unchecked fairy-tale story",
                "pitfall",
                "A grand narrative never tested against cash flows and limits inflates value unrealistically.",
            ),
        ),
        edges=(
            _edge("narrative", "growth_margin", "translates into"),
            _edge("growth_margin", "young_value", "projects cash in"),
            _edge("reinvest_risk", "young_value", "disciplines"),
            _edge("fairy_tale", "young_value", "inflates"),
        ),
        try_this_prompt="Trace how each chapter of a young company's story anchors a specific number—and when stories turn reckless.",
        keywords=("story over spreadsheets", "fairy tale", "young company's valuation", "narrative"),
    ),
    "clc-05-decline-aging-gracefully-capstone--s3": ConceptMapFallback(
        title="One Decision Across the Life Cycle",
        central_concept="Tying all finance decisions to company age",
        analogy=(
            "Like a marathon coach adjusting pace, fuel, and recovery for mile 2 versus mile 24, every "
            "finance rule depends on where a company sits in its life cycle."
        ),
        nodes=(
            _node(
                "stage_clues",
                "Life-cycle stage clues",
                "input",
                "Financial statements, revenue growth, and margins reveal whether a firm is young, mature, or declining.",
            ),
            _node(
                "corp_choices",
                "Corporate finance priorities",
                "driver",
                "Stage dictates whether investing for growth, optimizing debt, or returning cash matters most.",
            ),
            _node(
                "val_investing",
                "Valuation and investing lens",
                "driver",
                "Stage picks the right pricing multiple, risk focus, and matching investment philosophy.",
            ),
            _node(
                "unified_call",
                "Coherent financial decision",
                "output",
                "Accounting, risk, corporate finance, valuation, and investing align into one clear judgment.",
            ),
            _node(
                "wrong_age",
                "Acting the wrong age",
                "pitfall",
                "A mature or declining firm chasing startup growth destroys cash instead of returning it.",
            ),
        ),
        edges=(
            _edge("stage_clues", "corp_choices", "sets priorities for"),
            _edge("stage_clues", "val_investing", "selects lens for"),
            _edge("corp_choices", "unified_call", "guides"),
            _edge("val_investing", "unified_call", "values"),
            _edge("wrong_age", "unified_call", "derails"),
        ),
        try_this_prompt="See how a company's age aligns accounting clues, funding choices, valuation, and investing strategy.",
        keywords=("integrating all 7 classes", "seven classes", "acting your age", "one decision"),
    ),
}


# Broad topic concept-map fallbacks (Tier 3, used for free-form questions or adaptive swaps without a step match).
TOPIC_CONCEPT_MAPS: tuple[tuple[tuple[str, ...], ConceptMapFallback], ...] = (
    (
        ("cost of capital", "wacc", "hurdle rate", "cost of debt", "cost of equity"),
        ConceptMapFallback(
            title="Blended Cost of Capital (WACC)",
            central_concept="Weighting equity and after-tax debt costs",
            analogy=(
                "Like the blended rate on a coffee shop funded partly by your savings and partly by a bank "
                "loan, every new project has to beat the combined funding cost."
            ),
            nodes=(
                _node(
                    "equity",
                    "Cost of equity",
                    "input",
                    "The return shareholders require for bearing the business's market risk.",
                    "Rf + Beta * ERP",
                ),
                _node(
                    "debt",
                    "After-tax cost of debt",
                    "input",
                    "The lender's rate reduced by the tax deduction on interest payments.",
                    "Kd * (1 - t)",
                ),
                _node(
                    "weights",
                    "Market-value weights",
                    "driver",
                    "Today's market shares of equity and debt determine the funding blend.",
                ),
                _node(
                    "wacc",
                    "Cost of capital",
                    "output",
                    "The blended hurdle rate every new investment must clear to create value.",
                ),
                _node(
                    "book",
                    "Book-value weights",
                    "pitfall",
                    "Accounting book weights misstate today's true market funding mix.",
                ),
            ),
            edges=(
                _edge("equity", "wacc", "weighted into"),
                _edge("debt", "wacc", "weighted into"),
                _edge("weights", "wacc", "sets the blend"),
                _edge("book", "weights", "distorts"),
            ),
            try_this_prompt="Trace how equity and after-tax debt blend into the hurdle rate—and why book weights distort it.",
        ),
    ),
    (
        ("beta", "capm", "risk premium", "volatility", "systematic risk"),
        ConceptMapFallback(
            title="How CAPM Prices Market Risk",
            central_concept="Risk-free floor plus market beta premium",
            analogy=(
                "Like a sailboat whose ride depends on ocean swells rather than ripples in one cove, "
                "diversified investors demand pay only for market-wide swings."
            ),
            nodes=(
                _node(
                    "riskfree",
                    "Risk-free rate",
                    "input",
                    "The baseline return earned with zero default and zero reinvestment risk.",
                ),
                _node(
                    "erp",
                    "Equity risk premium",
                    "input",
                    "The extra return investors demand for holding stocks over risk-free bonds.",
                ),
                _node(
                    "beta",
                    "Market risk (beta)",
                    "driver",
                    "Measures how sharply an investment moves whenever the overall market moves.",
                ),
                _node(
                    "expected",
                    "Expected equity return",
                    "output",
                    "The minimum return required to make owning the stock worth its market risk.",
                    "Rf + Beta * ERP",
                ),
                _node(
                    "specific",
                    "Firm-specific risk",
                    "pitfall",
                    "Company-only risk can be diversified away, so markets pay no extra return for it.",
                ),
            ),
            edges=(
                _edge("riskfree", "expected", "sets floor for"),
                _edge("erp", "beta", "scaled by"),
                _edge("beta", "expected", "lifts"),
                _edge("specific", "expected", "misleads"),
            ),
            try_this_prompt="Compare the market-wide risk that earns a premium against company-only risk you can diversify away.",
        ),
    ),
    (
        ("time value", "present value", "future value", "compounding", "discounting", "interest rate", "annuity"),
        ConceptMapFallback(
            title="How Time and Rate Move Value",
            central_concept="Compounding forward and discounting back",
            analogy=(
                "Like an acorn planted today versus ten years from now, earlier cash has extra seasons to "
                "grow—so waiting always carries an opportunity cost."
            ),
            nodes=(
                _node(
                    "cash",
                    "Cash flow amount",
                    "input",
                    "The dollar sum you invest today or expect to receive on a future date.",
                ),
                _node(
                    "rate",
                    "Discount or growth rate",
                    "driver",
                    "The annual rate governing how quickly cash compounds or shrinks back to today.",
                ),
                _node(
                    "time",
                    "Number of years",
                    "driver",
                    "More years multiply the effect of compounding forward or discounting backward.",
                ),
                _node(
                    "value",
                    "Equivalent dated value",
                    "output",
                    "What the cash flow is worth once brought to one common point in time.",
                    "FV = PV * (1 + r)^n",
                ),
                _node(
                    "mix",
                    "Adding across dates",
                    "pitfall",
                    "Summing nominal dollars from different years ignores the time value of money.",
                ),
            ),
            edges=(
                _edge("cash", "value", "grows into"),
                _edge("rate", "value", "compounds"),
                _edge("time", "value", "stretches"),
                _edge("mix", "value", "distorts"),
            ),
            try_this_prompt="Compare how time and rate shift a dollar's worth—and why adding dollars across years misleads.",
        ),
    ),
    (
        ("balance sheet", "income statement", "cash flow statement", "accounting", "accrual", "earnings"),
        ConceptMapFallback(
            title="How Financial Statements Connect",
            central_concept="Linking transactions to profit and cash",
            analogy=(
                "Like a home's monthly budget, net-worth sheet, and checking register working together, the "
                "three statements track one business from three angles."
            ),
            nodes=(
                _node(
                    "transactions",
                    "Business transactions",
                    "input",
                    "Sales earned, expenses incurred, assets acquired, and capital raised during the period.",
                ),
                _node(
                    "rules",
                    "Accrual accounting rules",
                    "driver",
                    "Matches revenues and expenses to the period earned rather than when cash moves.",
                ),
                _node(
                    "statements",
                    "Linked financial statements",
                    "output",
                    "Income statement, balance sheet, and cash flow statement tying profit to ending cash.",
                ),
                _node(
                    "profit_cash",
                    "Equating profit with cash",
                    "pitfall",
                    "Credit sales, inventory growth, and capital spending make earnings diverge from cash.",
                ),
            ),
            edges=(
                _edge("transactions", "rules", "recorded under"),
                _edge("rules", "statements", "organize into"),
                _edge("profit_cash", "statements", "distorts"),
            ),
            try_this_prompt="Trace how accrual rules produce the statements and why profit rarely equals cash in the bank.",
        ),
    ),
    (
        ("valuation", "intrinsic", "dcf", "terminal value", "growth rate", "multiple", "fcff"),
        ConceptMapFallback(
            title="Core Drivers of Intrinsic Value",
            central_concept="Cash flows, growth, and risk",
            analogy=(
                "Like pricing an apple orchard by the baskets it will harvest, how fast yields expand, and "
                "how steady the weather is, business value comes from future cash."
            ),
            nodes=(
                _node(
                    "cashflows",
                    "Expected cash flows",
                    "input",
                    "After-tax operating cash left after funding the reinvestment needed to keep running.",
                ),
                _node(
                    "growth",
                    "Profitable growth",
                    "driver",
                    "How quickly cash flows expand—creating value only when returns exceed funding cost.",
                ),
                _node(
                    "risk",
                    "Discount rate (risk)",
                    "driver",
                    "Higher uncertainty raises the discount rate and lowers today's present value.",
                ),
                _node(
                    "value",
                    "Intrinsic business value",
                    "output",
                    "Today's discounted worth of every cash flow the operating assets will generate.",
                    "Sum of CF / (1 + r)^t",
                ),
                _node(
                    "story",
                    "Unchecked growth story",
                    "pitfall",
                    "Projecting rapid growth without reinvestment costs or risk inflates intrinsic value.",
                ),
            ),
            edges=(
                _edge("cashflows", "value", "discounted into"),
                _edge("growth", "cashflows", "lifts"),
                _edge("risk", "value", "discounts"),
                _edge("story", "growth", "inflates"),
            ),
            try_this_prompt="Compare how growth lifts expected cash flows while risk discounts them back to today's value.",
        ),
    ),
    (
        ("investment philosophy", "market efficiency", "momentum", "value investing", "arbitrage", "index"),
        ConceptMapFallback(
            title="From Market Beliefs to Net Returns",
            central_concept="Philosophy, execution, and trading friction",
            analogy=(
                "Like fuel efficiency on a long road trip, a fast route only gets you ahead if tolls and "
                "extra fuel do not eat every minute saved."
            ),
            nodes=(
                _node(
                    "beliefs",
                    "Beliefs about markets",
                    "input",
                    "Your view on where investor behavior or pricing rules leave repeatable mispricings.",
                ),
                _node(
                    "strategy",
                    "Disciplined strategy",
                    "driver",
                    "Consistent buy and sell rules that match your time horizon and temperament.",
                ),
                _node(
                    "returns",
                    "Net after-cost returns",
                    "output",
                    "What you actually keep after commissions, spreads, price impact, and taxes.",
                ),
                _node(
                    "costs",
                    "Ignoring trading costs",
                    "pitfall",
                    "Frequent turnover, bid-ask spreads, and taxes quietly erase a paper edge.",
                ),
            ),
            edges=(
                _edge("beliefs", "strategy", "shapes"),
                _edge("strategy", "returns", "delivers"),
                _edge("costs", "returns", "drains"),
            ),
            try_this_prompt="Trace how beliefs guide strategy and how trading friction quietly shrinks net returns.",
        ),
    ),
    (
        ("life cycle", "startup", "start-up", "young", "mature", "decline", "aging"),
        ConceptMapFallback(
            title="How Company Age Shapes Choices",
            central_concept="Corporate life cycle and financial policy",
            analogy=(
                "Like personal finances from college through retirement, borrowing to build skills makes "
                "sense early while protecting cash matters most later."
            ),
            nodes=(
                _node(
                    "stage",
                    "Life-cycle stage",
                    "input",
                    "Where the company sits from startup and rapid growth to maturity or decline.",
                ),
                _node(
                    "reinvest",
                    "Reinvestment needs",
                    "driver",
                    "Young firms plow cash into growth; mature firms generate far more cash than they need.",
                ),
                _node(
                    "choices",
                    "Financing and payout mix",
                    "output",
                    "Equity funds early risk while mature firms use debt and return spare cash to owners.",
                ),
                _node(
                    "age",
                    "Acting the wrong age",
                    "pitfall",
                    "Mature firms chasing startup acquisitions or startups taking heavy debt destroy value.",
                ),
            ),
            edges=(
                _edge("stage", "reinvest", "sets"),
                _edge("reinvest", "choices", "guides"),
                _edge("age", "choices", "distorts"),
            ),
            try_this_prompt="See how a company's age drives its reinvestment needs, borrowing capacity, and cash payouts.",
        ),
    ),
    (
        (),
        ConceptMapFallback(
            title="How a Finance Idea Connects",
            central_concept="Linking assumptions, drivers, and outcomes",
            analogy=(
                "Like tuning a kitchen recipe, the starting ingredients and how you combine them determine "
                "the dish—while skipping one step throws off the whole result."
            ),
            nodes=(
                _node(
                    "facts",
                    "Starting business facts",
                    "input",
                    "The real operating cash flows, market rates, or statement lines the analysis begins with.",
                ),
                _node(
                    "levers",
                    "Key economic levers",
                    "driver",
                    "The growth, risk, and timing choices that move the financial outcome most.",
                ),
                _node(
                    "outcome",
                    "Financial conclusion",
                    "output",
                    "The risk-adjusted value, return, or funding choice the evidence supports.",
                ),
                _node(
                    "shortcut",
                    "Skipping an assumption",
                    "pitfall",
                    "Jumping straight to a headline figure hides the key lever driving the answer.",
                ),
            ),
            edges=(
                _edge("facts", "levers", "shape"),
                _edge("levers", "outcome", "determine"),
                _edge("shortcut", "outcome", "distorts"),
            ),
            try_this_prompt="Follow how starting facts flow through key levers into the final financial conclusion.",
        ),
    ),
)


# ---------------------------------------------------------------------------------------------------
# All 24 FinancialComparisonTable step fallbacks (keyed by exact catalog step_id)
# ---------------------------------------------------------------------------------------------------

STEP_COMPARISON_TABLES: dict[str, ComparisonTableFallback] = {
    "acc-01-financial-statements-overview--s3": ComparisonTableFallback(
        title="Accrual vs. Cash Accounting Side by Side",
        subtitle="Accrual tracks when value is earned or used; cash tracks only when money changes hands.",
        columns=(
            _col("scenario", "Transaction"),
            _col("accrual", "Accrual Accounting"),
            _col("cash", "Cash Accounting"),
            _col("why", "Why They Differ"),
        ),
        rows=(
            {
                "scenario": "$150M 3-year contract (50% paid upfront)",
                "accrual": "$50M revenue this year ($25M deferred)",
                "cash": "$75M cash inflow now",
                "why": "Only one-third of the service is delivered this year",
            },
            {
                "scenario": "Dec 30 credit sale ($20M paid in Jan)",
                "accrual": "$20M revenue in December",
                "cash": "$0 in Dec; $20M in January",
                "why": "Sale is earned when delivered, not when paid",
            },
            {
                "scenario": "$60M machine bought for 5-year use",
                "accrual": "$12M/yr depreciation expense",
                "cash": "-$60M cash outflow now",
                "why": "Capital cost is spread over useful life",
            },
            {
                "scenario": "$10M supplier bill due next month",
                "accrual": "$10M expense recorded now",
                "cash": "$0 now; -$10M when paid",
                "why": "Expense matches the period it helped earn",
            },
        ),
        highlight_column="accrual",
        footnote=(
            "Course example: a $150M three-year contract paid half upfront shows $50M of Year-1 accrual "
            "revenue versus $75M of cash collected."
        ),
        keywords=("cash vs. accrual", "accrual accounting", "cash accounting", "checkbook", "december 30"),
    ),
    "acc-03-balance-sheet--s3": ComparisonTableFallback(
        title="Original Cost (Book) vs. Market Value",
        subtitle="Historical accounting values drift furthest from market prices on older fixed assets and equity.",
        columns=(
            _col("item", "Balance-Sheet Item"),
            _col("book", "Original Cost (Book)"),
            _col("market", "Fair / Market Value"),
            _col("gap", "Typical Drift"),
        ),
        rows=(
            {
                "item": "This year's inventory",
                "book": "Recent purchase or production cost",
                "market": "Current replacement or resale price",
                "gap": "Small — recent purchases stay close to market",
            },
            {
                "item": "20-year-old factory",
                "book": "Historical cost minus 20 years of depreciation",
                "market": "Today's replacement or land-plus-plant value",
                "gap": "Large — inflation and depreciation create big gaps",
            },
            {
                "item": "Brand & internal R&D",
                "book": "Usually $0 on the balance sheet",
                "market": "Reflected in higher earnings and market value",
                "gap": "Huge — accounting omits internally built intangibles",
            },
            {
                "item": "Shareholders' equity",
                "book": "Accounting plug: Assets minus Liabilities",
                "market": "Share price times shares outstanding",
                "gap": "Very large — buybacks or losses can make book equity negative",
            },
        ),
        highlight_column="market",
        footnote=(
            "Book equity records historical invested capital skewed by age, rules, and buybacks—not what "
            "equity is worth today."
        ),
        keywords=("book value vs. market value", "original cost", "fair value", "20-year-old factory", "book equity"),
    ),
    "acc-05-accounting-inconsistencies--s3": ComparisonTableFallback(
        title="Nordstrom 2019: Converting Leases to Debt",
        subtitle="Discounting contractual lease commitments at 4.7% reshapes reported debt, assets, and EBIT.",
        columns=(
            _col("metric", "Financial Line"),
            _col("before", "Before Lease Conversion"),
            _col("after", "After Converting to Debt"),
            _col("effect", "Direction of Change"),
        ),
        rows=(
            {
                "metric": "Reported Debt",
                "before": "Excludes off-balance-sheet lease commitments",
                "after": "+$2.1B lease debt added (PV at 4.7%)",
                "effect": "Rises significantly",
            },
            {
                "metric": "Total Assets",
                "before": "Excludes leased stores and equipment",
                "after": "+$2.1B right-of-use asset added",
                "effect": "Rises by exact same PV",
            },
            {
                "metric": "Operating Income (EBIT)",
                "before": "Full lease rent deducted as operating expense",
                "after": "Imputed interest moved below operating line",
                "effect": "Generally rises",
            },
            {
                "metric": "Net Income",
                "before": "Deducts full lease payment",
                "after": "Depreciation + imputed interest ≈ lease rent",
                "effect": "Unchanged overall",
            },
            {
                "metric": "Taxes Paid",
                "before": "Lease rent is tax deductible",
                "after": "Tax rules follow actual cash rent paid",
                "effect": "Unchanged",
            },
        ),
        highlight_column="after",
        footnote=(
            "Course case: Nordstrom (2019), converting contractual lease commitments at a 4.7% pre-tax "
            "cost of debt into roughly $2.1B of debt."
        ),
        keywords=("operating leases as debt", "nordstrom", "lease commitments", "pre-tax cost of debt"),
    ),
    "acc-06-financial-ratios-roic--s1": ComparisonTableFallback(
        title="Solvency Buffers vs. Liquidity Ratios",
        subtitle="Coverage and debt-to-EBITDA track default cushion better than short-term current and quick ratios.",
        columns=(
            _col("ratio", "Ratio"),
            _col("formula", "How It Is Computed"),
            _col("example", "Illustrative Value"),
            _col("signal", "What It Tells Analysts"),
        ),
        rows=(
            {
                "ratio": "Interest coverage",
                "formula": "Operating income / Interest expense",
                "example": "$100 / $20 = 5.0x",
                "signal": "Core default buffer; average EBIT across cycles for volatile firms",
            },
            {
                "ratio": "Debt to EBITDA",
                "formula": "Total debt / EBITDA",
                "example": "$300 / $120 = 2.5x",
                "signal": "Years of operating cash earnings needed to pay down debt",
            },
            {
                "ratio": "Current ratio",
                "formula": "Current assets / Current liabilities",
                "example": "$180 / $120 = 1.5x",
                "signal": "Weak default guide; inventory may not turn into cash quickly",
            },
            {
                "ratio": "Quick ratio",
                "formula": "(Current assets - Inventory) / Current liabilities",
                "example": "($180 - $60) / $120 = 1.0x",
                "signal": "Strips out inventory, yet still misses ongoing cash generation",
            },
        ),
        highlight_column="signal",
        footnote=(
            "Illustrative practice figures aligned with the course example ($100 operating income against "
            "$20 interest gives 5.0x coverage)."
        ),
        keywords=("liquidity & solvency ratios", "current ratio", "quick ratio", "debt to ebitda", "solvency ratios"),
    ),
    "stat-01-data-and-sampling--s2": ComparisonTableFallback(
        title="How Sampling Biases Distort Returns",
        subtitle="Keeping only funds still alive today erases failures and inflates historical performance.",
        columns=(
            _col("bias", "Sampling Issue"),
            _col("survivors", "Survivors-Only / Biased Sample"),
            _col("full_start", "All Funds Alive at Start"),
            _col("distortion", "Resulting Distortion"),
        ),
        rows=(
            {
                "bias": "Survivorship bias (2010–2020 funds)",
                "survivors": "Tracks only hedge funds still open in 2020",
                "full_start": "Includes every fund open in 2010, dead or alive",
                "distortion": "Overstates average return by dropping shut-down losers",
            },
            {
                "bias": "Exclusion bias",
                "survivors": "Drops tiny or distressed firms from database",
                "full_start": "Retains full cross-section regardless of size",
                "distortion": "Hides tail risk and skews size or value patterns",
            },
            {
                "bias": "Self-selection bias",
                "survivors": "Funds report performance only when strong",
                "full_start": "Mandatory reporting across all periods",
                "distortion": "Inflates reported excess returns in voluntary databases",
            },
            {
                "bias": "Non-response bias",
                "survivors": "Only satisfied or active participants reply",
                "full_start": "Random follow-up across non-responders",
                "distortion": "Skews survey expectations away from the true crowd",
            },
        ),
        highlight_column="distortion",
        footnote=(
            "Course example: 2010–2020 hedge fund studies show how starting today and working backward "
            "systematically drops failed funds."
        ),
        keywords=(
            "survivorship & selection bias",
            "survivorship bias",
            "selection bias",
            "self-selection",
            "non-response",
        ),
    ),
    "stat-03-distributions-and-tails--s3": ComparisonTableFallback(
        title="S&P 500 Annual vs. Daily Return Tails",
        subtitle="Annual returns look roughly bell-shaped, while daily returns pack extreme fat-tail moves.",
        columns=(
            _col("feature", "Distribution Property"),
            _col("annual", "S&P 500 Annual (1928–2020)"),
            _col("daily", "S&P 500 Daily (2016–2020)"),
        ),
        rows=(
            {
                "feature": "Peak & center shape",
                "annual": "Moderate bell-like peak near average",
                "daily": "Sharp, tall peak clustered near 0%",
            },
            {
                "feature": "4–6 std-dev crash days",
                "annual": "Rare across 90+ annual observations",
                "daily": "Occur repeatedly despite near-zero normal odds",
            },
            {
                "feature": "Kurtosis (tail weight)",
                "annual": "Close to normal benchmark",
                "daily": "High excess kurtosis (heavy fat tails)",
            },
            {
                "feature": "Normality test verdict",
                "annual": "Tests generally do not reject normality",
                "daily": "Nearly all normality tests reject strongly",
            },
        ),
        highlight_column="daily",
        footnote=(
            "Course data: S&P 500 annual returns (1928–2020) versus daily returns (2016–2020); normal-curve "
            "risk models underestimate daily crash risk."
        ),
        keywords=("fat tails & market crashes", "fat tails", "kurtosis", "normality", "daily returns"),
    ),
    "fin-01-first-steps-business-structure--s3": ComparisonTableFallback(
        title="Sole Owner vs. Public Stockholder",
        subtitle="Incorporation separates ownership from daily control and puts pricing in diversified hands.",
        columns=(
            _col("dimension", "Governance Dimension"),
            _col("sole", "Sole Owner (Private)"),
            _col("public", "Public Stockholder"),
        ),
        rows=(
            {
                "dimension": "Cash flow received",
                "sole": "Whole residual cash flow after lenders and reinvestment",
                "public": "Smoothed dividends or buybacks chosen by managers",
            },
            {
                "dimension": "Control over decisions",
                "sole": "Direct control over investing, debt, and payouts",
                "public": "Indirect control through an elected board of directors",
            },
            {
                "dimension": "Who sets the price",
                "sole": "Private negotiation with another undiversified buyer",
                "public": "Diversified marginal investors trading actively",
            },
            {
                "dimension": "Risk & liability",
                "sole": "Often bears all firm-specific risk and personal liability",
                "public": "Limited liability; firm-specific risk can be diversified",
            },
        ),
        highlight_column="public",
        footnote="Public dividends can be more or less than residual cash flow because managers smooth payouts over time.",
        keywords=("sole proprietorship vs. corporation", "sole owner", "public stockholder", "marginal investor"),
    ),
    "fin-06-inflation-rates-currencies--s3": ComparisonTableFallback(
        title="US Dollar vs. Egyptian Pound Consistency",
        subtitle="Higher expected inflation lifts a currency's risk-free rate and drives expected depreciation.",
        columns=(
            _col("metric", "Valuation Element"),
            _col("usd", "US Dollar (USD)"),
            _col("egp", "Egyptian Pound (EGP)"),
            _col("rule", "Consistency Link"),
        ),
        rows=(
            {
                "metric": "Expected inflation",
                "usd": "1.50%",
                "egp": "9.70%",
                "rule": "Inflation gap is the main driver of rate differences",
            },
            {
                "metric": "Risk-free rate",
                "usd": "2.27%",
                "egp": "10.53%",
                "rule": "1.0227 * (1.097 / 1.015) - 1 = 10.53%",
            },
            {
                "metric": "Expected exchange rate",
                "usd": "Appreciates vs. high-inflation currency",
                "egp": "Depreciates roughly 8.1% per year",
                "rule": "Purchasing power and interest rate parity keep parity",
            },
            {
                "metric": "DCF cash flows",
                "usd": "Projected in US dollars",
                "egp": "Projected in Egyptian pounds",
                "rule": "Cash flows and discount rate must share one currency",
            },
        ),
        highlight_column="egp",
        footnote=(
            "Course example: differential inflation (1.50% USD vs. 9.70% EGP) converts a 2.27% USD "
            "risk-free rate into 10.53% in EGP."
        ),
        keywords=(
            "exchange rates & currency consistency",
            "currency consistency",
            "egyptian pound",
            "purchasing power parity",
            "interest rate parity",
        ),
    ),
    "cf-01-objective-function-governance--s2": ComparisonTableFallback(
        title="How Agency Conflicts Hurt Stockholders",
        subtitle="When oversight fails, managers can protect their jobs and prestige at shareholders' expense.",
        columns=(
            _col("tactic", "Agency Action"),
            _col("who_gains", "Who Gains"),
            _col("who_pays", "Who Pays"),
            _col("broken_check", "Check That Failed"),
        ),
        rows=(
            {
                "tactic": "Captured board (1997 Disney: 8/17 insiders)",
                "who_gains": "Incumbent CEO and friendly insiders",
                "who_pays": "Outside stockholders",
                "broken_check": "Independent board oversight",
            },
            {
                "tactic": "Greenmail buyout",
                "who_gains": "Managers keeping control & targeted raider",
                "who_pays": "Remaining shareholders funding premium",
                "broken_check": "Market for corporate control",
            },
            {
                "tactic": "Golden parachutes",
                "who_gains": "Departing executives receiving rich payouts",
                "who_pays": "Stockholders bearing payout cost",
                "broken_check": "Board compensation discipline",
            },
            {
                "tactic": "Poison pills",
                "who_gains": "Entrenched managers blocking takeovers",
                "who_pays": "Stockholders losing takeover premium",
                "broken_check": "Hostile takeover discipline",
            },
            {
                "tactic": "Overpriced acquisitions",
                "who_gains": "Managers gaining a larger empire",
                "who_pays": "Acquirer's stockholders",
                "broken_check": "Capital-allocation accountability",
            },
        ),
        highlight_column="who_pays",
        footnote="Course case: Disney's 1997 17-member board included 8 insiders, illustrating weak shareholder oversight.",
        keywords=("managers vs. stockholders", "agency costs", "greenmail", "golden parachutes", "poison pills"),
    ),
    "cf-02-risk-free-rates-erp--s2": ComparisonTableFallback(
        title="Historical vs. Implied Equity Risk Premium",
        subtitle="Backward averages carry large estimation noise; implied premiums update instantly with market prices.",
        columns=(
            _col("criterion", "Evaluation Lens"),
            _col("survey", "Survey Premium"),
            _col("historical", "Historical Average"),
            _col("implied", "Implied ERP (Forward)"),
        ),
        rows=(
            {
                "criterion": "Primary basis",
                "survey": "Investor or CFO questionnaires",
                "historical": "Past stock minus Treasury bond returns",
                "implied": "Today's index level and expected cash flows",
            },
            {
                "criterion": "Estimation noise",
                "survey": "Subjective hopes rather than market prices",
                "historical": "Large standard error (often ~2%+)",
                "implied": "Tight, market-anchored estimate",
            },
            {
                "criterion": "Speed in a market crisis",
                "survey": "Lags mood shifts slowly",
                "historical": "Moves backward—drops right after crashes",
                "implied": "Jumps immediately as stock prices fall",
            },
            {
                "criterion": "Key assumption",
                "survey": "Surveyed people act on stated views",
                "historical": "Future risk matches long-past averages",
                "implied": "Market prices reflect required returns today",
            },
        ),
        highlight_column="implied",
        footnote=(
            "Damodaran favors the forward-looking implied equity risk premium because it reacts immediately "
            "during market crises."
        ),
        keywords=("historical vs. implied", "implied equity risk premium", "survey premium", "standard error"),
    ),
    "cf-04-cost-of-debt-and-wacc--s1": ComparisonTableFallback(
        title="Interest Coverage & Synthetic Bond Ratings",
        subtitle="Interest coverage maps directly to a synthetic rating, though agencies also weigh size and country risk.",
        columns=(
            _col("company", "Company"),
            _col("coverage", "Interest Coverage", align="right", unit="x"),
            _col("synthetic", "Synthetic Rating", align="center"),
            _col("actual", "Actual / Context"),
        ),
        rows=(
            {
                "company": "Disney",
                "coverage": 22.57,
                "synthetic": "AAA",
                "actual": "Actual A — agencies also weigh broader leverage & cyclicality",
            },
            {
                "company": "Vale",
                "coverage": 11.67,
                "synthetic": "AA",
                "actual": "Actual A- — constrained by commodity swings & country risk",
            },
            {
                "company": "Bookscape",
                "coverage": 5.16,
                "synthetic": "A-",
                "actual": "Private firm — synthetic rating supplies missing bond rating",
            },
            {
                "company": "Tata Motors",
                "coverage": 4.51,
                "synthetic": "A-",
                "actual": "Emerging-market automaker facing cyclical earnings & India spread",
            },
        ),
        highlight_column="synthetic",
        footnote=(
            "Course cases: Disney (22.57x), Vale (11.67x), Bookscape (5.16x), and Tata Motors (4.51x) "
            "interest coverage ratios."
        ),
        keywords=("synthetic ratings", "synthetic bond rating", "bookscape", "tata motors", "22.57"),
    ),
    "cf-06-financing-tradeoff-optimal-mix--s4": ComparisonTableFallback(
        title="Adjusting Peer Debt Ratios to Your Firm",
        subtitle="Peer averages are a starting point; firm-specific traits tell you whether to borrow more or less.",
        columns=(
            _col("factor", "Firm Difference vs. Peers"),
            _col("direction", "Debt Target vs. Industry Avg"),
            _col("why", "Economic Reason"),
        ),
        rows=(
            {
                "factor": "Higher marginal tax rate",
                "direction": "Borrow more than peers",
                "why": "Each dollar of interest produces a larger tax shield",
            },
            {
                "factor": "Lower insider ownership",
                "direction": "Borrow more than peers",
                "why": "Debt adds discipline when managers own less stock",
            },
            {
                "factor": "More stable operating income",
                "direction": "Borrow more than peers",
                "why": "Lower earnings volatility reduces expected distress costs",
            },
            {
                "factor": "More intangible assets (R&D / brand)",
                "direction": "Borrow less than peers",
                "why": "Intangibles lose value fast in distress and are hard to pledge",
            },
        ),
        highlight_column="direction",
        footnote="Cross-sectional peer regressions quantify each adjustment so firms avoid blindly copying sector averages.",
        keywords=("industry & peer comparisons", "industry average", "insider ownership", "regression of debt ratios"),
    ),
    "cf-07-designing-debt-moving-optimal--s2": ComparisonTableFallback(
        title="Designing Debt to Fit Operating Cash Flows",
        subtitle="For a firm earning 70% in US dollars and 30% in euros, every debt feature mirrors its assets.",
        columns=(
            _col("feature", "Debt Design Choice"),
            _col("asset_profile", "Asset Cash-Flow Profile"),
            _col("matched_debt", "Matched Debt Structure"),
        ),
        rows=(
            {
                "feature": "Maturity / duration",
                "asset_profile": "Long-lived factories or infrastructure",
                "matched_debt": "Long-term debt matching asset life",
            },
            {
                "feature": "Currency mix",
                "asset_profile": "70% US dollar / 30% euro cash flows",
                "matched_debt": "Roughly 70% USD debt and 30% EUR debt",
            },
            {
                "feature": "Fixed vs. floating (inflation-linked)",
                "asset_profile": "Cash flows rise with inflation",
                "matched_debt": "Floating-rate debt tracks rising rates",
            },
            {
                "feature": "Fixed vs. floating (contractual)",
                "asset_profile": "Fixed-price revenues hurt by inflation",
                "matched_debt": "Fixed-rate debt locks in financing cost",
            },
        ),
        highlight_column="matched_debt",
        footnote="Course example: matching a 70% USD / 30% EUR revenue mix with proportional currency debt cuts default risk.",
        keywords=("maturity, currency & fixed vs. floating", "fixed vs. floating", "70% dollar", "long-duration debt"),
    ),
    "cf-08-dividend-policy-returning-cash--s1": ComparisonTableFallback(
        title="Dividends vs. Stock Buybacks",
        subtitle="Sticky dividends commit future cash, while flexible buybacks fit volatile earnings and windfalls.",
        columns=(
            _col("dimension", "Payout Feature"),
            _col("dividends", "Cash Dividends"),
            _col("buybacks", "Stock Buybacks"),
        ),
        rows=(
            {
                "dimension": "Year-to-year flexibility",
                "dividends": "Sticky — cuts trigger sharp market penalties",
                "buybacks": "Flexible — scaled up or down without stigma",
            },
            {
                "dimension": "Fit for volatile windfalls",
                "dividends": "Poor — managers avoid raising unsustainable payouts",
                "buybacks": "Strong — ideal for returning one-time surplus cash",
            },
            {
                "dimension": "Investor tax timing",
                "dividends": "Taxed immediately for every stockholder",
                "buybacks": "Deferred until stockholders choose to sell shares",
            },
            {
                "dimension": "Signal to markets",
                "dividends": "Confidence in durable, recurring future earnings",
                "buybacks": "Available spare cash or belief shares look undervalued",
            },
        ),
        highlight_column="buybacks",
        footnote="Because dividends follow permanent earnings, firms with variable cash flows increasingly favor buybacks.",
        keywords=("dividends vs. stock buybacks", "dividends are sticky", "stock buybacks", "cash windfall"),
    ),
    "val-02-discount-rates-country-risk--s2": ComparisonTableFallback(
        title="Embraer: Incorporation vs. Revenue Exposure",
        subtitle="Weighting country risk by where sales happen avoids penalizing global exporters for their headquarters.",
        columns=(
            _col("metric", "Country Risk Dimension"),
            _col("incorporation", "Location-Based (Brazil Only)"),
            _col("operations", "Revenue-Weighted (2004 Mix)"),
        ),
        rows=(
            {
                "metric": "Brazil revenue share",
                "incorporation": "Treated as 100% exposed to Brazil",
                "operations": "Only 3% of 2004 revenues from Brazil",
            },
            {
                "metric": "Developed-market sales",
                "incorporation": "Ignored because headquarters is in Brazil",
                "operations": "97% sold mostly in North America & Europe",
            },
            {
                "metric": "Country risk premium",
                "incorporation": "Full Brazilian country risk premium applied",
                "operations": "Tiny fraction of Brazil CRP (blended near zero)",
            },
            {
                "metric": "Resulting cost of equity",
                "incorporation": "Artificially high — undervalues global business",
                "operations": "Reflects true operating risk across buyers",
            },
        ),
        highlight_column="operations",
        footnote="Course case: Embraer (2004), incorporated in Brazil yet earning just 3% of its revenues domestically.",
        keywords=("country risk exposure by revenue", "embraer", "where it is incorporated", "revenue-weighted"),
    ),
    "val-05-loose-ends-cash-options-distress--s3": ComparisonTableFallback(
        title="Handling Employee Stock Options ($1B Firm)",
        subtitle="Valuing options separately lands cleanly between the harsh fully diluted and generous treasury-stock shortcuts.",
        columns=(
            _col("method", "Dilution Approach"),
            _col("equity_adj", "Equity Used", align="right", unit="$M"),
            _col("shares", "Share Count", align="right", unit="M"),
            _col("per_share", "Value / Share", align="right", unit="$"),
            _col("verdict", "Why It Differs"),
        ),
        rows=(
            {
                "method": "Fully diluted shortcut",
                "equity_adj": 1000.0,
                "shares": 110,
                "per_share": 9.09,
                "verdict": "Ignores exercise proceeds and treats options like free shares",
            },
            {
                "method": "Option-value method (Recommended)",
                "equity_adj": 945.8,
                "shares": 100,
                "per_share": 9.46,
                "verdict": "Subtracts $54.2M option value; divides by actual 100M shares",
            },
            {
                "method": "Treasury stock shortcut",
                "equity_adj": 1000.0,
                "shares": 100,
                "per_share": 10.0,
                "verdict": "Ignores time value of unexercised options (when strike = price)",
            },
        ),
        highlight_column="per_share",
        footnote=(
            "Course example: $1B equity value, 100M basic shares, and 10M options valued at $54.2M "
            "($945.8M / 100M = $9.46/share)."
        ),
        keywords=("employee stock options dilution", "treasury stock", "fully diluted", "54.2 million"),
    ),
    "val-06-relative-valuation-multiples--s2": ComparisonTableFallback(
        title="Consistent Multiples & Companion Drivers",
        subtitle="Every valid multiple aligns numerator and denominator on one claim—and pairs with one primary driver.",
        columns=(
            _col("multiple", "Multiple"),
            _col("claim", "Numerator / Denominator Claim"),
            _col("companion", "Key Companion Variable"),
            _col("trap", "Common Misread"),
        ),
        rows=(
            {
                "multiple": "PE (Price / EPS)",
                "claim": "Equity value / Equity earnings",
                "companion": "Expected EPS growth",
                "trap": "Low PE often signals sluggish growth or high risk",
            },
            {
                "multiple": "PBV (Price / Book Equity)",
                "claim": "Equity value / Book equity",
                "companion": "Return on equity (ROE)",
                "trap": "Most low-PBV stocks earn low ROE",
            },
            {
                "multiple": "EV / Sales",
                "claim": "Enterprise value / Firm revenues",
                "companion": "After-tax operating margin",
                "trap": "Cheap EV/Sales usually reflects razor-thin margins",
            },
        ),
        highlight_column="companion",
        footnote="Never mix claims (such as Price / EBITDA); compare every multiple alongside its matching companion variable.",
        keywords=("consistency & companion variables", "companion variable", "consistent multiple", "ev/sales"),
    ),
    "val-07-young-cyclical-private-firms--s3": ComparisonTableFallback(
        title="Public Buyer vs. Private Owner Risk",
        subtitle="Undiversified private owners absorb total risk and illiquidity, lowering what they pay for identical cash flows.",
        columns=(
            _col("factor", "Valuation Factor"),
            _col("public_buyer", "Diversified Public Buyer"),
            _col("private_owner", "Undiversified Private Owner"),
        ),
        rows=(
            {
                "factor": "Risk that counts",
                "public_buyer": "Only market risk (diversifies away firm risk)",
                "private_owner": "All risk — wealth is concentrated in one firm",
            },
            {
                "factor": "Beta applied",
                "public_buyer": "Standard market beta",
                "private_owner": "Total beta = Market beta / Correlation with market",
            },
            {
                "factor": "Illiquidity discount",
                "public_buyer": "None — shares trade easily on public exchanges",
                "private_owner": "Substantial — smaller for larger, healthier firms",
            },
            {
                "factor": "Willingness to pay",
                "public_buyer": "Higher value for identical operating cash flows",
                "private_owner": "Lower value due to higher discount rate and illiquidity",
            },
        ),
        highlight_column="private_owner",
        footnote="Illiquidity discounts shrink when a private firm is larger, profitable, and holds more liquid assets.",
        keywords=("private business illiquidity", "illiquidity discount", "total beta", "undiversified private owner"),
    ),
    "inv-01-risk-trading-costs-efficiency--s3": ComparisonTableFallback(
        title="Three Forms of Market Efficiency",
        subtitle="Each level folds a wider pool of information into prices—and rules out strategies relying on it.",
        columns=(
            _col("form", "Efficiency Form"),
            _col("in_price", "Already Reflected in Prices"),
            _col("defeats", "Strategy It Defeats"),
        ),
        rows=(
            {
                "form": "Weak form",
                "in_price": "All historical prices and trading volumes",
                "defeats": "Technical charts and past-price pattern rules",
            },
            {
                "form": "Semi-strong form",
                "in_price": "All public info: filings, news, earnings, macro",
                "defeats": "Fundamental analysis of public financial statements",
            },
            {
                "form": "Strong form",
                "in_price": "All public plus private inside information",
                "defeats": "Even insider trading earns no excess return",
            },
        ),
        highlight_column="defeats",
        footnote=(
            "Efficiency is investor-specific: higher taxes and trading costs can make a market efficient "
            "for one investor and not another."
        ),
        keywords=("weak, semi-strong & strong", "weak form efficiency", "semi-strong", "strong form"),
    ),
    "inv-03-value-investing-contrarian-activist--s1": ComparisonTableFallback(
        title="Classic Value Screens & Hidden Catches",
        subtitle="Passing Ben Graham's classic low-multiple screens does not guarantee a bargain—each hides a catch.",
        columns=(
            _col("screen", "Passive Screen"),
            _col("finds", "What It Looks For"),
            _col("catch", "Catch It Can Hide"),
        ),
        rows=(
            {
                "screen": "Low PE",
                "finds": "Cheap price relative to current earnings",
                "catch": "Cyclical peak earnings, high risk, or shrinking profits",
            },
            {
                "screen": "Low Price-to-Book",
                "finds": "Stock trading near or below accounting book equity",
                "catch": "Chronically low return on equity destroying capital",
            },
            {
                "screen": "High Dividend Yield",
                "finds": "Large cash payout relative to share price",
                "catch": "Unsustainable dividend above free cash flow, or heavy taxes",
            },
        ),
        highlight_column="catch",
        footnote="A stock can pass low PE, low price-to-book, and high dividend screens and still deserve to be cheap.",
        keywords=("passive low-multiple screening", "ben graham", "value screens", "high dividend yield"),
    ),
    "inv-04-growth-investing-ipos-garp--s2": ComparisonTableFallback(
        title="IPO Offering-Day Pop vs. 5-Year Returns",
        subtitle="Offering-price allocations capture the average first-day jump, while aftermarket holders tend to lag.",
        columns=(
            _col("group", "Investor / Cohort"),
            _col("day_one", "Offering-Day Return"),
            _col("five_year", "Following 5 Years"),
            _col("takeaway", "Practical Lesson"),
        ),
        rows=(
            {
                "group": "Offer-price IPO buyer",
                "day_one": "+15% to +20% average pop (~15% still drop)",
                "five_year": "Underperforms if held after initial jump",
                "takeaway": "Winner's curse: easy allocations often go to overpriced IPOs",
            },
            {
                "group": "Aftermarket IPO buyer",
                "day_one": "Misses initial pop; pays open-market price",
                "five_year": "Lags comparable non-issuing firms each year",
                "takeaway": "Chasing Day-1 excitement erodes five-year returns",
            },
            {
                "group": "Non-issuing peer firms",
                "day_one": "Normal daily market return",
                "five_year": "Outperforms IPO cohorts across Years 1–5",
                "takeaway": "Seasoned peers avoid IPO optimism and lockup overhangs",
            },
        ),
        highlight_column="five_year",
        footnote=(
            "Course evidence: IPOs average ~15–20% first-day underpricing, ~15% are overpriced, and IPOs "
            "lag non-issuers over 5 years."
        ),
        keywords=("ipo pop", "initial public offerings", "offering day", "first-day jump", "non-issuing"),
    ),
    "inv-05-information-trading-arbitrage--s3": ComparisonTableFallback(
        title="Pure, Near & Speculative Arbitrage",
        subtitle="True riskless arbitrage is rare; most real-world arbitrage carries convergence and leverage risk.",
        columns=(
            _col("kind", "Arbitrage Type"),
            _col("identical", "Identical Assets?", align="center"),
            _col("converge", "Forced Convergence?", align="center"),
            _col("example_risk", "Course Example & Key Risk"),
        ),
        rows=(
            {
                "kind": "Pure arbitrage",
                "identical": "Yes",
                "converge": "Yes — guaranteed",
                "example_risk": "Dual-listed identical shares; rare and vanishes in milliseconds",
            },
            {
                "kind": "Near arbitrage",
                "identical": "Nearly",
                "converge": "No guarantee",
                "example_risk": "Discounted closed-end fund; discount can stay wide for years",
            },
            {
                "kind": "Speculative arbitrage",
                "identical": "No",
                "converge": "Uncertain",
                "example_risk": "GM–Ford pair trade or merger arb; leverage magnifies blow-ups",
            },
        ),
        highlight_column="example_risk",
        footnote="Borrowed money turns temporary divergence in near or speculative arbitrage into forced losses.",
        keywords=("pure, near & speculative arbitrage", "closed-end fund", "merger arbitrage", "paired stocks"),
    ),
    "inv-06-market-timing-indexing-alternatives--s3": ComparisonTableFallback(
        title="Matching Philosophy to Horizon & Traits",
        subtitle="An investing approach succeeds only when it matches your time horizon, patience, and crowd comfort.",
        columns=(
            _col("horizon", "Time Horizon"),
            _col("momentum", "Momentum / Crowd-Following"),
            _col("contrarian", "Contrarian / Value"),
            _col("opportunistic", "Opportunistic / Indexing"),
        ),
        rows=(
            {
                "horizon": "Short term",
                "momentum": "Technical / price momentum (needs speed & low costs)",
                "contrarian": "Short-term reversal (high trading-cost hurdle)",
                "opportunistic": "Event & earnings-news trading (time intensive)",
            },
            {
                "horizon": "Medium term",
                "momentum": "Earnings momentum & growth at reasonable price",
                "contrarian": "Activist or turnaround investing",
                "opportunistic": "Merger arbitrage & special situations",
            },
            {
                "horizon": "Long term",
                "momentum": "Quality growth compounders held for years",
                "contrarian": "Deep value & contrarian (demands patience & thick skin)",
                "opportunistic": "Low-cost broad indexing (fits low time & high risk aversion)",
            },
        ),
        highlight_column="contrarian",
        footnote="Eliminate any philosophy that clashes with your patience, time budget, or risk tolerance.",
        keywords=(
            "matching philosophy to your personality",
            "time horizon",
            "personal traits",
            "follow or fight the crowd",
        ),
    ),
    "clc-01-six-stage-life-cycle-framework--s3": ComparisonTableFallback(
        title="Financial Profile & Metrics by Life-Cycle Stage",
        subtitle="Revenue growth and margins locate a company's age—and dictate which pricing metric investors watch.",
        columns=(
            _col("dimension", "Business Clue"),
            _col("startup", "Startup"),
            _col("young", "Young Growth"),
            _col("mature", "Mature Stable"),
            _col("decline", "Decline"),
        ),
        rows=(
            {
                "dimension": "Revenue growth",
                "startup": "Minimal or zero",
                "young": "Very high",
                "mature": "Low, near economy",
                "decline": "Flat or shrinking",
            },
            {
                "dimension": "Operating margin",
                "startup": "Deeply negative",
                "young": "Negative to breakeven",
                "mature": "High and steady",
                "decline": "Shrinking under pressure",
            },
            {
                "dimension": "Cash & financing",
                "startup": "Burns cash; founder/VC equity",
                "young": "Reinvests heavily; mostly equity",
                "mature": "Cash machine; debt + payouts",
                "decline": "Divests assets; pays down debt",
            },
            {
                "dimension": "Key pricing metric",
                "startup": "Users or total market size",
                "young": "Revenues (EV / Sales)",
                "mature": "Earnings & EV / EBITDA",
                "decline": "Book value / liquidation worth",
            },
        ),
        highlight_column="mature",
        footnote=(
            "Course framework: startups are priced on users and market size, young growth on revenues, "
            "mature firms on EV/earnings, and declining firms on book value."
        ),
        keywords=(
            "matching metrics to life-cycle stage",
            "pricing metric",
            "life-cycle stage",
            "book value in decline",
        ),
    ),
}


# ---------------------------------------------------------------------------------------------------
# Broad topic FinancialComparisonTable fallbacks (Tier 3)
# WACC capital-structure table is strictly reserved for WACC / capital-structure queries.
# ---------------------------------------------------------------------------------------------------

_WACC_TABLE_FALLBACK = ComparisonTableFallback(
    title="Cost of Capital Across Debt Ratios",
    subtitle="Moderate debt swaps expensive equity for cheaper after-tax debt until distress risk raises both.",
    columns=(
        _col("debtRatio", "Debt ratio, D/(D+E)", align="right", unit="%"),
        _col("leveredBeta", "Levered beta", align="right"),
        _col("costOfEquity", "Cost of equity", align="right", unit="%"),
        _col("afterTaxCostOfDebt", "After-tax cost of debt", align="right", unit="%"),
        _col("wacc", "WACC", align="right", unit="%"),
    ),
    rows=(
        {"debtRatio": 0, "leveredBeta": 0.9, "costOfEquity": 8.5, "afterTaxCostOfDebt": 3.75, "wacc": 8.5},
        {"debtRatio": 20, "leveredBeta": 1.07, "costOfEquity": 9.34, "afterTaxCostOfDebt": 4.12, "wacc": 8.3},
        {"debtRatio": 40, "leveredBeta": 1.35, "costOfEquity": 10.75, "afterTaxCostOfDebt": 4.88, "wacc": 8.4},
        {"debtRatio": 60, "leveredBeta": 1.91, "costOfEquity": 13.56, "afterTaxCostOfDebt": 6.75, "wacc": 9.48},
        {"debtRatio": 80, "leveredBeta": 3.6, "costOfEquity": 22.0, "afterTaxCostOfDebt": 9.75, "wacc": 12.2},
    ),
    highlight_column="wacc",
    footnote=(
        "Illustrative practice figures: unlevered beta 0.9, risk-free rate 4%, equity risk premium 5%, "
        "tax rate 25%; pre-tax cost of debt rises as the credit rating falls."
    ),
)

_FCFF_TABLE_FALLBACK = ComparisonTableFallback(
    title="From Revenue to Free Cash Flow to the Firm",
    subtitle="Each line moves operating profit toward the cash available to both lenders and shareholders.",
    columns=(
        _col("line", "Line item"),
        _col("amount", "Amount", align="right", unit="$M"),
        _col("how", "How it is computed"),
    ),
    rows=(
        {"line": "Revenue", "amount": 1000, "how": "Sales for the year"},
        {"line": "Cost of goods sold", "amount": -600, "how": "Direct cost of what was sold"},
        {"line": "Operating expenses", "amount": -200, "how": "Selling, general, and administrative costs"},
        {"line": "Operating income (EBIT)", "amount": 200, "how": "Revenue minus operating costs"},
        {"line": "Taxes on operating income (25%)", "amount": -50, "how": "EBIT times marginal tax rate"},
        {"line": "After-tax operating income (NOPAT)", "amount": 150, "how": "EBIT times (1 - tax rate)"},
        {"line": "Depreciation and amortization", "amount": 40, "how": "Non-cash charge added back"},
        {"line": "Capital expenditures", "amount": -70, "how": "Investment in long-lived assets"},
        {"line": "Change in working capital", "amount": -10, "how": "Cash tied up in operations"},
        {
            "line": "Free cash flow to the firm (FCFF)",
            "amount": 110,
            "how": "NOPAT + D&A - CapEx - change in working capital",
        },
    ),
    highlight_column="amount",
    footnote="Illustrative practice figures: net reinvestment = $40M, or 26.7% of NOPAT.",
)

_GENERAL_FINANCE_TABLE_FALLBACK = ComparisonTableFallback(
    title="Accounting View vs. Financial Valuation View",
    subtitle="Accounting records historical capital and accrual profit; finance values forward cash flows and risk.",
    columns=(
        _col("dimension", "Dimension"),
        _col("accounting", "Accounting View"),
        _col("finance", "Financial Valuation View"),
    ),
    rows=(
        {
            "dimension": "Time focus",
            "accounting": "Backward-looking record of past transactions",
            "finance": "Forward-looking expectations of future cash flows",
        },
        {
            "dimension": "Asset measurement",
            "accounting": "Original historical cost net of depreciation",
            "finance": "Present value of expected cash flows at market risk rates",
        },
        {
            "dimension": "Performance metric",
            "accounting": "Accrual operating income and net income",
            "finance": "Free cash flow after reinvestment and taxes",
        },
        {
            "dimension": "Treatment of R&D and leases",
            "accounting": "R&D expensed immediately; older leases off balance sheet",
            "finance": "R&D capitalized as an asset; lease commitments treated as debt",
        },
    ),
    highlight_column="finance",
    footnote="Core Damodaran framework: start with accounting statements, then adjust them to measure cash flows and risk.",
)

TOPIC_COMPARISON_TABLES: tuple[tuple[tuple[str, ...], ComparisonTableFallback], ...] = (
    (
        ("fcff", "free cash flow to the firm", "nopat", "reinvestment rate", "free cash flow"),
        _FCFF_TABLE_FALLBACK,
    ),
    (
        ("wacc", "cost of capital", "capital structure", "optimal debt", "debt ratio", "levered beta", "hurdle rate"),
        _WACC_TABLE_FALLBACK,
    ),
    (
        ("accrual", "cash accounting", "revenue recognition", "deferred revenue"),
        STEP_COMPARISON_TABLES["acc-01-financial-statements-overview--s3"],
    ),
    (
        ("book value", "market value", "fair value", "balance sheet"),
        STEP_COMPARISON_TABLES["acc-03-balance-sheet--s3"],
    ),
    (
        ("operating lease", "lease debt", "leases"),
        STEP_COMPARISON_TABLES["acc-05-accounting-inconsistencies--s3"],
    ),
    (
        ("dividend", "buyback", "returning cash", "payout"),
        STEP_COMPARISON_TABLES["cf-08-dividend-policy-returning-cash--s1"],
    ),
    (
        ("multiple", "companion variable", "price to book", "ev/ebitda", "relative valuation"),
        STEP_COMPARISON_TABLES["val-06-relative-valuation-multiples--s2"],
    ),
    (
        ("market efficiency", "efficient market", "weak form", "semi-strong"),
        STEP_COMPARISON_TABLES["inv-01-risk-trading-costs-efficiency--s3"],
    ),
    (
        ("life cycle", "startup", "young growth", "mature stable", "decline"),
        STEP_COMPARISON_TABLES["clc-01-six-stage-life-cycle-framework--s3"],
    ),
    (
        (),
        _GENERAL_FINANCE_TABLE_FALLBACK,
    ),
)

_PRESET_TABLE_MAP: dict[str, ComparisonTableFallback] = {
    "fcff_reinvestment": _FCFF_TABLE_FALLBACK,
    "wacc": _WACC_TABLE_FALLBACK,
    "capm_beta": _WACC_TABLE_FALLBACK,
    "debt_tradeoff": _WACC_TABLE_FALLBACK,
}


# ---------------------------------------------------------------------------------------------------
# 3-tier lookup helpers: (1) exact step_id -> (2) step keywords -> (3) broad topic fallback
# ---------------------------------------------------------------------------------------------------


def _keyword_in(haystack: str, keyword: str) -> bool:
    """Case-insensitive match on ``keyword`` with alphanumeric boundaries so short terms never substring-collide."""
    needle = keyword.strip().lower()
    if not needle:
        return False
    escaped = re.escape(needle)
    prefix = r"(?<![a-z0-9])" if needle[0].isalnum() else ""
    suffix = r"(?![a-z0-9])" if needle[-1].isalnum() else ""
    return re.search(f"{prefix}{escaped}{suffix}", haystack) is not None


def _best_step_match[T: (ConceptMapFallback, ComparisonTableFallback)](
    entries: Mapping[str, T], query_text: str
) -> T | None:
    """Tier 2 lookup: highest keyword-overlap step fallback, or None if no step keyword matches."""
    haystack = " ".join(query_text.lower().split())
    if not haystack:
        return None
    best_score = (0, 0)
    best_entry: T | None = None
    for entry in entries.values():
        matched = [kw for kw in entry.keywords if _keyword_in(haystack, kw)]
        if not matched:
            continue
        score = (len(matched), sum(len(kw) for kw in matched))
        if score > best_score:
            best_score = score
            best_entry = entry
    return best_entry


def _topic_match[T](entries: Sequence[tuple[tuple[str, ...], T]], query_text: str) -> T:
    """Tier 3 lookup: first broad topic with a keyword hit, else the final default entry."""
    haystack = " ".join(query_text.lower().split())
    for keywords, entry in entries:
        if keywords and any(_keyword_in(haystack, kw) for kw in keywords):
            return entry
    return entries[-1][1]


def lookup_concept_map(
    *, step_id: str | None = None, text: str = "", step_title: str | None = None
) -> ConceptMapFallback:
    """Resolve the best ``ConceptBreakdownMap`` fallback via 3 tiers: exact ``step_id``, step keywords, broad topic."""
    if step_id and step_id in STEP_CONCEPT_MAPS:
        return STEP_CONCEPT_MAPS[step_id]
    combined = " ".join(part for part in (step_title, text) if part)
    matched = _best_step_match(STEP_CONCEPT_MAPS, combined)
    if matched is not None:
        return matched
    return _topic_match(TOPIC_CONCEPT_MAPS, combined)


def lookup_comparison_table(
    *,
    step_id: str | None = None,
    text: str = "",
    step_title: str | None = None,
    preset: str | None = None,
) -> ComparisonTableFallback:
    """Resolve the best ``FinancialComparisonTable`` fallback via 3 tiers: exact ``step_id``, step keywords, broad topic.

    The WACC capital-structure table is returned only for WACC or capital-structure topics/presets.
    """
    if step_id and step_id in STEP_COMPARISON_TABLES:
        return STEP_COMPARISON_TABLES[step_id]
    combined = " ".join(part for part in (step_title, text) if part)
    matched = _best_step_match(STEP_COMPARISON_TABLES, combined)
    if matched is not None:
        return matched
    if preset and preset in _PRESET_TABLE_MAP:
        return _PRESET_TABLE_MAP[preset]
    return _topic_match(TOPIC_COMPARISON_TABLES, combined)


TOPIC_FORMULA_CARDS: tuple[tuple[tuple[str, ...], FormulaCardFallback], ...] = (
    (
        (
            "why accounting",
            "accounting exists",
            "accounting identity",
            "balance sheet",
            "assets",
            "liabilities",
            "book equity",
            "book value",
            "financial statements overview",
            "accounting",
        ),
        FormulaCardFallback(
            title="The Fundamental Accounting Equation",
            latex=r"\text{Assets} = \text{Liabilities} + \text{Equity}",
            plain_summary="Everything a business owns is funded either by lenders (liabilities) or by owners (equity).",
            variables=(
                _fvar(
                    "A",
                    "Assets",
                    "Resources the business owns, such as cash, equipment, and unpaid customer bills.",
                    "$K",
                    250.0,
                ),
                _fvar(
                    "L",
                    "Liabilities",
                    "Obligations the business owes to banks, suppliers, or bondholders.",
                    "$K",
                    100.0,
                ),
                _fvar("E", "Equity", "The residual claim left for owners after paying all liabilities.", "$K", 150.0),
            ),
            worked_example=(
                "A small bakery holding $250K in cash, ovens, and supplies with a $100K bank loan has "
                "$150K of owner's equity ($250K = $100K + $150K). (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "income statement",
            "accrual",
            "net income",
            "gross margin",
            "operating margin",
            "profit margin",
            "revenue recognition",
            "revenues",
            "expenses",
        ),
        FormulaCardFallback(
            title="From Revenues to Net Income",
            latex=r"\text{Net Income} = \text{Revenues} - \text{Operating Costs} - \text{Interest} - \text{Taxes}",
            plain_summary="Accrual profit records what a business earned in a period after matching the costs tied to those sales.",
            variables=(
                _fvar(
                    "R",
                    "Revenues",
                    "Total sales earned during the period, whether collected in cash yet or not.",
                    "$M",
                    1000.0,
                ),
                _fvar(
                    "C",
                    "Operating costs",
                    "Direct production costs, staff salaries, rent, and depreciation.",
                    "$M",
                    800.0,
                ),
                _fvar("I", "Interest", "Financing expense paid to lenders on borrowed money.", "$M", 40.0),
                _fvar("T", "Taxes", "Income taxes owed on profits left after interest.", "$M", 40.0),
            ),
            worked_example=(
                "$1,000M revenue minus $800M operating costs, $40M interest, and $40M taxes leaves "
                "$120M in net income. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "cash flow from operations",
            "operating cash flow",
            "cash flow statement",
            "working capital",
            "accounts receivable",
            "depreciation",
        ),
        FormulaCardFallback(
            title="Cash Flow from Operations",
            latex=r"\text{CFO} = \text{Net Income} + \text{D\&A} - \Delta\text{Working Capital}",
            plain_summary="Operating cash flow converts accounting profit into actual cash by adding back non-cash charges and tracking cash tied up in operations.",
            variables=(
                _fvar(
                    "NI", "Net income", "Accrual profit reported at the bottom of the income statement.", "$M", 500.0
                ),
                _fvar(
                    "DA",
                    "Depreciation & amortization",
                    "Non-cash accounting charges added back because no cash left today.",
                    "$M",
                    120.0,
                ),
                _fvar(
                    "dWC",
                    "Change in working capital",
                    "Extra cash tied up in inventory and unpaid bills, net of payables.",
                    "$M",
                    60.0,
                ),
            ),
            worked_example=(
                "$500M net income plus $120M depreciation minus $60M added working capital yields "
                "$560M in operating cash flow. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "roic",
            "roe",
            "return on capital",
            "return on equity",
            "invested capital",
            "adjusted book capital",
        ),
        FormulaCardFallback(
            title="Return on Invested Capital (ROIC)",
            latex=r"\text{ROIC} = \frac{\text{EBIT}(1 - t)}{\text{Book Debt} + \text{Book Equity} - \text{Cash}}",
            plain_summary="ROIC measures how much after-tax operating profit a company earns on every dollar tied up in its operating assets.",
            variables=(
                _fvar(
                    "EBIT",
                    "Operating income",
                    "Profit earned by core operations before interest and taxes.",
                    "$M",
                    200.0,
                ),
                _fvar("t", "Tax rate", "Share of operating income paid in corporate taxes.", "%", 25.0),
                _fvar(
                    "IC",
                    "Invested capital",
                    "Book debt plus book equity minus cash not used in operations.",
                    "$M",
                    1000.0,
                ),
            ),
            worked_example=(
                "$200M operating income after a 25% tax rate gives $150M; divided by $1,000M invested "
                "capital yields a 15.0% ROIC. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "variance",
            "standard deviation",
            "normal distribution",
            "fat tail",
            "skew",
            "histogram",
            "dispersion",
            "firm-specific risk",
            "market risk",
            "statistics",
        ),
        FormulaCardFallback(
            title="Sample Standard Deviation of Returns",
            latex=r"\sigma = \sqrt{\frac{1}{n - 1}\sum_{i=1}^{n}(r_i - \bar{r})^2}",
            plain_summary="Standard deviation measures how widely actual returns swing around their historical average.",
            variables=(
                _fvar("r_i", "Period return", "Observed return in one historical period.", "%", 14.0),
                _fvar(r"\bar{r}", "Average return", "Mean return across all observed periods.", "%", 8.0),
                _fvar("n", "Sample size", "Number of return periods in the historical sample.", "periods", 10.0),
            ),
            worked_example=(
                "Around an 8% average annual return, a 15% standard deviation means typical years "
                "land roughly between -7% and +23%. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "correlation",
            "r-squared",
            "r squared",
            "regression",
            "covariance",
            "slope",
        ),
        FormulaCardFallback(
            title="Simple Linear Regression",
            latex=r"Y = a + bX + \varepsilon",
            plain_summary="A regression estimates how much an outcome moves on average for each one-unit move in a driver.",
            variables=(
                _fvar("a", "Intercept", "Expected value of Y when X equals zero.", "%", 1.2),
                _fvar("b", "Slope", "Average change in Y for every one-unit increase in X.", "x", 1.15),
                _fvar("X", "Explanatory factor", "Input variable used to explain movements in Y.", "%", 8.0),
            ),
            worked_example=(
                "With an intercept of 1.2%, slope of 1.15, and an 8.0% market return, the predicted "
                "return is 1.2% + 1.15 x 8.0% = 10.4%. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "multiple",
            "ev/ebitda",
            "price to book",
            "price-earnings",
            "pe ratio",
            "peg",
            "relative valuation",
        ),
        FormulaCardFallback(
            title="Enterprise Value to EBITDA Multiple",
            latex=r"\text{EV/EBITDA} = \frac{\text{Market Equity} + \text{Debt} - \text{Cash}}{\text{EBITDA}}",
            plain_summary="EV/EBITDA compares the total market price of a business's operating assets to its pre-depreciation operating earnings.",
            variables=(
                _fvar("E", "Market equity", "Share price multiplied by shares outstanding.", "$M", 4000.0),
                _fvar("D", "Market debt", "Market value of interest-bearing borrowing and leases.", "$M", 1500.0),
                _fvar("C", "Cash", "Cash and marketable securities netted out of operating value.", "$M", 500.0),
                _fvar(
                    "EBITDA",
                    "Operating cash proxy",
                    "Operating income before depreciation and amortization.",
                    "$M",
                    500.0,
                ),
            ),
            worked_example=(
                "($4,000M equity + $1,500M debt - $500M cash) / $500M EBITDA = 10.0x enterprise value "
                "to EBITDA. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "trading cost",
            "bid-ask",
            "price impact",
            "investment philosophy",
            "momentum",
            "value investing",
            "indexing",
            "market efficiency",
            "active investing",
        ),
        FormulaCardFallback(
            title="Net Return After Trading Frictions",
            latex=r"R_{\text{net}} = R_{\text{gross}} - (\text{Spread} + \text{Price Impact} + \text{Taxes})",
            plain_summary="A strategy only beats the market when its before-cost return survives spreads, price impact, and taxes.",
            variables=(
                _fvar("R_gross", "Gross return", "Paper return before trading frictions and taxes.", "%", 10.5),
                _fvar("Spread", "Bid-ask spread", "Immediate gap between buying and selling prices.", "%", 0.4),
                _fvar(
                    "Impact", "Price impact", "Price move caused by pushing a large order through the market.", "%", 0.8
                ),
                _fvar(
                    "Taxes", "Tax drag", "Realized capital-gains and dividend taxes triggered by turnover.", "%", 1.3
                ),
            ),
            worked_example=(
                "A 10.5% gross return minus 0.4% spread, 0.8% price impact, and 1.3% taxes leaves an "
                "8.0% net return. (Illustrative inputs.)"
            ),
        ),
    ),
    (
        (
            "life cycle",
            "lifecycle",
            "startup",
            "young growth",
            "mature",
            "decline",
            "dividend",
            "buyback",
            "payout",
            "intrinsic value",
        ),
        FormulaCardFallback(
            title="Intrinsic Value of Cash Flows",
            latex=r"\text{Value} = \sum_{t=1}^{n}\frac{\text{CF}_t}{(1 + r)^t}",
            plain_summary="Any business is worth the present value of the future cash flows it expects to deliver, adjusted for risk.",
            variables=(
                _fvar(
                    "CF_t", "Expected cash flow", "Cash the business generates for investors in year t.", "$M", 100.0
                ),
                _fvar(
                    "r", "Discount rate", "Required annual return reflecting the risk of those cash flows.", "%", 9.0
                ),
                _fvar("n", "Horizon", "Number of years over which cash flows arrive.", "years", 5.0),
            ),
            worked_example=(
                "$100M expected one year from now at a 9.0% discount rate is worth $100M / 1.09 = "
                "$91.7M today. (Illustrative inputs.)"
            ),
        ),
    ),
)


def lookup_formula_card(
    *,
    step_id: str | None = None,
    text: str = "",
    step_title: str | None = None,
) -> FormulaCardFallback | None:
    """Resolve a domain-appropriate ``FormulaBreakdownCard`` fallback when no calculator preset applies.

    Matches step prefix / topic keywords so non-WACC steps (such as Accounting 101) never silently
    fall back to a WACC formula card. Returns ``None`` when no non-preset domain matches.
    """
    prefix_hints: list[str] = []
    if step_id:
        prefix = step_id.split("-", 1)[0].lower()
        if prefix == "acc":
            prefix_hints.append("accounting")
        elif prefix == "stat":
            prefix_hints.append("statistics")
        elif prefix == "inv":
            prefix_hints.append("investment philosophy")
        elif prefix == "clc":
            prefix_hints.append("life cycle")
    combined = " ".join(part for part in (step_title, text) if part).lower()
    haystack = " ".join(combined.split())
    if haystack:
        for keywords, entry in TOPIC_FORMULA_CARDS:
            if any(_keyword_in(haystack, kw) for kw in keywords):
                return entry
    if prefix_hints:
        hint_text = " ".join(prefix_hints)
        for keywords, entry in TOPIC_FORMULA_CARDS:
            if any(_keyword_in(hint_text, kw) for kw in keywords):
                return entry
    return None


def concept_map_component(
    *,
    source_chunk_id: str,
    step_id: str | None = None,
    text: str = "",
    step_title: str | None = None,
) -> dict[str, Any]:
    """Build a schema-valid ``ConceptBreakdownMap`` component dict for the given step or request text."""
    return lookup_concept_map(step_id=step_id, text=text, step_title=step_title).to_component(source_chunk_id)


def comparison_table_component(
    *,
    source_chunk_ids: Sequence[str],
    step_id: str | None = None,
    text: str = "",
    step_title: str | None = None,
    preset: str | None = None,
) -> dict[str, Any]:
    """Build a schema-valid ``FinancialComparisonTable`` component dict for the given step or request text."""
    return lookup_comparison_table(step_id=step_id, text=text, step_title=step_title, preset=preset).to_component(
        source_chunk_ids
    )


__all__ = [
    "STEP_COMPARISON_TABLES",
    "STEP_CONCEPT_MAPS",
    "TOPIC_COMPARISON_TABLES",
    "TOPIC_CONCEPT_MAPS",
    "TOPIC_FORMULA_CARDS",
    "ComparisonTableFallback",
    "ConceptMapEdgeSpec",
    "ConceptMapFallback",
    "ConceptMapNodeSpec",
    "FormulaCardFallback",
    "FormulaVariableSpec",
    "TableAlign",
    "TableColumnSpec",
    "comparison_table_component",
    "concept_map_component",
    "lookup_comparison_table",
    "lookup_concept_map",
    "lookup_formula_card",
]
