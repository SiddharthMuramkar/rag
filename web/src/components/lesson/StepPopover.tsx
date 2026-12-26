"use client";

// Floating Liquid Glass list of steps for a lesson or practice.
// Done steps show an emerald check, the active step shows a blue dot + halo ring,
// and wrap-up/decision entries show a flag until active or complete.
// Keyboard: Escape closes and restores focus to anchorRef; ArrowUp/ArrowDown/Home/End
// move focus across enabled step rows; Tab closes so focus moves on naturally.

import { Check, Flag } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { LADDER, STEPS } from "@/copy/glass/lesson";
import { cn } from "@/lib/cn";
import type { Place } from "@/lib/lessonMemory";

export type StepStatus = "done" | "current" | "available" | "future";

export interface StepPopoverPage {
  place: Place;
  /** Accessible or fallback label (e.g. "Go to step 1: Where revenue comes from"). */
  label: string;
  /** Optional display title for the row; falls back to `label`. */
  title?: string;
  done: boolean;
  /** Optional lock flag when a step is not open yet. */
  disabled?: boolean;
}

export interface StepPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef?: RefObject<HTMLElement | null>;
  pages: ReadonlyArray<StepPopoverPage>;
  at: Place;
  onGo: (to: Place) => void;
  /** Optional popover heading and nav label (defaults to "Lesson steps"). */
  pagesLabel?: string;
  /** Optional lesson or practice title shown as a calm subtitle inside the popover. */
  lessonTitle?: string | null;
  /** Optional id for the dialog element (pairs with trigger's aria-controls). */
  id?: string;
  /** Disables step navigation while an action is in progress. */
  busy?: boolean;
  /** Optional wrap-up shortcut when wrap-up isn't already listed in `pages`. */
  onJumpWrapUp?: () => void;
}

export function pageStatus(page: StepPopoverPage, at: Place): StepStatus {
  if (page.place === at) return "current";
  if (page.done) return "done";
  if (page.disabled) return "future";
  return "available";
}

export function stepDisplayTitle(page: StepPopoverPage): string {
  const explicit = page.title?.trim();
  if (explicit) return explicit;
  const stripped = page.label.replace(/^Go to step \d+:\s*/i, "").trim();
  return stripped || page.label;
}

function enabledButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
}

function computeAnchor(anchorEl: HTMLElement | null | undefined): { top: number; left: number } {
  if (typeof window === "undefined") return { top: 58, left: 12 };
  const width = Math.min(340, Math.max(240, window.innerWidth - 24));
  const rect = anchorEl?.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.bottom === 0 && rect.right === 0)) {
    return { top: 58, left: Math.max(12, window.innerWidth - width - 12) };
  }
  return {
    top: Math.max(58, rect.bottom + 8),
    left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
  };
}

export function StepPopover({
  open,
  onClose,
  anchorRef,
  pages,
  at,
  onGo,
  pagesLabel = STEPS.listLabel,
  lessonTitle = null,
  id,
  busy = false,
  onJumpWrapUp,
}: StepPopoverProps) {
  const generatedId = useId();
  const headingId = useId();
  const dialogId = id ?? generatedId;
  const positionRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isVisible = open && pages.length > 0;
  const totalCount = pages.length;
  const completedCount = pages.filter((page) => page.done).length;
  const hasWrapUpEntry = pages.some((page) => page.place === 4);
  const showWrapUpAction = Boolean(onJumpWrapUp) && !hasWrapUpEntry && at !== 4;

  const applyPosition = useCallback(() => {
    const node = positionRef.current;
    if (!node) return;
    const pos = computeAnchor(anchorRef?.current);
    node.style.top = `${pos.top}px`;
    node.style.left = `${pos.left}px`;
  }, [anchorRef]);

  const setPositionNode = useCallback(
    (node: HTMLDivElement | null) => {
      positionRef.current = node;
      if (node) {
        const pos = computeAnchor(anchorRef?.current);
        node.style.top = `${pos.top}px`;
        node.style.left = `${pos.left}px`;
      }
    },
    [anchorRef],
  );

  const close = useCallback(
    (restoreFocus: boolean) => {
      onClose();
      if (restoreFocus) {
        anchorRef?.current?.focus();
      }
    },
    [onClose, anchorRef],
  );

  // Move focus into the dialog once when it opens (without stealing focus on parent re-renders).
  useEffect(() => {
    if (!isVisible) return;
    const current =
      popoverRef.current?.querySelector<HTMLButtonElement>(
        'button[aria-current="step"]:not([disabled])',
      ) ?? enabledButtons(popoverRef.current)[0];
    if (current) {
      current.focus();
    } else {
      popoverRef.current?.focus();
    }
  }, [isVisible]);

  // Dismiss on outside pointerdown or Escape, and keep anchor alignment synced on resize/scroll.
  useEffect(() => {
    if (!isVisible) return;
    applyPosition();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !anchorRef?.current?.contains(target)) {
        close(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", applyPosition);
    window.addEventListener("scroll", applyPosition, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", applyPosition);
      window.removeEventListener("scroll", applyPosition, true);
    };
  }, [isVisible, anchorRef, applyPosition, close]);

  function handleListKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      close(false);
      return;
    }
    const buttons = enabledButtons(popoverRef.current);
    if (buttons.length === 0) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const targets: Record<string, number> = {
      ArrowDown: index < 0 ? 0 : (index + 1) % buttons.length,
      ArrowUp: index <= 0 ? buttons.length - 1 : index - 1,
      Home: 0,
      End: buttons.length - 1,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  if (!isVisible || typeof document === "undefined") return null;

  return createPortal(
    <div ref={setPositionNode} className="fixed z-50" style={{ top: 58, left: 12 }}>
      <div
        ref={popoverRef}
        id={dialogId}
        role="dialog"
        aria-labelledby={headingId}
        data-testid="step-popover"
        tabIndex={-1}
        onKeyDown={handleListKeyDown}
        className="lg-glass-popover w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[18px] p-2.5 text-[var(--ink)] focus:outline-none"
      >
        <div className="px-2 pb-2 pt-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id={headingId} className="text-[13.5px] font-semibold text-[var(--ink)]">
              {pagesLabel}
            </h2>
            <span className="text-[11.5px] tabular-nums text-[var(--muted)]">
              {completedCount} of {totalCount}
            </span>
          </div>
          {lessonTitle ? (
            <p data-course-content="" className="mt-0.5 truncate text-[12px] text-[var(--muted)]">
              {lessonTitle}
            </p>
          ) : null}
        </div>

        <hr className="lg-glass-divider mb-2" />

        <nav aria-label={pagesLabel}>
          <ol className="studio-scroll flex max-h-[340px] flex-col gap-0.5 overflow-y-auto">
            {pages.map((page, index) => {
              const status = pageStatus(page, at);
              const isCurrent = status === "current";
              const isCurrentDone = isCurrent && page.done;
              const disabled = status === "future" || busy;
              const title = stepDisplayTitle(page);
              return (
                <li key={page.place}>
                  <button
                    type="button"
                    data-step-place={page.place}
                    data-step-status={status}
                    aria-current={isCurrent ? "step" : undefined}
                    disabled={disabled}
                    onClick={() => {
                      close(true);
                      if (!isCurrent) onGo(page.place);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-[background-color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                      isCurrent
                        ? "lg-glass-tile-active"
                        : "border border-transparent enabled:cursor-pointer enabled:hover:bg-[var(--glass-tile-hover)]",
                      disabled && "cursor-not-allowed opacity-55",
                    )}
                  >
                    <StepMarker
                      place={page.place}
                      index={index}
                      status={status}
                      isCompleted={isCurrentDone}
                    />
                    <span
                      data-course-content=""
                      className="min-w-0 flex-1 pt-0.5 text-[13px] font-medium leading-snug text-[var(--ink)]"
                    >
                      {title}
                    </span>
                    {isCurrent ? (
                      <span className="mt-0.5 shrink-0 text-[11px] font-medium text-[var(--blue)]">
                        {isCurrentDone ? `${STEPS.done} · ${STEPS.now}` : STEPS.now}
                      </span>
                    ) : status === "done" ? (
                      <span className="sr-only">{STEPS.done}</span>
                    ) : status === "future" ? (
                      <span className="sr-only">{STEPS.notYet}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {showWrapUpAction ? (
          <div className="lg-glass-divider mt-2 border-t pt-2">
            <button
              type="button"
              data-testid="step-popover-wrap-up"
              disabled={busy}
              onClick={() => {
                close(true);
                onJumpWrapUp?.();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                busy
                  ? "cursor-not-allowed opacity-55"
                  : "cursor-pointer hover:bg-[var(--glass-tile-hover)]",
              )}
            >
              <span
                aria-hidden="true"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--muted)]"
              >
                <Flag className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-[var(--ink)]">
                {LADDER.jumpWrapUp}
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

function StepMarker({
  place,
  index,
  status,
  isCompleted = false,
}: {
  place: Place;
  index: number;
  status: StepStatus;
  isCompleted?: boolean;
}) {
  if (status === "done" || isCompleted) {
    return (
      <span
        aria-hidden="true"
        data-step-marker="done"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
      >
        <Check className="size-3.5" strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "current") {
    return (
      <span
        aria-hidden="true"
        data-step-marker="current"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] ring-1 ring-[var(--blue)]/35"
      >
        <span className="size-2 rounded-full bg-[var(--blue)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      data-step-marker={place === 4 ? "wrap-up" : "number"}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]"
    >
      {place === 4 ? <Flag className="size-3.5" /> : index + 1}
    </span>
  );
}

export default StepPopover;
