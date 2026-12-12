import DiversifiedShared
import Foundation
import UIKit
import UserNotifications

/// Injectable protocol for push notification permissions and APNs token reporting.
@MainActor
public protocol PushNotificationManaging: AnyObject {
    var authorizationState: NotificationAuthorizationState { get }
    var apnsDeviceToken: String? { get }
    var liveActivityPushToStartToken: String? { get }
    func refreshAuthorizationStatus() async -> NotificationAuthorizationState
    func requestPermission(provisional: Bool) async -> PushTokensResponse
    func currentTokensResponse() async -> PushTokensResponse
    func unregisterAllTokens(baseURL: URL, bearerToken: String?) async
}

/// Coordinates `UNUserNotificationCenter` permissions, APNs device token registration,
/// Live Activity push token forwarding, and sign-out token unregistration.
@MainActor
public final class PushNotificationManager: PushNotificationManaging {
    public static let shared = PushNotificationManager()

    public private(set) var authorizationState: NotificationAuthorizationState = .notDetermined
    public private(set) var apnsDeviceToken: String?
    public private(set) var liveActivityPushToStartToken: String?
    private var knownTokens: Set<String> = []

    public let bundleId: String
    public let environment: PushEnvironment

    public var onTokenUpdated: (@MainActor (PushTokenUpdatedEventDetail) -> Void)?

    public init(
        bundleId: String = Bundle.main.bundleIdentifier ?? "com.diversified.app",
        environment: PushEnvironment? = nil
    ) {
        self.bundleId = bundleId
        if let environment {
            self.environment = environment
        } else {
            let apsEnv = (Bundle.main.infoDictionary?["DiversifiedAPSEnvironment"] as? String)?
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .lowercased()
            if apsEnv == "production" {
                self.environment = .production
            } else {
                #if DEBUG
                self.environment = .sandbox
                #else
                self.environment = .production
                #endif
            }
        }
    }

    // MARK: - Permissions

    public func refreshAuthorizationStatus() async -> NotificationAuthorizationState {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let mapped = mapAuthorizationStatus(settings.authorizationStatus)
        authorizationState = mapped
        return mapped
    }

    public func requestPermission(provisional: Bool) async -> PushTokensResponse {
        var options: UNAuthorizationOptions = [.alert, .sound, .badge]
        if provisional {
            options.insert(.provisional)
        }

        let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: options)) ?? false
        let updatedStatus = await refreshAuthorizationStatus()
        if granted || updatedStatus == .authorized || updatedStatus == .provisional {
            UIApplication.shared.registerForRemoteNotifications()
        }
        return await currentTokensResponse()
    }

    public func currentTokensResponse() async -> PushTokensResponse {
        let status = await refreshAuthorizationStatus()
        return PushTokensResponse(
            status: status,
            apnsDeviceToken: apnsDeviceToken,
            liveActivityPushToStartToken: liveActivityPushToStartToken,
            bundleId: bundleId,
            environment: environment
        )
    }

    // MARK: - APNs & Live Activity Token Callbacks

    public func didRegisterForRemoteNotifications(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        apnsDeviceToken = hex
        knownTokens.insert(hex)
        emitAndSyncToken(kind: .apnsAlert, token: hex, activityId: nil)
    }

    public func recordLiveActivityToken(kind: PushTokenKind, token: String, activityId: String?) {
        guard !token.isEmpty else { return }
        if kind == .liveActivityStart {
            liveActivityPushToStartToken = token
        }
        knownTokens.insert(token)
        emitAndSyncToken(kind: kind, token: token, activityId: activityId)
    }

    // MARK: - Backend Token Sync

    public func unregisterAllTokens(baseURL: URL, bearerToken: String?) async {
        let tokens = knownTokens
        knownTokens.removeAll()
        apnsDeviceToken = nil
        liveActivityPushToStartToken = nil

        guard !tokens.isEmpty,
              let bearerToken,
              !bearerToken.isEmpty,
              let endpoint = URL(string: "/api/rag/api/mobile/push/unregister", relativeTo: baseURL) else {
            return
        }

        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }

        for token in tokens {
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
            request.httpBody = try? JSONEncoder().encode(["token": token])
            _ = try? await session.data(for: request)
        }
    }

    // MARK: - Private Helpers

    private func emitAndSyncToken(kind: PushTokenKind, token: String, activityId: String?) {
        let detail = PushTokenUpdatedEventDetail(
            kind: kind,
            token: token,
            activityId: activityId,
            bundleId: bundleId,
            environment: environment
        )
        onTokenUpdated?(detail)

        // Also register directly via Keychain Bearer token when available (e.g. background token rotation).
        guard let session = KeychainStore.shared.loadSession(),
              !session.accessToken.isEmpty else {
            return
        }

        let baseURL = AuthCoordinator.shared.baseURL
        guard let endpoint = URL(string: "/api/rag/api/mobile/push/register", relativeTo: baseURL) else {
            return
        }

        let payload = RegisterPushBody(
            token: token,
            kind: kind.rawValue,
            activityId: activityId,
            bundleId: bundleId,
            environment: environment.rawValue
        )
        let accessToken = session.accessToken

        Task.detached(priority: .utility) {
            let urlSession = URLSession(configuration: .ephemeral)
            defer { urlSession.invalidateAndCancel() }
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
            request.httpBody = try? JSONEncoder().encode(payload)
            _ = try? await urlSession.data(for: request)
        }
    }

    private func mapAuthorizationStatus(_ status: UNAuthorizationStatus) -> NotificationAuthorizationState {
        switch status {
        case .authorized, .ephemeral:
            return .authorized
        case .provisional:
            return .provisional
        case .denied:
            return .denied
        case .notDetermined:
            return .notDetermined
        @unknown default:
            return .notDetermined
        }
    }

    private struct RegisterPushBody: Encodable, Sendable {
        let token: String
        let kind: String
        let activityId: String?
        let bundleId: String
        let environment: String

        private enum CodingKeys: String, CodingKey {
            case token
            case kind
            case activityId = "activity_id"
            case bundleId = "bundle_id"
            case environment
        }
    }
}
