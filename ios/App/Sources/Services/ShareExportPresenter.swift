import DiversifiedShared
import Foundation
import UIKit
import UniformTypeIdentifiers

/// Injectable protocol for native iOS Share Sheet and Files JSON document import.
@MainActor
public protocol SharePresenting: AnyObject {
    func presentJsonExport(_ payload: ShareJsonExportPayload) async throws -> ShareExportResponse
    func presentTextShare(_ payload: ShareTextPayload) async throws -> ShareExportResponse
    func presentJsonImport(maxBytes: Int) async throws -> ShareImportJsonResponse
}

/// Presents native `UIActivityViewController` (JSON backups & calculator scenarios) and
/// `UIDocumentPickerViewController` (JSON progress import) without Safari blob/input lifecycle bugs.
@MainActor
public final class ShareExportPresenter: NSObject, SharePresenting, UIDocumentPickerDelegate {
    public static let shared = ShareExportPresenter()

    private var importContinuation: CheckedContinuation<ShareImportJsonResponse, any Error>?
    private var shareContinuation: CheckedContinuation<ShareExportResponse, Never>?
    private var activeMaxImportBytes: Int = 1_048_576

    public override init() {
        super.init()
    }

    // MARK: - JSON File Export (`UIActivityViewController`)

    public func presentJsonExport(_ payload: ShareJsonExportPayload) async throws -> ShareExportResponse {
        guard let presenter = topViewController() else {
            throw BridgeError(code: .capabilityUnavailable, message: "No active window available to present Share Sheet.")
        }

        let sanitizedName = sanitizeJSONFilename(payload.filename)
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("DiversifiedExports", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        let fileURL = tempDir.appendingPathComponent(sanitizedName)

        do {
            try Data(payload.json.utf8).write(to: fileURL, options: [.atomic])
        } catch {
            throw BridgeError(code: .ioFailed, message: "Failed to prepare export file: \(error.localizedDescription)")
        }

        defer {
            try? FileManager.default.removeItem(at: fileURL)
        }

        return await presentActivitySheet(
            items: [fileURL],
            subject: payload.title,
            from: presenter
        )
    }

    // MARK: - Plain Text / URL Share (`UIActivityViewController`)

    public func presentTextShare(_ payload: ShareTextPayload) async throws -> ShareExportResponse {
        guard let presenter = topViewController() else {
            throw BridgeError(code: .capabilityUnavailable, message: "No active window available to present Share Sheet.")
        }

        var items: [Any] = [payload.text]
        if let rawURL = payload.url, let url = URL(string: rawURL) {
            items.append(url)
        }

        return await presentActivitySheet(
            items: items,
            subject: payload.title,
            from: presenter
        )
    }

    // MARK: - JSON File Import (`UIDocumentPickerViewController`)

    public func presentJsonImport(maxBytes: Int = 1_048_576) async throws -> ShareImportJsonResponse {
        guard importContinuation == nil else {
            throw BridgeError(code: .ioFailed, message: "A file import sheet is already open.")
        }
        guard let presenter = topViewController() else {
            throw BridgeError(code: .capabilityUnavailable, message: "No active window available to present Files picker.")
        }

        activeMaxImportBytes = max(1024, min(10_485_760, maxBytes))

        return try await withCheckedThrowingContinuation { continuation in
            self.importContinuation = continuation
            let picker = UIDocumentPickerViewController(
                forOpeningContentTypes: [UTType.json],
                asCopy: true
            )
            picker.delegate = self
            picker.allowsMultipleSelection = false
            presenter.present(picker, animated: true)
        }
    }

    // MARK: - UIDocumentPickerDelegate

    public func documentPicker(
        _ controller: UIDocumentPickerViewController,
        didPickDocumentsAt urls: [URL]
    ) {
        guard let continuation = importContinuation else { return }
        importContinuation = nil

        guard let url = urls.first else {
            continuation.resume(returning: ShareImportJsonResponse(cancelled: true))
            return
        }

        let accessing = url.startAccessingSecurityScopedResource()
        defer {
            if accessing {
                url.stopAccessingSecurityScopedResource()
            }
        }

        do {
            let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
            if let fileSize = attributes[.size] as? NSNumber, fileSize.intValue > activeMaxImportBytes {
                continuation.resume(
                    throwing: BridgeError(
                        code: .ioFailed,
                        message: "Selected JSON file exceeds the \(activeMaxImportBytes) byte limit."
                    )
                )
                return
            }

            let data = try Data(contentsOf: url)
            guard data.count <= activeMaxImportBytes else {
                continuation.resume(
                    throwing: BridgeError(
                        code: .ioFailed,
                        message: "Selected JSON file exceeds the \(activeMaxImportBytes) byte limit."
                    )
                )
                return
            }

            guard let jsonString = String(data: data, encoding: .utf8) else {
                continuation.resume(
                    throwing: BridgeError(code: .ioFailed, message: "Selected file is not valid UTF-8 JSON.")
                )
                return
            }

            continuation.resume(
                returning: ShareImportJsonResponse(
                    cancelled: false,
                    filename: url.lastPathComponent,
                    json: jsonString
                )
            )
        } catch {
            continuation.resume(
                throwing: BridgeError(code: .ioFailed, message: "Could not read selected file: \(error.localizedDescription)")
            )
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        guard let continuation = importContinuation else { return }
        importContinuation = nil
        continuation.resume(returning: ShareImportJsonResponse(cancelled: true))
    }

    // MARK: - Private Helpers

    private func presentActivitySheet(
        items: [Any],
        subject: String?,
        from presenter: UIViewController
    ) async -> ShareExportResponse {
        await withCheckedContinuation { continuation in
            let controller = UIActivityViewController(activityItems: items, applicationActivities: nil)
            if let subject, !subject.isEmpty {
                controller.setValue(subject, forKey: "subject")
            }
            if let popover = controller.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(
                    x: presenter.view.bounds.midX,
                    y: presenter.view.bounds.midY,
                    width: 1,
                    height: 1
                )
                popover.permittedArrowDirections = []
            }

            self.shareContinuation = continuation
            controller.completionWithItemsHandler = { [weak self] activityType, completed, _, _ in
                let rawActivityType = activityType?.rawValue
                Task { @MainActor [weak self] in
                    guard let self, let pending = self.shareContinuation else { return }
                    self.shareContinuation = nil
                    pending.resume(
                        returning: ShareExportResponse(
                            completed: completed,
                            activityType: rawActivityType
                        )
                    )
                }
            }
            presenter.present(controller, animated: true)
        }
    }

    private func sanitizeJSONFilename(_ raw: String) -> String {
        let base = URL(fileURLWithPath: raw).lastPathComponent
            .replacingOccurrences(of: "..", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let safe = base.isEmpty ? "diversified-progress.json" : base
        return safe.lowercased().hasSuffix(".json") ? safe : "\(safe).json"
    }

    private func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let keyWindow = scenes
            .first { $0.activationState == .foregroundActive }?
            .windows
            .first(where: \.isKeyWindow)
            ?? scenes.first?.windows.first

        var current = keyWindow?.rootViewController
        while let presented = current?.presentedViewController {
            current = presented
        }
        return current
    }
}
