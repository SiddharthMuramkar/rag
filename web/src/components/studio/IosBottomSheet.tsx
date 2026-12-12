"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import { triggerHaptic } from "@/lib/ios/haptics";
import { useIosScrollLock } from "@/lib/ios/useIosScrollLock";

/**
 * SSR-safe media query hook backed by `useSyncExternalStore` (server snapshot returns `defaultMatches`,
 * default `false`, preventing React 19 hydration mismatches).
 */
export function useMediaQuery(query: string, defaultMatches = false): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mql = window.matchMedia(query);
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", onStoreChange);
        return () => mql.removeEventListener("change", onStoreChange);
      }
      mql.addListener(onStoreChange);
      return () => mql.removeListener(onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return defaultMatches;
    }
    return window.matchMedia(query).matches;
  }, [defaultMatches, query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => defaultMatches);
}

export interface IosBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  id?: string;
  detents?: ReadonlyArray<"medium" | "large">;
  initialDetent?: "medium" | "large";
  keepMounted?: boolean;
  role?: "dialog" | "alertdialog";
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

type Detent = "medium" | "large";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const DISMISS_DISTANCE_PX = 96;
const DISMISS_VELOCITY_PX_MS = 0.5;
const DETENT_STEP_DISTANCE_PX = 56;
const DETENT_STEP_VELOCITY_PX_MS = 0.45;
const LARGE_DISMISS_DISTANCE_PX = 180;
const LARGE_DISMISS_VELOCITY_PX_MS = 0.75;

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

function resolveDetent(
  detents: ReadonlyArray<Detent>,
  preferred?: Detent,
): Detent {
  if (preferred && detents.includes(preferred)) return preferred;
  return detents[0] ?? "medium";
}

function detentMaxHeight(detent: Detent): string {
  return detent === "large"
    ? "calc(var(--vvh, 100dvh) * 0.92)"
    : "calc(var(--vvh, 100dvh) * 0.56)";
}

/**
 * Shared iOS 26 Liquid Glass detent bottom sheet:
 * - Medium (56%) & large (92%) detents of `var(--vvh, 100dvh)` with `rounded-t-[28px]`.
 * - 36×5px grabber inside a 44px drag zone with velocity-aware swipe-down dismiss & detent snapping.
 * - `.lg-scrim`, ref-counted `useIosScrollLock`, Tab/Shift+Tab focus trap, Escape focus restore.
 * - Safe-area bottom padding (`pb-[calc(16px+var(--safe-bottom))]`).
 * - Applies `hidden` (`display: none`) when closed for Safari 26 Liquid Glass edge-sampling hygiene,
 *   while supporting `keepMounted` (e.g. `SourcesSheet` `#evidence-drawer`).
 */
export function IosBottomSheet({
  open,
  onClose,
  title,
  subtitle,
  closeLabel,
  id,
  detents = ["medium", "large"],
  initialDetent,
  keepMounted = false,
  role = "dialog",
  footer,
  className,
  children,
}: IosBottomSheetProps): ReactElement | null {
  const titleId = useId();
  const subtitleId = useId();
  const normalizedDetents: ReadonlyArray<Detent> =
    detents.length > 0 ? detents : ["medium", "large"];
  const defaultDetent = resolveDetent(normalizedDetents, initialDetent);
  const canSwitchDetent =
    normalizedDetents.includes("medium") && normalizedDetents.includes("large");

  const [detent, setDetent] = useState<Detent>(defaultDetent);
  const [prevOpen, setPrevOpen] = useState(open);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);

  // Reset detent & drag offset synchronously on closed -> open transition (React-recommended pattern).
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setDetent(defaultDetent);
      setDragOffsetY(0);
      setDragging(false);
    }
  }

  const sheetRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    lastY: number;
    lastTime: number;
    moved: boolean;
  } | null>(null);

  useIosScrollLock(open);

  const restoreFocus = useCallback(() => {
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && typeof prev.focus === "function" && prev.isConnected) {
      prev.focus();
    }
  }, []);

  const handleClose = useCallback(() => {
    triggerHaptic("impact_light");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusInitial = () => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = getFocusableElements(sheet);
      if (focusables.length > 0) {
        focusables[0]?.focus();
      } else {
        sheet.focus();
      }
    };
    const rafId = window.requestAnimationFrame(focusInitial);

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handleClose();
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleGlobalKeyDown);
      restoreFocus();
    };
  }, [open, handleClose, restoreFocus]);

  const handleSheetKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handleClose();
        return;
      }
      if (event.key !== "Tab") return;

      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = getFocusableElements(sheet);
      if (focusables.length === 0) {
        event.preventDefault();
        sheet.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !sheet.contains(active)) {
          event.preventDefault();
          last?.focus();
        }
      } else if (!active || active === last || !sheet.contains(active)) {
        event.preventDefault();
        first?.focus();
      }
    },
    [handleClose],
  );

  const handleGrabberPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("button:not([data-ios-grabber-toggle]), a, input, textarea, select")) {
        return;
      }
      const now = Date.now();
      dragStateRef.current = {
        pointerId: event.pointerId,
        startY: event.clientY,
        startTime: now,
        lastY: event.clientY,
        lastTime: now,
        moved: false,
      };
      setDragging(true);
    },
    [],
  );

  const handleGrabberPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      const dy = event.clientY - state.startY;
      if (!state.moved && Math.abs(dy) > 4) {
        state.moved = true;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic test events or non-capturable pointers safely skip capture.
        }
      }
      state.lastY = event.clientY;
      state.lastTime = Date.now();

      if (dy >= 0) {
        setDragOffsetY(dy);
      } else if (canSwitchDetent && detent === "medium") {
        // Gentle upward rubber-band before snapping to large detent.
        setDragOffsetY(Math.max(-72, Math.round(dy * 0.45)));
      } else {
        setDragOffsetY(Math.max(-24, Math.round(dy * 0.2)));
      }
    },
    [canSwitchDetent, detent],
  );

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      dragStateRef.current = null;
      setDragging(false);
      setDragOffsetY(0);

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore capture release errors in synthetic events.
      }

      const endTime = Date.now();
      const totalDy = event.clientY - state.startY;
      const elapsedMs = Math.max(1, endTime - state.startTime);
      const velocityY = totalDy / elapsedMs; // px/ms

      // Upward swipe expands medium -> large
      if (
        canSwitchDetent &&
        detent === "medium" &&
        (totalDy < -DETENT_STEP_DISTANCE_PX || velocityY < -DETENT_STEP_VELOCITY_PX_MS)
      ) {
        setDetent("large");
        triggerHaptic("selection", { force: true });
        return;
      }

      // Downward swipe from large: snap to medium or dismiss on fast/deep flick
      if (canSwitchDetent && detent === "large") {
        if (
          totalDy >= LARGE_DISMISS_DISTANCE_PX ||
          velocityY > LARGE_DISMISS_VELOCITY_PX_MS
        ) {
          handleClose();
          return;
        }
        if (
          totalDy > DETENT_STEP_DISTANCE_PX ||
          velocityY > DETENT_STEP_VELOCITY_PX_MS
        ) {
          setDetent("medium");
          triggerHaptic("selection", { force: true });
          return;
        }
        return;
      }

      // Downward swipe from medium (or single-detent sheet): dismiss
      if (totalDy > DISMISS_DISTANCE_PX || velocityY > DISMISS_VELOCITY_PX_MS) {
        handleClose();
      }
    },
    [canSwitchDetent, detent, handleClose],
  );

  const toggleDetent = useCallback(() => {
    if (!canSwitchDetent) return;
    setDetent((prev) => (prev === "large" ? "medium" : "large"));
    triggerHaptic("selection", { force: true });
  }, [canSwitchDetent]);

  if (!open && !keepMounted) return null;

  const isExpandedLarge = detent === "large";
  const sheetStyle: React.CSSProperties = {
    maxHeight: detentMaxHeight(detent),
    ...(canSwitchDetent && isExpandedLarge ? { height: detentMaxHeight("large") } : {}),
    transform: dragOffsetY !== 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
    willChange: dragging ? "transform" : undefined,
  };

  return (
    <div
      hidden={!open}
      aria-hidden={!open ? "true" : undefined}
      data-ios-sheet-root=""
      className={cn(
        "fixed inset-0 z-[60] flex-col justify-end",
        open ? "flex" : "hidden pointer-events-none",
      )}
    >
      {/* Non-blurred coarse-pointer scrim (desktop frosted 4px blur via .lg-scrim) */}
      <div
        aria-hidden="true"
        data-testid="ios-sheet-scrim"
        onClick={handleClose}
        className="lg-scrim fixed inset-0 z-0 transition-opacity duration-200 motion-reduce:transition-none"
      />

      {/* Detent sheet panel */}
      <div
        ref={sheetRef}
        id={id}
        role={role}
        aria-modal={open ? "true" : undefined}
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        hidden={!open}
        data-detent={detent}
        data-ios-bottom-sheet=""
        onKeyDown={handleSheetKeyDown}
        style={sheetStyle}
        className={cn(
          "lg-glass-sheet relative z-10 w-full flex-col overflow-hidden rounded-t-[28px] text-[var(--ink)] outline-none",
          open ? "flex" : "hidden",
          "pl-[var(--safe-left)] pr-[var(--safe-right)] pb-[calc(16px+var(--safe-bottom))]",
          !dragging &&
            "transition-[transform,max-height,height] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
          className,
        )}
      >
        {/* 44px drag handle zone with 36x5px iOS grabber */}
        <div
          data-testid="ios-sheet-drag-handle"
          onPointerDown={handleGrabberPointerDown}
          onPointerMove={handleGrabberPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="flex min-h-[44px] shrink-0 touch-none flex-col items-center justify-start px-4 pt-2.5 pb-1 select-none"
        >
          {canSwitchDetent ? (
            <button
              type="button"
              data-ios-grabber-toggle=""
              aria-label={isExpandedLarge ? "Shrink sheet to medium height" : "Expand sheet to full height"}
              onClick={toggleDetent}
              className="flex h-6 w-16 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
            >
              <span
                aria-hidden="true"
                className="h-[5px] w-9 rounded-full bg-[var(--line-strong)]/70"
              />
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="mt-1 h-[5px] w-9 rounded-full bg-[var(--line-strong)]/70"
            />
          )}

          <div className="mt-1 flex w-full items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2
                id={titleId}
                className="truncate font-display text-[17px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]"
              >
                {title}
              </h2>
              {subtitle ? (
                <p
                  id={subtitleId}
                  className="mt-0.5 truncate text-[12.5px] leading-snug text-[var(--muted)]"
                >
                  {subtitle}
                </p>
              ) : null}
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              aria-label={closeLabel ?? `Close ${title}`}
              onClick={handleClose}
              className="lg-btn-icon -mr-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <hr className="lg-glass-divider shrink-0" />

        {/* Scrollable body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {children}
        </div>

        {/* Optional sticky footer */}
        {footer ? (
          <div className="shrink-0 border-t border-[var(--glass-divider)] px-4 pt-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
