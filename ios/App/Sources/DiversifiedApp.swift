import CoreSpotlight
import DiversifiedShared
import SwiftUI

@main
public struct DiversifiedApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @Environment(\.scenePhase) private var scenePhase
    @State private var appModel = DiversifiedAppModel()

    public init() {}

    public var body: some Scene {
        WindowGroup {
            RootContainerView(model: appModel)
                .task {
                    DiversifiedShortcuts.updateAppShortcutParameters()
                    appModel.drainPendingDeepLinkIfNeeded()
                }
                .onOpenURL { url in
                    appModel.handleIncomingURL(url, source: .urlScheme)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    guard let url = activity.webpageURL else { return }
                    appModel.handleIncomingURL(url, source: .universalLink)
                }
                .onContinueUserActivity(CSSearchableItemActionType) { activity in
                    if let identifier = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String {
                        appModel.handleSpotlightIdentifier(identifier)
                    }
                }
                .onChange(of: scenePhase) { _, newPhase in
                    handleScenePhaseChange(newPhase)
                }
        }
    }

    @MainActor
    private func handleScenePhaseChange(_ phase: ScenePhase) {
        switch phase {
        case .active:
            appDelegate.endTurnBackgroundTask()
            appModel.drainPendingDeepLinkIfNeeded()
            appModel.webCoordinator.emitLifecycle(.active, isOnline: appModel.networkMonitor.isOnline)
            if KeychainStore.shared.isFaceIDLockEnabled() && !appModel.isBiometricLocked {
                // Keep session unlocked while already foregrounded; re-locking occurs on background entry.
            }
            Task {
                _ = await PushNotificationManager.shared.refreshAuthorizationStatus()
            }

        case .inactive:
            appModel.webCoordinator.emitLifecycle(.inactive, isOnline: appModel.networkMonitor.isOnline)

        case .background:
            if appModel.hasActiveStreamingTurn {
                appDelegate.beginTurnBackgroundTask(turnId: appModel.activeTurnId) {
                    appModel.webCoordinator.emitBackgroundExpiring()
                }
            }
            appModel.webCoordinator.emitLifecycle(.background, isOnline: appModel.networkMonitor.isOnline)
            if KeychainStore.shared.isFaceIDLockEnabled() {
                appModel.isBiometricLocked = true
            }
            AppDelegate.scheduleBackgroundRefresh()

        @unknown default:
            break
        }
    }
}
