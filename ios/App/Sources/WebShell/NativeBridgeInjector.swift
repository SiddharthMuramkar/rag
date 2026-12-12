import DiversifiedShared
import Foundation
import WebKit

/// Generates `.atDocumentStart` main-frame-only `WKUserScript` bootstrap snippets and
/// safe Swift -> JS event dispatch scripts for `WKContentWorld.page`.
public enum NativeBridgeInjector {
    /// Creates a `.atDocumentStart` main-frame-only `WKUserScript` that exposes a deeply frozen
    /// `window.__DIVERSIFIED_NATIVE_ENV__` snapshot matching `NativeEnvSnapshotSchema` in `web/src/lib/ios/bridge.ts`.
    @MainActor
    public static func makeBootstrapUserScript(capabilities: NativeCapabilitiesPayload) -> WKUserScript {
        let envJSON = encodeJSONString(capabilities) ?? "{}"
        let source = """
        (function() {
          'use strict';
          function deepFreeze(obj) {
            if (!obj || typeof obj !== 'object') { return obj; }
            Object.getOwnPropertyNames(obj).forEach(function(prop) {
              var value = obj[prop];
              if (value && typeof value === 'object') {
                deepFreeze(value);
              }
            });
            return Object.freeze(obj);
          }
          var envSnapshot = deepFreeze(\(envJSON));
          try {
            Object.defineProperty(window, '\(BridgeConstants.nativeEnvGlobal)', {
              value: envSnapshot,
              writable: false,
              enumerable: true,
              configurable: false
            });
          } catch (_) {
            window['\(BridgeConstants.nativeEnvGlobal)'] = envSnapshot;
          }
        })();
        """

        return WKUserScript(
            source: source,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true,
            in: .page
        )
    }

    /// Builds a JavaScript snippet invoking `window.__diversifiedNativeEmit(envelope)` inside `WKContentWorld.page`.
    public static func makeEventDispatchScript<Detail: Codable & Sendable & Equatable>(
        event: BridgeEventName,
        detail: Detail
    ) -> String? {
        let envelope = BridgeEventEnvelope(event: event, detail: detail)
        guard let json = encodeJSONString(envelope) else { return nil }
        return """
        (function() {
          var emit = window['\(BridgeConstants.nativeEmitGlobal)'];
          if (typeof emit === 'function') {
            emit(\(json));
          }
        })();
        """
    }

    /// Builds a JavaScript snippet informing the web studio that the iOS background SSE grace window is expiring.
    public static func makeBackgroundExpiringScript() -> String {
        """
        (function() {
          if (window.__diversifiedLifecycle && typeof window.__diversifiedLifecycle.onBackgroundExpiring === 'function') {
            window.__diversifiedLifecycle.onBackgroundExpiring();
          }
        })();
        """
    }

    /// Builds a JavaScript snippet informing the web studio that the app returned to the foreground.
    public static func makeForegroundResumeScript() -> String {
        """
        (function() {
          if (window.__diversifiedLifecycle && typeof window.__diversifiedLifecycle.onForeground === 'function') {
            window.__diversifiedLifecycle.onForeground();
          }
        })();
        """
    }

    private static func encodeJSONString<T: Encodable>(_ value: T) -> String? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        guard let data = try? encoder.encode(value),
              let raw = String(data: data, encoding: .utf8) else {
            return nil
        }
        // Escape U+2028 / U+2029 so embedded JSON literals are always valid JS script text.
        return raw
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }
}
