"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import {
  useCallback,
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

export const SPLIT_STORAGE_KEY = "diversified-split-ratio";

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
  /** Guided lessons show both parts of the exercise in one reading flow on narrow screens. */
  stackOnMobile?: boolean;
  floatingTutorComposer?: ReactNode;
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
  stackOnMobile = false,
  floatingTutorComposer,
}: Props) {
  const baseId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const leftTabRef = useRef<HTMLButtonElement>(null);
  const rightTabRef = useRef<HTMLButtonElement>(null);
  const [storedRatio, setStoredRatio] = useSplitRatio(storageKey, defaultRatio, minRatio, maxRatio);
  const [internalMaximize, setInternalMaximize] = useState<PaneMaximize>("split");
  const [internalMobilePane, setInternalMobilePane] = useState<MobilePane>("left");
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);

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

  const showLeftDesktop = maximize !== "right";
  const showRightDesktop = maximize !== "left";
  const showHandleDesktop = maximize === "split";

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper)]">
      {/* Mobile / Narrow Segmented Switcher (< lg) unified on .lg-glass-segment */}
      {!stackOnMobile ? <div className="shrink-0 bg-[var(--paper)] px-3 pb-1.5 pt-2 lg:hidden">
        <div
          role="tablist"
          aria-label="Workspace panes"
          className="lg-glass-segment grid grid-cols-2 gap-0.5 rounded-full p-[3px]"
        >
          <button
            ref={leftTabRef}
            id={`${baseId}-left-tab`}
            type="button"
            role="tab"
            aria-selected={mobilePane === "left"}
            aria-controls={`${baseId}-left-pane`}
            tabIndex={mobilePane === "left" ? 0 : -1}
            onClick={() => setMobilePane("left")}
            onKeyDown={(event) => handleMobileTabKeyDown(event, "left")}
            className={cn(
              "flex h-8 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-[13px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
              mobilePane === "left"
                ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                : "border border-transparent font-medium text-[var(--muted)] hover:text-[var(--ink)]",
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
            onClick={() => setMobilePane("right")}
            onKeyDown={(event) => handleMobileTabKeyDown(event, "right")}
            className={cn(
              "flex h-8 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-[13px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
              mobilePane === "right"
                ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                : "border border-transparent font-medium text-[var(--muted)] hover:text-[var(--ink)]",
            )}
          >
            <span className="min-w-0 truncate">{rightLabel}</span>
            <TabBadge value={rightBadge} />
          </button>
        </div>
      </div> : null}

      {/* Two Crisp Solid Canvas Panes + Tactile Draggable Gutter */}
      <div
        ref={containerRef}
        data-split-ratio={ratio}
        data-pane-maximize={maximize}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 flex-col px-2 pb-2 pt-1.5 lg:flex-row",
          stackOnMobile && "max-lg:gap-2 max-lg:overflow-y-auto max-lg:pb-32 max-lg:scroll-pb-32",
          dragging && "select-none",
        )}
      >
        {/* LEFT PANE */}
        <section
          id={`${baseId}-left-pane`}
          aria-label={leftLabel}
          data-pane="left"
          style={{ "--left-pane-width": maximize === "split" ? `${ratio}%` : "100%" } as CSSProperties}
          className={cn(
            "relative min-h-0 min-w-0 flex-col overflow-hidden rounded-[16px] bg-[var(--pane)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[16px] after:shadow-[inset_0_0_0_1px_var(--rule)] lg:basis-[var(--left-pane-width)]",
            stackOnMobile ? "flex shrink-0" : mobilePane === "left" ? "flex flex-1" : "hidden",
            showLeftDesktop ? "lg:flex" : "lg:hidden",
            maximize === "split" ? "lg:shrink-0 lg:grow-0" : "lg:flex-1",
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
          className={cn(
            "relative min-h-0 min-w-0 flex-col overflow-hidden rounded-[16px] bg-[var(--pane)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[16px] after:shadow-[inset_0_0_0_1px_var(--rule)]",
            stackOnMobile ? "flex shrink-0 lg:shrink" : mobilePane === "right" ? "flex flex-1" : "hidden",
            showRightDesktop ? "lg:flex lg:flex-1" : "lg:hidden",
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
      {floatingTutorComposer ? (
        <div
          style={{ "--tutor-width": maximize === "split" ? `${ratio}%` : "100%" } as CSSProperties}
          className={cn(
            "absolute inset-x-5 bottom-5 z-20 lg:right-auto lg:w-[calc(var(--tutor-width)-2.5rem)]",
            !showLeftDesktop && "lg:hidden",
          )}
        >
          {floatingTutorComposer}
        </div>
      ) : null}
    </div>
  );
}
