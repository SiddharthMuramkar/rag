import AppIntents
import DiversifiedShared
import Foundation

/// Opens any of Diversified's 7 Damodaran courses directly via Siri or Shortcuts.
public struct OpenCourseIntent: AppIntent {
    public static let title: LocalizedStringResource = "Open Course"
    public static let description = IntentDescription(
        "Jump straight into one of Diversified's 7 finance courses."
    )

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .foreground(.immediate) }
    #endif

    public static let openAppWhenRun: Bool = true

    @Parameter(title: "Course")
    public var course: CourseEntity

    public init() {}

    public init(course: CourseEntity) {
        self.course = course
    }

    public static var parameterSummary: some ParameterSummary {
        Summary("Open \(\.$course) in Diversified")
    }

    @MainActor
    public func perform() async throws -> some IntentResult & OpensIntent {
        let targetURL = DeepLinkRouter.customSchemeURL(courseSlug: course.slug)
        AppGroupStore.shared.stagePendingDeepLink(targetURL)

        if #available(iOS 18.0, *) {
            return .result(opensIntent: OpenURLIntent(targetURL))
        } else {
            return .result(opensIntent: OpenDiversifiedAppFallbackIntent())
        }
    }
}
