import DiversifiedShared
import LocalAuthentication
import Observation
import SafariServices
import SwiftUI
import UIKit

/// Central `@MainActor @Observable` application model coordinating WebShell, native services,
/// offline transitions, biometric lock, sheets, and deep-link navigation.
@MainActor
@Observable
public final class DiversifiedAppModel {
    public let networkMonitor: NetworkMonitor
    public let dispatcher: NativeBridgeDispatcher
    public let webCoordinator: WebStudioCoordinator
    public let deepLinkRouter: DeepLinkRouter

    public var isOfflineViewPresented: Bool
    public var isOnboardingPresented: Bool
    public var isSettingsPresented: Bool = false
    public var isBiometricLocked: Bool = false
    public var activeSafariURL: SafariURLItem?
    public var isWebLoading: Bool = false
    public var activeTurnId: String?
    public var hasActiveStreamingTurn: Bool = false
    public var currentSession: AuthSessionResponse

    @ObservationIgnored
    private let onboardingSeenKey = "diversified.hasCompletedOnboarding.v1"

    public init(
        networkMonitor: NetworkMonitor = .shared,
        authCoordinator: AuthCoordinator = .shared,
        liveActivityManager: LiveActivityManager = .shared,
        pushManager: PushNotificationManager = .shared
    ) {
        let originValidator = NativeBridgeDispatcher.defaultOriginValidator()
        let router = DeepLinkRouter(originValidator: originValidator)
        let dispatcher = NativeBridgeDispatcher(
            originValidator: originValidator,
            liveActivityManager: liveActivityManager,
            hapticsEngine: HapticsEngine.shared,
            authCoordinator: authCoordinator,
            sharePresenter: ShareExportPresenter.shared,
            pushManager: pushManager
        )
        let webCoordinator = WebStudioCoordinator(
            baseURL: authCoordinator.baseURL,
            dispatcher: dispatcher,
            originValidator: originValidator,
            deepLinkRouter: router
        )

        self.networkMonitor = networkMonitor
        self.dispatcher = dispatcher
        self.webCoordinator = webCoordinator
        self.deepLinkRouter = router

        let session = authCoordinator.getSession()
        self.currentSession = session
        self.isOfflineViewPresented = !networkMonitor.isOnline

        let skipOnboarding = ProcessInfo.processInfo.arguments.contains("--skip-onboarding")
        let hasSeenOnboarding = UserDefaults.standard.bool(forKey: onboardingSeenKey)
        self.isOnboardingPresented = !skipOnboarding && !hasSeenOnboarding && !session.authenticated
        self.isBiometricLocked = KeychainStore.shared.isFaceIDLockEnabled()

        wireCallbacks(
            liveActivityManager: liveActivityManager,
            pushManager: pushManager
        )
        networkMonitor.start()
    }

    private func wireCallbacks(
        liveActivityManager: LiveActivityManager,
        pushManager: PushNotificationManager
    ) {
        networkMonitor.onConnectivityChanged = { [weak self] isOnline in
            guard let self else { return }
            self.webCoordinator.emitLifecycle(.active, isOnline: isOnline)
            if !isOnline {
                self.isOfflineViewPresented = true
            }
        }

        webCoordinator.onLoadingChanged = { [weak self] loading in
            self?.isWebLoading = loading
        }

        webCoordinator.onNetworkError = { [weak self] _ in
            guard let self else { return }
            self.isOfflineViewPresented = true
        }

        webCoordinator.onOpenExternalURL = { [weak self] url, mode in
            guard let self else { return }
            switch mode {
            case .safariVC:
                self.activeSafariURL = SafariURLItem(url: url)
            case .systemBrowser:
                Task { @MainActor in
                    await UIApplication.shared.open(url)
                }
            }
        }

        dispatcher.onTurnActiveChanged = { [weak self] payload in
            self?.hasActiveStreamingTurn = payload.active
            self?.activeTurnId = payload.active ? payload.turnId : nil
        }

        dispatcher.onAuthChanged = { [weak self] detail in
            guard let self else { return }
            self.currentSession = AuthCoordinator.shared.getSession()
            if detail.authenticated {
                self.markOnboardingCompleted()
            }
        }

        liveActivityManager.onPushTokenUpdated = { kind, token, activityId in
            pushManager.recordLiveActivityToken(kind: kind, token: token, activityId: activityId)
        }

        liveActivityManager.onActivityStateChanged = { [weak self] detail in
            self?.dispatcher.emit(event: .liveActivityStateChanged, detail: detail)
        }

        pushManager.onTokenUpdated = { [weak self] detail in
            self?.dispatcher.emit(event: .pushTokenUpdated, detail: detail)
        }
    }

    // MARK: - Deep Link & Lifecycle Handling

    public func handleIncomingURL(_ url: URL, source: NativeNavigationSource) {
        let parsed = deepLinkRouter.parse(url)
        guard case .route(let route) = parsed else { return }
        guard let webPath = route.webPath else { return }

        if networkMonitor.isOnline {
            isOfflineViewPresented = false
            webCoordinator.navigate(toRelativePath: webPath, source: source)
        } else {
            isOfflineViewPresented = true
        }
    }

    public func handleSpotlightIdentifier(_ identifier: String) {
        if let url = SpotlightIndexer.shared.deepLinkURL(forSpotlightIdentifier: identifier) {
            handleIncomingURL(url, source: .spotlight)
        }
    }

    public func drainPendingDeepLinkIfNeeded() {
        if let pendingURL = AppGroupStore.shared.consumePendingDeepLink() {
            handleIncomingURL(pendingURL, source: .liveActivity)
        }
    }

    public func retryOnlineStudio() {
        guard networkMonitor.isOnline else {
            isOfflineViewPresented = true
            return
        }
        isOfflineViewPresented = false
        webCoordinator.reloadCurrentRoute()
    }

    public func markOnboardingCompleted() {
        UserDefaults.standard.set(true, forKey: onboardingSeenKey)
        isOnboardingPresented = false
    }

    // MARK: - Native Auth Actions

    public func signIn(provider: AuthProviderKind) async -> String? {
        do {
            let response = try await AuthCoordinator.shared.signIn(
                provider: provider,
                returnTo: webCoordinator.currentRoutePath,
                webView: webCoordinator.webView
            )
            currentSession = AuthCoordinator.shared.getSession()
            markOnboardingCompleted()
            if networkMonitor.isOnline {
                isOfflineViewPresented = false
                webCoordinator.navigate(
                    toRelativePath: response.redirectTo ?? "/learn",
                    source: .urlScheme
                )
            }
            return nil
        } catch let bridgeError as BridgeError {
            if bridgeError.code == .userCancelled {
                return nil
            }
            return bridgeError.message
        } catch {
            return error.localizedDescription
        }
    }

    public func signOut() async {
        _ = await AuthCoordinator.shared.signOut(webView: webCoordinator.webView)
        currentSession = AuthSessionResponse(authenticated: false)
        dispatcher.emit(
            event: .nativeAuthChanged,
            detail: NativeAuthChangedEventDetail(authenticated: false, user: nil, reason: "sign_out")
        )
    }

    public func deleteAccount() async -> Result<Void, BridgeError> {
        do {
            let response = try await AuthCoordinator.shared.deleteAccount(
                confirm: "DELETE",
                appleAuthorizationCode: nil,
                webView: webCoordinator.webView
            )
            guard response.deleted else {
                return .failure(BridgeError(code: .authFailed, message: "Additional Apple verification is required."))
            }
            currentSession = AuthSessionResponse(authenticated: false)
            dispatcher.emit(
                event: .nativeAuthChanged,
                detail: NativeAuthChangedEventDetail(authenticated: false, user: nil, reason: "account_deleted")
            )
            return .success(())
        } catch let bridgeError as BridgeError {
            return .failure(bridgeError)
        } catch {
            return .failure(BridgeError(code: .authFailed, message: error.localizedDescription))
        }
    }

    public func unlockWithBiometrics() async {
        let context = LAContext()
        var err: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
            isBiometricLocked = false
            return
        }
        let ok = (try? await context.evaluatePolicy(
            .deviceOwnerAuthentication,
            localizedReason: "Unlock your Diversified study studio."
        )) ?? false
        if ok {
            isBiometricLocked = false
        }
    }
}

public struct SafariURLItem: Identifiable, Sendable {
    public let id = UUID()
    public let url: URL
}

/// Top-level root view hosting edge-to-edge `WebStudioView` (`.ignoresSafeArea()`),
/// seamless `OfflineStudioView` fallback, optional biometric lock, and native sheets.
public struct RootContainerView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Bindable public var model: DiversifiedAppModel

    public init(model: DiversifiedAppModel) {
        self.model = model
    }

    public var body: some View {
        ZStack {
            if model.isOfflineViewPresented {
                OfflineStudioView(
                    isOnline: model.networkMonitor.isOnline,
                    onRetryOnline: {
                        model.retryOnlineStudio()
                    },
                    onOpenSettings: {
                        model.isSettingsPresented = true
                    }
                )
                .transition(.opacity)
            } else {
                ZStack(alignment: .bottomTrailing) {
                    WebStudioView(
                        coordinator: model.webCoordinator,
                        initialPath: model.webCoordinator.currentRoutePath,
                        colorScheme: colorScheme
                    )
                    .ignoresSafeArea()

                    if model.isWebLoading {
                        ProgressView()
                            .padding(12)
                            .adaptiveGlass(in: Circle())
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                    }
                }
            }

            if model.isBiometricLocked {
                biometricLockOverlay
            }
        }
        .animation(.easeInOut(duration: 0.2), value: model.isOfflineViewPresented)
        .onChange(of: colorScheme) { _, newScheme in
            model.webCoordinator.emitAppearanceChanged(style: newScheme == .dark ? .dark : .light)
        }
        .sheet(isPresented: $model.isOnboardingPresented) {
            OnboardingSheetView(
                onSignInWithApple: { await model.signIn(provider: .apple) },
                onSignInWithGoogle: { await model.signIn(provider: .google) },
                onContinueWithEmail: {
                    model.markOnboardingCompleted()
                    if model.networkMonitor.isOnline {
                        model.isOfflineViewPresented = false
                        model.webCoordinator.navigate(toRelativePath: "/login", source: .urlScheme)
                    }
                },
                onExploreOffline: {
                    model.markOnboardingCompleted()
                    model.isOfflineViewPresented = true
                }
            )
        }
        .sheet(isPresented: $model.isSettingsPresented) {
            AccountSettingsSheet(
                session: model.currentSession,
                onSignInRequested: {
                    model.isOnboardingPresented = true
                },
                onSignOut: {
                    await model.signOut()
                },
                onDeleteAccount: {
                    await model.deleteAccount()
                },
                onOpenOfflineStudio: {
                    model.isOfflineViewPresented = true
                },
                onOpenLegalURL: { url in
                    model.isSettingsPresented = false
                    model.activeSafariURL = SafariURLItem(url: url)
                },
                onProgressImported: { _ in
                    model.retryOnlineStudio()
                }
            )
        }
        .sheet(item: $model.activeSafariURL) { item in
            SafariViewControllerRepresentable(url: item.url)
                .ignoresSafeArea()
        }
    }

    private var biometricLockOverlay: some View {
        VStack(spacing: 16) {
            Image(systemName: "lock.shield.fill")
                .font(.system(size: 44))
                .foregroundStyle(DiversifiedPalette.brandBlue(for: colorScheme))
            Text("Diversified is Locked")
                .font(.title3.weight(.bold))
            Button {
                Task { await model.unlockWithBiometrics() }
            } label: {
                Label("Unlock with Face ID", systemImage: "faceid")
                    .font(.headline)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
            }
            .buttonStyle(.borderedProminent)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.ultraThinMaterial)
        .ignoresSafeArea()
        .task {
            await model.unlockWithBiometrics()
        }
    }
}

private struct SafariViewControllerRepresentable: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let controller = SFSafariViewController(url: url)
        controller.dismissButtonStyle = .close
        return controller
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}
