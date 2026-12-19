"""Deterministic cash flow statement, SBC/RSU FCF adjustments, and payout-gap calculations."""

from dataclasses import dataclass


@dataclass(frozen=True)
class CashFlowResult:
    net_income: float
    depreciation: float
    amortization: float
    stock_based_comp: float
    delta_ncwc: float
    operating_cash_flow: float
    capex: float
    acquisitions: float
    investing_cash_flow: float
    debt_issued: float
    debt_repaid: float
    equity_issued: float
    dividends: float
    buybacks: float
    financing_cash_flow: float
    change_in_cash: float
    free_cash_flow: float
    non_cash_gains: float = 0.0
    other_operating_cash: float = 0.0
    rsu_tax_withholdings: float = 0.0
    other_investing_cash: float = 0.0
    other_financing_cash: float = 0.0
    beginning_cash_and_restricted: float = 0.0
    fx_effect_on_cash: float = 0.0
    sbc_adjusted_fcf: float = 0.0
    rsu_tax_adjusted_fcf: float = 0.0
    sbc_pct_of_fcf: float | None = None
    total_shareholder_payout: float = 0.0
    payout_funding_gap: float = 0.0
    ending_cash_and_restricted: float = 0.0


def _r(value: float, digits: int = 2) -> float:
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def compute_cash_flow_statement(
    net_income: float,
    *,
    depreciation: float = 0.0,
    amortization: float = 0.0,
    stock_based_comp: float = 0.0,
    non_cash_gains: float = 0.0,
    delta_ncwc: float = 0.0,
    other_operating_cash: float = 0.0,
    capex: float = 0.0,
    acquisitions: float = 0.0,
    other_investing_cash: float = 0.0,
    debt_issued: float = 0.0,
    debt_repaid: float = 0.0,
    equity_issued: float = 0.0,
    dividends: float = 0.0,
    buybacks: float = 0.0,
    rsu_tax_withholdings: float = 0.0,
    other_financing_cash: float = 0.0,
    beginning_cash_and_restricted: float = 0.0,
    fx_effect_on_cash: float = 0.0,
) -> CashFlowResult:
    """Compute operating, investing, financing cash flows, FCF variants, payout gap, and ending cash."""
    cfo = (
        net_income + depreciation + amortization + stock_based_comp - non_cash_gains - delta_ncwc + other_operating_cash
    )
    cfi = -(capex + acquisitions) + other_investing_cash
    cff = debt_issued - debt_repaid + equity_issued - dividends - buybacks - rsu_tax_withholdings + other_financing_cash
    change_in_cash = cfo + cfi + cff + fx_effect_on_cash
    fcf = cfo - capex
    payout = dividends + buybacks
    sbc_pct = _r(stock_based_comp / fcf * 100.0) if fcf > 0.0 else None
    return CashFlowResult(
        net_income=_r(net_income),
        depreciation=_r(depreciation),
        amortization=_r(amortization),
        stock_based_comp=_r(stock_based_comp),
        delta_ncwc=_r(delta_ncwc),
        operating_cash_flow=_r(cfo),
        capex=_r(capex),
        acquisitions=_r(acquisitions),
        investing_cash_flow=_r(cfi),
        debt_issued=_r(debt_issued),
        debt_repaid=_r(debt_repaid),
        equity_issued=_r(equity_issued),
        dividends=_r(dividends),
        buybacks=_r(buybacks),
        financing_cash_flow=_r(cff),
        change_in_cash=_r(change_in_cash),
        free_cash_flow=_r(fcf),
        non_cash_gains=_r(non_cash_gains),
        other_operating_cash=_r(other_operating_cash),
        rsu_tax_withholdings=_r(rsu_tax_withholdings),
        other_investing_cash=_r(other_investing_cash),
        other_financing_cash=_r(other_financing_cash),
        beginning_cash_and_restricted=_r(beginning_cash_and_restricted),
        fx_effect_on_cash=_r(fx_effect_on_cash),
        sbc_adjusted_fcf=_r(fcf - stock_based_comp),
        rsu_tax_adjusted_fcf=_r(fcf - rsu_tax_withholdings),
        sbc_pct_of_fcf=sbc_pct,
        total_shareholder_payout=_r(payout),
        payout_funding_gap=_r(payout - fcf),
        ending_cash_and_restricted=_r(beginning_cash_and_restricted + change_in_cash),
    )
