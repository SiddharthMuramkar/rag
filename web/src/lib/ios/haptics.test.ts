import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetHapticThrottleForTests,
  SELECTION_THROTTLE_MS,
  triggerHaptic,
  type HapticPattern,
} from "./haptics";

type MockBridge = {
  postMessage: ReturnType<typeof vi.fn>;
};

function installBridge(postMessageImpl?: (message: unknown) => unknown): MockBridge {
  const postMessage = vi.fn(postMessageImpl);
  const bridge: MockBridge = { postMessage };
  Object.defineProperty(window, "webkit", {
    configurable: true,
    writable: true,
    value: {
      messageHandlers: {
        diversifiedBridge: bridge,
      },
    },
  });
  return bridge;
}

function clearBridge(): void {
  if (typeof window === "undefined") return;
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
}

describe("haptics bridge helper", () => {
  beforeEach(() => {
    _resetHapticThrottleForTests();
    clearBridge();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearBridge();
    vi.useRealTimers();
  });

  it("no-ops cleanly when window is undefined (SSR)", () => {
    vi.stubGlobal("window", undefined);
    expect(triggerHaptic("selection")).toBe(false);
  });

  it("no-ops cleanly when webkit bridge is unavailable or malformed", () => {
    expect(triggerHaptic("impact_light")).toBe(false);

    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: {} },
    });
    expect(triggerHaptic("success")).toBe(false);

    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: {} } },
    });
    expect(triggerHaptic("warning")).toBe(false);
  });

  it("posts versioned haptics.trigger payload with handler as `this` context", () => {
    const bridge = installBridge();

    expect(triggerHaptic("optimal_star")).toBe(true);
    expect(bridge.postMessage.mock.contexts[0]).toBe(bridge);
    expect(bridge.postMessage).toHaveBeenCalledTimes(1);
    expect(bridge.postMessage).toHaveBeenCalledWith({
      v: 1,
      id: "haptic-1",
      method: "haptics.trigger",
      payload: { pattern: "optimal_star" },
    });
  });

  it("supports all HapticPattern values and does not throttle non-selection patterns", () => {
    const bridge = installBridge();
    const patterns: HapticPattern[] = [
      "selection",
      "impact_light",
      "impact_medium",
      "impact_heavy",
      "success",
      "warning",
      "error",
      "baseline_snap",
      "optimal_star",
      "credit_cliff",
      "doubling_milestone",
      "quiz_correct",
      "quiz_wrong",
      "mastery_celebration",
    ];

    for (const pattern of patterns) {
      expect(triggerHaptic(pattern)).toBe(true);
    }
    // Repeating non-selection immediately is allowed.
    expect(triggerHaptic("impact_medium")).toBe(true);
    expect(bridge.postMessage).toHaveBeenCalledTimes(patterns.length + 1);
  });

  it("throttles selection calls within 35ms unless force is true", () => {
    const bridge = installBridge();

    expect(triggerHaptic("selection")).toBe(true);
    vi.advanceTimersByTime(SELECTION_THROTTLE_MS - 1);
    expect(triggerHaptic("selection")).toBe(false);
    expect(bridge.postMessage).toHaveBeenCalledTimes(1);

    // Force bypasses the throttle window.
    expect(triggerHaptic("selection", { force: true })).toBe(true);
    expect(bridge.postMessage).toHaveBeenCalledTimes(2);

    // Waiting the full throttle interval allows normal selection again.
    vi.advanceTimersByTime(SELECTION_THROTTLE_MS);
    expect(triggerHaptic("selection")).toBe(true);
    expect(bridge.postMessage).toHaveBeenCalledTimes(3);
  });

  it("resets throttle state and sequence id via _resetHapticThrottleForTests", () => {
    const bridge = installBridge();

    expect(triggerHaptic("selection")).toBe(true);
    expect(triggerHaptic("selection")).toBe(false);

    _resetHapticThrottleForTests();
    expect(triggerHaptic("selection")).toBe(true);
    expect(bridge.postMessage).toHaveBeenLastCalledWith({
      v: 1,
      id: "haptic-1",
      method: "haptics.trigger",
      payload: { pattern: "selection" },
    });
  });

  it("swallows synchronous throws and rejected promises cleanly", async () => {
    installBridge(() => {
      throw new Error("Bridge closed");
    });
    expect(() => triggerHaptic("error")).not.toThrow();
    expect(triggerHaptic("error")).toBe(false);

    const rejected = installBridge(() => Promise.reject(new Error("WKWebView backgrounded")));
    expect(triggerHaptic("credit_cliff")).toBe(true);
    expect(rejected.postMessage).toHaveBeenCalledTimes(1);
    // Flush microtasks to verify no unhandled rejection occurs.
    await Promise.resolve();
  });
});
