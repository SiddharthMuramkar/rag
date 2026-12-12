import DiversifiedShared
import SwiftUI

/// Full native airplane-mode studio (App Store Guideline 4.2):
/// 1. Cached mastery progress rings & study streak from `AppGroupStore`.
/// 2. Searchable bundled 7-course / 45-lesson Damodaran curriculum (`OfflineCurriculum.json`).
/// 3. Interactive 8-preset Quick Financial Calculator powered by `DiversifiedShared.FinanceCalculators`.
public struct OfflineStudioView: View {
    public enum StudioTab: String, CaseIterable, Identifiable {
        case curriculum = "Curriculum"
        case calculator = "Quick Calculator"

        public var id: String { rawValue }
    }

    @Environment(\.colorScheme) private var colorScheme

    public let isOnline: Bool
    public let onRetryOnline: () -> Void
    public let onOpenSettings: () -> Void

    @State private var selectedTab: StudioTab = .curriculum
    @State private var searchQuery: String = ""
    @State private var expandedCourseSlugs: Set<String> = ["accounting"]
    @State private var selectedLessonContext: LessonDetailContext?
    @State private var selectedPreset: CalculatorPreset = .wacc
    @State private var calculatorInputs: [String: Double] = FinanceCalculators.defaultInputs(for: .wacc)

    private let document: OfflineCurriculumDocument
    private let progressSnapshot: WidgetProgressSnapshot?
    private let streakCount: Int

    public init(
        isOnline: Bool,
        onRetryOnline: @escaping () -> Void,
        onOpenSettings: @escaping () -> Void,
        document: OfflineCurriculumDocument = OfflineCurriculumCatalog.shared.load(),
        appGroupStore: AppGroupStore = .shared
    ) {
        self.isOnline = isOnline
        self.onRetryOnline = onRetryOnline
        self.onOpenSettings = onOpenSettings
        self.document = document
        self.progressSnapshot = appGroupStore.loadWidgetSnapshot()
        self.streakCount = StudyStreakStore(store: appGroupStore).effectiveCurrentStreak()
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                offlineStatusBanner
                Picker("Offline Studio Section", selection: $selectedTab) {
                    ForEach(StudioTab.allCases) { tab in
                        Text(tab.rawValue)
                            .tag(tab)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .accessibilityIdentifier("diversified.offlineTabPicker")

                switch selectedTab {
                case .curriculum:
                    curriculumSection
                case .calculator:
                    calculatorSection
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Diversified Offline")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        onOpenSettings()
                    } label: {
                        Image(systemName: "person.crop.circle")
                            .font(.body.weight(.semibold))
                    }
                    .accessibilityLabel("Account and Settings")
                    .accessibilityIdentifier("diversified.offline.settingsButton")
                }

                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        HapticsEngine.shared.impact(style: .light)
                        onRetryOnline()
                    } label: {
                        Label(isOnline ? "Live Studio" : "Reconnect", systemImage: isOnline ? "sparkles" : "arrow.clockwise")
                            .font(.subheadline.weight(.semibold))
                    }
                    .accessibilityIdentifier("diversified.offline.retryOnlineButton")
                }
            }
            .sheet(item: $selectedLessonContext) { context in
                OfflineLessonDetailSheet(
                    course: context.course,
                    lesson: context.lesson,
                    onLaunchCalculator: { preset in
                        selectedLessonContext = nil
                        switchPreset(to: preset)
                        selectedTab = .calculator
                    }
                )
            }
        }
        .accessibilityIdentifier("diversified.offlineStudio")
    }

    // MARK: - Cached Mastery Progress Header

    private var offlineStatusBanner: some View {
        let mastered = progressSnapshot?.masteredLessons ?? 0
        let total = max(1, progressSnapshot?.totalLessons ?? max(1, document.totalLessons))
        let fraction = min(1.0, max(0.0, Double(mastered) / Double(total)))
        let accent = DiversifiedPalette.brandBlue(for: colorScheme)
        let green = DiversifiedPalette.masteryGreen(for: colorScheme)

        return HStack(spacing: 14) {
            ZStack {
                Circle()
                    .stroke(accent.opacity(0.18), lineWidth: 5)
                Circle()
                    .trim(from: 0, to: max(0.03, fraction))
                    .stroke(fraction >= 1.0 ? green : accent, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text("\(Int((fraction * 100).rounded()))%")
                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                    .monospacedDigit()
            }
            .frame(width: 44, height: 44)
            .accessibilityLabel("Mastery \(mastered) of \(total) lessons")

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Image(systemName: isOnline ? "bolt.horizontal.circle.fill" : "wifi.slash")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(isOnline ? green : DiversifiedPalette.amberAccent)
                    Text(isOnline ? "Offline Studio Preview" : "Offline Mode Active")
                        .font(.subheadline.weight(.semibold))
                }
                Text("\(mastered)/\(total) lessons mastered · \(document.courses.count) courses bundled")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer(minLength: 4)

            if streakCount > 0 {
                Label("\(streakCount)d", systemImage: "flame.fill")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(DiversifiedPalette.amberAccent)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(DiversifiedPalette.amberAccent.opacity(0.15), in: Capsule())
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .adaptiveGlass(in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }

    // MARK: - Curriculum Browser (7 Courses · 45 Lessons)

    private var filteredCourses: [OfflineCourseSnapshot] {
        let trimmed = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !trimmed.isEmpty else { return document.courses }
        return document.courses.compactMap { course in
            let courseMatches = course.title.lowercased().contains(trimmed)
                || course.tagline.lowercased().contains(trimmed)
                || course.code.lowercased().contains(trimmed)
            if courseMatches {
                return course
            }
            let matchingLessons = course.lessons.filter { lesson in
                lesson.title.lowercased().contains(trimmed)
                    || lesson.summary.lowercased().contains(trimmed)
                    || lesson.steps.contains { $0.title.lowercased().contains(trimmed) }
            }
            guard !matchingLessons.isEmpty else { return nil }
            return OfflineCourseSnapshot(
                slug: course.slug,
                code: course.code,
                title: course.title,
                shortTitle: course.shortTitle,
                trackId: course.trackId,
                tagline: course.tagline,
                outcome: course.outcome,
                level: course.level,
                estimatedHours: course.estimatedHours,
                lessons: matchingLessons
            )
        }
    }

    private var curriculumSection: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(.secondary)
                    TextField("Search 7 courses & 45 lessons", text: $searchQuery)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("diversified.offline.searchField")
                    if !searchQuery.isEmpty {
                        Button {
                            searchQuery = ""
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(.secondary)
                        }
                        .accessibilityLabel("Clear search")
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))

                ForEach(filteredCourses) { course in
                    courseCard(for: course)
                }

                if filteredCourses.isEmpty {
                    ContentUnavailableView(
                        "No Matching Lessons",
                        systemImage: "book.closed",
                        description: Text("Try searching for WACC, cash flows, CAPM, bonds, or life cycle.")
                    )
                    .padding(.top, 24)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 28)
        }
    }

    private func courseCard(for course: OfflineCourseSnapshot) -> some View {
        let isExpanded = expandedCourseSlugs.contains(course.slug) || !searchQuery.isEmpty
        let accent = DiversifiedPalette.brandBlue(for: colorScheme)

        return VStack(alignment: .leading, spacing: 10) {
            Button {
                HapticsEngine.shared.selection()
                if expandedCourseSlugs.contains(course.slug) {
                    expandedCourseSlugs.remove(course.slug)
                } else {
                    expandedCourseSlugs.insert(course.slug)
                }
            } label: {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(course.level.rawValue)
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(accent.opacity(0.14), in: Capsule())
                                .foregroundStyle(accent)
                            Text("\(course.lessons.count) lessons · \(course.estimatedHours)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text(course.title)
                            .font(.headline)
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                        Text(course.tagline)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.leading)
                            .lineLimit(2)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .padding(.top, 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("diversified.offline.course.\(course.slug)")

            if isExpanded {
                Divider()
                VStack(spacing: 8) {
                    ForEach(course.lessons) { lesson in
                        Button {
                            HapticsEngine.shared.selection()
                            selectedLessonContext = LessonDetailContext(course: course, lesson: lesson)
                        } label: {
                            HStack(spacing: 10) {
                                Text("\(lesson.order)")
                                    .font(.caption.weight(.bold).monospacedDigit())
                                    .frame(width: 24, height: 24)
                                    .background(accent.opacity(0.12), in: Circle())
                                    .foregroundStyle(accent)

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(lesson.title)
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(.primary)
                                        .multilineTextAlignment(.leading)
                                    Text("\(lesson.steps.count) steps · \(lesson.estimatedMinutes) min · \(lesson.level.rawValue)")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 4)
                                Image(systemName: "chevron.right")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(.tertiary)
                            }
                            .padding(.vertical, 6)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("diversified.offline.lesson.\(lesson.id)")
                    }
                }
            }
        }
        .padding(14)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    // MARK: - Interactive 8-Preset Quick Financial Calculator

    private var calculatorSection: some View {
        let descriptor = PresetDescriptor.descriptor(for: selectedPreset)
        let results = FinanceCalculators.evaluatePreset(selectedPreset, inputs: calculatorInputs)
        let accent = DiversifiedPalette.brandBlue(for: colorScheme)

        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Horizontal 8-preset selector pills
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(CalculatorPreset.namedPresets, id: \.self) { preset in
                            let info = PresetDescriptor.descriptor(for: preset)
                            let isSelected = preset == selectedPreset
                            Button {
                                HapticsEngine.shared.selection()
                                switchPreset(to: preset)
                            } label: {
                                Text(info.shortTitle)
                                    .font(.subheadline.weight(.semibold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 10)
                                    .background(
                                        isSelected ? accent : Color(.secondarySystemGroupedBackground),
                                        in: Capsule()
                                    )
                                    .foregroundStyle(isSelected ? Color.white : Color.primary)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("diversified.calculator.preset.\(preset.rawValue)")
                        }
                    }
                    .padding(.horizontal, 16)
                }

                // Live Outputs Card
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(descriptor.title)
                                .font(.headline)
                            Text(descriptor.subtitle)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button {
                            shareCurrentCalculation(descriptor: descriptor, results: results)
                        } label: {
                            Image(systemName: "square.and.arrow.up")
                                .font(.subheadline.weight(.semibold))
                                .frame(width: 38, height: 38)
                        }
                        .accessibilityLabel("Share Calculation")
                    }

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                        ForEach(descriptor.outputs) { output in
                            let rawValue = results[output.key] ?? nil
                            VStack(alignment: .leading, spacing: 4) {
                                Text(output.label)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                                Text(output.formatted(rawValue))
                                    .font(.title3.weight(.bold).monospacedDigit())
                                    .foregroundStyle(rawValue == nil ? .secondary : (output.isPrimary ? accent : .primary))
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.8)
                                    .accessibilityIdentifier("diversified.calculator.output.\(output.key)")
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                }
                .padding(14)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .padding(.horizontal, 16)

                // Interactive Input Controls
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        Text("Assumptions")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Button("Reset Defaults") {
                            HapticsEngine.shared.playPattern(.baselineSnap)
                            calculatorInputs = FinanceCalculators.defaultInputs(for: selectedPreset)
                        }
                        .font(.caption.weight(.semibold))
                        .accessibilityIdentifier("diversified.calculator.resetButton")
                    }

                    ForEach(descriptor.inputs) { input in
                        let defaultValue = FinanceCalculators.defaultInputs(for: selectedPreset)[input.key] ?? input.range.lowerBound
                        let currentValue = calculatorInputs[input.key] ?? defaultValue

                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(input.label)
                                    .font(.subheadline)
                                Spacer()
                                Text(input.formatted(currentValue))
                                    .font(.subheadline.weight(.semibold).monospacedDigit())
                                    .foregroundStyle(accent)
                            }
                            Slider(
                                value: Binding(
                                    get: { currentValue },
                                    set: { newValue in
                                        let snapped = (newValue / input.step).rounded() * input.step
                                        if abs(snapped - defaultValue) < input.step * 0.45 && abs(currentValue - defaultValue) >= input.step * 0.45 {
                                            HapticsEngine.shared.playPattern(.baselineSnap)
                                        }
                                        calculatorInputs[input.key] = snapped
                                    }
                                ),
                                in: input.range,
                                step: input.step
                            )
                            .tint(accent)
                        }
                    }
                }
                .padding(14)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .padding(.horizontal, 16)

                Text("Powered offline by DiversifiedShared financial models. For educational study only — not investment advice.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 24)
            }
            .padding(.top, 4)
        }
    }

    private func switchPreset(to preset: CalculatorPreset) {
        selectedPreset = preset
        calculatorInputs = FinanceCalculators.defaultInputs(for: preset)
    }

    private func shareCurrentCalculation(
        descriptor: PresetDescriptor,
        results: FinanceCalculators.FormulaResults
    ) {
        let lines = descriptor.outputs.map { output in
            "\(output.label): \(output.formatted(results[output.key] ?? nil))"
        }
        let summary = "Diversified — \(descriptor.title)\n" + lines.joined(separator: "\n")
        Task {
            _ = try? await ShareExportPresenter.shared.presentTextShare(
                ShareTextPayload(
                    title: descriptor.title,
                    text: summary,
                    url: "https://diversified.app/learn"
                )
            )
        }
    }
}

// MARK: - Lesson Detail Sheet

private struct LessonDetailContext: Identifiable {
    let course: OfflineCourseSnapshot
    let lesson: OfflineLessonSnapshot
    var id: String { lesson.id }
}

private struct OfflineLessonDetailSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme

    let course: OfflineCourseSnapshot
    let lesson: OfflineLessonSnapshot
    let onLaunchCalculator: (CalculatorPreset) -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("\(course.title) · Lesson \(lesson.order)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DiversifiedPalette.brandBlue(for: colorScheme))
                        Text(lesson.title)
                            .font(.title3.weight(.bold))
                        Text(lesson.summary)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }

                    ForEach(lesson.steps) { step in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("Step \(step.order) · \(step.title)")
                                    .font(.headline)
                                Spacer()
                                Text(DiversifiedWidgetLabels.shortLabel(widgetName: step.targetWidget, preset: step.calculatorPreset))
                                    .font(.caption2.weight(.semibold))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Color.accentColor.opacity(0.14), in: Capsule())
                            }

                            Text(step.learningObjective)
                                .font(.subheadline)

                            if let takeaway = step.keyTakeaway, !takeaway.isEmpty {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Key Takeaway")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    Text(takeaway)
                                        .font(.footnote)
                                }
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }

                            if let preset = step.calculatorPreset, preset != .custom {
                                Button {
                                    onLaunchCalculator(preset)
                                } label: {
                                    Label("Run \(DiversifiedWidgetLabels.shortLabel(widgetName: .valuationCalculator, preset: preset)) Offline", systemImage: "function")
                                        .font(.subheadline.weight(.semibold))
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.borderedProminent)
                                .controlSize(.regular)
                            }
                        }
                        .padding(14)
                        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 4) {
                        Label(lesson.assessment.title, systemImage: "checkmark.seal.fill")
                            .font(.subheadline.weight(.semibold))
                        Text("\(lesson.assessment.questionCount) questions · Pass at \(Int((lesson.assessment.passThreshold * 100).rounded()))% when online")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .padding(16)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Offline Study Guide")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}

// MARK: - 8-Preset Calculator Metadata

private enum OutputFormat {
    case percent
    case currency
    case decimal
    case multiple
}

private struct CalculatorInputField: Identifiable {
    let key: String
    let label: String
    let range: ClosedRange<Double>
    let step: Double
    let format: OutputFormat

    var id: String { key }

    func formatted(_ value: Double) -> String {
        switch format {
        case .percent:
            return String(format: "%.2f%%", value)
        case .currency:
            return String(format: "$%.0f", value)
        case .decimal:
            return String(format: "%.2f", value)
        case .multiple:
            return String(format: "%.1f yrs", value)
        }
    }
}

private struct CalculatorOutputField: Identifiable {
    let key: String
    let label: String
    let format: OutputFormat
    let isPrimary: Bool

    var id: String { key }

    func formatted(_ value: Double?) -> String {
        guard let value, value.isFinite else { return "Undefined" }
        switch format {
        case .percent:
            return String(format: "%.2f%%", value)
        case .currency:
            return String(format: "$%.2f", value)
        case .decimal:
            return String(format: "%.2f", value)
        case .multiple:
            return String(format: "%.2fx", value)
        }
    }
}

private struct PresetDescriptor {
    let title: String
    let shortTitle: String
    let subtitle: String
    let inputs: [CalculatorInputField]
    let outputs: [CalculatorOutputField]

    static func descriptor(for preset: CalculatorPreset) -> PresetDescriptor {
        switch preset {
        case .wacc:
            return PresetDescriptor(
                title: "Cost of Capital (WACC)",
                shortTitle: "WACC",
                subtitle: "Blended hurdle rate across equity and after-tax debt.",
                inputs: [
                    CalculatorInputField(key: "riskFreeRate", label: "Risk-Free Rate", range: 0...12, step: 0.25, format: .percent),
                    CalculatorInputField(key: "beta", label: "Equity Beta", range: 0.2...3.0, step: 0.05, format: .decimal),
                    CalculatorInputField(key: "equityRiskPremium", label: "Equity Risk Premium", range: 2...12, step: 0.25, format: .percent),
                    CalculatorInputField(key: "preTaxCostOfDebt", label: "Pre-Tax Cost of Debt", range: 1...18, step: 0.25, format: .percent),
                    CalculatorInputField(key: "taxRate", label: "Marginal Tax Rate", range: 0...50, step: 1, format: .percent),
                    CalculatorInputField(key: "debtRatio", label: "Debt Weight D/(D+E)", range: 0...90, step: 1, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "wacc", label: "WACC", format: .percent, isPrimary: true),
                    CalculatorOutputField(key: "costOfEquity", label: "Cost of Equity", format: .percent, isPrimary: false),
                    CalculatorOutputField(key: "afterTaxCostOfDebt", label: "After-Tax Debt", format: .percent, isPrimary: false),
                ]
            )

        case .capmBeta:
            return PresetDescriptor(
                title: "CAPM & Levered Beta",
                shortTitle: "CAPM Beta",
                subtitle: "Hamada relevering and required return on equity.",
                inputs: [
                    CalculatorInputField(key: "riskFreeRate", label: "Risk-Free Rate", range: 0...12, step: 0.25, format: .percent),
                    CalculatorInputField(key: "unleveredBeta", label: "Unlevered Beta", range: 0.2...2.5, step: 0.05, format: .decimal),
                    CalculatorInputField(key: "debtToEquity", label: "Debt-to-Equity (D/E)", range: 0...300, step: 5, format: .percent),
                    CalculatorInputField(key: "taxRate", label: "Marginal Tax Rate", range: 0...50, step: 1, format: .percent),
                    CalculatorInputField(key: "equityRiskPremium", label: "Equity Risk Premium", range: 2...12, step: 0.25, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "capmCostOfEquity", label: "Cost of Equity", format: .percent, isPrimary: true),
                    CalculatorOutputField(key: "leveredBeta", label: "Levered Beta", format: .decimal, isPrimary: false),
                ]
            )

        case .dcfTV:
            return PresetDescriptor(
                title: "DCF Terminal Value",
                shortTitle: "DCF Terminal",
                subtitle: "Gordon growth terminal value and present value.",
                inputs: [
                    CalculatorInputField(key: "finalYearFcf", label: "Final-Year FCF", range: 10...1000, step: 10, format: .currency),
                    CalculatorInputField(key: "terminalGrowth", label: "Terminal Growth (g)", range: 0...8, step: 0.25, format: .percent),
                    CalculatorInputField(key: "wacc", label: "Discount Rate (WACC)", range: 3...18, step: 0.25, format: .percent),
                    CalculatorInputField(key: "yearsToTerminal", label: "Projection Years", range: 1...15, step: 1, format: .multiple),
                ],
                outputs: [
                    CalculatorOutputField(key: "pvTerminalValue", label: "PV of Terminal", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "terminalValue", label: "Terminal Value", format: .currency, isPrimary: false),
                ]
            )

        case .npvIRR:
            return PresetDescriptor(
                title: "NPV & IRR",
                shortTitle: "NPV & IRR",
                subtitle: "Project value creation and internal rate of return.",
                inputs: [
                    CalculatorInputField(key: "initialInvestment", label: "Initial Investment", range: 100...5000, step: 50, format: .currency),
                    CalculatorInputField(key: "annualCashFlow", label: "Annual Cash Flow", range: 50...2000, step: 25, format: .currency),
                    CalculatorInputField(key: "projectLife", label: "Project Life", range: 1...20, step: 1, format: .multiple),
                    CalculatorInputField(key: "discountRate", label: "Hurdle Rate", range: 1...25, step: 0.5, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "npv", label: "Net Present Value", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "irr", label: "IRR", format: .percent, isPrimary: false),
                ]
            )

        case .debtTradeoff:
            return PresetDescriptor(
                title: "Debt Tax Shield",
                shortTitle: "Debt Shield",
                subtitle: "Modigliani-Miller levered firm value with taxes.",
                inputs: [
                    CalculatorInputField(key: "unleveredFirmValue", label: "Unlevered Value", range: 200...5000, step: 50, format: .currency),
                    CalculatorInputField(key: "debtAmount", label: "Debt Amount", range: 0...3000, step: 50, format: .currency),
                    CalculatorInputField(key: "taxRate", label: "Tax Rate", range: 0...50, step: 1, format: .percent),
                    CalculatorInputField(key: "costOfDebt", label: "Cost of Debt", range: 1...16, step: 0.25, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "leveredFirmValue", label: "Levered Value", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "annualTaxShield", label: "Annual Tax Shield", format: .currency, isPrimary: false),
                    CalculatorOutputField(key: "debtToValue", label: "Debt / Value", format: .percent, isPrimary: false),
                ]
            )

        case .tvmPvFv:
            return PresetDescriptor(
                title: "Time Value of Money",
                shortTitle: "TVM",
                subtitle: "Present value, compounding, annuity, and perpetuity.",
                inputs: [
                    CalculatorInputField(key: "cashFlow", label: "Cash Flow", range: 10...1000, step: 10, format: .currency),
                    CalculatorInputField(key: "discountRate", label: "Discount Rate", range: 1...20, step: 0.5, format: .percent),
                    CalculatorInputField(key: "years", label: "Years", range: 1...40, step: 1, format: .multiple),
                    CalculatorInputField(key: "growthRate", label: "Growth Rate", range: 0...10, step: 0.25, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "presentValue", label: "Present Value", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "futureValue", label: "Future Value", format: .currency, isPrimary: false),
                    CalculatorOutputField(key: "annuityPv", label: "Annuity PV", format: .currency, isPrimary: false),
                    CalculatorOutputField(key: "perpetuityPv", label: "Perpetuity PV", format: .currency, isPrimary: false),
                ]
            )

        case .bondValuation:
            return PresetDescriptor(
                title: "Bond Pricer",
                shortTitle: "Bond Pricer",
                subtitle: "Coupon stream and face value discounted at YTM.",
                inputs: [
                    CalculatorInputField(key: "faceValue", label: "Face Value", range: 100...5000, step: 100, format: .currency),
                    CalculatorInputField(key: "couponRate", label: "Coupon Rate", range: 0...15, step: 0.25, format: .percent),
                    CalculatorInputField(key: "yieldToMaturity", label: "Yield to Maturity", range: 0.5...18, step: 0.25, format: .percent),
                    CalculatorInputField(key: "yearsToMaturity", label: "Years to Maturity", range: 1...30, step: 1, format: .multiple),
                ],
                outputs: [
                    CalculatorOutputField(key: "bondPrice", label: "Bond Price", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "annualCoupon", label: "Annual Coupon", format: .currency, isPrimary: false),
                    CalculatorOutputField(key: "currentYield", label: "Current Yield", format: .percent, isPrimary: false),
                ]
            )

        case .fcffReinvestment, .custom:
            return PresetDescriptor(
                title: "FCFF & Growth",
                shortTitle: "FCFF Model",
                subtitle: "Free cash flow to the firm and fundamental growth rate.",
                inputs: [
                    CalculatorInputField(key: "ebit", label: "Operating Income (EBIT)", range: 20...1000, step: 10, format: .currency),
                    CalculatorInputField(key: "taxRate", label: "Tax Rate", range: 0...50, step: 1, format: .percent),
                    CalculatorInputField(key: "reinvestmentRate", label: "Reinvestment Rate", range: 0...100, step: 2, format: .percent),
                    CalculatorInputField(key: "returnOnCapital", label: "Return on Capital", range: 2...35, step: 0.5, format: .percent),
                ],
                outputs: [
                    CalculatorOutputField(key: "fcff", label: "FCFF", format: .currency, isPrimary: true),
                    CalculatorOutputField(key: "expectedGrowth", label: "Expected Growth", format: .percent, isPrimary: false),
                    CalculatorOutputField(key: "nopat", label: "NOPAT", format: .currency, isPrimary: false),
                    CalculatorOutputField(key: "reinvestment", label: "Reinvestment", format: .currency, isPrimary: false),
                ]
            )
        }
    }
}
