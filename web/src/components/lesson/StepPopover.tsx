"use client";

// Compact Liquid Glass step pill (`1 / 3` or `✓ Done`) that opens a floating
// glass list of the lesson's steps. Done steps show an emerald check, the active
// step shows a blue dot + halo ring, visited steps can be revisited, and future
// steps stay disabled. Focus returns to the pill on close.

import { Check, ChevronDown, Flag, GraduationCap } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { Beat, LadderRung, RungNumber } from "@/generated/domain";
import { cn } from "@/lib/cn";
import { LADDER, STEPS } from "@/copy/lesson";
import { isRungCompleted, sortedRungs } from "./ladderControls";

export type StepStatus = "done" | "current" | "visited" | "available" | "future";

export interface StepPopoverProps {
  beats: readonly Beat[];
  /** Optional v2_ladder rungs; when present, every step is learner-clickable (jump ahead or revisit). */
  rungs?: readonly LadderRung[];
  /** Current active rung (1 | 2 | 3) on v2_ladder lessons. */
  activeRung?: number;
  currentBeatId: string;
  completedBeatIds: readonly string[];
  /** Steps the learner has already been on (from earlier turns). */
  visitedBeatIds: readonly string[];
  /** True while an adaptive prerequisite refresher is active. */
  activeRemediation?: boolean;
  busy?: boolean;
  onJump: (beatId: string) => void;
  /** Jump to any rung on a v2_ladder lesson (revisit earlier or jump ahead). */
  onJumpRung?: (rung: RungNumber) => void;
  /** Jump directly to the lesson wrap-up on a v2_ladder lesson. */
  onJumpWrapUp?: () => void;
  /** Optional lesson title shown as calm subtitle inside the popover. */
  lessonTitle?: string | null;
  /** True when this lesson closes with a short test. */
  hasTest?: boolean;
  /** True when the learner can open the short test right now. */
  readyForAssessment?: boolean;
  /** Allow explicit early launch of the short test even before all goals are verified (v2_ladder). */
  allowEarlyTest?: boolean;
  /** True when the learner has completed this lesson. */
  completed?: boolean;
  /** Opens the short test from the popover's bottom action row. */
  onStartTest?: () => void;
  /** Increment from a sibling overlay to close this popover (even without a pointer event). */
  closeSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

export function stepStatus(
  beatId: string,
  currentBeatId: string,
  completed: ReadonlySet<string>,
  visited: ReadonlySet<string>,
  orderedBeats?: readonly Beat[],
  activeRemediation = false,
): StepStatus {
  if (beatId === currentBeatId) return "current";
  if (completed.has(beatId)) return "done";
  if (visited.has(beatId)) return "visited";
  if (orderedBeats && !activeRemediation) {
    const idx = orderedBeats.findIndex((beat) => beat.beat_id === beatId);
    if (idx > 0) {
      const prev = orderedBeats[idx - 1];
      if (prev && completed.has(prev.beat_id)) {
        return "available";
      }
    }
  }
  return "future";
}

function enabledButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
}

export function StepPopover({
  beats,
  rungs = [],
  activeRung = 1,
  currentBeatId,
  completedBeatIds,
  visitedBeatIds,
  activeRemediation = false,
  busy = false,
  onJump,
  onJumpRung,
  onJumpWrapUp,
  lessonTitle = null,
  hasTest = false,
  readyForAssessment = false,
  allowEarlyTest = false,
  completed = false,
  onStartTest,
  closeSignal = 0,
  onOpenChange,
}: StepPopoverProps) {
  const [open, setOpen] = useState(false);
  const [prevCloseSignal, setPrevCloseSignal] = useState(closeSignal);
  if (closeSignal !== prevCloseSignal) {
    setPrevCloseSignal(closeSignal);
    if (closeSignal !== 0 && open) {
      setOpen(false);
    }
  }
  const [anchor, setAnchor] = useState<{ top: number; left: number }>({ top: 58, left: 12 });
  const popoverId = useId();
  const headingId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const orderedRungs = sortedRungs(rungs);
  const isLadderMode = orderedRungs.length > 0;
  const ordered = [...beats].sort((a, b) => a.order - b.order);
  const completedSet = new Set(completedBeatIds);
  const visitedSet = new Set(visitedBeatIds);
  const totalCount = isLadderMode ? orderedRungs.length : ordered.length;
  const currentIndex = isLadderMode
    ? Math.max(0, orderedRungs.findIndex((item) => item.rung === activeRung))
    : Math.max(0, ordered.findIndex((beat) => beat.beat_id === currentBeatId));
  const completedCount = isLadderMode
    ? completed
      ? orderedRungs.length
      : orderedRungs.filter(
          (item) => item.rung < activeRung || isRungCompleted(item.rung, completedSet),
        ).length
    : ordered.filter((beat) => completedSet.has(beat.beat_id)).length;

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(340, Math.max(240, window.innerWidth - 24));
    setAnchor({
      top: Math.max(58, rect.bottom + 8),
      left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
    });
  }, []);

  const close = useCallback(
    (restoreFocus: boolean) => {
      setOpen(false);
      onOpenChange?.(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onOpenChange],
  );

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

  if (totalCount === 0) return null;

  const testEnabled = readyForAssessment || allowEarlyTest;
  const canOpenTest = hasTest && testEnabled && !busy && Boolean(onStartTest);
  const showWrapUpAction = isLadderMode && !completed && Boolean(onJumpWrapUp);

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
            onOpenChange?.(true);
          }
        }}
        className={cn(
          "lg-btn-glass h-8 shrink-0 gap-1.5 px-2.5 text-[12.5px] font-medium tabular-nums text-[var(--ink-2)] hover:text-[var(--ink)] motion-reduce:transition-none sm:px-3",
          open && "text-[var(--ink)] ring-1 ring-[var(--line-strong)]",
        )}
      >
        {completed ? (
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--fin-cash-ink)]">
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
            <span>{STEPS.done}</span>
          </span>
        ) : (
          <span className="tabular-nums">
            <span className="sr-only">
              Step {currentIndex + 1} of {totalCount}
            </span>
            <span aria-hidden="true">
              <span className="font-semibold text-[var(--ink)]">{currentIndex + 1}</span>
              <span aria-hidden="true" className="mx-1 text-[var(--faint)]">
                /
              </span>
              <span className="text-[var(--muted)]">{totalCount}</span>
            </span>
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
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
                className="lg-glass-popover w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[18px] p-2.5 text-[var(--ink)]"
              >
                <div className="px-2 pb-2 pt-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 id={headingId} className="text-[13.5px] font-semibold text-[var(--ink)]">
                      {STEPS.listLabel}
                    </h2>
                    <span className="text-[11.5px] tabular-nums text-[var(--muted)]">
                      {completedCount} of {totalCount}
                    </span>
                  </div>
                  {lessonTitle ? (
                    <p
                      data-course-content=""
                      className="mt-0.5 truncate text-[12px] text-[var(--muted)]"
                    >
                      {lessonTitle}
                    </p>
                  ) : null}
                </div>

                <hr className="lg-glass-divider mb-2" />

                <nav aria-label={STEPS.listLabel}>
                  <ol className="studio-scroll flex max-h-[340px] flex-col gap-0.5 overflow-y-auto">
                    {isLadderMode
                      ? orderedRungs.map((item, index) => {
                          const isCurrent = item.rung === activeRung;
                          const isDone =
                            completed ||
                            item.rung < activeRung ||
                            isRungCompleted(item.rung, completedSet);
                          const status: StepStatus = isCurrent
                            ? "current"
                            : isDone
                              ? "done"
                              : "available";
                          return (
                            <li key={item.rung}>
                              <button
                                type="button"
                                data-step-status={status}
                                aria-current={isCurrent ? "step" : undefined}
                                disabled={busy}
                                onClick={() => {
                                  close(true);
                                  if (!isCurrent) onJumpRung?.(item.rung);
                                }}
                                className={cn(
                                  "flex w-full items-start gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-[background-color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                                  isCurrent
                                    ? "lg-glass-tile-active"
                                    : "border border-transparent enabled:cursor-pointer enabled:hover:bg-[var(--glass-tile-hover)]",
                                  busy && "cursor-not-allowed opacity-55",
                                )}
                              >
                                <StepMarker
                                  index={index}
                                  status={status}
                                  isCompleted={isCurrent && isDone}
                                />
                                <span
                                  data-course-content=""
                                  className="min-w-0 flex-1 pt-0.5 text-[13px] font-medium leading-snug text-[var(--ink)]"
                                >
                                  {item.title}
                                </span>
                                {isCurrent ? (
                                  <span className="mt-0.5 shrink-0 text-[11px] font-medium text-[var(--blue)]">
                                    {isDone ? `${STEPS.done} · ${STEPS.now}` : STEPS.now}
                                  </span>
                                ) : status === "done" ? (
                                  <span className="sr-only">{STEPS.done}</span>
                                ) : null}
                              </button>
                            </li>
                          );
                        })
                      : ordered.map((beat, index) => {
                          const status = stepStatus(
                            beat.beat_id,
                            currentBeatId,
                            completedSet,
                            visitedSet,
                            ordered,
                            activeRemediation,
                          );
                          const isCurrent = status === "current";
                          const isCurrentDone = isCurrent && completedSet.has(beat.beat_id);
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
                                  "flex w-full items-start gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-[background-color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                                  isCurrent
                                    ? "lg-glass-tile-active"
                                    : "border border-transparent enabled:cursor-pointer enabled:hover:bg-[var(--glass-tile-hover)]",
                                  disabled && "cursor-not-allowed opacity-55",
                                )}
                              >
                                <StepMarker
                                  index={index}
                                  status={status}
                                  isCompleted={isCurrentDone}
                                />
                                <span
                                  data-course-content=""
                                  className="min-w-0 flex-1 pt-0.5 text-[13px] font-medium leading-snug text-[var(--ink)]"
                                >
                                  {beat.title}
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

                {showWrapUpAction || hasTest ? (
                  <div className="lg-glass-divider mt-2 space-y-1 border-t pt-2">
                    {showWrapUpAction ? (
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
                    ) : null}

                    {hasTest ? (
                      <button
                        type="button"
                        data-testid="step-popover-test-action"
                        disabled={!canOpenTest}
                        onClick={() => {
                          close(false);
                          onStartTest?.();
                        }}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                          canOpenTest
                            ? "cursor-pointer hover:bg-[var(--glass-tile-hover)]"
                            : "cursor-not-allowed opacity-55",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex size-6 shrink-0 items-center justify-center rounded-full",
                            testEnabled
                              ? "border border-[var(--fin-growth-border)] bg-[var(--fin-growth-bg)] text-[var(--fin-growth-ink)]"
                              : "bg-[var(--fill-soft)] text-[var(--muted)]",
                          )}
                        >
                          <GraduationCap className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-[var(--ink)]">
                          Short test
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-[11px] font-medium",
                            testEnabled ? "text-[var(--blue)]" : "text-[var(--muted)]",
                          )}
                        >
                          {testEnabled ? LADDER.startTestNow : STEPS.notYet}
                        </span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function StepMarker({
  index,
  status,
  isCompleted = false,
}: {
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
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] ring-1 ring-[var(--blue)]/35"
      >
        <span className="size-2 rounded-full bg-[var(--blue)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]"
    >
      {index + 1}
    </span>
  );
}
