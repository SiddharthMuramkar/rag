"""Regression cases for terminal FCFF and bounded sensitivity shocks."""

from dataclasses import replace

from core.finance.sensitivity import (
    FcffModelInputs,
    compute_fcff_model,
    compute_fcff_tornado,
)

BASE = FcffModelInputs(
    base_revenue=37_266,
    revenue_growth_yr1_5_pct=4.5,
    target_operating_margin_pct=27.5,
    tax_rate_pct=25,
    sales_to_capital_ratio=1.7,
    wacc_pct=6.5,
    terminal_growth_pct=-2,
    terminal_roic_pct=15,
    excess_cash=8_441,
    debt=44_177,
    shares_outstanding=4_280,
    current_market_price=60,
)


def test_tornado_preserves_negative_growth_and_a_baseline_near_the_gordon_bound():
    result = compute_fcff_tornado(BASE)
    growth = next(bar for bar in result.bars if bar.driver_key == "terminal_growth_pct")
    assert (growth.low_input, growth.high_input) == (-2.0, -1.5)
    assert growth.low_value_per_share == result.base_value_per_share
    assert growth.swing_dollars > 0

    narrow_spread = replace(BASE, terminal_growth_pct=6.25)
    result = compute_fcff_tornado(narrow_spread)
    wacc = next(bar for bar in result.bars if bar.driver_key == "wacc_pct")
    assert wacc.low_input == narrow_spread.wacc_pct
    assert wacc.low_value_per_share == result.base_value_per_share


def test_terminal_reinvestment_retains_the_ratio_implied_by_growth_and_roic():
    shrinking = compute_fcff_model(BASE)
    assert shrinking.terminal_reinvestment_rate_pct == -13.33
    assert shrinking.terminal_fcff > shrinking.years[-1].ebit_after_tax

    cash_shortfall = compute_fcff_model(replace(BASE, terminal_growth_pct=3, terminal_roic_pct=1))
    assert cash_shortfall.terminal_reinvestment_rate_pct == 300
    assert cash_shortfall.terminal_fcff < 0
    assert cash_shortfall.terminal_value is not None and cash_shortfall.terminal_value < 0
