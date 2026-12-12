"use client";

import { useEffect } from "react";

const KEYBOARD_OPEN_THRESHOLD_PX = 120;
const FOCUSOUT_REFLOW_DELAY_MS = 150;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav?.standalone === true) return true;
  if (typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

function scrollToTopSafe(): void {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") {
    return;
  }
  try {
    window.scrollTo(0, 0);
  } catch {
    // Non-browser test environments (e.g. jsdom) may throw on unstubbed window.scrollTo.
  }
}

/**
 * Tracks `window.visualViewport` resize & scroll events to keep CSS custom properties
 * (`--vvh`, `--keyboard-height`) and `document.documentElement.dataset.keyboardOpen`
 * synchronized with the live iOS virtual keyboard, while mitigating the iOS 26
 * WKWebView / standalone PWA post-dismissal `offsetTop > 0` scroll drift bug.
 * Clean no-op when `window.visualViewport` is unavailable.
 */
export function useVisualViewport(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    let focusoutTimer: number | null = null;

    const clearFocusoutTimer = () => {
      if (focusoutTimer !== null) {
        window.clearTimeout(focusoutTimer);
        focusoutTimer = null;
      }
    };

    const syncViewport = () => {
      const kbHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const kbOpen = kbHeight > KEYBOARD_OPEN_THRESHOLD_PX;

      root.style.setProperty("--keyboard-height", `${kbHeight}px`);
      root.dataset.keyboardOpen = kbOpen ? "true" : "false";

      if (!kbOpen && vv.offsetTop > 0) {
        scrollToTopSafe();
        root.style.setProperty("--vvh", "100dvh");
      } else {
        root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      if (!isEditableTarget(event.target)) return;
      clearFocusoutTimer();

      focusoutTimer = window.setTimeout(() => {
        focusoutTimer = null;
        if (isEditableTarget(document.activeElement)) return;

        const kbHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        const kbOpen = kbHeight > KEYBOARD_OPEN_THRESHOLD_PX;
        if (kbOpen) {
          syncViewport();
          return;
        }

        const hasDrift =
          vv.offsetTop > 0 ||
          (isStandaloneMode() && (root.scrollTop > 0 || window.scrollY > 0));

        if (hasDrift) {
          scrollToTopSafe();
          root.style.setProperty("--vvh", "100dvh");
          root.style.setProperty("--keyboard-height", "0px");
          root.dataset.keyboardOpen = "false";
        } else if (isStandaloneMode()) {
          root.style.setProperty("--vvh", "100dvh");
          root.style.setProperty("--keyboard-height", "0px");
          root.dataset.keyboardOpen = "false";
        } else {
          syncViewport();
        }
      }, FOCUSOUT_REFLOW_DELAY_MS);
    };

    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    document.addEventListener("focusout", handleFocusOut);

    return () => {
      clearFocusoutTimer();
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
      document.removeEventListener("focusout", handleFocusOut);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--keyboard-height");
      delete root.dataset.keyboardOpen;
    };
  }, [enabled]);
}
