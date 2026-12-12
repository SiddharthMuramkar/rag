import AppIntents
import DiversifiedShared
import Foundation

/// Deep-links directly into the learner's active or next recommended Diversified lesson.
public struct ContinueLessonIntent: AppIntent {
    public static let title: LocalizedStringResource = "Continue Lesson"
    public static let description = IntentDescription(
        "Resume your current or next recommended finance lesson in Diversified."
    )

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .foreground(.immediate) }
    #endif

    public static let openAppWhenRun: Bool = true

    @Parameter(title: "Lesson")
    public var lesson: LessonEntity?

    public init() {}

    public init(lesson: LessonEntity?) {
        self.lesson = lesson
    }

    @MainActor
    public func perform() async throws -> some IntentResult & OpensIntent {
        let targetURL: URL
        if let lesson {
            targetURL = DeepLinkRouter.customSchemeURL(
                courseSlug: lesson.courseSlug,
                lessonId: lesson.id,
                action: .continueLesson
            )
        } else if let active = AppGroupStore.shared.loadActiveLesson() {
            targetURL = DeepLinkRouter.customSchemeURL(
                courseSlug: active.courseSlug,
                lessonId: active.lessonId,
                stepId: active.activeStepId,
                action: .continueLesson
            )
        } else if let snapshot = AppGroupStore.shared.loadWidgetSnapshot(),
                  let courseSlug = snapshot.currentCourseSlug,
                  !courseSlug.isEmpty {
            targetURL = DeepLinkRouter.customSchemeURL(
                courseSlug: courseSlug,
                lessonId: snapshot.currentLessonId,
                action: .continueLesson
            )
        } else {
            targetURL = URL(string: "diversified://learn")!
        }

        AppGroupStore.shared.stagePendingDeepLink(targetURL)

        if #available(iOS 18.0, *) {
            return .result(opensIntent: OpenURLIntent(targetURL))
        } else {
            return .result(opensIntent: OpenDiversifiedAppFallbackIntent())
        }
    }
}
