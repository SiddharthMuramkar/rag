import Foundation

// MARK: - Catalog & Lesson Detail Responses

public struct CourseCatalogResponse: Codable, Sendable, Equatable, Hashable {
    public let tracks: [CourseTrack]
    public let courses: [CatalogCourse]
    public let totalLessons: Int
    public let totalSteps: Int
    public let corpusCountsByModule: [String: Int]
    public let mode: BackendMode

    public init(
        tracks: [CourseTrack],
        courses: [CatalogCourse],
        totalLessons: Int,
        totalSteps: Int,
        corpusCountsByModule: [String: Int],
        mode: BackendMode
    ) {
        self.tracks = tracks
        self.courses = courses
        self.totalLessons = totalLessons
        self.totalSteps = totalSteps
        self.corpusCountsByModule = corpusCountsByModule
        self.mode = mode
    }

    private enum CodingKeys: String, CodingKey {
        case tracks
        case courses
        case totalLessons = "total_lessons"
        case totalSteps = "total_steps"
        case corpusCountsByModule = "corpus_counts_by_module"
        case mode
    }
}

public struct LessonDetailResponse: Codable, Sendable, Equatable, Hashable {
    public let lesson: LessonSpec
    public let course: LessonDetailCourse
    public let track: CourseTrack
    public let corpusChunkCount: Int
    public let postclass: PostClassCoverage
    public let previousLessonId: String?
    public let nextLessonId: String?

    public init(
        lesson: LessonSpec,
        course: LessonDetailCourse,
        track: CourseTrack,
        corpusChunkCount: Int,
        postclass: PostClassCoverage,
        previousLessonId: String?,
        nextLessonId: String?
    ) {
        self.lesson = lesson
        self.course = course
        self.track = track
        self.corpusChunkCount = corpusChunkCount
        self.postclass = postclass
        self.previousLessonId = previousLessonId
        self.nextLessonId = nextLessonId
    }

    private enum CodingKeys: String, CodingKey {
        case lesson
        case course
        case track
        case corpusChunkCount = "corpus_chunk_count"
        case postclass
        case previousLessonId = "previous_lesson_id"
        case nextLessonId = "next_lesson_id"
    }
}

// MARK: - Learner Progress & Journey State

public struct StepProgress: Codable, Sendable, Equatable, Hashable {
    public let status: StepStatus
    public let interactionCount: Int
    public let visited: Bool

    public init(status: StepStatus, interactionCount: Int = 0, visited: Bool = false) {
        self.status = status
        self.interactionCount = max(0, interactionCount)
        self.visited = visited
    }

    private enum CodingKeys: String, CodingKey {
        case status
        case interactionCount = "interaction_count"
        case visited
    }
}

public struct LessonProgress: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let status: LessonStatus
    public let activeStepId: String?
    public let steps: [String: StepProgress]
    public let examUnlocked: Bool
    public let attempts: Int
    public let bestScore: Double
    public let lastScore: Double?
    public let lastAttemptAt: String?
    public let mastered: Bool
    public let remediationStepIds: [String]
    public let remediationSummary: String

    public init(
        lessonId: String,
        status: LessonStatus = .notStarted,
        activeStepId: String? = nil,
        steps: [String: StepProgress] = [:],
        examUnlocked: Bool = false,
        attempts: Int = 0,
        bestScore: Double = 0.0,
        lastScore: Double? = nil,
        lastAttemptAt: String? = nil,
        mastered: Bool = false,
        remediationStepIds: [String] = [],
        remediationSummary: String = ""
    ) {
        self.lessonId = lessonId
        self.status = status
        self.activeStepId = activeStepId
        self.steps = steps
        self.examUnlocked = examUnlocked
        self.attempts = max(0, attempts)
        self.bestScore = bestScore
        self.lastScore = lastScore
        self.lastAttemptAt = lastAttemptAt
        self.mastered = mastered
        self.remediationStepIds = remediationStepIds
        self.remediationSummary = remediationSummary
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case status
        case activeStepId = "active_step_id"
        case steps
        case examUnlocked = "exam_unlocked"
        case attempts
        case bestScore = "best_score"
        case lastScore = "last_score"
        case lastAttemptAt = "last_attempt_at"
        case mastered
        case remediationStepIds = "remediation_step_ids"
        case remediationSummary = "remediation_summary"
    }
}

public struct LearnerCourseState: Codable, Sendable, Equatable, Hashable {
    public let schemaVersion: Int
    public let learnerId: String
    public let lessons: [String: LessonProgress]
    public let lastLessonId: String?
    public let unlockAllMode: Bool

    public init(
        schemaVersion: Int = 1,
        learnerId: String = "default",
        lessons: [String: LessonProgress] = [:],
        lastLessonId: String? = nil,
        unlockAllMode: Bool = false
    ) {
        self.schemaVersion = schemaVersion
        self.learnerId = learnerId
        self.lessons = lessons
        self.lastLessonId = lastLessonId
        self.unlockAllMode = unlockAllMode
    }

    private enum CodingKeys: String, CodingKey {
        case schemaVersion = "schema_version"
        case learnerId = "learner_id"
        case lessons
        case lastLessonId = "last_lesson_id"
        case unlockAllMode = "unlock_all_mode"
    }
}

public struct LessonUnlockStatus: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let courseSlug: String
    public let order: Int
    public let unlocked: Bool
    public let mastered: Bool
    public let status: LessonStatus
    public let lockReason: String?

    public init(
        lessonId: String,
        courseSlug: String,
        order: Int,
        unlocked: Bool,
        mastered: Bool,
        status: LessonStatus,
        lockReason: String?
    ) {
        self.lessonId = lessonId
        self.courseSlug = courseSlug
        self.order = order
        self.unlocked = unlocked
        self.mastered = mastered
        self.status = status
        self.lockReason = lockReason
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case courseSlug = "course_slug"
        case order
        case unlocked
        case mastered
        case status
        case lockReason = "lock_reason"
    }
}

public struct CourseUnlockStatus: Codable, Sendable, Equatable, Hashable {
    public let slug: String
    public let code: String
    public let title: String
    public let order: Int
    public let unlocked: Bool
    public let completed: Bool
    public let masteredLessons: Int
    public let totalLessons: Int
    public let nextLessonId: String?
    public let lockReason: String?
    public let lessons: [LessonUnlockStatus]

    public init(
        slug: String,
        code: String,
        title: String,
        order: Int,
        unlocked: Bool,
        completed: Bool,
        masteredLessons: Int,
        totalLessons: Int,
        nextLessonId: String?,
        lockReason: String?,
        lessons: [LessonUnlockStatus]
    ) {
        self.slug = slug
        self.code = code
        self.title = title
        self.order = order
        self.unlocked = unlocked
        self.completed = completed
        self.masteredLessons = masteredLessons
        self.totalLessons = totalLessons
        self.nextLessonId = nextLessonId
        self.lockReason = lockReason
        self.lessons = lessons
    }

    private enum CodingKeys: String, CodingKey {
        case slug
        case code
        case title
        case order
        case unlocked
        case completed
        case masteredLessons = "mastered_lessons"
        case totalLessons = "total_lessons"
        case nextLessonId = "next_lesson_id"
        case lockReason = "lock_reason"
        case lessons
    }
}

public struct CourseJourneySummary: Codable, Sendable, Equatable, Hashable {
    public let learnerId: String
    public let unlockAllMode: Bool
    public let masteredLessons: Int
    public let totalLessons: Int
    public let completedCourses: Int
    public let totalCourses: Int
    public let recommendedLessonId: String?
    public let allCoursesCompleted: Bool
    public let courses: [CourseUnlockStatus]

    public init(
        learnerId: String,
        unlockAllMode: Bool,
        masteredLessons: Int,
        totalLessons: Int,
        completedCourses: Int,
        totalCourses: Int,
        recommendedLessonId: String?,
        allCoursesCompleted: Bool,
        courses: [CourseUnlockStatus]
    ) {
        self.learnerId = learnerId
        self.unlockAllMode = unlockAllMode
        self.masteredLessons = masteredLessons
        self.totalLessons = totalLessons
        self.completedCourses = completedCourses
        self.totalCourses = totalCourses
        self.recommendedLessonId = recommendedLessonId
        self.allCoursesCompleted = allCoursesCompleted
        self.courses = courses
    }

    private enum CodingKeys: String, CodingKey {
        case learnerId = "learner_id"
        case unlockAllMode = "unlock_all_mode"
        case masteredLessons = "mastered_lessons"
        case totalLessons = "total_lessons"
        case completedCourses = "completed_courses"
        case totalCourses = "total_courses"
        case recommendedLessonId = "recommended_lesson_id"
        case allCoursesCompleted = "all_courses_completed"
        case courses
    }
}

// MARK: - SSE Turn Events

public struct AnswerDeltaEvent: Codable, Sendable, Equatable, Hashable {
    public let delta: String
    public let reset: Bool?

    public init(delta: String, reset: Bool? = nil) {
        self.delta = delta
        self.reset = reset
    }
}

public struct LessonStateEvent: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let activeStepId: String?
    public let lessonStatus: LessonStatus
    public let stepStatuses: [String: StepStatus]
    public let canAdvance: Bool
    public let examUnlocked: Bool
    public let nextStepId: String?
    public let guidedExperiment: String?
    public let keyTakeaway: String?
    public let state: LearnerCourseState
    public let journey: CourseJourneySummary?

    public init(
        lessonId: String,
        activeStepId: String?,
        lessonStatus: LessonStatus,
        stepStatuses: [String: StepStatus],
        canAdvance: Bool,
        examUnlocked: Bool,
        nextStepId: String?,
        guidedExperiment: String?,
        keyTakeaway: String?,
        state: LearnerCourseState,
        journey: CourseJourneySummary? = nil
    ) {
        self.lessonId = lessonId
        self.activeStepId = activeStepId
        self.lessonStatus = lessonStatus
        self.stepStatuses = stepStatuses
        self.canAdvance = canAdvance
        self.examUnlocked = examUnlocked
        self.nextStepId = nextStepId
        self.guidedExperiment = guidedExperiment
        self.keyTakeaway = keyTakeaway
        self.state = state
        self.journey = journey
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case activeStepId = "active_step_id"
        case lessonStatus = "lesson_status"
        case stepStatuses = "step_statuses"
        case canAdvance = "can_advance"
        case examUnlocked = "exam_unlocked"
        case nextStepId = "next_step_id"
        case guidedExperiment = "guided_experiment"
        case keyTakeaway = "key_takeaway"
        case state
        case journey
    }
}

public struct UsageDTO: Codable, Sendable, Equatable, Hashable {
    public let inputTokens: Int
    public let cachedInputTokens: Int
    public let outputTokens: Int
    public let reasoningTokens: Int
    public let costUsd: Double?

    public init(
        inputTokens: Int,
        cachedInputTokens: Int,
        outputTokens: Int,
        reasoningTokens: Int,
        costUsd: Double?
    ) {
        self.inputTokens = inputTokens
        self.cachedInputTokens = cachedInputTokens
        self.outputTokens = outputTokens
        self.reasoningTokens = reasoningTokens
        self.costUsd = costUsd
    }

    private enum CodingKeys: String, CodingKey {
        case inputTokens = "input_tokens"
        case cachedInputTokens = "cached_input_tokens"
        case outputTokens = "output_tokens"
        case reasoningTokens = "reasoning_tokens"
        case costUsd = "cost_usd"
    }
}

public struct CourseAnswerEvent: Codable, Sendable, Equatable, Hashable {
    public let text: String
    public let refusal: Bool
    public let model: String
    public let promptVersion: String
    public let usedIndices: [Int]
    public let usage: UsageDTO
    public let keyTakeaway: String
    public let nextActionHint: String
    public let readyToAdvance: Bool
    public let confusionDetected: Bool

    public init(
        text: String,
        refusal: Bool,
        model: String,
        promptVersion: String,
        usedIndices: [Int],
        usage: UsageDTO,
        keyTakeaway: String,
        nextActionHint: String,
        readyToAdvance: Bool,
        confusionDetected: Bool = false
    ) {
        self.text = text
        self.refusal = refusal
        self.model = model
        self.promptVersion = promptVersion
        self.usedIndices = usedIndices
        self.usage = usage
        self.keyTakeaway = keyTakeaway
        self.nextActionHint = nextActionHint
        self.readyToAdvance = readyToAdvance
        self.confusionDetected = confusionDetected
    }

    private enum CodingKeys: String, CodingKey {
        case text
        case refusal
        case model
        case promptVersion = "prompt_version"
        case usedIndices = "used_indices"
        case usage
        case keyTakeaway = "key_takeaway"
        case nextActionHint = "next_action_hint"
        case readyToAdvance = "ready_to_advance"
        case confusionDetected = "confusion_detected"
    }
}

public struct AdaptiveWidgetEvent: Codable, Sendable, Equatable, Hashable {
    public let triggered: Bool
    public let reason: String
    public let simplificationAngle: SimplificationAngle
    public let previousWidget: WidgetName
    public let widget: WidgetName
    public let focusConcept: String

    public init(
        triggered: Bool,
        reason: String,
        simplificationAngle: SimplificationAngle,
        previousWidget: WidgetName,
        widget: WidgetName,
        focusConcept: String
    ) {
        self.triggered = triggered
        self.reason = reason
        self.simplificationAngle = simplificationAngle
        self.previousWidget = previousWidget
        self.widget = widget
        self.focusConcept = focusConcept
    }

    private enum CodingKeys: String, CodingKey {
        case triggered
        case reason
        case simplificationAngle = "simplification_angle"
        case previousWidget = "previous_widget"
        case widget
        case focusConcept = "focus_concept"
    }
}

// MARK: - Assessments (Zero Answer-Key Leak on PublicAssessmentQuestion)

public struct QuizOption: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let label: String
    public let text: String

    public init(id: String, label: String, text: String) {
        self.id = id
        self.label = label
        self.text = text
    }
}

/// Public mastery-test question sent before grading.
/// Intentionally omits `correct_option_id`, `expected_numeric`, and `explanation`.
public struct PublicAssessmentQuestion: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let kind: QuestionKind
    public let prompt: String
    public let topicLabel: String
    public let difficulty: QuestionDifficulty
    public let options: [QuizOption]
    public let tolerancePct: Double
    public let expectedUnit: String
    public let hint: String
    public let remediationStepId: String
    public let sourceChunkId: String

    public init(
        id: String,
        kind: QuestionKind,
        prompt: String,
        topicLabel: String,
        difficulty: QuestionDifficulty,
        options: [QuizOption],
        tolerancePct: Double,
        expectedUnit: String,
        hint: String,
        remediationStepId: String,
        sourceChunkId: String
    ) {
        self.id = id
        self.kind = kind
        self.prompt = prompt
        self.topicLabel = topicLabel
        self.difficulty = difficulty
        self.options = options
        self.tolerancePct = tolerancePct
        self.expectedUnit = expectedUnit
        self.hint = hint
        self.remediationStepId = remediationStepId
        self.sourceChunkId = sourceChunkId
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case kind
        case prompt
        case topicLabel = "topic_label"
        case difficulty
        case options
        case tolerancePct = "tolerance_pct"
        case expectedUnit = "expected_unit"
        case hint
        case remediationStepId = "remediation_step_id"
        case sourceChunkId = "source_chunk_id"
    }
}

public struct PublicAssessment: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let title: String
    public let passThreshold: Double
    public let questions: [PublicAssessmentQuestion]
    public let assessmentId: String

    public init(
        lessonId: String,
        title: String,
        passThreshold: Double,
        questions: [PublicAssessmentQuestion],
        assessmentId: String
    ) {
        self.lessonId = lessonId
        self.title = title
        self.passThreshold = passThreshold
        self.questions = questions
        self.assessmentId = assessmentId
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case title
        case passThreshold = "pass_threshold"
        case questions
        case assessmentId = "assessment_id"
    }
}

public struct SourceChunkDTO: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let source: String
    public let sourceKind: SourceKind
    public let module: String
    public let moduleLabel: String
    public let docType: String
    public let title: String
    public let heading: String
    public let session: String
    public let file: String
    public let sourceUrl: String
    public let pageStart: Int?
    public let pageEnd: Int?
    public let page: Int?
    public let videoId: String
    public let channel: String
    public let duration: String
    public let chunkNo: Int?
    public let chunkCount: Int?
    public let courses: [String]
    public let imagePath: String
    public let assetUrl: String?
    public let text: String
    public let usedByAnswer: Bool
    public let rank: Int

    public init(
        id: String,
        source: String,
        sourceKind: SourceKind,
        module: String,
        moduleLabel: String,
        docType: String,
        title: String,
        heading: String,
        session: String,
        file: String,
        sourceUrl: String,
        pageStart: Int?,
        pageEnd: Int?,
        page: Int?,
        videoId: String,
        channel: String,
        duration: String,
        chunkNo: Int?,
        chunkCount: Int?,
        courses: [String],
        imagePath: String,
        assetUrl: String?,
        text: String,
        usedByAnswer: Bool,
        rank: Int
    ) {
        self.id = id
        self.source = source
        self.sourceKind = sourceKind
        self.module = module
        self.moduleLabel = moduleLabel
        self.docType = docType
        self.title = title
        self.heading = heading
        self.session = session
        self.file = file
        self.sourceUrl = sourceUrl
        self.pageStart = pageStart
        self.pageEnd = pageEnd
        self.page = page
        self.videoId = videoId
        self.channel = channel
        self.duration = duration
        self.chunkNo = chunkNo
        self.chunkCount = chunkCount
        self.courses = courses
        self.imagePath = imagePath
        self.assetUrl = assetUrl
        self.text = text
        self.usedByAnswer = usedByAnswer
        self.rank = rank
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case source
        case sourceKind = "source_kind"
        case module
        case moduleLabel = "module_label"
        case docType = "doc_type"
        case title
        case heading
        case session
        case file
        case sourceUrl = "source_url"
        case pageStart = "page_start"
        case pageEnd = "page_end"
        case page
        case videoId = "video_id"
        case channel
        case duration
        case chunkNo = "chunk_no"
        case chunkCount = "chunk_count"
        case courses
        case imagePath = "image_path"
        case assetUrl = "asset_url"
        case text
        case usedByAnswer = "used_by_answer"
        case rank
    }
}

public struct AssessmentGenerateResponse: Codable, Sendable, Equatable, Hashable {
    public let assessment: PublicAssessment
    public let surfaceMessages: [JSONValue]
    public let sourceChunks: [SourceChunkDTO]

    public init(
        assessment: PublicAssessment,
        surfaceMessages: [JSONValue],
        sourceChunks: [SourceChunkDTO]
    ) {
        self.assessment = assessment
        self.surfaceMessages = surfaceMessages
        self.sourceChunks = sourceChunks
    }

    private enum CodingKeys: String, CodingKey {
        case assessment
        case surfaceMessages = "surface_messages"
        case sourceChunks = "source_chunks"
    }
}

public struct QuestionResult: Codable, Sendable, Equatable, Hashable {
    public let questionId: String
    public let correct: Bool
    public let selectedOptionId: String?
    public let numericValue: Double?
    public let correctOptionId: String?
    public let expectedNumeric: Double?
    public let explanation: String
    public let remediationStepId: String?

    public init(
        questionId: String,
        correct: Bool,
        selectedOptionId: String?,
        numericValue: Double?,
        correctOptionId: String?,
        expectedNumeric: Double?,
        explanation: String,
        remediationStepId: String?
    ) {
        self.questionId = questionId
        self.correct = correct
        self.selectedOptionId = selectedOptionId
        self.numericValue = numericValue
        self.correctOptionId = correctOptionId
        self.expectedNumeric = expectedNumeric
        self.explanation = explanation
        self.remediationStepId = remediationStepId
    }

    private enum CodingKeys: String, CodingKey {
        case questionId = "question_id"
        case correct
        case selectedOptionId = "selected_option_id"
        case numericValue = "numeric_value"
        case correctOptionId = "correct_option_id"
        case expectedNumeric = "expected_numeric"
        case explanation
        case remediationStepId = "remediation_step_id"
    }
}

public struct AssessmentResult: Codable, Sendable, Equatable, Hashable {
    public let assessmentId: String
    public let lessonId: String
    public let score: Double
    public let passed: Bool
    public let correctCount: Int
    public let totalCount: Int
    public let passThreshold: Double
    public let questionResults: [QuestionResult]
    public let remediationStepIds: [String]
    public let remediationSummary: String

    public init(
        assessmentId: String,
        lessonId: String,
        score: Double,
        passed: Bool,
        correctCount: Int,
        totalCount: Int,
        passThreshold: Double,
        questionResults: [QuestionResult],
        remediationStepIds: [String],
        remediationSummary: String
    ) {
        self.assessmentId = assessmentId
        self.lessonId = lessonId
        self.score = score
        self.passed = passed
        self.correctCount = correctCount
        self.totalCount = totalCount
        self.passThreshold = passThreshold
        self.questionResults = questionResults
        self.remediationStepIds = remediationStepIds
        self.remediationSummary = remediationSummary
    }

    private enum CodingKeys: String, CodingKey {
        case assessmentId = "assessment_id"
        case lessonId = "lesson_id"
        case score
        case passed
        case correctCount = "correct_count"
        case totalCount = "total_count"
        case passThreshold = "pass_threshold"
        case questionResults = "question_results"
        case remediationStepIds = "remediation_step_ids"
        case remediationSummary = "remediation_summary"
    }
}

public struct AssessmentGradeResponse: Codable, Sendable, Equatable, Hashable {
    public let result: AssessmentResult
    public let updatedState: LearnerCourseState
    public let nextLessonId: String?
    public let journey: CourseJourneySummary?
    public let persisted: Bool?

    public init(
        result: AssessmentResult,
        updatedState: LearnerCourseState,
        nextLessonId: String?,
        journey: CourseJourneySummary? = nil,
        persisted: Bool? = nil
    ) {
        self.result = result
        self.updatedState = updatedState
        self.nextLessonId = nextLessonId
        self.journey = journey
        self.persisted = persisted
    }

    private enum CodingKeys: String, CodingKey {
        case result
        case updatedState = "updated_state"
        case nextLessonId = "next_lesson_id"
        case journey
        case persisted
    }
}

// MARK: - Progress, Journey, Preferences & History Responses

public struct ProgressResponse: Codable, Sendable, Equatable, Hashable {
    public let persisted: Bool
    public let state: LearnerCourseState
    public let journey: CourseJourneySummary?
    public let storageBackend: StorageBackend?

    public init(
        persisted: Bool,
        state: LearnerCourseState,
        journey: CourseJourneySummary? = nil,
        storageBackend: StorageBackend? = nil
    ) {
        self.persisted = persisted
        self.state = state
        self.journey = journey
        self.storageBackend = storageBackend
    }

    private enum CodingKeys: String, CodingKey {
        case persisted
        case state
        case journey
        case storageBackend = "storage_backend"
    }
}

public struct JourneyResponse: Codable, Sendable, Equatable, Hashable {
    public let journey: CourseJourneySummary
    public let state: LearnerCourseState
    public let persisted: Bool
    public let storageBackend: StorageBackend

    public init(
        journey: CourseJourneySummary,
        state: LearnerCourseState,
        persisted: Bool,
        storageBackend: StorageBackend
    ) {
        self.journey = journey
        self.state = state
        self.persisted = persisted
        self.storageBackend = storageBackend
    }

    private enum CodingKeys: String, CodingKey {
        case journey
        case state
        case persisted
        case storageBackend = "storage_backend"
    }
}

public struct PreferencesResponse: Codable, Sendable, Equatable, Hashable {
    public let state: LearnerCourseState
    public let journey: CourseJourneySummary
    public let persisted: Bool

    public init(state: LearnerCourseState, journey: CourseJourneySummary, persisted: Bool) {
        self.state = state
        self.journey = journey
        self.persisted = persisted
    }
}

public struct CourseHistoryLessonDTO: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let title: String
    public let started: Bool
    public let finished: Bool
    public let mastered: Bool
    public let attempts: Int
    public let bestScore: Double
    public let lastScore: Double?

    public init(
        lessonId: String,
        title: String,
        started: Bool,
        finished: Bool,
        mastered: Bool,
        attempts: Int,
        bestScore: Double,
        lastScore: Double?
    ) {
        self.lessonId = lessonId
        self.title = title
        self.started = started
        self.finished = finished
        self.mastered = mastered
        self.attempts = attempts
        self.bestScore = bestScore
        self.lastScore = lastScore
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case title
        case started
        case finished
        case mastered
        case attempts
        case bestScore = "best_score"
        case lastScore = "last_score"
    }
}

public struct CourseHistoryAttemptDTO: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let title: String
    public let assessmentId: String
    public let submittedAt: String
    public let score: Double?
    public let maxScore: Double?
    public let passed: Bool?

    public init(
        lessonId: String,
        title: String,
        assessmentId: String,
        submittedAt: String,
        score: Double?,
        maxScore: Double?,
        passed: Bool?
    ) {
        self.lessonId = lessonId
        self.title = title
        self.assessmentId = assessmentId
        self.submittedAt = submittedAt
        self.score = score
        self.maxScore = maxScore
        self.passed = passed
    }

    private enum CodingKeys: String, CodingKey {
        case lessonId = "lesson_id"
        case title
        case assessmentId = "assessment_id"
        case submittedAt = "submitted_at"
        case score
        case maxScore = "max_score"
        case passed
    }
}

public struct CourseHistoryResponse: Codable, Sendable, Equatable, Hashable {
    public let lessons: [CourseHistoryLessonDTO]
    public let attempts: [CourseHistoryAttemptDTO]
    public let nextOffset: Int?

    public init(
        lessons: [CourseHistoryLessonDTO],
        attempts: [CourseHistoryAttemptDTO],
        nextOffset: Int?
    ) {
        self.lessons = lessons
        self.attempts = attempts
        self.nextOffset = nextOffset
    }

    private enum CodingKeys: String, CodingKey {
        case lessons
        case attempts
        case nextOffset = "next_offset"
    }
}

public struct HealthKeysConfiguredDTO: Codable, Sendable, Equatable, Hashable {
    public let pinecone: Bool
    public let lithosai: Bool

    public init(pinecone: Bool, lithosai: Bool) {
        self.pinecone = pinecone
        self.lithosai = lithosai
    }
}

public struct HealthResponseDTO: Codable, Sendable, Equatable, Hashable {
    public let status: String
    public let indexName: String
    public let namespace: String
    public let answerModel: String
    public let promptVersion: String
    public let keysConfigured: HealthKeysConfiguredDTO

    public init(
        status: String,
        indexName: String,
        namespace: String,
        answerModel: String,
        promptVersion: String,
        keysConfigured: HealthKeysConfiguredDTO
    ) {
        self.status = status
        self.indexName = indexName
        self.namespace = namespace
        self.answerModel = answerModel
        self.promptVersion = promptVersion
        self.keysConfigured = keysConfigured
    }

    private enum CodingKeys: String, CodingKey {
        case status
        case indexName = "index_name"
        case namespace
        case answerModel = "answer_model"
        case promptVersion = "prompt_version"
        case keysConfigured = "keys_configured"
    }
}

public struct MobileBootstrapResponse: Codable, Sendable, Equatable, Hashable {
    public let health: HealthResponseDTO
    public let catalog: CourseCatalogResponse
    public let journey: CourseJourneySummary
    public let state: LearnerCourseState
    public let persisted: Bool
    public let storageBackend: StorageBackend
    public let assetBaseUrl: String?

    public init(
        health: HealthResponseDTO,
        catalog: CourseCatalogResponse,
        journey: CourseJourneySummary,
        state: LearnerCourseState,
        persisted: Bool,
        storageBackend: StorageBackend,
        assetBaseUrl: String? = nil
    ) {
        self.health = health
        self.catalog = catalog
        self.journey = journey
        self.state = state
        self.persisted = persisted
        self.storageBackend = storageBackend
        self.assetBaseUrl = assetBaseUrl
    }

    private enum CodingKeys: String, CodingKey {
        case health
        case catalog
        case journey
        case state
        case persisted
        case storageBackend = "storage_backend"
        case assetBaseUrl = "asset_base_url"
    }
}
