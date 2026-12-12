"use client";

import { ArrowRight, Check, ChevronDown, GraduationCap, Play } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/components/workspace/cn";
import type { LessonProgress, LessonView, StepStatus } from "@/lib/a2ui/schemas";
import {
  STATUS_LABEL,
  conversationalCtaLabel,
  stepStatuses,
  type LessonCta,
} from "@/lib/course/lessonFlow";
import type { LessonUnit } from "@/lib/curriculum/curriculum";
import { IosBottomSheet, useMediaQuery } from "./IosBottomSheet";

export type LessonStepPopoverProps = {
  unit: LessonUnit;
  view: LessonView | null;
  saved: LessonProgress | null;
  /** The concept step on stage; null before the lesson starts or on the mastery test. */
  activeStepId: string | null;
  /** Learning objective of the active concept, displayed cleanly inside the popover header. */
  objective: string | null;
  examOpen: boolean;
  busy: boolean;
  hasNextLesson?: boolean;
  /** True when sequential progression keeps the lesson locked. */
  locked?: boolean;
  cta: LessonCta;
  onSelectStep: (stepId: string) => void;
  onCta: (cta: NonNullable<LessonCta>) => void;
  onOpenExam: () => void;
};

function getEnabledButtons(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
}

/**
 * Compact header trigger (`1 / 4 ▾`) + calm vertical Liquid Glass step popover.
 * Replaces the permanent padlock toolbar with ambient, on-demand concept orientation.
 */
export function LessonStepPopover({
  unit,
  view,
  saved,
  activeStepId,
  objective,
  examOpen,
  busy,
  locked = false,
  cta,
  onSelectStep,
  onCta,
  onOpenExam,
}: LessonStepPopoverProps) {
  const [open, setOpen] = useState(false);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number } | null>(null);
  const isMobileSheet = useMediaQuery("(max-width: 767px)", false);
  const popoverId = useId();
  const headingId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const focusIntentRef = useRef<"current" | "first" | "last">("current");

  const statuses = stepStatuses(unit, view, saved);
  const started = Boolean(view) || (saved !== null && saved.status !== "not_started");
  const examUnlocked = view?.exam_unlocked ?? saved?.exam_unlocked ?? false;
  const mastered = saved?.mastered ?? false;
  const completedCount = unit.steps.filter((step) => statuses[step.id] === "completed").length;
  const activeIndex = activeStepId
    ? unit.steps.findIndex((step) => step.id === activeStepId)
    : -1;
  const displayStepNumber =
    activeIndex >= 0
      ? activeIndex + 1
      : Math.min(unit.steps.length, Math.max(1, completedCount + 1));

  const examStatus: StepStatus = mastered ? "completed" : examUnlocked ? "active" : "locked";
  const examLabel = mastered ? "mastered" : examUnlocked ? "unlocked" : "locked";

  const triggerAriaLabel = mastered
    ? `Lesson progress: mastered (${unit.steps.length} of ${unit.steps.length} concepts)`
    : examOpen
      ? `Lesson progress: Mastery Test (${unit.steps.length} concepts)`
      : `Lesson progress: concept ${displayStepNumber} of ${unit.steps.length}`;

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    const popoverWidth = Math.min(320, Math.max(240, window.innerWidth - 24));
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popoverWidth - 12));
    const top = Math.max(58, rect.bottom + 8);
    setAnchorPos({ top, left });
  }, []);

  const openPopover = useCallback(
    (intent: "current" | "first" | "last") => {
      focusIntentRef.current = intent;
      updateAnchor();
      setOpen(true);
    },
    [updateAnchor],
  );

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    focusIntentRef.current = "current";
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open || isMobileSheet) return;

    const buttons = getEnabledButtons(popoverRef.current);
    if (buttons.length > 0) {
      if (focusIntentRef.current === "last") {
        buttons[buttons.length - 1]?.focus();
      } else if (focusIntentRef.current === "first") {
        buttons[0]?.focus();
      } else {
        const currentBtn =
          popoverRef.current?.querySelector<HTMLButtonElement>(
            'button[aria-current="step"]:not([disabled])',
          ) ?? buttons[0];
        currentBtn?.focus();
      }
    }
    focusIntentRef.current = "current";

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const insideTrigger = Boolean(rootRef.current?.contains(target));
      const insidePopover = Boolean(popoverRef.current?.contains(target));
      if (!insideTrigger && !insidePopover) {
        close(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateAnchor);
    window.addEventListener("scroll", updateAnchor, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateAnchor);
      window.removeEventListener("scroll", updateAnchor, true);
    };
  }, [open, isMobileSheet, close, updateAnchor]);

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openPopover("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openPopover("last");
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close(true);
    }
  }

  function handlePopoverKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }

    const buttons = getEnabledButtons(popoverRef.current);
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      buttons[currentIndex < 0 ? 0 : (currentIndex + 1) % buttons.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      buttons[currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  }

  const stepListContent = (
    <nav aria-label="Lesson steps">
      <ol className="flex flex-col gap-0.5">
        {unit.steps.map((step, index) => {
          const status = statuses[step.id] ?? "locked";
          const isActive = step.id === activeStepId && !examOpen;
          const reachable = status !== "locked" || (!started && index === 0);
          const isDisabled = !reachable || busy || locked;
          const tooltip = isActive && objective ? `${step.title} — ${objective}` : step.title;

          return (
            <li key={step.id}>
              <button
                type="button"
                data-step-status={status}
                aria-current={isActive ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${step.title} (${STATUS_LABEL[status]})`}
                title={tooltip}
                disabled={isDisabled}
                onClick={() => {
                  close(false);
                  onSelectStep(step.id);
                }}
                className={cn(
                  "flex min-h-[48px] w-full items-start gap-2.5 rounded-[12px] px-2.5 py-2.5 text-left transition-[background-color,color,opacity] duration-150 focus-visible:outline-none motion-reduce:transition-none md:min-h-0 md:py-2",
                  isActive
                    ? "lg-glass-tile-active text-[var(--ink)]"
                    : "border border-transparent enabled:cursor-pointer [@media(hover:hover)]:enabled:hover:bg-[var(--glass-tile-hover)] enabled:focus-visible:bg-[var(--glass-tile-hover)]",
                  isDisabled && "cursor-not-allowed opacity-55",
                )}
              >
                <StepMarker index={index} status={status} active={isActive} />
                <span className="min-w-0 flex-1 pt-0.5">
                  <span className="block text-[13px] font-medium leading-snug text-[var(--ink)]">
                    {step.title}
                  </span>
                  {isActive && objective && isMobileSheet ? (
                    <span className="mt-0.5 block text-[12px] font-normal leading-snug text-[var(--muted)]">
                      {objective}
                    </span>
                  ) : null}
                </span>
                {status === "needs_review" ? (
                  <span className="mt-0.5 shrink-0 text-[11px] font-medium text-fin-debt-ink">
                    Review
                  </span>
                ) : isActive ? (
                  <span className="mt-0.5 shrink-0 text-[11px] font-medium text-[var(--blue)]">
                    Now
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}

        <li className="mt-1 pt-1">
          <hr className="lg-glass-divider mb-1.5" />
          <button
            type="button"
            data-step-status={examStatus}
            aria-current={examOpen ? "step" : undefined}
            aria-label={`Mastery Test (${examLabel})`}
            disabled={!examUnlocked || busy || locked}
            onClick={() => {
              close(false);
              onOpenExam();
            }}
            className={cn(
              "flex min-h-[48px] w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2.5 text-left transition-[background-color,color,opacity] duration-150 focus-visible:outline-none motion-reduce:transition-none md:min-h-0 md:py-2",
              examOpen
                ? "lg-glass-tile-active text-[var(--ink)]"
                : "border border-transparent enabled:cursor-pointer [@media(hover:hover)]:enabled:hover:bg-[var(--glass-tile-hover)] enabled:focus-visible:bg-[var(--glass-tile-hover)]",
              (!examUnlocked || busy || locked) && "cursor-not-allowed opacity-55",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-full",
                mastered
                  ? "border border-fin-cash-border/60 bg-fin-cash-bg text-fin-cash-ink"
                  : examOpen || examUnlocked
                    ? "border border-fin-growth-border/60 bg-fin-growth-bg text-fin-growth-ink"
                    : "bg-[var(--fill-soft)] text-[var(--muted)]",
              )}
            >
              {mastered ? (
                <Check className="size-3.5" strokeWidth={2.5} />
              ) : (
                <GraduationCap className="size-3.5" />
              )}
            </span>
            <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[var(--ink)]">
              Mastery Test
            </span>
            {mastered && saved ? (
              <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-fin-cash-ink">
                {Math.round(saved.best_score * 100)}%
              </span>
            ) : saved && saved.attempts > 0 ? (
              <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-fin-debt-ink">
                {Math.round(saved.best_score * 100)}%
              </span>
            ) : null}
          </button>
        </li>
      </ol>
    </nav>
  );

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0 items-center">
      <button
        ref={triggerRef}
        type="button"
        data-testid="lesson-step-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={triggerAriaLabel}
        onClick={() => {
          if (open) close(false);
          else openPopover("current");
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "lg-glass-pill relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-[12.5px] font-medium tabular-nums tracking-[-0.01em] transition-[background-color,color,transform] duration-150 after:absolute after:-inset-1.5 after:content-[''] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
          open
            ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
            : "text-[var(--ink-2)] [@media(hover:hover)]:hover:text-[var(--ink)]",
        )}
      >
        {mastered ? (
          <span className="inline-flex items-center gap-1 text-fin-cash-ink">
            <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
            <span className="font-semibold">Done</span>
          </span>
        ) : examOpen ? (
          <span className="font-semibold text-fin-growth-ink">Mastery</span>
        ) : (
          <span className="text-[var(--ink)]">
            {displayStepNumber}
            <span className="text-[var(--muted)]"> / {unit.steps.length}</span>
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

      {isMobileSheet ? (
        <IosBottomSheet
          open={open}
          onClose={() => close(true)}
          id={popoverId}
          title={unit.title}
          subtitle={`${completedCount}/${unit.steps.length} concepts complete`}
          detents={["medium", "large"]}
          footer={
            cta ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  close(false);
                  onCta(cta);
                }}
                className="lg-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 px-4 py-2.5 text-[14px] font-medium tracking-[-0.01em]"
              >
                {cta.kind === "start" || cta.kind === "resume" ? (
                  <Play aria-hidden="true" className="size-3.5 fill-current" />
                ) : null}
                <span className="truncate">{conversationalCtaLabel(unit, cta, activeStepId)}</span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </button>
            ) : undefined
          }
        >
          {objective ? (
            <p className="mb-3 rounded-[12px] bg-[var(--fill-soft)]/70 px-3 py-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
              {objective}
            </p>
          ) : null}
          {stepListContent}
        </IosBottomSheet>
      ) : open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed z-50"
              style={
                anchorPos
                  ? { top: anchorPos.top, left: anchorPos.left }
                  : { top: 58, left: 12 }
              }
            >
              <div
                ref={popoverRef}
                id={popoverId}
                role="dialog"
                aria-labelledby={headingId}
                onKeyDown={handlePopoverKeyDown}
                className="lg-glass-popover studio-scroll max-h-[calc(var(--vvh,100dvh)-76px-var(--safe-bottom))] w-[320px] max-w-[calc(100vw-max(24px,var(--safe-left)+var(--safe-right)))] origin-top-left overflow-y-auto overscroll-contain rounded-[18px] p-2.5 text-[var(--ink)]"
              >
                {/* Lesson title + active concept objective */}
                <div className="px-2 pb-2.5 pt-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      id={headingId}
                      className="text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]"
                    >
                      {unit.title}
                    </h2>
                    <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-[var(--muted)]">
                      {completedCount}/{unit.steps.length}
                    </span>
                  </div>
                  {objective ? (
                    <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">
                      {objective}
                    </p>
                  ) : null}
                </div>

                <hr className="lg-glass-divider mb-2" />

                {stepListContent}

                {/* Quiet fallback progression action (primary [data-cta] lives in LessonStage) */}
                {cta ? (
                  <div className="mt-2 pt-2">
                    <hr className="lg-glass-divider mb-2" />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        close(false);
                        onCta(cta);
                      }}
                      className="lg-btn-glass min-h-[44px] w-full gap-1.5 px-3 py-2 text-[12.5px] font-medium tracking-[-0.01em] md:min-h-9 md:py-0"
                    >
                      {cta.kind === "start" || cta.kind === "resume" ? (
                        <Play aria-hidden="true" className="size-3 fill-current" />
                      ) : null}
                      <span className="truncate">
                        {conversationalCtaLabel(unit, cta, activeStepId)}
                      </span>
                      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
                    </button>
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
  active,
}: {
  index: number;
  status: StepStatus;
  active: boolean;
}) {
  if (status === "completed") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-fin-cash-border/60 bg-fin-cash-bg text-fin-cash-ink"
      >
        <Check className="size-3.5" strokeWidth={2.5} />
      </span>
    );
  }

  if (status === "needs_review") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-fin-debt-border/60 bg-fin-debt-bg"
      >
        <span className="size-2 rounded-full bg-fin-debt" />
      </span>
    );
  }

  if (active) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] ring-1 ring-[var(--blue)]/35"
      >
        <span className="size-2 rounded-full bg-[var(--blue)]" />
      </span>
    );
  }

  if (status === "interacted" || status === "active") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-2)]"
      >
        {index + 1}
      </span>
    );
  }

  // Calm muted numeral for upcoming steps (zero padlocks)
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)]/70 font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]"
    >
      {index + 1}
    </span>
  );
}
