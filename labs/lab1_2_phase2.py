"""Server-only Lab 1.2 Phase 2 concept labels, active recall concepts, and 16 [ERR] Trap Card regex detectors."""

from __future__ import annotations

import re

from core.domain import ConceptId

LAB1_2_CONCEPT_LABELS: dict[ConceptId, str] = {
    "concept.rd_and_lease_capitalization": "R&D & Lease Capitalization",
    "concept.effective_vs_marginal_tax": "Effective vs. Marginal Tax Rates",
    "concept.accounting_ratios": "Financial Ratios, Interest Coverage & Stress Testing",
    "concept.roe_and_roic": "ROE vs. ROIC & Capital Efficiency",
}

LAB1_2_RECALL_CONCEPTS: tuple[ConceptId, ...] = (
    "concept.rd_and_lease_capitalization",
    "concept.effective_vs_marginal_tax",
    "concept.accounting_ratios",
    "concept.roe_and_roic",
)

LAB1_2_TRAP_ERR_REGEX: dict[str, tuple[re.Pattern[str], ...]] = {
    "trap.lab1_2.cost.margin_turnover_fin_leases": (
        re.compile(
            r"(3\.85%?\s+margin|thin\s+margin|low\s+operating\s+margin)[^.?!]{0,80}"
            r"(low\s+roic|poor\s+returns?|bad\s+business|screen\s*out|no\s+moat)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(no|zero|ignore)\s+(hidden\s+)?finance\s+leases|headline\s+debt\s+includes\s+all\s+leases",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.cost.op_leverage_fortress_credit": (
        re.compile(
            r"costco[^.?!]{0,80}(unlendable|fragile\s+credit|default\s+risk|insolven)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(recession-?proof|zero\s+operating\s+leverage|ebit\s+(barely|never)\s+drops)",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.cmg.zero_debt_asc842_double_count": (
        re.compile(
            r"chipotle\s+is\s+(completely\s+|truly\s+)?debt-?free|zero\s+debt[^.?!]{0,60}83(\.04)?%?\s+roic",
            re.IGNORECASE,
        ),
        re.compile(
            r"(capitalize|add)\s+(the\s+)?pv\s+of\s+leases\s+on\s+top\s+of\s+basis\s*b|double-?count[^.?!]{0,40}10\.2\s*b",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.cmg.fixed_rent_lease_coverage": (
        re.compile(
            r"(infinite|unlimited)\s+(interest\s+)?coverage|zero\s+fixed-?charge\s+risk",
            re.IGNORECASE,
        ),
        re.compile(
            r"interest\s+expense\s+is\s+\$?0[^.?!]{0,60}(no\s+lease|no\s+fixed|safe\s+in\s+any\s+downturn)",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.pg.low_current_ratio_supplier_float": (
        re.compile(
            r"(0\.68x?|sub-?1\.0x?)\s+current\s+ratio[^.?!]{0,80}"
            r"(liquidity\s+distress|insolven|bankrupt|same\s+as\s+delta|cannot\s+pay)",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.pg.goodwill_intangibles_roe_roic": (
        re.compile(
            r"goodwill\s+is\s+(liquid|tangible|hard)\s+collateral|strip\s+goodwill\s+out\s+of\s+invested\s+capital",
            re.IGNORECASE,
        ),
        re.compile(
            r"29\.7%?(\s+roe)?\s+(is|equals)\s+(its\s+)?(operating\s+)?roic|roe\s+and\s+roic\s+measure\s+the\s+same",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.msft.hidden_leases_net_debt_flip": (
        re.compile(
            r"microsoft\s+(is|has)\s+\$?36\.5\s*b?\s+net\s+cash|net\s+cash\s+of\s+\$?36\.5",
            re.IGNORECASE,
        ),
        re.compile(
            r"add\s+(the\s+)?\$?329(\.1)?\s*b?\s+(of\s+)?uncommenced\s+leases?\s+(into|to)\s+current\s+(balance\s+sheet\s+)?debt",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.msft.rd_asset_and_sbc_haircut": (
        re.compile(
            r"(capitalizing|r&d\s+capitalization)\s+(always\s+)?(raises|increases|lifts)\s+(microsoft'?s\s+)?roic",
            re.IGNORECASE,
        ),
        re.compile(
            r"(sbc|stock-?based\s+comp(ensation)?)\s+(is\s+free|has\s+no\s+cost|doesn'?t\s+affect\s+fcf|should\s+be\s+ignored)",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.nvda.rd_roic_reset_uncommenced": (
        re.compile(
            r"(104\.3%?|107\.2%?)\s+(is\s+)?(its\s+)?(true|adjusted)\s+roic|no\s+need\s+to\s+capitalize\s+(nvidia'?s\s+)?r&d",
            re.IGNORECASE,
        ),
        re.compile(
            r"(no|zero)\s+uncommenced\s+leases|only\s+\$?8\.5\s*b?\s+(in\s+)?total\s+obligations",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.nvda.rsu_cash_tax_exceeds_sbc": (
        re.compile(
            r"rsu\s+(tax\s+)?withholdings?\s+(are|is)\s+(not\s+a\s+real\s+cash\s+cost|unrelated\s+to\s+compensation|purely\s+financing)",
            re.IGNORECASE,
        ),
        re.compile(
            r"96\.7\s*b?\s+headline\s+fcf\s+(has\s+zero|is\s+free\s+of)\s+(employee|sbc|equity)\s+cash\s+cost",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.lly.pharma_10yr_rd_asset": (
        re.compile(
            r"expensing\s+r&d\s+is\s+accurate\s+for\s+pharma|77\.8%?\s+roe\s+shows\s+(true\s+)?pipeline\s+roic",
            re.IGNORECASE,
        ),
        re.compile(
            r"lilly'?s\s+r&d\s+has\s+(no|zero)\s+multi-?year\s+(asset|value)|33\.4%?\s+(is\s+)?r&d-?adjusted\s+roic",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.lly.hidden_gross_interest": (
        re.compile(
            r"(lilly\s+has\s+)?\$?0\s+interest\s+expense|use\s+(the\s+)?-?\$?571\s*m?\s+other[-—\s]+net\s+for\s+interest\s+coverage",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.xom.capitalized_interest_coverage": (
        re.compile(
            r"55\.6x?\s+(all-?in\s+)?interest\s+coverage|ignore\s+capitalized\s+interest|only\s+\$?603\s*m?\s+of\s+interest",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.xom.equity_affiliates_capital_roic": (
        re.compile(
            r"332\.2\s*b?\s+(is\s+)?(pure|all)\s+consolidated\s+sales|jv\s+income\s+is\s+ordinary\s+consolidated\s+revenue",
            re.IGNORECASE,
        ),
        re.compile(
            r"exxon\s+earns?\s+higher\s+roic\s+than\s+costco\s+because\s+of\s+(its\s+)?10\.35%?\s+margin",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.dal.revenue_shock_breaks_coverage": (
        re.compile(
            r"delta\s+(is|has)\s+a?\s*(safe\s+steady\s+credit|safe\s+cushion)[^.?!]{0,80}(6\.85x?|24\.0%?|no\s+need\s+for\s+stress)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(stressed|after\s+a?\s*-?20%?\s+shock)\s+coverage\s+(stays?\s+positive|remains?\s+above\s+1)",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_2.dal.current_ratio_var_leases_sbc": (
        re.compile(
            r"delta'?s\s+0\.40x?\s+current\s+ratio\s+is\s+(benign\s+)?supplier\s+float",
            re.IGNORECASE,
        ),
        re.compile(
            r"delta\s+has\s+\$?0\s+(of\s+)?sbc|zero\s+stock-?based\s+comp(ensation)?\s+because\s+it'?s?\s+not\s+on\s+the\s+cash\s+flow",
            re.IGNORECASE,
        ),
    ),
}
