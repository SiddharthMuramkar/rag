import Foundation
import Testing
@testable import DiversifiedShared

@Suite("FinanceParityTests")
struct FinanceParityTests {
    private struct PresetFixtureFile: Decodable {
        let cases: [PresetCase]
    }

    private struct PresetCase: Decodable {
        let preset: CalculatorPreset
        let inputs: [String: Double]
        let results: [String: Double?]
    }

    private static let tolerance: Double = 1e-9

    private func repoRootURL() -> URL {
        // .../ios/Packages/DiversifiedShared/Tests/DiversifiedSharedTests/FinanceParityTests.swift
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent() // DiversifiedSharedTests
            .deletingLastPathComponent() // Tests
            .deletingLastPathComponent() // DiversifiedShared
            .deletingLastPathComponent() // Packages
            .deletingLastPathComponent() // ios
            .deletingLastPathComponent() // repo root
    }

    private func loadFixture() throws -> PresetFixtureFile {
        let fixtureURL = repoRootURL()
            .appendingPathComponent("web/src/test/fixtures/preset-results.json")
        let data = try Data(contentsOf: fixtureURL)
        return try JSONDecoder().decode(PresetFixtureFile.self, from: data)
    }

    @Test("All 8 presets match preset-results.json within 1e-9 tolerance")
    func allEightPresetsMatchFixtureWithin1eMinus9Tolerance() throws {
        let fixture = try loadFixture()
        #expect(fixture.cases.count >= 27)

        let coveredPresets = Set(fixture.cases.map(\.preset))
        #expect(coveredPresets == Set(CalculatorPreset.namedPresets))
        #expect(CalculatorPreset.namedPresets.count == 8)

        for (index, item) in fixture.cases.enumerated() {
            let label = "\(item.preset.rawValue) #\(index)"
            #expect(
                Set(item.inputs.keys) == Set(FinanceCalculators.inputKeys(for: item.preset)),
                "Input keys mismatch for \(label)"
            )

            let actual = FinanceCalculators.evaluatePreset(item.preset, inputs: item.inputs)
            #expect(
                Set(actual.keys) == Set(FinanceCalculators.formulaKeys(for: item.preset)),
                "Formula keys mismatch for \(label)"
            )
            #expect(
                Set(actual.keys) == Set(item.results.keys),
                "Output key set mismatch for \(label)"
            )

            for (formulaKey, expectedOpt) in item.results {
                let actualOpt = actual[formulaKey] ?? nil
                if let expected = expectedOpt {
                    let actualValue = try #require(
                        actualOpt,
                        "Expected finite value \(expected) for \(label).\(formulaKey), got nil"
                    )
                    let absDiff = abs(actualValue - expected)
                    let relThreshold = max(Self.tolerance, Self.tolerance * abs(expected))
                    #expect(
                        absDiff <= Self.tolerance,
                        "Absolute parity drift for \(label).\(formulaKey): actual=\(actualValue) expected=\(expected) diff=\(absDiff)"
                    )
                    #expect(
                        absDiff <= relThreshold,
                        "Relative parity drift for \(label).\(formulaKey): actual=\(actualValue) expected=\(expected)"
                    )
                } else {
                    #expect(
                        actualOpt == nil,
                        "Expected nil for \(label).\(formulaKey), got \(String(describing: actualOpt))"
                    )
                }
            }
        }
    }

    @Test("evaluateOutput, custom grammar, non-finite guards, and default inputs")
    func evaluateOutputCustomGrammarAndEdgeCases() throws {
        let tvmInputs = FinanceCalculators.defaultInputs(for: .tvmPvFv)
        let pv = try #require(FinanceCalculators.evaluateOutput(preset: .tvmPvFv, formulaKey: "presentValue", inputs: tvmInputs))
        #expect(abs(pv - (100.0 / pow(1.08, 10.0))) <= Self.tolerance)
        #expect(FinanceCalculators.evaluateOutput(preset: .tvmPvFv, formulaKey: "wacc", inputs: tvmInputs) == nil)
        #expect(FinanceCalculators.evaluatePreset(.custom, inputs: tvmInputs).isEmpty)

        // Custom grammar parity.
        let customInputs: [String: Double] = ["a": 12.0, "b": 4.0, "z": 0.0]
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "sum:a,b", inputs: customInputs) == 16.0)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "product:a,b", inputs: customInputs) == 48.0)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "ratio:a,b", inputs: customInputs) == 3.0)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "difference:a,b", inputs: customInputs) == 8.0)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "ratio:a,z", inputs: customInputs) == nil)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "unknown:a,b", inputs: customInputs) == nil)
        #expect(FinanceCalculators.evaluateOutput(preset: .custom, formulaKey: "sum:a,missing", inputs: customInputs) == nil)

        // Non-finite inputs return nil, never NaN.
        var nanInputs = tvmInputs
        nanInputs["cashFlow"] = .nan
        let nanResults = FinanceCalculators.evaluateTvmPvFv(nanInputs)
        #expect(nanResults.values.allSatisfy { $0 == nil })

        // Indeterminate IRR cases return nil.
        #expect(FinanceCalculators.irrPercent(initialInvestment: 0, annualCashFlow: 0, projectLife: 5) == nil)
        #expect(FinanceCalculators.irrPercent(initialInvestment: 1000, annualCashFlow: 300, projectLife: 0) == nil)

        // Default inputs for all 8 named presets produce valid non-nil outputs.
        for preset in CalculatorPreset.namedPresets {
            let defaults = FinanceCalculators.defaultInputs(for: preset)
            let outputs = FinanceCalculators.evaluatePreset(preset, inputs: defaults)
            #expect(outputs.count == FinanceCalculators.formulaKeys(for: preset).count)
            for (key, value) in outputs {
                #expect(value != nil, "Default inputs for \(preset.rawValue).\(key) should produce finite value")
            }
        }
    }
}
