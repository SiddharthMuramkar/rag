"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";

export interface UnlockAllToggleProps {
  /** Whether Unlock all lessons mode is active. */
  enabled: boolean;
  /** Called when the learner toggles the switch; may return a Promise while saving. */
  onChange: (next: boolean) => Promise<void> | void;
  /** External busy state when coordinated with other Unlock All triggers on the page. */
  busy?: boolean;
  /** Total lessons count shown in the helper description. */
  totalLessons?: number;
  className?: string;
  /** Hide inline error text when the host page renders its own alert banner. */
  showInlineError?: boolean;
  /** Hide helper caption below the switch capsule in compact layouts. */
  showHint?: boolean;
}

/**
 * macOS Tahoe / iOS 26 Liquid Glass capsule switch for Unlock All mode:
 * on, every course and lesson opens in any order; off, lessons open in guided order.
 */
export function UnlockAllToggle({
  enabled,
  onChange,
  busy = false,
  totalLessons,
  className,
  showInlineError = true,
  showHint = true,
}: UnlockAllToggleProps) {
  const [localBusy, setLocalBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const hintId = useId();
  const errorId = useId();

  const lessonCount = totalLessons ?? COURSE_STATS.lessons;
  const isBusy = localBusy || busy;

  const toggle = () => {
    if (inFlight.current || busy) return;
    inFlight.current = true;
    setLocalBusy(true);
    setFailed(false);
    Promise.resolve(onChange(!enabled))
      .catch(() => setFailed(true))
      .finally(() => {
        inFlight.current = false;
        setLocalBusy(false);
      });
  };

  const describedBy =
    [showHint ? hintId : null, showInlineError && failed ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={cn("flex min-w-0 flex-col items-center gap-1.5", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-describedby={describedBy}
        disabled={isBusy}
        data-testid="unlock-all-toggle"
        data-pending={isBusy || undefined}
        onClick={toggle}
        className={cn(
          "lg-glass-pill group inline-flex h-10 cursor-pointer items-center gap-3 pl-2 pr-4 text-[13.5px] font-medium text-[var(--ink)] transition-[background,border-color,box-shadow,transform,opacity] duration-180 ease-[var(--ease-spring)] hover:bg-[var(--glass-bg-hover)] active:scale-[0.985] disabled:cursor-progress disabled:opacity-75 motion-reduce:transition-none motion-reduce:active:scale-100",
          enabled && "lg-glass-tint",
        )}
      >
        {/* Recessed translucent capsule track + specular liquid-lens thumb */}
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full border transition-[background,border-color,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
            enabled
              ? "border-[var(--blue)]/55 bg-[var(--blue)] shadow-[inset_0_1px_2px_rgb(15_40_112_/_0.26),0_0_12px_-3px_color-mix(in_srgb,var(--blue)_55%,transparent)]"
              : "lg-glass-segment",
          )}
        >
          <span
            className={cn(
              "pointer-events-none block size-[18px] rounded-full bg-gradient-to-b from-white via-[#fcfcfa] to-[#eff1ee] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.98),0_1px_3px_rgb(15_23_42_/_0.28),0_2px_6px_-1px_rgb(15_23_42_/_0.18)] ring-[0.5px] ring-black/10 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              enabled ? "translate-x-[22px]" : "translate-x-[2px]",
            )}
          />
        </span>

        <span className="leading-none tracking-[-0.01em]">Unlock all lessons</span>
      </button>

      {showHint ? (
        <p id={hintId} className="text-center text-[12.5px] leading-snug text-[var(--muted)]">
          Open all {lessonCount} lessons in any order, or keep guided order.
        </p>
      ) : null}

      {showInlineError && failed ? (
        <p
          id={errorId}
          role="alert"
          className="text-center text-[12.5px] font-medium leading-snug text-[var(--danger)]"
        >
          Couldn&apos;t update that setting right now. Please try again.
        </p>
      ) : null}
    </div>
  );
}
