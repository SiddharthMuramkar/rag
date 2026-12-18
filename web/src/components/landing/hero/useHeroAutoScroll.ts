"use client";

// Auto-advance state for the landing showcase (ported from aed6411's useHeroAutoScroll,
// without the progress ring and the cursor demo). It only changes which chapter is
// active; the showcase moves its own track with a CSS transform and never scrolls the
// window. Auto-play stops while the stage is hovered, focused or touched, while the
// showcase is off-screen, and (until the learner presses play) under reduced motion.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type RefObject,
} from "react";

export const HERO_CHAPTER_MS = 6000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const IN_VIEW_RATIO = 0.25;

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function readReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** Server render assumes reduced motion, so nothing moves before the client knows. */
function readReducedMotionOnServer(): boolean {
  return true;
}

function useInView(targetRef: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const target = targetRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry) setInView(entry.isIntersecting && entry.intersectionRatio >= IN_VIEW_RATIO);
      },
      { threshold: [0, IN_VIEW_RATIO, 0.5] },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetRef]);
  return inView;
}

export interface HeroAutoScrollOptions {
  chapterCount: number;
  intervalMs?: number;
}

/** Hover and touch on the moving stage pause the tour. */
export interface HeroStageHandlers {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onPointerDown: () => void;
}

/** Keyboard focus anywhere in the showcase pauses it, except on the play/pause button. */
export interface HeroFocusHandlers {
  onFocusCapture: (event: FocusEvent<HTMLElement>) => void;
  onBlurCapture: (event: FocusEvent<HTMLElement>) => void;
}

const PLAYBACK_CONTROL_SELECTOR = "[data-playback-control]";

function isPlaybackControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(PLAYBACK_CONTROL_SELECTOR) !== null;
}

export interface HeroAutoScroll {
  /** Attach to the showcase frame; used to pause while it is off-screen. */
  frameRef: RefObject<HTMLDivElement | null>;
  activeIndex: number;
  /** True when the learner (or reduced motion) has paused the tour. Drives aria-pressed. */
  isPaused: boolean;
  /** True only while the tour is actually advancing on its own. */
  isAutoPlaying: boolean;
  selectChapter: (index: number) => void;
  togglePlayback: () => void;
  stageHandlers: HeroStageHandlers;
  focusHandlers: HeroFocusHandlers;
}

export function useHeroAutoScroll({
  chapterCount,
  intervalMs = HERO_CHAPTER_MS,
}: HeroAutoScrollOptions): HeroAutoScroll {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isManuallyPaused, setManuallyPaused] = useState(false);
  const [hasOptedIn, setOptedIn] = useState(false);
  const [isHovered, setHovered] = useState(false);
  const [isFocusedWithin, setFocusedWithin] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    readReducedMotion,
    readReducedMotionOnServer,
  );
  const isInView = useInView(frameRef);

  const isPaused = isManuallyPaused || (prefersReducedMotion && !hasOptedIn);
  const isAutoPlaying =
    !isPaused && !isHovered && !isFocusedWithin && isInView && chapterCount > 1;

  useEffect(() => {
    if (!isAutoPlaying) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((index) => (index + 1) % chapterCount);
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [isAutoPlaying, activeIndex, chapterCount, intervalMs]);

  const selectChapter = useCallback(
    (index: number) => {
      setActiveIndex(((index % chapterCount) + chapterCount) % chapterCount);
      setManuallyPaused(true);
    },
    [chapterCount],
  );

  const togglePlayback = useCallback(() => {
    if (isPaused) {
      setManuallyPaused(false);
      setOptedIn(true);
    } else {
      setManuallyPaused(true);
    }
  }, [isPaused]);

  const stageHandlers: HeroStageHandlers = {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    onPointerDown: () => setManuallyPaused(true),
  };

  const focusHandlers: HeroFocusHandlers = {
    onFocusCapture: (event) => setFocusedWithin(!isPlaybackControl(event.target)),
    onBlurCapture: (event) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
        setFocusedWithin(false);
      }
    },
  };

  return {
    frameRef,
    activeIndex,
    isPaused,
    isAutoPlaying,
    selectChapter,
    togglePlayback,
    stageHandlers,
    focusHandlers,
  };
}
