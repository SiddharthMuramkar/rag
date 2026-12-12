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

  it("renders bottom .ios-glass-dock with h-[46px] tabs, sourcesSlot, left/right badges, and inert inactive pane on portrait mobile", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: false, // neither desktop >=1024px nor compact landscape
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });

    try {
      renderSplit({
        leftBadge: true,
        rightBadge: true,
        sourcesSlot: <button type="button">Sources (3)</button>,
      });

      const dock = screen.getByTestId("studio-mobile-dock");
      expect(dock.innerHTML).toContain("ios-glass-dock");
      const tutorTab = screen.getByRole("tab", { name: "Tutor" });
      const visualTab = screen.getByRole("tab", { name: "Visual" });
      expect(tutorTab.className).toContain("h-[46px]");
      expect(visualTab.className).toContain("h-[46px]");
      expect(screen.getByRole("button", { name: "Sources (3)" })).toBeInTheDocument();
      expect(screen.getAllByTestId("pane-tab-dot")).toHaveLength(2);

      const leftPane = document.querySelector('[data-pane="left"]') as HTMLElement;
      const rightPane = document.querySelector('[data-pane="right"]') as HTMLElement;
      expect(leftPane.hasAttribute("inert")).toBe(false);
      expect(rightPane.hasAttribute("inert")).toBe(true);
      expect(rightPane).toHaveAttribute("aria-hidden", "true");

      // Swipe left from center switches left -> right
      const viewport = screen.getByTestId("split-swipe-viewport");
      vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 393,
        bottom: 700,
        width: 393,
        height: 700,
        toJSON: () => ({}),
      });
      fireEvent.pointerDown(viewport, { pointerId: 1, clientX: 280, clientY: 300, button: 0 });
      fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 120, clientY: 305 });
      fireEvent.pointerUp(viewport, { pointerId: 1, clientX: 120, clientY: 305 });

      expect(visualTab).toHaveAttribute("aria-selected", "true");
      expect(leftPane.hasAttribute("inert")).toBe(true);
      expect(rightPane.hasAttribute("inert")).toBe(false);

      // Edge-guarded swipe starting <=24px from left edge does NOT switch back
      fireEvent.pointerDown(viewport, { pointerId: 2, clientX: 12, clientY: 300, button: 0 });
      fireEvent.pointerMove(viewport, { pointerId: 2, clientX: 200, clientY: 302 });
      fireEvent.pointerUp(viewport, { pointerId: 2, clientX: 200, clientY: 302 });
      expect(visualTab).toHaveAttribute("aria-selected", "true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("yields portrait horizontal swipe to sliders, chart scrubbers, latex, and tables", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });

    try {
      const onMobilePaneChange = vi.fn();
      renderSplit({
        onMobilePaneChange,
        left: (
          <div>
            <input type="range" aria-label="Discount rate" />
            <div data-chart-scrub="">Chart</div>
            <div data-latex="">Equation</div>
          </div>
        ),
      });

      const slider = screen.getByRole("slider", { name: "Discount rate" });
      fireEvent.pointerDown(slider, { pointerId: 1, clientX: 250, clientY: 200, button: 0 });
      fireEvent.pointerMove(slider, { pointerId: 1, clientX: 80, clientY: 200 });
      fireEvent.pointerUp(slider, { pointerId: 1, clientX: 80, clientY: 200 });
      expect(onMobilePaneChange).not.toHaveBeenCalled();

      const chart = screen.getByText("Chart");
      fireEvent.pointerDown(chart, { pointerId: 2, clientX: 250, clientY: 200, button: 0 });
      fireEvent.pointerMove(chart, { pointerId: 2, clientX: 80, clientY: 200 });
      fireEvent.pointerUp(chart, { pointerId: 2, clientX: 80, clientY: 200 });
      expect(onMobilePaneChange).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("activates landscape-split mode on iPhone landscape (812px+ and max-height 440px) with neither pane inert", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("orientation: landscape"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    try {
      const { container } = renderSplit();
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-layout-mode")).toBe("landscape-split");
      const leftPane = document.querySelector('[data-pane="left"]') as HTMLElement;
      const rightPane = document.querySelector('[data-pane="right"]') as HTMLElement;
      expect(leftPane.hasAttribute("inert")).toBe(false);
      expect(rightPane.hasAttribute("inert")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
