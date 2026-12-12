// swift-tools-version: 6.0

import Foundation
import PackageDescription

var testSwiftSettings: [SwiftSetting] = [
    .swiftLanguageMode(.v6),
]

// CommandLineTools-only macOS hosts (Swift 6.4+ without Xcode.app) ship Testing.framework and
// libTestingMacros.dylib, but swiftbuild's default test plan omits `-plugin-path` when XCTest
// discovery is enabled. Guarded strictly to CLT-only macOS test builds; never applied to the
// exported DiversifiedShared library target or to Xcode/CI toolchains.
#if os(macOS) && compiler(>=6.3)
let cltTestingPluginDir = "/Library/Developer/CommandLineTools/usr/lib/swift/host/plugins/testing"
let developerDir = ProcessInfo.processInfo.environment["DEVELOPER_DIR"] ?? ""
let applications = (try? FileManager.default.contentsOfDirectory(atPath: "/Applications")) ?? []
let hasXcodeApp = developerDir.contains(".app") || applications.contains { $0.hasPrefix("Xcode") && $0.hasSuffix(".app") }
if !hasXcodeApp && FileManager.default.fileExists(atPath: cltTestingPluginDir + "/libTestingMacros.dylib") {
    testSwiftSettings.append(
        .unsafeFlags(["-plugin-path", cltTestingPluginDir], .when(platforms: [.macOS]))
    )
}
#endif

let package = Package(
    name: "DiversifiedShared",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        .library(
            name: "DiversifiedShared",
            targets: ["DiversifiedShared"]
        ),
    ],
    targets: [
        .target(
            name: "DiversifiedShared",
            swiftSettings: [
                .swiftLanguageMode(.v6),
            ]
        ),
        .testTarget(
            name: "DiversifiedSharedTests",
            dependencies: ["DiversifiedShared"],
            swiftSettings: testSwiftSettings
        ),
    ]
)
