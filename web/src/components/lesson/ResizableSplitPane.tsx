"use client";

// Two panes with a thin draggable bar between them (lg and up).
// Supports desktop maximize ("split" | "left" | "right") and optional mobile
// segmented tab switching ("Lesson" / "Visual") below lg.
// The width is kept in localStorage and read through useSyncExternalStore: the
// server render and hydration both use the default, so hydration always matches.
// No ratio or percent text is ever shown.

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
import { cn } from "@/lib/cn";
import { CHAT, PICTURE, SPLITTER } from "@/copy/lesson";

export const SPLIT_STORAGE_KEY = "diversified-split-ratio";
export const SPLIT_DEFAULT = 58;
export const SPLIT_RESET = 50;
export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;

export type PaneMaximize = "split" | "left" | "right";
export type MobilePane = "left" | "right";
export type FooterPane = "left" | "right";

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
  /** Actions and composer: float over the anchored pane on lg, pinned below on small screens. */
  footer?: ReactNode;
  /** Which pane hosts the floating footer on desktop and mobile (defaults to right: Tutor pane). */
  footerPane?: FooterPane;
  storageKey?: string;
  /** Desktop pane mode: side-by-side split, left maximized, or right maximized. */
  maximize?: PaneMaximize;
  /** When set alongside onMobilePaneChange, shows a Lesson / Visual segmented switcher below lg. */
  mobileActivePane?: MobilePane;
  onMobilePaneChange?: (pane: MobilePane) => void;
  leftTabLabel?: string;
  rightTabLabel?: string;
  /** Shows a subtle indicator dot on the mobile left tab when a visual is active. */
  leftHasContent?: boolean;
  /** Shows a subtle indicator dot on the mobile right tab when content is active. */
  rightHasContent?: boolean;
  /** Accessible landmark labels when mobile tabs are not active. */
  leftRegionLabel?: string;
  rightRegionLabel?: string;
}

export function ResizableSplitPane({
  left,
  right,
  footer,
  footerPane = "right",
  storageKey = SPLIT_STORAGE_KEY,
  maximize = "split",
  mobileActivePane,
  onMobilePaneChange,
  leftTabLabel = "Visual",
  rightTabLabel = "Lesson",
  leftHasContent = false,
  rightHasContent = false,
  leftRegionLabel = PICTURE.regionLabel,
  rightRegionLabel = CHAT.regionLabel,
}: ResizableSplitPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const baseId = useId();
  const leftTabId = `${baseId}-tab-left`;
  const rightTabId = `${baseId}-tab-right`;
  const leftPanelId = `${baseId}-panel-left`;
  const rightPanelId = `${baseId}-panel-right`;
  const leftTabRef = useRef<HTMLButtonElement>(null);
  const rightTabRef = useRef<HTMLButtonElement>(null);
  const ratio = useSyncExternalStore(
    subscribeRatio,
    () => memoryRatios.get(storageKey) ?? readStoredRatio(storageKey) ?? SPLIT_DEFAULT,
    serverRatio,
  );

  const setRatio = useCallback((next: number) => writeStoredRatio(clampRatio(next), storageKey), [storageKey]);

  const useMobileTabs = mobileActivePane !== undefined && Boolean(onMobilePaneChange);
  // Keep "Lesson" (the footer/tutor pane) first in the mobile tablist while Visual stays left on desktop.
  const tabOrder: readonly MobilePane[] = footerPane === "right" ? ["right", "left"] : ["left", "right"];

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

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: MobilePane) {
    const firstTab = tabOrder[0]!;
    const lastTab = tabOrder[1]!;
    let next: MobilePane | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      next = current === firstTab ? lastTab : firstTab;
    } else if (event.key === "Home") {
      next = firstTab;
    } else if (event.key === "End") {
      next = lastTab;
    }
    if (!next) return;
    event.preventDefault();
    onMobilePaneChange?.(next);
    (next === "left" ? leftTabRef : rightTabRef).current?.focus();
  }

  const hideLeftDesktop = maximize === "right";
  const hideRightDesktop = maximize === "left";
  const hideHandleDesktop = maximize !== "split";

  const hideLeftMobile = useMobileTabs && mobileActivePane === "right";
  const hideRightMobile = useMobileTabs && mobileActivePane === "left";

  const hideFooterMobile = footerPane === "right" ? hideRightMobile : hideLeftMobile;
  const hideFooterDesktop = footerPane === "right" ? hideRightDesktop : hideLeftDesktop;
  const footerMaximizedDesktop =
    (footerPane === "right" && maximize === "right") ||
    (footerPane === "left" && maximize === "left");

  const desktopFooterClasses = hideFooterDesktop
    ? "lg:hidden"
    : footerMaximizedDesktop
      ? "lg:absolute lg:bottom-5 lg:left-5 lg:z-20 lg:block lg:w-[calc(100%-2.5rem)] lg:pt-0"
      : footerPane === "right"
        ? "lg:absolute lg:bottom-5 lg:right-5 lg:z-20 lg:block lg:w-[calc(100%-var(--left-pane-width)-2.75rem)] lg:pt-0"
        : "lg:absolute lg:bottom-5 lg:left-5 lg:z-20 lg:block lg:w-[calc(var(--left-pane-width)-2rem)] lg:pt-0";

  return (
    <div
      ref={containerRef}
      style={{ "--left-pane-width": `${ratio}%` } as CSSProperties}
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col gap-2 px-2 pb-2 pt-1.5",
        useMobileTabs ? "overflow-hidden" : "overflow-y-auto",
        "lg:flex-row lg:gap-0 lg:overflow-hidden",
        dragging && "select-none",
      )}
    >
      {useMobileTabs ? (
        <div className="flex shrink-0 items-center justify-center px-1 lg:hidden">
          <div
            role="tablist"
            aria-label="Workspace view"
            className="lg-glass-segment grid w-full max-w-[280px] grid-cols-2 gap-0.5 rounded-full p-[3px]"
          >
            {tabOrder.map((pane) => {
              const isLeft = pane === "left";
              const selected = mobileActivePane === pane;
              const label = isLeft ? leftTabLabel : rightTabLabel;
              const hasDot = isLeft ? leftHasContent : rightHasContent;
              return (
                <button
                  key={pane}
                  ref={isLeft ? leftTabRef : rightTabRef}
                  id={isLeft ? leftTabId : rightTabId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={isLeft ? leftPanelId : rightPanelId}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onMobilePaneChange?.(pane)}
                  onKeyDown={(event) => handleTabKeyDown(event, pane)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[12.5px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                    selected
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                  )}
                >
                  <span>{label}</span>
                  {hasDot ? (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--blue)]"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <section
        id={useMobileTabs ? leftPanelId : undefined}
        role={useMobileTabs ? "tabpanel" : undefined}
        aria-labelledby={useMobileTabs ? leftTabId : undefined}
        aria-label={useMobileTabs ? undefined : leftRegionLabel}
        data-pane="left"
        className={cn(
          "relative flex min-w-0 flex-col rounded-[16px] border border-[var(--rule)] bg-[var(--pane)]",
          useMobileTabs ? "min-h-0 flex-1 overflow-hidden" : "shrink-0",
          hideLeftMobile && "hidden",
          hideLeftDesktop
            ? "lg:hidden"
            : maximize === "left"
              ? "lg:flex lg:min-h-0 lg:flex-1 lg:basis-auto lg:overflow-hidden"
              : "lg:flex lg:min-h-0 lg:shrink-0 lg:grow-0 lg:basis-[var(--left-pane-width)] lg:overflow-hidden",
        )}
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
        className={cn(
          "group relative hidden w-[10px] shrink-0 cursor-col-resize select-none items-center justify-center before:absolute before:inset-y-0 before:-inset-x-2 before:content-[''] focus-visible:outline-none",
          hideHandleDesktop ? "lg:hidden" : "lg:flex",
        )}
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
        id={useMobileTabs ? rightPanelId : undefined}
        role={useMobileTabs ? "tabpanel" : undefined}
        aria-labelledby={useMobileTabs ? rightTabId : undefined}
        aria-label={useMobileTabs ? undefined : rightRegionLabel}
        data-pane="right"
        className={cn(
          "relative flex min-w-0 flex-col rounded-[16px] border border-[var(--rule)] bg-[var(--pane)]",
          useMobileTabs ? "min-h-0 flex-1 overflow-hidden" : "shrink-0",
          hideRightMobile && "hidden",
          hideRightDesktop
            ? "lg:hidden"
            : "lg:flex lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-hidden",
        )}
      >
        {right}
      </section>

      {footer ? (
        <div
          data-pane="footer"
          className={cn(
            useMobileTabs ? "shrink-0 pt-0.5" : "sticky bottom-0 z-20 shrink-0 pt-1",
            hideFooterMobile && "hidden",
            desktopFooterClasses,
          )}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}
