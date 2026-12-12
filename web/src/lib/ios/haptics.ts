// Native iOS WKWebView haptic feedback bridge helper.
// Safely no-ops on web browsers, SSR, and non-iOS environments.

export type HapticPattern =
  | "selection"
  | "impact_light"
  | "impact_medium"
  | "impact_heavy"
  | "success"
  | "warning"
  | "error"
  | "baseline_snap"
  | "optimal_star"
  | "credit_cliff"
  | "doubling_milestone"
  | "quiz_correct"
  | "quiz_wrong"
  | "mastery_celebration";

export type HapticOptions = {
  /** Bypass the selection throttle when an explicit discrete snap occurs. */
  force?: boolean;
};

type BridgeMessageHandler = {
  postMessage: (message: unknown) => unknown;
};

type WebkitBridgeWindow = Window & {
  webkit?: {
    messageHandlers?: {
      diversifiedBridge?: BridgeMessageHandler;
    };
  };
};

/** Minimum interval (ms) between throttled selection ticks to avoid haptic muddiness at 120Hz. */
export const SELECTION_THROTTLE_MS = 35;

let lastSelectionAt = Number.NEGATIVE_INFINITY;
let messageSeq = 0;

/**
 * Triggers a native CoreHaptics / UIFeedbackGenerator pattern via the `diversifiedBridge`
 * WKWebView message handler. Safe no-op outside native iOS.
 */
export function triggerHaptic(pattern: HapticPattern, options?: HapticOptions): boolean {
  if (typeof window === "undefined") return false;
  const handler = (window as WebkitBridgeWindow).webkit?.messageHandlers?.diversifiedBridge;
  if (!handler || typeof handler.postMessage !== "function") return false;

  if (pattern === "selection") {
    const now = Date.now();
    if (!options?.force && now - lastSelectionAt < SELECTION_THROTTLE_MS) {
      return false;
    }
    lastSelectionAt = now;
  }

  messageSeq += 1;
  const payload = {
    v: 1,
    id: `haptic-${messageSeq}`,
    method: "haptics.trigger",
    payload: { pattern },
  };

  try {
    const result = handler.postMessage(payload);
    if (
      result !== null &&
      typeof result === "object" &&
      "then" in result &&
      typeof (result as PromiseLike<unknown>).then === "function"
    ) {
      Promise.resolve(result).catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

/** Resets throttle timestamp and sequence counter between unit tests. */
export function _resetHapticThrottleForTests(): void {
  lastSelectionAt = Number.NEGATIVE_INFINITY;
  messageSeq = 0;
}
