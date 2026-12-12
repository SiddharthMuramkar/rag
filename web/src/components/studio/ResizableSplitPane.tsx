"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/components/workspace/cn";
import { triggerHaptic } from "@/lib/ios/haptics";
import { useMediaQuery } from "./IosBottomSheet";

export const SPLIT_STORAGE_KEY = "diversified-split-ratio";
export const COMPACT_LANDSCAPE_QUERY =
  "(orientation: landscape) and (min-width: 812px) and (max-height: 440px)";
const DESKTOP_SPLIT_QUERY = "(min-width: 1024px)";
const SWIPE_EDGE_GUARD_PX = 24;
const SWIPE_LOCK_DISTANCE_PX = 14;
const SWIPE_LOCK_RATIO = 1.35;
const SWIPE_COMMIT_RATIO = 0.28;
const SWIPE_COMMIT_VELOCITY_PX_MS = 0.45;
const SWIPE_YIELD_SELECTOR =
  'input[type="range"], [data-chart-scrub], [data-slide-canvas], [data-latex], table, .overflow-x-auto';

export type PaneMaximize = "split" | "left" | "right";
export type MobilePane = "left" | "right";

type Props = {
  left: ReactNode;
  right: ReactNode;
  leftHeader?: ReactNode;
  rightHeader?: ReactNode;
  leftLabel?: string;
  rightLabel?: string;
  leftBadge?: string | number | boolean | null;
  rightBadge?: string | number | boolean | null;
  /** Optional 46x46px Sources orb rendered beside the Tutor|Visual pill in the portrait bottom glass dock. */
  sourcesSlot?: ReactNode;
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  storageKey?: string;
  ratio?: number;
  onRatioChange?: (ratio: number) => void;
  maximize?: PaneMaximize;
  onMaximizeChange?: (mode: PaneMaximize) => void;
  mobileActivePane?: MobilePane;
  onMobilePaneChange?: (pane: MobilePane) => void;
};

function clampRatio(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.min(max, Math.max(min, value)));
}

const ratioListeners = new Set<() => void>();
const memoryRatios = new Map<string, number>();

function readStoredRatio(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampRatio(parsed, min, max);
    }
  } catch {
    // Storage blocked — fall back to in-memory cache.
  }
  const mem = memoryRatios.get(key);
  return mem !== undefined ? clampRatio(mem, min, max) : fallback;
}

function writeStoredRatio(key: string, ratio: number): void {
  memoryRatios.set(key, ratio);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, String(ratio));
    } catch {
      // Storage blocked — keep in-memory ratio for this page view.
    }
  }
  for (const listener of Array.from(ratioListeners)) listener();
}

function subscribeRatio(listener: () => void): () => void {
  ratioListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      ratioListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key) {
      memoryRatios.delete(event.key);
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    ratioListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Test-only helper to clear in-memory split ratio cache between tests. */
export function resetSplitRatioMemoryCache(): void {
  memoryRatios.clear();
}

/** SSR-safe persisted split ratio hook backed by localStorage via useSyncExternalStore. */
export function useSplitRatio(
  storageKey = SPLIT_STORAGE_KEY,
  defaultRatio = 48,
  minRatio = 25,
  maxRatio = 75,
): [number, (next: number) => void] {
  const ratio = useSyncExternalStore(
    subscribeRatio,
    () => readStoredRatio(storageKey, defaultRatio, minRatio, maxRatio),
    () => defaultRatio,
  );
  const setRatio = useCallback(
    (next: number) => {
      writeStoredRatio(storageKey, clampRatio(next, minRatio, maxRatio));
    },
    [maxRatio, minRatio, storageKey],
  );
  return [ratio, setRatio];
}

function TabBadge({ value }: { value: string | number | boolean | null | undefined }) {
  if (value === null || value === undefined || value === false || value === 0) return null;
  if (value === true) {
    return (
      <span
        aria-hidden="true"
        data-testid="pane-tab-dot"
        className="size-1.5 shrink-0 rounded-full bg-[var(--blue)]"
      />
    );
  }
  return (
    <span className="shrink-0 font-mono text-[11px] tabular-nums opacity-80">{value}</span>
  );
}

/**
 * Calm headerless two-pane resizable workspace:
 * - Left pane = Tutor conversation, Right pane = Interactive visual stage.
 * - Smooth pointer-capture drag handle clamped to [minRatio, maxRatio].
 * - Double-click handle resets to 50/50; full keyboard resize support.
 * - Optional pane headers render only when explicitly passed.
 * - CSS @container on both pane bodies so internal grids adapt dynamically.
 * - Unified Liquid Glass segmented pane tabs ("Tutor" / "Visual") below lg (1024px).
 */
export function ResizableSplitPane({
  left,
  right,
  leftHeader,
  rightHeader,
  leftLabel = "Tutor",
  rightLabel = "Visual",
  leftBadge = null,
  rightBadge = null,
  sourcesSlot = null,
  defaultRatio = 48,
  minRatio = 25,
  maxRatio = 75,
  storageKey = SPLIT_STORAGE_KEY,
  ratio: controlledRatio,
  onRatioChange,
  maximize: controlledMaximize,
  onMaximizeChange,
  mobileActivePane: controlledMobilePane,
  onMobilePaneChange,
}: Props) {
  const baseId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const swipeViewportRef = useRef<HTMLDivElement>(null);
  const leftTabRef = useRef<HTMLButtonElement>(null);
  const rightTabRef = useRef<HTMLButtonElement>(null);
  const [storedRatio, setStoredRatio] = useSplitRatio(storageKey, defaultRatio, minRatio, maxRatio);
  const [internalMaximize, setInternalMaximize] = useState<PaneMaximize>("split");
  const [internalMobilePane, setInternalMobilePane] = useState<MobilePane>("left");
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);

  const isDesktop = useMediaQuery(DESKTOP_SPLIT_QUERY, true);
  const isCompactLandscape = useMediaQuery(COMPACT_LANDSCAPE_QUERY, false);
  const isPortraitMobile = !isDesktop && !isCompactLandscape;

  const [swipeOffsetPx, setSwipeOffsetPx] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [swipeSettling, setSwipeSettling] = useState(false);
  const settleTimerRef = useRef<number | null>(null);
  const swipeStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    locked: "pending" | "horizontal" | "cancelled";
  } | null>(null);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const ratio = clampRatio(controlledRatio ?? storedRatio, minRatio, maxRatio);
  const maximize = controlledMaximize ?? internalMaximize;
  const mobilePane = controlledMobilePane ?? internalMobilePane;

  const setRatio = useCallback(
    (next: number) => {
      const clamped = clampRatio(next, minRatio, maxRatio);
      setStoredRatio(clamped);
      onRatioChange?.(clamped);
    },
    [maxRatio, minRatio, onRatioChange, setStoredRatio],
  );

  const setMaximize = useCallback(
    (mode: PaneMaximize) => {
      if (controlledMaximize === undefined) {
        setInternalMaximize(mode);
      }
      onMaximizeChange?.(mode);
    },
    [controlledMaximize, onMaximizeChange],
  );

  const setMobilePane = useCallback(
    (pane: MobilePane) => {
      if (controlledMobilePane === undefined) {
        setInternalMobilePane(pane);
      }
      onMobilePaneChange?.(pane);
    },
    [controlledMobilePane, onMobilePaneChange],
  );

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((clientX - rect.left) / rect.width) * 100;
      setRatio(rawPct);
    },
    [setRatio],
  );

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    // Ignore the second press of a double-click. Ratio updates start on move so
    // a double-click can land on the same handle and reset to 50/50.
    if (event.detail > 1) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draggingRef.current = true;
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    updateFromClientX(event.clientX);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setDragging(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 2;
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        setRatio(ratio - step);
        break;
      case "ArrowRight":
        event.preventDefault();
        setRatio(ratio + step);
        break;
      case "Home":
        event.preventDefault();
        setRatio(minRatio);
        break;
      case "End":
        event.preventDefault();
        setRatio(maxRatio);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        setRatio(50);
        break;
      default:
        break;
    }
  }

  function handleMobileTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: MobilePane) {
    let nextPane: MobilePane | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      nextPane = current === "left" ? "right" : "left";
    } else if (event.key === "Home") {
      nextPane = "left";
    } else if (event.key === "End") {
      nextPane = "right";
    }

    if (nextPane !== null) {
      event.preventDefault();
      setMobilePane(nextPane);
      (nextPane === "left" ? leftTabRef.current : rightTabRef.current)?.focus();
    }
  }

  function handleSwipePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!isPortraitMobile) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const width = typeof window !== "undefined" ? window.innerWidth : 0;
    if (width > 0 && (event.clientX <= SWIPE_EDGE_GUARD_PX || event.clientX >= width - SWIPE_EDGE_GUARD_PX)) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(SWIPE_YIELD_SELECTOR)) {
      return;
    }
    swipeStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: Date.now(),
      locked: "pending",
    };
  }

  function handleSwipePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = swipeStateRef.current;
    if (!state || state.pointerId !== event.pointerId || state.locked === "cancelled") return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;

    if (state.locked === "pending") {
      if (Math.abs(dx) > SWIPE_LOCK_DISTANCE_PX && Math.abs(dx) > SWIPE_LOCK_RATIO * Math.abs(dy)) {
        state.locked = "horizontal";
        setSwiping(true);
      } else if (Math.abs(dy) > SWIPE_LOCK_DISTANCE_PX && Math.abs(dy) >= Math.abs(dx)) {
        state.locked = "cancelled";
        return;
      } else {
        return;
      }
    }

    const pushingOutward =
      (mobilePane === "left" && dx > 0) || (mobilePane === "right" && dx < 0);
    setSwipeOffsetPx(pushingOutward ? Math.round(dx * 0.25) : Math.round(dx));
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const state = swipeStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    swipeStateRef.current = null;
    const wasHorizontal = state.locked === "horizontal";
    setSwiping(false);
    setSwipeOffsetPx(0);

    if (!wasHorizontal) return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    setSwipeSettling(true);
    settleTimerRef.current = window.setTimeout(() => {
      setSwipeSettling(false);
      settleTimerRef.current = null;
    }, 300);
    const dx = event.clientX - state.startX;
    const elapsedMs = Math.max(1, Date.now() - state.startTime);
    const velocityX = dx / elapsedMs;
    const paneWidth =
      swipeViewportRef.current?.getBoundingClientRect().width ||
      (typeof window !== "undefined" ? window.innerWidth : 390);
    const exceedsThreshold =
      Math.abs(dx) > paneWidth * SWIPE_COMMIT_RATIO ||
      Math.abs(velocityX) > SWIPE_COMMIT_VELOCITY_PX_MS;

    if (!exceedsThreshold) return;
    if (mobilePane === "left" && dx < 0) {
      setMobilePane("right");
      triggerHaptic("selection", { force: true });
    } else if (mobilePane === "right" && dx > 0) {
      setMobilePane("left");
      triggerHaptic("selection", { force: true });
    }
  }

  const showLeftDesktop = maximize !== "right";
  const showRightDesktop = maximize !== "left";
  const showHandleDesktop = maximize === "split";
  const trackTransform =
    swipeOffsetPx !== 0
      ? `translate3d(calc(${mobilePane === "left" ? "0%" : "-50%"} + ${swipeOffsetPx}px), 0, 0)`
      : `translate3d(${mobilePane === "left" ? "0%" : "-50%"}, 0, 0)`;

  const leftBasisVar =
    maximize === "split" ? `${ratio}%` : maximize === "left" ? "100%" : undefined;

  const leftInactiveOnPortrait = isPortraitMobile && mobilePane !== "left";
  const rightInactiveOnPortrait = isPortraitMobile && mobilePane !== "right";

  return (
    <div
      data-layout-mode={isDesktop ? "desktop" : isCompactLandscape ? "landscape-split" : "portrait"}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper)]"
    >
      {/* Viewport clipper for portrait 200% translate3d swipe track; full split row on landscape & desktop */}
      <div
        ref={swipeViewportRef}
        data-testid="split-swipe-viewport"
        onPointerDown={handleSwipePointerDown}
        onPointerMove={handleSwipePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden px-2 pt-1.5 pb-[calc(66px+var(--safe-bottom))] [[data-keyboard-open='true']_&]:pb-1.5 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:px-[max(8px,var(--safe-left))] [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:pt-1 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:pb-[max(6px,var(--safe-bottom))] lg:px-2 lg:pb-2 lg:pt-1.5"
      >
        {/* Two Crisp Solid Canvas Panes + Tactile Draggable Gutter */}
        <div
          ref={containerRef}
          data-split-ratio={ratio}
          data-pane-maximize={maximize}
          data-mobile-pane={mobilePane}
          style={{ "--mobile-track-x": trackTransform } as CSSProperties}
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 w-[200%] flex-row [transform:var(--mobile-track-x)]",
            swipeSettling &&
              !swiping &&
              "transition-transform duration-[280ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
            "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:w-full [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:gap-1.5 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:[transform:none] [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:transition-none",
            "lg:w-full lg:gap-0 lg:[transform:none] lg:transition-none",
            (dragging || swiping) && "select-none",
          )}
        >
          {/* LEFT PANE */}
          <section
            id={`${baseId}-left-pane`}
            aria-label={leftLabel}
            data-pane="left"
            inert={leftInactiveOnPortrait}
            aria-hidden={leftInactiveOnPortrait ? "true" : undefined}
            style={
              leftBasisVar
                ? ({ "--desktop-left-basis": leftBasisVar } as CSSProperties)
                : undefined
            }
            className={cn(
              "relative flex min-h-0 min-w-0 w-1/2 basis-1/2 shrink-0 flex-col overflow-hidden rounded-[var(--ios-pane-radius-mobile,20px)] bg-[var(--pane)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--rule)] lg:rounded-[16px]",
              leftInactiveOnPortrait && !swiping && "invisible",
              // Compact iPhone Landscape 44% Tutor / 56% Visual Split
              showLeftDesktop
                ? maximize === "left"
                  ? "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:w-full [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:basis-full"
                  : "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:w-auto [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:basis-[44%]"
                : "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:hidden",
              // Desktop >= 1024px Resizable Split
              showLeftDesktop ? "lg:flex lg:w-auto" : "lg:hidden",
              maximize === "split"
                ? "lg:shrink-0 lg:grow-0 lg:[flex-basis:var(--desktop-left-basis)]"
                : "lg:flex-1 lg:[flex-basis:var(--desktop-left-basis)]",
            )}
          >
            {leftHeader ? (
              <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-transparent px-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">{leftHeader}</div>
                <button
                  type="button"
                  aria-label={maximize === "left" ? "Restore split view" : "Maximize tutor pane"}
                  title={maximize === "left" ? "Restore split view" : "Maximize tutor pane"}
                  onClick={() => setMaximize(maximize === "left" ? "split" : "left")}
                  className="hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-[background-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100 lg:inline-flex"
                >
                  {maximize === "left" ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : null}
            <div className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {left}
            </div>
          </section>

          {/* RESIZE HANDLE (Desktop only when split — direct child of containerRef) */}
          {showHandleDesktop ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize tutor and visual panes"
              aria-valuenow={ratio}
              aria-valuemin={minRatio}
              aria-valuemax={maxRatio}
              tabIndex={0}
              title="Drag to resize · Double-click for 50/50 · Arrow keys to nudge"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => {
                draggingRef.current = false;
                setDragging(false);
              }}
              onDoubleClick={() => {
                draggingRef.current = false;
                setDragging(false);
                setRatio(50);
              }}
              onKeyDown={handleKeyDown}
              className="group relative hidden w-[10px] shrink-0 cursor-col-resize select-none items-center justify-center before:absolute before:inset-y-0 before:-inset-x-1.5 before:content-[''] focus-visible:outline-none lg:flex"
            >
              {/* Whisper-quiet vertical pill grip that blooms on hover/focus/drag */}
              <span
                aria-hidden="true"
                className={cn(
                  "w-[3px] rounded-full transition-[height,width,opacity,background-color,box-shadow] duration-[220ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
                  dragging
                    ? "h-24 w-[4px] bg-[var(--blue)] opacity-100"
                    : "h-8 bg-[var(--line-strong)] opacity-30 group-hover:h-16 group-hover:bg-[var(--ink)] group-hover:opacity-90 group-focus-visible:h-16 group-focus-visible:w-[4px] group-focus-visible:bg-[var(--blue)] group-focus-visible:opacity-100 group-focus-visible:ring-2 group-focus-visible:ring-[var(--blue)] group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-[var(--paper)]",
                )}
              />
              {dragging ? (
                <span
                  aria-live="polite"
                  className="lg-glass-pill pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 whitespace-nowrap px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--ink)]"
                >
                  {ratio}% · {100 - ratio}%
                </span>
              ) : null}
            </div>
          ) : null}

          {/* RIGHT PANE */}
          <section
            id={`${baseId}-right-pane`}
            aria-label={rightLabel}
            data-pane="right"
            inert={rightInactiveOnPortrait}
            aria-hidden={rightInactiveOnPortrait ? "true" : undefined}
            className={cn(
              "relative flex min-h-0 min-w-0 w-1/2 basis-1/2 shrink-0 flex-col overflow-hidden rounded-[var(--ios-pane-radius-mobile,20px)] bg-[var(--pane)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--rule)] lg:rounded-[16px]",
              rightInactiveOnPortrait && !swiping && "invisible",
              // Compact iPhone Landscape 56% Visual Split (or 100% maximized)
              showRightDesktop
                ? maximize === "right"
                  ? "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:w-full [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:basis-full"
                  : "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:w-auto [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:basis-[56%] [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex-1"
                : "[@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:hidden",
              // Desktop >= 1024px Resizable Split
              showRightDesktop ? "lg:flex lg:w-auto lg:flex-1" : "lg:hidden",
            )}
          >
            {rightHeader ? (
              <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-transparent px-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">{rightHeader}</div>
                <button
                  type="button"
                  aria-label={maximize === "right" ? "Restore split view" : "Maximize visual pane"}
                  title={maximize === "right" ? "Restore split view" : "Maximize visual pane"}
                  onClick={() => setMaximize(maximize === "right" ? "split" : "right")}
                  className="hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-[background-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100 lg:inline-flex"
                >
                  {maximize === "right" ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : null}
            <div className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {right}
            </div>
          </section>
        </div>
      </div>

      {/* Portrait Mobile Floating Bottom iOS 26 Liquid Glass Dock + optional 46x46px Sources orb */}
      <div
        data-testid="studio-mobile-dock"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(8px+var(--safe-bottom))] z-30 flex items-center justify-center gap-2.5 px-[max(12px,var(--safe-left),var(--safe-right))] [[data-keyboard-open='true']_&]:hidden [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:hidden lg:hidden"
      >
        <div
          role="tablist"
          aria-label="Workspace panes"
          className="ios-glass-dock pointer-events-auto !bottom-0 grid flex-1 max-w-[268px] grid-cols-2 gap-1"
        >
          <button
            ref={leftTabRef}
            id={`${baseId}-left-tab`}
            type="button"
            role="tab"
            aria-selected={mobilePane === "left"}
            aria-controls={`${baseId}-left-pane`}
            tabIndex={mobilePane === "left" ? 0 : -1}
            onClick={() => {
              setMobilePane("left");
              triggerHaptic("selection", { force: true });
            }}
            onKeyDown={(event) => handleMobileTabKeyDown(event, "left")}
            className={cn(
              "flex h-[46px] min-h-[46px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-[13.5px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
              mobilePane === "left"
                ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                : "border border-transparent font-medium text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
            )}
          >
            <span className="min-w-0 truncate">{leftLabel}</span>
            <TabBadge value={leftBadge} />
          </button>

          <button
            ref={rightTabRef}
            id={`${baseId}-right-tab`}
            type="button"
            role="tab"
            aria-selected={mobilePane === "right"}
            aria-controls={`${baseId}-right-pane`}
            tabIndex={mobilePane === "right" ? 0 : -1}
            onClick={() => {
              setMobilePane("right");
              triggerHaptic("selection", { force: true });
            }}
            onKeyDown={(event) => handleMobileTabKeyDown(event, "right")}
            className={cn(
              "flex h-[46px] min-h-[46px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-[13.5px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
              mobilePane === "right"
                ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                : "border border-transparent font-medium text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
            )}
          >
            <span className="min-w-0 truncate">{rightLabel}</span>
            <TabBadge value={rightBadge} />
          </button>
        </div>

        {sourcesSlot ? (
          <div className="pointer-events-auto flex shrink-0 items-center">{sourcesSlot}</div>
        ) : null}
      </div>
    </div>
  );
}
