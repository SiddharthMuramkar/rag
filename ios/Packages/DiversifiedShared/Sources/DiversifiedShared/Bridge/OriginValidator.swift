import Foundation

/// Detailed reason an incoming `WKScriptMessage` origin failed trust verification.
public enum OriginRejectionReason: String, Sendable, Equatable, Hashable {
    case nonMainFrame = "non_main_frame"
    case missingURL = "missing_url"
    case credentialsInURL = "credentials_in_url"
    case disallowedScheme = "disallowed_scheme"
    case missingHost = "missing_host"
    case disallowedHost = "disallowed_host"
}

/// Outcome of validating a frame URL / security origin against the bridge allowlist.
public enum OriginValidationResult: Sendable, Equatable, Hashable {
    case allowed
    case rejected(OriginRejectionReason)

    public var isAllowed: Bool {
        if case .allowed = self {
            return true
        }
        return false
    }
}

/// Strict main-frame + scheme + host allowlist validator for `WKScriptMessageHandlerWithReply`.
///
/// Security invariants:
/// - Rejects every subframe (`isMainFrame == false`), including embedded `youtube-nocookie.com` iframes.
/// - Allows `https` for configured domains (`diversified.app`, `*.diversified.app`, and optional explicit preview hosts).
/// - Allows `http` ONLY for `127.0.0.1` or `localhost` when `allowLocalhost == true` (Debug/offline builds).
/// - Rejects `file:`, `javascript:`, `about:`, `data:`, credentialed URLs, and lookalike suffixes (`evil-diversified.app`, `diversified.app.evil.com`).
public struct OriginValidator: Sendable, Equatable, Hashable {
    public static let defaultRootDomains: Set<String> = ["diversified.app"]
    public static let localhostHosts: Set<String> = ["127.0.0.1", "localhost"]

    public let allowedRootDomains: Set<String>
    public let allowedExactHosts: Set<String>
    public let allowLocalhost: Bool
    public let allowVercelPreviewHosts: Bool

    public static let production = OriginValidator(
        allowedRootDomains: defaultRootDomains,
        allowedExactHosts: [],
        allowLocalhost: false,
        allowVercelPreviewHosts: false
    )

    public static let debug = OriginValidator(
        allowedRootDomains: defaultRootDomains,
        allowedExactHosts: [],
        allowLocalhost: true,
        allowVercelPreviewHosts: false
    )

    public init(
        allowedRootDomains: Set<String> = defaultRootDomains,
        allowedExactHosts: Set<String> = [],
        allowLocalhost: Bool = false,
        allowVercelPreviewHosts: Bool = false
    ) {
        self.allowedRootDomains = Set(allowedRootDomains.map { $0.lowercased() })
        self.allowedExactHosts = Set(allowedExactHosts.map { $0.lowercased() })
        self.allowLocalhost = allowLocalhost
        self.allowVercelPreviewHosts = allowVercelPreviewHosts
    }

    /// Validates a full URL + `isMainFrame` flag from `WKFrameInfo`.
    public func validate(url: URL?, isMainFrame: Bool) -> OriginValidationResult {
        guard isMainFrame else {
            return .rejected(.nonMainFrame)
        }
        guard let url else {
            return .rejected(.missingURL)
        }
        if url.user != nil || url.password != nil {
            return .rejected(.credentialsInURL)
        }
        return validate(scheme: url.scheme, host: url.host, isMainFrame: true)
    }

    /// Validates raw scheme + host components (e.g. from `WKSecurityOrigin`) + `isMainFrame`.
    public func validate(scheme: String?, host: String?, isMainFrame: Bool) -> OriginValidationResult {
        guard isMainFrame else {
            return .rejected(.nonMainFrame)
        }

        let normalizedScheme = scheme?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        guard normalizedScheme == "https" || normalizedScheme == "http" else {
            return .rejected(.disallowedScheme)
        }

        guard let rawHost = host?.trimmingCharacters(in: .whitespacesAndNewlines),
              !rawHost.isEmpty else {
            return .rejected(.missingHost)
        }

        let normalizedHost = rawHost.lowercased()
        guard Self.isValidHostname(normalizedHost) else {
            return .rejected(.disallowedHost)
        }

        if Self.localhostHosts.contains(normalizedHost) {
            guard allowLocalhost else {
                return .rejected(.disallowedHost)
            }
            return .allowed
        }

        // Non-localhost hosts MUST use HTTPS.
        guard normalizedScheme == "https" else {
            return .rejected(.disallowedScheme)
        }

        if allowedExactHosts.contains(normalizedHost) {
            return .allowed
        }

        for root in allowedRootDomains {
            if Self.matchesRootDomain(normalizedHost, root: root) {
                return .allowed
            }
        }

        if allowVercelPreviewHosts && Self.isAllowedVercelPreviewHost(normalizedHost) {
            return .allowed
        }

        return .rejected(.disallowedHost)
    }

    public func isAllowed(url: URL?, isMainFrame: Bool) -> Bool {
        validate(url: url, isMainFrame: isMainFrame).isAllowed
    }

    public func isAllowed(scheme: String?, host: String?, isMainFrame: Bool) -> Bool {
        validate(scheme: scheme, host: host, isMainFrame: isMainFrame).isAllowed
    }

    /// Returns a `BridgeError` (`unauthorized_origin`) if validation fails, or `nil` if allowed.
    public func bridgeError(for url: URL?, isMainFrame: Bool) -> BridgeError? {
        switch validate(url: url, isMainFrame: isMainFrame) {
        case .allowed:
            return nil
        case .rejected(let reason):
            return BridgeError(
                code: .unauthorizedOrigin,
                message: "Bridge request rejected (\(reason.rawValue))."
            )
        }
    }

    // MARK: - Hostname Checks

    private static func matchesRootDomain(_ host: String, root: String) -> Bool {
        if host == root {
            return true
        }
        let suffix = "." + root
        guard host.hasSuffix(suffix) else {
            return false
        }
        let prefixLength = host.count - suffix.count
        guard prefixLength > 0 else {
            return false
        }
        let prefix = host.prefix(prefixLength)
        // Reject leading/trailing dots in the subdomain prefix (e.g. "..diversified.app").
        return !prefix.hasPrefix(".") && !prefix.hasSuffix(".")
    }

    /// Mirrors `VERCEL_PREVIEW_HOST_RE = /^ragbot-[a-z0-9-]+\.vercel\.app$/i` in `web/src/lib/auth/config.ts`.
    private static func isAllowedVercelPreviewHost(_ host: String) -> Bool {
        let prefix = "ragbot-"
        let suffix = ".vercel.app"
        guard host.hasPrefix(prefix), host.hasSuffix(suffix) else {
            return false
        }
        let slugStart = host.index(host.startIndex, offsetBy: prefix.count)
        let slugEnd = host.index(host.endIndex, offsetBy: -suffix.count)
        guard slugStart < slugEnd else {
            return false
        }
        let slug = host[slugStart..<slugEnd]
        guard !slug.hasPrefix("-"), !slug.hasSuffix("-") else {
            return false
        }
        return slug.unicodeScalars.allSatisfy { scalar in
            (scalar >= "a" && scalar <= "z")
                || (scalar >= "0" && scalar <= "9")
                || scalar == "-"
        }
    }

    private static func isValidHostname(_ host: String) -> Bool {
        guard !host.isEmpty,
              host.count <= 253,
              !host.hasPrefix("."),
              !host.hasSuffix(".") else {
            return false
        }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        guard !labels.isEmpty else { return false }
        for label in labels {
            guard !label.isEmpty,
                  label.count <= 63,
                  !label.hasPrefix("-"),
                  !label.hasSuffix("-") else {
                return false
            }
            let validChars = label.unicodeScalars.allSatisfy { scalar in
                (scalar >= "a" && scalar <= "z")
                    || (scalar >= "0" && scalar <= "9")
                    || scalar == "-"
            }
            if !validChars {
                return false
            }
        }
        return true
    }
}
