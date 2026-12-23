"use client";

// A double tap on "Continue" is one press and one accident. The accident lands on whatever the first press brought up.

import { useCallback, useEffect, useRef } from "react";

/** How long a page has to have been there before a press on it counts. */
export const HURRY_MS = 500;

/** Runs a press, unless the last one was only just now or what's on screen has only just changed. */
export function useUnhurried(shown: unknown): (press: () => void) => void {
  const since = useRef(Number.NEGATIVE_INFINITY);
  const before = useRef(shown);
  // A slow phone can take longer than that to bring up the next page. The second tap has waited all the while.
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    since.current = performance.now();
  }, [shown]);
  return useCallback((press) => {
    const now = performance.now();
    if (now - since.current < HURRY_MS) return;
    since.current = now;
    press();
  }, []);
}
