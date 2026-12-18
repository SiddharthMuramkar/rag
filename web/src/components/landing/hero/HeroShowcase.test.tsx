import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { CHAPTER_COPY, SHOWCASE } from "@/copy/landing";
import { HERO_CHAPTER_MS } from "./useHeroAutoScroll";
import { HeroShowcase } from "./HeroShowcase";

type ObserverCallback = (entries: Array<Pick<IntersectionObserverEntry, "isIntersecting" | "intersectionRatio">>) => void;

let observerCallback: ObserverCallback | null = null;
let reducedMotion = false;

class FakeIntersectionObserver {
  constructor(callback: ObserverCallback) {
    observerCallback = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function installMatchMedia() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function activeIndex(): number {
  const active = screen
    .getByTestId("hero-showcase")
    .querySelector<HTMLElement>('[data-chapter-index][data-active="true"]');
  if (!active) throw new Error("No active chapter");
  return Number(active.dataset.chapterIndex);
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const scrollTo = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion = false;
  observerCallback = null;
  installMatchMedia();
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("HeroShowcase", () => {
  it("renders four chapters, one play/pause button and no jargon", () => {
    const { container } = render(<HeroShowcase />);
    const frame = screen.getByTestId("hero-showcase");
    expect(frame).toHaveClass("lg-glass");
    expect(frame.querySelectorAll("[data-chapter-index]")).toHaveLength(4);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(CHAPTER_COPY.map((c) => c.label));
    expect(screen.getAllByRole("button", { name: SHOWCASE.pauseLabel })).toHaveLength(1);
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    assertNoJargon(container);
  });

  it("advances on its own about every six seconds and wraps around", () => {
    render(<HeroShowcase />);
    expect(activeIndex()).toBe(0);
    advance(HERO_CHAPTER_MS - 1);
    expect(activeIndex()).toBe(0);
    advance(1);
    expect(activeIndex()).toBe(1);
    advance(HERO_CHAPTER_MS);
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(3);
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("pauses while the stage is hovered and resumes when the pointer leaves", () => {
    render(<HeroShowcase />);
    const stage = screen.getByTestId("hero-showcase-stage");
    fireEvent.mouseEnter(stage);
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
    fireEvent.mouseLeave(stage);
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(1);
  });

  it("pauses while focus is inside the showcase", () => {
    render(<HeroShowcase />);
    const firstTab = screen.getAllByRole("tab")[0];
    act(() => firstTab.focus());
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
    act(() => firstTab.blur());
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(1);
  });

  it("stops after a touch or click on the stage", () => {
    render(<HeroShowcase />);
    fireEvent.pointerDown(screen.getByTestId("hero-showcase-stage"));
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
    expect(screen.getByRole("button", { name: SHOWCASE.pauseLabel })).toHaveAttribute("aria-pressed", "true");
  });

  it("pauses while it is off-screen", () => {
    render(<HeroShowcase />);
    expect(observerCallback).not.toBeNull();
    act(() => observerCallback?.([{ isIntersecting: false, intersectionRatio: 0 }]));
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
    act(() => observerCallback?.([{ isIntersecting: true, intersectionRatio: 0.6 }]));
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(1);
  });

  it("stays on chapter one with reduced motion until the learner presses play", () => {
    reducedMotion = true;
    installMatchMedia();
    render(<HeroShowcase />);
    const toggle = screen.getByRole("button", { name: SHOWCASE.pauseLabel });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    advance(HERO_CHAPTER_MS * 5);
    expect(activeIndex()).toBe(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(1);
  });

  it("toggles playback with the pause button", () => {
    render(<HeroShowcase />);
    const toggle = screen.getByRole("button", { name: SHOWCASE.pauseLabel });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    advance(HERO_CHAPTER_MS);
    expect(activeIndex()).toBe(1);
  });

  it("jumps to a chapter when its tab is chosen, and arrow keys move between tabs", () => {
    render(<HeroShowcase />);
    const tabs = screen.getAllByRole("tab");
    fireEvent.click(tabs[2]);
    expect(activeIndex()).toBe(2);
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tabs[2], { key: "ArrowRight" });
    expect(activeIndex()).toBe(3);
    fireEvent.keyDown(screen.getAllByRole("tab")[3], { key: "Home" });
    expect(activeIndex()).toBe(0);
    advance(HERO_CHAPTER_MS * 2);
    expect(activeIndex()).toBe(0);
  });

  it("shows a real, movable picture in the 'See it move' chapter", () => {
    render(<HeroShowcase />);
    const panel = screen.getByTestId("hero-showcase").querySelector('[data-chapter-index="1"]');
    expect(panel?.querySelector("[data-course-content]")).not.toBeNull();
    expect(panel?.querySelector('input[type="range"], [role="slider"]')).not.toBeNull();
  });
});
