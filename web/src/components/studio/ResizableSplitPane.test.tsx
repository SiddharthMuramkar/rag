import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ResizableSplitPane,
  resetSplitRatioMemoryCache,
  SPLIT_STORAGE_KEY,
} from "./ResizableSplitPane";

afterEach(() => {
  window.localStorage.clear();
  resetSplitRatioMemoryCache();
  vi.restoreAllMocks();
});

function renderSplit(props: Partial<React.ComponentProps<typeof ResizableSplitPane>> = {}) {
  return render(
    <ResizableSplitPane
      leftHeader={<span>Tutor Header</span>}
      rightHeader={<span>Widget Header</span>}
      left={<div>Left Body</div>}
      right={<div>Right Body</div>}
      {...props}
    />,
  );
}

describe("ResizableSplitPane", () => {
  it("supports keyboard resizing, clamping to [minRatio, maxRatio], and Enter reset to 50%", () => {
    renderSplit({ defaultRatio: 48, minRatio: 25, maxRatio: 75 });
    const sep = screen.getByRole("separator", { name: /Resize tutor and visual panes/i });

    expect(sep).toHaveAttribute("aria-valuenow", "48");

    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(sep).toHaveAttribute("aria-valuenow", "50");

    fireEvent.keyDown(sep, { key: "ArrowRight", shiftKey: true });
    expect(sep).toHaveAttribute("aria-valuenow", "60");

    fireEvent.keyDown(sep, { key: "End" });
    expect(sep).toHaveAttribute("aria-valuenow", "75");

    fireEvent.keyDown(sep, { key: "ArrowRight", shiftKey: true });
    expect(sep).toHaveAttribute("aria-valuenow", "75");

    fireEvent.keyDown(sep, { key: "Home" });
    expect(sep).toHaveAttribute("aria-valuenow", "25");

    fireEvent.keyDown(sep, { key: "Enter" });
    expect(sep).toHaveAttribute("aria-valuenow", "50");
    expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("50");
  });

  it("resets to 50% on double-click and clamps pointer drag", () => {
    renderSplit({ defaultRatio: 48, minRatio: 25, maxRatio: 75 });
    const sep = screen.getByRole("separator");
    const wrapper = sep.parentElement as HTMLElement;

    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 600,
      width: 1000,
      height: 600,
      toJSON: () => ({}),
    });

    fireEvent.pointerDown(sep, { pointerId: 1, clientX: 650 });
    expect(sep).toHaveAttribute("aria-valuenow", "48");

    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 650 });
    expect(sep).toHaveAttribute("aria-valuenow", "65");

    // Drag beyond max clamps to 75
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 950 });
    expect(sep).toHaveAttribute("aria-valuenow", "75");

    // Drag below min clamps to 25
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 50 });
    expect(sep).toHaveAttribute("aria-valuenow", "25");
    fireEvent.pointerUp(sep, { pointerId: 1 });

    // Double-click restores 50/50
    fireEvent.doubleClick(sep);
    expect(sep).toHaveAttribute("aria-valuenow", "50");
  });

  it("restores persisted ratio from localStorage on mount", () => {
    window.localStorage.setItem(SPLIT_STORAGE_KEY, "62");
    renderSplit({ defaultRatio: 48 });
    const sep = screen.getByRole("separator");
    expect(sep).toHaveAttribute("aria-valuenow", "62");
  });

  it("toggles maximize and restore for left and right panes", () => {
    renderSplit();
    const maxLeft = screen.getByRole("button", { name: "Maximize tutor pane" });
    fireEvent.click(maxLeft);

    expect(screen.queryByRole("separator")).toBeNull();
    const restore = screen.getByRole("button", { name: "Restore split view" });
    fireEvent.click(restore);
    expect(screen.getByRole("separator")).toBeInTheDocument();

    const maxRight = screen.getByRole("button", { name: "Maximize visual pane" });
    fireEvent.click(maxRight);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("switches mobile pane tabs cleanly with plain Tutor / Visual defaults and supports headerless panes", () => {
    renderSplit({ leftHeader: undefined, rightHeader: undefined });
    const tutorTab = screen.getByRole("tab", { name: "Tutor" });
    const visualTab = screen.getByRole("tab", { name: "Visual" });

    expect(tutorTab).toHaveAttribute("aria-selected", "true");
    expect(visualTab).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByRole("button", { name: "Maximize tutor pane" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Maximize visual pane" })).toBeNull();

    fireEvent.click(visualTab);
    expect(tutorTab).toHaveAttribute("aria-selected", "false");
    expect(visualTab).toHaveAttribute("aria-selected", "true");

    // Keyboard roving on mobile tabs
    visualTab.focus();
    fireEvent.keyDown(visualTab, { key: "ArrowLeft" });
    expect(tutorTab).toHaveAttribute("aria-selected", "true");
    expect(tutorTab).toHaveFocus();
  });

  it("keeps the guided lesson panes mounted in reading order and omits mobile tabs", () => {
    renderSplit({ stackOnMobile: true });
    expect(screen.queryByRole("tablist", { name: "Workspace panes" })).toBeNull();
    const tutor = screen.getByRole("region", { name: "Tutor" });
    const exercise = screen.getByRole("region", { name: "Visual" });
    expect(tutor.compareDocumentPosition(exercise) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
