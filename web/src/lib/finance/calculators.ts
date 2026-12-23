// Two sums the valuation workbench does: the yearly return a business has to earn, and what its future cash is worth
// today. Rates are whole percents (4 means 4%). An answer that can't be worked out is null.

export type CalculatorInputs = Record<string, number>;
export type FormulaResults = Record<string, number | null>;

const finiteOrNull = (value: number): number | null => (Number.isFinite(value) ? value : null);

/** Cost of equity, cost of debt after tax, and the two mixed by how much of each the business uses (its WACC). */
export function evaluateWacc(i: CalculatorInputs): FormulaResults {
  const ke = i.riskFreeRate + i.beta * i.equityRiskPremium;
  const kdAfterTax = i.preTaxCostOfDebt * (1 - i.taxRate / 100);
  const debtWeight = i.debtRatio / 100;
  const wacc = (1 - debtWeight) * ke + debtWeight * kdAfterTax;
  return {
    costOfEquity: finiteOrNull(ke),
    afterTaxCostOfDebt: finiteOrNull(kdAfterTax),
    wacc: finiteOrNull(wacc),
  };
}

export type TimelinePeriodInput = {
  year: number;
  label: string;
  cashFlow: number;
  isTerminal?: boolean;
};

export type TimelineBar = {
  year: number;
  label: string;
  isTerminal: boolean;
  /** The cash flow of that year; for the terminal period, the terminal value (null when r <= g). */
  nominal: number | null;
  presentValue: number | null;
};

export type CashFlowTimeline = {
  bars: TimelineBar[];
  /** Present value of the operating cash flows: every period but the terminal one. */
  pvOfCashFlows: number | null;
  /** Present value of the terminal value: 0 without a terminal period, null when it is not computable. */
  pvOfTerminalValue: number | null;
  /** pvOfCashFlows + pvOfTerminalValue: what the cash flows are worth today. */
  totalPresentValue: number | null;
  /** totalPresentValue minus the initial outflow spent at year 0. */
  netPresentValue: number | null;
  /** The terminal value's share of totalPresentValue, in percent (null without a positive total). */
  terminalShare: number | null;
};

/**
 * Discount each period's cash flow at `discountRate`. Only the last period may be the terminal one: its
 * cashFlow is the final-year cash flow, grown at `terminalGrowth` into a Gordon terminal value
 * CF * (1 + g) / (r - g), which needs r > g. The initial outflow is spent at year 0.
 */
export function computeCashFlowTimeline(input: {
  discountRate: number;
  terminalGrowth: number;
  initialOutflow: number;
  periods: ReadonlyArray<TimelinePeriodInput>;
}): CashFlowTimeline {
  const rate = input.discountRate / 100;
  const growth = input.terminalGrowth / 100;
  const last = input.periods.length - 1;
  const bars: TimelineBar[] = [];
  let pvOfCashFlows: number | null = 0;
  let pvOfTerminalValue: number | null = 0;
  for (const [index, period] of input.periods.entries()) {
    const isTerminal = period.isTerminal === true && index === last;
    let nominal: number | null = finiteOrNull(period.cashFlow);
    if (isTerminal) {
      nominal =
        rate > growth
          ? finiteOrNull((period.cashFlow * (1 + growth)) / (rate - growth))
          : null;
    }
    const presentValue =
      nominal === null || !(rate > -1)
        ? null
        : finiteOrNull(nominal / Math.pow(1 + rate, period.year));
    if (isTerminal) {
      pvOfTerminalValue = presentValue;
    } else if (pvOfCashFlows !== null) {
      pvOfCashFlows = presentValue === null ? null : pvOfCashFlows + presentValue;
    }
    bars.push({ year: period.year, label: period.label, isTerminal, nominal, presentValue });
  }
  const total =
    pvOfCashFlows === null || pvOfTerminalValue === null
      ? null
      : finiteOrNull(pvOfCashFlows + pvOfTerminalValue);
  return {
    bars,
    pvOfCashFlows,
    pvOfTerminalValue,
    totalPresentValue: total,
    netPresentValue:
      total === null ? null : finiteOrNull(total - Math.abs(input.initialOutflow)),
    terminalShare:
      total !== null && total > 0 && pvOfTerminalValue !== null
        ? (pvOfTerminalValue / total) * 100
        : null,
  };
}
