import DiversifiedShared
import Foundation
import WebKit
import XCTest
@testable import DiversifiedApp

@MainActor
final class NativeBridgeDispatcherTests: XCTestCase {
    private var liveActivity: MockLiveActivityManager!
    private var haptics: MockHapticsEngine!
    private var auth: MockAuthCoordinator!
    private var share: MockSharePresenter!
    private var push: MockPushManager!
    private var dispatcher: NativeBridgeDispatcher!

    private let trustedURL = URL(string: "https://diversified.app/learn/valuation")!

    override func setUp() {
        super.setUp()
        liveActivity = MockLiveActivityManager()
        haptics = MockHapticsEngine()
        auth = MockAuthCoordinator()
        share = MockSharePresenter()
        push = MockPushManager()
        dispatcher = NativeBridgeDispatcher(
            originValidator: .production,
            liveActivityManager: liveActivity,
            hapticsEngine: haptics,
            authCoordinator: auth,
            sharePresenter: share,
            pushManager: push
        )
    }

    // MARK: - Security & Protocol Header Tests

    func testRejectsSubframesAndUntrustedOrigins() async {
        let req = RawBridgeRequest(method: "haptics.selection", payload: .object([:]))

        let subframeReply = await dispatcher.dispatch(
            rawRequest: req,
            originURL: trustedURL,
            isMainFrame: false
        )
        XCTAssertEqual(subframeReply["ok"] as? Bool, false)
        XCTAssertEqual((subframeReply["error"] as? [String: Any])?["code"] as? String, "unauthorized_origin")

        let youtubeURL = URL(string: "https://www.youtube-nocookie.com/embed/abc")!
        let youtubeReply = await dispatcher.dispatch(
            rawRequest: req,
            originURL: youtubeURL,
            isMainFrame: true
        )
        XCTAssertEqual(youtubeReply["ok"] as? Bool, false)
        XCTAssertEqual((youtubeReply["error"] as? [String: Any])?["code"] as? String, "unauthorized_origin")

        let insecureHTTP = URL(string: "http://diversified.app/learn")!
        let httpReply = await dispatcher.dispatch(
            rawRequest: req,
            originURL: insecureHTTP,
            isMainFrame: true
        )
        XCTAssertEqual(httpReply["ok"] as? Bool, false)
        XCTAssertEqual((httpReply["error"] as? [String: Any])?["code"] as? String, "unauthorized_origin")
    }

    func testRejectsUnsupportedVersionAndUnknownMethod() async {
        let badVersion = RawBridgeRequest(v: 99, method: "capabilities.get", payload: .object([:]))
        let versionReply = await dispatcher.dispatch(rawRequest: badVersion, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(versionReply["ok"] as? Bool, false)
        XCTAssertEqual((versionReply["error"] as? [String: Any])?["code"] as? String, "unsupported_version")

        let badMethod = RawBridgeRequest(v: 1, method: "unknown.action", payload: .object([:]))
        let methodReply = await dispatcher.dispatch(rawRequest: badMethod, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(methodReply["ok"] as? Bool, false)
        XCTAssertEqual((methodReply["error"] as? [String: Any])?["code"] as? String, "unknown_method")
    }

    // MARK: - Namespace Dispatch Tests

    func testCapabilitiesAndViewportNamespaces() async {
        let capsReq = RawBridgeRequest(method: "capabilities.get", payload: .object([:]))
        let capsReply = await dispatcher.dispatch(rawRequest: capsReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(capsReply["ok"] as? Bool, true)
        let data = capsReply["data"] as? [String: Any]
        XCTAssertEqual(data?["platform"] as? String, "ios")
        XCTAssertEqual(data?["protocolVersion"] as? Int, 1)

        var capturedTurn: ViewportSetTurnActivePayload?
        dispatcher.onTurnActiveChanged = { capturedTurn = $0 }
        let turnReq = try! makeRawRequest(
            method: .viewportSetTurnActive,
            payload: ViewportSetTurnActivePayload(active: true, turnId: "turn-42")
        )
        let turnReply = await dispatcher.dispatch(rawRequest: turnReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(turnReply["ok"] as? Bool, true)
        XCTAssertEqual(capturedTurn, ViewportSetTurnActivePayload(active: true, turnId: "turn-42"))

        let metricsReply = await dispatcher.dispatch(
            rawRequest: RawBridgeRequest(method: "viewport.getMetrics", payload: .object([:])),
            originURL: trustedURL,
            isMainFrame: true
        )
        XCTAssertEqual(metricsReply["ok"] as? Bool, true)
    }

    func testLiveActivityAndWidgetNamespaces() async throws {
        let state = DiversifiedLessonState(
            courseTitle: "Accounting",
            lessonTitle: "The Statement of Cash Flows",
            lessonStep: .visual,
            tutorPhase: .streaming,
            progressPct: 60,
            activeWidgetName: "FCFF Model",
            stepIndex: 3,
            activeStepId: "acc-04-cash-flow-statement--s3",
            streakCount: 5,
            sessionStartedAtEpoch: 1_765_520_000
        )

        let startReq = try makeRawRequest(
            method: .liveActivityStart,
            payload: LiveActivityStartPayload(
                courseSlug: "accounting",
                courseCode: "ACC-101",
                lessonId: "acc-04-cash-flow-statement",
                lessonTitle: "The Statement of Cash Flows",
                totalSteps: 4,
                state: state
            )
        )
        let startReply = await dispatcher.dispatch(rawRequest: startReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(startReply["ok"] as? Bool, true)
        XCTAssertEqual(liveActivity.startedCount, 1)

        let updateReq = try makeRawRequest(
            method: .liveActivityUpdate,
            payload: LiveActivityUpdatePayload(lessonId: "acc-04-cash-flow-statement", state: state)
        )
        let updateReply = await dispatcher.dispatch(rawRequest: updateReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(updateReply["ok"] as? Bool, true)
        XCTAssertEqual(liveActivity.updatedCount, 1)

        let endReq = try makeRawRequest(
            method: .liveActivityEnd,
            payload: LiveActivityEndPayload(lessonId: "acc-04-cash-flow-statement", dismissalPolicy: .after30Minutes)
        )
        let endReply = await dispatcher.dispatch(rawRequest: endReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(endReply["ok"] as? Bool, true)
        XCTAssertEqual(liveActivity.endedCount, 1)

        let widgetReq = try makeRawRequest(
            method: .widgetSyncProgress,
            payload: WidgetSyncProgressPayload(
                masteredLessons: 14,
                totalLessons: 45,
                completedCourses: 2,
                totalCourses: 7,
                currentCourseSlug: "valuation",
                currentLessonId: "val-02-cost-of-capital",
                updatedAtEpochMs: 1_765_520_000_000
            )
        )
        let widgetReply = await dispatcher.dispatch(rawRequest: widgetReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(widgetReply["ok"] as? Bool, true)
        XCTAssertEqual(liveActivity.syncedWidgetPayloads.count, 1)
    }

    func testHapticsSharePushAuthNavigationAndThemeNamespaces() async throws {
        // Haptics
        let triggerReq = RawBridgeRequest(
            method: "haptics.trigger",
            payload: .object(["pattern": .string("optimal_star")])
        )
        let triggerReply = await dispatcher.dispatch(rawRequest: triggerReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(triggerReply["ok"] as? Bool, true)
        XCTAssertEqual(haptics.triggeredRawPatterns, ["optimal_star"])

        let patternReq = try makeRawRequest(
            method: .hapticsPattern,
            payload: HapticPatternPayload(preset: .creditCliff)
        )
        _ = await dispatcher.dispatch(rawRequest: patternReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(haptics.playedPresets, [.creditCliff])

        // Share (including web `content` alias)
        let shareReq = RawBridgeRequest(
            method: "share.jsonExport",
            payload: .object([
                "filename": .string("backup.json"),
                "content": .string("{\"schema_version\":1}"),
            ])
        )
        let shareReply = await dispatcher.dispatch(rawRequest: shareReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(shareReply["ok"] as? Bool, true)
        XCTAssertEqual(share.exportedFilenames, ["backup.json"])

        let importReply = await dispatcher.dispatch(
            rawRequest: RawBridgeRequest(method: "share.importJson", payload: .object([:])),
            originURL: trustedURL,
            isMainFrame: true
        )
        XCTAssertEqual(importReply["ok"] as? Bool, true)

        // Auth (signIn, APPLE_REAUTH, deleteAccount, signOut)
        let signInReq = try makeRawRequest(
            method: .authSignIn,
            payload: AuthSignInPayload(provider: .apple, returnTo: "/learn")
        )
        let signInReply = await dispatcher.dispatch(rawRequest: signInReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(signInReply["ok"] as? Bool, true)
        XCTAssertEqual(auth.signInProviders, [.apple])

        let reauthReq = try makeRawRequest(
            method: .authDeleteAccount,
            payload: AuthDeleteAccountPayload(confirm: "APPLE_REAUTH")
        )
        let reauthReply = await dispatcher.dispatch(rawRequest: reauthReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(reauthReply["ok"] as? Bool, true)
        XCTAssertEqual((reauthReply["data"] as? [String: Any])?["authorizationCode"] as? String, "mock-apple-code")

        let deleteReq = try makeRawRequest(
            method: .authDeleteAccount,
            payload: AuthDeleteAccountPayload(confirm: "DELETE")
        )
        let deleteReply = await dispatcher.dispatch(rawRequest: deleteReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(deleteReply["ok"] as? Bool, true)
        XCTAssertEqual(auth.deleteCallCount, 1)

        // Push
        let pushReply = await dispatcher.dispatch(
            rawRequest: RawBridgeRequest(method: "push.requestPermission", payload: .object([:])),
            originURL: trustedURL,
            isMainFrame: true
        )
        XCTAssertEqual(pushReply["ok"] as? Bool, true)

        // Navigation (blocks javascript: scheme, allows https:)
        let badNav = try makeRawRequest(
            method: .navigationOpenExternal,
            payload: NavigationOpenExternalPayload(url: "javascript:alert(1)", mode: .safariVC)
        )
        let badNavReply = await dispatcher.dispatch(rawRequest: badNav, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(badNavReply["ok"] as? Bool, false)
        XCTAssertEqual((badNavReply["error"] as? [String: Any])?["code"] as? String, "invalid_payload")

        var openedURL: URL?
        dispatcher.onOpenExternalURL = { url, _ in openedURL = url }
        let goodNav = try makeRawRequest(
            method: .navigationOpenExternal,
            payload: NavigationOpenExternalPayload(url: "https://pages.stern.nyu.edu/~adamodar/", mode: .safariVC)
        )
        let goodNavReply = await dispatcher.dispatch(rawRequest: goodNav, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(goodNavReply["ok"] as? Bool, true)
        XCTAssertEqual(openedURL?.host, "pages.stern.nyu.edu")

        // Theme
        var syncedTheme: ThemeSyncPayload?
        dispatcher.onThemeSync = { syncedTheme = $0 }
        let themeReq = try makeRawRequest(
            method: .themeSync,
            payload: ThemeSyncPayload(
                resolved: .dark,
                preference: .dark,
                backgroundHex: "#0d0f12",
                statusBarStyle: .lightContent
            )
        )
        let themeReply = await dispatcher.dispatch(rawRequest: themeReq, originURL: trustedURL, isMainFrame: true)
        XCTAssertEqual(themeReply["ok"] as? Bool, true)
        XCTAssertEqual(syncedTheme?.resolved, .dark)
    }

    // MARK: - PKCE, Bundled Curriculum & APNs Fixture Tests

    func testPKCEPairGenerationConformsToRFC7636() throws {
        let pair = try PKCEPair.generate()
        XCTAssertEqual(pair.codeVerifier.count, 43)
        XCTAssertEqual(pair.codeChallenge.count, 43)
        XCTAssertEqual(pair.state.count, 43)
        XCTAssertEqual(pair.codeChallenge, PKCEPair.sha256Base64URL(pair.codeVerifier))
        XCTAssertFalse(pair.codeVerifier.contains("+"))
        XCTAssertFalse(pair.codeVerifier.contains("/"))
        XCTAssertFalse(pair.codeVerifier.contains("="))
    }

    func testBundledOfflineCurriculumHasExactSevenCoursesAndFortyFiveLessons() {
        let document = OfflineCurriculumCatalog.shared.load(from: Bundle(for: DiversifiedAppModel.self))
        XCTAssertEqual(document.courses.count, CurriculumConstants.courseCount)
        XCTAssertEqual(document.totalLessons, CurriculumConstants.totalLessonCount)
        XCTAssertEqual(document.totalSteps, CurriculumConstants.totalStepCount)
        XCTAssertEqual(document.courses.map(\.slug), CurriculumConstants.canonicalCourseSlugs)
    }

    func testLiveActivityAPNsFixtureDecodesUnder4KB() throws {
        let testBundle = Bundle(for: NativeBridgeDispatcherTests.self)
        let url = try XCTUnwrap(testBundle.url(forResource: "live_activity_update", withExtension: "apns"))
        let rawData = try Data(contentsOf: url)
        XCTAssertLessThan(rawData.count, DiversifiedLessonState.activityKitByteLimit)

        let jsonObject = try XCTUnwrap(JSONSerialization.jsonObject(with: rawData) as? [String: Any])
        let aps = try XCTUnwrap(jsonObject["aps"] as? [String: Any])
        let contentStateObject = try XCTUnwrap(aps["content-state"])
        let stateData = try JSONSerialization.data(withJSONObject: contentStateObject)
        let decodedState = try JSONDecoder().decode(DiversifiedLessonState.self, from: stateData)

        XCTAssertEqual(decodedState.courseTitle, "Accounting")
        XCTAssertEqual(decodedState.lessonStep, .visual)
        XCTAssertEqual(decodedState.tutorPhase, .waitingAnswer)
        XCTAssertEqual(decodedState.progressPct, 60)
        XCTAssertEqual(decodedState.sessionStartedAtEpoch, 1_765_520_000)
        XCTAssertTrue(try decodedState.fitsActivityKitBudget())
    }

    func testScriptMessageProxyHoldsWeakDelegate() {
        var delegate: NativeBridgeDispatcher? = NativeBridgeDispatcher(
            originValidator: .production,
            liveActivityManager: liveActivity,
            hapticsEngine: haptics,
            authCoordinator: auth,
            sharePresenter: share,
            pushManager: push
        )
        weak var weakDelegate = delegate
        let proxy = ScriptMessageProxy(delegate: delegate!)
        delegate = nil
        XCTAssertNil(weakDelegate)
        _ = proxy
    }

    // MARK: - Helpers

    private func makeRawRequest<P: Encodable>(method: BridgeMethod, payload: P) throws -> RawBridgeRequest {
        let data = try JSONEncoder().encode(payload)
        let jsonValue = try JSONDecoder().decode(JSONValue.self, from: data)
        return RawBridgeRequest(v: BridgeConstants.protocolVersion, id: "test-1", method: method.rawValue, payload: jsonValue)
    }
}

// MARK: - Test Doubles

@MainActor
private final class MockLiveActivityManager: LiveActivityManaging {
    var areActivitiesEnabled: Bool = true
    var supportsDynamicIsland: Bool = true
    var pushToStartTokenHex: String? = "cafebabe"
    var startedCount = 0
    var updatedCount = 0
    var endedCount = 0
    var syncedWidgetPayloads: [WidgetSyncProgressPayload] = []

    func startPushToStartObserver() {}

    func start(_ payload: LiveActivityStartPayload) async throws -> LiveActivityStartResponse {
        startedCount += 1
        return LiveActivityStartResponse(started: true, activityId: "mock-activity", reused: false)
    }

    func update(_ payload: LiveActivityUpdatePayload) async throws -> Bool {
        updatedCount += 1
        return true
    }

    func end(_ payload: LiveActivityEndPayload) async {
        endedCount += 1
    }

    func endAllImmediately() async {
        endedCount += 1
    }

    func syncWidgetProgress(_ payload: WidgetSyncProgressPayload) {
        syncedWidgetPayloads.append(payload)
    }
}

@MainActor
private final class MockHapticsEngine: HapticsPlaying {
    var supportsCoreHaptics: Bool = true
    var playedPresets: [HapticPatternPreset] = []
    var triggeredRawPatterns: [String] = []

    func impact(style: HapticImpactStyle, intensity: Double?) {}
    func selection() {}
    func notification(type: HapticNotificationType) {}
    func playPattern(_ preset: HapticPatternPreset) { playedPresets.append(preset) }
    func trigger(rawPattern: String) { triggeredRawPatterns.append(rawPattern) }
}

@MainActor
private final class MockAuthCoordinator: AuthCoordinating {
    var signInProviders: [AuthProviderKind] = []
    var deleteCallCount = 0
    var currentUser: AuthUserPayload? = AuthUserPayload(id: "user_test", email: "test@diversified.app")

    func signIn(provider: AuthProviderKind, returnTo: String?, webView: WKWebView?) async throws -> AuthSignInResponse {
        signInProviders.append(provider)
        return AuthSignInResponse(authenticated: true, user: currentUser, redirectTo: returnTo ?? "/learn")
    }

    func signOut(webView: WKWebView?) async -> AuthSignOutResponse {
        currentUser = nil
        return AuthSignOutResponse(signedOut: true)
    }

    func getSession() -> AuthSessionResponse {
        AuthSessionResponse(authenticated: currentUser != nil, user: currentUser)
    }

    func syncSession(_ payload: AuthSyncSessionPayload) {
        currentUser = payload.authenticated ? payload.user : nil
    }

    func refreshSession(webView: WKWebView?) async throws -> AuthSessionResponse {
        getSession()
    }

    func requestAppleReauthorizationCode() async throws -> String {
        "mock-apple-code"
    }

    func deleteAccount(
        confirm: String?,
        appleAuthorizationCode: String?,
        webView: WKWebView?
    ) async throws -> AuthDeleteAccountResponse {
        deleteCallCount += 1
        currentUser = nil
        return AuthDeleteAccountResponse(deleted: true, requiresAppleReauth: false)
    }
}

@MainActor
private final class MockSharePresenter: SharePresenting {
    var exportedFilenames: [String] = []

    func presentJsonExport(_ payload: ShareJsonExportPayload) async throws -> ShareExportResponse {
        exportedFilenames.append(payload.filename)
        return ShareExportResponse(completed: true, activityType: "com.apple.UIKit.activity.CopyToPasteboard")
    }

    func presentTextShare(_ payload: ShareTextPayload) async throws -> ShareExportResponse {
        ShareExportResponse(completed: true)
    }

    func presentJsonImport(maxBytes: Int) async throws -> ShareImportJsonResponse {
        ShareImportJsonResponse(cancelled: false, filename: "progress.json", json: "{}")
    }
}

@MainActor
private final class MockPushManager: PushNotificationManaging {
    var authorizationState: NotificationAuthorizationState = .authorized
    var apnsDeviceToken: String? = "deadbeef"
    var liveActivityPushToStartToken: String? = "cafebabe"

    func refreshAuthorizationStatus() async -> NotificationAuthorizationState { authorizationState }

    func requestPermission(provisional: Bool) async -> PushTokensResponse {
        PushTokensResponse(
            status: authorizationState,
            apnsDeviceToken: apnsDeviceToken,
            liveActivityPushToStartToken: liveActivityPushToStartToken,
            bundleId: "com.diversified.app",
            environment: .sandbox
        )
    }

    func currentTokensResponse() async -> PushTokensResponse {
        await requestPermission(provisional: false)
    }

    func unregisterAllTokens(baseURL: URL, bearerToken: String?) async {}
}
