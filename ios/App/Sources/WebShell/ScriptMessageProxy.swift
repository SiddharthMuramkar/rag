import Foundation
import WebKit

/// Weak forwarding proxy that breaks the strong retain cycle between
/// `WKUserContentController` and `NativeBridgeDispatcher`.
@MainActor
public final class ScriptMessageProxy: NSObject, WKScriptMessageHandlerWithReply {
    private weak var delegate: (any WKScriptMessageHandlerWithReply)?

    public init(delegate: any WKScriptMessageHandlerWithReply) {
        self.delegate = delegate
        super.init()
    }

    public func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard let delegate else {
            let reply: [String: Any] = [
                "ok": false,
                "error": [
                    "code": "internal_error",
                    "message": "Native bridge handler is no longer attached.",
                ],
            ]
            return (reply, nil)
        }
        return await delegate.userContentController(userContentController, didReceive: message)
    }
}
