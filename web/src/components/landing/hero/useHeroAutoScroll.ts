"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type RefObject,
} from "react";

const DEFAULT_INTERVAL_MS = 6500;
const TICK_MS = 100;

export interface UseHeroAutoScrollOptions {
  chapterCount: number;
  intervalMs?: number;
  containerRef: RefObject<HTMLElement | null>;
}

export interface UseHeroAutoScrollResult {
  activeIndex: number;
  progress: number;
  isPaused: boolean;
  isAutoPlaying: boolean;
  prefersReducedMotion: boolean;
  selectChapter: (index: number) => void;
  pauseByInteraction: () => void;
  togglePlayback: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocusCapture: () => void;
  onBlurCapture: (event: FocusEvent<HTMLElement>) => void;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener?.("change", onStoreChange);
  return () => mq.removeEventListener?.("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getServerReducedMotionSnapshot(): boolean {
  return false;
}

/**
 * Calm chapter auto-advance controller for the hero story showcase.
 * Pauses cleanly on hover, keyboard focus, manual selection, interactive control use,
 * off-screen scroll (IntersectionObserver), or prefers-reduced-motion. Never touches window scroll.
 */
export function useHeroAutoScroll({
  chapterCount,
  intervalMs = DEFAULT_INTERVAL_MS,
  containerRef,
}: UseHeroAutoScrollOptions): UseHeroAutoScrollResult {
  const [activeIndex, setActiveIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusedWithin, setIsFocusedWithin] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getServerReducedMotionSnapshot,
  );

  const elapsedRef = useRef(0);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting && entry.intersectionRatio >= 0.25);
        }
      },
      { threshold: [0, 0.25, 0.5] },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef]);

  const isAutoPlaying =
    chapterCount > 1 &&
    !isManuallyPaused &&
    !isHovered &&
    !isFocusedWithin &&
    isInView &&
    !prefersReducedMotion;

  useEffect(() => {
    if (!isAutoPlaying) return;

    const timer = window.setInterval(() => {
      const nextElapsed = elapsedRef.current + TICK_MS;
      if (nextElapsed >= intervalMs) {
        elapsedRef.current = 0;
        setElapsedMs(0);
        setActiveIndex((prev) => (prev + 1) % chapterCount);
      } else {
        elapsedRef.current = nextElapsed;
        setElapsedMs(nextElapsed);
      }
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [isAutoPlaying, intervalMs, chapterCount]);

  const selectChapter = useCallback(
    (index: number) => {
      const bounded = ((index % chapterCount) + chapterCount) % chapterCount;
      elapsedRef.current = 0;
      setElapsedMs(0);
      setActiveIndex(bounded);
      setIsManuallyPaused(true);
    },
    [chapterCount],
  );

  const pauseByInteraction = useCallback(() => {
    setIsManuallyPaused(true);
  }, []);

  const togglePlayback = useCallback(() => {
    setIsManuallyPaused((prev) => !prev);
  }, []);

  const onMouseEnter = useCallback(() => setIsHovered(true), []);
  const onMouseLeave = useCallback(() => setIsHovered(false), []);
  const onFocusCapture = useCallback(() => setIsFocusedWithin(true), []);
  const onBlurCapture = useCallback((event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocusedWithin(false);
    }
  }, []);

  return {
    activeIndex,
    progress: prefersReducedMotion ? 0 : Math.min(1, elapsedMs / intervalMs),
    isPaused: isManuallyPaused || prefersReducedMotion,
    isAutoPlaying,
    prefersReducedMotion,
    selectChapter,
    pauseByInteraction,
    togglePlayback,
    onMouseEnter,
    onMouseLeave,
    onFocusCapture,
    onBlurCapture,
  };
}
