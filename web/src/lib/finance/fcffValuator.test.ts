import { describe, expect, it } from "vitest";
import {
  COUNTRY_BENCHMARKS,
  findCountryBenchmark,
  findIndustryBenchmark,
  INDUSTRY_BENCHMARKS,
  lookupSyntheticRating,
  MATURE_MARKET_ERP,
} from "./damodaranData";
import {
  ALMARAI_BASELINE_INPUTS,
  buildValuationCsv,
  computeGuidedWacc,
  computeSensitivityGrid,
  evaluateFcffModel,
  normalCdf,
  VALUATOR_PRESETS,
  valueEmployeeOptions,
  type FcffInputs,
} from "./fcffValuator";

describe("damodaranData 2026 benchmarks", () => {
  it("loads 192 countries, 94 industries, and Jan 2026 mature market ERP", () => {
    expect(MATURE_MARKET_ERP).toBeCloseTo(0.0423, 6);
    expect(COUNTRY_BENCHMARKS.length).toBe(192);
    expect(INDUSTRY_BENCHMARKS.length).toBe(94);
    expect(findCountryBenchmark("Saudi Arabia")).toMatchObject({
      moodysRating: "Aa3",
      defaultSpread: 0.0051,
      erp: 0.0501,
    });
    expect(findIndustryBenchmark("Food Processing").global.salesToCapital).toBeCloseTo(1.708538, 5);
    // Graceful fallbacks for unknown labels
    expect(findCountryBenchmark("Atlantis").name).toBe("United States");
    expect(findIndustryBenchmark("Warp Drives").name).toBe("Food Processing");
  });

  it("maps interest coverage ratios to large and small synthetic rating brackets", () => {
    expect(lookupSyntheticRating(10, "large").rating).toBe("Aaa/AAA");
    expect(lookupSyntheticRating(6.2, "large").rating).toBe("A1/A+");
    expect(lookupSyntheticRating(-2, "large").rating).toBe("D2/D");
    expect(lookupSyntheticRating(6.2, "small").rating).toBe("A2/A");
    expect(lookupSyntheticRating(999999, "small").rating).toBe("Aaa/AAA");
  });
});

describe("fcffValuator exact parity with fcffsimpleginzu.xlsx (Almarai Jan 2026)", () => {
  it("reproduces all cached Almarai DCF outputs to high precision", () => {
    const out = evaluateFcffModel(ALMARAI_BASELINE_INPUTS);

    expect(out.terminalSpreadValid).toBe(true);
    expect(out.baseInvestedCapital).toBeCloseTo(36730.8, 3);
    expect(out.baseEbitAfterTax).toBeCloseTo(2525.2425, 4);
    expect(out.baseRoic).toBeCloseTo(0.06875, 5);

    // Year 1 parity
    const y1 = out.projections[0];
    expect(y1.revenues).toBeCloseTo(22853.67, 2);
    expect(y1.ebit).toBeCloseTo(3213.945, 3);
    expect(y1.ebitAfterTax).toBeCloseTo(2651.504625, 4);
    expect(y1.reinvestment).toBeCloseTo(668.807905, 4);
    expect(y1.fcff).toBeCloseTo(1982.69672, 4);
    expect(y1.cumDiscountFactor).toBeCloseTo(0.934099157, 6);
    expect(y1.pvFcff).toBeCloseTo(1852.035336, 4);

    // Year 10 parity
    const y10 = out.projections[9];
    expect(y10.revenues).toBeCloseTo(35030.025185, 3);
    expect(y10.ebit).toBeCloseTo(4926.323619, 3);
    expect(y10.taxRate).toBeCloseTo(0.25, 6);
    expect(y10.ebitAfterTax).toBeCloseTo(3694.742714, 3);
    expect(y10.reinvestment).toBeCloseTo(939.034111, 3);
    expect(y10.fcff).toBeCloseTo(2755.708603, 3);
    expect(y10.costOfCapital).toBeCloseTo(0.0881, 6);
    expect(y10.cumDiscountFactor).toBeCloseTo(0.481613332, 6);
    expect(y10.pvFcff).toBeCloseTo(1327.186003, 3);
    expect(y10.investedCapital).toBeCloseTo(44796.604209, 2);
    expect(y10.roic).toBeCloseTo(0.08424413, 6);

    // Terminal steady-state parity
    expect(out.terminalYear.revenues).toBeCloseTo(36634.400338, 2);
    expect(out.terminalYear.ebit).toBeCloseTo(5151.94924, 2);
    expect(out.terminalYear.ebitAfterTax).toBeCloseTo(3863.96193, 2);
    expect(out.terminalYear.roic).toBeCloseTo(0.0881, 6);
    expect(out.terminalYear.reinvestment).toBeCloseTo(2008.733898, 2);
    expect(out.terminalYear.fcff).toBeCloseTo(1855.228032, 2);

    // Equity bridge & value per share parity
    expect(out.terminalValue).toBeCloseTo(43858.818732, 2);
    expect(out.pvTerminalValue).toBeCloseTo(21122.991836, 2);
    expect(out.pvTenYearFcff).toBeCloseTo(16394.538929, 2);
    expect(out.sumOfPv).toBeCloseTo(37517.530765, 2);
    expect(out.valueOfOperatingAssets).toBeCloseTo(37517.530765, 2);
    expect(out.valueOfEquity).toBeCloseTo(31015.530765, 2);
    expect(out.valueOfCommonEquity).toBeCloseTo(31015.530765, 2);
    expect(out.estimatedValuePerShare).toBeCloseTo(7.18784027, 4);
    expect(out.priceAsPctOfValue).toBeCloseTo(10.05587, 3);
    expect(out.verdict).toBe("overvalued");

    // Diagnostics parity
    expect(out.diagnostics.pvTenYearEbitAfterTax).toBeCloseTo(21877.646769, 2);
    expect(out.diagnostics.pvTenYearReinvestment).toBeCloseTo(5483.107839, 2);
    expect(out.diagnostics.reinvestmentDragPct).toBeCloseTo(0.250626, 4);
    expect(out.diagnostics.marginalRoic1To10).toBeCloseTo(0.144995, 4);
    expect(out.diagnostics.compoundedWacc10Yr).toBeCloseTo(0.075797, 4);
    expect(out.diagnostics.flags.some((f) => f.severity === "caution")).toBe(true);
  });

  it("matches Damodaran's dilution-adjusted Black-Scholes Option value sheet (550.763)", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(Infinity)).toBe(1);
    expect(normalCdf(-Infinity)).toBe(0);

    const opt = valueEmployeeOptions({
      stockPrice: 72.28,
      strikePrice: 1.29,
      maturityYears: 7,
      volatility: 0.45,
      dividendYield: 0,
      riskFreeRate: 0.0458,
      optionsCount: 7.72,
      sharesOutstanding: 4315,
    });
    expect(opt.adjustedStockPrice).toBeCloseTo(72.278326, 4);
    expect(opt.valuePerOption).toBeCloseTo(71.342421, 3);
    expect(opt.totalOptionValue).toBeCloseTo(550.763488, 2);

    // Edge cases: zero options, zero strike, zero maturity
    expect(
      valueEmployeeOptions({
        stockPrice: 50,
        strikePrice: 20,
        maturityYears: 5,
        volatility: 0.3,
        dividendYield: 0,
        riskFreeRate: 0.04,
        optionsCount: 0,
        sharesOutstanding: 100,
      }).totalOptionValue,
    ).toBe(0);
    expect(
      valueEmployeeOptions({
        stockPrice: 50,
        strikePrice: 0,
        maturityYears: 5,
        volatility: 0.3,
        dividendYield: 0.02,
        riskFreeRate: 0.04,
        optionsCount: 2,
        sharesOutstanding: 100,
      }).valuePerOption,
    ).toBeCloseTo(50 * Math.exp(-0.1), 4);
    expect(
      valueEmployeeOptions({
        stockPrice: 50,
        strikePrice: 30,
        maturityYears: 0,
        volatility: 0.3,
        dividendYield: 0,
        riskFreeRate: 0.04,
        optionsCount: 2,
        sharesOutstanding: 100,
      }).totalOptionValue,
    ).toBeCloseTo(40, 6);
  });

  it("computes Guided WACC across synthetic, bond rating, and direct debt modes", () => {
    const country = findCountryBenchmark("Saudi Arabia");
    const industry = findIndustryBenchmark("Food Processing");

    const synth = computeGuidedWacc(ALMARAI_BASELINE_INPUTS, country, industry);
    expect(synth.resolvedRating).toBe("A1/A+");
    expect(synth.interestCoverage).toBeCloseTo(3060.9 / 493.4, 4);
    expect(synth.wacc).toBeGreaterThan(0.05);
    expect(synth.wacc).toBeLessThan(0.11);

    const ratingMode = computeGuidedWacc(
      {
        ...ALMARAI_BASELINE_INPUTS,
        benchmarkRegion: "us",
        guidedWacc: {
          ...ALMARAI_BASELINE_INPUTS.guidedWacc,
          debtPricingMode: "rating",
          bondRating: "Baa2/BBB",
          useCustomBeta: true,
          customUnleveredBeta: 0.8,
        },
      },
      country,
      industry,
    );
    expect(ratingMode.unleveredBeta).toBe(0.8);
    expect(ratingMode.resolvedRating).toBe("Baa2/BBB");
    expect(ratingMode.preTaxCostOfDebt).toBeCloseTo(0.0458 + 0.011113 + 0.0051, 5);

    const directDebt = computeGuidedWacc(
      {
        ...ALMARAI_BASELINE_INPUTS,
        bookDebt: 0,
        guidedWacc: {
          ...ALMARAI_BASELINE_INPUTS.guidedWacc,
          debtPricingMode: "direct",
          directPreTaxCostOfDebt: 0.06,
        },
      },
      country,
      industry,
    );
    expect(directDebt.marketValueDebt).toBe(0);
    expect(directDebt.equityWeight).toBe(1);
    expect(directDebt.wacc).toBeCloseTo(directDebt.costOfEquity, 6);

    // Zero maturity falls back to book debt
    const zeroMat = computeGuidedWacc(
      {
        ...ALMARAI_BASELINE_INPUTS,
        interestExpense: 0,
        guidedWacc: {
          ...ALMARAI_BASELINE_INPUTS.guidedWacc,
          debtMaturityYears: 0,
        },
      },
      country,
      industry,
    );
    expect(zeroMat.marketValueDebt).toBe(ALMARAI_BASELINE_INPUTS.bookDebt);
  });

  it("handles NOL carryforward, negative EBIT, failure probability, reinvestment lags, and wacc <= g guard", () => {
    // 1. Negative EBIT accumulating NOL and shielding future profits
    const turnaround: FcffInputs = {
      ...ALMARAI_BASELINE_INPUTS,
      waccMode: "guided",
      nextYearMargin: -0.1,
      targetMargin: 0.15,
      convergenceYear: 6,
      overrides: {
        ...ALMARAI_BASELINE_INPUTS.overrides,
        overrideNol: true,
        initialNol: 1000,
        keepEffectiveTaxRate: true,
        reinvestmentLag: 0,
        failureProbability: 0.2,
        distressProceedsTieTo: "fair",
        distressProceedsPct: 0.4,
        hasEmployeeOptions: true,
        optionsCount: 10,
        optionsStrikePrice: 5,
        optionsMaturityYears: 5,
        optionsVolatility: 0.4,
      },
    };
    const turnaroundOut = evaluateFcffModel(turnaround);
    expect(turnaroundOut.projections[0].ebit).toBeLessThan(0);
    expect(turnaroundOut.projections[0].ebitAfterTax).toBe(turnaroundOut.projections[0].ebit);
    expect(turnaroundOut.projections[0].nolRemaining).toBeGreaterThan(1000);
    expect(turnaroundOut.projections[9].taxRate).toBeCloseTo(turnaround.effectiveTaxRate, 6);
    expect(turnaroundOut.distressProceeds).toBeCloseTo(turnaroundOut.sumOfPv * 0.4, 3);
    expect(turnaroundOut.valueOfOperatingAssets).toBeCloseTo(
      turnaroundOut.sumOfPv * 0.8 + turnaroundOut.distressProceeds * 0.2,
      3,
    );
    expect(turnaroundOut.options.totalOptionValue).toBeGreaterThan(0);

    // 2. Reinvestment lags 2 & 3 + book distress + stable overrides
    const lag2Out = evaluateFcffModel({
      ...ALMARAI_BASELINE_INPUTS,
      currentStockPrice: 3, // makes it undervalued
      overrides: {
        ...ALMARAI_BASELINE_INPUTS.overrides,
        overrideTerminalWacc: true,
        terminalWacc: 0.08,
        overrideTerminalRoic: true,
        terminalRoic: 0.12,
        overrideTerminalGrowth: true,
        terminalGrowth: 0.03,
        overrideTerminalRiskFreeRate: true,
        terminalRiskFreeRate: 0.035,
        reinvestmentLag: 2,
        failureProbability: 0.1,
        distressProceedsTieTo: "book",
      },
    });
    expect(lag2Out.verdict).toBe("undervalued");
    expect(lag2Out.terminalRoic).toBe(0.12);

    const lag3Out = evaluateFcffModel({
      ...ALMARAI_BASELINE_INPUTS,
      overrides: { ...ALMARAI_BASELINE_INPUTS.overrides, reinvestmentLag: 3 },
    });
    const expectedY9Reinvestment =
      (lag3Out.terminalYear.revenues * lag3Out.terminalGrowth) /
      ALMARAI_BASELINE_INPUTS.salesToCapital6To10;
    expect(lag3Out.projections[8].reinvestment).toBeCloseTo(expectedY9Reinvestment, 4);
    expect(lag3Out.projections[8].reinvestment).toBeCloseTo(982.04, 1);
    expect(lag3Out.projections[9].reinvestment).toBeCloseTo(
      expectedY9Reinvestment * (1 + lag3Out.terminalGrowth),
      4,
    );

    // 3. Invalid terminal spread (terminalWacc <= terminalGrowth) + CSV omits invalid estimate
    const invalidOut = evaluateFcffModel({
      ...ALMARAI_BASELINE_INPUTS,
      overrides: {
        ...ALMARAI_BASELINE_INPUTS.overrides,
        overrideTerminalWacc: true,
        terminalWacc: 0.04,
        overrideTerminalGrowth: true,
        terminalGrowth: 0.05,
      },
    });
    expect(invalidOut.terminalSpreadValid).toBe(false);
    expect(invalidOut.terminalValue).toBe(0);
    expect(invalidOut.verdict).toBe("invalid");
    expect(invalidOut.diagnostics.flags.some((f) => f.severity === "danger")).toBe(true);
    const invalidCsv = buildValuationCsv(ALMARAI_BASELINE_INPUTS, invalidOut);
    expect(invalidCsv).toContain("Valuation Status,Invalid");
    expect(invalidCsv).toContain("Estimated Value / Share,N/A (Invalid)");

    // 4. Zero stock price yields no_price (not fair) + outside-IQR fallback avoids false alignment claim
    const noPriceOutsideIqr = evaluateFcffModel({
      ...ALMARAI_BASELINE_INPUTS,
      currentStockPrice: 0,
      cagr2To5: -0.05,
      targetMargin: 0.05,
    });
    expect(noPriceOutsideIqr.verdict).toBe("no_price");
    expect(noPriceOutsideIqr.diagnostics.flags[0].title).toBe("No valuation warnings triggered");
    expect(noPriceOutsideIqr.diagnostics.flags[0].detail).toContain("outside");

    // 5. Synthetic rating lower-bound thresholds (large 2.25 & small 4.0)
    expect(lookupSyntheticRating(2.2499, "large").rating).toBe("Ba2/BB");
    expect(lookupSyntheticRating(2.25, "large").rating).toBe("Ba1/BB+");
    expect(lookupSyntheticRating(3.9999, "small").rating).toBe("Ba1/BB+");
    expect(lookupSyntheticRating(4.0, "small").rating).toBe("Baa2/BBB");
    expect(lookupSyntheticRating(-999_999, "large").rating).toBe("D2/D");
  });

  it("evaluates all starter presets, sensitivity grids, and RFC 4180 CSV export cleanly", () => {
    for (const preset of VALUATOR_PRESETS) {
      const out = evaluateFcffModel(preset.inputs);
      expect(out.terminalSpreadValid).toBe(true);
      expect(Number.isFinite(out.estimatedValuePerShare)).toBe(true);
    }

    const base = evaluateFcffModel(ALMARAI_BASELINE_INPUTS);
    const waccMarginGrid = computeSensitivityGrid(ALMARAI_BASELINE_INPUTS, base, "wacc_margin");
    expect(waccMarginGrid.cells).toHaveLength(5);
    expect(waccMarginGrid.cells[2][2]).toBeCloseTo(base.estimatedValuePerShare, 4);

    // Low Guided WACC (< 2%) must preserve exact base value at center cell
    const blankPreset = VALUATOR_PRESETS.find((p) => p.id === "custom");
    expect(blankPreset).toBeDefined();
    const lowWaccInputs: FcffInputs = {
      ...blankPreset!.inputs,
      waccMode: "guided",
      bookDebt: 0,
      riskFreeRate: 0.005,
      guidedWacc: {
        ...blankPreset!.inputs.guidedWacc,
        useCustomBeta: true,
        customUnleveredBeta: 0.05,
      },
    };
    const lowWaccOut = evaluateFcffModel(lowWaccInputs);
    expect(lowWaccOut.initialWacc).toBeLessThan(0.02);
    const lowWaccGrid = computeSensitivityGrid(lowWaccInputs, lowWaccOut, "wacc_margin");
    expect(lowWaccGrid.rowValues[2]).toBeCloseTo(lowWaccOut.initialWacc, 6);
    expect(lowWaccGrid.cells[2][2]).toBeCloseTo(lowWaccOut.estimatedValuePerShare, 4);
    // Lower WACC + higher margin should yield higher value than higher WACC + lower margin
    expect(waccMarginGrid.cells[0][4]!).toBeGreaterThan(waccMarginGrid.cells[4][0]!);

    const growthMarginGrid = computeSensitivityGrid(ALMARAI_BASELINE_INPUTS, base, "growth_margin");
    expect(growthMarginGrid.cells[2][2]).toBeCloseTo(base.estimatedValuePerShare, 4);

    const csv = buildValuationCsv(ALMARAI_BASELINE_INPUTS, base);
    expect(csv).toContain("Company,Almarai,Country,Saudi Arabia,Industry,Food Processing");
    expect(csv).toContain("Estimated Value / Share,7.19");
    expect(csv).toContain("Terminal,4.58%");
  });
});
