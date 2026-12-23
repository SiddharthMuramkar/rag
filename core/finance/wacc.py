"""What money costs a business: what its owners want back, and that mixed with what its lenders charge (the WACC).

Rates are in whole percent: 4.5 means 4.5%.
"""

from dataclasses import dataclass

from core.finance.guards import finite, within_reach


@dataclass(frozen=True)
class WaccResult:
    cost_of_equity_pct: float
    after_tax_cost_of_debt_pct: float
    wacc_pct: float


def _owners_want(safe_rate: float, beta: float, premium: float) -> float:
    """A safe rate, and more on top the harder the business swings with the market."""
    extra = finite(beta, "beta") * finite(premium, "equity_risk_premium_pct")
    return within_reach(finite(safe_rate, "risk_free_rate_pct") + extra)


def compute_cost_of_equity(*, risk_free_rate_pct: float, beta: float, equity_risk_premium_pct: float) -> float:
    """The yearly return the owners of a business want for the risk they take."""
    return round(_owners_want(risk_free_rate_pct, beta, equity_risk_premium_pct), 4)


def compute_wacc(
    *,
    risk_free_rate_pct: float,
    beta: float,
    equity_risk_premium_pct: float,
    pre_tax_cost_of_debt_pct: float,
    tax_rate_pct: float,
    debt_weight_pct: float,
) -> WaccResult:
    """Owners and lenders together, each counted by how much of the money is theirs. Interest saves tax."""
    loan_rate = finite(pre_tax_cost_of_debt_pct, "pre_tax_cost_of_debt_pct")
    tax_rate = finite(tax_rate_pct, "tax_rate_pct")
    debt_weight = finite(debt_weight_pct, "debt_weight_pct")
    if loan_rate < 0:
        raise ValueError("pre_tax_cost_of_debt_pct cannot be negative")
    if not 0.0 <= tax_rate <= 100.0:
        raise ValueError("tax_rate_pct must be between 0 and 100")
    if not 0.0 <= debt_weight <= 100.0:
        raise ValueError("debt_weight_pct must be between 0 and 100")
    owners = _owners_want(risk_free_rate_pct, beta, equity_risk_premium_pct)
    lenders = loan_rate * (1.0 - tax_rate / 100.0)
    borrowed = debt_weight / 100.0
    return WaccResult(
        cost_of_equity_pct=round(owners, 4),
        after_tax_cost_of_debt_pct=round(lenders, 4),
        wacc_pct=round((1.0 - borrowed) * owners + borrowed * lenders, 4),
    )
