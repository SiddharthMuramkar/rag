import Foundation

// MARK: - Deep Link Actions & Routes

/// Interactive actions supported on lesson deep links from Dynamic Island, WidgetKit, and Siri.
public enum DeepLinkAction: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case continueLesson = "continue_lesson"
    case quickQuiz = "quick_quiz"
    case nextWidget = "next_widget"
    case simplerVisual = "simpler_visual"

    /// Parses canonical action strings plus the compact `"continue"` alias.
    public static func parse(_ raw: String?) -> DeepLinkAction? {
        guard let raw else { return nil }
        let normalized = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if normalized == "continue" {
            return .continueLesson
        }
        return DeepLinkAction(rawValue: normalized)
    }
}

/// Reason a deep link URL was rejected by `DeepLinkRouter`.
public enum DeepLinkRejectionReason: String, Sendable, Equatable, Hashable {
    case unsupportedScheme = "unsupported_scheme"
    case untrustedOrigin = "untrusted_origin"
    case excludedFragment = "excluded_fragment"
    case excludedPath = "excluded_path"
    case invalidPath = "invalid_path"
    case invalidIdentifier = "invalid_identifier"
    case unsupportedRoute = "unsupported_route"
}

/// Strongly-typed destination parsed from a `diversified://` URL or Universal Link.
public enum DeepLinkRoute: Sendable, Equatable, Hashable {
    case journey(mode: String?)
    case lesson(courseSlug: String, lessonId: String?, stepId: String?, action: DeepLinkAction?)
    case curriculum(section: String?)
    case history
    case howItWorks
    case login
    case authCallback(code: String?, state: String?, error: String?)

    /// Relative web path suitable for `WKWebView` / Next.js client navigation (`nil` for `.authCallback`).
    public var webPath: String? {
        switch self {
        case .journey(let mode):
            if let mode, !mode.isEmpty {
                var components = URLComponents()
                components.path = "/learn"
                components.queryItems = [URLQueryItem(name: "mode", value: mode)]
                return components.string ?? "/learn"
            }
            return "/learn"

        case .lesson(let courseSlug, let lessonId, let stepId, let action):
            return DeepLinkRouter.webPath(
                courseSlug: courseSlug,
                lessonId: lessonId,
                stepId: stepId,
                action: action
            )

        case .curriculum(let section):
            if let section, !section.isEmpty {
                return "/curriculum/\(section)"
            }
            return "/curriculum"

        case .history:
            return "/history"

        case .howItWorks:
            return "/how-it-works"

        case .login:
            return "/login"

        case .authCallback:
            return nil
        }
    }
}

/// Outcome of routing an incoming URL.
public enum DeepLinkParseResult: Sendable, Equatable, Hashable {
    case route(DeepLinkRoute)
    case rejected(DeepLinkRejectionReason)

    public var route: DeepLinkRoute? {
        if case .route(let parsed) = self {
            return parsed
        }
        return nil
    }
}

// MARK: - Deep Link Router

/// Parses and validates `diversified://` custom-scheme URLs and `https://diversified.app/...` Universal Links.
///
/// Security & AASA parity invariants:
/// - Rejects `#no_universal_links` fragment (AASA escape hatch).
/// - Rejects `/api/*`, `/auth/callback`, `/sign-in`, `/sign-up`, `/privacy`, `/terms`, and untrusted hosts.
/// - Prevents open redirects, protocol-relative paths (`//evil.com`), backslash tricks (`/\evil.com`),
///   control characters, and path traversal (`..`).
/// - Supports `continue_lesson` (and `"continue"` alias), `quick_quiz`, `next_widget`, and `simpler_visual`.
public struct DeepLinkRouter: Sendable, Equatable, Hashable {
    public static let customScheme: String = "diversified"
    public static let defaultReturnPath: String = "/learn"

    private static let excludedUniversalLinkPrefixes: [String] = [
        "/api",
        "/auth/callback",
        "/sign-in",
        "/sign-up",
        "/privacy",
        "/terms",
    ]

    private static let authLoopPrefixes: [String] = [
        "/login",
        "/sign-in",
        "/sign-up",
        "/auth/callback",
        "/auth/ios-callback",
        "/api",
    ]

    public let originValidator: OriginValidator

    public static let production = DeepLinkRouter(originValidator: .production)
    public static let debug = DeepLinkRouter(originValidator: .debug)

    public init(originValidator: OriginValidator = .production) {
        self.originValidator = originValidator
    }

    // MARK: - Public Parsing API

    public func parse(_ url: URL) -> DeepLinkParseResult {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return .rejected(.invalidPath)
        }

        // Reject raw control chars, backslashes, or encoded traversal anywhere in the incoming URL string.
        let rawString = url.absoluteString
        if Self.containsDangerousCharacters(rawString) {
            return .rejected(.invalidPath)
        }

        // Honor AASA `#no_universal_links` escape hatch on every scheme.
        if let fragment = components.fragment?.lowercased(), fragment == "no_universal_links" {
            return .rejected(.excludedFragment)
        }

        let scheme = components.scheme?.lowercased() ?? ""
        if scheme == Self.customScheme {
            return parseCustomScheme(components: components)
        }

        if scheme == "https" || scheme == "http" {
            guard originValidator.isAllowed(url: url, isMainFrame: true) else {
                return .rejected(.untrustedOrigin)
            }
            return parseUniversalLink(components: components)
        }

        return .rejected(.unsupportedScheme)
    }

    public func route(for url: URL) -> DeepLinkRoute? {
        parse(url).route
    }

    // MARK: - Relative Path Sanitization (Parity with web `sanitizeReturnTo`)

    /// Accepts only safe same-origin relative paths and blocks open redirects, traversal, `/api/*`,
    /// `/auth/callback`, `#no_universal_links`, and auth redirect loops.
    public static func sanitizeRelativePath(_ raw: String?) -> String {
        guard let raw else { return defaultReturnPath }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)

        guard trimmed.hasPrefix("/"),
              !trimmed.hasPrefix("//"),
              !trimmed.hasPrefix("/\\"),
              !containsDangerousCharacters(trimmed),
              !containsTraversal(trimmed) else {
            return defaultReturnPath
        }

        guard let components = URLComponents(string: trimmed) else {
            return defaultReturnPath
        }

        // Reject any scheme or host sneaking into a relative path.
        guard components.scheme == nil, components.host == nil else {
            return defaultReturnPath
        }

        if let fragment = components.fragment?.lowercased(), fragment == "no_universal_links" {
            return defaultReturnPath
        }

        let path = components.path
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !containsTraversal(path) else {
            return defaultReturnPath
        }

        if matchesAnyPrefix(path, prefixes: authLoopPrefixes) {
            return defaultReturnPath
        }

        return components.string ?? defaultReturnPath
    }

    // MARK: - URL Builders

    public static func customSchemeURL(
        courseSlug: String,
        lessonId: String? = nil,
        stepId: String? = nil,
        action: DeepLinkAction? = nil
    ) -> URL {
        var components = URLComponents()
        components.scheme = customScheme
        components.host = "learn"
        if !courseSlug.isEmpty {
            components.path = "/\(courseSlug)"
        }
        var items: [URLQueryItem] = []
        if let lessonId, !lessonId.isEmpty {
            items.append(URLQueryItem(name: "lesson", value: lessonId))
        }
        if let stepId, !stepId.isEmpty {
            items.append(URLQueryItem(name: "step", value: stepId))
        }
        if let action {
            items.append(URLQueryItem(name: "action", value: action.rawValue))
        }
        if !items.isEmpty {
            components.queryItems = items
        }
        return components.url ?? URL(string: "diversified://learn")!
    }

    public static func webPath(
        courseSlug: String,
        lessonId: String? = nil,
        stepId: String? = nil,
        action: DeepLinkAction? = nil
    ) -> String {
        var components = URLComponents()
        components.path = "/learn/\(courseSlug)"
        var items: [URLQueryItem] = []
        if let lessonId, !lessonId.isEmpty {
            items.append(URLQueryItem(name: "lesson", value: lessonId))
        }
        if let stepId, !stepId.isEmpty {
            items.append(URLQueryItem(name: "step", value: stepId))
        }
        if let action {
            items.append(URLQueryItem(name: "action", value: action.rawValue))
        }
        if !items.isEmpty {
            components.queryItems = items
        }
        return components.string ?? "/learn/\(courseSlug)"
    }

    // MARK: - Internal Parsers

    private func parseCustomScheme(components: URLComponents) -> DeepLinkParseResult {
        guard let rawHost = components.host?.lowercased(), !rawHost.isEmpty else {
            return .rejected(.invalidPath)
        }
        if Self.containsTraversal(components.path) {
            return .rejected(.invalidPath)
        }

        let segments = Self.pathSegments(from: components.path)
        let query = Self.queryDictionary(from: components.queryItems)

        switch rawHost {
        case "learn":
            return parseLearnSegments(segments: segments, query: query)

        case "curriculum":
            return parseCurriculumSegments(segments: segments)

        case "history":
            guard segments.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.history)

        case "how-it-works":
            guard segments.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.howItWorks)

        case "login":
            guard segments.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.login)

        case "auth":
            guard segments == ["callback"] || segments == ["ios-callback"] else {
                return .rejected(.excludedPath)
            }
            return .route(
                .authCallback(
                    code: query["code"],
                    state: query["state"],
                    error: query["error"]
                )
            )

        case "api", "sign-in", "sign-up", "privacy", "terms":
            return .rejected(.excludedPath)

        default:
            return .rejected(.unsupportedRoute)
        }
    }

    private func parseUniversalLink(components: URLComponents) -> DeepLinkParseResult {
        let rawPath = components.path
        guard rawPath.hasPrefix("/"),
              !rawPath.hasPrefix("//"),
              !Self.containsTraversal(rawPath) else {
            return .rejected(.invalidPath)
        }

        if Self.matchesAnyPrefix(rawPath, prefixes: Self.excludedUniversalLinkPrefixes) {
            return .rejected(.excludedPath)
        }

        let segments = Self.pathSegments(from: rawPath)
        guard let first = segments.first?.lowercased() else {
            // Root `/` is intentionally omitted from AASA so marketing links open Safari + Smart App Banner.
            return .rejected(.unsupportedRoute)
        }
        let rest = Array(segments.dropFirst())
        let query = Self.queryDictionary(from: components.queryItems)

        switch first {
        case "learn":
            return parseLearnSegments(segments: rest, query: query)

        case "curriculum":
            return parseCurriculumSegments(segments: rest)

        case "history":
            guard rest.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.history)

        case "how-it-works":
            guard rest.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.howItWorks)

        case "login":
            guard rest.isEmpty else { return .rejected(.unsupportedRoute) }
            return .route(.login)

        case "auth":
            // `/auth/callback` was already excluded above; only `/auth/ios-callback` enters the app.
            guard rest == ["ios-callback"] else {
                return .rejected(.excludedPath)
            }
            return .route(
                .authCallback(
                    code: query["code"],
                    state: query["state"],
                    error: query["error"]
                )
            )

        default:
            return .rejected(.unsupportedRoute)
        }
    }

    private func parseLearnSegments(
        segments: [String],
        query: [String: String]
    ) -> DeepLinkParseResult {
        if segments.isEmpty {
            let mode = query["mode"]?.lowercased()
            if let mode, mode != "qa" {
                return .rejected(.invalidIdentifier)
            }
            return .route(.journey(mode: mode))
        }

        guard segments.count == 1 else {
            return .rejected(.unsupportedRoute)
        }

        let slug = segments[0].lowercased()
        guard Self.isSafeSlug(slug) else {
            return .rejected(.invalidIdentifier)
        }

        let lessonId = query["lesson"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let lessonId, !lessonId.isEmpty, !Self.isSafeLessonOrStepId(lessonId) {
            return .rejected(.invalidIdentifier)
        }

        let stepId = query["step"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let stepId, !stepId.isEmpty, !Self.isSafeLessonOrStepId(stepId) {
            return .rejected(.invalidIdentifier)
        }

        let action: DeepLinkAction?
        if let rawAction = query["action"], !rawAction.isEmpty {
            guard let parsed = DeepLinkAction.parse(rawAction) else {
                return .rejected(.invalidIdentifier)
            }
            action = parsed
        } else {
            action = nil
        }

        return .route(
            .lesson(
                courseSlug: slug,
                lessonId: (lessonId?.isEmpty == false) ? lessonId : nil,
                stepId: (stepId?.isEmpty == false) ? stepId : nil,
                action: action
            )
        )
    }

    private func parseCurriculumSegments(segments: [String]) -> DeepLinkParseResult {
        if segments.isEmpty {
            return .route(.curriculum(section: nil))
        }
        guard segments.count == 1 else {
            return .rejected(.unsupportedRoute)
        }
        let section = segments[0].lowercased()
        guard Self.isSafeSlug(section) else {
            return .rejected(.invalidIdentifier)
        }
        return .route(.curriculum(section: section))
    }

    // MARK: - Validation Helpers

    private static func pathSegments(from path: String) -> [String] {
        path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
    }

    private static func queryDictionary(from items: [URLQueryItem]?) -> [String: String] {
        guard let items else { return [:] }
        var dict: [String: String] = [:]
        for item in items {
            if let value = item.value, dict[item.name] == nil {
                dict[item.name] = value
            }
        }
        return dict
    }

    private static func matchesAnyPrefix(_ path: String, prefixes: [String]) -> Bool {
        let normalized = path.lowercased()
        return prefixes.contains { prefix in
            normalized == prefix || normalized.hasPrefix(prefix + "/")
        }
    }

    private static func containsDangerousCharacters(_ value: String) -> Bool {
        let lower = value.lowercased()
        if lower.contains("\\") || lower.contains("%5c") || lower.contains("%00") || lower.contains("%0d") || lower.contains("%0a") {
            return true
        }
        return value.unicodeScalars.contains { scalar in
            scalar == "\r" || scalar == "\n" || scalar == "\0" || scalar.value < 0x20
        }
    }

    private static func containsTraversal(_ value: String) -> Bool {
        let lower = value.lowercased()
        if lower.contains("%2e%2e") || lower.contains("..%2f") || lower.contains("%2f..") {
            return true
        }
        let segments = value.split(separator: "/", omittingEmptySubsequences: false)
        return segments.contains { $0 == ".." || $0 == "." }
    }

    private static func isSafeSlug(_ value: String) -> Bool {
        guard !value.isEmpty, value.count <= 64, !value.hasPrefix("-"), !value.hasSuffix("-") else {
            return false
        }
        return value.unicodeScalars.allSatisfy { scalar in
            (scalar >= "a" && scalar <= "z")
                || (scalar >= "0" && scalar <= "9")
                || scalar == "-"
        }
    }

    private static func isSafeLessonOrStepId(_ value: String) -> Bool {
        guard !value.isEmpty, value.count <= 200, !value.hasPrefix("-"), !value.hasSuffix("-") else {
            return false
        }
        return value.unicodeScalars.allSatisfy { scalar in
            (scalar >= "a" && scalar <= "z")
                || (scalar >= "0" && scalar <= "9")
                || scalar == "-"
                || scalar == "_"
        }
    }
}
