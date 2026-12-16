import { describe, expect, it } from "vitest";
import {
  computeCashFlowWaterfall,
  computeCostOfEquity,
  computeFcffModel,
  computeFcffTornado,
  computeImpliedMultiples,
  type FcffModelParams,
} from "./valuationMath";

const KO_PARAMS: FcffModelParams = {
  base_revenue: 37266,
  revenue_growth_yr1_5_pct: 4.5,
  target_operating_margin_pct: 27.5,
  tax_rate_pct: 25,
  sales_to_capital_ratio: 1.8,
  wacc_pct: 7.0,
  terminal_growth_pct: 3.0,
  terminal_roic_pct: 15.0,
  excess_cash: 11175,
  debt: 42763,
  shares_outstanding: 4314,
  current_market_price: 55.35,
};

const HARBORVIEW_CLINIC_PARAMS: FcffModelParams = {
  base_revenue: 4800,
  revenue_growth_yr1_5_pct: 6.0,
  target_operating_margin_pct: 22.0,
  tax_rate_pct: 26.0,
  sales_to_capital_ratio: 2.2,
  wacc_pct: 10.0,
  terminal_growth_pct: 3.0,
  terminal_roic_pct: 14.0,
  excess_cash: 620,
  debt: 1450,
  shares_outstanding: 100,
  current_market_price: 68.0,
};

describe("valuationMath exact Python↔TypeScript parity with core/finance/sensitivity.py", () => {
  it("matches core/finance/sensitivity.py for Coca-Cola FCFF valuation", () => {
    const out = computeFcffModel(KO_PARAMS);
    expect(out.valuation_status).toBe("overvalued");
    expect(out.years).toHaveLength(5);
    expect(out.operating_value).toBe(172345.8);
    expect(out.equity_value).toBe(140757.8);
    expect(out.value_per_share).toBe(32.63);
    expect(out.terminal_share_pct).toBe(81.63);
    expect(out.gap_to_price_pct).toBe(-41.05);
  });

  it("matches core/finance/sensitivity.py for Harborview Outpatient Clinic Capstone valuation", () => {
    const out = computeFcffModel(HARBORVIEW_CLINIC_PARAMS);
    expect(out.valuation_status).toBe("undervalued");
    expect(out.operating_value).toBe(10454.72);
    expect(out.equity_value).toBe(9624.72);
    expect(out.value_per_share).toBe(96.25);
    expect(out.terminal_share_pct).toBe(71.8);
    expect(out.gap_to_price_pct).toBe(41.54);

    const nearFair = computeFcffModel({
      ...HARBORVIEW_CLINIC_PARAMS,
      current_market_price: 96.0,
    });
    expect(nearFair.valuation_status).toBe("fairly_valued");
    expect(nearFair.gap_to_price_pct).toBe(0.26);
  });

  it("handles g >= WACC, zero market price, negative margin, projection bounds, and invalid structural parameters cleanly", () => {
    const invalidG = computeFcffModel({ ...KO_PARAMS, wacc_pct: 6.0, terminal_growth_pct: 6.5 });
    expect(invalidG.valuation_status).toBe("invalid_terminal_growth");
    expect(invalidG.terminal_value).toBeNull();
    expect(invalidG.pv_terminal_value).toBeNull();
    expect(invalidG.operating_value).toBeNull();
    expect(invalidG.equity_value).toBeNull();
    expect(invalidG.value_per_share).toBeNull();
    expect(invalidG.terminal_share_pct).toBeNull();
    expect(invalidG.gap_to_price_pct).toBeNull();

    const noPrice = computeFcffModel({ ...HARBORVIEW_CLINIC_PARAMS, current_market_price: 0 });
    expect(noPrice.valuation_status).toBe("fairly_valued");
    expect(noPrice.value_per_share).toBe(96.25);
    expect(noPrice.gap_to_price_pct).toBeNull();

    const zeroShares = computeFcffModel({ ...HARBORVIEW_CLINIC_PARAMS, shares_outstanding: 0 });
    expect(zeroShares.valuation_status).toBe("fairly_valued");
    expect(zeroShares.value_per_share).toBeNull();
    expect(zeroShares.gap_to_price_pct).toBeNull();

    const zeroRev = computeFcffModel({ ...HARBORVIEW_CLINIC_PARAMS, base_revenue: 0 });
    expect(zeroRev.operating_value).toBe(0);
    expect(zeroRev.terminal_share_pct).toBeNull();

    const customYears = computeFcffModel({ ...HARBORVIEW_CLINIC_PARAMS, projection_years: 3 });
    expect(customYears.years).toHaveLength(3);
    const cappedYears = computeFcffModel({ ...HARBORVIEW_CLINIC_PARAMS, projection_years: 15 });
    expect(cappedYears.years).toHaveLength(10);

    const lossFirm = computeFcffModel({
      ...HARBORVIEW_CLINIC_PARAMS,
      revenue_growth_yr1_5_pct: -2,
      target_operating_margin_pct: -5,
      terminal_roic_pct: 0,
    });
    expect(lossFirm.valuation_status).toBe("overvalued");
    expect(lossFirm.years[0]?.ebit).toBeLessThan(0);
    expect(lossFirm.years[0]?.ebit_after_tax).toBe(lossFirm.years[0]?.ebit);
    expect(lossFirm.years[0]?.reinvestment).toBe(0);
    expect(lossFirm.terminal_reinvestment_rate_pct).toBe(0);
    expect(lossFirm.terminal_share_pct).toBeNull();

    expect(() => computeFcffModel({ ...KO_PARAMS, sales_to_capital_ratio: 0 })).toThrow(
      "sales_to_capital_ratio must be positive",
    );
  });

  it("computes SensitivityTornado driver ranking, custom shock overrides, and edge base cases", () => {
    const baseTornado = computeFcffTornado(HARBORVIEW_CLINIC_PARAMS);
    expect(baseTornado.base_value_per_share).toBe(96.25);
    expect(baseTornado.bars).toHaveLength(6);
    expect(baseTornado.top_driver_key).toBe(baseTornado.bars[0]?.driver_key);
    expect(baseTornado.top_driver_label).toBe(baseTornado.bars[0]?.label);
    for (let i = 1; i < baseTornado.bars.length; i += 1) {
      expect(baseTornado.bars[i - 1]!.swing_dollars).toBeGreaterThanOrEqual(
        baseTornado.bars[i]!.swing_dollars,
      );
    }

    const scaled = computeFcffTornado(HARBORVIEW_CLINIC_PARAMS, {
      wacc_pct: 2.0,
      terminal_growth_pct: 1.0,
    });
    const baseWacc = baseTornado.bars.find((b) => b.driver_key === "wacc_pct")!;
    const wideWacc = scaled.bars.find((b) => b.driver_key === "wacc_pct")!;
    expect(wideWacc.swing_dollars).toBeGreaterThan(baseWacc.swing_dollars);

    // Negative base equity value still computes dollar swing while setting swing_pct_of_base to 0.
    const distressedTornado = computeFcffTornado({ ...HARBORVIEW_CLINIC_PARAMS, debt: 50000 });
    expect(distressedTornado.base_value_per_share).toBeLessThan(0);
    expect(distressedTornado.bars[0]!.swing_dollars).toBeGreaterThan(0);
    expect(distressedTornado.bars[0]!.swing_pct_of_base).toBe(0);

    // Invalid base case tornado returns gracefully with null base_value_per_share and deterministic tie-breaking.
    const invalidTornado = computeFcffTornado({
      ...KO_PARAMS,
      wacc_pct: 4.0,
      terminal_growth_pct: 5.0,
    });
    expect(invalidTornado.base_value_per_share).toBeNull();
    const zeroBars = invalidTornado.bars.filter((b) => b.swing_dollars === 0);
    expect(zeroBars.length).toBeGreaterThanOrEqual(2);
    expect(zeroBars[0]!.min_value_per_share).toBeNull();
    expect(zeroBars[0]!.max_value_per_share).toBeNull();
    for (let i = 1; i < zeroBars.length; i += 1) {
      expect(zeroBars[i - 1]!.driver_key.localeCompare(zeroBars[i]!.driver_key)).toBeLessThan(0);
    }
  });

  it("matches core/finance/sensitivity.py for CashFlowWaterfall, CAPM, and implied multiples", () => {
    const wf = computeCashFlowWaterfall({
      revenue: 37266,
      operating_margin_pct: 27.06,
      tax_rate_pct: 25.0,
      da_pct_of_revenue: 3.66,
      capex_pct_of_revenue: 8.0,
      wc_change_pct_of_revenue: 0.94,
    });
    expect(wf.after_tax_ebit).toBe(7563.13);
    expect(wf.net_reinvestment).toBe(1967.64);
    expect(wf.fcff).toBe(5595.49);
    expect(wf.fcff_margin_pct).toBe(15.01);
    expect(wf.reinvestment_rate_pct).toBe(26.02);

    const wfHigherWc = computeCashFlowWaterfall({
      revenue: 37266,
      operating_margin_pct: 27.06,
      tax_rate_pct: 25.0,
      da_pct_of_revenue: 3.66,
      capex_pct_of_revenue: 8.0,
      wc_change_pct_of_revenue: 0.98,
    });
    expect(wfHigherWc.net_reinvestment).toBe(1982.55);
    expect(wfHigherWc.fcff).toBe(5580.58);

    const negWf = computeCashFlowWaterfall({
      revenue: 1000,
      operating_margin_pct: -10,
      tax_rate_pct: 25,
      da_pct_of_revenue: 3,
      capex_pct_of_revenue: 5,
      wc_change_pct_of_revenue: 1,
    });
    expect(negWf.taxes_on_ebit).toBe(0);
    expect(negWf.reinvestment_rate_pct).toBe(0);
    expect(() =>
      computeCashFlowWaterfall({
        revenue: 0,
        operating_margin_pct: 20,
        tax_rate_pct: 25,
        da_pct_of_revenue: 3,
        capex_pct_of_revenue: 5,
        wc_change_pct_of_revenue: 1,
      }),
    ).toThrow("revenue must be positive");

    const ke = computeCostOfEquity({
      risk_free_rate_pct: 4.25,
      beta: 1.15,
      equity_risk_premium_pct: 4.23,
    });
    expect(ke.risk_premium_component_pct).toBe(4.8645);
    expect(ke.cost_of_equity_pct).toBe(9.1145);

    const zeroKe = computeCostOfEquity({
      risk_free_rate_pct: 0,
      beta: -0.00001,
      equity_risk_premium_pct: 1,
    });
    expect(Object.is(zeroKe.risk_premium_component_pct, 0)).toBe(true);
    expect(Object.is(zeroKe.cost_of_equity_pct, 0)).toBe(true);

    const mult = computeImpliedMultiples({
      payout_ratio_pct: 60,
      cost_of_equity_pct: 8.0,
      stable_growth_pct: 3.0,
      tax_rate_pct: 25,
      reinvestment_rate_pct: 30,
      depreciation_to_ebitda_pct: 15,
      wacc_pct: 7.0,
    });
    expect(mult.implied_pe).toBe(12);
    expect(mult.implied_ev_to_ebitda).toBe(11.16);

    const brokenMult = computeImpliedMultiples({
      payout_ratio_pct: 60,
      cost_of_equity_pct: 3.0,
      stable_growth_pct: 4.0,
      tax_rate_pct: 25,
      reinvestment_rate_pct: 30,
      depreciation_to_ebitda_pct: 15,
      wacc_pct: 3.5,
    });
    expect(brokenMult.implied_pe).toBeNull();
    expect(brokenMult.implied_ev_to_ebitda).toBeNull();
  });
});
