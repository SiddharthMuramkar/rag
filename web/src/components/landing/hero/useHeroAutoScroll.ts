"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type PointerEvent,
  type RefObject,
} from "react";

const DEFAULT_INTERVAL_MS = 6500;
const PLAYBACK_CONTROL_SELECTOR = '[data-playback-control="true"]';
const INTERACTIVE_FOCUS_SELECTOR =
  'a[href], button, input, select, textarea, [role="tab"], [tabindex]:not([tabindex="-1"])';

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
  onStagePointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onStagePointerLeave: (event: PointerEvent<HTMLElement>) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocusCapture: (event: FocusEvent<HTMLElement>) => void;
  onBlurCapture: (event: FocusEvent<HTMLElement>) => void;
}

function getNow(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function asElement(target: EventTarget | null): Element | null {
  if (target && typeof (target as Element).closest === "function") {
    return target as Element;
  }
  return null;
}

function isFocusVisibleSafe(element: Element): boolean {
  if (typeof element.matches !== "function") {
    return false;
  }
  try {
    return element.matches(":focus-visible");
  } catch {
    return false;
  }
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
 * Pauses cleanly on mouse stage hover, non-playback keyboard focus, manual selection,
 * interactive control use, off-screen scroll (IntersectionObserver), or prefers-reduced-motion
 * (until the user explicitly opts in via Play). Never touches window scroll.
 */
export function useHeroAutoScroll({
  chapterCount,
  intervalMs = DEFAULT_INTERVAL_MS,
  containerRef,
}: UseHeroAutoScrollOptions): UseHeroAutoScrollResult {
  const [activeIndex, setActiveIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [hasUserOptedIn, setHasUserOptedIn] = useState(false);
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
        const entry = entries[entries.length - 1];
        if (entry) {
          setIsInView(entry.isIntersecting && entry.intersectionRatio >= 0.25);
        }
      },
      { threshold: [0, 0.25, 0.5] },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef]);

  const isEffectivelyPaused =
    isManuallyPaused || (prefersReducedMotion && !hasUserOptedIn);

  const isAutoPlaying =
    !isEffectivelyPaused &&
    !isHovered &&
    !isFocusedWithin &&
    isInView &&
    chapterCount > 1;

  useEffect(() => {
    if (!isAutoPlaying || intervalMs <= 0) return;

    let rafId: number | null = null;
    let boundaryId: number | null = null;
    let lastTick = getNow();
    let active = true;

    function clearBoundary() {
      if (boundaryId !== null) {
        window.clearTimeout(boundaryId);
        boundaryId = null;
      }
    }

    function scheduleBoundary(delayMs: number) {
      clearBoundary();
      boundaryId = window.setTimeout(() => {
        boundaryId = null;
        if (!active) return;
        advanceOrUpdate();
      }, delayMs);
    }

    function advanceOrUpdate() {
      const now = getNow();
      const delta = Math.min(Math.max(0, now - lastTick), intervalMs);
      lastTick = now;

      const nextElapsed = elapsedRef.current + delta;
      if (nextElapsed >= intervalMs) {
        elapsedRef.current = 0;
        setElapsedMs(0);
        setActiveIndex((prev) => (prev + 1) % chapterCount);
        scheduleBoundary(intervalMs);
      } else {
        elapsedRef.current = nextElapsed;
        setElapsedMs(nextElapsed);
        if (boundaryId === null) {
          scheduleBoundary(Math.max(1, Math.ceil(intervalMs - nextElapsed)));
        }
      }
    }

    function step() {
      if (!active) return;
      advanceOrUpdate();
      if (active && typeof window.requestAnimationFrame === "function") {
        rafId = window.requestAnimationFrame(step);
      }
    }

    scheduleBoundary(Math.max(1, Math.ceil(intervalMs - elapsedRef.current)));
    if (typeof window.requestAnimationFrame === "function") {
      rafId = window.requestAnimationFrame(step);
    }

    return () => {
      active = false;
      clearBoundary();
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isAutoPlaying, intervalMs, chapterCount]);

  const selectChapter = useCallback(
    (index: number) => {
      if (chapterCount <= 0) return;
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
    if (isEffectivelyPaused) {
      setIsManuallyPaused(false);
      setHasUserOptedIn(true);
      setIsHovered(false);
      setIsFocusedWithin(false);
    } else {
      setIsManuallyPaused(true);
    }
  }, [isEffectivelyPaused]);

  const onStagePointerEnter = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType && event.pointerType !== "mouse") {
      return;
    }
    setIsHovered(true);
  }, []);

  const onStagePointerLeave = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType && event.pointerType !== "mouse") {
      return;
    }
    setIsHovered(false);
  }, []);

  const onMouseEnter = useCallback(() => setIsHovered(true), []);
  const onMouseLeave = useCallback(() => setIsHovered(false), []);

  const onFocusCapture = useCallback((event: FocusEvent<HTMLElement>) => {
    const target = asElement(event.target);
    if (!target) return;
    if (target.closest(PLAYBACK_CONTROL_SELECTOR)) {
      setIsFocusedWithin(false);
      return;
    }
    if (isFocusVisibleSafe(target) || Boolean(target.closest(INTERACTIVE_FOCUS_SELECTOR))) {
      setIsFocusedWithin(true);
    }
  }, []);

  const onBlurCapture = useCallback((event: FocusEvent<HTMLElement>) => {
    const relatedNode = event.relatedTarget as Node | null;
    const relatedElement = asElement(event.relatedTarget);
    if (
      !event.currentTarget.contains(relatedNode) ||
      Boolean(relatedElement?.closest(PLAYBACK_CONTROL_SELECTOR))
    ) {
      setIsFocusedWithin(false);
    }
  }, []);

  const progress =
    prefersReducedMotion && !hasUserOptedIn
      ? 0
      : Math.min(1, intervalMs > 0 ? elapsedMs / intervalMs : 0);

  return {
    activeIndex,
    progress,
    isPaused: isEffectivelyPaused,
    isAutoPlaying,
    prefersReducedMotion,
    selectChapter,
    pauseByInteraction,
    togglePlayback,
    onStagePointerEnter,
    onStagePointerLeave,
    onMouseEnter,
    onMouseLeave,
    onFocusCapture,
    onBlurCapture,
  };
}
