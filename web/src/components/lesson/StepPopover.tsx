"use client";

// Header pill "Step 3 of 8" that opens a quiet glass list of the lesson's steps.
// Done steps show a check, steps already visited can be revisited, and steps
// the learner has not reached yet are disabled. Focus returns to the pill.

import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { Beat } from "@/generated/domain";
import { cn } from "@/lib/cn";
import { stepOf } from "@/copy/strings";
import { STEPS } from "@/copy/lesson";

export type StepStatus = "done" | "current" | "visited" | "future";

export interface StepPopoverProps {
  beats: readonly Beat[];
  currentBeatId: string;
  completedBeatIds: readonly string[];
  /** Steps the learner has already been on (from earlier turns). */
  visitedBeatIds: readonly string[];
  busy?: boolean;
  onJump: (beatId: string) => void;
}

export function stepStatus(
  beatId: string,
  currentBeatId: string,
  completed: ReadonlySet<string>,
  visited: ReadonlySet<string>,
): StepStatus {
  if (beatId === currentBeatId) return "current";
  if (completed.has(beatId)) return "done";
  if (visited.has(beatId)) return "visited";
  return "future";
}

function enabledButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
}

export function StepPopover({ beats, currentBeatId, completedBeatIds, visitedBeatIds, busy = false, onJump }: StepPopoverProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; left: number }>({ top: 58, left: 12 });
  const popoverId = useId();
  const headingId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const ordered = [...beats].sort((a, b) => a.order - b.order);
  const completed = new Set(completedBeatIds);
  const visited = new Set(visitedBeatIds);
  const currentIndex = Math.max(0, ordered.findIndex((beat) => beat.beat_id === currentBeatId));

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(320, Math.max(240, window.innerWidth - 24));
    setAnchor({
      top: Math.max(58, rect.bottom + 8),
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
    });
  }, []);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const current =
      popoverRef.current?.querySelector<HTMLButtonElement>('button[aria-current="step"]') ??
      enabledButtons(popoverRef.current)[0];
    current?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !popoverRef.current?.contains(target)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updateAnchor);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updateAnchor);
    };
  }, [open, close, updateAnchor]);

  function handleListKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      close(true);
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

  if (ordered.length === 0) return null;

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0 items-center">
      <button
        ref={triggerRef}
        type="button"
        data-testid="step-pill"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => {
          if (open) close(false);
          else {
            updateAnchor();
            setOpen(true);
          }
        }}
        className={cn(
          "lg-glass-pill inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium tabular-nums text-[var(--ink-2)] transition-[color,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none",
          open && "text-[var(--ink)]",
        )}
      >
        <span>{stepOf(currentIndex + 1, ordered.length)}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn("h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150", open && "rotate-180")}
        />
      </button>

      {open
        ? createPortal(
            <div className="fixed z-50" style={{ top: anchor.top, left: anchor.left }}>
              <div
                ref={popoverRef}
                id={popoverId}
                role="dialog"
                aria-labelledby={headingId}
                data-testid="step-popover"
                onKeyDown={handleListKeyDown}
                className="lg-glass-popover w-[320px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[18px] p-2.5 text-[var(--ink)]"
              >
                <h2 id={headingId} className="px-2 pb-2 pt-1 text-[13.5px] font-semibold text-[var(--ink)]">
                  {STEPS.listLabel}
                </h2>
                <hr className="lg-glass-divider mb-2" />
                <nav aria-label={STEPS.listLabel}>
                  <ol className="flex flex-col gap-0.5">
                    {ordered.map((beat, index) => {
                      const status = stepStatus(beat.beat_id, currentBeatId, completed, visited);
                      const isCurrent = status === "current";
                      const disabled = status === "future" || busy;
                      return (
                        <li key={beat.beat_id}>
                          <button
                            type="button"
                            data-step-status={status}
                            aria-current={isCurrent ? "step" : undefined}
                            disabled={disabled}
                            onClick={() => {
                              close(true);
                              if (!isCurrent) onJump(beat.beat_id);
                            }}
                            className={cn(
                              "flex w-full items-start gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-[background-color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)] motion-reduce:transition-none",
                              isCurrent ? "lg-glass-tile-active" : "border border-transparent enabled:cursor-pointer enabled:hover:bg-[var(--fill-soft)]",
                              disabled && "cursor-not-allowed opacity-55",
                            )}
                          >
                            <StepMarker index={index} status={status} />
                            <span data-course-content className="min-w-0 flex-1 pt-0.5 text-[13px] font-medium leading-snug">
                              {beat.title}
                            </span>
                            {isCurrent ? (
                              <span className="mt-0.5 shrink-0 text-[11px] font-medium text-[var(--blue)]">{STEPS.now}</span>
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
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function StepMarker({ index, status }: { index: number; status: StepStatus }) {
  if (status === "done") {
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
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums",
        status === "current" ? "bg-[var(--blue)] text-[var(--on-blue)]" : "bg-[var(--fill-soft)] text-[var(--muted)]",
      )}
    >
      {index + 1}
    </span>
  );
}
