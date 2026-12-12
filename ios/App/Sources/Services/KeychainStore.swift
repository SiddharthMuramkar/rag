import DiversifiedShared
import Foundation
import Security

/// Authenticated native session stored in iOS Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`).
public struct StoredAuthSession: Codable, Sendable, Equatable, Hashable {
    public let user: AuthUserPayload
    public let accessToken: String
    public let refreshToken: String
    /// Access token expiration timestamp in Unix epoch seconds.
    public let expiresAtEpoch: TimeInterval
    public let authenticationMethod: String?

    public var expiresAtEpochMs: Double {
        expiresAtEpoch * 1000.0
    }

    public var isExpired: Bool {
        Date().timeIntervalSince1970 >= expiresAtEpoch - 30.0
    }

    public init(
        user: AuthUserPayload,
        accessToken: String,
        refreshToken: String,
        expiresAtEpoch: TimeInterval,
        authenticationMethod: String? = nil
    ) {
        self.user = user
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.expiresAtEpoch = expiresAtEpoch
        self.authenticationMethod = authenticationMethod
    }
}

public enum KeychainStoreError: Error, Sendable, Equatable {
    case unhandledStatus(OSStatus)
    case encodingFailed
}

/// Injectable Keychain storage abstraction for production Security.framework and unit tests.
public protocol KeychainStoring: Sendable {
    func saveData(_ data: Data, forAccount account: String) throws
    func loadData(forAccount account: String) throws -> Data?
    func deleteData(forAccount account: String) throws
    func clearAll() throws
}

/// Thread-safe Keychain wrapper using `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`
/// so background token refresh and Live Activity push registration work cleanly while locked.
public final class KeychainStore: KeychainStoring, @unchecked Sendable {
    public static let shared = KeychainStore()

    public enum AccountKey {
        public static let authSession = "diversified.auth.session.v1"
        public static let faceIDLockEnabled = "diversified.security.faceid.enabled.v1"
    }

    private let service: String
    private let accessGroup: String?
    private let lock = NSLock()

    public init(
        service: String = "com.diversified.app.keychain",
        accessGroup: String? = nil
    ) {
        self.service = service
        self.accessGroup = accessGroup
    }

    // MARK: - Raw Data Operations

    public func saveData(_ data: Data, forAccount account: String) throws {
        try lock.withLock {
            var query = baseQuery(forAccount: account)
            let deleteStatus = SecItemDelete(query as CFDictionary)
            if deleteStatus != errSecSuccess && deleteStatus != errSecItemNotFound {
                throw KeychainStoreError.unhandledStatus(deleteStatus)
            }

            query[kSecValueData as String] = data
            query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            let addStatus = SecItemAdd(query as CFDictionary, nil)
            guard addStatus == errSecSuccess else {
                throw KeychainStoreError.unhandledStatus(addStatus)
            }
        }
    }

    public func loadData(forAccount account: String) throws -> Data? {
        try lock.withLock {
            var query = baseQuery(forAccount: account)
            query[kSecReturnData as String] = kCFBooleanTrue
            query[kSecMatchLimit as String] = kSecMatchLimitOne

            var item: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &item)
            if status == errSecItemNotFound {
                return nil
            }
            guard status == errSecSuccess else {
                throw KeychainStoreError.unhandledStatus(status)
            }
            return item as? Data
        }
    }

    public func deleteData(forAccount account: String) throws {
        try lock.withLock {
            let query = baseQuery(forAccount: account)
            let status = SecItemDelete(query as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw KeychainStoreError.unhandledStatus(status)
            }
        }
    }

    public func clearAll() throws {
        try lock.withLock {
            var query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
            ]
            if let accessGroup {
                query[kSecAttrAccessGroup as String] = accessGroup
            }
            let status = SecItemDelete(query as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw KeychainStoreError.unhandledStatus(status)
            }
        }
    }

    // MARK: - Typed Convenience API

    public func saveSession(_ session: StoredAuthSession) throws {
        guard let data = try? JSONEncoder().encode(session) else {
            throw KeychainStoreError.encodingFailed
        }
        try saveData(data, forAccount: AccountKey.authSession)
    }

    public func loadSession() -> StoredAuthSession? {
        guard let data = try? loadData(forAccount: AccountKey.authSession) else {
            return nil
        }
        return try? JSONDecoder().decode(StoredAuthSession.self, from: data)
    }

    public func deleteSession() {
        try? deleteData(forAccount: AccountKey.authSession)
    }

    public func setFaceIDLockEnabled(_ enabled: Bool) {
        let data = Data([enabled ? 1 : 0])
        try? saveData(data, forAccount: AccountKey.faceIDLockEnabled)
    }

    public func isFaceIDLockEnabled() -> Bool {
        guard let data = try? loadData(forAccount: AccountKey.faceIDLockEnabled),
              let first = data.first else {
            return false
        }
        return first == 1
    }

    // MARK: - Private

    private func baseQuery(forAccount account: String) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        return query
    }
}
