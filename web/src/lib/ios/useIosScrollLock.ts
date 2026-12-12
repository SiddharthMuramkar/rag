"use client";

import { useEffect } from "react";

interface SavedBodyStyles {
  position: string;
  top: string;
  left: string;
  right: string;
  overflow: string;
}

let lockCount = 0;
let savedScrollY = 0;
let savedBodyStyles: SavedBodyStyles | null = null;

function scrollWindowInstant(y: number): void {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") {
    return;
  }
  const root = typeof document !== "undefined" ? document.documentElement : null;
  const previousScrollBehavior = root ? root.style.scrollBehavior : "";
  if (root) {
    root.style.scrollBehavior = "auto";
  }
  try {
    window.scrollTo(0, y);
  } catch {
    // Non-browser test environments (e.g. jsdom) may throw on unstubbed window.scrollTo.
  } finally {
    if (root) {
      root.style.scrollBehavior = previousScrollBehavior;
    }
  }
}

function noop(): void {}

/**
 * Acquires a ref-counted, iOS-safe body scroll lock and returns an idempotent
 * release callback. Fixing `body` at `-scrollY` stops Safari / WKWebView rubber-band
 * background scrolling behind sheets and restores the exact scroll position on final unlock.
 */
export function lockIosScroll(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined" || !document.body) {
    return noop;
  }

  if (lockCount === 0) {
    const body = document.body;
    savedScrollY = Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0));
    savedBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      overflow: body.style.overflow,
    };

    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.overflow = "hidden";
  }

  lockCount += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;

    if (lockCount === 0) return;
    lockCount -= 1;

    if (lockCount === 0 && typeof document !== "undefined" && document.body) {
      const body = document.body;
      const styles = savedBodyStyles;
      const restoreY = savedScrollY;
      savedBodyStyles = null;
      savedScrollY = 0;

      if (styles) {
        body.style.position = styles.position;
        body.style.top = styles.top;
        body.style.left = styles.left;
        body.style.right = styles.right;
        body.style.overflow = styles.overflow;
      }

      if (restoreY > 0 || (window.scrollY || 0) !== 0) {
        scrollWindowInstant(restoreY);
      }
    }
  };
}

/**
 * Ref-counted iOS-safe body scroll lock hook for drawers, bottom sheets, and modals.
 */
export function useIosScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    return lockIosScroll();
  }, [locked]);
}
