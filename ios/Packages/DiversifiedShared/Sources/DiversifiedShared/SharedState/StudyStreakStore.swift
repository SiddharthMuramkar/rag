import Foundation

/// Persisted snapshot of a learner's daily study streak and active session timer.
public struct StudyStreakSnapshot: Codable, Sendable, Equatable, Hashable {
    public let currentStreak: Int
    public let longestStreak: Int
    public let totalStudyDays: Int
    /// Canonical `YYYY-MM-DD` date key evaluated in the learner's local timezone at study time.
    public let lastStudyDayKey: String?
    /// Unix epoch seconds when the active study session began (powers Live Activity `Text(..., style: .timer)`).
    public let activeSessionStartedAtEpoch: TimeInterval?

    public static let empty = StudyStreakSnapshot(
        currentStreak: 0,
        longestStreak: 0,
        totalStudyDays: 0,
        lastStudyDayKey: nil,
        activeSessionStartedAtEpoch: nil
    )

    public init(
        currentStreak: Int,
        longestStreak: Int,
        totalStudyDays: Int,
        lastStudyDayKey: String?,
        activeSessionStartedAtEpoch: TimeInterval? = nil
    ) {
        self.currentStreak = max(0, currentStreak)
        self.longestStreak = max(self.currentStreak, max(0, longestStreak))
        self.totalStudyDays = max(0, totalStudyDays)
        self.lastStudyDayKey = lastStudyDayKey
        self.activeSessionStartedAtEpoch = activeSessionStartedAtEpoch
    }
}

/// Calendar-aware daily study streak & session clock tracker backed by `AppGroupStore`.
///
/// Guarantees:
/// - Same calendar day is strictly idempotent (multiple lessons in one day never double-increment).
/// - Consecutive calendar days increment `currentStreak` by 1 (DST-safe via `Calendar.date(byAdding: .day, ...)`).
/// - Gaps > 1 calendar day reset `currentStreak` to 1 while retaining `longestStreak`.
/// - Past dates / clock skew never corrupt or decrement an existing streak.
/// - Safe across timezones and leap-year / year-end boundaries.
public final class StudyStreakStore: @unchecked Sendable {
    private let store: AppGroupStore
    private let lock = NSLock()

    public init(store: AppGroupStore = .shared) {
        self.store = store
    }

    public func currentSnapshot() -> StudyStreakSnapshot {
        lock.withLock {
            store.loadCodable(StudyStreakSnapshot.self, forKey: .studyStreakSnapshot) ?? .empty
        }
    }

    /// Records study activity on `date` in `timeZone`, updating streak counters atomically.
    @discardableResult
    public func recordStudyActivity(
        at date: Date = Date(),
        timeZone: TimeZone = .current
    ) -> StudyStreakSnapshot {
        lock.withLock {
            let existing = store.loadCodable(StudyStreakSnapshot.self, forKey: .studyStreakSnapshot) ?? .empty
            let calendar = Self.gregorianCalendar(timeZone: timeZone)
            let todayComponents = calendar.dateComponents([.year, .month, .day], from: date)
            let todayKey = Self.dayKey(from: todayComponents)

            guard let lastKey = existing.lastStudyDayKey,
                  let lastDate = Self.startOfDay(forKey: lastKey, calendar: calendar),
                  let todayDate = Self.startOfDay(forKey: todayKey, calendar: calendar) else {
                let initial = StudyStreakSnapshot(
                    currentStreak: 1,
                    longestStreak: max(existing.longestStreak, 1),
                    totalStudyDays: existing.totalStudyDays + 1,
                    lastStudyDayKey: todayKey,
                    activeSessionStartedAtEpoch: existing.activeSessionStartedAtEpoch
                )
                store.saveCodable(initial, forKey: .studyStreakSnapshot)
                return initial
            }

            // Same calendar day -> strictly idempotent.
            if todayKey == lastKey {
                return existing
            }

            // Clock skew / traveling west to an earlier local calendar day -> preserve streak without corrupting.
            if todayDate < lastDate {
                return existing
            }

            // Check exact next calendar day via Gregorian calendar math (immune to 23h/25h DST days).
            let nextDayAfterLast = calendar.date(byAdding: .day, value: 1, to: lastDate)
            let isConsecutive = nextDayAfterLast.map { calendar.isDate($0, inSameDayAs: todayDate) } ?? false

            let newCurrent = isConsecutive ? existing.currentStreak + 1 : 1
            let updated = StudyStreakSnapshot(
                currentStreak: newCurrent,
                longestStreak: max(existing.longestStreak, newCurrent),
                totalStudyDays: existing.totalStudyDays + 1,
                lastStudyDayKey: todayKey,
                activeSessionStartedAtEpoch: existing.activeSessionStartedAtEpoch
            )
            store.saveCodable(updated, forKey: .studyStreakSnapshot)
            return updated
        }
    }

    /// Returns the active streak count as of `date` in `timeZone` (`0` if more than 1 calendar day has elapsed).
    public func effectiveCurrentStreak(
        asOf date: Date = Date(),
        timeZone: TimeZone = .current
    ) -> Int {
        lock.withLock {
            let existing = store.loadCodable(StudyStreakSnapshot.self, forKey: .studyStreakSnapshot) ?? .empty
            guard existing.currentStreak > 0, let lastKey = existing.lastStudyDayKey else {
                return 0
            }
            let calendar = Self.gregorianCalendar(timeZone: timeZone)
            let todayComponents = calendar.dateComponents([.year, .month, .day], from: date)
            let todayKey = Self.dayKey(from: todayComponents)

            if todayKey == lastKey {
                return existing.currentStreak
            }
            guard let lastDate = Self.startOfDay(forKey: lastKey, calendar: calendar),
                  let todayDate = Self.startOfDay(forKey: todayKey, calendar: calendar) else {
                return 0
            }
            if todayDate < lastDate {
                return existing.currentStreak
            }
            let nextDayAfterLast = calendar.date(byAdding: .day, value: 1, to: lastDate)
            if let nextDayAfterLast, calendar.isDate(nextDayAfterLast, inSameDayAs: todayDate) {
                return existing.currentStreak
            }
            return 0
        }
    }

    /// Marks the start of a study session (returning Unix epoch seconds) if none is currently running.
    @discardableResult
    public func startSessionIfNeeded(at date: Date = Date()) -> TimeInterval {
        lock.withLock {
            let existing = store.loadCodable(StudyStreakSnapshot.self, forKey: .studyStreakSnapshot) ?? .empty
            if let started = existing.activeSessionStartedAtEpoch {
                return started
            }
            let epoch = date.timeIntervalSince1970
            let updated = StudyStreakSnapshot(
                currentStreak: existing.currentStreak,
                longestStreak: existing.longestStreak,
                totalStudyDays: existing.totalStudyDays,
                lastStudyDayKey: existing.lastStudyDayKey,
                activeSessionStartedAtEpoch: epoch
            )
            store.saveCodable(updated, forKey: .studyStreakSnapshot)
            return epoch
        }
    }

    /// Clears the active study session clock while retaining the learner's streak history.
    public func endSession() {
        lock.withLock {
            let existing = store.loadCodable(StudyStreakSnapshot.self, forKey: .studyStreakSnapshot) ?? .empty
            let updated = StudyStreakSnapshot(
                currentStreak: existing.currentStreak,
                longestStreak: existing.longestStreak,
                totalStudyDays: existing.totalStudyDays,
                lastStudyDayKey: existing.lastStudyDayKey,
                activeSessionStartedAtEpoch: nil
            )
            store.saveCodable(updated, forKey: .studyStreakSnapshot)
        }
    }

    public func reset() {
        lock.withLock {
            store.removeValue(forKey: .studyStreakSnapshot)
        }
    }

    // MARK: - Calendar Helpers

    public static func gregorianCalendar(timeZone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }

    public static func dayKey(from components: DateComponents) -> String {
        let year = components.year ?? 1970
        let month = components.month ?? 1
        let day = components.day ?? 1
        return String(format: "%04d-%02d-%02d", year, month, day)
    }

    public static func dayKey(for date: Date, timeZone: TimeZone = .current) -> String {
        let calendar = gregorianCalendar(timeZone: timeZone)
        return dayKey(from: calendar.dateComponents([.year, .month, .day], from: date))
    }

    private static func startOfDay(forKey key: String, calendar: Calendar) -> Date? {
        let parts = key.split(separator: "-")
        guard parts.count == 3,
              let year = Int(parts[0]),
              let month = Int(parts[1]),
              let day = Int(parts[2]) else {
            return nil
        }
        var components = DateComponents()
        components.calendar = calendar
        components.timeZone = calendar.timeZone
        components.year = year
        components.month = month
        components.day = day
        components.hour = 0
        components.minute = 0
        components.second = 0
        return calendar.date(from: components)
    }
}
