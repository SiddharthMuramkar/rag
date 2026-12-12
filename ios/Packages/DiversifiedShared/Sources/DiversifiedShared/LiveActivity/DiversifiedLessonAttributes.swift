import Foundation
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

// MARK: - Lesson Step & Tutor Phase Enums

/// Exact 5-stage Diversified lesson progression state for Dynamic Island & Lock Screen.
public enum DiversifiedLessonStep: String, Codable, Hashable, Sendable, CaseIterable {
    case welcome
    case concept
    case visual
    case quiz
    case mastery

    public var shortLabel: String {
        switch self {
        case .welcome: return "Intro"
        case .concept: return "Concept"
        case .visual: return "Model"
        case .quiz: return "Quiz"
        case .mastery: return "Mastered"
        }
    }

    public var sfSymbol: String {
        switch self {
        case .welcome: return "sparkles"
        case .concept: return "book.pages.fill"
        case .visual: return "chart.xyaxis.line"
        case .quiz: return "checkmark.seal.fill"
        case .mastery: return "trophy.fill"
        }
    }
}

/// Maps Diversified SSE wire phases and turn/exam lifecycle into Dynamic Island status telemetry.
public enum DiversifiedTutorPhase: String, Codable, Hashable, Sendable, CaseIterable {
    case idle
    case retrieving
    case synthesizing
    case streaming
    case waitingAnswer = "waiting_answer"
    case mastered

    public var statusCopy: String {
        switch self {
        case .idle: return "Ready to continue"
        case .retrieving: return "Reading lecture notes…"
        case .synthesizing: return "Building visual model…"
        case .streaming: return "Tutor explaining…"
        case .waitingAnswer: return "Your turn"
        case .mastered: return "Lesson mastered"
        }
    }

    public var isWorking: Bool {
        self == .retrieving || self == .synthesizing || self == .streaming
    }
}

// MARK: - Dynamic Content State (< 4,096 bytes)

/// Dynamic Live Activity state updated locally (<50ms via `diversifiedBridge`) or remotely via APNs `content-state`.
///
/// Uses Unix-epoch seconds (`sessionStartedAtEpoch`) rather than Swift `Date` directly so APNs JSON from
/// Python/Node never drifts against Apple's 2001 `CFTimeInterval` reference epoch.
public struct DiversifiedLessonState: Codable, Hashable, Sendable {
    public static let activityKitByteLimit: Int = 4096
    public static let maxCourseTitleLength: Int = 36
    public static let maxLessonTitleLength: Int = 56
    public static let maxWidgetNameLength: Int = 28

    public var courseTitle: String
    public var lessonTitle: String
    public var lessonStep: DiversifiedLessonStep
    public var tutorPhase: DiversifiedTutorPhase
    public var progressPct: Int
    public var activeWidgetName: String?
    public var isConfusionMode: Bool
    public var stepIndex: Int
    public var activeStepId: String?
    public var quizAnswered: Int?
    public var quizTotal: Int?
    public var examScorePct: Int?
    public var examUnlocked: Bool
    public var streakCount: Int
    public var sessionStartedAtEpoch: TimeInterval

    /// Computed Swift `Date` backed by Unix-epoch seconds for native WidgetKit `Text(sessionStartedAt, style: .timer)`.
    public var sessionStartedAt: Date {
        Date(timeIntervalSince1970: sessionStartedAtEpoch)
    }

    public init(
        courseTitle: String = "",
        lessonTitle: String = "",
        lessonStep: DiversifiedLessonStep,
        tutorPhase: DiversifiedTutorPhase,
        progressPct: Int,
        activeWidgetName: String? = nil,
        isConfusionMode: Bool = false,
        stepIndex: Int = 1,
        activeStepId: String? = nil,
        quizAnswered: Int? = nil,
        quizTotal: Int? = nil,
        examScorePct: Int? = nil,
        examUnlocked: Bool = false,
        streakCount: Int = 0,
        sessionStartedAtEpoch: TimeInterval
    ) {
        self.courseTitle = String(courseTitle.prefix(Self.maxCourseTitleLength))
        self.lessonTitle = String(lessonTitle.prefix(Self.maxLessonTitleLength))
        self.lessonStep = lessonStep
        self.tutorPhase = tutorPhase
        self.progressPct = min(100, max(0, progressPct))
        self.activeWidgetName = activeWidgetName.map { String($0.prefix(Self.maxWidgetNameLength)) }
        self.isConfusionMode = isConfusionMode
        self.stepIndex = max(1, stepIndex)
        self.activeStepId = activeStepId
        self.quizAnswered = quizAnswered.map { max(0, $0) }
        self.quizTotal = quizTotal.map { max(0, $0) }
        self.examScorePct = examScorePct.map { min(100, max(0, $0)) }
        self.examUnlocked = examUnlocked
        self.streakCount = max(0, streakCount)
        self.sessionStartedAtEpoch = sessionStartedAtEpoch
    }

    private enum CodingKeys: String, CodingKey {
        case courseTitle
        case lessonTitle
        case lessonStep
        case tutorPhase
        case progressPct
        case activeWidgetName
        case isConfusionMode
        case stepIndex
        case activeStepId
        case quizAnswered
        case quizTotal
        case examScorePct
        case examUnlocked
        case streakCount
        case sessionStartedAtEpoch
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let rawCourseTitle = try container.decodeIfPresent(String.self, forKey: .courseTitle) ?? ""
        let rawLessonTitle = try container.decodeIfPresent(String.self, forKey: .lessonTitle) ?? ""
        let lessonStep = try container.decode(DiversifiedLessonStep.self, forKey: .lessonStep)
        let tutorPhase = try container.decode(DiversifiedTutorPhase.self, forKey: .tutorPhase)
        let progressPct = try container.decode(Int.self, forKey: .progressPct)
        let activeWidgetName = try container.decodeIfPresent(String.self, forKey: .activeWidgetName)
        let isConfusionMode = try container.decodeIfPresent(Bool.self, forKey: .isConfusionMode) ?? false
        let stepIndex = try container.decodeIfPresent(Int.self, forKey: .stepIndex) ?? 1
        let activeStepId = try container.decodeIfPresent(String.self, forKey: .activeStepId)
        let quizAnswered = try container.decodeIfPresent(Int.self, forKey: .quizAnswered)
        let quizTotal = try container.decodeIfPresent(Int.self, forKey: .quizTotal)
        let examScorePct = try container.decodeIfPresent(Int.self, forKey: .examScorePct)
        let examUnlocked = try container.decodeIfPresent(Bool.self, forKey: .examUnlocked) ?? false
        let streakCount = try container.decodeIfPresent(Int.self, forKey: .streakCount) ?? 0
        let sessionStartedAtEpoch = try container.decodeIfPresent(TimeInterval.self, forKey: .sessionStartedAtEpoch) ?? 0

        self.init(
            courseTitle: rawCourseTitle,
            lessonTitle: rawLessonTitle,
            lessonStep: lessonStep,
            tutorPhase: tutorPhase,
            progressPct: progressPct,
            activeWidgetName: activeWidgetName,
            isConfusionMode: isConfusionMode,
            stepIndex: stepIndex,
            activeStepId: activeStepId,
            quizAnswered: quizAnswered,
            quizTotal: quizTotal,
            examScorePct: examScorePct,
            examUnlocked: examUnlocked,
            streakCount: streakCount,
            sessionStartedAtEpoch: sessionStartedAtEpoch
        )
    }

    /// Returns the exact serialized UTF-8 JSON byte length to guard against ActivityKit's 4,096-byte ceiling.
    public func utf8ByteCount() throws -> Int {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(self)
        return data.count
    }

    /// Verifies that the serialized state stays strictly under ActivityKit's payload ceiling.
    public func fitsActivityKitBudget(maxBytes: Int = activityKitByteLimit) throws -> Bool {
        try utf8ByteCount() < maxBytes
    }
}

// MARK: - ActivityAttributes (iOS ActivityKit + macOS Testable Struct)

/// Static attributes fixed when a Diversified Live Activity starts.
///
/// Conforms to `ActivityAttributes` on iOS (`canImport(ActivityKit) && os(iOS)`) and remains a plain
/// `Codable, Hashable, Sendable` struct on macOS so CLT Swift unit tests verify serialization and payload budgets.
public struct DiversifiedLessonAttributes: Codable, Hashable, Sendable {
    public typealias ContentState = DiversifiedLessonState

    public let lessonId: String
    public let courseSlug: String
    public let courseCode: String
    public let lessonTitle: String
    public let totalSteps: Int

    public init(
        lessonId: String,
        courseSlug: String,
        courseCode: String,
        lessonTitle: String,
        totalSteps: Int
    ) {
        self.lessonId = lessonId
        self.courseSlug = courseSlug
        self.courseCode = courseCode
        self.lessonTitle = String(lessonTitle.prefix(DiversifiedLessonState.maxLessonTitleLength))
        self.totalSteps = max(1, totalSteps)
    }

    /// Combined UTF-8 JSON byte count of static attributes + dynamic content state (must stay strictly `< 4096`).
    public func combinedUTF8ByteCount(state: DiversifiedLessonState) throws -> Int {
        struct CombinedEnvelope: Encodable {
            let attributes: DiversifiedLessonAttributes
            let contentState: DiversifiedLessonState
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(CombinedEnvelope(attributes: self, contentState: state))
        return data.count
    }
}

#if canImport(ActivityKit) && os(iOS)
extension DiversifiedLessonAttributes: ActivityAttributes {}
#endif

// MARK: - Compact Dynamic Island Widget Labels

/// Maps all 17 catalog `WidgetName`s and 8 calculator presets to `<= 28`-char Dynamic Island display labels.
public enum DiversifiedWidgetLabels: Sendable {
    public static func shortLabel(widgetName: WidgetName, preset: CalculatorPreset? = nil) -> String {
        if widgetName == .valuationCalculator, let preset {
            switch preset {
            case .wacc: return "WACC Calc"
            case .capmBeta: return "CAPM Beta"
            case .dcfTV: return "DCF Terminal"
            case .npvIRR: return "NPV & IRR"
            case .debtTradeoff: return "Debt Trade-Off"
            case .tvmPvFv: return "TVM Calc"
            case .bondValuation: return "Bond Pricer"
            case .fcffReinvestment: return "FCFF Model"
            case .custom: return "Valuation Calc"
            }
        }

        switch widgetName {
        case .valuationCalculator: return "Valuation Calc"
        case .sensitivityMatrix: return "Sensitivity Grid"
        case .financialComparisonTable: return "Comparison Table"
        case .cashFlowTimelineChart: return "Cash Flow Timeline"
        case .capitalStructureCurveChart: return "Capital Structure"
        case .financialStatementBridge: return "Statement Bridge"
        case .distributionChart: return "Risk Distribution"
        case .compoundGrowthVisualizer: return "Compound Growth"
        case .conceptBreakdownMap: return "Concept Map"
        case .corporateLifeCycleMap: return "Life Cycle Map"
        case .formulaBreakdownCard: return "Formula Breakdown"
        case .conceptQuizCard: return "Concept Check"
        case .lessonAssessmentCard: return "Mastery Test"
        case .slideDeckViewer: return "Lecture Slides"
        case .lectureVideoCard: return "Lecture Clip"
        case .sourceCitationCard: return "Lecture Citation"
        case .excerptComparisonPanel: return "Notes Excerpt"
        }
    }
}
