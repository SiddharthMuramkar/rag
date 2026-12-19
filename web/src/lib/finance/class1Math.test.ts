import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  CLASS1_LOCAL_OPERATIONS,
  computeAccountingRatios,
  computeBalanceSheet,
  computeCashFlowStatement,
  computeIncomeStatement,
  computeLab11CashCheck,
  computeLab12Screen,
  computeLeaseCapitalization,
  computeLocalClass1Finance,
  computeRdCapitalization,
  computeRevenueStress,
  computeSimplePnl,
  isClass1LocalOperation,
  roundHalfToEven,
  stressTestRevenueShock,
  type Class1LocalOperation,
} from "./class1Math";

interface GoldenCase {
  id: string;
  operation: Class1LocalOperation;
  params: Record<string, unknown>;
  expected: Record<string, unknown>;
}

interface GoldenFixture {
  version: number;
  cases: GoldenCase[];
}

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = resolve(here, "../../../../tests/fixtures/finance_golden.json");
const golden: GoldenFixture = JSON.parse(readFileSync(fixturePath, "utf-8")) as GoldenFixture;

describe("roundHalfToEven (Python round() parity)", () => {
  it("rounds exact half ties to the nearest even digit and normalizes -0", () => {
    expect(roundHalfToEven(2.5, 0)).toBe(2);
    expect(roundHalfToEven(3.5, 0)).toBe(4);
    expect(roundHalfToEven(-2.5, 0)).toBe(-2);
    expect(roundHalfToEven(-3.5, 0)).toBe(-4);
    expect(roundHalfToEven(-0.001, 2)).toBe(0);
    expect(Object.is(roundHalfToEven(-0.001, 2), -0)).toBe(false);
    expect(roundHalfToEven(2.675, 2)).toBe(2.67);
    expect(roundHalfToEven(1.005, 2)).toBe(1);
    expect(roundHalfToEven(21925 * (3.7 / 100), 2)).toBe(811.23);
  });
});

describe("shared Python <-> TypeScript golden parity fixture (#89)", () => {
  it("covers every browser-mirrored Class 1, Rung 1, and Real-World Lab operation", () => {
    expect(golden.version).toBe(1);
    const covered = new Set(golden.cases.map((c) => c.operation));
    for (const op of CLASS1_LOCAL_OPERATIONS) {
      expect(covered.has(op)).toBe(true);
      expect(isClass1LocalOperation(op)).toBe(true);
    }
    expect(isClass1LocalOperation("not_a_real_op")).toBe(false);
  });

  it.each(golden.cases)("matches Python exact output for $id ($operation)", (testCase) => {
    const actual = computeLocalClass1Finance(testCase.operation, testCase.params);
    expect(actual).toEqual(testCase.expected);
  });
});

describe("Class 1 & Lab TypeScript mirror edge-case guards", () => {
  it("rejects invalid Rung 1 simple_pnl and revenue_stress inputs", () => {
    expect(() =>
      computeSimplePnl({ revenue: -1, variable_costs: 0, fixed_costs: 0 }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeSimplePnl({ revenue: 100, variable_costs: 20, fixed_costs: 10, tax_rate: 1.5 }),
    ).toThrow(/tax_rate/i);
    expect(() =>
      computeSimplePnl({ revenue: 100, variable_costs: 20, fixed_costs: 10, units_sold: 0 }),
    ).toThrow(/units_sold/i);
    expect(() =>
      computeRevenueStress({ revenue: 100, variable_costs: 20, fixed_costs: 10, shock_pct: -120 }),
    ).toThrow(/shock_pct/i);
    expect(() =>
      stressTestRevenueShock({ revenue: 100, variable_costs: 20, fixed_costs: 10, shock_pct: -35 }),
    ).toThrow(/shock_pct/i);
    expect(() =>
      stressTestRevenueShock({ revenue: 100, variable_costs: 20, fixed_costs: 10, shock_pct: 5 }),
    ).toThrow(/shock_pct/i);
  });

  it("rejects invalid R&D, lease capitalization, and Lab 1.1 inputs", () => {
    expect(() =>
      computeRdCapitalization({ current_rd: 100, past_rd_by_year: [80], amort_life: 0 }),
    ).toThrow(/amort_life/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [],
        pre_tax_cost_of_debt_pct: 5,
        post_asc842: false,
      }),
    ).toThrow(/empty/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [-10],
        pre_tax_cost_of_debt_pct: 5,
      }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [100],
        pre_tax_cost_of_debt_pct: -1,
      }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [100],
        pre_tax_cost_of_debt_pct: 5,
        thereafter_commitment: -5,
      }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [100],
        pre_tax_cost_of_debt_pct: 5,
        hidden_finance_lease_liability: -1,
      }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeLeaseCapitalization({
        annual_commitments: [100],
        pre_tax_cost_of_debt_pct: 5,
        reported_operating_lease_liability: -1,
      }),
    ).toThrow(/non-negative/i);
    expect(() =>
      computeLab11CashCheck({ net_income: 100, operating_cash_flow: 120, capex: -5 }),
    ).toThrow(/non-negative/i);
  });

  it("handles zero-revenue, thereafter-only, and direct typed helper calls cleanly", () => {
    const isZero = computeIncomeStatement({ revenue: 0, cogs: 0 });
    expect(isZero.gross_margin_pct).toBe(0);

    const bsMinimal = computeBalanceSheet({ cash: 100, ppe_net: 200 });
    expect(bsMinimal.current_ratio).toBeNull();
    expect(bsMinimal.book_equity).toBe(300);

    const cfZero = computeCashFlowStatement({ net_income: 0 });
    expect(cfZero.sbc_pct_of_fcf).toBeNull();

    const thereafterOnly = computeLeaseCapitalization({
      annual_commitments: [],
      pre_tax_cost_of_debt_pct: 5,
      thereafter_commitment: 105,
      post_asc842: true,
      stated_debt_includes_operating_leases: false,
    });
    expect(thereafterOnly.spread_years_after).toBe(1);
    expect(thereafterOnly.pv_leases).toBe(100);

    const ratiosNoLiq = computeAccountingRatios({
      revenue: 0,
      ebit: 0,
      net_income: 0,
      depreciation: 0,
      interest_expense: 0,
      tax_rate: 0.25,
      book_equity: 0,
      total_debt: 0,
      cash: 0,
    });
    expect(ratiosNoLiq.roe_pct).toBeNull();
    expect(ratiosNoLiq.all_in_interest_coverage).toBeNull();

    const screenCommitmentsOnly = computeLab12Screen({
      revenue: 1000,
      ebit: 200,
      net_income: 150,
      depreciation: 40,
      interest_expense: 10,
      tax_rate: 0.25,
      book_equity: 500,
      headline_debt: 100,
      cash: 50,
      lease_commitments: [100, 100],
      lease_discount_rate_pct: 5,
    });
    expect(screenCommitmentsOnly.basis_b_debt).toBe(285.94);

    expect(() =>
      computeLocalClass1Finance("unknown_op" as Class1LocalOperation, {}),
    ).toThrow(/Unsupported/i);
  });
});
