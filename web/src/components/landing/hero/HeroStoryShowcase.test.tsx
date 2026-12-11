import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroStoryShowcase } from "./HeroStoryShowcase";
import { computeCompoundSeries, formatWholeUsd, HERO_CHAPTERS } from "./heroStoryData";

const BANNED_JARGON = [
  /\bWACC\b/,
  /\bFCFF\b/,
  /RAG TUTOR/i,
  /\bA2UI\b/,
  /Split 48%/i,
  /Confusion-Breaker/i,
  /Pydantic AI/i,
  /ACC-101|VAL-301|CLC-501/,
];

function mockMatchMedia(reducedMotion: boolean) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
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

describe("HeroStoryShowcase", () => {
  it("renders all 4 plain-English chapters with zero engineering jargon and a quiet Lesson 1 link", () => {
    const { container } = render(<HeroStoryShowcase />);

    const showcase = container.firstElementChild as HTMLElement;
    expect(showcase).toHaveAttribute("aria-label", "Interactive learning story preview");
    expect(showcase.className).toContain("lg-glass");

    const tablist = screen.getByRole("tablist", { name: "Preview chapters" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(tabs.map((tab) => tab.textContent)).toEqual(
      HERO_CHAPTERS.map((chapter) => chapter.shortLabel),
    );
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");

    expect(
      screen.getByText(/Why can a profitable business still run out of cash\?/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Chapter 1 of 4 · Accounting · Everyday Intuition")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Try Lesson 1 free/i })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );

    const text = container.textContent ?? "";
    for (const pattern of BANNED_JARGON) {
      expect(text).not.toMatch(pattern);
    }
  });

  it("switches chapters via click and keyboard arrows and pauses automatic progression", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);

    try {
      render(<HeroStoryShowcase />);

      const tablist = screen.getByRole("tablist", { name: "Preview chapters" });
      const tabs = within(tablist).getAllByRole("tab");

      // Initially playing -> Pause button visible
      expect(
        screen.getByRole("button", { name: "Pause automatic story preview" }),
      ).toHaveAttribute("aria-pressed", "false");

      // Click chapter 2 -> switches immediately and pauses auto-scroll
      fireEvent.click(tabs[1]!);
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
      expect(tabs[0]).toHaveAttribute("aria-selected", "false");
      expect(
        screen.getByRole("button", { name: "Play automatic story preview" }),
      ).toHaveAttribute("aria-pressed", "true");

      // Advancing time while paused does not change active chapter
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Keyboard ArrowRight / ArrowLeft moves focus and active tab
      tabs[1]!.focus();
      fireEvent.keyDown(tabs[1]!, { key: "ArrowRight" });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");
      expect(tabs[2]).toHaveFocus();

      fireEvent.keyDown(tabs[2]!, { key: "ArrowLeft" });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
      expect(tabs[1]).toHaveFocus();
    } finally {
      restoreMM();
    }
  });

  it("updates Compound Growth output values live when dragging sliders and pauses auto-scroll", () => {
    const restoreMM = mockMatchMedia(false);
    try {
      render(<HeroStoryShowcase />);

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      fireEvent.click(tabs[1]!);
      // Resume playback first so we prove slider interaction pauses it
      fireEvent.click(screen.getByRole("button", { name: "Play automatic story preview" }));
      expect(
        screen.getByRole("button", { name: "Pause automatic story preview" }),
      ).toHaveAttribute("aria-pressed", "false");

      const defaultSummary = computeCompoundSeries(8, 20, 10_000);
      expect(screen.getAllByText(formatWholeUsd(defaultSummary.endValue)).length).toBeGreaterThan(
        0,
      );

      const rateSlider = screen.getByLabelText("Annual return");
      const yearsSlider = screen.getByLabelText("Years invested");

      fireEvent.change(rateSlider, { target: { value: "12" } });
      fireEvent.change(yearsSlider, { target: { value: "30" } });

      const updatedSummary = computeCompoundSeries(12, 30, 10_000);
      expect(screen.getAllByText(formatWholeUsd(updatedSummary.endValue)).length).toBeGreaterThan(
        0,
      );
      expect(screen.getByText(`${updatedSummary.multiple.toFixed(1)}×`)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Play automatic story preview" }),
      ).toHaveAttribute("aria-pressed", "true");
    } finally {
      restoreMM();
    }
  });

  it("grades Exam Check choices immediately and displays rationale and completion state", () => {
    render(<HeroStoryShowcase />);

    const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
      "tab",
    );
    fireEvent.click(tabs[3]!);

    expect(
      screen.getByText(/Select one of the choices above to check your intuition right now\./i),
    ).toBeInTheDocument();

    // Wrong choice
    const wrongBtn = screen.getByRole("button", {
      name: /Only the Cash Flow Statement increases by \$50,000\./i,
    });
    fireEvent.click(wrongBtn);
    expect(wrongBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/no cash has arrived in the bank yet in December/i)).toBeInTheDocument();
    expect(screen.queryByText(/Lesson complete — Next lesson unlocked/i)).not.toBeInTheDocument();

    // Correct choice
    const rightBtn = screen.getByRole("button", {
      name: /The Income Statement records the \$50,000 sale, while Cash waits until January\./i,
    });
    fireEvent.click(rightBtn);
    expect(rightBtn).toHaveAttribute("aria-pressed", "true");
    expect(wrongBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(/Accrual accounting records revenue when the cakes are delivered/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Lesson complete — Next lesson unlocked")).toBeInTheDocument();
  });

  it("auto-advances chapters smoothly on cadence and pauses when hovered or off-screen", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);
    let ioCallback: IntersectionObserverCallback | null = null;
    const originalIO = globalThis.IntersectionObserver;

    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.IntersectionObserver =
      MockIntersectionObserver as unknown as typeof IntersectionObserver;

    try {
      const { container } = render(<HeroStoryShowcase />);
      const showcase = container.firstElementChild as HTMLElement;
      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );

      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Advance one full chapter interval (6500ms) -> moves to chapter 2
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Hover pauses progression
      fireEvent.mouseEnter(showcase);
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Leaving hover resumes progression
      fireEvent.mouseLeave(showcase);
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");

      // Off-screen IntersectionObserver pauses progression
      act(() => {
        ioCallback?.(
          [{ isIntersecting: false, intersectionRatio: 0 } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    } finally {
      globalThis.IntersectionObserver = originalIO;
      restoreMM();
    }
  });

  it("disables auto-advancing cleanly when prefers-reduced-motion: reduce is active", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(true);

    try {
      render(<HeroStoryShowcase />);

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      expect(
        screen.getByRole("button", { name: "Play automatic story preview" }),
      ).toHaveAttribute("aria-pressed", "true");

      act(() => {
        vi.advanceTimersByTime(20_000);
      });

      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });
});
