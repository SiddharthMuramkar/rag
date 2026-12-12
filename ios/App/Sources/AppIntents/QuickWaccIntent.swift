import AppIntents
import DiversifiedShared
import Foundation

/// Offline Siri & Shortcuts intent calculating Cost of Capital (WACC) using
/// `DiversifiedShared.FinanceCalculators.evaluateWacc` with zero network access required.
public struct QuickWaccIntent: AppIntent {
    public static let title: LocalizedStringResource = "Calculate WACC"
    public static let description = IntentDescription(
        "Compute weighted average cost of capital (WACC), cost of equity, and after-tax cost of debt completely offline."
    )

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .background }
    #endif

    public static let openAppWhenRun: Bool = false

    @Parameter(title: "Risk-Free Rate (%)", default: 4.0)
    public var riskFreeRate: Double

    @Parameter(title: "Equity Beta", default: 1.2)
    public var beta: Double

    @Parameter(title: "Equity Risk Premium (%)", default: 5.0)
    public var equityRiskPremium: Double

    @Parameter(title: "Pre-Tax Cost of Debt (%)", default: 6.0)
    public var preTaxCostOfDebt: Double

    @Parameter(title: "Marginal Tax Rate (%)", default: 25.0)
    public var taxRate: Double

    @Parameter(title: "Debt Weight (%)", default: 30.0)
    public var debtRatio: Double

    public init() {}

    public static var parameterSummary: some ParameterSummary {
        Summary("Calculate WACC with beta \(\.$beta) and debt weight \(\.$debtRatio)%") {
            \.$riskFreeRate
            \.$equityRiskPremium
            \.$preTaxCostOfDebt
            \.$taxRate
        }
    }

    public func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<Double> {
        let inputs: FinanceCalculators.CalculatorInputs = [
            "riskFreeRate": riskFreeRate,
            "beta": beta,
            "equityRiskPremium": equityRiskPremium,
            "preTaxCostOfDebt": preTaxCostOfDebt,
            "taxRate": taxRate,
            "debtRatio": debtRatio,
        ]
        let results = FinanceCalculators.evaluateWacc(inputs)
        let wacc = (results["wacc"] ?? nil) ?? 0.0
        let costOfEquity = (results["costOfEquity"] ?? nil) ?? 0.0
        let afterTaxDebt = (results["afterTaxCostOfDebt"] ?? nil) ?? 0.0

        let roundedWacc = (wacc * 100.0).rounded() / 100.0
        let message = String(
            format: "WACC is %.2f%% (Cost of Equity %.2f%%, After-Tax Debt %.2f%%).",
            wacc,
            costOfEquity,
            afterTaxDebt
        )
        return .result(value: roundedWacc, dialog: IntentDialog(stringLiteral: message))
    }
}
