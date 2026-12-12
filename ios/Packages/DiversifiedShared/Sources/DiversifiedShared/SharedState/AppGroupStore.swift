import Foundation

// MARK: - Shared App Group Models

/// Cached progress snapshot written by `DiversifiedApp` and read offline by `DiversifiedWidgetsExtension`.
public struct WidgetProgressSnapshot: Codable, Sendable, Equatable, Hashable {
    public let masteredLessons: Int
    public let totalLessons: Int
    public let completedCourses: Int
    public let totalCourses: Int
    public let currentCourseSlug: String?
    public let currentCourseTitle: String?
    public let currentLessonId: String?
    public let currentLessonTitle: String?
    public let currentLessonPercent: Int?
    public let streakCount: Int
    public let updatedAtEpochMs: Double

    public init(
        masteredLessons: Int,
        totalLessons: Int = CurriculumConstants.totalLessonCount,
        completedCourses: Int = 0,
        totalCourses: Int = CurriculumConstants.courseCount,
        currentCourseSlug: String? = nil,
        currentCourseTitle: String? = nil,
        currentLessonId: String? = nil,
        currentLessonTitle: String? = nil,
        currentLessonPercent: Int? = nil,
        streakCount: Int = 0,
        updatedAtEpochMs: Double = Date().timeIntervalSince1970 * 1000.0
    ) {
        self.masteredLessons = max(0, masteredLessons)
        self.totalLessons = max(1, totalLessons)
        self.completedCourses = max(0, completedCourses)
        self.totalCourses = max(1, totalCourses)
        self.currentCourseSlug = currentCourseSlug
        self.currentCourseTitle = currentCourseTitle
        self.currentLessonId = currentLessonId
        self.currentLessonTitle = currentLessonTitle
        self.currentLessonPercent = currentLessonPercent.map { min(100, max(0, $0)) }
        self.streakCount = max(0, streakCount)
        self.updatedAtEpochMs = updatedAtEpochMs
    }

    public init(from payload: WidgetSyncProgressPayload, fallbackStreakCount: Int = 0) {
        self.init(
            masteredLessons: payload.masteredLessons,
            totalLessons: max(1, payload.totalLessons),
            completedCourses: payload.completedCourses,
            totalCourses: max(1, payload.totalCourses),
            currentCourseSlug: payload.currentCourseSlug,
            currentCourseTitle: payload.currentCourseTitle,
            currentLessonId: payload.currentLessonId,
            currentLessonTitle: payload.currentLessonTitle,
            currentLessonPercent: payload.currentLessonPercent,
            streakCount: payload.streakCount ?? fallbackStreakCount,
            updatedAtEpochMs: payload.updatedAtEpochMs
        )
    }

    public var masteryFraction: Double {
        guard totalLessons > 0 else { return 0 }
        return min(1.0, max(0.0, Double(masteredLessons) / Double(totalLessons)))
    }
}

/// Active lesson metadata persisted in App Group defaults for relaunch restoration and Live Activity handoff.
public struct ActiveLessonMetadata: Codable, Sendable, Equatable, Hashable {
    public let courseSlug: String
    public let courseCode: String
    public let courseTitle: String
    public let lessonId: String
    public let lessonTitle: String
    public let stepIndex: Int
    public let totalSteps: Int
    public let activeStepId: String?
    public let progressPct: Int
    public let updatedAtEpochMs: Double

    public init(
        courseSlug: String,
        courseCode: String,
        courseTitle: String,
        lessonId: String,
        lessonTitle: String,
        stepIndex: Int,
        totalSteps: Int,
        activeStepId: String? = nil,
        progressPct: Int = 0,
        updatedAtEpochMs: Double = Date().timeIntervalSince1970 * 1000.0
    ) {
        self.courseSlug = courseSlug
        self.courseCode = courseCode
        self.courseTitle = courseTitle
        self.lessonId = lessonId
        self.lessonTitle = lessonTitle
        self.stepIndex = max(1, stepIndex)
        self.totalSteps = max(1, totalSteps)
        self.activeStepId = activeStepId
        self.progressPct = min(100, max(0, progressPct))
        self.updatedAtEpochMs = updatedAtEpochMs
    }
}

// MARK: - Thread-Safe App Group UserDefaults Wrapper

/// Thread-safe `UserDefaults` wrapper shared by `DiversifiedApp` and `DiversifiedWidgetsExtension`
/// via App Group `group.com.diversified.app` (with injectable `suiteName` for isolated unit tests).
public final class AppGroupStore: @unchecked Sendable {
    public static let defaultSuiteName: String = "group.com.diversified.app"
    public static let shared = AppGroupStore(suiteName: defaultSuiteName)

    public enum StorageKey: String, CaseIterable, Sendable {
        case widgetProgressSnapshot = "diversified.widgetProgressSnapshot"
        case pendingDeepLinkURL = "diversified.pendingDeepLinkURL"
        case activeLessonMetadata = "diversified.activeLessonMetadata"
        case offlineThemePreference = "diversified.offlineThemePreference"
        case studyStreakSnapshot = "diversified.studyStreakSnapshot"
    }

    public let suiteName: String
    private let lock = NSLock()
    private let defaults: UserDefaults

    public init(suiteName: String = defaultSuiteName) {
        self.suiteName = suiteName
        self.defaults = UserDefaults(suiteName: suiteName) ?? .standard
    }

    // MARK: - Widget Progress Snapshot

    public func saveWidgetSnapshot(_ snapshot: WidgetProgressSnapshot) {
        lock.withLock {
            guard let data = try? JSONEncoder().encode(snapshot) else { return }
            defaults.set(data, forKey: StorageKey.widgetProgressSnapshot.rawValue)
        }
    }

    public func loadWidgetSnapshot() -> WidgetProgressSnapshot? {
        lock.withLock {
            guard let data = defaults.data(forKey: StorageKey.widgetProgressSnapshot.rawValue) else {
                return nil
            }
            return try? JSONDecoder().decode(WidgetProgressSnapshot.self, from: data)
        }
    }

    // MARK: - Pending Deep Link URL (iOS 17 LiveActivityIntent Handoff)

    public func stagePendingDeepLink(_ url: URL) {
        lock.withLock {
            defaults.set(url.absoluteString, forKey: StorageKey.pendingDeepLinkURL.rawValue)
        }
    }

    public func peekPendingDeepLink() -> URL? {
        lock.withLock {
            guard let raw = defaults.string(forKey: StorageKey.pendingDeepLinkURL.rawValue) else {
                return nil
            }
            return URL(string: raw)
        }
    }

    @discardableResult
    public func consumePendingDeepLink() -> URL? {
        lock.withLock {
            let key = StorageKey.pendingDeepLinkURL.rawValue
            guard let raw = defaults.string(forKey: key), let url = URL(string: raw) else {
                defaults.removeObject(forKey: key)
                return nil
            }
            defaults.removeObject(forKey: key)
            return url
        }
    }

    // MARK: - Active Lesson Metadata

    public func saveActiveLesson(_ metadata: ActiveLessonMetadata) {
        lock.withLock {
            guard let data = try? JSONEncoder().encode(metadata) else { return }
            defaults.set(data, forKey: StorageKey.activeLessonMetadata.rawValue)
        }
    }

    public func loadActiveLesson() -> ActiveLessonMetadata? {
        lock.withLock {
            guard let data = defaults.data(forKey: StorageKey.activeLessonMetadata.rawValue) else {
                return nil
            }
            return try? JSONDecoder().decode(ActiveLessonMetadata.self, from: data)
        }
    }

    public func clearActiveLesson() {
        lock.withLock {
            defaults.removeObject(forKey: StorageKey.activeLessonMetadata.rawValue)
        }
    }

    // MARK: - Offline Theme

    public func saveOfflineTheme(_ preference: ThemePreference) {
        lock.withLock {
            defaults.set(preference.rawValue, forKey: StorageKey.offlineThemePreference.rawValue)
        }
    }

    public func loadOfflineTheme() -> ThemePreference {
        lock.withLock {
            guard let raw = defaults.string(forKey: StorageKey.offlineThemePreference.rawValue),
                  let preference = ThemePreference(rawValue: raw) else {
                return .system
            }
            return preference
        }
    }

    // MARK: - Generic Codable Helpers (Used by StudyStreakStore)

    public func saveCodable<T: Encodable>(_ value: T, forKey key: StorageKey) {
        lock.withLock {
            guard let data = try? JSONEncoder().encode(value) else { return }
            defaults.set(data, forKey: key.rawValue)
        }
    }

    public func loadCodable<T: Decodable>(_ type: T.Type, forKey key: StorageKey) -> T? {
        lock.withLock {
            guard let data = defaults.data(forKey: key.rawValue) else { return nil }
            return try? JSONDecoder().decode(type, from: data)
        }
    }

    public func removeValue(forKey key: StorageKey) {
        lock.withLock {
            defaults.removeObject(forKey: key.rawValue)
        }
    }

    // MARK: - Cleanup

    /// Clears learner-specific cached progress and active session state on sign-out or account deletion
    /// while preserving device theme preference.
    public func clearUserSessionData() {
        lock.withLock {
            defaults.removeObject(forKey: StorageKey.widgetProgressSnapshot.rawValue)
            defaults.removeObject(forKey: StorageKey.pendingDeepLinkURL.rawValue)
            defaults.removeObject(forKey: StorageKey.activeLessonMetadata.rawValue)
            defaults.removeObject(forKey: StorageKey.studyStreakSnapshot.rawValue)
        }
    }

    /// Removes every key managed by `AppGroupStore` (and clears persistent suite domain for test cleanup).
    public func resetAll() {
        lock.withLock {
            for key in StorageKey.allCases {
                defaults.removeObject(forKey: key.rawValue)
            }
            defaults.removePersistentDomain(forName: suiteName)
        }
    }
}
