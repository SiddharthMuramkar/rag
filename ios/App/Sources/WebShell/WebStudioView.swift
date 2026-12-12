import DiversifiedShared
import SwiftUI
import UIKit
import WebKit

/// Hardened `UIViewRepresentable` wrapping `WKWebView` for iOS 17–26.
///
/// Design invariants:
/// - Must be hosted edge-to-edge with `.ignoresSafeArea()` AND
///   `webView.scrollView.contentInsetAdjustmentBehavior = .never` so WebKit feeds exact hardware
///   `env(safe-area-inset-*)` values into CSS without UIKit double-insetting.
/// - Attaches `NativeBridgeInjector` at `.atDocumentStart` (main frame only, `WKContentWorld.page`)
///   and registers a weak `ScriptMessageProxy` for `"diversifiedBridge"` (removed cleanly in `dismantleUIView`).
/// - Uses `applicationNameForUserAgent = "DiversifiediOS/2.0"` without spoofing WebKit's core UA.
public struct WebStudioView: UIViewRepresentable {
    public let coordinator: WebStudioCoordinator
    public let initialPath: String
    public let colorScheme: ColorScheme

    public init(
        coordinator: WebStudioCoordinator,
        initialPath: String = "/learn",
        colorScheme: ColorScheme
    ) {
        self.coordinator = coordinator
        self.initialPath = initialPath
        self.colorScheme = colorScheme
    }

    public func makeCoordinator() -> WebStudioCoordinator {
        coordinator
    }

    public func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.applicationNameForUserAgent = "DiversifiediOS/2.0"

        let userContentController = WKUserContentController()
        let capabilities = coordinator.dispatcher.buildCapabilitiesSnapshot()
        let bootstrapScript = NativeBridgeInjector.makeBootstrapUserScript(capabilities: capabilities)
        userContentController.addUserScript(bootstrapScript)

        let proxy = ScriptMessageProxy(delegate: coordinator.dispatcher)
        userContentController.addScriptMessageHandler(
            proxy,
            contentWorld: .page,
            name: BridgeConstants.handlerName
        )
        configuration.userContentController = userContentController

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = coordinator
        webView.uiDelegate = coordinator
        webView.allowsBackForwardNavigationGestures = true
        // Prevent double safe-area insets; CSS consumes env(safe-area-inset-*) directly.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.underPageBackgroundColor = backgroundUIColor(for: colorScheme)
        webView.accessibilityIdentifier = "diversified.webStudioView"

        #if DEBUG
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        #endif

        coordinator.webView = webView
        coordinator.dispatcher.webView = webView
        coordinator.loadInitialStudio(path: initialPath)
        return webView
    }

    public func updateUIView(_ webView: WKWebView, context: Context) {
        let bg = backgroundUIColor(for: colorScheme)
        if webView.underPageBackgroundColor != bg {
            webView.underPageBackgroundColor = bg
        }
    }

    public static func dismantleUIView(_ webView: WKWebView, coordinator: WebStudioCoordinator) {
        webView.stopLoading()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: BridgeConstants.handlerName,
            contentWorld: .page
        )
        webView.configuration.userContentController.removeAllUserScripts()
        if coordinator.webView === webView {
            coordinator.webView = nil
        }
        if coordinator.dispatcher.webView === webView {
            coordinator.dispatcher.webView = nil
        }
    }

    private func backgroundUIColor(for scheme: ColorScheme) -> UIColor {
        scheme == .dark
            ? UIColor(red: 0.051, green: 0.059, blue: 0.071, alpha: 1.0)
            : UIColor.systemBackground
    }
}
