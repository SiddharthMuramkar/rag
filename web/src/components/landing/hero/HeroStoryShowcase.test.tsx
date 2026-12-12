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
  it("renders all 4 plain-English chapters, circular orbital playback button with SVG ring, and quiet Lesson 1 link", () => {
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

    // Circular 34px orbital playback control: no visible Play/Pause text, SVG progress ring present
    const playbackBtn = screen.getByRole("button", { name: "Pause automatic story preview" });
    expect(playbackBtn).toHaveAttribute("data-playback-control", "true");
    expect(playbackBtn).toHaveAttribute("aria-pressed", "false");
    expect(playbackBtn.className).toContain("h-[34px]");
    expect(playbackBtn.className).toContain("w-[34px]");
    expect(playbackBtn.textContent?.trim()).toBe("");

    const ring = playbackBtn.querySelector('[data-progress-ring="true"]');
    expect(ring).toBeInTheDocument();
    expect(ring).toHaveAttribute("stroke-dasharray");
    expect(ring).toHaveAttribute("stroke-dashoffset");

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

  it("resumes and advances chapters after pausing and clicking Play without blurring the playback orb", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);

    try {
      render(<HeroStoryShowcase />);

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      const playbackBtn = screen.getByRole("button", { name: "Pause automatic story preview" });

      // Simulate real browser click: focus lands and stays on the playback button
      playbackBtn.focus();
      expect(playbackBtn).toHaveFocus();
      fireEvent.click(playbackBtn);
      expect(playbackBtn).toHaveAttribute("aria-pressed", "true");
      expect(playbackBtn).toHaveAttribute("aria-label", "Play automatic story preview");
      expect(playbackBtn).toHaveFocus();

      // Click again to resume WITHOUT blurring the button (focus-within trap regression)
      fireEvent.click(playbackBtn);
      expect(playbackBtn).toHaveAttribute("aria-pressed", "false");
      expect(playbackBtn).toHaveAttribute("aria-label", "Pause automatic story preview");
      expect(playbackBtn).toHaveFocus();

      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });

  it("does not block resume when pointer remains hovered over the circular playback button", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);

    try {
      render(<HeroStoryShowcase />);

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      const playbackBtn = screen.getByRole("button", { name: "Pause automatic story preview" });

      fireEvent.pointerEnter(playbackBtn, { pointerType: "mouse" });
      fireEvent.mouseEnter(playbackBtn);
      playbackBtn.focus();

      // Pause then immediately resume while hovered over the orb
      fireEvent.click(playbackBtn);
      expect(playbackBtn).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(playbackBtn);
      expect(playbackBtn).toHaveAttribute("aria-pressed", "false");

      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });

  it("pauses auto-scroll when keyboard-focusing a chapter tab and resumes on playback-control focus or outside blur", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);

    try {
      const { container } = render(
        <>
          <HeroStoryShowcase />
          <button type="button">Outside showcase</button>
        </>,
      );

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      const playbackBtn = container.querySelector<HTMLButtonElement>(
        '[data-playback-control="true"]',
      )!;
      const outsideBtn = screen.getByRole("button", { name: "Outside showcase" });

      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Keyboard-focusing a chapter tab pauses auto-scroll
      act(() => {
        tabs[0]!.focus();
      });
      expect(tabs[0]).toHaveFocus();
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Moving focus to [data-playback-control="true"] resumes auto-scroll and advances to Chapter 2
      act(() => {
        playbackBtn.focus();
      });
      expect(playbackBtn).toHaveFocus();
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Re-focusing the active tab pauses again; blurring outside the showcase resumes to Chapter 3
      act(() => {
        tabs[1]!.focus();
      });
      expect(tabs[1]).toHaveFocus();
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      act(() => {
        outsideBtn.focus();
      });
      expect(outsideBtn).toHaveFocus();
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });

  it("pauses on mouse stage hover, resumes on leave, ignores touch pointerEnter, and pauses off-screen", () => {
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
      const stage = container.querySelector<HTMLElement>('[data-showcase-stage="true"]')!;
      expect(stage).toBeInTheDocument();
      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );

      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Advance one full chapter interval (6500ms) -> moves to Chapter 2
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Mouse pointer entering the stage pauses progression
      fireEvent.pointerEnter(stage, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Mouse pointer leaving the stage resumes progression -> moves to Chapter 3
      fireEvent.pointerLeave(stage, { pointerType: "mouse" });
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");

      // Touch pointer entering the stage must NOT stick-pause -> still advances to Chapter 4
      fireEvent.pointerEnter(stage, { pointerType: "touch" });
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[3]).toHaveAttribute("aria-selected", "true");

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
      expect(tabs[3]).toHaveAttribute("aria-selected", "true");
    } finally {
      globalThis.IntersectionObserver = originalIO;
      restoreMM();
    }
  });

  it("pauses on tab click, slider interaction, exam choice, or stage click, and resumes via the circular orb", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(false);

    try {
      const { container } = render(<HeroStoryShowcase />);
      const stage = container.querySelector<HTMLElement>('[data-showcase-stage="true"]')!;
      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      const getOrb = () =>
        container.querySelector<HTMLButtonElement>('[data-playback-control="true"]')!;

      // 1. Clicking inside the stage pauses auto-scroll; orb resumes & advances
      fireEvent.click(stage);
      expect(getOrb()).toHaveAttribute("aria-pressed", "true");
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      fireEvent.click(getOrb());
      expect(getOrb()).toHaveAttribute("aria-pressed", "false");
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // 2. Clicking a chapter tab pauses auto-scroll; orb resumes
      fireEvent.click(tabs[1]!);
      expect(getOrb()).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(getOrb());
      expect(getOrb()).toHaveAttribute("aria-pressed", "false");

      // 3. Interacting with Chapter 2 slider pauses auto-scroll; orb resumes & advances to Chapter 3
      const rateSlider = screen.getByLabelText("Annual return");
      fireEvent.change(rateSlider, { target: { value: "10" } });
      expect(getOrb()).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(getOrb());
      expect(getOrb()).toHaveAttribute("aria-pressed", "false");
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[2]).toHaveAttribute("aria-selected", "true");

      // 4. Interacting with Chapter 4 exam choice pauses auto-scroll; orb resumes & wraps to Chapter 1
      fireEvent.click(tabs[3]!);
      fireEvent.click(getOrb());
      expect(getOrb()).toHaveAttribute("aria-pressed", "false");

      const rightBtn = screen.getByRole("button", {
        name: /The Income Statement records the \$50,000 sale, while Cash waits until January\./i,
      });
      fireEvent.click(rightBtn);
      expect(getOrb()).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(getOrb());
      expect(getOrb()).toHaveAttribute("aria-pressed", "false");
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });

  it("starts paused under prefers-reduced-motion: reduce and lets the user opt in via the circular orb", () => {
    vi.useFakeTimers();
    const restoreMM = mockMatchMedia(true);

    try {
      render(<HeroStoryShowcase />);

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      const playbackBtn = screen.getByRole("button", { name: "Play automatic story preview" });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      expect(playbackBtn).toHaveAttribute("aria-pressed", "true");

      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Explicit user opt-in via the circular orb starts playback and advances chapters
      playbackBtn.focus();
      fireEvent.click(playbackBtn);
      expect(playbackBtn).toHaveAttribute("aria-pressed", "false");
      expect(playbackBtn).toHaveAttribute("aria-label", "Pause automatic story preview");

      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });

  it("renders orbital SVG progress ring and supports roving tabIndex with Arrow, Home, and End keys", () => {
    const restoreMM = mockMatchMedia(false);

    try {
      const { container } = render(<HeroStoryShowcase />);
      const ring = container.querySelector('[data-progress-ring="true"]');
      expect(ring).toBeInTheDocument();
      expect(Number(ring?.getAttribute("stroke-dasharray"))).toBeGreaterThan(0);
      expect(ring?.getAttribute("stroke-dashoffset")).not.toBeNull();

      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );
      expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);

      // ArrowRight moves focus & roving tabIndex to Chapter 2
      tabs[0]!.focus();
      fireEvent.keyDown(tabs[0]!, { key: "ArrowRight" });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
      expect(tabs[1]).toHaveFocus();
      expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "0", "-1", "-1"]);

      // ArrowLeft returns focus & roving tabIndex to Chapter 1
      fireEvent.keyDown(tabs[1]!, { key: "ArrowLeft" });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      expect(tabs[0]).toHaveFocus();
      expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);

      // End jumps to Chapter 4
      fireEvent.keyDown(tabs[0]!, { key: "End" });
      expect(tabs[3]).toHaveAttribute("aria-selected", "true");
      expect(tabs[3]).toHaveFocus();
      expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["-1", "-1", "-1", "0"]);

      // Home jumps back to Chapter 1
      fireEvent.keyDown(tabs[3]!, { key: "Home" });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      expect(tabs[0]).toHaveFocus();
      expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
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

  it("supports horizontal touch swipe between chapters while ignoring edge swipes and slider drags", () => {
    const restoreMM = mockMatchMedia(false);
    try {
      const { container } = render(<HeroStoryShowcase />);
      const stage = container.querySelector<HTMLElement>('[data-showcase-stage="true"]')!;
      const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
        "tab",
      );

      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Edge swipe starting at clientX < 24 is ignored (preserves Safari back swipe)
      fireEvent.pointerDown(stage, { pointerType: "touch", pointerId: 1, clientX: 12, clientY: 100 });
      fireEvent.pointerUp(stage, { pointerType: "touch", pointerId: 1, clientX: 140, clientY: 100 });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Swipe left advances to Chapter 2
      fireEvent.pointerDown(stage, { pointerType: "touch", pointerId: 2, clientX: 260, clientY: 120 });
      fireEvent.pointerUp(stage, { pointerType: "touch", pointerId: 2, clientX: 140, clientY: 128 });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Touch drag starting on range slider does not swipe chapter
      const rateSlider = screen.getByLabelText("Annual return");
      fireEvent.pointerDown(rateSlider, { pointerType: "touch", pointerId: 3, clientX: 220, clientY: 120 });
      fireEvent.pointerUp(rateSlider, { pointerType: "touch", pointerId: 3, clientX: 100, clientY: 120 });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");

      // Swipe right returns to Chapter 1
      fireEvent.pointerDown(stage, { pointerType: "touch", pointerId: 4, clientX: 120, clientY: 120 });
      fireEvent.pointerUp(stage, { pointerType: "touch", pointerId: 4, clientX: 240, clientY: 125 });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    } finally {
      restoreMM();
    }
  });
});
