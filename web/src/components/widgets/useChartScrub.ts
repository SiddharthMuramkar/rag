"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { triggerHaptic } from "@/lib/ios/haptics";

/** Minimum horizontal pointer travel (px) before locking a scrub gesture. */
export const SCRUB_LOCK_THRESHOLD_PX = 6;

export type UseChartScrubOptions = {
  /** Number of discrete data points (`0..count - 1`). Omit for continuous `[0, 1]` scrubbing. */
  count?: number;
  /** Left plot inset (px) excluded from the scrubbable domain (e.g., Y-axis gutter). */
  paddingLeft?: number;
  /** Right plot inset (px) excluded from the scrubbable domain. */
  paddingRight?: number;
  /** Disables scrubbing when true. */
  disabled?: boolean;
  /** Fires `triggerHaptic("selection")` when discrete index changes (default: true). */
  haptics?: boolean;
  /** Fired only when the discrete index changes during a scrub (also receives continuous ratio). */
  onScrub?: (index: number, ratio: number) => void;
  /** Fired continuously during a scrub with clamped `[0, 1]` ratio. */
  onScrubRatio?: (ratio: number) => void;
  /** Fired once horizontal intent locks and scrubbing starts. */
  onScrubStart?: () => void;
  /** Fired when pointer capture ends (`pointerup`, `pointercancel`, `lostpointercapture`). */
  onScrubEnd?: () => void;
};

export type ChartScrubProps = {
  "data-chart-scrub": "true";
  "data-scrubbing": "true" | undefined;
  style: { touchAction: "pan-y" | "none" };
};

export type ChartScrubResult<T extends Element = HTMLDivElement> = {
  ref: (node: T | null) => void;
  scrubbing: boolean;
  activeIndex: number | null;
  ratio: number | null;
  scrubProps: ChartScrubProps;
};

/** Converts viewport `clientX` relative to a bounding rect (minus plot gutters) into a clamped `[0, 1]` ratio. */
export function clientXToRatio(
  clientX: number,
  rect: { left: number; width: number },
  paddingLeft = 0,
  paddingRight = 0,
): number {
  const usable = rect.width - paddingLeft - paddingRight;
  if (!Number.isFinite(usable) || usable <= 0) return 0;
  const raw = (clientX - rect.left - paddingLeft) / usable;
  return Math.min(1, Math.max(0, raw));
}

/** Maps a `[0, 1]` ratio to a clamped discrete index in `0..count - 1`. */
export function ratioToIndex(ratio: number, count: number): number {
  if (!Number.isFinite(count) || count <= 1) return 0;
  const clamped = Math.min(1, Math.max(0, ratio));
  return Math.min(count - 1, Math.max(0, Math.round(clamped * (count - 1))));
}

type PointerSession = {
  pointerId: number;
  startX: number;
  startY: number;
  locked: boolean;
  cancelled: boolean;
};

/**
 * Reusable pointer-capture chart scrub hook for touch & mouse inspection.
 * Yields to vertical scrolling until horizontal intent (`|dx| > 6 && |dx| >= |dy|`) locks,
 * maps `clientX` to clamped `[0, 1]` / `0..count - 1`, and fires `onScrub(index)` + native
 * selection haptics only when the active discrete index changes.
 */
export function useChartScrub<T extends Element = HTMLDivElement>(
  options: UseChartScrubOptions = {},
): ChartScrubResult<T> {
  const {
    count,
    paddingLeft = 0,
    paddingRight = 0,
    disabled = false,
    haptics = true,
    onScrub,
    onScrubRatio,
    onScrubStart,
    onScrubEnd,
  } = options;

  const [node, setNode] = useState<T | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  const sessionRef = useRef<PointerSession | null>(null);
  const lastIndexRef = useRef<number | null>(null);
  const latestRef = useRef({
    count,
    paddingLeft,
    paddingRight,
    disabled,
    haptics,
    onScrub,
    onScrubRatio,
    onScrubStart,
    onScrubEnd,
  });

  useEffect(() => {
    latestRef.current = {
      count,
      paddingLeft,
      paddingRight,
      disabled,
      haptics,
      onScrub,
      onScrubRatio,
      onScrubStart,
      onScrubEnd,
    };
  }, [count, paddingLeft, paddingRight, disabled, haptics, onScrub, onScrubRatio, onScrubStart, onScrubEnd]);

  const ref = useCallback((next: T | null) => {
    setNode(next);
  }, []);

  useEffect(() => {
    if (!node) return;

    const emitPosition = (clientX: number) => {
      const cfg = latestRef.current;
      const rect = node.getBoundingClientRect();
      const nextRatio = clientXToRatio(clientX, rect, cfg.paddingLeft, cfg.paddingRight);
      setRatio(nextRatio);
      cfg.onScrubRatio?.(nextRatio);

      if (typeof cfg.count === "number" && cfg.count > 0) {
        const nextIndex = ratioToIndex(nextRatio, cfg.count);
        if (nextIndex !== lastIndexRef.current) {
          lastIndexRef.current = nextIndex;
          setActiveIndex(nextIndex);
          cfg.onScrub?.(nextIndex, nextRatio);
          if (cfg.haptics) triggerHaptic("selection");
        }
      }
    };

    const endSession = (pointerId: number) => {
      const session = sessionRef.current;
      if (!session || session.pointerId !== pointerId) return;
      const wasLocked = session.locked;
      sessionRef.current = null;
      lastIndexRef.current = null;
      if (wasLocked) {
        try {
          if ("hasPointerCapture" in node && typeof node.hasPointerCapture === "function" && node.hasPointerCapture(pointerId)) {
            node.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore environments where pointer capture was already released.
        }
        setScrubbing(false);
        latestRef.current.onScrubEnd?.();
      }
    };

    const onPointerDown = (raw: Event) => {
      const event = raw as PointerEvent;
      if (latestRef.current.disabled) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (sessionRef.current !== null) return;

      sessionRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        locked: false,
        cancelled: false,
      };
      lastIndexRef.current = null;
    };

    const onPointerMove = (raw: Event) => {
      const event = raw as PointerEvent;
      const session = sessionRef.current;
      if (!session || session.pointerId !== event.pointerId || session.cancelled) return;

      if (!session.locked) {
        const dx = Math.abs(event.clientX - session.startX);
        const dy = Math.abs(event.clientY - session.startY);
        if (dy > SCRUB_LOCK_THRESHOLD_PX && dy > dx) {
          session.cancelled = true;
          return;
        }
        if (dx > SCRUB_LOCK_THRESHOLD_PX && dx >= dy) {
          session.locked = true;
          try {
            if ("setPointerCapture" in node && typeof node.setPointerCapture === "function") {
              node.setPointerCapture(event.pointerId);
            }
          } catch {
            // Safe fallback when pointer capture is unsupported (e.g., synthetic events).
          }
          setScrubbing(true);
          latestRef.current.onScrubStart?.();
        } else {
          return;
        }
      }

      if (event.cancelable) event.preventDefault();
      emitPosition(event.clientX);
    };

    const onPointerEnd = (raw: Event) => {
      const event = raw as PointerEvent;
      endSession(event.pointerId);
    };

    node.addEventListener("pointerdown", onPointerDown);
    node.addEventListener("pointermove", onPointerMove);
    node.addEventListener("pointerup", onPointerEnd);
    node.addEventListener("pointercancel", onPointerEnd);
    node.addEventListener("lostpointercapture", onPointerEnd);

    return () => {
      node.removeEventListener("pointerdown", onPointerDown);
      node.removeEventListener("pointermove", onPointerMove);
      node.removeEventListener("pointerup", onPointerEnd);
      node.removeEventListener("pointercancel", onPointerEnd);
      node.removeEventListener("lostpointercapture", onPointerEnd);
      sessionRef.current = null;
      lastIndexRef.current = null;
    };
  }, [node]);

  return {
    ref,
    scrubbing,
    activeIndex,
    ratio,
    scrubProps: {
      "data-chart-scrub": "true",
      "data-scrubbing": scrubbing ? "true" : undefined,
      style: { touchAction: scrubbing ? "none" : "pan-y" },
    },
  };
}
