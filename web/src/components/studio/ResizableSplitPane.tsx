"use client";

import { GripVertical, Maximize2, Minimize2 } from "lucide-react";
import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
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
  leftHeader: ReactNode;
  rightHeader: ReactNode;
  leftLabel?: string;
  rightLabel?: string;
  leftBadge?: string | number | null;
  rightBadge?: string | number | null;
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

/**
 * Framed two-pane resizable workspace modeled on the split-pane reference:
 * - Left pane = RAG Tutor, Right pane = Live A2UI Widgets & Sources.
 * - Smooth pointer-capture drag handle clamped to [minRatio, maxRatio].
 * - Double-click handle resets to 50/50; full keyboard resize support.
 * - Maximize/restore buttons in each pane's top-right header corner.
 * - CSS @container on both pane bodies so internal grids adapt dynamically.
 * - Clean segmented pane tabs on viewports below lg (1024px).
 */
export function ResizableSplitPane({
  left,
  right,
  leftHeader,
  rightHeader,
  leftLabel = "RAG Tutor",
  rightLabel = "Widgets & Sources",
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
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [storedRatio, setStoredRatio] = useSplitRatio(storageKey, defaultRatio, minRatio, maxRatio);
  const [internalMaximize, setInternalMaximize] = useState<PaneMaximize>("split");
  const [internalMobilePane, setInternalMobilePane] = useState<MobilePane>("left");
  const [dragging, setDragging] = useState(false);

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
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
    updateFromClientX(event.clientX);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    updateFromClientX(event.clientX);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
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

  const showLeftDesktop = maximize !== "right";
  const showRightDesktop = maximize !== "left";
  const showHandleDesktop = maximize === "split";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--wash)]">
      {/* Mobile / Narrow Segmented Switcher (< lg) */}
      <div
        role="tablist"
        aria-label="Workspace panes"
        className="flex shrink-0 items-center gap-1 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-2 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "left"}
          onClick={() => setMobilePane("left")}
          className={cn(
            "flex h-8 flex-1 items-center justify-center gap-2 rounded-[7px] border text-[13px] font-medium transition-colors duration-[140ms]",
            mobilePane === "left"
              ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
              : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]",
          )}
        >
          <span>{leftLabel}</span>
          {leftBadge !== null && leftBadge !== 0 ? (
            <span className="font-mono text-[11px] opacity-75">{leftBadge}</span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "right"}
          onClick={() => setMobilePane("right")}
          className={cn(
            "flex h-8 flex-1 items-center justify-center gap-2 rounded-[7px] border text-[13px] font-medium transition-colors duration-[140ms]",
            mobilePane === "right"
              ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
              : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)]",
          )}
        >
          <span>{rightLabel}</span>
          {rightBadge !== null && rightBadge !== 0 ? (
            <span className="font-mono text-[11px] opacity-75">{rightBadge}</span>
          ) : null}
        </button>
      </div>

      {/* Two Framed Panes + Draggable Gutter */}
      <div
        ref={containerRef}
        data-split-ratio={ratio}
        data-pane-maximize={maximize}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 flex-col p-2 lg:flex-row lg:p-2.5",
          dragging && "select-none",
        )}
      >
        {/* LEFT PANE */}
        <section
          aria-label={leftLabel}
          data-pane="left"
          style={
            maximize === "split"
              ? { flexBasis: `${ratio}%` }
              : maximize === "left"
                ? { flexBasis: "100%" }
                : undefined
          }
          className={cn(
            "min-h-0 min-w-0 flex-col overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--paper)]",
            mobilePane === "left" ? "flex flex-1" : "hidden",
            showLeftDesktop ? "lg:flex" : "lg:hidden",
            maximize === "split" ? "lg:shrink-0 lg:grow-0" : "lg:flex-1",
          )}
        >
          <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--paper)] px-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">{leftHeader}</div>
            <button
              type="button"
              aria-label={maximize === "left" ? "Restore split view" : "Maximize tutor pane"}
              title={maximize === "left" ? "Restore split view" : "Maximize tutor pane"}
              onClick={() => setMaximize(maximize === "left" ? "split" : "left")}
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--muted)] transition-colors duration-[140ms] hover:bg-[var(--wash)] hover:text-[var(--ink)] lg:inline-flex"
            >
              {maximize === "left" ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {left}
          </div>
        </section>

        {/* RESIZE HANDLE (Desktop only when split) */}
        {showHandleDesktop ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize tutor and widget panes"
            aria-valuenow={ratio}
            aria-valuemin={minRatio}
            aria-valuemax={maxRatio}
            tabIndex={0}
            title="Drag to resize · Double-click for 50/50 · Arrow keys to nudge"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => setDragging(false)}
            onDoubleClick={() => setRatio(50)}
            onKeyDown={handleKeyDown}
            className="group relative hidden w-3 shrink-0 cursor-col-resize select-none items-center justify-center focus-visible:outline-none lg:flex"
          >
            {/* Subtle vertical track line */}
            <span
              className={cn(
                "h-14 w-[3px] rounded-full transition-all duration-[140ms]",
                dragging
                  ? "h-24 w-[4px] bg-[var(--blue)]"
                  : "bg-[var(--line)] group-hover:h-20 group-hover:bg-[var(--ink)] group-focus-visible:bg-[var(--blue)]",
              )}
            />
            <GripVertical
              className={cn(
                "pointer-events-none absolute h-3.5 w-3.5 text-[var(--muted)] transition-opacity",
                dragging ? "opacity-0" : "opacity-0 group-hover:opacity-100",
              )}
              aria-hidden="true"
            />
            {dragging ? (
              <span
                aria-live="polite"
                className="pointer-events-none absolute top-3 z-20 whitespace-nowrap rounded-[6px] bg-[var(--fill)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--on-fill)] shadow-sm"
              >
                {ratio}% · {100 - ratio}%
              </span>
            ) : null}
          </div>
        ) : null}

        {/* RIGHT PANE */}
        <section
          aria-label={rightLabel}
          data-pane="right"
          className={cn(
            "min-h-0 min-w-0 flex-col overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--paper)]",
            mobilePane === "right" ? "flex flex-1" : "hidden",
            showRightDesktop ? "lg:flex lg:flex-1" : "lg:hidden",
          )}
        >
          <div className="flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--paper)] px-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">{rightHeader}</div>
            <button
              type="button"
              aria-label={maximize === "right" ? "Restore split view" : "Maximize widget pane"}
              title={maximize === "right" ? "Restore split view" : "Maximize widget pane"}
              onClick={() => setMaximize(maximize === "right" ? "split" : "right")}
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--muted)] transition-colors duration-[140ms] hover:bg-[var(--wash)] hover:text-[var(--ink)] lg:inline-flex"
            >
              {maximize === "right" ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {right}
          </div>
        </section>
      </div>
    </div>
  );
}
