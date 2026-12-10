"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";

type Props = {
  /** Unlock All is on (`unlockAllMode` of useCourseProgress). */
  checked: boolean;
  /** `setUnlockAllMode` of useCourseProgress: resolves once the server answered, rejects when it could not. */
  onChange: (on: boolean) => Promise<void>;
  className?: string;
};

/**
 * The "Unlock All / Jump Ahead" switch (v2 SPEC 6.3, 9.1): on, every class and lesson is open whatever the learner
 * has mastered; off, they open in order. A page shows it once (`data-testid="unlock-all-toggle"`). The preference
 * is the learner's saved one, so the switch follows `checked` and keeps no state of its own but the request.
 */
export function UnlockAllToggle({ checked, onChange, className }: Props) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  // A second click before the first render after a click must not send a second request.
  const inFlight = useRef(false);
  const hintId = useId();
  const errorId = useId();

  const toggle = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setFailed(false);
    onChange(!checked)
      // The preference is already back where it was (the hook reverts it): only say so.
      .catch(() => setFailed(true))
      .finally(() => {
        inFlight.current = false;
        setPending(false);
      });
  };

  return (
    <div className={cn("flex min-w-0 flex-col items-start gap-0.5", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={failed ? `${hintId} ${errorId}` : hintId}
        // Not `disabled`: that would drop keyboard focus from the switch while the request is on its way.
        aria-disabled={pending || undefined}
        data-testid="unlock-all-toggle"
        data-pending={pending || undefined}
        onClick={toggle}
        className={cn(
          "group inline-flex h-8 items-center gap-2 rounded-full pl-1 pr-2.5 text-[13px] font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--fill-soft)] motion-reduce:transition-none",
          pending && "cursor-progress",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-block h-[20px] w-[36px] shrink-0 rounded-full border transition-colors duration-200 motion-reduce:transition-none",
            checked ? "border-[var(--fill)] bg-[var(--fill)]" : "border-[var(--line)] bg-[var(--track)]",
          )}
        >
          <span
            className={cn(
              "absolute left-[2px] top-[2px] size-[14px] rounded-full transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
              checked ? "translate-x-[16px] bg-[var(--on-fill)]" : "translate-x-0 bg-[var(--ink)]",
            )}
          />
        </span>
        <span>Unlock All / Jump Ahead</span>
        {/* The state in words, beside the knob's position; the switch role already tells assistive technology. */}
        <span aria-hidden="true" className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
          {checked ? "On" : "Off"}
        </span>
      </button>
      <p id={hintId} className="pl-1 text-[12px] leading-snug text-[var(--muted)]">
        {checked ? "Every lesson is open. Turn off to take them in order." : "Opens every lesson now, in any order."}
      </p>
      {failed ? (
        <p id={errorId} role="alert" className="pl-1 text-[12px] font-medium leading-snug text-[var(--danger)]">
          Unlock All could not be changed. Try again.
        </p>
      ) : null}
    </div>
  );
}
