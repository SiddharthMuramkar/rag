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

/**
 * Makes a sideways scroller a named, focusable group (`role="group"`, `aria-label`, `tabIndex={0}`) while its
 * content is wider than it is, and an ordinary element otherwise. Spread `focusProps` on the scroller and give it
 * `ref`. The scroller and its children are watched with a ResizeObserver (a pane that narrows, content that
 * grows); `contentKey` names content that is replaced without a render of its own children (KaTeX markup). A
 * scroller that stops overflowing while it holds the focus stays a tab stop until the focus leaves it. Without a
 * `label` nothing is ever added: a scroller whose own controls take the focus needs no stop of its own.
 */
export function useOverflowFocus<T extends HTMLElement = HTMLDivElement>(
  label?: string,
  contentKey?: unknown,
): { ref: (node: T | null) => void; overflowing: boolean; focusProps: OverflowFocusProps } {
  const [node, setNode] = useState<T | null>(null);
  const [overflowing, setOverflowing] = useState(false);

  const measure = useCallback((target: HTMLElement) => {
    const next = target.scrollWidth - target.clientWidth > OVERFLOW_TOLERANCE_PX;
    // The tab stop is never taken from under the focus: it is measured again when the focus leaves.
    setOverflowing((previous) => (!next && previous && document.activeElement === target ? previous : next));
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
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", remeasure);
      return () => window.removeEventListener("resize", remeasure);
    }
    // An observer reports each target once when it starts watching, so new content is measured here too.
    const observer = new ResizeObserver(remeasure);
    observer.observe(node);
    for (const child of Array.from(node.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [node, contentKey, measure]);

  const onBlur = useCallback(() => {
    if (node) measure(node);
  }, [node, measure]);

  return {
    ref,
    overflowing,
    focusProps: overflowing && label ? { role: "group", "aria-label": label, tabIndex: 0, onBlur } : {},
  };
}
