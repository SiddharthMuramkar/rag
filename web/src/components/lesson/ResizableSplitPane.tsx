"use client";

// Two panes with a thin draggable bar between them (lg and up).
// Below lg the panes stack: explanation, then picture, then the footer
// (actions and composer), which stays pinned to the bottom of the screen.
// The width is kept in localStorage and read through useSyncExternalStore: the
// server render and hydration both use the default, so hydration always matches.
// No ratio or percent text is ever shown.

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { CHAT, PICTURE, SPLITTER } from "@/copy/lesson";

export const SPLIT_STORAGE_KEY = "diversified-split-ratio";
export const SPLIT_DEFAULT = 48;
export const SPLIT_RESET = 50;
export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;

export function clampRatio(value: number, min = SPLIT_MIN, max = SPLIT_MAX): number {
  if (!Number.isFinite(value)) return SPLIT_DEFAULT;
  return Math.round(Math.min(max, Math.max(min, value)));
}

export function readStoredRatio(key = SPLIT_STORAGE_KEY): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampRatio(parsed) : null;
  } catch {
    return null; // Storage blocked: the default width stays.
  }
}

// Widths kept only for this visit when the browser refuses to store them.
const memoryRatios = new Map<string, number>();
const ratioListeners = new Set<() => void>();

function writeStoredRatio(ratio: number, key: string): void {
  try {
    window.localStorage.setItem(key, String(ratio));
    memoryRatios.delete(key);
  } catch {
    memoryRatios.set(key, ratio); // Storage blocked: the width still applies for this visit.
  }
  ratioListeners.forEach((listener) => listener());
}

function subscribeRatio(listener: () => void): () => void {
  ratioListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    ratioListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const serverRatio = () => SPLIT_DEFAULT;

export interface ResizableSplitPaneProps {
  left: ReactNode;
  right: ReactNode;
  /** Actions and composer: float over the left pane on lg, pinned below the stack on small screens. */
  footer?: ReactNode;
  storageKey?: string;
}

export function ResizableSplitPane({ left, right, footer, storageKey = SPLIT_STORAGE_KEY }: ResizableSplitPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const ratio = useSyncExternalStore(
    subscribeRatio,
    () => memoryRatios.get(storageKey) ?? readStoredRatio(storageKey) ?? SPLIT_DEFAULT,
    serverRatio,
  );

  const setRatio = useCallback((next: number) => writeStoredRatio(clampRatio(next), storageKey), [storageKey]);

  function updateFromClientX(clientX: number) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    setRatio(((clientX - rect.left) / rect.width) * 100);
  }

  function stopDragging() {
    draggingRef.current = false;
    setDragging(false);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draggingRef.current = true;
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (draggingRef.current) updateFromClientX(event.clientX);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    stopDragging();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 2;
    const next: Record<string, number> = {
      ArrowLeft: ratio - step,
      ArrowRight: ratio + step,
      Home: SPLIT_MIN,
      End: SPLIT_MAX,
      Enter: SPLIT_RESET,
      " ": SPLIT_RESET,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setRatio(target);
  }

  return (
    <div
      ref={containerRef}
      style={{ "--left-pane-width": `${ratio}%` } as CSSProperties}
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 pt-1.5",
        "lg:flex-row lg:gap-0 lg:overflow-hidden",
        dragging && "select-none",
      )}
    >
      <section
        aria-label={CHAT.regionLabel}
        data-pane="left"
        className="relative flex min-w-0 shrink-0 flex-col rounded-[16px] bg-[var(--pane)] shadow-[inset_0_0_0_1px_var(--rule)] lg:min-h-0 lg:shrink-0 lg:grow-0 lg:basis-[var(--left-pane-width)] lg:overflow-hidden"
      >
        {left}
      </section>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={SPLITTER.label}
        aria-valuenow={ratio}
        aria-valuemin={SPLIT_MIN}
        aria-valuemax={SPLIT_MAX}
        tabIndex={0}
        data-testid="split-handle"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={stopDragging}
        onDoubleClick={() => {
          stopDragging();
          setRatio(SPLIT_RESET);
        }}
        onKeyDown={handleKeyDown}
        className="group relative hidden w-[10px] shrink-0 cursor-col-resize select-none items-center justify-center before:absolute before:inset-y-0 before:-inset-x-2 before:content-[''] focus-visible:outline-none lg:flex"
      >
        <span
          aria-hidden="true"
          className={cn(
            "w-[3px] rounded-full transition-[height,width,opacity,background-color] duration-200 motion-reduce:transition-none",
            dragging
              ? "h-24 w-[4px] bg-[var(--blue)] opacity-100"
              : "h-8 bg-[var(--line)] opacity-60 group-hover:h-16 group-hover:bg-[var(--ink)] group-hover:opacity-90 group-focus-visible:h-16 group-focus-visible:w-[4px] group-focus-visible:bg-[var(--blue)] group-focus-visible:opacity-100",
          )}
        />
      </div>

      <section
        aria-label={PICTURE.regionLabel}
        data-pane="right"
        className="relative flex min-w-0 shrink-0 flex-col rounded-[16px] bg-[var(--pane)] shadow-[inset_0_0_0_1px_var(--rule)] lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-hidden"
      >
        {right}
      </section>

      {footer ? (
        <div
          data-pane="footer"
          className={cn(
            "sticky bottom-0 z-20 shrink-0 pt-1",
            "lg:absolute lg:bottom-5 lg:left-5 lg:w-[calc(var(--left-pane-width)-2rem)] lg:pt-0",
          )}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}
