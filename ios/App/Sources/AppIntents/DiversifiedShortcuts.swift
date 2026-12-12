import AppIntents
import Foundation

/// Registers Siri Shortcuts and Spotlight actions for Diversified.
public struct DiversifiedShortcuts: AppShortcutsProvider {
    public static var shortcutTileColor: ShortcutTileColor { .blue }

    public static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ContinueLessonIntent(),
            phrases: [
                "Continue lesson in \(.applicationName)",
                "Resume studying in \(.applicationName)",
                "Open my active lesson in \(.applicationName)",
            ],
            shortTitle: "Continue Lesson",
            systemImageName: "play.circle.fill"
        )

        AppShortcut(
            intent: OpenCourseIntent(),
            phrases: [
                "Open \(\.$course) in \(.applicationName)",
                "Study \(\.$course) in \(.applicationName)",
            ],
            shortTitle: "Open Course",
            systemImageName: "graduationcap.fill"
        )

        AppShortcut(
            intent: CheckMasteryProgressIntent(),
            phrases: [
                "Check mastery progress in \(.applicationName)",
                "How many lessons have I mastered in \(.applicationName)",
            ],
            shortTitle: "Mastery Progress",
            systemImageName: "checkmark.seal.fill"
        )

        AppShortcut(
            intent: QuickWaccIntent(),
            phrases: [
                "Calculate WACC in \(.applicationName)",
                "Run cost of capital calculator in \(.applicationName)",
            ],
            shortTitle: "Calculate WACC",
            systemImageName: "function"
        )
    }
}
