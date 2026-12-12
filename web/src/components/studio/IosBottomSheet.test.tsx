// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IosBottomSheet } from "./IosBottomSheet";

describe("IosBottomSheet", () => {
  beforeEach(() => {
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.overflow = "";
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("returns null when closed and keepMounted is false", () => {
    const { container } = render(
      <IosBottomSheet open={false} onClose={vi.fn()} title="Options">
        <p>Body</p>
      </IosBottomSheet>,
    );
    expect(container.firstChild).toBeNull();
  });

  it("stays mounted with hidden attribute when keepMounted is true and open is false", () => {
    render(
      <IosBottomSheet
        open={false}
        keepMounted
        id="evidence-drawer"
        onClose={vi.fn()}
        title="Sources"
      >
        <p data-chunk-id="chunk-1">Excerpt</p>
      </IosBottomSheet>,
    );
    const dialog = document.getElementById("evidence-drawer");
    expect(dialog).not.toBeNull();
    expect(dialog?.hasAttribute("hidden")).toBe(true);
    expect(dialog?.querySelector('[data-chunk-id="chunk-1"]')).not.toBeNull();
  });

  it("renders medium/large detents, rounded-t-[28px], 36x5 grabber, safe-bottom padding, and .lg-scrim", () => {
    render(
      <IosBottomSheet
        open
        onClose={vi.fn()}
        title="Lesson steps"
        subtitle="Step 1 of 4"
        footer={<button type="button">Continue</button>}
      >
        <p>Step body</p>
      </IosBottomSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "Lesson steps" });
    expect(dialog.className).toContain("rounded-t-[28px]");
    expect(dialog.className).toContain("pb-[calc(16px+var(--safe-bottom))]");
    expect(dialog.getAttribute("data-detent")).toBe("medium");
    expect(dialog.style.maxHeight).toBe("calc(var(--vvh, 100dvh) * 0.56)");
    expect(screen.getByText("Step 1 of 4")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();

    const scrim = screen.getByTestId("ios-sheet-scrim");
    expect(scrim.className).toContain("lg-scrim");

    const dragHandle = screen.getByTestId("ios-sheet-drag-handle");
    expect(dragHandle.className).toContain("min-h-[44px]");
    expect(dragHandle.innerHTML).toContain("h-[5px]");
    expect(dragHandle.innerHTML).toContain("w-9");

    // Locks body scroll while open
    expect(document.body.style.position).toBe("fixed");
  });

  it("closes on scrim click, close button click, and Escape with focus restoration", () => {
    const onClose = vi.fn();
    const trigger = document.createElement("button");
    trigger.textContent = "Open sheet";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { rerender } = render(
      <IosBottomSheet open onClose={onClose} title="Lesson options">
        <button type="button">First action</button>
      </IosBottomSheet>,
    );

    fireEvent.click(screen.getByTestId("ios-sheet-scrim"));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close Lesson options" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);

    rerender(
      <IosBottomSheet open={false} onClose={onClose} title="Lesson options">
        <button type="button">First action</button>
      </IosBottomSheet>,
    );

    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.position).toBe("");
    trigger.remove();
  });

  it("traps Tab and Shift+Tab focus inside the open sheet", () => {
    render(
      <IosBottomSheet
        open
        detents={["medium"]}
        onClose={vi.fn()}
        title="Confirm"
        role="alertdialog"
      >
        <button type="button">Cancel</button>
        <button type="button">Confirm</button>
      </IosBottomSheet>,
    );

    const dialog = screen.getByRole("alertdialog", { name: "Confirm" });
    const closeBtn = screen.getByRole("button", { name: "Close Confirm" });
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });

    // Focus last -> Tab wraps to first
    confirmBtn.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Focus first -> Shift+Tab wraps to last
    closeBtn.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);
  });

  it("supports swipe-up to large detent, swipe-down to medium detent, and swipe-down dismiss", () => {
    const onClose = vi.fn();
    render(
      <IosBottomSheet open onClose={onClose} title="Syllabus" detents={["medium", "large"]}>
        <p>Items</p>
      </IosBottomSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "Syllabus" });
    const handle = screen.getByTestId("ios-sheet-drag-handle");
    expect(dialog.getAttribute("data-detent")).toBe("medium");

    // Swipe up expands medium -> large
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 300, button: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 200 });
    expect(dialog.getAttribute("data-detent")).toBe("large");
    expect(dialog.style.maxHeight).toBe("calc(var(--vvh, 100dvh) * 0.92)");
    expect(onClose).not.toHaveBeenCalled();

    // Moderate slow swipe down from large snaps back to medium
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(1000);
    fireEvent.pointerDown(handle, { pointerId: 2, clientY: 100, button: 0 });
    nowSpy.mockReturnValue(1600);
    fireEvent.pointerMove(handle, { pointerId: 2, clientY: 210 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientY: 210 });
    nowSpy.mockRestore();

    expect(dialog.getAttribute("data-detent")).toBe("medium");
    expect(onClose).not.toHaveBeenCalled();

    // Swipe down past dismiss threshold from medium calls onClose
    fireEvent.pointerDown(handle, { pointerId: 3, clientY: 200, button: 0 });
    fireEvent.pointerMove(handle, { pointerId: 3, clientY: 340 });
    fireEvent.pointerUp(handle, { pointerId: 3, clientY: 340 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("toggles between medium and large detents when tapping the grabber button", () => {
    render(
      <IosBottomSheet open onClose={vi.fn()} title="Sources" detents={["medium", "large"]}>
        <p>Sources list</p>
      </IosBottomSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "Sources" });
    expect(dialog.getAttribute("data-detent")).toBe("medium");

    fireEvent.click(screen.getByRole("button", { name: "Expand sheet to full height" }));
    expect(dialog.getAttribute("data-detent")).toBe("large");

    fireEvent.click(screen.getByRole("button", { name: "Shrink sheet to medium height" }));
    expect(dialog.getAttribute("data-detent")).toBe("medium");
  });
});
