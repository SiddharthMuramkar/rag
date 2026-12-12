import DiversifiedShared
import Foundation
import SafariServices
import UIKit
import WebKit

/// `@MainActor` coordinator managing `WKNavigationDelegate`, `WKUIDelegate`, origin allowlisting,
/// external `SFSafariViewController` handoff, keyboard/safe-area telemetry, and offline fallback.
@MainActor
public final class WebStudioCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
    public let dispatcher: NativeBridgeDispatcher
    public let originValidator: OriginValidator
    public let deepLinkRouter: DeepLinkRouter
    public let baseURL: URL

    public weak var webView: WKWebView?
    public private(set) var hasCompletedInitialLoad = false
    public private(set) var currentRoutePath: String = "/learn"

    public var onLoadingChanged: (@MainActor (Bool) -> Void)?
    public var onNetworkError: (@MainActor (Error) -> Void)?
    public var onOpenExternalURL: (@MainActor (URL, ExternalOpenMode) -> Void)?
    public var onRouteStateChanged: (@MainActor (NavigationSetRouteStatePayload) -> Void)?
    public var onThemeSync: (@MainActor (ThemeSyncPayload) -> Void)?

    nonisolated(unsafe) private var keyboardObservers: [any NSObjectProtocol] = []
    private var lastKeyboardMetrics = KeyboardMetricsPayload()

    private static let allowedSubframeHosts: Set<String> = [
        "www.youtube-nocookie.com",
        "youtube-nocookie.com",
        "www.youtube.com",
        "youtube.com",
    ]

    public init(
        baseURL: URL,
        dispatcher: NativeBridgeDispatcher,
        originValidator: OriginValidator = NativeBridgeDispatcher.defaultOriginValidator(),
        deepLinkRouter: DeepLinkRouter? = nil
    ) {
        self.baseURL = baseURL
        self.dispatcher = dispatcher
        self.originValidator = originValidator
        self.deepLinkRouter = deepLinkRouter ?? DeepLinkRouter(originValidator: originValidator)
        super.init()
        configureDispatcherCallbacks()
        installKeyboardObservers()
    }

    deinit {
        for observer in keyboardObservers {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    private func configureDispatcherCallbacks() {
        dispatcher.onOpenExternalURL = { [weak self] url, mode in
            self?.openExternal(url: url, mode: mode)
        }
        dispatcher.onRouteStateChanged = { [weak self] state in
            self?.currentRoutePath = DeepLinkRouter.sanitizeRelativePath(state.path)
            self?.onRouteStateChanged?(state)
        }
        dispatcher.onThemeSync = { [weak self] theme in
            self?.applyThemeToWebView(theme)
            self?.onThemeSync?(theme)
        }
    }

    // MARK: - Navigation & Deep Linking

    public func loadInitialStudio(path: String = "/learn") {
        let safePath = DeepLinkRouter.sanitizeRelativePath(path)
        currentRoutePath = safePath
        guard let url = resolveAppURL(forRelativePath: safePath) else { return }
        var request = URLRequest(url: url)
        request.setValue("ios-native", forHTTPHeaderField: "X-Client-Platform")
        webView?.load(request)
    }

    /// Navigates cleanly without a cold reload when the web studio is already mounted on an allowed origin.
    public func navigate(toRelativePath path: String, source: NativeNavigationSource) {
        let safePath = DeepLinkRouter.sanitizeRelativePath(path)
        currentRoutePath = safePath
        if hasCompletedInitialLoad,
           let currentURL = webView?.url,
           originValidator.isAllowed(url: currentURL, isMainFrame: true) {
            dispatcher.emit(
                event: .nativeNavigate,
                detail: NativeNavigateEventDetail(path: safePath, source: source)
            )
        } else {
            loadInitialStudio(path: safePath)
        }
    }

    public func reloadCurrentRoute() {
        if let webView, let url = webView.url, originValidator.isAllowed(url: url, isMainFrame: true) {
            webView.reload()
        } else {
            loadInitialStudio(path: currentRoutePath)
        }
    }

    /// Loads the bundled local `OfflineFallback.html` so WebKit never displays a raw Safari error view.
    public func loadBundledOfflineFallback() {
        guard let url = Bundle.main.url(forResource: "OfflineFallback", withExtension: "html") else {
            return
        }
        webView?.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    public func emitLifecycle(_ state: NativeLifecycleState, isOnline: Bool) {
        dispatcher.emit(
            event: .nativeLifecycleChanged,
            detail: NativeLifecycleChangedEventDetail(state: state, isOnline: isOnline)
        )
        if state == .active, let webView {
            let script = NativeBridgeInjector.makeForegroundResumeScript()
            Task { @MainActor in
                _ = try? await webView.evaluateJavaScript(script, in: nil, contentWorld: .page)
            }
        }
    }

    public func emitBackgroundExpiring() {
        guard let webView else { return }
        let script = NativeBridgeInjector.makeBackgroundExpiringScript()
        Task { @MainActor in
            _ = try? await webView.evaluateJavaScript(script, in: nil, contentWorld: .page)
        }
    }

    public func emitAppearanceChanged(style: UIUserInterfaceStyle) {
        let systemTheme: ResolvedTheme = style == .dark ? .dark : .light
        dispatcher.emit(
            event: .nativeAppearanceChanged,
            detail: NativeAppearanceChangedEventDetail(
                systemTheme: systemTheme,
                reducedMotion: UIAccessibility.isReduceMotionEnabled,
                reducedTransparency: UIAccessibility.isReduceTransparencyEnabled,
                highContrast: UIAccessibility.isDarkerSystemColorsEnabled
            )
        )
    }

    public func emitViewportMetrics() {
        let metrics = dispatcher.currentWindowMetrics(keyboard: lastKeyboardMetrics)
        dispatcher.emit(event: .nativeViewportChanged, detail: metrics)
        dispatcher.emit(
            event: .nativeSafeAreaChanged,
            detail: NativeSafeAreaChangedEventDetail(
                safeArea: metrics.safeArea,
                orientation: metrics.orientation
            )
        )
    }

    // MARK: - WKNavigationDelegate

    public func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else {
            return .cancel
        }

        let scheme = url.scheme?.lowercased() ?? ""

        // Allow bundled offline fallback HTML and about:blank.
        if scheme == "about" || scheme == "file" {
            return .allow
        }

        // Intercept diversified:// custom scheme links inside WebView.
        if scheme == DeepLinkRouter.customScheme {
            if let route = deepLinkRouter.route(for: url), let webPath = route.webPath {
                navigate(toRelativePath: webPath, source: .urlScheme)
            }
            return .cancel
        }

        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if !isMainFrame {
            if let host = url.host?.lowercased(), Self.allowedSubframeHosts.contains(host), scheme == "https" {
                return .allow
            }
            if originValidator.isAllowed(url: url, isMainFrame: true) {
                return .allow
            }
            return .cancel
        }

        if originValidator.isAllowed(url: url, isMainFrame: true) {
            return .allow
        }

        // External links (Damodaran PDFs, NYU Stern, YouTube, etc.) open in SFSafariViewController
        // or the system browser instead of trapping the learner inside WKWebView.
        if scheme == "https" || scheme == "http" {
            let host = url.host?.lowercased() ?? ""
            let mode: ExternalOpenMode = (host == "youtu.be" || host.hasSuffix("youtube.com"))
                ? .systemBrowser
                : .safariVC
            openExternal(url: url, mode: mode)
        }
        return .cancel
    }

    public func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        onLoadingChanged?(true)
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        onLoadingChanged?(false)
        if let url = webView.url, originValidator.isAllowed(url: url, isMainFrame: true) {
            hasCompletedInitialLoad = true
            emitViewportMetrics()
        }
    }

    public func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: any Error
    ) {
        onLoadingChanged?(false)
        handleNavigationFailure(error)
    }

    public func webView(
        _ webView: WKWebView,
        didFail navigation: WKNavigation!,
        withError error: any Error
    ) {
        onLoadingChanged?(false)
        handleNavigationFailure(error)
    }

    public func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        hasCompletedInitialLoad = false
        reloadCurrentRoute()
    }

    // MARK: - WKUIDelegate

    public func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if originValidator.isAllowed(url: url, isMainFrame: true) {
            webView.load(navigationAction.request)
        } else if let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" {
            openExternal(url: url, mode: .safariVC)
        }
        return nil
    }

    public func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async {
        await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: "Diversified", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                continuation.resume()
            })
            if let presenter = topViewController() {
                presenter.present(alert, animated: true)
            } else {
                continuation.resume()
            }
        }
    }

    public func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async -> Bool {
        await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: "Diversified", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
                continuation.resume(returning: false)
            })
            alert.addAction(UIAlertAction(title: "Continue", style: .default) { _ in
                continuation.resume(returning: true)
            })
            if let presenter = topViewController() {
                presenter.present(alert, animated: true)
            } else {
                continuation.resume(returning: false)
            }
        }
    }

    // MARK: - Private Helpers

    private func handleNavigationFailure(_ error: any Error) {
        let nsError = error as NSError
        // Ignore expected cancellations (e.g. redirecting external URLs to SFSafariViewController).
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
            return
        }
        if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 {
            return
        }
        onNetworkError?(error)
    }

    private func openExternal(url: URL, mode: ExternalOpenMode) {
        if let onOpenExternalURL {
            onOpenExternalURL(url, mode)
            return
        }

        switch mode {
        case .systemBrowser:
            Task { @MainActor in
                await UIApplication.shared.open(url)
            }
        case .safariVC:
            guard let presenter = topViewController() else {
                Task { @MainActor in
                    await UIApplication.shared.open(url)
                }
                return
            }
            let safariVC = SFSafariViewController(url: url)
            safariVC.dismissButtonStyle = .close
            presenter.present(safariVC, animated: true)
        }
    }

    private func applyThemeToWebView(_ theme: ThemeSyncPayload) {
        let bgColor = UIColor(hexString: theme.backgroundHex)
            ?? (theme.resolved == .dark ? UIColor(red: 0.051, green: 0.059, blue: 0.071, alpha: 1) : .systemBackground)
        webView?.underPageBackgroundColor = bgColor
        webView?.scrollView.backgroundColor = bgColor
        switch theme.preference {
        case .system:
            webView?.overrideUserInterfaceStyle = .unspecified
        case .light:
            webView?.overrideUserInterfaceStyle = .light
        case .dark:
            webView?.overrideUserInterfaceStyle = .dark
        }
        AppGroupStore.shared.saveOfflineTheme(theme.preference)
    }

    private func resolveAppURL(forRelativePath relativePath: String) -> URL? {
        guard var baseComponents = URLComponents(url: baseURL, resolvingAgainstBaseURL: false),
              let relComponents = URLComponents(string: relativePath) else {
            return baseURL
        }
        baseComponents.path = relComponents.path
        baseComponents.queryItems = relComponents.queryItems
        return baseComponents.url
    }

    private func installKeyboardObservers() {
        let center = NotificationCenter.default
        let willChange = center.addObserver(
            forName: UIResponder.keyboardWillChangeFrameNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let endFrame = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
            let duration = (notification.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
            Task { @MainActor [weak self] in
                guard let self, let endFrame else { return }
                let screenHeight = UIScreen.main.bounds.height
                let visibleHeight = max(0, screenHeight - endFrame.origin.y)
                self.lastKeyboardMetrics = KeyboardMetricsPayload(
                    visible: visibleHeight > 20,
                    height: Double(visibleHeight),
                    animationDurationMs: duration * 1000.0
                )
                self.emitViewportMetrics()
            }
        }

        let willHide = center.addObserver(
            forName: UIResponder.keyboardWillHideNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let duration = (notification.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.lastKeyboardMetrics = KeyboardMetricsPayload(
                    visible: false,
                    height: 0,
                    animationDurationMs: duration * 1000.0
                )
                self.emitViewportMetrics()
            }
        }

        keyboardObservers = [willChange, willHide]
    }

    private func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let keyWindow = scenes
            .first { $0.activationState == .foregroundActive }?
            .windows
            .first(where: \.isKeyWindow)
            ?? scenes.first?.windows.first

        var current = keyWindow?.rootViewController
        while let presented = current?.presentedViewController {
            current = presented
        }
        return current
    }
}

private extension UIColor {
    convenience init?(hexString: String) {
        let cleaned = hexString.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "#", with: "")
        guard cleaned.count == 6, let rgb = UInt64(cleaned, radix: 16) else {
            return nil
        }
        self.init(
            red: CGFloat((rgb >> 16) & 0xFF) / 255.0,
            green: CGFloat((rgb >> 8) & 0xFF) / 255.0,
            blue: CGFloat(rgb & 0xFF) / 255.0,
            alpha: 1.0
        )
    }
}
