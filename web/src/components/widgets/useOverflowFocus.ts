"use client";

// A scroller with no control inside has to be reachable from the keyboard, or its hidden part cannot be read
// without a pointer (WCAG 2.1.1). It is a tab stop only while it has something to scroll: on a pane wide enough
// for its content it would be a stop where no key does anything.

import { useCallback, useEffect, useState } from "react";

/** Sub-pixel layout can leave scrollWidth a pixel over clientWidth with nothing to scroll. */
const OVERFLOW_TOLERANCE_PX = 1;

export type OverflowFocusProps =
  | { role: "group"; "aria-label": string; tabIndex: 0; onBlur: () => void }
  | Record<string, never>;

type OverflowState = {
  overflowing: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  scrollProgress: number;
};

const INITIAL_STATE: OverflowState = {
  overflowing: false,
  canScrollLeft: false,
  canScrollRight: false,
  scrollProgress: 0,
};

export type OverflowFocusResult<T extends HTMLElement = HTMLDivElement> = {
  ref: (node: T | null) => void;
  overflowing: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  scrollProgress: number;
  focusProps: OverflowFocusProps;
};

/**
 * Makes a sideways scroller a named, focusable group (`role="group"`, `aria-label`, `tabIndex={0}`) while its
 * content is wider than it is, and an ordinary element otherwise. Also tracks bidirectional scroll state
 * (`canScrollLeft`, `canScrollRight`, `scrollProgress`) via a passive `scroll` listener so edge fades clear
 * cleanly at scroll boundaries.
 */
export function useOverflowFocus<T extends HTMLElement = HTMLDivElement>(
  label?: string,
  contentKey?: unknown,
): OverflowFocusResult<T> {
  const [node, setNode] = useState<T | null>(null);
  const [state, setState] = useState<OverflowState>(INITIAL_STATE);

  const measure = useCallback((target: HTMLElement) => {
    const maxScroll = Math.max(0, target.scrollWidth - target.clientWidth);
    const nextRawOverflowing = maxScroll > OVERFLOW_TOLERANCE_PX;
    const scrollLeft = Math.max(0, target.scrollLeft);
    const nextCanScrollLeft = nextRawOverflowing && scrollLeft > OVERFLOW_TOLERANCE_PX;
    const nextCanScrollRight = nextRawOverflowing && maxScroll - scrollLeft > OVERFLOW_TOLERANCE_PX;
    const nextScrollProgress = nextRawOverflowing
      ? Math.min(1, Math.max(0, scrollLeft / maxScroll))
      : 0;

    setState((previous) => {
      // The tab stop is never taken from under the focus: it is measured again when the focus leaves.
      const nextOverflowing =
        !nextRawOverflowing && previous.overflowing && document.activeElement === target
          ? previous.overflowing
          : nextRawOverflowing;
      if (
        previous.overflowing === nextOverflowing &&
        previous.canScrollLeft === nextCanScrollLeft &&
        previous.canScrollRight === nextCanScrollRight &&
        previous.scrollProgress === nextScrollProgress
      ) {
        return previous;
      }
      return {
        overflowing: nextOverflowing,
        canScrollLeft: nextCanScrollLeft,
        canScrollRight: nextCanScrollRight,
        scrollProgress: nextScrollProgress,
      };
    });
  }, []);

  const ref = useCallback(
    (next: T | null) => {
      setNode(next);
      if (next) measure(next);
    },
    [measure],
  );

  useEffect(() => {
    if (!node) return;
    const remeasure = () => measure(node);
    node.addEventListener("scroll", remeasure, { passive: true });
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", remeasure);
      return () => {
        node.removeEventListener("scroll", remeasure);
        window.removeEventListener("resize", remeasure);
      };
    }
    // An observer reports each target once when it starts watching, so new content is measured here too.
    const observer = new ResizeObserver(remeasure);
    observer.observe(node);
    for (const child of Array.from(node.children)) observer.observe(child);
    return () => {
      node.removeEventListener("scroll", remeasure);
      observer.disconnect();
    };
  }, [node, contentKey, measure]);

  const onBlur = useCallback(() => {
    if (node) measure(node);
  }, [node, measure]);

  return {
    ref,
    overflowing: state.overflowing,
    canScrollLeft: state.canScrollLeft,
    canScrollRight: state.canScrollRight,
    scrollProgress: state.scrollProgress,
    focusProps: state.overflowing && label ? { role: "group", "aria-label": label, tabIndex: 0, onBlur } : {},
  };
}
