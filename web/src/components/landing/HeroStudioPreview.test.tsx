import { StrictMode } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroStudioPreview } from "./HeroStudioPreview";
import {
  buildWaccDeltaReaction,
  computeHeroWacc,
  WACC_DEFAULTS,
} from "./hero/heroScenarios";

function stubMatchMedia(reducedMotion: boolean) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  return () => {
    window.matchMedia = original;
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("HeroStudioPreview", () => {
  it("renders settled v2 defaults at t = 0ms with 4 canonical tabs, useId panels, and zero legacy copy", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      const { container } = render(<HeroStudioPreview />);

      const region = screen.getByRole("region", {
        name: "Interactive Diversified Studio preview",
      });
      const preview = within(region);

      // Settled WACC defaults before any autopilot timer fires
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,217M");
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
      expect(preview.getByText("Split 48% · 52%")).toBeInTheDocument();
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Live demo");
      expect(preview.queryByTestId("autopilot-cursor")).not.toBeInTheDocument();

      // 4 canonical v2 tabs with useId()-scoped aria-controls tabpanels mounted in DOM
      const tabs = within(preview.getByRole("tablist", { name: "Preview lessons" })).getAllByRole(
        "tab",
      );
      expect(tabs).toHaveLength(4);
      expect(tabs.map((el) => el.textContent)).toEqual([
        "VAL-301WACC Calculator",
        "ACC-101Confusion-Breaker",
        "CLC-501Corporate Life Cycle",
        "CF-201Mastery Quiz",
      ]);

      for (const tabEl of tabs) {
        const panelId = tabEl.getAttribute("aria-controls");
        expect(panelId).toBeTruthy();
        expect(panelId).not.toMatch(/^preview-panel-/);
        const panel = document.getElementById(panelId!);
        expect(panel).not.toBeNull();
        expect(panel).toHaveAttribute("role", "tabpanel");
        expect(panel!.hidden).toBe(tabEl.getAttribute("aria-selected") !== "true");
      }

      // Citation uses v2 naming with zero legacy copy or inline [1]/[2] brackets
      expect(
        preview.getByText("Valuation · Session 04 · Cost of Capital · Slide 18"),
      ).toBeInTheDocument();
      expect(container.textContent).not.toContain("CF-202");
      expect(container.textContent).not.toContain("Valuation Online");
      expect(container.textContent).not.toContain("Corporate Finance Online");
      expect(container.textContent).not.toMatch(/\[\d+\]/);

      // Safe boundary when WACC <= g shows Undefined (WACC <= g) + non-negative spread
      fireEvent.change(preview.getByLabelText("Cost of Equity"), { target: { value: "5" } });
      fireEvent.change(preview.getByLabelText("Pre-tax Cost of Debt"), {
        target: { value: "2" },
      });
      fireEvent.change(preview.getByLabelText("Debt Weight"), { target: { value: "70" } });
      fireEvent.change(preview.getByLabelText("Marginal Tax Rate"), { target: { value: "40" } });

      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("Undefined (WACC <= g)");
      expect(preview.getByText(/Spread WACC − g = 0\.00%/)).toBeInTheDocument();

      // Reset restores exact defaults
      fireEvent.click(preview.getByRole("button", { name: "Reset" }));
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,217M");
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
    } finally {
      restore();
    }
  });

  it("plays the full live autopilot tour across WACC drag, divider nudge, Confusion-Breaker map, 6-stage Life Cycle, and Mastery Quiz", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );
      const splitHandle = preview.getByRole("separator", { name: "Resize preview panes" });

      // Step 1: WACC slider drag 25 -> 42 + live delta + streamed note
      act(() => {
        vi.advanceTimersByTime(2800);
      });
      expect(preview.getByTestId("autopilot-cursor")).toBeInTheDocument();
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("42");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.04%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,645M");
      expect(preview.getByTestId("wacc-live-delta")).toHaveTextContent(
        /Debt weight rose to 42% -> tax shield lowered WACC to 7\.04%, lifting implied value to \$2,645M/i,
      );
      expect(preview.getByTestId("hero-streamed-note")).toHaveTextContent(
        /pulling WACC down 87 bps/i,
      );

      // Divider pulse/nudge: 48 -> 52 -> 48
      act(() => {
        vi.advanceTimersByTime(1000); // t = 3800ms
      });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "52");

      act(() => {
        vi.advanceTimersByTime(800); // t = 4600ms
      });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

      // Step 2: ACC-101 Confusion-Breaker -> dense formula first
      act(() => {
        vi.advanceTimersByTime(1500); // t = 6100ms
      });
      expect(
        preview.getByText("ROIC = EBIT(1 - t) / (BV Debt + BV Equity - Cash)"),
      ).toBeInTheDocument();
      expect(
        preview.getByRole("button", { name: /I don't understand — show simpler visual/i }),
      ).toBeInTheDocument();

      // Autopilot clicks "I don't understand" -> swaps to Coffee Shop Concept Breakdown Map
      act(() => {
        vi.advanceTimersByTime(1900); // t = 8000ms
      });
      expect(preview.getByText("Adapted · Plain-English Analogy")).toBeInTheDocument();
      expect(
        preview.getByRole("heading", {
          level: 3,
          name: "How a Coffee Shop Earns Return on Capital",
        }),
      ).toBeInTheDocument();

      // Autopilot clicks a concept node ("Daily Profit") -> drawer updates
      act(() => {
        vi.advanceTimersByTime(1500); // t = 9500ms
      });
      expect(preview.getByTestId("concept-node-drawer")).toHaveTextContent(
        /Operating Income \(EBIT\)/i,
      );

      // Step 3: CLC-501 Corporate Life Cycle -> Start-up -> High Growth -> Mature Growth
      act(() => {
        vi.advanceTimersByTime(2200); // t = 11700ms
      });
      expect(
        preview.getByRole("heading", { level: 3, name: "Financing & Value Levers by Stage" }),
      ).toBeInTheDocument();
      expect(preview.getByRole("button", { name: /Start-up/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      act(() => {
        vi.advanceTimersByTime(1500); // t = 13200ms
      });
      expect(preview.getByRole("button", { name: /High Growth/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      act(() => {
        vi.advanceTimersByTime(1800); // t = 15000ms
      });
      expect(preview.getByRole("button", { name: /Mature Growth/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      // Step 4: CF-201 Mastery Quiz -> grades correct option + score ring
      act(() => {
        vi.advanceTimersByTime(2200); // t = 17200ms
      });
      expect(
        preview.getByRole("heading", {
          level: 3,
          name: /When computing WACC for a publicly traded firm/i,
        }),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1700); // t = 18900ms
      });
      expect(preview.getByText(/Correct\./)).toBeInTheDocument();
      expect(preview.getByText("100% · Lesson Unlocked")).toBeInTheDocument();

      // Clean loop back to WACC defaults
      act(() => {
        vi.advanceTimersByTime(3100); // t = 22000ms
      });
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
    } finally {
      restore();
    }
  });

  it("hands instant control to the human on slider change or tab click and never overwrites user state", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Advance briefly so cursor appears
      act(() => {
        vi.advanceTimersByTime(1100);
      });
      expect(preview.getByTestId("autopilot-cursor")).toBeInTheDocument();

      // User changes Debt Weight slider to 40%
      fireEvent.change(preview.getByLabelText("Debt Weight"), { target: { value: "40" } });

      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
      expect(preview.getByRole("button", { name: "Resume live tour" })).toBeInTheDocument();
      expect(preview.queryByTestId("autopilot-cursor")).not.toBeInTheDocument();
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.14%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,586M");
      expect(preview.getByTestId("wacc-live-delta")).toHaveTextContent(
        /Debt weight rose to 40% -> tax shield lowered WACC to 7\.14%, lifting implied value to \$2,586M/i,
      );

      // Advancing timers 30 seconds must NOT overwrite user's slider or tab
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("40");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.14%");
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
    } finally {
      restore();
    }
  });

  it("toggles Pause tour and Resume tour cleanly in window chrome", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Pause while live
      const pauseBtn = preview.getByRole("button", { name: "Pause live tour" });
      fireEvent.pointerDown(pauseBtn);
      fireEvent.click(pauseBtn);

      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Paused");
      expect(preview.getByRole("button", { name: "Resume live tour" })).toBeInTheDocument();

      // Timers stay paused
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");

      // Resume tour restarts choreography
      fireEvent.click(preview.getByRole("button", { name: "Resume live tour" }));
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Live demo");

      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("42");
    } finally {
      restore();
    }
  });

  it("respects prefers-reduced-motion: reduce with zero unsolicited mutations while allowing manual Play live tour", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(true);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Interactive");
      expect(preview.getByRole("button", { name: "Play live tour" })).toBeInTheDocument();
      expect(preview.queryByTestId("autopilot-cursor")).not.toBeInTheDocument();

      // Advance 30s: zero unsolicited mutations
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");

      // Explicitly clicking "Play live tour" starts autopilot
      fireEvent.click(preview.getByRole("button", { name: "Play live tour" }));
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Live demo");

      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("42");
    } finally {
      restore();
    }
  });

  it("handles interactive follow-up chips, Concept Breakdown Map toggling, and Mastery Quiz grading", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Chip 1: "Test 45% debt"
      fireEvent.click(preview.getByRole("button", { name: "Test 45% debt" }));
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("45");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("6.88%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,738M");

      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(preview.getByTestId("hero-streamed-note")).toHaveTextContent(
        /Tested 45% debt weight/i,
      );

      // Chip 2: "Too fast — explain simpler" -> switches to adaptive Concept Breakdown Map
      fireEvent.click(preview.getByRole("button", { name: "Too fast — explain simpler" }));
      expect(
        preview.getByRole("heading", {
          level: 3,
          name: "How a Coffee Shop Earns Return on Capital",
        }),
      ).toBeInTheDocument();

      // Clicking a concept node updates the live drawer; "Back to formula" returns to dense view
      const taxesNodeBtn = preview.getByRole("button", { name: /Taxes Paid/i });
      fireEvent.click(taxesNodeBtn);
      expect(taxesNodeBtn).toHaveAttribute("aria-pressed", "true");
      expect(preview.getByTestId("concept-node-drawer")).toHaveTextContent(/After-tax factor/i);

      fireEvent.click(preview.getByRole("button", { name: /Back to formula/i }));
      expect(
        preview.getByText("ROIC = EBIT(1 - t) / (BV Debt + BV Equity - Cash)"),
      ).toBeInTheDocument();

      // Chip 3: "Check my understanding" -> switches to quiz; test wrong -> Try again -> correct
      fireEvent.click(preview.getByRole("button", { name: "Check my understanding" }));
      const wrongOption = preview.getByRole("button", {
        name: /Book value of equity and book value of debt/i,
      });
      fireEvent.click(wrongOption);
      expect(preview.getByText(/Not quite\./)).toBeInTheDocument();

      fireEvent.click(preview.getByRole("button", { name: "Try again" }));
      expect(wrongOption).toHaveFocus();

      fireEvent.click(preview.getByRole("button", { name: /Market value of equity/i }));
      expect(preview.getByText(/Correct\./)).toBeInTheDocument();
      expect(preview.getByText("100% · Lesson Unlocked")).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("resizes split panes via keyboard arrows, Home, End, and Enter/Space reset within 34-66%", () => {
    const restore = stubMatchMedia(true);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );
      const splitHandle = preview.getByRole("separator", { name: "Resize preview panes" });

      expect(splitHandle).toHaveAttribute("aria-valuemin", "34");
      expect(splitHandle).toHaveAttribute("aria-valuemax", "66");
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

      fireEvent.keyDown(splitHandle, { key: "ArrowRight" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "52");

      fireEvent.keyDown(splitHandle, { key: "ArrowLeft" });
      fireEvent.keyDown(splitHandle, { key: "ArrowLeft" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "44");

      fireEvent.keyDown(splitHandle, { key: "Home" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "34");

      fireEvent.keyDown(splitHandle, { key: "End" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "66");

      fireEvent.keyDown(splitHandle, { key: "Enter" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

      fireEvent.keyDown(splitHandle, { key: "ArrowRight" });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "52");
      fireEvent.keyDown(splitHandle, { key: " " });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
    } finally {
      restore();
    }
  });

  it("renders all 6 canonical CLC-501 Corporate Life Cycle stages and updates stage detail cards", () => {
    const restore = stubMatchMedia(true);

    try {
      render(<HeroStudioPreview />);

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );
      const tablist = within(preview.getByRole("tablist", { name: "Preview lessons" }));
      fireEvent.click(tablist.getByRole("tab", { name: /Corporate Life Cycle/i }));

      expect(
        preview.getByRole("heading", { level: 3, name: "Financing & Value Levers by Stage" }),
      ).toBeInTheDocument();

      const stagesGroup = within(preview.getByRole("group", { name: "Life cycle stages" }));
      const expectedStages = [
        { label: "Start-up", equity: "Equity 95%", example: /Seed-stage AI startup/i },
        { label: "Young Growth", equity: "Equity 88%", example: /Early-stage Figma/i },
        { label: "High Growth", equity: "Equity 76%", example: /NVIDIA/i },
        { label: "Mature Growth", equity: "Equity 64%", example: /Microsoft \/ Alphabet/i },
        { label: "Mature Stable", equity: "Equity 52%", example: /Coca-Cola/i },
        { label: "Decline", equity: "Equity 68%", example: /Legacy print/i },
      ];

      expect(stagesGroup.getAllByRole("button")).toHaveLength(6);

      for (const stage of expectedStages) {
        const btn = stagesGroup.getByRole("button", { name: new RegExp(stage.label, "i") });
        fireEvent.click(btn);
        expect(btn).toHaveAttribute("aria-pressed", "true");
        expect(preview.getByText(stage.equity)).toBeInTheDocument();
        expect(preview.getByText(stage.example)).toBeInTheDocument();
      }
    } finally {
      restore();
    }
  });

  it("handles pointer drag + double-click reset on split divider, dock switching, and StrictMode unmount cleanly", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      const { container, unmount } = render(
        <StrictMode>
          <HeroStudioPreview />
        </StrictMode>,
      );

      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Dock shows active .rex-dock-progress while playing + Studio link to /learn
      const dock = within(preview.getByRole("toolbar", { name: "Quick studio preview dock" }));
      expect(container.querySelector(".rex-dock-progress")).not.toBeNull();
      expect(dock.getByRole("link", { name: "Open Diversified Studio" })).toHaveAttribute(
        "href",
        "/learn",
      );

      // Pointer drag on split divider updates only on pointerMove and resets on double-click
      const activePanel = container.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
      vi.spyOn(activePanel, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1000,
        bottom: 500,
        width: 1000,
        height: 500,
        toJSON: () => ({}),
      });
      const splitHandle = preview.getByRole("separator", { name: "Resize preview panes" });
      const releaseSpy = vi.fn();
      splitHandle.setPointerCapture = vi.fn();
      splitHandle.releasePointerCapture = releaseSpy;

      fireEvent.pointerDown(splitHandle, { pointerId: 7, clientX: 600, detail: 1 });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");

      fireEvent.pointerMove(splitHandle, { pointerId: 7, clientX: 600 });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "60");

      fireEvent.pointerUp(splitHandle, { pointerId: 7 });
      expect(releaseSpy).toHaveBeenCalledWith(7);

      fireEvent.doubleClick(splitHandle);
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

      // Dock buttons switch scenes cleanly
      fireEvent.click(dock.getByRole("button", { name: "Switch preview to Confusion-Breaker" }));
      expect(
        preview.getByText("ROIC = EBIT(1 - t) / (BV Debt + BV Equity - Cash)"),
      ).toBeInTheDocument();

      // Resume then unmount: zero leaked timers on advance
      fireEvent.click(preview.getByRole("button", { name: "Resume live tour" }));
      unmount();
      expect(() => {
        act(() => {
          vi.advanceTimersByTime(30_000);
        });
      }).not.toThrow();
    } finally {
      restore();
    }
  });

  it("pauses autopilot when IntersectionObserver reports off-screen and resumes when visible", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    let observerCallback: IntersectionObserverCallback | null = null;
    const originalIO = globalThis.IntersectionObserver;
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = "";
      readonly thresholds = [0.15];
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    globalThis.IntersectionObserver = MockIntersectionObserver;

    try {
      render(<HeroStudioPreview />);
      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Immediately scrolled off-screen before t = 900ms
      act(() => {
        observerCallback?.(
          [{ isIntersecting: false } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });

      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
      expect(preview.queryByTestId("autopilot-cursor")).not.toBeInTheDocument();

      // Scroll back into view -> choreography resumes cleanly
      act(() => {
        observerCallback?.(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });

      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("42");
    } finally {
      globalThis.IntersectionObserver = originalIO;
      restore();
    }
  });

  it("clears isStreaming and truncated autopilot note immediately on mid-stream takeover and manual wheel scroll", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      const { container } = render(<HeroStudioPreview />);
      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Advance into Scene 1 WACC streaming (stream starts at 2450ms, finishes at 2735ms)
      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByText("Streaming")).toBeInTheDocument();
      expect(preview.getByTestId("hero-streamed-note")).toBeInTheDocument();

      // Pure takeover via pointerDown on non-control chrome clears isStreaming immediately
      fireEvent.pointerDown(preview.getByText("RAG Tutor"));
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();
      expect(preview.queryByTestId("hero-streamed-note")).not.toBeInTheDocument();

      // Resume tour, enter streaming again, and verify manual wheel scroll pauses autopilot
      fireEvent.click(preview.getByRole("button", { name: "Resume live tour" }));
      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByText("Streaming")).toBeInTheDocument();

      const tutorScroller = container.querySelector<HTMLElement>(".studio-scroll")!;
      fireEvent.wheel(tutorScroller, { deltaY: -120 });

      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();
      expect(preview.queryByTestId("hero-streamed-note")).not.toBeInTheDocument();

      // Advancing timers must not re-trigger streaming or overwrite state
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();
      expect(preview.getByTestId("autopilot-status-pill")).toHaveTextContent("Your control");
    } finally {
      restore();
    }
  });

  it("resets scene state cleanly and clears streaming on mid-tour IntersectionObserver pause and resume", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    let observerCallback: IntersectionObserverCallback | null = null;
    const originalIO = globalThis.IntersectionObserver;
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = "";
      readonly thresholds = [0.15];
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    globalThis.IntersectionObserver = MockIntersectionObserver;

    try {
      render(<HeroStudioPreview />);
      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Advance mid-tour into Scene 2 Adaptive mid-stream (7550ms..7770ms)
      act(() => {
        vi.advanceTimersByTime(7600);
      });
      expect(preview.getByText("Adapted · Plain-English Analogy")).toBeInTheDocument();
      expect(preview.getByText("Streaming")).toBeInTheDocument();

      // Scrolled off-screen mid-stream -> streaming clears immediately
      act(() => {
        observerCallback?.(
          [{ isIntersecting: false } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();
      expect(preview.queryByTestId("autopilot-cursor")).not.toBeInTheDocument();

      // Scrolled back into view -> 0ms reset restores clean WACC defaults before t = 900ms
      act(() => {
        observerCallback?.(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
      act(() => {
        vi.advanceTimersByTime(10);
      });
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.91%");
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("25");
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();

      // Tour cleanly replays WACC drag to 42%
      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("42");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("7.04%");
    } finally {
      globalThis.IntersectionObserver = originalIO;
      restore();
    }
  });

  it('streams dynamic WACC and EV figures for "Test 45% debt" after editing Ke to 12%', () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      render(<HeroStudioPreview />);
      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      // Edit Cost of Equity to 12% first
      fireEvent.change(preview.getByLabelText("Cost of Equity"), { target: { value: "12" } });
      fireEvent.click(preview.getByRole("button", { name: "Test 45% debt" }));

      // Expected: 0.55 * 12 + 0.45 * 4.05 = 8.4225% -> EV = 12000 / (8.4225 - 2.5) = $2,026M
      expect(preview.getByLabelText("Debt Weight")).toHaveValue("45");
      expect(preview.getByTestId("preview-wacc-value")).toHaveTextContent("8.42%");
      expect(preview.getByTestId("preview-ev-value")).toHaveTextContent("$2,026M");

      act(() => {
        vi.advanceTimersByTime(400);
      });

      const note = preview.getByTestId("hero-streamed-note");
      expect(note).toHaveTextContent(/12\.0% equity/i);
      expect(note).toHaveTextContent(/lowers WACC to 8\.42%/i);
      expect(note).toHaveTextContent(/\$2,026M/);
      expect(note).not.toHaveTextContent("6.88%");
      expect(note).not.toHaveTextContent("$2,738M");
      expect(preview.queryByText("Streaming")).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("reports accurate economic direction in buildWaccDeltaReaction when afterTaxKd >= ke and guards sub-epsilon WACC === g", () => {
    const costlierDebtInputs = {
      ...WACC_DEFAULTS,
      ke: 5,
      kd: 10,
      taxRate: 0,
      debtWeight: 60,
    };
    const costlierComputed = computeHeroWacc(costlierDebtInputs);
    const raisedReaction = buildWaccDeltaReaction(
      costlierDebtInputs,
      costlierComputed,
      "debtWeight",
    );

    expect(costlierComputed.waccDisplay).toBe("8.00");
    expect(raisedReaction).toMatch(/raised WACC to 8\.00%/i);
    expect(raisedReaction).toMatch(/trimming implied value/i);
    expect(raisedReaction).not.toMatch(/lowered WACC/i);

    const lowerDebtInputs = { ...costlierDebtInputs, debtWeight: 10 };
    const lowerDebtComputed = computeHeroWacc(lowerDebtInputs);
    const loweredReaction = buildWaccDeltaReaction(
      lowerDebtInputs,
      lowerDebtComputed,
      "debtWeight",
    );
    expect(loweredReaction).toMatch(/lowered WACC to 5\.50%/i);
    expect(loweredReaction).toMatch(/lifting implied value/i);

    // Neutral when after-tax Kd equals Ke (8 * (1 - 0.25) = 6.00 === Ke 6.0)
    const neutralInputs = { ...WACC_DEFAULTS, ke: 6, kd: 8, taxRate: 25, debtWeight: 50 };
    const neutralComputed = computeHeroWacc(neutralInputs);
    const neutralReaction = buildWaccDeltaReaction(neutralInputs, neutralComputed, "debtWeight");
    expect(neutralReaction).toMatch(/leaving WACC unchanged at 6\.00%/i);

    // Sub-epsilon WACC === g must consistently floor spread and return undefined EV
    const subEpsilon = computeHeroWacc({
      ke: 2.5 + 1e-15,
      kd: 2.5,
      debtWeight: 0,
      taxRate: 0,
      fcff: 120,
      g: 2.5,
    });
    expect(subEpsilon.isUndefined).toBe(true);
    expect(subEpsilon.impliedEv).toBeNull();
    expect(subEpsilon.spreadDisplay).toBe("0.00% (floor)");
    expect(subEpsilon.impliedEvDisplay).toBe("Undefined (WACC <= g)");
  });

  it("skips phantom split-divider choreography on <1024px viewports and flips right-pane cursor captions left", () => {
    vi.useFakeTimers();
    const restore = stubMatchMedia(false);

    try {
      const { container } = render(<HeroStudioPreview />);
      const preview = within(
        screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
      );

      const glassWindow = container.querySelector<HTMLElement>(".rex-glass-window")!;
      const splitHandle = preview.getByRole("separator", { name: "Resize preview panes" });
      const debtSlider = preview.getByLabelText("Debt Weight");

      // Simulate a <1024px tablet viewport where window has width 768px but split divider is hidden (0x0)
      vi.spyOn(glassWindow, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 768,
        bottom: 900,
        width: 768,
        height: 900,
        toJSON: () => ({}),
      });
      vi.spyOn(splitHandle, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        toJSON: () => ({}),
      });
      vi.spyOn(debtSlider, "getBoundingClientRect").mockReturnValue({
        x: 520,
        y: 380,
        top: 380,
        left: 520,
        right: 720,
        bottom: 400,
        width: 200,
        height: 20,
        toJSON: () => ({}),
      });

      // Right-pane target x > 0.6 * 768 -> caption flips left
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      const caption = preview.getByTestId("autopilot-cursor-caption");
      expect(caption).toHaveAttribute("data-flipped", "true");
      expect(caption.className).toContain("-translate-x-full");

      // Advance past divider nudge window (3250..4850ms) -> splitHandle must stay at 48
      act(() => {
        vi.advanceTimersByTime(2900); // t = 3900ms
      });
      expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
    } finally {
      restore();
    }
  });
});
