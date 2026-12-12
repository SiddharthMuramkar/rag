import { act, fireEvent, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVisualViewport } from "./useVisualViewport";

type Listener = () => void;

interface MockVisualViewport {
  height: number;
  offsetTop: number;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  emit: (event: "resize" | "scroll") => void;
}

function createMockVisualViewport(height: number, offsetTop = 0): MockVisualViewport {
  const listeners: Record<"resize" | "scroll", Set<Listener>> = {
    resize: new Set(),
    scroll: new Set(),
  };

  return {
    height,
    offsetTop,
    addEventListener: vi.fn((type: "resize" | "scroll", fn: Listener) => {
      listeners[type]?.add(fn);
    }),
    removeEventListener: vi.fn((type: "resize" | "scroll", fn: Listener) => {
      listeners[type]?.delete(fn);
    }),
    emit(event: "resize" | "scroll") {
      for (const fn of Array.from(listeners[event])) {
        fn();
      }
    },
  };
}

function ViewportHarness({ enabled = true }: { enabled?: boolean }) {
  useVisualViewport(enabled);
  return createElement(
    "div",
    null,
    createElement("input", { "aria-label": "Primary field" }),
    createElement("textarea", { "aria-label": "Secondary field" }),
    createElement("button", { type: "button" }, "Non-editable"),
  );
}

describe("useVisualViewport", () => {
  const originalVisualViewport = window.visualViewport;
  const originalMatchMedia = window.matchMedia;
  const scrollToMock = vi.fn();

  function setInnerHeight(height: number) {
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: height,
    });
  }

  function setVisualViewport(vv: MockVisualViewport | undefined) {
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      writable: true,
      value: vv,
    });
  }

  function mockStandalone(standalone: boolean) {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(display-mode: standalone)" ? standalone : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }

  beforeEach(() => {
    scrollToMock.mockReset();
    Object.defineProperty(window, "scrollTo", {
      configurable: true,
      writable: true,
      value: scrollToMock,
    });
    setInnerHeight(852);
    mockStandalone(false);
    document.documentElement.style.removeProperty("--vvh");
    document.documentElement.style.removeProperty("--keyboard-height");
    delete document.documentElement.dataset.keyboardOpen;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      writable: true,
      value: originalVisualViewport,
    });
    window.matchMedia = originalMatchMedia;
    document.documentElement.style.removeProperty("--vvh");
    document.documentElement.style.removeProperty("--keyboard-height");
    delete document.documentElement.dataset.keyboardOpen;
  });

  it("is a clean no-op when window.visualViewport is absent or hook is disabled", () => {
    setVisualViewport(undefined);
    const { unmount } = render(createElement(ViewportHarness));

    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(document.documentElement.dataset.keyboardOpen).toBeUndefined();
    unmount();

    const vv = createMockVisualViewport(852, 0);
    setVisualViewport(vv);
    const disabled = render(createElement(ViewportHarness, { enabled: false }));
    expect(vv.addEventListener).not.toHaveBeenCalled();
    disabled.unmount();
  });

  it("writes --vvh, --keyboard-height, and dataset.keyboardOpen on mount, resize, and cleanup", () => {
    const vv = createMockVisualViewport(852, 0);
    setVisualViewport(vv);

    const { unmount } = render(createElement(ViewportHarness));

    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("852px");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("0px");
    expect(document.documentElement.dataset.keyboardOpen).toBe("false");

    // Open iOS keyboard (height shrinks by 320px > 120px threshold)
    vv.height = 532.4;
    vv.offsetTop = 0;
    act(() => {
      vv.emit("resize");
    });

    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("532px");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("320px");
    expect(document.documentElement.dataset.keyboardOpen).toBe("true");
    expect(scrollToMock).not.toHaveBeenCalled();

    // Small browser toolbar delta (<= 120px) is NOT treated as keyboard open
    vv.height = 760;
    act(() => {
      vv.emit("resize");
    });

    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("760px");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("92px");
    expect(document.documentElement.dataset.keyboardOpen).toBe("false");

    unmount();
    expect(vv.removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(vv.removeEventListener).toHaveBeenCalledWith("scroll", expect.any(Function));
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("");
    expect(document.documentElement.dataset.keyboardOpen).toBeUndefined();
  });

  it("mitigates iOS 26 WKWebView drift when keyboard closes with offsetTop > 0", () => {
    const vv = createMockVisualViewport(852, 0);
    setVisualViewport(vv);
    render(createElement(ViewportHarness));

    // Keyboard closed, but iOS 26 leaves visualViewport.offsetTop > 0
    vv.height = 800;
    vv.offsetTop = 52;
    act(() => {
      vv.emit("scroll");
    });

    expect(document.documentElement.dataset.keyboardOpen).toBe("false");
    expect(scrollToMock).toHaveBeenCalledWith(0, 0);
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("100dvh");
  });

  it("runs the 150ms post-focusout reflow guard for standalone PWA and WKWebView drift", () => {
    vi.useFakeTimers();
    mockStandalone(true);
    const vv = createMockVisualViewport(520, 0);
    setVisualViewport(vv);

    const { getByLabelText, getByRole } = render(createElement(ViewportHarness));
    const input = getByLabelText("Primary field");
    const textarea = getByLabelText("Secondary field");
    const button = getByRole("button", { name: "Non-editable" });

    // Non-editable focusout is ignored
    fireEvent.focusOut(button);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(scrollToMock).not.toHaveBeenCalled();

    // Moving focus directly to another input skips dismissal reset
    input.focus();
    fireEvent.focusOut(input);
    textarea.focus();
    vv.height = 852;
    vv.offsetTop = 24;
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(scrollToMock).not.toHaveBeenCalled();

    // Blurring to non-editable after keyboard closes resets scroll & --vvh: 100dvh after 150ms
    textarea.blur();
    Object.defineProperty(document.documentElement, "scrollTop", {
      configurable: true,
      writable: true,
      value: 44,
    });
    fireEvent.focusOut(textarea);

    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(scrollToMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(scrollToMock).toHaveBeenCalledWith(0, 0);
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("100dvh");
    expect(document.documentElement.style.getPropertyValue("--keyboard-height")).toBe("0px");
    expect(document.documentElement.dataset.keyboardOpen).toBe("false");
  });

  it("handles standalone PWA post-focusout without scroll drift, navigator.standalone, and non-standalone sync cleanly", () => {
    vi.useFakeTimers();
    mockStandalone(true);
    const vv = createMockVisualViewport(852, 0);
    setVisualViewport(vv);
    Object.defineProperty(document.documentElement, "scrollTop", {
      configurable: true,
      writable: true,
      value: 0,
    });
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      writable: true,
      value: 0,
    });

    const { getByLabelText, unmount } = render(createElement(ViewportHarness));
    const input = getByLabelText("Primary field");
    fireEvent.focusOut(input);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("100dvh");

    // Non-standalone with keyboard still open post-focusout re-syncs keyboard dimensions
    mockStandalone(false);
    vv.height = 500;
    fireEvent.focusOut(input);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(document.documentElement.dataset.keyboardOpen).toBe("true");
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("500px");

    // Non-standalone with keyboard closed and offsetTop === 0 re-syncs height
    vv.height = 852;
    vv.offsetTop = 0;
    fireEvent.focusOut(input);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(document.documentElement.dataset.keyboardOpen).toBe("false");
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("852px");

    // Handles scrollTo throwing safely
    scrollToMock.mockImplementation(() => {
      throw new Error("Not implemented");
    });
    vv.offsetTop = 18;
    expect(() => {
      act(() => {
        vv.emit("scroll");
      });
    }).not.toThrow();
    expect(document.documentElement.style.getPropertyValue("--vvh")).toBe("100dvh");

    // Unmounting with a pending timer clears cleanly
    fireEvent.focusOut(input);
    unmount();
    act(() => {
      vi.advanceTimersByTime(200);
    });
  });
});
