import Foundation
import Testing
@testable import DiversifiedShared

@Suite("BridgeContractTests")
struct BridgeContractTests {
    private func roundTrip<T: Codable & Equatable>(_ value: T) throws -> T {
        let data = try JSONEncoder().encode(value)
        return try JSONDecoder().decode(T.self, from: data)
    }

    @Test("Protocol constants and all 10 error codes round-trip")
    func protocolConstantsAndAllTenErrorCodes() throws {
        #expect(BridgeConstants.protocolVersion == 1)
        #expect(BridgeConstants.handlerName == "diversifiedBridge")
        #expect(BridgeErrorCode.allCases.count == 10)

        let expectedCodes: Set<String> = [
            "unsupported_version",
            "unknown_method",
            "invalid_payload",
            "unauthorized_origin",
            "capability_unavailable",
            "permission_denied",
            "user_cancelled",
            "auth_failed",
            "io_failed",
            "internal_error",
        ]
        #expect(Set(BridgeErrorCode.allCases.map(\.rawValue)) == expectedCodes)

        for code in BridgeErrorCode.allCases {
            let reply = BridgeResponse<BridgeAckPayload>.failure(code: code, message: "msg-\(code.rawValue)")
            let decoded = try roundTrip(reply)
            #expect(!decoded.ok)
            #expect(decoded.data == nil)
            #expect(decoded.error?.code == code)
        }
    }

    @Test("Request and response envelopes decode with and without id")
    func requestAndResponseEnvelopesWithAndWithoutId() throws {
        let withId = BridgeRequest(
            id: "req-42",
            method: .hapticsImpact,
            payload: HapticImpactPayload(style: .medium, intensity: 0.75)
        )
        let decodedWithId = try roundTrip(withId)
        #expect(decodedWithId == withId)
        #expect(decodedWithId.v == 1)
        #expect(decodedWithId.id == "req-42")

        // Envelope without `id` still decodes cleanly.
        let rawNoId = Data(#"{"v":1,"method":"haptics.selection","payload":{}}"#.utf8)
        let rawRequest = try JSONDecoder().decode(RawBridgeRequest.self, from: rawNoId)
        #expect(rawRequest.id == nil)
        #expect(rawRequest.validateHeader() == .success(.hapticsSelection))
        _ = try rawRequest.decodePayload(BridgeEmptyPayload.self)

        // Unsupported version & unknown method validation.
        let badVersion = RawBridgeRequest(v: 2, id: "x", method: "capabilities.get", payload: nil)
        #expect(
            badVersion.validateHeader()
                == .failure(BridgeError(code: .unsupportedVersion, message: "Unsupported bridge protocol version 2; expected 1."))
        )
        let badMethod = RawBridgeRequest(v: 1, id: "y", method: "unknown.op", payload: nil)
        #expect(
            badMethod.validateHeader()
                == .failure(BridgeError(code: .unknownMethod, message: "Unknown bridge method 'unknown.op'."))
        )
    }

    @Test("All bridge namespaces round-trip typed payloads")
    func allNamespacesRoundTripPayloads() throws {
        let coveredNamespaces = Set(BridgeMethod.allCases.map(\.namespace))
        #expect(coveredNamespaces == Set(BridgeNamespace.allCases))

        // 1. capabilities
        let caps = NativeCapabilitiesPayload(
            iosVersion: "26.1",
            appVersion: "2.0.0",
            buildNumber: "42",
            features: CapabilitiesFeatureFlags(
                liveActivities: true,
                dynamicIsland: true,
                widgets: true,
                haptics: true,
                coreHaptics: true,
                appleSignIn: true,
                webAuthSession: true,
                nativeShare: true,
                nativeFileImport: true,
                pushNotifications: true,
                spotlight: true,
                appIntents: true,
                liquidGlass: true
            ),
            notificationStatus: .authorized,
            safeArea: SafeAreaInsetsPayload(top: 62, right: 0, bottom: 34, left: 0)
        )
        #expect(try roundTrip(BridgeResponse.success(caps)) == BridgeResponse.success(caps))

        // 2. liveActivity & widget
        let lessonState = DiversifiedLessonState(
            courseTitle: "Accounting",
            lessonTitle: "The Statement of Cash Flows",
            lessonStep: .visual,
            tutorPhase: .streaming,
            progressPct: 60,
            activeWidgetName: "FCFF Model",
            isConfusionMode: false,
            stepIndex: 3,
            activeStepId: "acc-04-cash-flow-statement--s3",
            quizAnswered: nil,
            quizTotal: nil,
            examScorePct: nil,
            examUnlocked: false,
            streakCount: 5,
            sessionStartedAtEpoch: 1_765_520_000
        )
        let startReq = BridgeRequest(
            id: "la-1",
            method: .liveActivityStart,
            payload: LiveActivityStartPayload(
                courseSlug: "accounting",
                courseCode: "ACC-101",
                lessonId: "acc-04-cash-flow-statement",
                lessonTitle: "The Statement of Cash Flows",
                totalSteps: 4,
                relevanceScore: 80,
                state: lessonState
            )
        )
        #expect(try roundTrip(startReq) == startReq)
        let startResp = LiveActivityStartResponse(started: true, activityId: "act-1", reused: false, pushToken: "abcd1234")
        #expect(try roundTrip(startResp) == startResp)

        let updateReq = BridgeRequest(
            id: "la-2",
            method: .liveActivityUpdate,
            payload: LiveActivityUpdatePayload(
                lessonId: "acc-04-cash-flow-statement",
                relevanceScore: 90,
                alertTitle: "Step Ready",
                alertBody: "Continue your lesson",
                state: lessonState
            )
        )
        #expect(try roundTrip(updateReq) == updateReq)

        let endReq = BridgeRequest(
            id: "la-3",
            method: .liveActivityEnd,
            payload: LiveActivityEndPayload(
                lessonId: "acc-04-cash-flow-statement",
                dismissalPolicy: .afterSeconds,
                afterSeconds: 1800,
                finalState: lessonState
            )
        )
        #expect(try roundTrip(endReq) == endReq)

        let widgetSync = BridgeRequest(
            id: "w-1",
            method: .widgetSyncProgress,
            payload: WidgetSyncProgressPayload(
                masteredLessons: 12,
                totalLessons: 45,
                completedCourses: 2,
                totalCourses: 7,
                currentCourseSlug: "foundations-of-finance",
                currentCourseTitle: "Foundations of Finance",
                currentLessonId: "fin-05-equity-and-option-basics",
                currentLessonTitle: "Equity Valuation & Option Thinking Basics",
                currentLessonPercent: 50,
                streakCount: 7,
                updatedAtEpochMs: 1_765_520_000_000
            )
        )
        #expect(try roundTrip(widgetSync) == widgetSync)

        // 3. haptics
        for preset in HapticPatternPreset.allCases {
            let req = BridgeRequest(method: .hapticsPattern, payload: HapticPatternPayload(preset: preset))
            #expect(try roundTrip(req) == req)
        }
        let notifReq = BridgeRequest(method: .hapticsNotification, payload: HapticNotificationPayload(type: .success))
        #expect(try roundTrip(notifReq) == notifReq)

        // 4. share
        let exportReq = BridgeRequest(
            method: .shareJsonExport,
            payload: ShareJsonExportPayload(filename: "progress.json", json: "{}", title: "Diversified Backup")
        )
        #expect(try roundTrip(exportReq) == exportReq)
        let textReq = BridgeRequest(
            method: .shareText,
            payload: ShareTextPayload(title: "WACC Result", text: "8.35%", url: "https://diversified.app/learn/valuation")
        )
        #expect(try roundTrip(textReq) == textReq)
        let importReq = BridgeRequest(method: .shareImportJson, payload: ShareImportJsonPayload(maxBytes: 1_048_576))
        #expect(try roundTrip(importReq) == importReq)
        let importResp = ShareImportJsonResponse(cancelled: false, filename: "progress.json", json: "{\"schema_version\":1}")
        #expect(try roundTrip(importResp) == importResp)

        // 5. auth
        let user = AuthUserPayload(id: "user_1", email: "alex@example.com", firstName: "Alex", lastName: "Learner")
        let signInReq = BridgeRequest(method: .authSignIn, payload: AuthSignInPayload(provider: .apple, returnTo: "/learn"))
        #expect(try roundTrip(signInReq) == signInReq)
        let signInResp = AuthSignInResponse(authenticated: true, user: user, redirectTo: "/learn")
        #expect(try roundTrip(signInResp) == signInResp)
        let deleteReq = BridgeRequest(
            method: .authDeleteAccount,
            payload: AuthDeleteAccountPayload(confirm: "DELETE", appleAuthorizationCode: "code-123")
        )
        #expect(try roundTrip(deleteReq) == deleteReq)

        // 6. push
        let pushReq = BridgeRequest(method: .pushRequestPermission, payload: PushRequestPermissionPayload(provisional: false))
        #expect(try roundTrip(pushReq) == pushReq)
        let pushResp = PushTokensResponse(
            status: .authorized,
            apnsDeviceToken: "deadbeef",
            liveActivityPushToStartToken: "cafebabe",
            bundleId: "com.diversified.app",
            environment: .production
        )
        #expect(try roundTrip(pushResp) == pushResp)

        // 7. navigation
        let openExt = BridgeRequest(
            method: .navigationOpenExternal,
            payload: NavigationOpenExternalPayload(url: "https://www.stern.nyu.edu/~adamodar/", mode: .safariVC)
        )
        #expect(try roundTrip(openExt) == openExt)
        let routeState = BridgeRequest(
            method: .navigationSetRouteState,
            payload: NavigationSetRouteStatePayload(
                path: "/learn/accounting?lesson=acc-01-financial-statements-overview",
                title: "Accounting",
                courseSlug: "accounting",
                lessonId: "acc-01-financial-statements-overview",
                canGoBack: true
            )
        )
        #expect(try roundTrip(routeState) == routeState)

        // 8. theme
        let themeReq = BridgeRequest(
            method: .themeSync,
            payload: ThemeSyncPayload(
                resolved: .dark,
                preference: .system,
                backgroundHex: "#10120f",
                statusBarStyle: .lightContent
            )
        )
        #expect(try roundTrip(themeReq) == themeReq)

        // 9. viewport
        let metrics = ViewportMetricsPayload(
            safeArea: SafeAreaInsetsPayload(top: 68, right: 0, bottom: 34, left: 0),
            keyboard: KeyboardMetricsPayload(visible: true, height: 302, animationDurationMs: 250),
            orientation: .portrait,
            windowSize: ViewportSizePayload(width: 420, height: 912)
        )
        #expect(try roundTrip(metrics) == metrics)
        let turnActive = BridgeRequest(
            method: .viewportSetTurnActive,
            payload: ViewportSetTurnActivePayload(active: true, turnId: "turn-99")
        )
        #expect(try roundTrip(turnActive) == turnActive)
    }

    @Test("Swift -> JS push event envelopes round-trip")
    func swiftToJSEventsRoundTrip() throws {
        let navEvent = BridgeEventEnvelope(
            event: .nativeNavigate,
            detail: NativeNavigateEventDetail(
                path: "/learn/accounting?lesson=acc-01-financial-statements-overview&action=quick_quiz",
                source: .liveActivity
            )
        )
        #expect(try roundTrip(navEvent) == navEvent)

        let lifecycleEvent = BridgeEventEnvelope(
            event: .nativeLifecycleChanged,
            detail: NativeLifecycleChangedEventDetail(state: .background, isOnline: true)
        )
        #expect(try roundTrip(lifecycleEvent) == lifecycleEvent)

        let authEvent = BridgeEventEnvelope(
            event: .nativeAuthChanged,
            detail: NativeAuthChangedEventDetail(
                authenticated: true,
                user: AuthUserPayload(id: "u1", email: "alex@example.com"),
                reason: "sign_in"
            )
        )
        #expect(try roundTrip(authEvent) == authEvent)

        let safeAreaEvent = BridgeEventEnvelope(
            event: .nativeSafeAreaChanged,
            detail: NativeSafeAreaChangedEventDetail(
                safeArea: SafeAreaInsetsPayload(top: 20, right: 62, bottom: 20, left: 62),
                orientation: .landscapeLeft
            )
        )
        #expect(try roundTrip(safeAreaEvent) == safeAreaEvent)

        let pushEvent = BridgeEventEnvelope(
            event: .pushTokenUpdated,
            detail: PushTokenUpdatedEventDetail(
                kind: .liveActivityUpdate,
                token: "aabbccdd",
                activityId: "acc-01-financial-statements-overview",
                environment: .sandbox
            )
        )
        #expect(try roundTrip(pushEvent) == pushEvent)
    }

    @Test("Live Activity state stays strictly under 4 KB and clamps labels")
    func liveActivityStateBudgetClampingAndEpochParity() throws {
        let epoch: TimeInterval = 1_765_520_000
        let attrs = DiversifiedLessonAttributes(
            lessonId: "acc-04-cash-flow-statement",
            courseSlug: "accounting",
            courseCode: "ACC-101",
            lessonTitle: String(repeating: "A", count: 120),
            totalSteps: 4
        )
        #expect(attrs.lessonTitle.count == DiversifiedLessonState.maxLessonTitleLength)

        let state = DiversifiedLessonState(
            courseTitle: String(repeating: "C", count: 80),
            lessonTitle: String(repeating: "L", count: 120),
            lessonStep: .quiz,
            tutorPhase: .waitingAnswer,
            progressPct: 145,
            activeWidgetName: String(repeating: "W", count: 60),
            isConfusionMode: true,
            stepIndex: 4,
            activeStepId: "acc-04-cash-flow-statement--exam",
            quizAnswered: 3,
            quizTotal: 5,
            examScorePct: 80,
            examUnlocked: true,
            streakCount: 42,
            sessionStartedAtEpoch: epoch
        )

        #expect(state.courseTitle.count == 36)
        #expect(state.lessonTitle.count == 56)
        #expect(state.activeWidgetName?.count == 28)
        #expect(state.progressPct == 100)
        #expect(state.sessionStartedAt == Date(timeIntervalSince1970: epoch))

        let stateBytes = try state.utf8ByteCount()
        let combinedBytes = try attrs.combinedUTF8ByteCount(state: state)
        #expect(try state.fitsActivityKitBudget())
        #expect(stateBytes < 1500)
        #expect(combinedBytes < 1500)
        #expect(combinedBytes < DiversifiedLessonState.activityKitByteLimit)

        for widget in WidgetName.allCases {
            let label = DiversifiedWidgetLabels.shortLabel(widgetName: widget)
            #expect(!label.isEmpty)
            #expect(label.count <= DiversifiedLessonState.maxWidgetNameLength)
        }
        for preset in CalculatorPreset.namedPresets {
            let label = DiversifiedWidgetLabels.shortLabel(widgetName: .valuationCalculator, preset: preset)
            #expect(!label.isEmpty)
            #expect(label.count <= DiversifiedLessonState.maxWidgetNameLength)
        }
    }

    @Test("Live Activity action coordinator stages pending deep link in AppGroupStore")
    func liveActivityActionCoordinatorStagesDeepLink() {
        let suite = "group.com.diversified.test.\(UUID().uuidString)"
        let store = AppGroupStore(suiteName: suite)
        defer { store.resetAll() }

        let url = DiversifiedLiveActivityActionCoordinator.stageActionURL(
            courseSlug: "valuation",
            lessonId: "val-02-cost-of-capital",
            stepId: "val-02-cost-of-capital--s2",
            action: .quickQuiz,
            store: store
        )
        #expect(
            url.absoluteString
                == "diversified://learn/valuation?lesson=val-02-cost-of-capital&step=val-02-cost-of-capital--s2&action=quick_quiz"
        )
        #expect(store.consumePendingDeepLink() == url)
        #expect(store.consumePendingDeepLink() == nil)
    }
}
