import Foundation

/// Pure Swift implementations of all 8 named `ValuationCalculator` presets matching
/// `web/src/lib/finance/calculators.ts` and `ragbot/ai/offline_models.py` to `< 1e-9` tolerance.
///
/// Conventions:
/// - Percent inputs are whole numbers (e.g. `4.0` means `4%`).
/// - Percent outputs are returned as whole numbers.
/// - Any non-finite result (`NaN`, `Infinity`, division by zero, `wacc <= g`) returns `nil`.
public enum FinanceCalculators: Sendable {
    public typealias CalculatorInputs = [String: Double]
    public typealias FormulaResults = [String: Double?]

    private static let irrLowerBound: Double = -0.99
    private static let irrUpperBound: Double = 10.0

    @inline(__always)
    private static func finiteOrNil(_ value: Double) -> Double? {
        value.isFinite ? value : nil
    }

    @inline(__always)
    private static func required(_ inputs: CalculatorInputs, _ key: String) -> Double {
        inputs[key] ?? .nan
    }

    // MARK: - 1. WACC

    /// Cost of equity, after-tax cost of debt, and weighted average cost of capital.
    public static func evaluateWacc(_ inputs: CalculatorInputs) -> FormulaResults {
        let riskFreeRate = required(inputs, "riskFreeRate")
        let beta = required(inputs, "beta")
        let equityRiskPremium = required(inputs, "equityRiskPremium")
        let preTaxCostOfDebt = required(inputs, "preTaxCostOfDebt")
        let taxRate = required(inputs, "taxRate")
        let debtRatio = required(inputs, "debtRatio")

        let ke = riskFreeRate + beta * equityRiskPremium
        let kdAfterTax = preTaxCostOfDebt * (1.0 - taxRate / 100.0)
        let debtWeight = debtRatio / 100.0
        let wacc = (1.0 - debtWeight) * ke + debtWeight * kdAfterTax

        return [
            "costOfEquity": finiteOrNil(ke),
            "afterTaxCostOfDebt": finiteOrNil(kdAfterTax),
            "wacc": finiteOrNil(wacc),
        ]
    }

    // MARK: - 2. CAPM Beta (Hamada)

    /// Relevered beta `bL = bU * (1 + (1 - t) * D/E)` and CAPM cost of equity.
    public static func evaluateCapmBeta(_ inputs: CalculatorInputs) -> FormulaResults {
        let riskFreeRate = required(inputs, "riskFreeRate")
        let unleveredBeta = required(inputs, "unleveredBeta")
        let debtToEquityPct = required(inputs, "debtToEquity")
        let taxRate = required(inputs, "taxRate")
        let equityRiskPremium = required(inputs, "equityRiskPremium")

        let debtToEquity = debtToEquityPct / 100.0
        let leveredBeta = unleveredBeta * (1.0 + (1.0 - taxRate / 100.0) * debtToEquity)
        let capmCostOfEquity = riskFreeRate + leveredBeta * equityRiskPremium

        return [
            "leveredBeta": finiteOrNil(leveredBeta),
            "capmCostOfEquity": finiteOrNil(capmCostOfEquity),
        ]
    }

    // MARK: - 3. DCF Terminal Value (Gordon Growth)

    /// Gordon growth terminal value and its present value (`wacc > terminalGrowth` required).
    public static func evaluateDcfTerminalValue(_ inputs: CalculatorInputs) -> FormulaResults {
        let finalYearFcf = required(inputs, "finalYearFcf")
        let terminalGrowth = required(inputs, "terminalGrowth")
        let waccPct = required(inputs, "wacc")
        let yearsToTerminal = required(inputs, "yearsToTerminal")

        let growth = terminalGrowth / 100.0
        let wacc = waccPct / 100.0

        guard wacc > growth else {
            return [
                "terminalValue": nil,
                "pvTerminalValue": nil,
            ]
        }

        let terminalValue = (finalYearFcf * (1.0 + growth)) / (wacc - growth)
        let pvTerminalValue = terminalValue / pow(1.0 + wacc, yearsToTerminal)

        return [
            "terminalValue": finiteOrNil(terminalValue),
            "pvTerminalValue": finiteOrNil(pvTerminalValue),
        ]
    }

    // MARK: - 4. NPV & IRR

    /// Present value of 1 per year for `years` at decimal `rate` (`rate == 0` gives `years`).
    public static func annuityFactor(rate: Double, years: Double) -> Double {
        if abs(rate) < 1e-12 {
            return years
        }
        return (1.0 - pow(1.0 + rate, -years)) / rate
    }

    public static func npvAtRate(
        initialInvestment: Double,
        annualCashFlow: Double,
        projectLife: Double,
        rate: Double
    ) -> Double {
        -initialInvestment + annualCashFlow * annuityFactor(rate: rate, years: projectLife)
    }

    /// IRR as a whole percent found by 200-step bisection on `[-0.99, 10.0]` decimal rates.
    public static func irrPercent(
        initialInvestment: Double,
        annualCashFlow: Double,
        projectLife: Double
    ) -> Double? {
        if !initialInvestment.isFinite || !annualCashFlow.isFinite || !projectLife.isFinite {
            return nil
        }
        if (initialInvestment == 0.0 && annualCashFlow == 0.0) || projectLife == 0.0 {
            return nil
        }

        func npvOf(_ rate: Double) -> Double {
            npvAtRate(
                initialInvestment: initialInvestment,
                annualCashFlow: annualCashFlow,
                projectLife: projectLife,
                rate: rate
            )
        }

        var lo = irrLowerBound
        var hi = irrUpperBound
        var fLo = npvOf(lo)
        var fHi = npvOf(hi)

        guard fLo.isFinite, fHi.isFinite else { return nil }
        if fLo == 0.0 { return lo * 100.0 }
        if fHi == 0.0 { return hi * 100.0 }
        if fLo * fHi > 0.0 { return nil }

        var step = 0
        while step < 200 && (hi - lo) > 1e-12 {
            let mid = (lo + hi) / 2.0
            let fMid = npvOf(mid)
            guard fMid.isFinite else { return nil }
            if fMid == 0.0 {
                return mid * 100.0
            }
            if fMid * fLo > 0.0 {
                lo = mid
                fLo = fMid
            } else {
                hi = mid
                fHi = fMid
            }
            step += 1
        }
        return ((lo + hi) / 2.0) * 100.0
    }

    public static func evaluateNpvIrr(_ inputs: CalculatorInputs) -> FormulaResults {
        let initialInvestment = required(inputs, "initialInvestment")
        let annualCashFlow = required(inputs, "annualCashFlow")
        let projectLife = required(inputs, "projectLife")
        let discountRate = required(inputs, "discountRate")

        let rate = discountRate / 100.0
        let npv = npvAtRate(
            initialInvestment: initialInvestment,
            annualCashFlow: annualCashFlow,
            projectLife: projectLife,
            rate: rate
        )
        let irr = irrPercent(
            initialInvestment: initialInvestment,
            annualCashFlow: annualCashFlow,
            projectLife: projectLife
        )

        return [
            "npv": finiteOrNil(npv),
            "irr": irr.flatMap(finiteOrNil),
        ]
    }

    // MARK: - 5. Debt Tax Shield Trade-Off (Modigliani-Miller with Taxes)

    /// `VL = Vu + t * D`, annual interest tax shield `t * kd * D`, and `D / VL` in percent.
    public static func evaluateDebtTradeoff(_ inputs: CalculatorInputs) -> FormulaResults {
        let unleveredFirmValue = required(inputs, "unleveredFirmValue")
        let debtAmount = required(inputs, "debtAmount")
        let taxRatePct = required(inputs, "taxRate")
        let costOfDebtPct = required(inputs, "costOfDebt")

        let taxRate = taxRatePct / 100.0
        let costOfDebt = costOfDebtPct / 100.0
        let annualTaxShield = taxRate * costOfDebt * debtAmount
        let leveredFirmValue = unleveredFirmValue + taxRate * debtAmount
        let debtToValue: Double? = leveredFirmValue == 0.0
            ? nil
            : finiteOrNil((debtAmount / leveredFirmValue) * 100.0)

        return [
            "annualTaxShield": finiteOrNil(annualTaxShield),
            "leveredFirmValue": finiteOrNil(leveredFirmValue),
            "debtToValue": debtToValue,
        ]
    }

    // MARK: - 6. Time Value of Money (PV, FV, Annuity, Growing Perpetuity)

    public static func evaluateTvmPvFv(_ inputs: CalculatorInputs) -> FormulaResults {
        let cashFlow = required(inputs, "cashFlow")
        let discountRate = required(inputs, "discountRate")
        let years = required(inputs, "years")
        let growthRate = required(inputs, "growthRate")

        let rate = discountRate / 100.0
        let growth = growthRate / 100.0
        let compound = pow(1.0 + rate, years)

        let presentValue = finiteOrNil(cashFlow / compound)
        let futureValue = finiteOrNil(cashFlow * compound)
        let annuityPv = finiteOrNil(cashFlow * annuityFactor(rate: rate, years: years))
        let perpetuityPv: Double? = rate > growth ? finiteOrNil(cashFlow / (rate - growth)) : nil

        return [
            "presentValue": presentValue,
            "futureValue": futureValue,
            "annuityPv": annuityPv,
            "perpetuityPv": perpetuityPv,
        ]
    }

    // MARK: - 7. Bond Valuation

    /// `P = C * annuityFactor(y, n) + F / (1 + y)^n`, `C = couponRate * F / 100`.
    public static func evaluateBondValuation(_ inputs: CalculatorInputs) -> FormulaResults {
        let faceValue = required(inputs, "faceValue")
        let couponRate = required(inputs, "couponRate")
        let yieldToMaturity = required(inputs, "yieldToMaturity")
        let yearsToMaturity = required(inputs, "yearsToMaturity")

        let coupon = (faceValue * couponRate) / 100.0
        let rate = yieldToMaturity / 100.0
        let price = coupon * annuityFactor(rate: rate, years: yearsToMaturity)
            + faceValue / pow(1.0 + rate, yearsToMaturity)
        let currentYield: Double? = price > 0.0 ? finiteOrNil((coupon / price) * 100.0) : nil

        return [
            "annualCoupon": finiteOrNil(coupon),
            "bondPrice": finiteOrNil(price),
            "currentYield": currentYield,
        ]
    }

    // MARK: - 8. FCFF & Fundamental Growth

    /// `NOPAT = EBIT * (1 - t)`, `reinvestment = NOPAT * r`, `FCFF = NOPAT - reinvestment`, `g = r * ROC`.
    public static func evaluateFcffReinvestment(_ inputs: CalculatorInputs) -> FormulaResults {
        let ebit = required(inputs, "ebit")
        let taxRate = required(inputs, "taxRate")
        let reinvestmentRate = required(inputs, "reinvestmentRate")
        let returnOnCapital = required(inputs, "returnOnCapital")

        let nopat = ebit * (1.0 - taxRate / 100.0)
        let reinvestment = (nopat * reinvestmentRate) / 100.0
        let fcff = nopat - reinvestment
        let expectedGrowth = (reinvestmentRate / 100.0) * returnOnCapital

        return [
            "nopat": finiteOrNil(nopat),
            "reinvestment": finiteOrNil(reinvestment),
            "fcff": finiteOrNil(fcff),
            "expectedGrowth": finiteOrNil(expectedGrowth),
        ]
    }

    // MARK: - Custom Grammar

    /// Custom grammar: `sum:a,b` | `product:a,b` | `ratio:a,b` (`a/b`) | `difference:a,b` (`a-b`).
    public static func evaluateCustomFormula(
        _ formulaKey: String,
        inputs: CalculatorInputs
    ) -> Double? {
        guard let separator = formulaKey.firstIndex(of: ":") else {
            return nil
        }
        let operation = formulaKey[..<separator].trimmingCharacters(in: .whitespacesAndNewlines)
        let rawKeys = formulaKey[formulaKey.index(after: separator)...]
            .split(separator: ",", omittingEmptySubsequences: false)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }

        guard !rawKeys.isEmpty, !rawKeys.contains("") else {
            return nil
        }

        var values: [Double] = []
        values.reserveCapacity(rawKeys.count)
        for key in rawKeys {
            guard let value = inputs[key], value.isFinite else {
                return nil
            }
            values.append(value)
        }

        switch operation {
        case "sum":
            return finiteOrNil(values.reduce(0.0, +))
        case "product":
            return finiteOrNil(values.reduce(1.0, *))
        case "ratio":
            guard values.count == 2, values[1] != 0.0 else { return nil }
            return finiteOrNil(values[0] / values[1])
        case "difference":
            guard values.count == 2 else { return nil }
            return finiteOrNil(values[0] - values[1])
        default:
            return nil
        }
    }

    // MARK: - Preset Dispatch & Metadata

    public static func evaluatePreset(
        _ preset: CalculatorPreset,
        inputs: CalculatorInputs
    ) -> FormulaResults {
        switch preset {
        case .wacc:
            return evaluateWacc(inputs)
        case .capmBeta:
            return evaluateCapmBeta(inputs)
        case .dcfTV:
            return evaluateDcfTerminalValue(inputs)
        case .npvIRR:
            return evaluateNpvIrr(inputs)
        case .debtTradeoff:
            return evaluateDebtTradeoff(inputs)
        case .tvmPvFv:
            return evaluateTvmPvFv(inputs)
        case .bondValuation:
            return evaluateBondValuation(inputs)
        case .fcffReinvestment:
            return evaluateFcffReinvestment(inputs)
        case .custom:
            return [:]
        }
    }

    public static func evaluateOutput(
        preset: CalculatorPreset,
        formulaKey: String,
        inputs: CalculatorInputs
    ) -> Double? {
        if preset == .custom {
            return evaluateCustomFormula(formulaKey, inputs: inputs)
        }
        let results = evaluatePreset(preset, inputs: inputs)
        guard let matched = results[formulaKey] else {
            return nil
        }
        return matched
    }

    /// Canonical input keys expected by each preset (matches `CALCULATOR_PRESETS` in `schemas.ts`).
    public static func inputKeys(for preset: CalculatorPreset) -> [String] {
        switch preset {
        case .wacc:
            return ["riskFreeRate", "beta", "equityRiskPremium", "preTaxCostOfDebt", "taxRate", "debtRatio"]
        case .capmBeta:
            return ["riskFreeRate", "unleveredBeta", "debtToEquity", "taxRate", "equityRiskPremium"]
        case .dcfTV:
            return ["finalYearFcf", "terminalGrowth", "wacc", "yearsToTerminal"]
        case .npvIRR:
            return ["initialInvestment", "annualCashFlow", "projectLife", "discountRate"]
        case .debtTradeoff:
            return ["unleveredFirmValue", "debtAmount", "taxRate", "costOfDebt"]
        case .tvmPvFv:
            return ["cashFlow", "discountRate", "years", "growthRate"]
        case .bondValuation:
            return ["faceValue", "couponRate", "yieldToMaturity", "yearsToMaturity"]
        case .fcffReinvestment:
            return ["ebit", "taxRate", "reinvestmentRate", "returnOnCapital"]
        case .custom:
            return []
        }
    }

    /// Canonical output formula keys returned by each preset (matches `CALCULATOR_PRESETS` in `schemas.ts`).
    public static func formulaKeys(for preset: CalculatorPreset) -> [String] {
        switch preset {
        case .wacc:
            return ["costOfEquity", "afterTaxCostOfDebt", "wacc"]
        case .capmBeta:
            return ["leveredBeta", "capmCostOfEquity"]
        case .dcfTV:
            return ["terminalValue", "pvTerminalValue"]
        case .npvIRR:
            return ["npv", "irr"]
        case .debtTradeoff:
            return ["annualTaxShield", "leveredFirmValue", "debtToValue"]
        case .tvmPvFv:
            return ["presentValue", "futureValue", "annuityPv", "perpetuityPv"]
        case .bondValuation:
            return ["annualCoupon", "bondPrice", "currentYield"]
        case .fcffReinvestment:
            return ["nopat", "reinvestment", "fcff", "expectedGrowth"]
        case .custom:
            return []
        }
    }

    /// Default textbook inputs for offline native Quick Calculator screens & Siri AppIntents.
    public static func defaultInputs(for preset: CalculatorPreset) -> CalculatorInputs {
        switch preset {
        case .wacc:
            return [
                "riskFreeRate": 4.0,
                "beta": 1.2,
                "equityRiskPremium": 5.0,
                "preTaxCostOfDebt": 6.0,
                "taxRate": 25.0,
                "debtRatio": 30.0,
            ]
        case .capmBeta:
            return [
                "riskFreeRate": 4.0,
                "unleveredBeta": 0.9,
                "debtToEquity": 40.0,
                "taxRate": 25.0,
                "equityRiskPremium": 5.0,
            ]
        case .dcfTV:
            return [
                "finalYearFcf": 100.0,
                "terminalGrowth": 2.5,
                "wacc": 8.0,
                "yearsToTerminal": 5.0,
            ]
        case .npvIRR:
            return [
                "initialInvestment": 1000.0,
                "annualCashFlow": 300.0,
                "projectLife": 5.0,
                "discountRate": 10.0,
            ]
        case .debtTradeoff:
            return [
                "unleveredFirmValue": 1000.0,
                "debtAmount": 400.0,
                "taxRate": 25.0,
                "costOfDebt": 6.0,
            ]
        case .tvmPvFv:
            return [
                "cashFlow": 100.0,
                "discountRate": 8.0,
                "years": 10.0,
                "growthRate": 2.0,
            ]
        case .bondValuation:
            return [
                "faceValue": 1000.0,
                "couponRate": 5.0,
                "yieldToMaturity": 6.0,
                "yearsToMaturity": 10.0,
            ]
        case .fcffReinvestment:
            return [
                "ebit": 200.0,
                "taxRate": 25.0,
                "reinvestmentRate": 40.0,
                "returnOnCapital": 12.0,
            ]
        case .custom:
            return [:]
        }
    }
}
