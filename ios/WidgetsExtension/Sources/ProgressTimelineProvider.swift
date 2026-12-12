import DiversifiedShared
import Foundation
import WidgetKit

/// Timeline entry powering `MasteryProgressWidget` across Home Screen and Lock Screen families.
public struct MasteryProgressEntry: TimelineEntry, Sendable {
    public let date: Date
    public let snapshot: WidgetProgressSnapshot
    public let activeLesson: ActiveLessonMetadata?
    public let isPlaceholder: Bool

    public init(
        date: Date,
        snapshot: WidgetProgressSnapshot,
        activeLesson: ActiveLessonMetadata? = nil,
        isPlaceholder: Bool = false
    ) {
        self.date = date
        self.snapshot = snapshot
        self.activeLesson = activeLesson
        self.isPlaceholder = isPlaceholder
    }

    /// Resolved course slug to resume when tapping the widget or Continue button.
    public var resumeCourseSlug: String {
        if let slug = activeLesson?.courseSlug, !slug.isEmpty {
            return slug
        }
        if let slug = snapshot.currentCourseSlug, !slug.isEmpty {
            return slug
        }
        return "accounting"
    }

    /// Resolved lesson identifier to resume (defaults to Course 1, Lesson 1 for new learners).
    public var resumeLessonId: String {
        if let id = activeLesson?.lessonId, !id.isEmpty {
            return id
        }
        if let id = snapshot.currentLessonId, !id.isEmpty {
            return id
        }
        return "acc-01-financial-statements-overview"
    }

    /// Optional active step identifier for exact mid-lesson continuation.
    public var resumeStepId: String? {
        activeLesson?.activeStepId
    }

    /// Display course label for the active or recommended lesson.
    public var resumeCourseTitle: String {
        if let title = activeLesson?.courseTitle, !title.isEmpty {
            return title
        }
        if let title = snapshot.currentCourseTitle, !title.isEmpty {
            return title
        }
        return "Accounting"
    }

    /// Display lesson title for the active or recommended lesson.
    public var resumeLessonTitle: String {
        if let title = activeLesson?.lessonTitle, !title.isEmpty {
            return title
        }
        if let title = snapshot.currentLessonTitle, !title.isEmpty {
            return title
        }
        return "Financial Statements: The Language of Business"
    }

    /// Deep-link URL for tapping anywhere on the widget surface.
    public var deepLinkURL: URL {
        DeepLinkRouter.customSchemeURL(
            courseSlug: resumeCourseSlug,
            lessonId: resumeLessonId,
            stepId: resumeStepId,
            action: .continueLesson
        )
    }

    public static func samplePlaceholder(at date: Date = Date()) -> MasteryProgressEntry {
        let sampleSnapshot = WidgetProgressSnapshot(
            masteredLessons: 12,
            totalLessons: CurriculumConstants.totalLessonCount,
            completedCourses: 2,
            totalCourses: CurriculumConstants.courseCount,
            currentCourseSlug: "valuation",
            currentCourseTitle: "Valuation",
            currentLessonId: "val-01-intrinsic-value-narrative-numbers",
            currentLessonTitle: "Intrinsic Value: Narrative & Numbers",
            currentLessonPercent: 50,
            streakCount: 5,
            updatedAtEpochMs: date.timeIntervalSince1970 * 1000.0
        )
        return MasteryProgressEntry(
            date: date,
            snapshot: sampleSnapshot,
            activeLesson: nil,
            isPlaceholder: true
        )
    }
}

/// Offline-first `TimelineProvider` backed exclusively by `AppGroupStore` (`group.com.diversified.app`).
/// Never performs network I/O so Home & Lock Screen widgets refresh instantaneously even in airplane mode.
public struct ProgressTimelineProvider: TimelineProvider, Sendable {
    private let store: AppGroupStore

    public init(store: AppGroupStore = .shared) {
        self.store = store
    }

    public func placeholder(in context: Context) -> MasteryProgressEntry {
        MasteryProgressEntry.samplePlaceholder()
    }

    public func getSnapshot(in context: Context, completion: @escaping (MasteryProgressEntry) -> Void) {
        if context.isPreview, store.loadWidgetSnapshot() == nil {
            completion(MasteryProgressEntry.samplePlaceholder())
            return
        }
        completion(loadCurrentEntry(at: Date()))
    }

    public func getTimeline(in context: Context, completion: @escaping (Timeline<MasteryProgressEntry>) -> Void) {
        let now = Date()
        let entry = loadCurrentEntry(at: now)
        // Refresh every 30 minutes to keep daily streak rollovers fresh; immediate reloads are pushed
        // via `WidgetCenter.shared.reloadTimelines(ofKind:)` when the learner masters a lesson.
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 30, to: now) ?? now.addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }

    private func loadCurrentEntry(at date: Date) -> MasteryProgressEntry {
        let streakStore = StudyStreakStore(store: store)
        let activeStreak = streakStore.effectiveCurrentStreak(asOf: date)
        let activeLesson = store.loadActiveLesson()

        if let stored = store.loadWidgetSnapshot() {
            let mergedSnapshot = WidgetProgressSnapshot(
                masteredLessons: stored.masteredLessons,
                totalLessons: stored.totalLessons,
                completedCourses: stored.completedCourses,
                totalCourses: stored.totalCourses,
                currentCourseSlug: stored.currentCourseSlug ?? activeLesson?.courseSlug,
                currentCourseTitle: stored.currentCourseTitle ?? activeLesson?.courseTitle,
                currentLessonId: stored.currentLessonId ?? activeLesson?.lessonId,
                currentLessonTitle: stored.currentLessonTitle ?? activeLesson?.lessonTitle,
                currentLessonPercent: stored.currentLessonPercent ?? activeLesson?.progressPct,
                streakCount: max(stored.streakCount, activeStreak),
                updatedAtEpochMs: stored.updatedAtEpochMs
            )
            return MasteryProgressEntry(
                date: date,
                snapshot: mergedSnapshot,
                activeLesson: activeLesson,
                isPlaceholder: false
            )
        }

        let fallbackSnapshot = WidgetProgressSnapshot(
            masteredLessons: 0,
            totalLessons: CurriculumConstants.totalLessonCount,
            completedCourses: 0,
            totalCourses: CurriculumConstants.courseCount,
            currentCourseSlug: activeLesson?.courseSlug ?? "accounting",
            currentCourseTitle: activeLesson?.courseTitle ?? "Accounting",
            currentLessonId: activeLesson?.lessonId ?? "acc-01-financial-statements-overview",
            currentLessonTitle: activeLesson?.lessonTitle ?? "Financial Statements: The Language of Business",
            currentLessonPercent: activeLesson?.progressPct ?? 0,
            streakCount: activeStreak,
            updatedAtEpochMs: date.timeIntervalSince1970 * 1000.0
        )
        return MasteryProgressEntry(
            date: date,
            snapshot: fallbackSnapshot,
            activeLesson: activeLesson,
            isPlaceholder: false
        )
    }
}
