import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import { clientXToRatio, ratioToIndex, SCRUB_LOCK_THRESHOLD_PX, useChartScrub } from "./useChartScrub";

function createPointerEvent(
  type: string,
  init: { clientX?: number; clientY?: number; pointerId?: number; pointerType?: string; button?: number } = {},
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    clientX: { value: init.clientX ?? 0 },
    clientY: { value: init.clientY ?? 0 },
    pointerId: { value: init.pointerId ?? 1 },
    pointerType: { value: init.pointerType ?? "touch" },
    button: { value: init.button ?? 0 },
  });
  return event;
}

function makeTarget(left = 100, width = 200) {
  const el = document.createElement("div");
  const captured = new Set<number>();
  el.getBoundingClientRect = () =>
    ({
      left,
      top: 0,
      width,
      height: 120,
      right: left + width,
      bottom: 120,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  el.setPointerCapture = vi.fn((id: number) => {
    captured.add(id);
  });
  el.hasPointerCapture = vi.fn((id: number) => captured.has(id));
  el.releasePointerCapture = vi.fn((id: number) => {
    captured.delete(id);
  });
  document.body.appendChild(el);
  return el;
}

describe("useChartScrub pure helpers", () => {
  it("converts clientX to clamped ratio with optional plot gutters", () => {
    expect(clientXToRatio(100, { left: 100, width: 200 })).toBe(0);
    expect(clientXToRatio(200, { left: 100, width: 200 })).toBe(0.5);
    expect(clientXToRatio(350, { left: 100, width: 200 })).toBe(1);
    expect(clientXToRatio(50, { left: 100, width: 200 })).toBe(0);
    // With 40px left gutter and 10px right margin => usable width = 150px starting at x=140
    expect(clientXToRatio(140, { left: 100, width: 200 }, 40, 10)).toBe(0);
    expect(clientXToRatio(215, { left: 100, width: 200 }, 40, 10)).toBe(0.5);
    expect(clientXToRatio(290, { left: 100, width: 200 }, 40, 10)).toBe(1);
    // Zero/negative usable width stays safe
    expect(clientXToRatio(150, { left: 100, width: 20 }, 15, 10)).toBe(0);
  });

  it("maps ratio to clamped discrete indices", () => {
    expect(ratioToIndex(0, 5)).toBe(0);
    expect(ratioToIndex(0.25, 5)).toBe(1);
    expect(ratioToIndex(0.5, 5)).toBe(2);
    expect(ratioToIndex(1, 5)).toBe(4);
    expect(ratioToIndex(-0.5, 5)).toBe(0);
    expect(ratioToIndex(2, 5)).toBe(4);
    expect(ratioToIndex(0.5, 1)).toBe(0);
    expect(ratioToIndex(0.5, 0)).toBe(0);
  });
});

describe("useChartScrub hook", () => {
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    _resetHapticThrottleForTests();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    postMessage = vi.fn();
    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });
  });

  afterEach(() => {
    document.body.innerHTML = "";
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("exposes data-chart-scrub and pan-y touchAction before locking, then locks on horizontal intent", () => {
    const onScrub = vi.fn();
    const onScrubRatio = vi.fn();
    const onScrubStart = vi.fn();
    const onScrubEnd = vi.fn();
    const target = makeTarget(100, 200);

    const { result, unmount } = renderHook(() =>
      useChartScrub({
        count: 5,
        onScrub,
        onScrubRatio,
        onScrubStart,
        onScrubEnd,
      }),
    );

    expect(result.current.scrubProps["data-chart-scrub"]).toBe("true");
    expect(result.current.scrubProps.style.touchAction).toBe("pan-y");

    act(() => {
      result.current.ref(target);
    });

    // Pointer down at left edge (x=100)
    act(() => {
      target.dispatchEvent(createPointerEvent("pointerdown", { clientX: 100, clientY: 50, pointerId: 7 }));
    });
    // Within 6px deadzone => does not lock
    act(() => {
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 100 + SCRUB_LOCK_THRESHOLD_PX, clientY: 50, pointerId: 7 }));
    });
    expect(result.current.scrubbing).toBe(false);
    expect(onScrub).not.toHaveBeenCalled();

    // Exceeds horizontal lock threshold (|dx|=50 > 6 && |dx| >= |dy|)
    act(() => {
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 150, clientY: 52, pointerId: 7 }));
    });
    expect(result.current.scrubbing).toBe(true);
    expect(result.current.scrubProps.style.touchAction).toBe("none");
    expect(result.current.activeIndex).toBe(1);
    expect(result.current.ratio).toBeCloseTo(0.25, 5);
    expect(target.setPointerCapture).toHaveBeenCalledWith(7);
    expect(onScrubStart).toHaveBeenCalledTimes(1);
    expect(onScrub).toHaveBeenCalledTimes(1);
    expect(onScrub).toHaveBeenLastCalledWith(1, 0.25);
    expect(postMessage).toHaveBeenCalledTimes(1);

    // Move within the same discrete bucket (index still 1) => onScrub & haptic NOT re-fired
    vi.advanceTimersByTime(50);
    act(() => {
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 154, clientY: 52, pointerId: 7 }));
    });
    expect(onScrub).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(onScrubRatio).toHaveBeenCalledTimes(2);

    // Move to index 4 (clamped past right edge) => fires onScrub + haptic
    vi.advanceTimersByTime(50);
    act(() => {
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 340, clientY: 52, pointerId: 7 }));
    });
    expect(result.current.activeIndex).toBe(4);
    expect(onScrub).toHaveBeenCalledTimes(2);
    expect(onScrub).toHaveBeenLastCalledWith(4, 1);
    expect(postMessage).toHaveBeenCalledTimes(2);

    // Release pointer => releases capture and invokes onScrubEnd
    act(() => {
      target.dispatchEvent(createPointerEvent("pointerup", { clientX: 340, clientY: 52, pointerId: 7 }));
    });
    expect(result.current.scrubbing).toBe(false);
    expect(target.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(onScrubEnd).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("cancels scrub and yields to vertical scroll when |dy| > 6 && |dy| > |dx|", () => {
    const onScrub = vi.fn();
    const target = makeTarget(0, 200);
    const { result } = renderHook(() => useChartScrub({ count: 4, onScrub }));
    act(() => {
      result.current.ref(target);
    });

    act(() => {
      target.dispatchEvent(createPointerEvent("pointerdown", { clientX: 50, clientY: 50, pointerId: 2 }));
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 52, clientY: 62, pointerId: 2 }));
      // Subsequent horizontal drift in the same gesture remains cancelled.
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 150, clientY: 62, pointerId: 2 }));
      target.dispatchEvent(createPointerEvent("pointerup", { clientX: 150, clientY: 62, pointerId: 2 }));
    });

    expect(result.current.scrubbing).toBe(false);
    expect(onScrub).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("supports continuous [0, 1] scrubbing without count and honors disabled/haptics/mouse button guards", () => {
    const onScrubRatio = vi.fn();
    const target = makeTarget(0, 100);

    const { result, rerender } = renderHook(
      ({ disabled, haptics }) => useChartScrub({ disabled, haptics, onScrubRatio }),
      { initialProps: { disabled: false, haptics: false } },
    );
    act(() => {
      result.current.ref(target);
    });

    // Right-click mouse ignored
    act(() => {
      target.dispatchEvent(createPointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerType: "mouse", button: 2 }));
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 60, clientY: 10, pointerType: "mouse", button: 2 }));
    });
    expect(onScrubRatio).not.toHaveBeenCalled();

    // Primary pointer continuous scrub
    act(() => {
      target.dispatchEvent(createPointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerId: 3 }));
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 50, clientY: 10, pointerId: 3 }));
    });
    expect(result.current.ratio).toBeCloseTo(0.5, 5);
    expect(result.current.activeIndex).toBeNull();
    expect(onScrubRatio).toHaveBeenCalledWith(0.5);
    expect(postMessage).not.toHaveBeenCalled();

    // pointercancel cleanly ends session
    act(() => {
      target.dispatchEvent(createPointerEvent("pointercancel", { clientX: 50, clientY: 10, pointerId: 3 }));
    });
    expect(result.current.scrubbing).toBe(false);

    // Disabled ignores pointerdown
    rerender({ disabled: true, haptics: true });
    act(() => {
      target.dispatchEvent(createPointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerId: 4 }));
      target.dispatchEvent(createPointerEvent("pointermove", { clientX: 80, clientY: 10, pointerId: 4 }));
    });
    expect(result.current.scrubbing).toBe(false);
    expect(onScrubRatio).toHaveBeenCalledTimes(1);
  });
});
