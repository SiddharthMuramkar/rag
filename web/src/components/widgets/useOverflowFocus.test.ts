import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOverflowFocus } from "./useOverflowFocus";

type LayoutState = {
  scrollWidth: number;
  clientWidth: number;
  scrollLeft: number;
};

function makeScroller(layout: LayoutState): HTMLDivElement {
  const el = document.createElement("div");
  Object.defineProperty(el, "scrollWidth", {
    configurable: true,
    get: () => layout.scrollWidth,
  });
  Object.defineProperty(el, "clientWidth", {
    configurable: true,
    get: () => layout.clientWidth,
  });
  Object.defineProperty(el, "scrollLeft", {
    configurable: true,
    get: () => layout.scrollLeft,
    set: (value: number) => {
      layout.scrollLeft = value;
    },
  });
  document.body.appendChild(el);
  return el;
}

describe("useOverflowFocus bidirectional scroll state", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports canScrollLeft, canScrollRight, and scrollProgress across start, middle, and end", () => {
    const layout: LayoutState = { scrollWidth: 900, clientWidth: 300, scrollLeft: 0 };
    const el = makeScroller(layout);
    const addSpy = vi.spyOn(el, "addEventListener");
    const removeSpy = vi.spyOn(el, "removeEventListener");

    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );

    const { result, unmount } = renderHook(() => useOverflowFocus<HTMLDivElement>("Wide table"));
    act(() => {
      result.current.ref(el);
    });

    expect(addSpy).toHaveBeenCalledWith("scroll", expect.any(Function), { passive: true });
    expect(result.current.overflowing).toBe(true);
    expect(result.current.canScrollLeft).toBe(false);
    expect(result.current.canScrollRight).toBe(true);
    expect(result.current.scrollProgress).toBe(0);
    expect(result.current.focusProps).toMatchObject({
      role: "group",
      "aria-label": "Wide table",
      tabIndex: 0,
    });

    // Mid-scroll: both edges can scroll, progress = 0.5
    layout.scrollLeft = 300;
    act(() => {
      el.dispatchEvent(new Event("scroll"));
    });
    expect(result.current.canScrollLeft).toBe(true);
    expect(result.current.canScrollRight).toBe(true);
    expect(result.current.scrollProgress).toBeCloseTo(0.5, 5);

    // End of scroll: only left can scroll, progress = 1
    layout.scrollLeft = 600;
    act(() => {
      el.dispatchEvent(new Event("scroll"));
    });
    expect(result.current.canScrollLeft).toBe(true);
    expect(result.current.canScrollRight).toBe(false);
    expect(result.current.scrollProgress).toBe(1);

    // Within 1px tolerance at right end clears right fade
    layout.scrollLeft = 599;
    act(() => {
      el.dispatchEvent(new Event("scroll"));
    });
    expect(result.current.canScrollRight).toBe(false);

    // Within 1px tolerance at left edge clears left fade
    layout.scrollLeft = 1;
    act(() => {
      el.dispatchEvent(new Event("scroll"));
    });
    expect(result.current.canScrollLeft).toBe(false);
    expect(result.current.canScrollRight).toBe(true);

    unmount();
    expect(removeSpy).toHaveBeenCalledWith("scroll", expect.any(Function));
  });

  it("resets scroll cues when content fits and preserves backwards-compatible focusProps", () => {
    const layout: LayoutState = { scrollWidth: 300, clientWidth: 300, scrollLeft: 0 };
    const el = makeScroller(layout);

    vi.stubGlobal("ResizeObserver", undefined);
    const { result, unmount } = renderHook(() => useOverflowFocus<HTMLDivElement>());
    act(() => {
      result.current.ref(el);
    });

    expect(result.current.overflowing).toBe(false);
    expect(result.current.canScrollLeft).toBe(false);
    expect(result.current.canScrollRight).toBe(false);
    expect(result.current.scrollProgress).toBe(0);
    expect(result.current.focusProps).toEqual({});

    layout.scrollWidth = 500;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(result.current.overflowing).toBe(true);
    expect(result.current.canScrollRight).toBe(true);
    // Without label, focusProps stays empty.
    expect(result.current.focusProps).toEqual({});

    unmount();
  });
});
