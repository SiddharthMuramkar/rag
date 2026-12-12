import AuthenticationServices
import CryptoKit
import DiversifiedShared
import Foundation
import Security
import UIKit
import WebKit
import WidgetKit

// MARK: - PKCE Generator (CryptoKit S256)

/// Client-owned RFC 7636 PKCE pair + CSRF state token generated natively via `SecRandomCopyBytes` & `CryptoKit.SHA256`.
public struct PKCEPair: Sendable, Equatable {
    public let codeVerifier: String
    public let codeChallenge: String
    public let state: String

    public init(codeVerifier: String, codeChallenge: String, state: String) {
        self.codeVerifier = codeVerifier
        self.codeChallenge = codeChallenge
        self.state = state
    }

    public static func generate() throws -> PKCEPair {
        let verifier = try randomBase64URL(byteCount: 32)
        let challenge = sha256Base64URL(verifier)
        let state = try randomBase64URL(byteCount: 32)
        return PKCEPair(codeVerifier: verifier, codeChallenge: challenge, state: state)
    }

    public static func sha256Base64URL(_ input: String) -> String {
        let digest = SHA256.hash(data: Data(input.utf8))
        return base64URLEncode(Data(digest))
    }

    private static func randomBase64URL(byteCount: Int) throws -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        guard status == errSecSuccess else {
            throw BridgeError(code: .internalError, message: "Unable to generate cryptographic PKCE randomness.")
        }
        return base64URLEncode(Data(bytes))
    }

    private static func base64URLEncode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

// MARK: - AuthCoordinator Protocol

/// Injectable protocol for native authentication, Keychain session management, and account deletion.
@MainActor
public protocol AuthCoordinating: AnyObject {
    func signIn(provider: AuthProviderKind, returnTo: String?, webView: WKWebView?) async throws -> AuthSignInResponse
    func signOut(webView: WKWebView?) async -> AuthSignOutResponse
    func getSession() -> AuthSessionResponse
    func syncSession(_ payload: AuthSyncSessionPayload)
    func refreshSession(webView: WKWebView?) async throws -> AuthSessionResponse
    func requestAppleReauthorizationCode() async throws -> String
    func deleteAccount(
        confirm: String?,
        appleAuthorizationCode: String?,
        webView: WKWebView?
    ) async throws -> AuthDeleteAccountResponse
}

// MARK: - AuthCoordinator Implementation

/// Coordinates WorkOS AuthKit PKCE via `ASWebAuthenticationSession` (`Callback.https` on iOS 17.4+,
/// custom `diversified://` scheme fallback on iOS 17.0–17.3), back-channel `/api/auth/ios/exchange`
/// via ephemeral `URLSession`, `HTTPCookie.cookies(withResponseHeaderFields:for:)` -> `WKHTTPCookieStore`
/// handoff (zero tokens in URLs!), Keychain persistence, and `ASAuthorizationAppleIDProvider` re-auth
/// for App Store Guideline 5.1.1(v) permanent Account Deletion.
@MainActor
public final class AuthCoordinator: NSObject,
    AuthCoordinating,
    ASWebAuthenticationPresentationContextProviding,
    ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding
{
    public static let shared = AuthCoordinator()

    public let baseURL: URL
    public let workosClientId: String

    private let keychain: KeychainStore
    private let appGroupStore: AppGroupStore
    private let liveActivityManager: any LiveActivityManaging
    private let pushManager: any PushNotificationManaging

    private var activeWebAuthSession: ASWebAuthenticationSession?
    private var activeAppleAuthController: ASAuthorizationController?
    private var appleReauthContinuation: CheckedContinuation<String, any Error>?
    private var cachedWebSyncedUser: AuthUserPayload?

    private static let workosAuthorizeURL = "https://api.workos.com/user_management/authorize"

    public init(
        baseURL: URL? = nil,
        workosClientId: String? = nil,
        keychain: KeychainStore = .shared,
        appGroupStore: AppGroupStore = .shared,
        liveActivityManager: any LiveActivityManaging = LiveActivityManager.shared,
        pushManager: any PushNotificationManaging = PushNotificationManager.shared
    ) {
        self.baseURL = baseURL ?? Self.resolveConfiguredBaseURL()
        self.workosClientId = workosClientId
            ?? ((Bundle.main.infoDictionary?["DiversifiedWorkOSClientID"] as? String)?
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? "")
        self.keychain = keychain
        self.appGroupStore = appGroupStore
        self.liveActivityManager = liveActivityManager
        self.pushManager = pushManager
        super.init()
    }

    public static func resolveConfiguredBaseURL() -> URL {
        if let raw = Bundle.main.infoDictionary?["DiversifiedBaseURL"] as? String {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty, let parsed = URL(string: trimmed), parsed.host != nil {
                return parsed
            }
        }
        #if DEBUG
        return URL(string: "http://127.0.0.1:3001")!
        #else
        return URL(string: "https://diversified.app")!
        #endif
    }

    // MARK: - Sign In (`ASWebAuthenticationSession` + PKCE + `WKHTTPCookieStore`)

    public func signIn(
        provider: AuthProviderKind,
        returnTo: String? = nil,
        webView: WKWebView? = nil
    ) async throws -> AuthSignInResponse {
        let safeReturnTo = DeepLinkRouter.sanitizeRelativePath(returnTo)

        guard !workosClientId.isEmpty else {
            throw BridgeError(
                code: .authFailed,
                message: "Sign-in is not configured in this build (missing DiversifiedWorkOSClientID)."
            )
        }

        let pkce = try PKCEPair.generate()
        let useHTTPSCallback = shouldUseHTTPSCallback()
        let redirectURI = useHTTPSCallback
            ? "https://\(baseURL.host ?? "diversified.app")/auth/ios-callback"
            : "\(DeepLinkRouter.customScheme)://auth/callback"

        guard let authorizeURL = buildAuthorizeURL(
            provider: provider,
            redirectURI: redirectURI,
            pkce: pkce
        ) else {
            throw BridgeError(code: .internalError, message: "Unable to construct authorization URL.")
        }

        let callbackURL = try await startWebAuthenticationSession(
            url: authorizeURL,
            useHTTPSCallback: useHTTPSCallback
        )

        let code = try extractVerifiedAuthorizationCode(from: callbackURL, expectedState: pkce.state)
        let exchangeResult = try await exchangeAuthorizationCode(
            code: code,
            codeVerifier: pkce.codeVerifier,
            returnTo: safeReturnTo,
            webView: webView
        )

        return AuthSignInResponse(
            authenticated: true,
            user: exchangeResult.user,
            redirectTo: exchangeResult.redirectTo ?? safeReturnTo
        )
    }

    // MARK: - Session Queries & Refresh

    public func getSession() -> AuthSessionResponse {
        if let stored = keychain.loadSession() {
            return AuthSessionResponse(
                authenticated: true,
                user: stored.user,
                expiresAtEpochMs: stored.expiresAtEpochMs
            )
        }
        if let synced = cachedWebSyncedUser {
            return AuthSessionResponse(authenticated: true, user: synced, expiresAtEpochMs: nil)
        }
        return AuthSessionResponse(authenticated: false, user: nil, expiresAtEpochMs: nil)
    }

    public func syncSession(_ payload: AuthSyncSessionPayload) {
        if payload.authenticated, let user = payload.user {
            cachedWebSyncedUser = user
            if let existing = keychain.loadSession(), existing.user.id != user.id {
                keychain.deleteSession()
            }
        } else if !payload.authenticated {
            cachedWebSyncedUser = nil
            keychain.deleteSession()
        }
    }

    public func refreshSession(webView: WKWebView? = nil) async throws -> AuthSessionResponse {
        guard let stored = keychain.loadSession(), !stored.refreshToken.isEmpty else {
            throw BridgeError(code: .authFailed, message: "No active session refresh token found.")
        }

        guard let refreshURL = URL(string: "/api/auth/ios/refresh", relativeTo: baseURL) else {
            throw BridgeError(code: .internalError, message: "Invalid refresh endpoint URL.")
        }

        let urlSession = URLSession(configuration: .ephemeral)
        defer { urlSession.invalidateAndCancel() }

        var request = URLRequest(url: refreshURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("ios-native", forHTTPHeaderField: "X-Client-Platform")
        request.httpBody = try JSONEncoder().encode(RefreshRequestBody(refreshToken: stored.refreshToken))

        let (data, response) = try await urlSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw BridgeError(code: .authFailed, message: "Unexpected refresh response.")
        }

        guard (200..<300).contains(httpResponse.statusCode) else {
            if httpResponse.statusCode == 401 {
                keychain.deleteSession()
                cachedWebSyncedUser = nil
            }
            let message = parseErrorMessage(from: data) ?? "Session refresh failed."
            throw BridgeError(code: .authFailed, message: message)
        }

        let decoded = try JSONDecoder().decode(ExchangeOrRefreshResponseBody.self, from: data)
        await handoffSessionCookies(from: httpResponse, for: refreshURL, into: webView)

        let updated = StoredAuthSession(
            user: decoded.user,
            accessToken: decoded.accessToken,
            refreshToken: decoded.refreshToken,
            expiresAtEpoch: decoded.expiresAt ?? (Date().timeIntervalSince1970 + 3600),
            authenticationMethod: stored.authenticationMethod
        )
        try? keychain.saveSession(updated)
        cachedWebSyncedUser = decoded.user

        return AuthSessionResponse(
            authenticated: true,
            user: decoded.user,
            expiresAtEpochMs: updated.expiresAtEpochMs
        )
    }

    // MARK: - Sign Out

    public func signOut(webView: WKWebView? = nil) async -> AuthSignOutResponse {
        let existingToken = keychain.loadSession()?.accessToken

        await pushManager.unregisterAllTokens(baseURL: baseURL, bearerToken: existingToken)

        if let signOutURL = URL(string: "/api/auth/sign-out", relativeTo: baseURL) {
            let urlSession = URLSession(configuration: .ephemeral)
            defer { urlSession.invalidateAndCancel() }

            var request = URLRequest(url: signOutURL)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("ios-native", forHTTPHeaderField: "X-Client-Platform")
            if let existingToken, !existingToken.isEmpty {
                request.setValue("Bearer \(existingToken)", forHTTPHeaderField: "Authorization")
            }
            _ = try? await urlSession.data(for: request)
        }

        await clearLocalSessionState(webView: webView, wipeAllWebsiteData: false)
        return AuthSignOutResponse(signedOut: true)
    }

    // MARK: - Account Deletion (Guideline 5.1.1(v) + Apple Token Revocation)

    public func deleteAccount(
        confirm: String?,
        appleAuthorizationCode: String? = nil,
        webView: WKWebView? = nil
    ) async throws -> AuthDeleteAccountResponse {
        guard confirm == "DELETE" else {
            throw BridgeError(
                code: .invalidPayload,
                message: "Account deletion requires explicit confirmation ('DELETE')."
            )
        }

        let initialOutcome = try await submitDeleteAccountRequest(appleAuthorizationCode: appleAuthorizationCode)

        switch initialOutcome {
        case .deleted:
            await clearLocalSessionState(webView: webView, wipeAllWebsiteData: true)
            return AuthDeleteAccountResponse(deleted: true, requiresAppleReauth: false)

        case .requiresAppleReauth:
            // Guideline 5.1.1(v): Request a fresh one-time Apple authorization code via native Face ID / Apple ID sheet.
            let freshAppleCode = try await requestAppleReauthorizationCode()
            let retryOutcome = try await submitDeleteAccountRequest(appleAuthorizationCode: freshAppleCode)
            switch retryOutcome {
            case .deleted:
                await clearLocalSessionState(webView: webView, wipeAllWebsiteData: true)
                return AuthDeleteAccountResponse(deleted: true, requiresAppleReauth: false)
            case .requiresAppleReauth:
                return AuthDeleteAccountResponse(deleted: false, requiresAppleReauth: true)
            }
        }
    }

    /// Triggers a native `ASAuthorizationAppleIDProvider` prompt to mint a fresh one-time
    /// Apple `authorizationCode` for server-side `https://appleid.apple.com/auth/revoke`.
    public func requestAppleReauthorizationCode() async throws -> String {
        guard appleReauthContinuation == nil else {
            throw BridgeError(code: .authFailed, message: "Apple re-authentication is already in progress.")
        }

        return try await withCheckedThrowingContinuation { continuation in
            self.appleReauthContinuation = continuation
            let provider = ASAuthorizationAppleIDProvider()
            let request = provider.createRequest()
            request.requestedScopes = []

            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.activeAppleAuthController = controller
            controller.performRequests()
        }
    }

    // MARK: - ASWebAuthenticationPresentationContextProviding & ASAuthorizationControllerPresentationContextProviding

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        activePresentationWindow()
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        activePresentationWindow()
    }

    // MARK: - ASAuthorizationControllerDelegate (nonisolated for Swift 6 strict concurrency)

    nonisolated public func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        let codeString: String?
        if let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
           let codeData = credential.authorizationCode {
            codeString = String(data: codeData, encoding: .utf8)
        } else {
            codeString = nil
        }

        Task { @MainActor [weak self] in
            guard let self, let continuation = self.appleReauthContinuation else { return }
            self.appleReauthContinuation = nil
            self.activeAppleAuthController = nil
            if let codeString, !codeString.isEmpty {
                continuation.resume(returning: codeString)
            } else {
                continuation.resume(
                    throwing: BridgeError(code: .authFailed, message: "Apple did not return an authorization code.")
                )
            }
        }
    }

    nonisolated public func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithError error: any Error
    ) {
        let nsError = error as NSError
        let isCancelled = nsError.domain == ASAuthorizationError.errorDomain
            && nsError.code == ASAuthorizationError.canceled.rawValue
        let description = error.localizedDescription

        Task { @MainActor [weak self] in
            guard let self, let continuation = self.appleReauthContinuation else { return }
            self.appleReauthContinuation = nil
            self.activeAppleAuthController = nil
            if isCancelled {
                continuation.resume(
                    throwing: BridgeError(code: .userCancelled, message: "Apple verification was cancelled.")
                )
            } else {
                continuation.resume(
                    throwing: BridgeError(code: .authFailed, message: description)
                )
            }
        }
    }

    // MARK: - Private Network & Cookie Handoff Helpers

    private enum DeleteOutcome {
        case deleted
        case requiresAppleReauth
    }

    private func submitDeleteAccountRequest(appleAuthorizationCode: String?) async throws -> DeleteOutcome {
        guard let deleteURL = URL(string: "/api/account/delete", relativeTo: baseURL) else {
            throw BridgeError(code: .internalError, message: "Invalid account deletion endpoint URL.")
        }

        let urlSession = URLSession(configuration: .ephemeral)
        defer { urlSession.invalidateAndCancel() }

        var request = URLRequest(url: deleteURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("ios-native", forHTTPHeaderField: "X-Client-Platform")
        if let accessToken = keychain.loadSession()?.accessToken, !accessToken.isEmpty {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONEncoder().encode(
            DeleteAccountRequestBody(confirm: "DELETE", appleAuthorizationCode: appleAuthorizationCode)
        )

        let (data, response) = try await urlSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw BridgeError(code: .authFailed, message: "Unexpected account deletion response.")
        }

        if (200..<300).contains(httpResponse.statusCode) {
            return .deleted
        }

        if httpResponse.statusCode == 409,
           let err = try? JSONDecoder().decode(APIErrorBody.self, from: data),
           err.code == "apple_reauth_required" {
            return .requiresAppleReauth
        }

        let message = parseErrorMessage(from: data) ?? "Account deletion failed (\(httpResponse.statusCode))."
        throw BridgeError(code: .authFailed, message: message)
    }

    private func shouldUseHTTPSCallback() -> Bool {
        guard #available(iOS 17.4, *) else { return false }
        guard baseURL.scheme?.lowercased() == "https",
              let host = baseURL.host?.lowercased(),
              !OriginValidator.localhostHosts.contains(host) else {
            return false
        }
        return true
    }

    private func buildAuthorizeURL(
        provider: AuthProviderKind,
        redirectURI: String,
        pkce: PKCEPair
    ) -> URL? {
        guard var components = URLComponents(string: Self.workosAuthorizeURL) else { return nil }
        var items: [URLQueryItem] = [
            URLQueryItem(name: "client_id", value: workosClientId),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "code_challenge", value: pkce.codeChallenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: pkce.state),
        ]
        switch provider {
        case .apple:
            items.append(URLQueryItem(name: "provider", value: "AppleOAuth"))
        case .google:
            items.append(URLQueryItem(name: "provider", value: "GoogleOAuth"))
        case .authkit:
            items.append(URLQueryItem(name: "provider", value: "authkit"))
        }
        components.queryItems = items
        return components.url
    }

    private func startWebAuthenticationSession(
        url: URL,
        useHTTPSCallback: Bool
    ) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let completion: @Sendable (URL?, (any Error)?) -> Void = { [weak self] callbackURL, error in
                Task { @MainActor [weak self] in
                    self?.activeWebAuthSession = nil
                }
                if let error {
                    let nsError = error as NSError
                    if nsError.domain == ASWebAuthenticationSessionErrorDomain,
                       nsError.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                        continuation.resume(
                            throwing: BridgeError(code: .userCancelled, message: "Sign-in was cancelled.")
                        )
                    } else {
                        continuation.resume(
                            throwing: BridgeError(code: .authFailed, message: error.localizedDescription)
                        )
                    }
                    return
                }
                guard let callbackURL else {
                    continuation.resume(
                        throwing: BridgeError(code: .authFailed, message: "Missing sign-in callback URL.")
                    )
                    return
                }
                continuation.resume(returning: callbackURL)
            }

            let session: ASWebAuthenticationSession
            if useHTTPSCallback, #available(iOS 17.4, *), let host = baseURL.host {
                session = ASWebAuthenticationSession(
                    url: url,
                    callback: .https(host: host, path: "/auth/ios-callback"),
                    completionHandler: completion
                )
            } else {
                session = ASWebAuthenticationSession(
                    url: url,
                    callbackURLScheme: DeepLinkRouter.customScheme,
                    completionHandler: completion
                )
            }

            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.activeWebAuthSession = session

            if !session.start() {
                self.activeWebAuthSession = nil
                continuation.resume(
                    throwing: BridgeError(code: .authFailed, message: "Failed to start authentication session.")
                )
            }
        }
    }

    private func extractVerifiedAuthorizationCode(
        from callbackURL: URL,
        expectedState: String
    ) throws -> String {
        guard let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false) else {
            throw BridgeError(code: .authFailed, message: "Malformed sign-in callback URL.")
        }

        let query = Dictionary(
            (components.queryItems ?? []).compactMap { item in
                item.value.map { (item.name, $0) }
            },
            uniquingKeysWith: { first, _ in first }
        )

        if let errorParam = query["error"], !errorParam.isEmpty {
            if errorParam == "access_denied" {
                throw BridgeError(code: .userCancelled, message: "Sign-in was cancelled.")
            }
            throw BridgeError(code: .authFailed, message: query["error_description"] ?? errorParam)
        }

        guard let returnedState = query["state"],
              constantTimeEquals(returnedState, expectedState) else {
            throw BridgeError(code: .authFailed, message: "Sign-in state verification failed.")
        }

        guard let code = query["code"], !code.isEmpty else {
            throw BridgeError(code: .authFailed, message: "Missing authorization code from sign-in callback.")
        }

        return code
    }

    private func exchangeAuthorizationCode(
        code: String,
        codeVerifier: String,
        returnTo: String,
        webView: WKWebView?
    ) async throws -> ExchangeOrRefreshResponseBody {
        guard let exchangeURL = URL(string: "/api/auth/ios/exchange", relativeTo: baseURL) else {
            throw BridgeError(code: .internalError, message: "Invalid exchange endpoint URL.")
        }

        let urlSession = URLSession(configuration: .ephemeral)
        defer { urlSession.invalidateAndCancel() }

        var request = URLRequest(url: exchangeURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("ios-native", forHTTPHeaderField: "X-Client-Platform")
        request.httpBody = try JSONEncoder().encode(
            ExchangeRequestBody(code: code, codeVerifier: codeVerifier, returnTo: returnTo)
        )

        let (data, response) = try await urlSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw BridgeError(code: .authFailed, message: "Unexpected sign-in exchange response.")
        }

        guard (200..<300).contains(httpResponse.statusCode) else {
            let message = parseErrorMessage(from: data) ?? "Sign-in exchange failed (\(httpResponse.statusCode))."
            throw BridgeError(code: .authFailed, message: message)
        }

        let decoded = try JSONDecoder().decode(ExchangeOrRefreshResponseBody.self, from: data)

        // Inject HttpOnly wos-session cookie directly into WKHTTPCookieStore (zero tokens ever touch URLs!).
        await handoffSessionCookies(from: httpResponse, for: exchangeURL, into: webView)

        let stored = StoredAuthSession(
            user: decoded.user,
            accessToken: decoded.accessToken,
            refreshToken: decoded.refreshToken,
            expiresAtEpoch: decoded.expiresAt ?? (Date().timeIntervalSince1970 + 3600),
            authenticationMethod: decoded.authenticationMethod
        )
        try? keychain.saveSession(stored)
        cachedWebSyncedUser = decoded.user

        return decoded
    }

    /// Parses `Set-Cookie` headers via `HTTPCookie.cookies(withResponseHeaderFields:for:)` so
    /// `HttpOnly`, `Secure`, and `SameSite=Lax` flags are preserved verbatim inside `WKHTTPCookieStore`.
    private func handoffSessionCookies(
        from response: HTTPURLResponse,
        for url: URL,
        into webView: WKWebView?
    ) async {
        var headerFields: [String: String] = [:]
        for (rawKey, rawValue) in response.allHeaderFields {
            if let key = rawKey as? String, let value = rawValue as? String {
                headerFields[key] = value
            }
        }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: headerFields, for: url)
        guard !cookies.isEmpty else { return }

        let targetStore = webView?.configuration.websiteDataStore.httpCookieStore
            ?? WKWebsiteDataStore.default().httpCookieStore

        for cookie in cookies where cookie.name == "wos-session" || cookie.name.hasPrefix("wos-") {
            await targetStore.setCookie(cookie)
        }
    }

    private func clearLocalSessionState(webView: WKWebView?, wipeAllWebsiteData: Bool) async {
        keychain.deleteSession()
        cachedWebSyncedUser = nil
        appGroupStore.clearUserSessionData()
        await liveActivityManager.endAllImmediately()

        let dataStore = webView?.configuration.websiteDataStore ?? WKWebsiteDataStore.default()
        if wipeAllWebsiteData {
            await dataStore.removeData(
                ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
                modifiedSince: .distantPast
            )
            await SpotlightIndexer.shared.clearIndex()
            await SpotlightIndexer.shared.indexAllCoursesAndLessons()
        } else {
            let cookieStore = dataStore.httpCookieStore
            let cookies = await cookieStore.allCookies()
            for cookie in cookies where cookie.name == "wos-session" || cookie.name.hasPrefix("wos-") {
                await cookieStore.deleteCookie(cookie)
            }
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func constantTimeEquals(_ lhs: String, _ rhs: String) -> Bool {
        let lhsBytes = Array(lhs.utf8)
        let rhsBytes = Array(rhs.utf8)
        guard lhsBytes.count == rhsBytes.count else { return false }
        var diff: UInt8 = 0
        for index in lhsBytes.indices {
            diff |= lhsBytes[index] ^ rhsBytes[index]
        }
        return diff == 0
    }

    private func parseErrorMessage(from data: Data) -> String? {
        (try? JSONDecoder().decode(APIErrorBody.self, from: data))?.message
    }

    private func activePresentationWindow() -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let keyWindow = scenes
            .first(where: { $0.activationState == .foregroundActive })?
            .windows
            .first(where: \.isKeyWindow) {
            return keyWindow
        }
        if let firstWindow = scenes.first?.windows.first {
            return firstWindow
        }
        return ASPresentationAnchor()
    }

    // MARK: - Wire DTOs

    private struct ExchangeRequestBody: Encodable {
        let code: String
        let codeVerifier: String
        let returnTo: String
    }

    private struct RefreshRequestBody: Encodable {
        let refreshToken: String
    }

    private struct DeleteAccountRequestBody: Encodable {
        let confirm: String
        let appleAuthorizationCode: String?
    }

    private struct ExchangeOrRefreshResponseBody: Decodable {
        let ok: Bool
        let redirectTo: String?
        let user: AuthUserPayload
        let authenticationMethod: String?
        let accessToken: String
        let refreshToken: String
        let expiresAt: TimeInterval?
    }

    private struct APIErrorBody: Decodable {
        let ok: Bool?
        let code: String?
        let message: String?
    }
}
