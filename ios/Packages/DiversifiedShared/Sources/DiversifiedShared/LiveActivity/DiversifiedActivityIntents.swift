import Foundation

/// Platform-independent helper shared by `DiversifiedLiveActionIntent` (iOS) and macOS unit tests.
/// Builds the deep-link URL and stages it into `AppGroupStore` for iOS 17 foreground handoff.
public enum DiversifiedLiveActivityActionCoordinator: Sendable {
    @discardableResult
    public static func stageActionURL(
        courseSlug: String,
        lessonId: String,
        stepId: String? = nil,
        action: DeepLinkAction = .continueLesson,
        store: AppGroupStore = .shared
    ) -> URL {
        let targetURL = DeepLinkRouter.customSchemeURL(
            courseSlug: courseSlug,
            lessonId: lessonId,
            stepId: stepId,
            action: action
        )
        store.stagePendingDeepLink(targetURL)
        return targetURL
    }
}

#if canImport(AppIntents) && os(iOS)
import AppIntents
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Primary interactive Dynamic Island & Lock Screen action intent:
/// "Continue Lesson", "Quick Quiz", "Next Widget", and "Simpler Visual".
@available(iOS 17.0, *)
public struct DiversifiedLiveActionIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "Open Diversified Lesson Action"
    public static let description = IntentDescription(
        "Jump straight into your active Diversified lesson step, next visual model, or mastery quiz."
    )

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .foreground(.immediate) }
    #endif

    // Retained for iOS 17-18 runtimes where `supportedModes` is unavailable.
    public static let openAppWhenRun: Bool = true

    @Parameter(title: "Course Slug")
    public var courseSlug: String

    @Parameter(title: "Lesson ID")
    public var lessonId: String

    @Parameter(title: "Step ID")
    public var stepId: String?

    @Parameter(title: "Action")
    public var actionRaw: String

    public init() {
        self.courseSlug = ""
        self.lessonId = ""
        self.stepId = nil
        self.actionRaw = DeepLinkAction.continueLesson.rawValue
    }

    public init(
        courseSlug: String,
        lessonId: String,
        stepId: String? = nil,
        action: DeepLinkAction = .continueLesson
    ) {
        self.courseSlug = courseSlug
        self.lessonId = lessonId
        self.stepId = stepId
        self.actionRaw = action.rawValue
    }

    @MainActor
    public func perform() async throws -> some IntentResult & OpensIntent {
        let action = DeepLinkAction.parse(actionRaw) ?? .continueLesson
        let targetURL = DiversifiedLiveActivityActionCoordinator.stageActionURL(
            courseSlug: courseSlug,
            lessonId: lessonId,
            stepId: stepId,
            action: action
        )

        if #available(iOS 18.0, *) {
            return .result(opensIntent: OpenURLIntent(targetURL))
        } else {
            // On iOS 17, `openAppWhenRun` brings DiversifiedApp to the foreground, where
            // `scenePhase == .active` consumes `AppGroupStore.shared.consumePendingDeepLink()`.
            return .result(opensIntent: OpenDiversifiedAppFallbackIntent())
        }
    }
}

/// Pure-background LiveActivityIntent letting learners dismiss an idle or mastered Live Activity
/// directly from the Lock Screen or Expanded Dynamic Island without waking the full app UI.
@available(iOS 17.0, *)
public struct DismissDiversifiedActivityIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "Dismiss Study Session"
    public static let description = IntentDescription("End the active Diversified study Live Activity.")

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .background }
    #endif

    public static let openAppWhenRun: Bool = false

    @Parameter(title: "Lesson ID")
    public var lessonId: String

    public init() {
        self.lessonId = ""
    }

    public init(lessonId: String) {
        self.lessonId = lessonId
    }

    public func perform() async throws -> some IntentResult {
        #if canImport(ActivityKit)
        for activity in Activity<DiversifiedLessonAttributes>.activities
            where lessonId.isEmpty || activity.attributes.lessonId == lessonId {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        #endif
        return .result()
    }
}

/// Minimal iOS 17 fallback intent used when `OpenURLIntent` (iOS 18+) is unavailable.
@available(iOS 17.0, *)
public struct OpenDiversifiedAppFallbackIntent: AppIntent {
    public static let title: LocalizedStringResource = "Open Diversified"
    public static let openAppWhenRun: Bool = true

    public init() {}

    public func perform() async throws -> some IntentResult {
        .result()
    }
}
#endif
