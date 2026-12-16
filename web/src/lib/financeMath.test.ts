import { describe, expect, it } from "vitest";
import {
  computeBondSnapshot,
  computeTvmSnapshot,
  computeWaccSnapshot,
  discountCashFlows,
  formatCurrency,
  formatPercent,
  priceBond,
} from "./financeMath";

describe("financeMath deterministic parity with core/finance", () => {
  it("discounts annual cash flows identically to core/finance/tvm_bonds.py", () => {
    const { totalPv, rows } = discountCashFlows([120000, 120000, 120000], 10);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.present_value).toBe(109090.91);
    expect(rows[1]?.present_value).toBe(99173.55);
    expect(rows[2]?.present_value).toBe(90157.78);
    expect(totalPv).toBe(298422.24);
  });

  it("computes TimeValueLine snapshot for outpatient clinic fixture", () => {
    const { snapshot } = computeTvmSnapshot({
      annual_cash_flow: 120000,
      discount_rate_pct: 8.5,
      horizon_years: 10,
    });
    expect(snapshot.nominal_total).toBe(1200000);
    expect(snapshot.present_value_total).toBe(787361.77);
    expect(snapshot.discount_loss_pct).toBe(34.39);
    expect(snapshot.final_year_pv).toBe(53074.25);
  });

  it("prices bonds at par, premium, and discount with +1% yield shock", () => {
    const par = computeBondSnapshot({
      face_value: 1000,
      coupon_rate_pct: 5,
      maturity_years: 10,
      yield_pct: 5,
    });
    expect(par.snapshot.price).toBe(1000);
    expect(par.snapshot.pricing_status).toBe("par");

    const premium = computeBondSnapshot({
      face_value: 1000,
      coupon_rate_pct: 4.5,
      maturity_years: 10,
      yield_pct: 4.25,
    });
    expect(premium.snapshot.pricing_status).toBe("premium");
    expect(premium.snapshot.price).toBeGreaterThan(1000);
    expect(premium.snapshot.price_if_yield_up_1pct).toBeLessThan(premium.snapshot.price);

    const discount = computeBondSnapshot({
      face_value: 1000,
      coupon_rate_pct: 4.5,
      maturity_years: 10,
      yield_pct: 6.0,
    });
    expect(discount.snapshot.pricing_status).toBe("discount");
    expect(discount.snapshot.price).toBeLessThan(1000);
  });

  it("computes WACC and interest tax shield identically to core/finance/wacc.py", () => {
    const wacc = computeWaccSnapshot({
      risk_free_rate_pct: 4.25,
      beta: 0.65,
      equity_risk_premium_pct: 4.23,
      pre_tax_cost_of_debt_pct: 5.1,
      tax_rate_pct: 25,
      debt_weight_pct: 18,
    });
    expect(wacc.cost_of_equity_pct).toBe(6.9995);
    expect(wacc.after_tax_cost_of_debt_pct).toBe(3.825);
    expect(wacc.equity_weight_pct).toBe(82);
    expect(wacc.debt_weight_pct).toBe(18);
    expect(wacc.wacc_pct).toBe(6.4281);
    expect(wacc.tax_shield_benefit_pct).toBe(1.275);
  });

  it("throws on invalid inputs and formats numbers cleanly", () => {
    expect(() => discountCashFlows([100], -100)).toThrow();
    expect(() =>
      priceBond({ face_value: 0, coupon_rate_pct: 5, maturity_years: 5, yield_pct: 5 }),
    ).toThrow();
    expect(() =>
      priceBond({ face_value: 1000, coupon_rate_pct: 5, maturity_years: 0, yield_pct: 5 }),
    ).toThrow();
    expect(formatCurrency(-1250.5, "$", 2)).toBe("-$1,250.50");
    expect(formatPercent(6.4281, 2)).toBe("6.43%");
  });
});
