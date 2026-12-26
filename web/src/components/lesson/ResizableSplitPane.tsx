"use client";

// Two 14px-radius Liquid Glass panes with a 6px draggable divider on desktop (>= 900px).
// Below 900px, collapses cleanly to a single column in mobile reading order
// (lead -> left picture -> right words -> footer actions) with zero JS or tabs.
// Split width persists in localStorage via useSyncExternalStore so SSR and hydration always match.
// Zero @/lib/cn, zero lucide-react, and zero ratio readout text.

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { CHAT, PICTURE, SPLITTER } from "@/copy/glass/lesson";

export const SPLIT_STORAGE_KEY = "diversified-split-ratio";
export const SPLIT_DEFAULT = 50;
export const SPLIT_RESET = 50;
export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;

export type PaneMaximize = "split" | "left" | "right";
export type FooterPane = "left" | "right";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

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
  /** Optional title/story block shown above `right` on desktop (>= 900px) and FIRST above `left` on phones (< 900px). */
  lead?: ReactNode;
  left: ReactNode;
  right: ReactNode;
  /** Actions and composer: docked at the bottom of `footerPane` on desktop (>= 900px), ordered last on phones (< 900px). */
  footer?: ReactNode;
  /** Which pane hosts the docked footer on desktop (defaults to right: Words/Tutor pane). */
  footerPane?: FooterPane;
  storageKey?: string;
  /** Desktop pane mode: side-by-side split, left maximized, or right maximized. */
  maximize?: PaneMaximize;
  /** Accessible landmark label for the left pane (defaults to PICTURE.regionLabel; pass null to omit). */
  leftRegionLabel?: string | null;
  /** Accessible landmark label for the right pane (defaults to CHAT.regionLabel; pass null to omit). */
  rightRegionLabel?: string | null;
  /** Ref forwarded to the left pane `<section>`. */
  leftRef?: Ref<HTMLElement>;
  /** Extra classes on the left pane `<section>`. */
  leftClassName?: string;
  /** Surface styling for the left pane (`"pane"` draws a 14px Liquid Glass card; `"none"` lets a child like VisualPane own it). */
  leftSurface?: "pane" | "none";
  /** Desktop vertical alignment of the left pane: `stretch` fills the height, `center` hugs its content and sits mid-height, `start` hugs its content and sits at the top (level with the right pane). */
  leftAlign?: "stretch" | "center" | "start";
  /** Ref forwarded to the right pane's scrollable content area on desktop. */
  rightScrollRef?: Ref<HTMLDivElement>;
  /** Extra classes on the outer split container. */
  className?: string;
}

export function ResizableSplitPane({
  lead,
  left,
  right,
  footer,
  footerPane = "right",
  storageKey = SPLIT_STORAGE_KEY,
  maximize = "split",
  leftRegionLabel = PICTURE.regionLabel,
  rightRegionLabel = CHAT.regionLabel,
  leftRef,
  leftClassName,
  leftSurface = "pane",
  leftAlign = "stretch",
  rightScrollRef,
  className,
}: ResizableSplitPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const ratio = useSyncExternalStore(
    subscribeRatio,
    () => memoryRatios.get(storageKey) ?? readStoredRatio(storageKey) ?? SPLIT_DEFAULT,
    serverRatio,
  );

  const setRatio = useCallback(
    (next: number) => writeStoredRatio(clampRatio(next), storageKey),
    [storageKey],
  );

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

  const hasLead = lead !== undefined && lead !== null && lead !== false;
  const hideLeftDesktop = maximize === "right";
  const hideRightDesktop = maximize === "left";
  const hideHandleDesktop = maximize !== "split";
  const hideFooterDesktop = footerPane === "right" ? hideRightDesktop : hideLeftDesktop;

  const footerSlot = footer ? (
    <div
      data-pane="footer"
      className={cx(
        hasLead ? "max-[899px]:order-4" : "sticky bottom-0 z-20 shrink-0 pt-1",
        "min-[900px]:static min-[900px]:z-10 min-[900px]:shrink-0 min-[900px]:pt-0",
        "min-[900px]:[&_.pl-bar]:static! min-[900px]:[&_.pl-bar]:bg-none! min-[900px]:[&_.pl-bar]:bg-transparent! min-[900px]:[&_.pl-bar]:px-3.5! min-[900px]:[&_.pl-bar]:pb-3! min-[900px]:[&_.pl-bar]:pt-1.5!",
        hideFooterDesktop && "min-[900px]:hidden",
      )}
    >
      {footer}
    </div>
  ) : null;

  return (
    <div
      ref={containerRef}
      style={{ "--left-pane-width": `${ratio}%` } as CSSProperties}
      className={cx(
        "relative flex min-h-0 min-w-0 flex-1 flex-col",
        "min-[900px]:flex-row min-[900px]:gap-0 min-[900px]:overflow-hidden min-[900px]:p-[var(--pane-gap)]",
        dragging && "select-none",
        className,
      )}
    >
      <section
        ref={leftRef}
        aria-label={leftRegionLabel ?? undefined}
        data-pane="left"
        className={cx(
          hasLead ? "max-[899px]:order-2" : "shrink-0",
          "relative flex min-w-0 flex-col",
          leftSurface === "pane"
            ? "lg-glass-card rounded-[var(--pane-radius)] border border-[var(--rule)] forced-colors:border-[CanvasText]"
            : "min-[900px]:rounded-[var(--pane-radius)]",
          hideLeftDesktop
            ? "min-[900px]:hidden!"
            : maximize === "left"
              ? "min-[900px]:flex! min-[900px]:h-full! min-[900px]:min-h-0 min-[900px]:w-auto! min-[900px]:flex-1 min-[900px]:basis-auto min-[900px]:overflow-hidden"
              : cx(
                  "min-[900px]:flex! min-[900px]:min-h-0 min-[900px]:w-auto! min-[900px]:shrink-0 min-[900px]:grow-0 min-[900px]:basis-[var(--left-pane-width)] min-[900px]:overflow-hidden",
                  leftAlign === "center"
                    ? "min-[900px]:h-auto! min-[900px]:max-h-full min-[900px]:self-center"
                    : leftAlign === "start"
                      ? "min-[900px]:h-auto! min-[900px]:max-h-full min-[900px]:self-start"
                      : "min-[900px]:h-full!",
                ),
          leftClassName,
        )}
      >
        {footerPane === "left" && footerSlot ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{left}</div>
            {footerSlot}
          </>
        ) : (
          left
        )}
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
        className={cx(
          "group relative hidden w-[var(--pane-gap)] shrink-0 cursor-col-resize select-none items-center justify-center before:absolute before:inset-y-0 before:-inset-x-2 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
          hideHandleDesktop ? "min-[900px]:hidden" : "min-[900px]:flex",
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            "w-[3px] rounded-full transition-[height,width,opacity,background-color] duration-200 motion-reduce:transition-none",
            dragging
              ? "h-24 w-[4px] bg-[var(--blue)] opacity-100"
              : "h-8 bg-[var(--line)] opacity-60 group-hover:h-16 group-hover:bg-[var(--ink)] group-hover:opacity-90 group-focus-visible:h-16 group-focus-visible:w-[4px] group-focus-visible:bg-[var(--blue)] group-focus-visible:opacity-100",
          )}
        />
      </div>

      <section
        aria-label={rightRegionLabel ?? undefined}
        data-pane="right"
        className={cx(
          "lg-glass-card forced-colors:border-[CanvasText]",
          hasLead
            ? "max-[899px]:contents max-[899px]:before:hidden"
            : "relative flex min-w-0 shrink-0 flex-col rounded-[var(--pane-radius)] border border-[var(--rule)]",
          "min-[900px]:relative min-[900px]:h-full min-[900px]:min-h-0 min-[900px]:min-w-0 min-[900px]:flex-col min-[900px]:overflow-hidden min-[900px]:rounded-[var(--pane-radius)] min-[900px]:border min-[900px]:border-[var(--rule)]",
          hideRightDesktop
            ? "min-[900px]:hidden!"
            : "min-[900px]:flex! min-[900px]:flex-1 min-[900px]:shrink",
        )}
      >
        <div
          ref={rightScrollRef}
          className={cx(
            "studio-scroll",
            hasLead ? "max-[899px]:contents" : "flex min-h-0 flex-1 flex-col",
            "min-[900px]:flex min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:flex-col min-[900px]:overflow-y-auto",
          )}
        >
          {hasLead ? (
            <div className="max-[899px]:order-1 min-[900px]:shrink-0">{lead}</div>
          ) : null}
          <div className={cx(hasLead ? "max-[899px]:order-3" : undefined, "min-[900px]:flex-1")}>
            {right}
          </div>
        </div>
        {footerPane === "right" ? footerSlot : null}
      </section>
    </div>
  );
}
