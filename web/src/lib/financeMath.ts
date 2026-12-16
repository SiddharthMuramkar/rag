import type {
  BondBuilderSnapshot,
  TimeValueLineSnapshot,
  WaccAssemblerSnapshot,
} from "@/generated/widgets";

export interface CashFlowDiscountRow {
  year: number;
  cash_flow: number;
  discount_factor: number;
  present_value: number;
}

export interface BondScheduleResult {
  face_value: number;
  coupon_rate_pct: number;
  maturity_years: number;
  yield_pct: number;
  annual_coupon: number;
  price: number;
  price_as_pct_of_par: number;
  schedule: CashFlowDiscountRow[];
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Discount an annual cash flow series (Year 1..N) matching core/finance/tvm_bonds.py. */
export function discountCashFlows(
  cashFlows: readonly number[],
  discountRatePct: number,
): { totalPv: number; rows: CashFlowDiscountRow[] } {
  const rate = discountRatePct / 100;
  if (rate <= -1) {
    throw new Error("discountRatePct must be greater than -100");
  }
  const rows: CashFlowDiscountRow[] = [];
  let totalPv = 0;
  for (let idx = 0; idx < cashFlows.length; idx += 1) {
    const year = idx + 1;
    const cf = cashFlows[idx] ?? 0;
    const df = 1 / (1 + rate) ** year;
    const pv = cf * df;
    totalPv += pv;
    rows.push({
      year,
      cash_flow: roundTo(cf, 2),
      discount_factor: roundTo(df, 6),
      present_value: roundTo(pv, 2),
    });
  }
  return { totalPv: roundTo(totalPv, 2), rows };
}

/** Compute deterministic TimeValueLine snapshot matching widgets/schemas/time_value_line.py. */
export function computeTvmSnapshot(params: {
  annual_cash_flow: number;
  discount_rate_pct: number;
  horizon_years: number;
}): { snapshot: TimeValueLineSnapshot; rows: CashFlowDiscountRow[] } {
  const { annual_cash_flow, discount_rate_pct, horizon_years } = params;
  const cashFlows = Array.from({ length: horizon_years }, () => annual_cash_flow);
  const { totalPv, rows } = discountCashFlows(cashFlows, discount_rate_pct);
  const nominalTotal = roundTo(annual_cash_flow * horizon_years, 2);
  const lossPct =
    nominalTotal > 0 ? roundTo(((nominalTotal - totalPv) / nominalTotal) * 100, 2) : 0;
  const lastRow = rows[rows.length - 1];

  return {
    rows,
    snapshot: {
      discount_rate_pct: roundTo(discount_rate_pct, 2),
      horizon_years,
      annual_cash_flow: roundTo(annual_cash_flow, 2),
      nominal_total: nominalTotal,
      present_value_total: totalPv,
      discount_loss_pct: Math.max(0, lossPct),
      final_year_pv: lastRow ? lastRow.present_value : 0,
    },
  };
}

/** Price an annual-coupon plain vanilla bond matching core/finance/tvm_bonds.py. */
export function priceBond(params: {
  face_value: number;
  coupon_rate_pct: number;
  maturity_years: number;
  yield_pct: number;
}): BondScheduleResult {
  const { face_value, coupon_rate_pct, maturity_years, yield_pct } = params;
  if (face_value <= 0) {
    throw new Error("face_value must be positive");
  }
  if (maturity_years <= 0) {
    throw new Error("maturity_years must be at least 1");
  }
  const annualCoupon = face_value * (coupon_rate_pct / 100);
  const cashFlows = Array.from({ length: maturity_years }, (_, idx) => {
    const year = idx + 1;
    return annualCoupon + (year === maturity_years ? face_value : 0);
  });
  const { totalPv: price, rows: schedule } = discountCashFlows(cashFlows, yield_pct);
  return {
    face_value: roundTo(face_value, 2),
    coupon_rate_pct: roundTo(coupon_rate_pct, 4),
    maturity_years,
    yield_pct: roundTo(yield_pct, 4),
    annual_coupon: roundTo(annualCoupon, 2),
    price,
    price_as_pct_of_par: roundTo((price / face_value) * 100, 2),
    schedule,
  };
}

/** Compute deterministic BondBuilder snapshot matching widgets/schemas/bond_builder.py. */
export function computeBondSnapshot(params: {
  face_value: number;
  coupon_rate_pct: number;
  maturity_years: number;
  yield_pct: number;
}): { snapshot: BondBuilderSnapshot; priced: BondScheduleResult } {
  const priced = priceBond(params);
  const shocked = priceBond({ ...params, yield_pct: params.yield_pct + 1 });
  let pricingStatus: "discount" | "par" | "premium";
  if (Math.abs(priced.price - params.face_value) < 0.5) {
    pricingStatus = "par";
  } else if (priced.price > params.face_value) {
    pricingStatus = "premium";
  } else {
    pricingStatus = "discount";
  }

  return {
    priced,
    snapshot: {
      face_value: priced.face_value,
      coupon_rate_pct: priced.coupon_rate_pct,
      maturity_years: priced.maturity_years,
      yield_pct: priced.yield_pct,
      annual_coupon: priced.annual_coupon,
      price: priced.price,
      price_as_pct_of_par: priced.price_as_pct_of_par,
      pricing_status: pricingStatus,
      price_if_yield_up_1pct: shocked.price,
    },
  };
}

/** Compute deterministic WACC breakdown matching core/finance/wacc.py and wacc_assembler.py. */
export function computeWaccSnapshot(params: {
  risk_free_rate_pct: number;
  beta: number;
  equity_risk_premium_pct: number;
  pre_tax_cost_of_debt_pct: number;
  tax_rate_pct: number;
  debt_weight_pct: number;
}): WaccAssemblerSnapshot {
  const {
    risk_free_rate_pct,
    beta,
    equity_risk_premium_pct,
    pre_tax_cost_of_debt_pct,
    tax_rate_pct,
    debt_weight_pct,
  } = params;
  const ke = risk_free_rate_pct + beta * equity_risk_premium_pct;
  const kdAfter = pre_tax_cost_of_debt_pct * (1 - tax_rate_pct / 100);
  const wd = debt_weight_pct / 100;
  const we = 1 - wd;
  const wacc = we * ke + wd * kdAfter;
  const preTaxRounded = roundTo(pre_tax_cost_of_debt_pct, 4);
  const afterTaxRounded = roundTo(kdAfter, 4);
  const taxShield = roundTo(preTaxRounded - afterTaxRounded, 4);

  return {
    cost_of_equity_pct: roundTo(ke, 4),
    pre_tax_cost_of_debt_pct: preTaxRounded,
    after_tax_cost_of_debt_pct: afterTaxRounded,
    equity_weight_pct: roundTo(we * 100, 2),
    debt_weight_pct: roundTo(wd * 100, 2),
    wacc_pct: roundTo(wacc, 4),
    tax_shield_benefit_pct: Math.max(0, taxShield),
  };
}

export function formatCurrency(value: number, symbol = "$", digits = 0): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return value < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatPercent(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}
