import DiversifiedShared
import Foundation
import UIKit
import WebKit

/// `@MainActor` `WKScriptMessageHandlerWithReply` enforcing `OriginValidator` and routing all
/// 10 Diversified v1 bridge namespaces (`capabilities`, `liveActivity`, `widget`, `haptics`,
/// `share`, `auth`, `push`, `navigation`, `theme`, `viewport`) to native iOS services.
@MainActor
public final class NativeBridgeDispatcher: NSObject, WKScriptMessageHandlerWithReply {
    public let originValidator: OriginValidator
    public weak var webView: WKWebView?

    private let liveActivityManager: any LiveActivityManaging
    private let hapticsEngine: any HapticsPlaying
    private let authCoordinator: any AuthCoordinating
    private let sharePresenter: any SharePresenting
    private let pushManager: any PushNotificationManaging

    public var onOpenExternalURL: (@MainActor (URL, ExternalOpenMode) -> Void)?
    public var onRouteStateChanged: (@MainActor (NavigationSetRouteStatePayload) -> Void)?
    public var onThemeSync: (@MainActor (ThemeSyncPayload) -> Void)?
    public var onTurnActiveChanged: (@MainActor (ViewportSetTurnActivePayload) -> Void)?
    public var onAuthChanged: (@MainActor (NativeAuthChangedEventDetail) -> Void)?
    public var metricsProvider: (@MainActor () -> ViewportMetricsPayload)?
    public var capabilitiesProvider: (@MainActor () async -> NativeCapabilitiesPayload)?

    public init(
        originValidator: OriginValidator = NativeBridgeDispatcher.defaultOriginValidator(),
        liveActivityManager: any LiveActivityManaging = LiveActivityManager.shared,
        hapticsEngine: any HapticsPlaying = HapticsEngine.shared,
        authCoordinator: any AuthCoordinating = AuthCoordinator.shared,
        sharePresenter: any SharePresenting = ShareExportPresenter.shared,
        pushManager: any PushNotificationManaging = PushNotificationManager.shared
    ) {
        self.originValidator = originValidator
        self.liveActivityManager = liveActivityManager
        self.hapticsEngine = hapticsEngine
        self.authCoordinator = authCoordinator
        self.sharePresenter = sharePresenter
        self.pushManager = pushManager
        super.init()
    }

    public static func defaultOriginValidator() -> OriginValidator {
        #if DEBUG
        return OriginValidator(
            allowedRootDomains: OriginValidator.defaultRootDomains,
            allowedExactHosts: [],
            allowLocalhost: true,
            allowVercelPreviewHosts: true
        )
        #else
        return .production
        #endif
    }

    // MARK: - WKScriptMessageHandlerWithReply

    public func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.name == BridgeConstants.handlerName else {
            return (
                encodeFailure(code: .unknownMethod, message: "Unexpected message handler '\(message.name)'."),
                nil
            )
        }

        let isMainFrame = message.frameInfo.isMainFrame
        let frameURL = message.frameInfo.request.url
        let originResult: OriginValidationResult
        if let frameURL {
            originResult = originValidator.validate(url: frameURL, isMainFrame: isMainFrame)
        } else {
            let origin = message.frameInfo.securityOrigin
            originResult = originValidator.validate(
                scheme: origin.protocol,
                host: origin.host,
                isMainFrame: isMainFrame
            )
        }

        if case .rejected(let reason) = originResult {
            return (
                encodeFailure(
                    code: .unauthorizedOrigin,
                    message: "Bridge request rejected (\(reason.rawValue))."
                ),
                nil
            )
        }

        guard JSONSerialization.isValidJSONObject(message.body),
              let data = try? JSONSerialization.data(withJSONObject: message.body),
              let rawRequest = try? JSONDecoder().decode(RawBridgeRequest.self, from: data) else {
            return (
                encodeFailure(code: .invalidPayload, message: "Malformed bridge request envelope."),
                nil
            )
        }

        let reply = await dispatch(rawRequest: rawRequest)
        return (reply, nil)
    }

    // MARK: - Testable Dispatch Entry Point

    /// Validates origin + protocol envelope and routes the request to the matching native service.
    public func dispatch(
        rawRequest: RawBridgeRequest,
        originURL: URL?,
        isMainFrame: Bool
    ) async -> [String: Any] {
        if let originError = originValidator.bridgeError(for: originURL, isMainFrame: isMainFrame) {
            return encodeFailure(originError)
        }
        return await dispatch(rawRequest: rawRequest)
    }

    /// Routes an already origin-verified `RawBridgeRequest` across all 10 v1 namespaces.
    public func dispatch(rawRequest: RawBridgeRequest) async -> [String: Any] {
        let method: BridgeMethod
        switch rawRequest.validateHeader() {
        case .success(let resolved):
            method = resolved
        case .failure(let error):
            return encodeFailure(error)
        }

        do {
            switch method {
            // 1. Capabilities
            case .capabilitiesGet:
                let caps = await resolveCapabilities()
                return encodeSuccess(caps)

            // 2. Live Activity & WidgetKit
            case .liveActivityStart:
                let payload = try decodePayload(LiveActivityStartPayload.self, from: rawRequest)
                let response = try await liveActivityManager.start(payload)
                return encodeSuccess(response)

            case .liveActivityUpdate:
                let payload = try decodePayload(LiveActivityUpdatePayload.self, from: rawRequest)
                let updated = try await liveActivityManager.update(payload)
                return encodeSuccess(BridgeAckPayload(ok: updated))

            case .liveActivityEnd:
                let payload = try decodeLiveActivityEnd(from: rawRequest)
                await liveActivityManager.end(payload)
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .widgetSyncProgress:
                let payload = try decodePayload(WidgetSyncProgressPayload.self, from: rawRequest)
                liveActivityManager.syncWidgetProgress(payload)
                return encodeSuccess(BridgeAckPayload(ok: true))

            // 3. Haptics
            case .hapticsTrigger:
                let trigger = try decodePayload(HapticsTriggerRequest.self, from: rawRequest)
                hapticsEngine.trigger(rawPattern: trigger.pattern)
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .hapticsImpact:
                let payload = try decodePayload(HapticImpactPayload.self, from: rawRequest)
                hapticsEngine.impact(style: payload.style, intensity: payload.intensity)
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .hapticsSelection:
                hapticsEngine.selection()
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .hapticsNotification:
                let payload = try decodePayload(HapticNotificationPayload.self, from: rawRequest)
                hapticsEngine.notification(type: payload.type)
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .hapticsPattern:
                let payload = try decodePayload(HapticPatternPayload.self, from: rawRequest)
                hapticsEngine.playPattern(payload.preset)
                return encodeSuccess(BridgeAckPayload(ok: true))

            // 4. Share & Progress Export/Import
            case .shareJsonExport:
                let payload = try decodeShareJsonExport(from: rawRequest)
                let response = try await sharePresenter.presentJsonExport(payload)
                return encodeSuccess(response)

            case .shareText:
                let payload = try decodePayload(ShareTextPayload.self, from: rawRequest)
                let response = try await sharePresenter.presentTextShare(payload)
                return encodeSuccess(response)

            case .shareImportJson:
                let payload = (try? rawRequest.decodePayload(ShareImportJsonPayload.self))
                    ?? ShareImportJsonPayload(maxBytes: 1_048_576)
                let response = try await sharePresenter.presentJsonImport(
                    maxBytes: payload.maxBytes ?? 1_048_576
                )
                return encodeSuccess(response)

            // 5. Auth & Account Lifecycle
            case .authSignIn:
                let payload = try decodePayload(AuthSignInPayload.self, from: rawRequest)
                let response = try await authCoordinator.signIn(
                    provider: payload.provider,
                    returnTo: payload.returnTo,
                    webView: webView
                )
                let detail = NativeAuthChangedEventDetail(
                    authenticated: response.authenticated,
                    user: response.user,
                    reason: "sign_in"
                )
                onAuthChanged?(detail)
                emit(event: .nativeAuthChanged, detail: detail)
                return encodeSuccess(response)

            case .authSignOut:
                let response = await authCoordinator.signOut(webView: webView)
                let detail = NativeAuthChangedEventDetail(
                    authenticated: false,
                    user: nil,
                    reason: "sign_out"
                )
                onAuthChanged?(detail)
                emit(event: .nativeAuthChanged, detail: detail)
                return encodeSuccess(response)

            case .authGetSession:
                let response = authCoordinator.getSession()
                return encodeSuccess(response)

            case .authDeleteAccount:
                let payload = (try? rawRequest.decodePayload(AuthDeleteAccountPayload.self))
                    ?? AuthDeleteAccountPayload()
                if payload.confirm == "APPLE_REAUTH" {
                    let code = try await authCoordinator.requestAppleReauthorizationCode()
                    return encodeSuccess(AppleReauthCodeResponse(authorizationCode: code))
                }
                let response = try await authCoordinator.deleteAccount(
                    confirm: payload.confirm,
                    appleAuthorizationCode: payload.appleAuthorizationCode,
                    webView: webView
                )
                if response.deleted {
                    let detail = NativeAuthChangedEventDetail(
                        authenticated: false,
                        user: nil,
                        reason: "account_deleted"
                    )
                    onAuthChanged?(detail)
                    emit(event: .nativeAuthChanged, detail: detail)
                }
                return encodeSuccess(response)

            case .authSyncSession:
                let payload = try decodePayload(AuthSyncSessionPayload.self, from: rawRequest)
                authCoordinator.syncSession(payload)
                let detail = NativeAuthChangedEventDetail(
                    authenticated: payload.authenticated,
                    user: payload.user,
                    reason: "sync_session"
                )
                onAuthChanged?(detail)
                return encodeSuccess(BridgeAckPayload(ok: true))

            case .authRefreshSession:
                let response = try await authCoordinator.refreshSession(webView: webView)
                return encodeSuccess(response)

            // 6. Push & Live Activity Tokens
            case .pushRequestPermission:
                let payload = (try? rawRequest.decodePayload(PushRequestPermissionPayload.self))
                    ?? PushRequestPermissionPayload(provisional: false)
                let response = await pushManager.requestPermission(provisional: payload.provisional ?? false)
                return encodeSuccess(response)

            case .pushGetTokens:
                let response = await pushManager.currentTokensResponse()
                return encodeSuccess(response)

            // 7. Navigation
            case .navigationOpenExternal:
                let payload = try decodePayload(NavigationOpenExternalPayload.self, from: rawRequest)
                guard let url = URL(string: payload.url),
                      let scheme = url.scheme?.lowercased(),
                      scheme == "https" || scheme == "http" else {
                    return encodeFailure(code: .invalidPayload, message: "External URL must use http or https.")
                }
                if let onOpenExternalURL {
                    onOpenExternalURL(url, payload.mode)
                } else {
                    await UIApplication.shared.open(url)
                }
                return encodeSuccess(OpenExternalResponse(ok: true, opened: true))

            case .navigationSetRouteState:
                let payload = try decodePayload(NavigationSetRouteStatePayload.self, from: rawRequest)
                webView?.allowsBackForwardNavigationGestures = payload.canGoBack
                onRouteStateChanged?(payload)
                return encodeSuccess(BridgeAckPayload(ok: true))

            // 8. Theme
            case .themeSync:
                let payload = try decodeThemeSync(from: rawRequest)
                onThemeSync?(payload)
                return encodeSuccess(BridgeAckPayload(ok: true))

            // 9. Viewport & Turn Background Task
            case .viewportGetMetrics:
                let metrics = metricsProvider?() ?? currentWindowMetrics()
                return encodeSuccess(metrics)

            case .viewportSetTurnActive:
                let payload = try decodePayload(ViewportSetTurnActivePayload.self, from: rawRequest)
                onTurnActiveChanged?(payload)
                return encodeSuccess(BridgeAckPayload(ok: true))
            }
        } catch let bridgeError as BridgeError {
            return encodeFailure(bridgeError)
        } catch {
            return encodeFailure(code: .internalError, message: error.localizedDescription)
        }
    }

    // MARK: - Swift -> JS Push Events

    /// Dispatches a typed event into `window.__diversifiedNativeEmit(...)` on `WKContentWorld.page`.
    public func emit<Detail: Codable & Sendable & Equatable>(
        event: BridgeEventName,
        detail: Detail
    ) {
        guard let webView,
              let script = NativeBridgeInjector.makeEventDispatchScript(event: event, detail: detail) else {
            return
        }
        Task { @MainActor in
            _ = try? await webView.evaluateJavaScript(script, in: nil, contentWorld: .page)
        }
    }

    // MARK: - Capabilities & Metrics Builders

    public func buildCapabilitiesSnapshot(
        notificationStatus: NotificationAuthorizationState? = nil
    ) -> NativeCapabilitiesPayload {
        let info = Bundle.main.infoDictionary
        let appVersion = (info?["CFBundleShortVersionString"] as? String) ?? "2.0.0"
        let buildNumber = (info?["CFBundleVersion"] as? String) ?? "1"
        let metrics = metricsProvider?() ?? currentWindowMetrics()

        let supportsLiquidGlass: Bool
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            supportsLiquidGlass = true
        } else {
            supportsLiquidGlass = false
        }
        #else
        supportsLiquidGlass = false
        #endif

        return NativeCapabilitiesPayload(
            protocolVersion: BridgeConstants.protocolVersion,
            platform: "ios",
            iosVersion: UIDevice.current.systemVersion,
            appVersion: appVersion,
            buildNumber: buildNumber,
            features: CapabilitiesFeatureFlags(
                liveActivities: liveActivityManager.areActivitiesEnabled,
                dynamicIsland: liveActivityManager.supportsDynamicIsland,
                widgets: true,
                haptics: true,
                coreHaptics: hapticsEngine.supportsCoreHaptics,
                appleSignIn: true,
                webAuthSession: true,
                nativeShare: true,
                nativeFileImport: true,
                pushNotifications: true,
                spotlight: true,
                appIntents: true,
                liquidGlass: supportsLiquidGlass
            ),
            notificationStatus: notificationStatus ?? pushManager.authorizationState,
            safeArea: metrics.safeArea
        )
    }

    private func resolveCapabilities() async -> NativeCapabilitiesPayload {
        if let capabilitiesProvider {
            return await capabilitiesProvider()
        }
        let status = await pushManager.refreshAuthorizationStatus()
        return buildCapabilitiesSnapshot(notificationStatus: status)
    }

    public func currentWindowMetrics(
        keyboard: KeyboardMetricsPayload = KeyboardMetricsPayload()
    ) -> ViewportMetricsPayload {
        let windowScene = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }
            ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first

        let window = windowScene?.keyWindow ?? windowScene?.windows.first
        let insets = window?.safeAreaInsets ?? .zero
        let bounds = window?.bounds ?? UIScreen.main.bounds

        let orientation: ViewportOrientation
        switch windowScene?.interfaceOrientation {
        case .landscapeLeft:
            orientation = .landscapeLeft
        case .landscapeRight:
            orientation = .landscapeRight
        default:
            orientation = .portrait
        }

        return ViewportMetricsPayload(
            safeArea: SafeAreaInsetsPayload(
                top: Double(insets.top),
                right: Double(insets.right),
                bottom: Double(insets.bottom),
                left: Double(insets.left)
            ),
            keyboard: keyboard,
            orientation: orientation,
            windowSize: ViewportSizePayload(
                width: Double(bounds.width),
                height: Double(bounds.height)
            )
        )
    }

    // MARK: - Decoding & Encoding Helpers

    private struct HapticsTriggerRequest: Codable, Sendable, Equatable {
        let pattern: String
    }

    private struct AppleReauthCodeResponse: Codable, Sendable, Equatable {
        let authorizationCode: String
    }

    private struct OpenExternalResponse: Codable, Sendable, Equatable {
        let ok: Bool
        let opened: Bool
    }

    private struct FlexibleShareJsonExport: Decodable {
        let filename: String
        let json: String?
        let content: String?
        let title: String?
    }

    private struct FlexibleLiveActivityEnd: Decodable {
        let lessonId: String?
        let dismissalPolicy: LiveActivityDismissalPolicy?
        let afterSeconds: Int?
        let finalState: DiversifiedLessonState?
    }

    private struct FlexibleThemeSync: Decodable {
        let resolved: ResolvedTheme?
        let theme: ResolvedTheme?
        let preference: ThemePreference?
        let backgroundHex: String?
        let statusBarStyle: StatusBarStyleKind?
    }

    private func decodePayload<T: Decodable>(_ type: T.Type, from request: RawBridgeRequest) throws -> T {
        do {
            return try request.decodePayload(type)
        } catch {
            throw BridgeError(
                code: .invalidPayload,
                message: "Invalid payload for '\(request.method)': \(error.localizedDescription)"
            )
        }
    }

    private func decodeShareJsonExport(from request: RawBridgeRequest) throws -> ShareJsonExportPayload {
        let flex = try decodePayload(FlexibleShareJsonExport.self, from: request)
        guard let body = flex.json ?? flex.content else {
            throw BridgeError(code: .invalidPayload, message: "Missing JSON content for share.jsonExport.")
        }
        return ShareJsonExportPayload(filename: flex.filename, json: body, title: flex.title)
    }

    private func decodeLiveActivityEnd(from request: RawBridgeRequest) throws -> LiveActivityEndPayload {
        let flex = try decodePayload(FlexibleLiveActivityEnd.self, from: request)
        return LiveActivityEndPayload(
            lessonId: flex.lessonId,
            dismissalPolicy: flex.dismissalPolicy ?? .default,
            afterSeconds: flex.afterSeconds,
            finalState: flex.finalState
        )
    }

    private func decodeThemeSync(from request: RawBridgeRequest) throws -> ThemeSyncPayload {
        let flex = try decodePayload(FlexibleThemeSync.self, from: request)
        guard let resolved = flex.resolved ?? flex.theme else {
            throw BridgeError(code: .invalidPayload, message: "Missing resolved theme in theme.sync.")
        }
        let defaultHex = resolved == .dark ? "#0d0f12" : "#ffffff"
        let defaultStatus: StatusBarStyleKind = resolved == .dark ? .lightContent : .darkContent
        return ThemeSyncPayload(
            resolved: resolved,
            preference: flex.preference ?? (resolved == .dark ? .dark : .light),
            backgroundHex: flex.backgroundHex ?? defaultHex,
            statusBarStyle: flex.statusBarStyle ?? defaultStatus
        )
    }

    private func encodeSuccess<T: Codable & Sendable & Equatable>(_ value: T) -> [String: Any] {
        let envelope = BridgeResponse.success(value)
        return encodeJSONObject(envelope) ?? ["ok": true]
    }

    private func encodeFailure(_ error: BridgeError) -> [String: Any] {
        let envelope = BridgeResponse<BridgeEmptyPayload>.failure(error)
        return encodeJSONObject(envelope) ?? [
            "ok": false,
            "error": ["code": error.code.rawValue, "message": error.message],
        ]
    }

    private func encodeFailure(code: BridgeErrorCode, message: String) -> [String: Any] {
        encodeFailure(BridgeError(code: code, message: message))
    }

    private func encodeJSONObject<T: Encodable>(_ value: T) -> [String: Any]? {
        guard let data = try? JSONEncoder().encode(value),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        return object
    }
}
