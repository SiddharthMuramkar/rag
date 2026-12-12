import ActivityKit
import DiversifiedShared
import Foundation
import UIKit
import WidgetKit

/// Injectable protocol for ActivityKit Live Activities and WidgetKit timeline synchronization.
@MainActor
public protocol LiveActivityManaging: AnyObject {
    var areActivitiesEnabled: Bool { get }
    var supportsDynamicIsland: Bool { get }
    var pushToStartTokenHex: String? { get }
    func startPushToStartObserver()
    func start(_ payload: LiveActivityStartPayload) async throws -> LiveActivityStartResponse
    func update(_ payload: LiveActivityUpdatePayload) async throws -> Bool
    func end(_ payload: LiveActivityEndPayload) async
    func endAllImmediately() async
    func syncWidgetProgress(_ payload: WidgetSyncProgressPayload)
}

/// `@MainActor` singleton managing `Activity<DiversifiedLessonAttributes>` (`pushType: .token`),
/// retaining long-lived `Task`s for `pushTokenUpdates`, `activityStateUpdates`, and iOS 17.2+
/// `pushToStartTokenUpdates`, and keeping `AppGroupStore` + `WidgetCenter` synchronized.
@MainActor
public final class LiveActivityManager: LiveActivityManaging {
    public static let shared = LiveActivityManager()

    private let appGroupStore: AppGroupStore
    private let streakStore: StudyStreakStore

    private var activeActivity: Activity<DiversifiedLessonAttributes>?
    private var lastPushedState: DiversifiedLessonState?
    public private(set) var pushToStartTokenHex: String?

    nonisolated(unsafe) private var pushToStartTask: Task<Void, Never>?
    nonisolated(unsafe) private var tokenObserverTask: Task<Void, Never>?
    nonisolated(unsafe) private var stateObserverTask: Task<Void, Never>?

    public var onPushTokenUpdated: (@MainActor (PushTokenKind, String, String?) -> Void)?
    public var onActivityStateChanged: (@MainActor (LiveActivityStateChangedEventDetail) -> Void)?

    public init(
        appGroupStore: AppGroupStore = .shared,
        streakStore: StudyStreakStore? = nil
    ) {
        self.appGroupStore = appGroupStore
        self.streakStore = streakStore ?? StudyStreakStore(store: appGroupStore)
    }

    deinit {
        pushToStartTask?.cancel()
        tokenObserverTask?.cancel()
        stateObserverTask?.cancel()
    }

    public var areActivitiesEnabled: Bool {
        ActivityAuthorizationInfo().areActivitiesEnabled
    }

    public var supportsDynamicIsland: Bool {
        guard UIDevice.current.userInterfaceIdiom == .phone else { return false }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let topInset = scenes
            .compactMap { $0.keyWindow?.safeAreaInsets.top ?? $0.windows.first?.safeAreaInsets.top }
            .max() ?? 0
        // Dynamic Island iPhones (14 Pro through 17 Pro Max / iPhone Air) have top inset >= 59pt in portrait.
        return topInset >= 54.0
    }

    // MARK: - Push-to-Start Observation (iOS 17.2+)

    public func startPushToStartObserver() {
        guard #available(iOS 17.2, *) else { return }
        guard pushToStartTask == nil else { return }

        pushToStartTask = Task { [weak self] in
            for await tokenData in Activity<DiversifiedLessonAttributes>.pushToStartTokenUpdates {
                guard !Task.isCancelled else { break }
                let hex = Self.hexString(from: tokenData)
                await MainActor.run { [weak self] in
                    guard let self else { return }
                    self.pushToStartTokenHex = hex
                    self.onPushTokenUpdated?(.liveActivityStart, hex, nil)
                }
            }
        }
    }

    // MARK: - Activity Lifecycle

    public func start(_ payload: LiveActivityStartPayload) async throws -> LiveActivityStartResponse {
        guard areActivitiesEnabled else {
            return LiveActivityStartResponse(started: false, reason: "disabled_by_user")
        }

        let attributes = DiversifiedLessonAttributes(
            lessonId: payload.lessonId,
            courseSlug: payload.courseSlug,
            courseCode: payload.courseCode,
            lessonTitle: payload.lessonTitle,
            totalSteps: payload.totalSteps
        )

        let combinedBytes = try attributes.combinedUTF8ByteCount(state: payload.state)
        guard combinedBytes < DiversifiedLessonState.activityKitByteLimit else {
            throw BridgeError(
                code: .invalidPayload,
                message: "Live Activity payload (\(combinedBytes) bytes) exceeds ActivityKit 4,096-byte ceiling."
            )
        }

        _ = streakStore.recordStudyActivity()
        _ = streakStore.startSessionIfNeeded()
        persistActiveLesson(attributes: attributes, state: payload.state)

        // Reuse existing activity for this lesson; immediately dismiss any other Diversified lesson activity.
        for existing in Activity<DiversifiedLessonAttributes>.activities {
            if existing.attributes.lessonId == payload.lessonId {
                activeActivity = existing
                let content = ActivityContent(
                    state: payload.state,
                    staleDate: staleDate(for: payload.state),
                    relevanceScore: payload.relevanceScore ?? 75.0
                )
                await existing.update(content)
                lastPushedState = payload.state
                observe(activity: existing)
                reloadWidgetTimelines()
                let tokenHex = existing.pushToken.map(Self.hexString(from:))
                return LiveActivityStartResponse(
                    started: true,
                    activityId: existing.id,
                    reused: true,
                    pushToken: tokenHex
                )
            } else {
                await existing.end(nil, dismissalPolicy: .immediate)
            }
        }

        let content = ActivityContent(
            state: payload.state,
            staleDate: staleDate(for: payload.state),
            relevanceScore: payload.relevanceScore ?? 75.0
        )

        do {
            let activity = try Activity<DiversifiedLessonAttributes>.request(
                attributes: attributes,
                content: content,
                pushType: .token
            )
            activeActivity = activity
            lastPushedState = payload.state
            observe(activity: activity)
            reloadWidgetTimelines()
            let tokenHex = activity.pushToken.map(Self.hexString(from:))
            return LiveActivityStartResponse(
                started: true,
                activityId: activity.id,
                reused: false,
                pushToken: tokenHex
            )
        } catch {
            throw BridgeError(
                code: .capabilityUnavailable,
                message: "Unable to start Live Activity: \(error.localizedDescription)"
            )
        }
    }

    public func update(_ payload: LiveActivityUpdatePayload) async throws -> Bool {
        guard let activity = activeActivity
            ?? Activity<DiversifiedLessonAttributes>.activities.first(where: { $0.attributes.lessonId == payload.lessonId }) else {
            return false
        }

        activeActivity = activity

        let stateBytes = try payload.state.utf8ByteCount()
        guard stateBytes < DiversifiedLessonState.activityKitByteLimit else {
            throw BridgeError(
                code: .invalidPayload,
                message: "Live Activity state (\(stateBytes) bytes) exceeds ActivityKit 4,096-byte ceiling."
            )
        }

        if lastPushedState == payload.state {
            return true
        }
        lastPushedState = payload.state

        persistActiveLesson(attributes: activity.attributes, state: payload.state)

        let defaultRelevance = payload.state.tutorPhase == .mastered ? 100.0 : 75.0
        let content = ActivityContent(
            state: payload.state,
            staleDate: staleDate(for: payload.state),
            relevanceScore: payload.relevanceScore ?? defaultRelevance
        )

        let alertConfig: AlertConfiguration? = payload.alertTitle.map { title in
            AlertConfiguration(
                title: LocalizedStringResource(stringLiteral: title),
                body: LocalizedStringResource(stringLiteral: payload.alertBody ?? ""),
                sound: .default
            )
        }

        await activity.update(content, alertConfiguration: alertConfig)
        if payload.state.tutorPhase == .mastered {
            reloadWidgetTimelines()
        }
        return true
    }

    public func end(_ payload: LiveActivityEndPayload) async {
        let policy: ActivityUIDismissalPolicy
        switch payload.dismissalPolicy {
        case .immediate:
            policy = .immediate
        case .default:
            policy = .default
        case .after30Minutes:
            policy = .after(Date().addingTimeInterval(1800))
        case .afterSeconds:
            let clampedSeconds = min(14_400, max(1, payload.afterSeconds ?? 1800))
            policy = .after(Date().addingTimeInterval(TimeInterval(clampedSeconds)))
        }

        let finalContent = payload.finalState.map {
            ActivityContent(state: $0, staleDate: nil)
        }

        for activity in Activity<DiversifiedLessonAttributes>.activities
            where payload.lessonId == nil || activity.attributes.lessonId == payload.lessonId {
            await activity.end(finalContent, dismissalPolicy: policy)
        }

        if payload.lessonId == nil || activeActivity?.attributes.lessonId == payload.lessonId {
            tokenObserverTask?.cancel()
            tokenObserverTask = nil
            stateObserverTask?.cancel()
            stateObserverTask = nil
            activeActivity = nil
            lastPushedState = nil
            streakStore.endSession()
            if payload.dismissalPolicy == .immediate {
                appGroupStore.clearActiveLesson()
            }
        }
        reloadWidgetTimelines()
    }

    public func endAllImmediately() async {
        for activity in Activity<DiversifiedLessonAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        tokenObserverTask?.cancel()
        tokenObserverTask = nil
        stateObserverTask?.cancel()
        stateObserverTask = nil
        activeActivity = nil
        lastPushedState = nil
        streakStore.endSession()
        appGroupStore.clearActiveLesson()
        reloadWidgetTimelines()
    }

    // MARK: - WidgetKit Progress Sync

    public func syncWidgetProgress(_ payload: WidgetSyncProgressPayload) {
        let fallbackStreak = streakStore.effectiveCurrentStreak()
        let snapshot = WidgetProgressSnapshot(from: payload, fallbackStreakCount: fallbackStreak)
        appGroupStore.saveWidgetSnapshot(snapshot)
        reloadWidgetTimelines()
    }

    // MARK: - Private Observers & Helpers

    private func observe(activity: Activity<DiversifiedLessonAttributes>) {
        tokenObserverTask?.cancel()
        stateObserverTask?.cancel()

        let lessonId = activity.attributes.lessonId
        let activityId = activity.id

        tokenObserverTask = Task { [weak self] in
            for await tokenData in activity.pushTokenUpdates {
                guard !Task.isCancelled else { break }
                let hex = Self.hexString(from: tokenData)
                await MainActor.run { [weak self] in
                    self?.onPushTokenUpdated?(.liveActivityUpdate, hex, lessonId)
                }
            }
        }

        stateObserverTask = Task { [weak self] in
            for await state in activity.activityStateUpdates {
                guard !Task.isCancelled else { break }
                let mapped: LiveActivityLifecycleState
                switch state {
                case .active:
                    mapped = .active
                case .ended:
                    mapped = .ended
                case .dismissed:
                    mapped = .dismissed
                case .stale:
                    mapped = .stale
                @unknown default:
                    mapped = .ended
                }
                let detail = LiveActivityStateChangedEventDetail(
                    lessonId: lessonId,
                    activityId: activityId,
                    state: mapped
                )
                await MainActor.run { [weak self] in
                    self?.onActivityStateChanged?(detail)
                    if mapped == .ended || mapped == .dismissed {
                        if self?.activeActivity?.id == activityId {
                            self?.activeActivity = nil
                            self?.lastPushedState = nil
                        }
                    }
                }
            }
        }
    }

    private func persistActiveLesson(
        attributes: DiversifiedLessonAttributes,
        state: DiversifiedLessonState
    ) {
        let metadata = ActiveLessonMetadata(
            courseSlug: attributes.courseSlug,
            courseCode: attributes.courseCode,
            courseTitle: state.courseTitle,
            lessonId: attributes.lessonId,
            lessonTitle: attributes.lessonTitle,
            stepIndex: state.stepIndex,
            totalSteps: attributes.totalSteps,
            activeStepId: state.activeStepId,
            progressPct: state.progressPct
        )
        appGroupStore.saveActiveLesson(metadata)
    }

    private func staleDate(for state: DiversifiedLessonState) -> Date {
        let seconds: TimeInterval = state.tutorPhase.isWorking ? 180.0 : 3600.0
        return Date().addingTimeInterval(seconds)
    }

    private func reloadWidgetTimelines() {
        WidgetCenter.shared.reloadAllTimelines()
    }

    private static func hexString(from data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }
}
