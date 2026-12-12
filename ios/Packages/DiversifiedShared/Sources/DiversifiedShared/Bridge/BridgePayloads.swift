import Foundation

// MARK: - 1. Capabilities

public enum NotificationAuthorizationState: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case notDetermined = "not_determined"
    case denied
    case authorized
    case provisional
}

public struct CapabilitiesFeatureFlags: Codable, Sendable, Equatable, Hashable {
    public let liveActivities: Bool
    public let dynamicIsland: Bool
    public let widgets: Bool
    public let haptics: Bool
    public let coreHaptics: Bool
    public let appleSignIn: Bool
    public let webAuthSession: Bool
    public let nativeShare: Bool
    public let nativeFileImport: Bool
    public let pushNotifications: Bool
    public let spotlight: Bool
    public let appIntents: Bool
    public let liquidGlass: Bool

    public init(
        liveActivities: Bool,
        dynamicIsland: Bool,
        widgets: Bool,
        haptics: Bool,
        coreHaptics: Bool,
        appleSignIn: Bool,
        webAuthSession: Bool,
        nativeShare: Bool,
        nativeFileImport: Bool,
        pushNotifications: Bool,
        spotlight: Bool,
        appIntents: Bool,
        liquidGlass: Bool
    ) {
        self.liveActivities = liveActivities
        self.dynamicIsland = dynamicIsland
        self.widgets = widgets
        self.haptics = haptics
        self.coreHaptics = coreHaptics
        self.appleSignIn = appleSignIn
        self.webAuthSession = webAuthSession
        self.nativeShare = nativeShare
        self.nativeFileImport = nativeFileImport
        self.pushNotifications = pushNotifications
        self.spotlight = spotlight
        self.appIntents = appIntents
        self.liquidGlass = liquidGlass
    }
}

public struct NativeCapabilitiesPayload: Codable, Sendable, Equatable, Hashable {
    public let protocolVersion: Int
    public let platform: String
    public let iosVersion: String
    public let appVersion: String
    public let buildNumber: String
    public let features: CapabilitiesFeatureFlags
    public let notificationStatus: NotificationAuthorizationState
    public let safeArea: SafeAreaInsetsPayload?

    public init(
        protocolVersion: Int = BridgeConstants.protocolVersion,
        platform: String = "ios",
        iosVersion: String,
        appVersion: String,
        buildNumber: String,
        features: CapabilitiesFeatureFlags,
        notificationStatus: NotificationAuthorizationState = .notDetermined,
        safeArea: SafeAreaInsetsPayload? = nil
    ) {
        self.protocolVersion = protocolVersion
        self.platform = platform
        self.iosVersion = iosVersion
        self.appVersion = appVersion
        self.buildNumber = buildNumber
        self.features = features
        self.notificationStatus = notificationStatus
        self.safeArea = safeArea
    }
}

// MARK: - 2. Live Activity & WidgetKit

public struct LiveActivityStartPayload: Codable, Sendable, Equatable, Hashable {
    public let courseSlug: String
    public let courseCode: String
    public let lessonId: String
    public let lessonTitle: String
    public let totalSteps: Int
    public let relevanceScore: Double?
    public let state: DiversifiedLessonState

    public init(
        courseSlug: String,
        courseCode: String,
        lessonId: String,
        lessonTitle: String,
        totalSteps: Int,
        relevanceScore: Double? = nil,
        state: DiversifiedLessonState
    ) {
        self.courseSlug = courseSlug
        self.courseCode = courseCode
        self.lessonId = lessonId
        self.lessonTitle = lessonTitle
        self.totalSteps = max(1, totalSteps)
        self.relevanceScore = relevanceScore
        self.state = state
    }
}

public struct LiveActivityStartResponse: Codable, Sendable, Equatable, Hashable {
    public let started: Bool
    public let activityId: String?
    public let reused: Bool?
    public let pushToken: String?
    public let reason: String?

    public init(
        started: Bool,
        activityId: String? = nil,
        reused: Bool? = nil,
        pushToken: String? = nil,
        reason: String? = nil
    ) {
        self.started = started
        self.activityId = activityId
        self.reused = reused
        self.pushToken = pushToken
        self.reason = reason
    }
}

public struct LiveActivityUpdatePayload: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let relevanceScore: Double?
    public let alertTitle: String?
    public let alertBody: String?
    public let state: DiversifiedLessonState

    public init(
        lessonId: String,
        relevanceScore: Double? = nil,
        alertTitle: String? = nil,
        alertBody: String? = nil,
        state: DiversifiedLessonState
    ) {
        self.lessonId = lessonId
        self.relevanceScore = relevanceScore
        self.alertTitle = alertTitle
        self.alertBody = alertBody
        self.state = state
    }
}

public enum LiveActivityDismissalPolicy: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case immediate
    case `default`
    case afterSeconds = "after_seconds"
    case after30Minutes = "after_30m"
}

public struct LiveActivityEndPayload: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String?
    public let dismissalPolicy: LiveActivityDismissalPolicy
    public let afterSeconds: Int?
    public let finalState: DiversifiedLessonState?

    public init(
        lessonId: String? = nil,
        dismissalPolicy: LiveActivityDismissalPolicy = .default,
        afterSeconds: Int? = nil,
        finalState: DiversifiedLessonState? = nil
    ) {
        self.lessonId = lessonId
        self.dismissalPolicy = dismissalPolicy
        self.afterSeconds = afterSeconds
        self.finalState = finalState
    }
}

public struct WidgetSyncProgressPayload: Codable, Sendable, Equatable, Hashable {
    public let masteredLessons: Int
    public let totalLessons: Int
    public let completedCourses: Int
    public let totalCourses: Int
    public let currentCourseSlug: String?
    public let currentCourseTitle: String?
    public let currentLessonId: String?
    public let currentLessonTitle: String?
    public let currentLessonPercent: Int?
    public let streakCount: Int?
    public let updatedAtEpochMs: Double

    public init(
        masteredLessons: Int,
        totalLessons: Int,
        completedCourses: Int,
        totalCourses: Int,
        currentCourseSlug: String? = nil,
        currentCourseTitle: String? = nil,
        currentLessonId: String? = nil,
        currentLessonTitle: String? = nil,
        currentLessonPercent: Int? = nil,
        streakCount: Int? = nil,
        updatedAtEpochMs: Double
    ) {
        self.masteredLessons = max(0, masteredLessons)
        self.totalLessons = max(0, totalLessons)
        self.completedCourses = max(0, completedCourses)
        self.totalCourses = max(0, totalCourses)
        self.currentCourseSlug = currentCourseSlug
        self.currentCourseTitle = currentCourseTitle
        self.currentLessonId = currentLessonId
        self.currentLessonTitle = currentLessonTitle
        self.currentLessonPercent = currentLessonPercent.map { min(100, max(0, $0)) }
        self.streakCount = streakCount.map { max(0, $0) }
        self.updatedAtEpochMs = updatedAtEpochMs
    }
}

// MARK: - 3. Haptics

public enum HapticImpactStyle: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case light
    case medium
    case heavy
    case soft
    case rigid
}

public struct HapticImpactPayload: Codable, Sendable, Equatable, Hashable {
    public let style: HapticImpactStyle
    public let intensity: Double?

    public init(style: HapticImpactStyle, intensity: Double? = nil) {
        self.style = style
        self.intensity = intensity.map { min(1.0, max(0.0, $0)) }
    }
}

public enum HapticNotificationType: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case success
    case warning
    case error
}

public struct HapticNotificationPayload: Codable, Sendable, Equatable, Hashable {
    public let type: HapticNotificationType

    public init(type: HapticNotificationType) {
        self.type = type
    }
}

public enum HapticPatternPreset: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case baselineSnap = "baseline_snap"
    case creditCliff = "credit_cliff"
    case optimalStar = "optimal_star"
    case doublingMilestone = "doubling_milestone"
    case masteryCelebration = "mastery_celebration"
    case quizCorrect = "quiz_correct"
    case quizWrong = "quiz_wrong"
}

public struct HapticPatternPayload: Codable, Sendable, Equatable, Hashable {
    public let preset: HapticPatternPreset

    public init(preset: HapticPatternPreset) {
        self.preset = preset
    }
}

// MARK: - 4. Share & Progress Export/Import

public struct ShareJsonExportPayload: Codable, Sendable, Equatable, Hashable {
    public let filename: String
    public let json: String
    public let title: String?

    public init(filename: String, json: String, title: String? = nil) {
        self.filename = filename
        self.json = json
        self.title = title
    }
}

public struct ShareExportResponse: Codable, Sendable, Equatable, Hashable {
    public let completed: Bool
    public let activityType: String?

    public init(completed: Bool, activityType: String? = nil) {
        self.completed = completed
        self.activityType = activityType
    }
}

public struct ShareTextPayload: Codable, Sendable, Equatable, Hashable {
    public let title: String
    public let text: String
    public let url: String?

    public init(title: String, text: String, url: String? = nil) {
        self.title = title
        self.text = text
        self.url = url
    }
}

public struct ShareImportJsonPayload: Codable, Sendable, Equatable, Hashable {
    public let maxBytes: Int?

    public init(maxBytes: Int? = 1_048_576) {
        self.maxBytes = maxBytes
    }
}

public struct ShareImportJsonResponse: Codable, Sendable, Equatable, Hashable {
    public let cancelled: Bool
    public let filename: String?
    public let json: String?

    public init(cancelled: Bool, filename: String? = nil, json: String? = nil) {
        self.cancelled = cancelled
        self.filename = filename
        self.json = json
    }
}

// MARK: - 5. Authentication & Account Deletion

public enum AuthProviderKind: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case apple
    case google
    case authkit
}

public struct AuthUserPayload: Codable, Sendable, Equatable, Hashable {
    public let id: String
    public let email: String
    public let firstName: String?
    public let lastName: String?

    public init(id: String, email: String, firstName: String? = nil, lastName: String? = nil) {
        self.id = id
        self.email = email
        self.firstName = firstName
        self.lastName = lastName
    }
}

public struct AuthSignInPayload: Codable, Sendable, Equatable, Hashable {
    public let provider: AuthProviderKind
    public let returnTo: String?

    public init(provider: AuthProviderKind, returnTo: String? = nil) {
        self.provider = provider
        self.returnTo = returnTo
    }
}

public struct AuthSignInResponse: Codable, Sendable, Equatable, Hashable {
    public let authenticated: Bool
    public let user: AuthUserPayload?
    public let redirectTo: String?

    public init(authenticated: Bool, user: AuthUserPayload? = nil, redirectTo: String? = nil) {
        self.authenticated = authenticated
        self.user = user
        self.redirectTo = redirectTo
    }
}

public struct AuthSessionResponse: Codable, Sendable, Equatable, Hashable {
    public let authenticated: Bool
    public let user: AuthUserPayload?
    public let expiresAtEpochMs: Double?

    public init(authenticated: Bool, user: AuthUserPayload? = nil, expiresAtEpochMs: Double? = nil) {
        self.authenticated = authenticated
        self.user = user
        self.expiresAtEpochMs = expiresAtEpochMs
    }
}

public struct AuthSignOutResponse: Codable, Sendable, Equatable, Hashable {
    public let signedOut: Bool

    public init(signedOut: Bool) {
        self.signedOut = signedOut
    }
}

public struct AuthDeleteAccountPayload: Codable, Sendable, Equatable, Hashable {
    public let confirm: String?
    public let appleAuthorizationCode: String?

    public init(confirm: String? = nil, appleAuthorizationCode: String? = nil) {
        self.confirm = confirm
        self.appleAuthorizationCode = appleAuthorizationCode
    }
}

public struct AuthDeleteAccountResponse: Codable, Sendable, Equatable, Hashable {
    public let deleted: Bool
    public let requiresAppleReauth: Bool?

    public init(deleted: Bool, requiresAppleReauth: Bool? = nil) {
        self.deleted = deleted
        self.requiresAppleReauth = requiresAppleReauth
    }
}

public struct AuthSyncSessionPayload: Codable, Sendable, Equatable, Hashable {
    public let authenticated: Bool
    public let user: AuthUserPayload?

    public init(authenticated: Bool, user: AuthUserPayload? = nil) {
        self.authenticated = authenticated
        self.user = user
    }
}

// MARK: - 6. Push Notifications & APNs Tokens

public enum PushEnvironment: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case sandbox
    case production
}

public enum PushTokenKind: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case apnsAlert = "apns_alert"
    case liveActivityStart = "live_activity_start"
    case liveActivityUpdate = "live_activity_update"
}

public struct PushRequestPermissionPayload: Codable, Sendable, Equatable, Hashable {
    public let provisional: Bool?

    public init(provisional: Bool? = nil) {
        self.provisional = provisional
    }
}

public struct PushTokensResponse: Codable, Sendable, Equatable, Hashable {
    public let status: NotificationAuthorizationState
    public let apnsDeviceToken: String?
    public let liveActivityPushToStartToken: String?
    public let bundleId: String
    public let environment: PushEnvironment

    public init(
        status: NotificationAuthorizationState,
        apnsDeviceToken: String? = nil,
        liveActivityPushToStartToken: String? = nil,
        bundleId: String = "com.diversified.app",
        environment: PushEnvironment = .sandbox
    ) {
        self.status = status
        self.apnsDeviceToken = apnsDeviceToken
        self.liveActivityPushToStartToken = liveActivityPushToStartToken
        self.bundleId = bundleId
        self.environment = environment
    }
}

// MARK: - 7. Navigation

public enum ExternalOpenMode: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case safariVC = "safari_vc"
    case systemBrowser = "system_browser"
}

public struct NavigationOpenExternalPayload: Codable, Sendable, Equatable, Hashable {
    public let url: String
    public let mode: ExternalOpenMode

    public init(url: String, mode: ExternalOpenMode = .safariVC) {
        self.url = url
        self.mode = mode
    }
}

public struct NavigationSetRouteStatePayload: Codable, Sendable, Equatable, Hashable {
    public let path: String
    public let title: String
    public let courseSlug: String?
    public let lessonId: String?
    public let canGoBack: Bool

    public init(
        path: String,
        title: String,
        courseSlug: String? = nil,
        lessonId: String? = nil,
        canGoBack: Bool = false
    ) {
        self.path = path
        self.title = title
        self.courseSlug = courseSlug
        self.lessonId = lessonId
        self.canGoBack = canGoBack
    }
}

// MARK: - 8. Theme

public enum ResolvedTheme: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case light
    case dark
}

public enum ThemePreference: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case system
    case light
    case dark
}

public enum StatusBarStyleKind: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case lightContent
    case darkContent
}

public struct ThemeSyncPayload: Codable, Sendable, Equatable, Hashable {
    public let resolved: ResolvedTheme
    public let preference: ThemePreference
    public let backgroundHex: String
    public let statusBarStyle: StatusBarStyleKind

    public init(
        resolved: ResolvedTheme,
        preference: ThemePreference,
        backgroundHex: String,
        statusBarStyle: StatusBarStyleKind
    ) {
        self.resolved = resolved
        self.preference = preference
        self.backgroundHex = backgroundHex
        self.statusBarStyle = statusBarStyle
    }
}

// MARK: - 9. Viewport & Turn Lifecycle

public struct SafeAreaInsetsPayload: Codable, Sendable, Equatable, Hashable {
    public let top: Double
    public let right: Double
    public let bottom: Double
    public let left: Double

    public init(top: Double = 0, right: Double = 0, bottom: Double = 0, left: Double = 0) {
        self.top = top
        self.right = right
        self.bottom = bottom
        self.left = left
    }
}

public struct KeyboardMetricsPayload: Codable, Sendable, Equatable, Hashable {
    public let visible: Bool
    public let height: Double
    public let animationDurationMs: Double

    public init(visible: Bool = false, height: Double = 0, animationDurationMs: Double = 0) {
        self.visible = visible
        self.height = max(0, height)
        self.animationDurationMs = max(0, animationDurationMs)
    }
}

public enum ViewportOrientation: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case portrait
    case landscapeLeft = "landscape_left"
    case landscapeRight = "landscape_right"
}

public struct ViewportSizePayload: Codable, Sendable, Equatable, Hashable {
    public let width: Double
    public let height: Double

    public init(width: Double, height: Double) {
        self.width = max(0, width)
        self.height = max(0, height)
    }
}

public struct ViewportMetricsPayload: Codable, Sendable, Equatable, Hashable {
    public let safeArea: SafeAreaInsetsPayload
    public let keyboard: KeyboardMetricsPayload
    public let orientation: ViewportOrientation
    public let windowSize: ViewportSizePayload

    public init(
        safeArea: SafeAreaInsetsPayload,
        keyboard: KeyboardMetricsPayload,
        orientation: ViewportOrientation,
        windowSize: ViewportSizePayload
    ) {
        self.safeArea = safeArea
        self.keyboard = keyboard
        self.orientation = orientation
        self.windowSize = windowSize
    }
}

public struct ViewportSetTurnActivePayload: Codable, Sendable, Equatable, Hashable {
    public let active: Bool
    public let turnId: String?

    public init(active: Bool, turnId: String? = nil) {
        self.active = active
        self.turnId = turnId
    }
}

// MARK: - Swift -> JS Event Detail Payloads

public enum NativeNavigationSource: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case universalLink = "universal_link"
    case urlScheme = "url_scheme"
    case widget
    case liveActivity = "live_activity"
    case siri
    case spotlight
    case notification
}

public struct NativeNavigateEventDetail: Codable, Sendable, Equatable, Hashable {
    public let path: String
    public let source: NativeNavigationSource

    public init(path: String, source: NativeNavigationSource) {
        self.path = path
        self.source = source
    }
}

public enum NativeLifecycleState: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case active
    case inactive
    case background
}

public struct NativeLifecycleChangedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let state: NativeLifecycleState
    public let isOnline: Bool

    public init(state: NativeLifecycleState, isOnline: Bool) {
        self.state = state
        self.isOnline = isOnline
    }
}

public struct NativeAuthChangedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let authenticated: Bool
    public let user: AuthUserPayload?
    public let reason: String?

    public init(authenticated: Bool, user: AuthUserPayload? = nil, reason: String? = nil) {
        self.authenticated = authenticated
        self.user = user
        self.reason = reason
    }
}

public struct NativeSafeAreaChangedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let safeArea: SafeAreaInsetsPayload
    public let orientation: ViewportOrientation?

    public init(safeArea: SafeAreaInsetsPayload, orientation: ViewportOrientation? = nil) {
        self.safeArea = safeArea
        self.orientation = orientation
    }
}

public struct NativeAppearanceChangedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let systemTheme: ResolvedTheme
    public let reducedMotion: Bool
    public let reducedTransparency: Bool
    public let highContrast: Bool

    public init(
        systemTheme: ResolvedTheme,
        reducedMotion: Bool,
        reducedTransparency: Bool,
        highContrast: Bool
    ) {
        self.systemTheme = systemTheme
        self.reducedMotion = reducedMotion
        self.reducedTransparency = reducedTransparency
        self.highContrast = highContrast
    }
}

public struct PushTokenUpdatedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let kind: PushTokenKind
    public let token: String
    public let activityId: String?
    public let bundleId: String
    public let environment: PushEnvironment

    public init(
        kind: PushTokenKind,
        token: String,
        activityId: String? = nil,
        bundleId: String = "com.diversified.app",
        environment: PushEnvironment = .sandbox
    ) {
        self.kind = kind
        self.token = token
        self.activityId = activityId
        self.bundleId = bundleId
        self.environment = environment
    }
}

public enum LiveActivityLifecycleState: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case active
    case ended
    case dismissed
    case stale
}

public struct LiveActivityStateChangedEventDetail: Codable, Sendable, Equatable, Hashable {
    public let lessonId: String
    public let activityId: String?
    public let state: LiveActivityLifecycleState

    public init(lessonId: String, activityId: String? = nil, state: LiveActivityLifecycleState) {
        self.lessonId = lessonId
        self.activityId = activityId
        self.state = state
    }
}
