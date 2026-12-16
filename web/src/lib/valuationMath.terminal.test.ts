import { describe, expect, it } from "vitest";
import { computeFcffModel, computeFcffTornado } from "./valuationMath";

const BASE = {
  base_revenue: 37_266,
  revenue_growth_yr1_5_pct: 4.5,
  target_operating_margin_pct: 27.5,
  tax_rate_pct: 25,
  sales_to_capital_ratio: 1.7,
  wacc_pct: 6.5,
  terminal_growth_pct: -2,
  terminal_roic_pct: 15,
  excess_cash: 8_441,
  debt: 44_177,
  shares_outstanding: 4_280,
  current_market_price: 60,
};

describe("FCFF terminal assumptions", () => {
  it("preserves negative growth and a baseline near the Gordon bound", () => {
    const result = computeFcffTornado(BASE);
    const growth = result.bars.find((bar) => bar.driver_key === "terminal_growth_pct");
    expect(growth).toMatchObject({
      low_input: -2,
      high_input: -1.5,
      low_value_per_share: result.base_value_per_share,
    });
    expect(growth?.swing_dollars).toBeGreaterThan(0);

    const narrowSpread = { ...BASE, terminal_growth_pct: 6.25 };
    const narrowResult = computeFcffTornado(narrowSpread);
    const wacc = narrowResult.bars.find((bar) => bar.driver_key === "wacc_pct");
    expect(wacc).toMatchObject({
      low_input: narrowSpread.wacc_pct,
      low_value_per_share: narrowResult.base_value_per_share,
    });
  });

  it("retains the reinvestment implied by growth and ROIC", () => {
    const shrinking = computeFcffModel(BASE);
    expect(shrinking.terminal_reinvestment_rate_pct).toBe(-13.33);
    expect(shrinking.terminal_fcff).toBeGreaterThan(shrinking.years.at(-1)!.ebit_after_tax);

    const cashShortfall = computeFcffModel({ ...BASE, terminal_growth_pct: 3, terminal_roic_pct: 1 });
    expect(cashShortfall.terminal_reinvestment_rate_pct).toBe(300);
    expect(cashShortfall.terminal_fcff).toBeLessThan(0);
    expect(cashShortfall.terminal_value).toBeLessThan(0);
  });
});
