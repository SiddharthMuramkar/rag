import AppIntents
import DiversifiedShared
import Foundation

/// Background Siri & Shortcuts intent returning spoken and visual mastery progress
/// directly from `AppGroupStore` without opening the app.
public struct CheckMasteryProgressIntent: AppIntent {
    public static let title: LocalizedStringResource = "Check Mastery Progress"
    public static let description = IntentDescription(
        "Hear how many Diversified lessons and courses you have mastered and your current study streak."
    )

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    public static var supportedModes: IntentModes { .background }
    #endif

    public static let openAppWhenRun: Bool = false

    public init() {}

    public func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
        let store = AppGroupStore.shared
        let snapshot = store.loadWidgetSnapshot()
        let streak = StudyStreakStore(store: store).effectiveCurrentStreak()

        let mastered = snapshot?.masteredLessons ?? 0
        let total = snapshot?.totalLessons ?? CurriculumConstants.totalLessonCount
        let completedCourses = snapshot?.completedCourses ?? 0
        let totalCourses = snapshot?.totalCourses ?? CurriculumConstants.courseCount

        let percentage = total > 0 ? Int((Double(mastered) / Double(total) * 100.0).rounded()) : 0
        let streakSuffix = streak > 0 ? " You are on a \(streak)-day study streak." : ""
        let nextLessonSuffix: String
        if let title = snapshot?.currentLessonTitle, !title.isEmpty {
            nextLessonSuffix = " Next up: \(title)."
        } else {
            nextLessonSuffix = ""
        }

        let summary = "You have mastered \(mastered) of \(total) lessons (\(percentage)%) and completed \(completedCourses) of \(totalCourses) courses.\(streakSuffix)\(nextLessonSuffix)"
        return .result(value: summary, dialog: IntentDialog(stringLiteral: summary))
    }
}
