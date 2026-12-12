import BackgroundTasks
import Foundation
import UIKit
import WidgetKit

/// Application delegate handling APNs device token registration, `BGAppRefreshTask` scheduling,
/// Spotlight curriculum indexing bootstrap, and `beginBackgroundTask` SSE grace windows.
@MainActor
public final class AppDelegate: NSObject, UIApplicationDelegate {
    public static let refreshTaskIdentifier = "com.diversified.app.refresh"

    private var activeTurnBackgroundTask: UIBackgroundTaskIdentifier = .invalid

    public func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        registerBackgroundRefreshTask()
        LiveActivityManager.shared.startPushToStartObserver()

        Task.detached(priority: .utility) {
            await SpotlightIndexer.shared.indexAllCoursesAndLessons()
        }

        return true
    }

    // MARK: - APNs Remote Notification Registration

    public func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        PushNotificationManager.shared.didRegisterForRemoteNotifications(deviceToken: deviceToken)
    }

    public func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: any Error
    ) {
        // Non-fatal in simulator or when push capability is not provisioned locally.
    }

    // MARK: - Active SSE Turn Background Grace Window (~25–30s)

    /// Acquires a short background execution assertion when backgrounding during an active AI
    /// streaming turn so short/medium SSE responses complete cleanly and update Dynamic Island.
    public func beginTurnBackgroundTask(
        turnId: String?,
        onExpiring: @escaping @MainActor () -> Void
    ) {
        guard activeTurnBackgroundTask == .invalid else { return }

        let taskName = turnId.map { "DiversifiedActiveTurn-\($0)" } ?? "DiversifiedActiveTurn"
        activeTurnBackgroundTask = UIApplication.shared.beginBackgroundTask(withName: taskName) { [weak self] in
            Task { @MainActor [weak self] in
                onExpiring()
                self?.endTurnBackgroundTask()
            }
        }
    }

    public func endTurnBackgroundTask() {
        guard activeTurnBackgroundTask != .invalid else { return }
        let taskID = activeTurnBackgroundTask
        activeTurnBackgroundTask = .invalid
        UIApplication.shared.endBackgroundTask(taskID)
    }

    // MARK: - BGAppRefreshTask

    private func registerBackgroundRefreshTask() {
        BGTaskScheduler.shared.register(
            forTaskWithIdentifier: Self.refreshTaskIdentifier,
            using: nil
        ) { task in
            if let refreshTask = task as? BGAppRefreshTask {
                Self.handleAppRefresh(refreshTask)
            } else {
                task.setTaskCompleted(success: false)
            }
        }
    }

    nonisolated public static func scheduleBackgroundRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshTaskIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 30 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    nonisolated private static func handleAppRefresh(_ task: BGAppRefreshTask) {
        scheduleBackgroundRefresh()
        task.expirationHandler = {}
        WidgetCenter.shared.reloadAllTimelines()
        task.setTaskCompleted(success: true)
    }
}
