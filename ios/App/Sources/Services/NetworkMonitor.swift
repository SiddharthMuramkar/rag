import Foundation
import Network
import Observation

/// Reactive `NWPathMonitor` reachability monitor driving online/offline transitions
/// and foreground reconnect retries.
@MainActor
@Observable
public final class NetworkMonitor {
    public static let shared = NetworkMonitor()

    public private(set) var isOnline: Bool
    public private(set) var isConstrained: Bool = false
    public private(set) var interfaceDescription: String = "unknown"
    public let isForcedOffline: Bool

    @ObservationIgnored
    public var onConnectivityChanged: (@MainActor (Bool) -> Void)?

    @ObservationIgnored
    private let monitor = NWPathMonitor()

    @ObservationIgnored
    private let queue = DispatchQueue(label: "com.diversified.app.network-monitor", qos: .utility)

    @ObservationIgnored
    private var isStarted = false

    public init(forcedOffline: Bool? = nil) {
        let envOffline = ProcessInfo.processInfo.environment["RAGBOT_OFFLINE"] == "1"
            || ProcessInfo.processInfo.arguments.contains("--offline")
        let resolvedForcedOffline = forcedOffline ?? envOffline
        self.isForcedOffline = resolvedForcedOffline
        self.isOnline = !resolvedForcedOffline
    }

    deinit {
        monitor.cancel()
    }

    public func start() {
        guard !isStarted, !isForcedOffline else { return }
        isStarted = true

        monitor.pathUpdateHandler = { [weak self] path in
            let satisfied = path.status == .satisfied
            let constrained = path.isConstrained
            let description: String
            if path.usesInterfaceType(.wifi) {
                description = "wifi"
            } else if path.usesInterfaceType(.cellular) {
                description = "cellular"
            } else if path.usesInterfaceType(.wiredEthernet) {
                description = "ethernet"
            } else {
                description = satisfied ? "other" : "offline"
            }

            Task { @MainActor [weak self] in
                guard let self else { return }
                let previous = self.isOnline
                self.isOnline = satisfied
                self.isConstrained = constrained
                self.interfaceDescription = description
                if previous != satisfied {
                    self.onConnectivityChanged?(satisfied)
                }
            }
        }

        monitor.start(queue: queue)
    }

    public func stop() {
        guard isStarted else { return }
        isStarted = false
        monitor.cancel()
    }
}
