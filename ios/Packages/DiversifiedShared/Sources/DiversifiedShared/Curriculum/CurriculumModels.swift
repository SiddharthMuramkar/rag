import Foundation

// MARK: - Canonical Curriculum Constants

/// Canonical curriculum invariants matching `ragbot/course/catalog.py` & `web/src/lib/curriculum/curriculum.ts`.
public enum CurriculumConstants: Sendable {
    public static let courseCount: Int = 7
    public static let totalLessonCount: Int = 45
    public static let totalStepCount: Int = 169
    public static let defaultPassThreshold: Double = 0.75

    public static let canonicalCourseSlugs: [String] = [
        "accounting",
        "statistics",
        "foundations-of-finance",
        "corporate-finance",
        "valuation",
        "investment-philosophies",
        "corporate-life-cycle",
    ]

    public static func stepId(lessonId: String, order: Int) -> String {
        "\(lessonId)--s\(order)"
    }

    public static func examStepId(lessonId: String) -> String {
        "\(lessonId)--exam"
    }
}

// MARK: - Shared Contract Enums

public enum TrackId: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case foundations
    case corporateFinance = "corporate-finance"
    case valuationInvesting = "valuation-investing"
}

public enum LessonLevel: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case introductory = "Introductory"
    case core = "Core"
    case advanced = "Advanced"
    case seminar = "Seminar"
}

public enum StepStatus: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case locked
    case active
    case interacted
    case completed
    case needsReview = "needs_review"
}

public enum LessonStatus: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case notStarted = "not_started"
    case inProgress = "in_progress"
    case readyForExam = "ready_for_exam"
    case passed
    case needsRemediation = "needs_remediation"
}

public enum TurnAction: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case welcomeLesson = "welcome_lesson"
    case startStep = "start_step"
    case userMessage = "user_message"
    case widgetInteraction = "widget_interaction"
    case stillConfused = "still_confused"
    case advanceStep = "advance_step"
    case remediate
}

public enum SimplificationAngle: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case analogyMap = "analogy_map"
    case formulaParts = "formula_parts"
    case visualDistribution = "visual_distribution"
    case growthCurve = "growth_curve"
    case concreteNumbers = "concrete_numbers"
}

public enum StorageBackend: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case sqlite
    case postgres
    case none
}

public enum BackendMode: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case offline
    case live
}

public enum SourceKind: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case slide
    case transcript
    case image
}

public enum QuestionKind: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case mcq
    case numeric
    case caseMcq = "case_mcq"
}

public enum QuestionDifficulty: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case foundational
    case applied
    case exam
}

/// All 9 `ValuationCalculator` presets in exact canonical order matching `ragbot/a2ui_contract.py`.
public enum CalculatorPreset: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case wacc
    case capmBeta = "capm_beta"
    case dcfTV = "dcf_tv"
    case npvIRR = "npv_irr"
    case debtTradeoff = "debt_tradeoff"
    case tvmPvFv = "tvm_pv_fv"
    case bondValuation = "bond_valuation"
    case fcffReinvestment = "fcff_reinvestment"
    case custom

    /// The 8 named calculator presets backed by pure Swift formulas in `FinanceCalculators`.
    public static let namedPresets: [CalculatorPreset] = [
        .wacc,
        .capmBeta,
        .dcfTV,
        .npvIRR,
        .debtTradeoff,
        .tvmPvFv,
        .bondValuation,
        .fcffReinvestment,
    ]
}

/// All 17 A2UI custom widgets in exact canonical order matching `catalog/damodaran_catalog.json`.
public enum WidgetName: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case sourceCitationCard = "SourceCitationCard"
    case slideDeckViewer = "SlideDeckViewer"
    case lectureVideoCard = "LectureVideoCard"
    case excerptComparisonPanel = "ExcerptComparisonPanel"
    case valuationCalculator = "ValuationCalculator"
    case sensitivityMatrix = "SensitivityMatrix"
    case financialComparisonTable = "FinancialComparisonTable"
    case conceptQuizCard = "ConceptQuizCard"
    case formulaBreakdownCard = "FormulaBreakdownCard"
    case corporateLifeCycleMap = "CorporateLifeCycleMap"
    case cashFlowTimelineChart = "CashFlowTimelineChart"
    case capitalStructureCurveChart = "CapitalStructureCurveChart"
    case financialStatementBridge = "FinancialStatementBridge"
    case lessonAssessmentCard = "LessonAssessmentCard"
    case conceptBreakdownMap = "ConceptBreakdownMap"
    case distributionChart = "DistributionChart"
    case compoundGrowthVisualizer = "CompoundGrowthVisualizer"
}

// MARK: - Catalog & Lesson Blueprint Structs

public struct CourseTrack: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: TrackId
    public let code: String
    public let label: String
    public let description: String
    public let courseSlugs: [String]

    public init(
        id: TrackId,
        code: String,
        label: String,
        description: String,
        courseSlugs: [String]
    ) {
        self.id = id
        self.code = code
        self.label = label
        self.description = description
        self.courseSlugs = courseSlugs
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case code
        case label
        case description
        case courseSlugs = "course_slugs"
    }
}

public struct CatalogStep: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let order: Int
    public let title: String
    public let learningObjective: String
    public let targetWidget: WidgetName
    public let calculatorPreset: CalculatorPreset?

    public init(
        id: String,
        order: Int,
        title: String,
        learningObjective: String,
        targetWidget: WidgetName,
        calculatorPreset: CalculatorPreset?
    ) {
        self.id = id
        self.order = order
        self.title = title
        self.learningObjective = learningObjective
        self.targetWidget = targetWidget
        self.calculatorPreset = calculatorPreset
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case order
        case title
        case learningObjective = "learning_objective"
        case targetWidget = "target_widget"
        case calculatorPreset = "calculator_preset"
    }
}

public struct CatalogAssessment: Codable, Sendable, Equatable, Hashable {
    public let stepId: String
    public let title: String
    public let questionCount: Int
    public let passThreshold: Double

    public init(stepId: String, title: String, questionCount: Int, passThreshold: Double) {
        self.stepId = stepId
        self.title = title
        self.questionCount = questionCount
        self.passThreshold = passThreshold
    }

    private enum CodingKeys: String, CodingKey {
        case stepId = "step_id"
        case title
        case questionCount = "question_count"
        case passThreshold = "pass_threshold"
    }
}

public struct CatalogLesson: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let order: Int
    public let title: String
    public let summary: String
    public let estimatedMinutes: Int
    public let level: LessonLevel
    public let prerequisites: [String]
    public let hasPostclassTests: Bool
    public let steps: [CatalogStep]
    public let assessment: CatalogAssessment

    public init(
        id: String,
        order: Int,
        title: String,
        summary: String,
        estimatedMinutes: Int,
        level: LessonLevel,
        prerequisites: [String],
        hasPostclassTests: Bool,
        steps: [CatalogStep],
        assessment: CatalogAssessment
    ) {
        self.id = id
        self.order = order
        self.title = title
        self.summary = summary
        self.estimatedMinutes = estimatedMinutes
        self.level = level
        self.prerequisites = prerequisites
        self.hasPostclassTests = hasPostclassTests
        self.steps = steps
        self.assessment = assessment
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case order
        case title
        case summary
        case estimatedMinutes = "estimated_minutes"
        case level
        case prerequisites
        case hasPostclassTests = "has_postclass_tests"
        case steps
        case assessment
    }
}

public struct CatalogCourse: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let slug: String
    public let code: String
    public let title: String
    public let shortTitle: String
    public let trackId: TrackId
    public let tagline: String
    public let outcome: String
    public let level: LessonLevel
    public let estimatedHours: String
    public let lessons: [CatalogLesson]

    public var id: String { slug }

    public init(
        slug: String,
        code: String,
        title: String,
        shortTitle: String,
        trackId: TrackId,
        tagline: String,
        outcome: String,
        level: LessonLevel,
        estimatedHours: String,
        lessons: [CatalogLesson]
    ) {
        self.slug = slug
        self.code = code
        self.title = title
        self.shortTitle = shortTitle
        self.trackId = trackId
        self.tagline = tagline
        self.outcome = outcome
        self.level = level
        self.estimatedHours = estimatedHours
        self.lessons = lessons
    }

    private enum CodingKeys: String, CodingKey {
        case slug
        case code
        case title
        case shortTitle = "short_title"
        case trackId = "track_id"
        case tagline
        case outcome
        case level
        case estimatedHours = "estimated_hours"
        case lessons
    }
}

public struct ConceptStepSpec: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let order: Int
    public let title: String
    public let learningObjective: String
    public let retrievalQuery: String
    public let targetWidget: WidgetName
    public let calculatorPreset: CalculatorPreset?
    public let guidedExperiment: String
    public let keyTakeaway: String
    public let preferredSourceKind: SourceKind?

    public init(
        id: String,
        order: Int,
        title: String,
        learningObjective: String,
        retrievalQuery: String,
        targetWidget: WidgetName,
        calculatorPreset: CalculatorPreset?,
        guidedExperiment: String,
        keyTakeaway: String,
        preferredSourceKind: SourceKind?
    ) {
        self.id = id
        self.order = order
        self.title = title
        self.learningObjective = learningObjective
        self.retrievalQuery = retrievalQuery
        self.targetWidget = targetWidget
        self.calculatorPreset = calculatorPreset
        self.guidedExperiment = guidedExperiment
        self.keyTakeaway = keyTakeaway
        self.preferredSourceKind = preferredSourceKind
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case order
        case title
        case learningObjective = "learning_objective"
        case retrievalQuery = "retrieval_query"
        case targetWidget = "target_widget"
        case calculatorPreset = "calculator_preset"
        case guidedExperiment = "guided_experiment"
        case keyTakeaway = "key_takeaway"
        case preferredSourceKind = "preferred_source_kind"
    }
}

public struct AssessmentBlueprint: Codable, Sendable, Equatable, Hashable {
    public let stepId: String
    public let title: String
    public let questionCount: Int
    public let passThreshold: Double
    public let postclassSessions: [String]
    public let topics: [String]

    public init(
        stepId: String,
        title: String,
        questionCount: Int,
        passThreshold: Double,
        postclassSessions: [String],
        topics: [String]
    ) {
        self.stepId = stepId
        self.title = title
        self.questionCount = questionCount
        self.passThreshold = passThreshold
        self.postclassSessions = postclassSessions
        self.topics = topics
    }

    private enum CodingKeys: String, CodingKey {
        case stepId = "step_id"
        case title
        case questionCount = "question_count"
        case passThreshold = "pass_threshold"
        case postclassSessions = "postclass_sessions"
        case topics
    }
}

public struct LessonSpec: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let courseSlug: String
    public let order: Int
    public let title: String
    public let summary: String
    public let estimatedMinutes: Int
    public let level: LessonLevel
    public let prerequisites: [String]
    public let steps: [ConceptStepSpec]
    public let assessment: AssessmentBlueprint

    public init(
        id: String,
        courseSlug: String,
        order: Int,
        title: String,
        summary: String,
        estimatedMinutes: Int,
        level: LessonLevel,
        prerequisites: [String],
        steps: [ConceptStepSpec],
        assessment: AssessmentBlueprint
    ) {
        self.id = id
        self.courseSlug = courseSlug
        self.order = order
        self.title = title
        self.summary = summary
        self.estimatedMinutes = estimatedMinutes
        self.level = level
        self.prerequisites = prerequisites
        self.steps = steps
        self.assessment = assessment
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case courseSlug = "course_slug"
        case order
        case title
        case summary
        case estimatedMinutes = "estimated_minutes"
        case level
        case prerequisites
        case steps
        case assessment
    }
}

public struct LessonDetailCourse: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let slug: String
    public let code: String
    public let title: String
    public let shortTitle: String
    public let trackId: TrackId
    public let tagline: String
    public let outcome: String
    public let level: LessonLevel
    public let estimatedHours: String
    public let lessonIds: [String]

    public var id: String { slug }

    public init(
        slug: String,
        code: String,
        title: String,
        shortTitle: String,
        trackId: TrackId,
        tagline: String,
        outcome: String,
        level: LessonLevel,
        estimatedHours: String,
        lessonIds: [String]
    ) {
        self.slug = slug
        self.code = code
        self.title = title
        self.shortTitle = shortTitle
        self.trackId = trackId
        self.tagline = tagline
        self.outcome = outcome
        self.level = level
        self.estimatedHours = estimatedHours
        self.lessonIds = lessonIds
    }

    private enum CodingKeys: String, CodingKey {
        case slug
        case code
        case title
        case shortTitle = "short_title"
        case trackId = "track_id"
        case tagline
        case outcome
        case level
        case estimatedHours = "estimated_hours"
        case lessonIds = "lesson_ids"
    }
}

public struct PostClassCoverage: Codable, Sendable, Equatable, Hashable {
    public let available: Bool
    public let itemCount: Int
    public let keyedItemCount: Int
    public let sessions: [String]

    public init(available: Bool, itemCount: Int, keyedItemCount: Int, sessions: [String]) {
        self.available = available
        self.itemCount = itemCount
        self.keyedItemCount = keyedItemCount
        self.sessions = sessions
    }

    private enum CodingKeys: String, CodingKey {
        case available
        case itemCount = "item_count"
        case keyedItemCount = "keyed_item_count"
        case sessions
    }
}
