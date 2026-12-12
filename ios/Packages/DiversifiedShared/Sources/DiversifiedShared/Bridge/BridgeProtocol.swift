import Foundation

// MARK: - Protocol Constants

/// Canonical wire constants shared between `web/src/lib/ios/bridge.ts` and the native iOS shell.
public enum BridgeConstants: Sendable {
    public static let protocolVersion: Int = 1
    public static let handlerName: String = "diversifiedBridge"
    public static let nativeEnvGlobal: String = "__DIVERSIFIED_NATIVE_ENV__"
    public static let nativeEmitGlobal: String = "__diversifiedNativeEmit"
}

// MARK: - Namespaces & Methods

/// Logical namespaces exposed over the unified `diversifiedBridge` channel.
public enum BridgeNamespace: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case capabilities
    case liveActivity
    case widget
    case haptics
    case share
    case auth
    case push
    case navigation
    case theme
    case viewport
}

/// Complete v1 JS -> Swift RPC method catalog.
public enum BridgeMethod: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    // 1. Capabilities
    case capabilitiesGet = "capabilities.get"

    // 2. Live Activity & WidgetKit
    case liveActivityStart = "liveActivity.start"
    case liveActivityUpdate = "liveActivity.update"
    case liveActivityEnd = "liveActivity.end"
    case widgetSyncProgress = "widget.syncProgress"

    // 3. Haptics
    case hapticsTrigger = "haptics.trigger"
    case hapticsImpact = "haptics.impact"
    case hapticsSelection = "haptics.selection"
    case hapticsNotification = "haptics.notification"
    case hapticsPattern = "haptics.pattern"

    // 4. Share & Progress Export/Import
    case shareJsonExport = "share.jsonExport"
    case shareText = "share.text"
    case shareImportJson = "share.importJson"

    // 5. Auth & Account Lifecycle
    case authSignIn = "auth.signIn"
    case authSignOut = "auth.signOut"
    case authGetSession = "auth.getSession"
    case authDeleteAccount = "auth.deleteAccount"
    case authSyncSession = "auth.syncSession"
    case authRefreshSession = "auth.refreshSession"

    // 6. Push & Live Activity Tokens
    case pushRequestPermission = "push.requestPermission"
    case pushGetTokens = "push.getTokens"

    // 7. Navigation
    case navigationOpenExternal = "navigation.openExternal"
    case navigationSetRouteState = "navigation.setRouteState"

    // 8. Theme
    case themeSync = "theme.sync"

    // 9. Viewport & Turn Background Task
    case viewportGetMetrics = "viewport.getMetrics"
    case viewportSetTurnActive = "viewport.setTurnActive"

    public var namespace: BridgeNamespace {
        switch self {
        case .capabilitiesGet:
            return .capabilities
        case .liveActivityStart, .liveActivityUpdate, .liveActivityEnd:
            return .liveActivity
        case .widgetSyncProgress:
            return .widget
        case .hapticsTrigger, .hapticsImpact, .hapticsSelection, .hapticsNotification, .hapticsPattern:
            return .haptics
        case .shareJsonExport, .shareText, .shareImportJson:
            return .share
        case .authSignIn, .authSignOut, .authGetSession, .authDeleteAccount, .authSyncSession, .authRefreshSession:
            return .auth
        case .pushRequestPermission, .pushGetTokens:
            return .push
        case .navigationOpenExternal, .navigationSetRouteState:
            return .navigation
        case .themeSync:
            return .theme
        case .viewportGetMetrics, .viewportSetTurnActive:
            return .viewport
        }
    }
}

// MARK: - Swift -> JS Push Events

/// Events pushed from Swift to JS via `window.__diversifiedNativeEmit(...)`.
public enum BridgeEventName: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case nativeNavigate = "native:navigate"
    case nativeLifecycleChanged = "native:lifecycleChanged"
    case nativeAuthChanged = "native:authChanged"
    case nativeSafeAreaChanged = "native:safeAreaChanged"
    case nativeAppearanceChanged = "native:appearanceChanged"
    case nativeViewportChanged = "native:viewportChanged"
    case pushTokenUpdated = "push:tokenUpdated"
    case liveActivityStateChanged = "liveActivity:stateChanged"
}

// MARK: - Error Codes & Error Object

/// All 10 v1 bridge error codes returned inside `{ ok: false, error: { code, message } }`.
public enum BridgeErrorCode: String, Codable, Sendable, Equatable, Hashable, CaseIterable {
    case unsupportedVersion = "unsupported_version"
    case unknownMethod = "unknown_method"
    case invalidPayload = "invalid_payload"
    case unauthorizedOrigin = "unauthorized_origin"
    case capabilityUnavailable = "capability_unavailable"
    case permissionDenied = "permission_denied"
    case userCancelled = "user_cancelled"
    case authFailed = "auth_failed"
    case ioFailed = "io_failed"
    case internalError = "internal_error"
}

public struct BridgeError: Error, Codable, Sendable, Equatable, Hashable {
    public let code: BridgeErrorCode
    public let message: String

    public init(code: BridgeErrorCode, message: String) {
        self.code = code
        self.message = message
    }
}

// MARK: - Sendable Dynamic JSON Value

/// Strictly `Sendable`, `Codable`, `Equatable`, `Hashable` JSON AST for untyped envelopes and A2UI frames.
public enum JSONValue: Codable, Sendable, Equatable, Hashable {
    case null
    case bool(Bool)
    case int(Int)
    case double(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let boolValue = try? container.decode(Bool.self) {
            self = .bool(boolValue)
        } else if let intValue = try? container.decode(Int.self) {
            self = .int(intValue)
        } else if let doubleValue = try? container.decode(Double.self) {
            self = .double(doubleValue)
        } else if let stringValue = try? container.decode(String.self) {
            self = .string(stringValue)
        } else if let arrayValue = try? container.decode([JSONValue].self) {
            self = .array(arrayValue)
        } else if let objectValue = try? container.decode([String: JSONValue].self) {
            self = .object(objectValue)
        } else {
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Unsupported JSON value"
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .null:
            try container.encodeNil()
        case .bool(let value):
            try container.encode(value)
        case .int(let value):
            try container.encode(value)
        case .double(let value):
            try container.encode(value)
        case .string(let value):
            try container.encode(value)
        case .array(let values):
            try container.encode(values)
        case .object(let dict):
            try container.encode(dict)
        }
    }
}

// MARK: - Request, Response & Event Envelopes

/// Empty object payload (`{}`) for parameterless bridge calls like `capabilities.get` or `haptics.selection`.
public struct BridgeEmptyPayload: Codable, Sendable, Equatable, Hashable {
    public init() {}
}

/// Simple acknowledgment payload (`{ "ok": true }`) for side-effect methods.
public struct BridgeAckPayload: Codable, Sendable, Equatable, Hashable {
    public let ok: Bool

    public init(ok: Bool = true) {
        self.ok = ok
    }
}

/// Strongly-typed JS -> Swift request envelope: `{ v, id?, method, payload }`.
public struct BridgeRequest<Payload: Codable & Sendable & Equatable>: Codable, Sendable, Equatable {
    public let v: Int
    public let id: String?
    public let method: BridgeMethod
    public let payload: Payload

    public init(
        v: Int = BridgeConstants.protocolVersion,
        id: String? = nil,
        method: BridgeMethod,
        payload: Payload
    ) {
        self.v = v
        self.id = id
        self.method = method
        self.payload = payload
    }
}

/// Raw JS -> Swift request envelope decoded before routing to a typed namespace handler.
public struct RawBridgeRequest: Codable, Sendable, Equatable {
    public let v: Int
    public let id: String?
    public let method: String
    public let payload: JSONValue?

    public init(
        v: Int = BridgeConstants.protocolVersion,
        id: String? = nil,
        method: String,
        payload: JSONValue? = nil
    ) {
        self.v = v
        self.id = id
        self.method = method
        self.payload = payload
    }

    /// Validates protocol version and resolves the strongly-typed `BridgeMethod`.
    public func validateHeader() -> Result<BridgeMethod, BridgeError> {
        guard v == BridgeConstants.protocolVersion else {
            return .failure(
                BridgeError(
                    code: .unsupportedVersion,
                    message: "Unsupported bridge protocol version \(v); expected \(BridgeConstants.protocolVersion)."
                )
            )
        }
        guard let resolved = BridgeMethod(rawValue: method) else {
            return .failure(
                BridgeError(
                    code: .unknownMethod,
                    message: "Unknown bridge method '\(method)'."
                )
            )
        }
        return .success(resolved)
    }

    /// Decodes `payload` into a strongly-typed request DTO.
    public func decodePayload<T: Decodable>(_ type: T.Type, decoder: JSONDecoder = JSONDecoder()) throws -> T {
        let value = payload ?? .object([:])
        let data = try JSONEncoder().encode(value)
        return try decoder.decode(type, from: data)
    }
}

/// Strongly-typed Swift -> JS reply envelope: `{ ok, data?, error? }`.
public struct BridgeResponse<DataPayload: Codable & Sendable & Equatable>: Codable, Sendable, Equatable {
    public let ok: Bool
    public let data: DataPayload?
    public let error: BridgeError?

    public init(ok: Bool, data: DataPayload? = nil, error: BridgeError? = nil) {
        self.ok = ok
        self.data = data
        self.error = error
    }

    public static func success(_ data: DataPayload) -> BridgeResponse<DataPayload> {
        BridgeResponse(ok: true, data: data, error: nil)
    }

    public static func failure(_ error: BridgeError) -> BridgeResponse<DataPayload> {
        BridgeResponse(ok: false, data: nil, error: error)
    }

    public static func failure(code: BridgeErrorCode, message: String) -> BridgeResponse<DataPayload> {
        BridgeResponse(ok: false, data: nil, error: BridgeError(code: code, message: message))
    }
}

/// Typed Swift -> JS push event envelope passed to `window.__diversifiedNativeEmit(...)`.
public struct BridgeEventEnvelope<Detail: Codable & Sendable & Equatable>: Codable, Sendable, Equatable {
    public let event: BridgeEventName
    public let detail: Detail

    public init(event: BridgeEventName, detail: Detail) {
        self.event = event
        self.detail = detail
    }
}
