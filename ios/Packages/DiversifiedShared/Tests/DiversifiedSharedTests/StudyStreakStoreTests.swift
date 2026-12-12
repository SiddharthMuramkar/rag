import Foundation
import Testing
@testable import DiversifiedShared

@Suite("StudyStreakStoreTests")
struct StudyStreakStoreTests {
    private func withIsolatedStores(_ body: (AppGroupStore, StudyStreakStore) throws -> Void) throws {
        let suiteName = "group.com.diversified.test.\(UUID().uuidString)"
        let appGroupStore = AppGroupStore(suiteName: suiteName)
        let streakStore = StudyStreakStore(store: appGroupStore)
        defer { appGroupStore.resetAll() }
        try body(appGroupStore, streakStore)
    }

    private func makeDate(
        year: Int,
        month: Int,
        day: Int,
        hour: Int = 12,
        minute: Int = 0,
        timeZone: TimeZone
    ) throws -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        var components = DateComponents()
        components.calendar = calendar
        components.timeZone = timeZone
        components.year = year
        components.month = month
        components.day = day
        components.hour = hour
        components.minute = minute
        return try #require(calendar.date(from: components))
    }

    @Test("Same day is idempotent, consecutive days increment, gap > 1 day resets to 1")
    func sameDayIsIdempotentConsecutiveIncrementsAndGapResets() throws {
        try withIsolatedStores { _, streakStore in
            let utc = try #require(TimeZone(identifier: "UTC"))

            let day1Morning = try makeDate(year: 2026, month: 5, day: 10, hour: 8, timeZone: utc)
            let day1Evening = try makeDate(year: 2026, month: 5, day: 10, hour: 23, minute: 45, timeZone: utc)
            let day2 = try makeDate(year: 2026, month: 5, day: 11, hour: 7, timeZone: utc)
            let day3 = try makeDate(year: 2026, month: 5, day: 12, hour: 19, timeZone: utc)
            let day4 = try makeDate(year: 2026, month: 5, day: 13, hour: 15, timeZone: utc)
            let day5AfterGap = try makeDate(year: 2026, month: 5, day: 14, hour: 9, timeZone: utc)

            let s1 = streakStore.recordStudyActivity(at: day1Morning, timeZone: utc)
            #expect(s1.currentStreak == 1)
            #expect(s1.longestStreak == 1)
            #expect(s1.totalStudyDays == 1)
            #expect(s1.lastStudyDayKey == "2026-05-10")

            // Same day again -> idempotent.
            let s1Repeat = streakStore.recordStudyActivity(at: day1Evening, timeZone: utc)
            #expect(s1Repeat == s1)

            // Consecutive day 2 -> +1.
            let s2 = streakStore.recordStudyActivity(at: day2, timeZone: utc)
            #expect(s2.currentStreak == 2)
            #expect(s2.longestStreak == 2)
            #expect(s2.totalStudyDays == 2)
            #expect(s2.lastStudyDayKey == "2026-05-11")

            // Consecutive day 3 -> +1.
            let s3 = streakStore.recordStudyActivity(at: day3, timeZone: utc)
            #expect(s3.currentStreak == 3)
            #expect(s3.longestStreak == 3)
            #expect(s3.totalStudyDays == 3)

            // Effective streak stays 3 on day 3 and day 4, drops to 0 on day 5 before studying.
            #expect(streakStore.effectiveCurrentStreak(asOf: day3, timeZone: utc) == 3)
            #expect(streakStore.effectiveCurrentStreak(asOf: day4, timeZone: utc) == 3)
            #expect(streakStore.effectiveCurrentStreak(asOf: day5AfterGap, timeZone: utc) == 0)

            // Studying after a >1-day gap resets currentStreak to 1 while retaining longestStreak == 3.
            let s5 = streakStore.recordStudyActivity(at: day5AfterGap, timeZone: utc)
            #expect(s5.currentStreak == 1)
            #expect(s5.longestStreak == 3)
            #expect(s5.totalStudyDays == 4)
            #expect(s5.lastStudyDayKey == "2026-05-14")
        }
    }

    @Test("DST transitions, leap year, and timezone shifts stay calendar-accurate")
    func dstLeapYearAndTimezoneBoundaries() throws {
        try withIsolatedStores { _, streakStore in
            let ny = try #require(TimeZone(identifier: "America/New_York"))
            let tokyo = try #require(TimeZone(identifier: "Asia/Tokyo"))
            let utc = try #require(TimeZone(identifier: "UTC"))

            // Spring-forward DST weekend in New York (2026-03-08 has 23 hours).
            let preDST = try makeDate(year: 2026, month: 3, day: 7, hour: 23, minute: 30, timeZone: ny)
            let dstDay = try makeDate(year: 2026, month: 3, day: 8, hour: 9, timeZone: ny)
            let postDST = try makeDate(year: 2026, month: 3, day: 9, hour: 9, timeZone: ny)

            #expect(streakStore.recordStudyActivity(at: preDST, timeZone: ny).currentStreak == 1)
            #expect(streakStore.recordStudyActivity(at: dstDay, timeZone: ny).currentStreak == 2)
            #expect(streakStore.recordStudyActivity(at: postDST, timeZone: ny).currentStreak == 3)

            // Fall-back DST weekend (2026-11-01 has 25 hours).
            streakStore.reset()
            let preFall = try makeDate(year: 2026, month: 10, day: 31, hour: 22, timeZone: ny)
            let fallDay = try makeDate(year: 2026, month: 11, day: 1, hour: 12, timeZone: ny)
            let postFall = try makeDate(year: 2026, month: 11, day: 2, hour: 8, timeZone: ny)

            #expect(streakStore.recordStudyActivity(at: preFall, timeZone: ny).currentStreak == 1)
            #expect(streakStore.recordStudyActivity(at: fallDay, timeZone: ny).currentStreak == 2)
            #expect(streakStore.recordStudyActivity(at: postFall, timeZone: ny).currentStreak == 3)

            // Leap-year boundary: 2024-02-28 -> 2024-02-29 -> 2024-03-01.
            streakStore.reset()
            #expect(streakStore.recordStudyActivity(at: try makeDate(year: 2024, month: 2, day: 28, timeZone: utc), timeZone: utc).currentStreak == 1)
            #expect(streakStore.recordStudyActivity(at: try makeDate(year: 2024, month: 2, day: 29, timeZone: utc), timeZone: utc).currentStreak == 2)
            #expect(streakStore.recordStudyActivity(at: try makeDate(year: 2024, month: 3, day: 1, timeZone: utc), timeZone: utc).currentStreak == 3)

            // Timezone shift: Tokyo 00:30 on June 2 is still June 1 in New York (westward travel preserves streak).
            streakStore.reset()
            let tokyoJune2 = try makeDate(year: 2026, month: 6, day: 2, hour: 0, minute: 30, timeZone: tokyo)
            let first = streakStore.recordStudyActivity(at: tokyoJune2, timeZone: tokyo)
            #expect(first.lastStudyDayKey == "2026-06-02")
            #expect(first.currentStreak == 1)

            let westward = streakStore.recordStudyActivity(at: tokyoJune2, timeZone: ny)
            #expect(westward == first)
        }
    }

    @Test("AppGroupStore persists widget snapshot, active lesson, pending deep link, and offline theme")
    func sessionClockAndAppGroupStorePersistence() throws {
        try withIsolatedStores { appGroupStore, streakStore in
            let start = Date(timeIntervalSince1970: 1_765_520_000)
            let later = Date(timeIntervalSince1970: 1_765_520_600)

            #expect(streakStore.startSessionIfNeeded(at: start) == start.timeIntervalSince1970)
            #expect(streakStore.startSessionIfNeeded(at: later) == start.timeIntervalSince1970)
            streakStore.endSession()
            #expect(streakStore.currentSnapshot().activeSessionStartedAtEpoch == nil)

            let snapshot = WidgetProgressSnapshot(
                masteredLessons: 15,
                totalLessons: 45,
                completedCourses: 2,
                totalCourses: 7,
                currentCourseSlug: "valuation",
                currentCourseTitle: "Valuation",
                currentLessonId: "val-01-dcf-intuition",
                currentLessonTitle: "DCF Intuition",
                currentLessonPercent: 75,
                streakCount: 4,
                updatedAtEpochMs: 1_765_520_000_000
            )
            appGroupStore.saveWidgetSnapshot(snapshot)
            #expect(appGroupStore.loadWidgetSnapshot() == snapshot)
            #expect(abs(snapshot.masteryFraction - (15.0 / 45.0)) <= 1e-12)

            let activeLesson = ActiveLessonMetadata(
                courseSlug: "valuation",
                courseCode: "VAL-301",
                courseTitle: "Valuation",
                lessonId: "val-01-dcf-intuition",
                lessonTitle: "DCF Intuition",
                stepIndex: 2,
                totalSteps: 4,
                activeStepId: "val-01-dcf-intuition--s2",
                progressPct: 50,
                updatedAtEpochMs: 1_765_520_000_000
            )
            appGroupStore.saveActiveLesson(activeLesson)
            #expect(appGroupStore.loadActiveLesson() == activeLesson)

            let deepLink = try #require(URL(string: "diversified://learn/valuation?lesson=val-01-dcf-intuition&action=continue_lesson"))
            appGroupStore.stagePendingDeepLink(deepLink)
            #expect(appGroupStore.peekPendingDeepLink() == deepLink)
            #expect(appGroupStore.consumePendingDeepLink() == deepLink)
            #expect(appGroupStore.peekPendingDeepLink() == nil)

            appGroupStore.saveOfflineTheme(.dark)
            #expect(appGroupStore.loadOfflineTheme() == .dark)

            appGroupStore.clearUserSessionData()
            #expect(appGroupStore.loadWidgetSnapshot() == nil)
            #expect(appGroupStore.loadActiveLesson() == nil)
            #expect(streakStore.currentSnapshot() == .empty)
            #expect(appGroupStore.loadOfflineTheme() == .dark)
        }
    }

    @Test("AppGroupStore and StudyStreakStore handle concurrent writes safely")
    func threadSafeConcurrentWrites() throws {
        try withIsolatedStores { store, streak in
            let baseDate = Date(timeIntervalSince1970: 1_765_520_000)
            let utc = try #require(TimeZone(secondsFromGMT: 0))

            DispatchQueue.concurrentPerform(iterations: 32) { idx in
                let snap = WidgetProgressSnapshot(
                    masteredLessons: idx % 45,
                    totalLessons: 45,
                    completedCourses: 1,
                    totalCourses: 7,
                    streakCount: 1,
                    updatedAtEpochMs: Double(idx)
                )
                store.saveWidgetSnapshot(snap)
                _ = store.loadWidgetSnapshot()
                _ = streak.recordStudyActivity(at: baseDate, timeZone: utc)
            }

            #expect(store.loadWidgetSnapshot() != nil)
            #expect(streak.currentSnapshot().currentStreak == 1)
        }
    }
}
