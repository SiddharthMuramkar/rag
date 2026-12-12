import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lockIosScroll, useIosScrollLock } from "./useIosScrollLock";

function setWindowScrollY(y: number) {
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    writable: true,
    value: y,
  });
  Object.defineProperty(window, "pageYOffset", {
    configurable: true,
    writable: true,
    value: y,
  });
}

describe("useIosScrollLock", () => {
  const scrollToMock = vi.fn();

  beforeEach(() => {
    scrollToMock.mockReset();
    Object.defineProperty(window, "scrollTo", {
      configurable: true,
      writable: true,
      value: scrollToMock,
    });
    setWindowScrollY(0);
    document.body.style.cssText = "";
    document.documentElement.style.scrollBehavior = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.style.cssText = "";
    document.documentElement.style.scrollBehavior = "";
  });

  it("records scrollY, fixes body while locked, and restores styles and scroll position on unlock", () => {
    setWindowScrollY(340);
    document.body.style.position = "relative";
    document.body.style.overflow = "auto";
    document.documentElement.style.scrollBehavior = "smooth";

    const { rerender } = renderHook(({ locked }: { locked: boolean }) => useIosScrollLock(locked), {
      initialProps: { locked: true },
    });

    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.top).toBe("-340px");
    expect(document.body.style.left).toBe("0px");
    expect(document.body.style.right).toBe("0px");
    expect(document.body.style.overflow).toBe("hidden");
    expect(scrollToMock).not.toHaveBeenCalled();

    rerender({ locked: false });

    expect(document.body.style.position).toBe("relative");
    expect(document.body.style.top).toBe("");
    expect(document.body.style.left).toBe("");
    expect(document.body.style.right).toBe("");
    expect(document.body.style.overflow).toBe("auto");
    expect(scrollToMock).toHaveBeenCalledTimes(1);
    expect(scrollToMock).toHaveBeenCalledWith(0, 340);
    expect(document.documentElement.style.scrollBehavior).toBe("smooth");
  });

  it("ref-counts nested locks and only restores scroll on the final unlock", () => {
    setWindowScrollY(512);

    const first = renderHook(() => useIosScrollLock(true));
    expect(document.body.style.top).toBe("-512px");

    // Browser reports scrollY = 0 once body is fixed
    setWindowScrollY(0);
    const second = renderHook(() => useIosScrollLock(true));
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.top).toBe("-512px");

    // Releasing the inner lock keeps body locked
    second.unmount();
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.overflow).toBe("hidden");
    expect(scrollToMock).not.toHaveBeenCalled();

    // Releasing the final lock restores original scrollY
    first.unmount();
    expect(document.body.style.position).toBe("");
    expect(document.body.style.overflow).toBe("");
    expect(scrollToMock).toHaveBeenCalledTimes(1);
    expect(scrollToMock).toHaveBeenCalledWith(0, 512);
  });

  it("treats double-calling the imperative unlock callback as a safe no-op", () => {
    setWindowScrollY(120);
    const unlockA = lockIosScroll();
    const unlockB = lockIosScroll();

    unlockA();
    unlockA();
    expect(document.body.style.position).toBe("fixed");
    expect(scrollToMock).not.toHaveBeenCalled();

    unlockB();
    expect(document.body.style.position).toBe("");
    expect(scrollToMock).toHaveBeenCalledTimes(1);
    expect(scrollToMock).toHaveBeenCalledWith(0, 120);
  });

  it("does not lock body when locked is false and skips redundant scrollTo at y=0", () => {
    setWindowScrollY(0);
    const idle = renderHook(() => useIosScrollLock(false));
    expect(document.body.style.position).toBe("");
    expect(document.body.style.overflow).toBe("");
    idle.unmount();
    expect(scrollToMock).not.toHaveBeenCalled();

    const unlock = lockIosScroll();
    expect(document.body.style.top).toBe("0px");
    unlock();
    expect(document.body.style.position).toBe("");
    expect(scrollToMock).not.toHaveBeenCalled();
  });

  it("handles environments where window.scrollTo throws or is unavailable without breaking cleanup", () => {
    setWindowScrollY(200);
    scrollToMock.mockImplementation(() => {
      throw new Error("Not implemented");
    });

    const unlock = lockIosScroll();
    expect(() => unlock()).not.toThrow();
    expect(document.body.style.position).toBe("");
    expect(document.body.style.overflow).toBe("");

    // Missing scrollTo function is also a clean no-op
    Object.defineProperty(window, "scrollTo", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const unlockMissing = lockIosScroll();
    expect(() => unlockMissing()).not.toThrow();
    expect(document.body.style.position).toBe("");

    // Missing document.body returns a safe no-op release callback
    const bodySpy = vi.spyOn(document, "body", "get").mockReturnValue(null as unknown as HTMLElement);
    const unlockNoBody = lockIosScroll();
    expect(() => unlockNoBody()).not.toThrow();
    bodySpy.mockRestore();
  });
});
