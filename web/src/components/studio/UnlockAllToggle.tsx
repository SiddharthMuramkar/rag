"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";
import { getTotalUnitCount } from "@/lib/curriculum/curriculum";

type Props = {
  /** Unlock All is on (`unlockAllMode` of useCourseProgress). */
  checked: boolean;
  /** `setUnlockAllMode` of useCourseProgress: resolves once the server answered, rejects when it could not. */
  onChange: (on: boolean) => Promise<void>;
  className?: string;
  /** Total lessons count interpolated into the plain-English helper caption. */
  totalLessons?: number;
  /** External pending state when coordinated with other Unlock All triggers on the page. */
  pending?: boolean;
  /** Hide inline error text when the host surface shows a page-level alert instead. */
  showInlineError?: boolean;
  /** Hide helper caption below the switch capsule when used in compact layouts. */
  showHint?: boolean;
};

/**
 * macOS Tahoe / iOS 26 Liquid Glass capsule switch for Unlock All mode:
 * on, every course and lesson opens regardless of prerequisites; off, courses open in guided order.
 */
export function UnlockAllToggle({
  checked,
  onChange,
  className,
  totalLessons,
  pending: externalPending = false,
  showInlineError = true,
  showHint = true,
}: Props) {
  const [localPending, setLocalPending] = useState(false);
  const [failed, setFailed] = useState(false);
  // Prevent a second click before the first render after activation from firing a duplicate request.
  const inFlight = useRef(false);
  const hintId = useId();
  const errorId = useId();

  const lessonCount = totalLessons ?? getTotalUnitCount();
  const isPending = localPending || externalPending;

  const toggle = () => {
    if (inFlight.current || externalPending) return;
    inFlight.current = true;
    setLocalPending(true);
    setFailed(false);
    onChange(!checked)
      .catch(() => setFailed(true))
      .finally(() => {
        inFlight.current = false;
        setLocalPending(false);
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
        aria-checked={checked}
        aria-describedby={describedBy}
        // Keep keyboard focus on the switch while saving rather than using native `disabled`.
        aria-disabled={isPending || undefined}
        data-testid="unlock-all-toggle"
        data-pending={isPending || undefined}
        onClick={toggle}
        className={cn(
          "lg-glass-pill group inline-flex min-h-[44px] cursor-pointer items-center gap-3 py-1.5 pl-2 pr-4 text-[13.5px] font-medium text-[var(--ink)] transition-[background,border-color,box-shadow,transform,opacity] duration-180 ease-[var(--ease-spring)] [@media(hover:hover)]:hover:bg-[var(--glass-bg-hover)] active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 sm:min-h-10 sm:py-0",
          checked && "lg-glass-tint",
          isPending && "cursor-progress opacity-75",
        )}
      >
        {/* Recessed translucent capsule track + specular liquid-lens thumb (30x50px on iPhone) */}
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-[30px] w-[50px] shrink-0 items-center rounded-full border transition-[background,border-color,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none sm:h-[24px] sm:w-[44px]",
            checked
              ? "border-[var(--blue)]/55 bg-[var(--blue)] shadow-[inset_0_1px_2px_rgb(15_40_112_/_0.26),0_0_12px_-3px_color-mix(in_srgb,var(--blue)_55%,transparent)]"
              : "lg-glass-segment",
          )}
        >
          <span
            className={cn(
              "pointer-events-none block size-[24px] rounded-full bg-gradient-to-b from-white via-[#fcfcfa] to-[#eff1ee] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.98),0_1px_3px_rgb(15_23_42_/_0.28),0_2px_6px_-1px_rgb(15_23_42_/_0.18)] ring-[0.5px] ring-black/10 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none sm:size-[18px]",
              checked ? "translate-x-[22px]" : "translate-x-[2px]",
            )}
          />
        </span>

        <span className="leading-none tracking-[-0.01em]">Unlock all lessons</span>
      </button>

      {showHint ? (
        <p id={hintId} className="text-center text-[12.5px] leading-snug text-[var(--muted)]">
          {checked
            ? `All ${lessonCount} lessons are open. Turn off anytime to return to guided order.`
            : `Already know the basics? Open all ${lessonCount} lessons in any order.`}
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
