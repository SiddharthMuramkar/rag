"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  dispatchPreferencesChanged,
  onPreferencesChanged,
} from "@/components/chrome/preferencesEvent";
import { JOURNEY_COPY } from "@/copy/glass/lessons";
import { LESSONS } from "@/copy/lessons";
import type { CurriculumPreferencesResponse } from "@/generated/api";
import { bffErrorMessage, bffPut } from "@/lib/bff";
import { cn } from "@/lib/cn";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";

const PREFERENCES_PATH = "/api/curriculum/preferences";
const DEFAULT_ERROR = "Couldn't update that setting right now. Please try again.";

export interface UnlockAllOpenAllState {
  on: boolean | null;
  busy: boolean;
  error: string | null;
  toggle: () => Promise<void> | void;
}

export interface UnlockAllToggleProps {
  /** Whether Unlock all lessons mode is active (controlled or initial value). */
  enabled?: boolean;
  /** Called when the learner toggles the switch; may return a Promise while saving. */
  onChange?: (next: boolean) => Promise<void> | void;
  /** State and toggle handler directly from `useListInfo().openAll` (`listInfo.ts`). */
  openAll?: UnlockAllOpenAllState;
  /** External busy state when coordinated with other Unlock All triggers on the page. */
  busy?: boolean;
  /** Total lessons count shown in the helper description. */
  totalLessons?: number;
  /** Override visible switch label (defaults to "Open every lesson" with `openAll`, else "Unlock all lessons"). */
  label?: string;
  /** Override helper caption below the switch capsule. */
  hint?: string;
  className?: string;
  /** Hide inline error text when the host page renders its own alert banner. */
  showInlineError?: boolean;
  /** Hide helper caption below the switch capsule in compact layouts. */
  showHint?: boolean;
}

/**
 * macOS Tahoe / iOS 26 Liquid Glass capsule switch for Unlock All mode:
 * on, every course and lesson opens in any order; off, lessons open in guided order.
 *
 * Works in three modes:
 * 1. `openAll` from `useListInfo()` (`listInfo.ts`),
 * 2. Controlled `enabled` + `onChange`, or
 * 3. Self-managed via `PUT /api/bff/api/curriculum/preferences` + `dispatchPreferencesChanged`.
 */
export function UnlockAllToggle({
  enabled,
  onChange,
  openAll,
  busy = false,
  totalLessons,
  label,
  hint,
  className,
  showInlineError = true,
  showHint = true,
}: UnlockAllToggleProps) {
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selfOverride, setSelfOverride] = useState<boolean | null>(null);
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  const inFlight = useRef(false);
  const hintId = useId();
  const errorId = useId();

  if (enabled !== prevEnabled) {
    setPrevEnabled(enabled);
    setSelfOverride(null);
  }

  const isSelfManaged = !openAll && !onChange;

  useEffect(() => {
    if (!isSelfManaged) return;
    return onPreferencesChanged((detail) => {
      if (typeof detail?.unlock_all === "boolean") {
        setSelfOverride(detail.unlock_all);
        setLocalError(null);
      }
    });
  }, [isSelfManaged]);

  const checked = openAll
    ? (openAll.on ?? false)
    : onChange
      ? Boolean(enabled)
      : (selfOverride ?? Boolean(enabled));
  const unloaded = Boolean(openAll && openAll.on === null);
  const lessonCount = totalLessons ?? COURSE_STATS.lessons;
  const isBusy = localBusy || busy || Boolean(openAll?.busy);
  const inlineError = openAll?.error ?? localError;
  const resolvedLabel = label ?? (openAll ? LESSONS.openAll : JOURNEY_COPY.unlockAllLabel);
  const hintText =
    hint ??
    (openAll
      ? checked
        ? LESSONS.openAllOn
        : LESSONS.openAllOff
      : `Open all ${lessonCount} lessons in any order, or keep guided order.`);

  const toggle = () => {
    if (inFlight.current || isBusy || unloaded) return;
    inFlight.current = true;
    setLocalBusy(true);
    setLocalError(null);

    let pending: Promise<void>;
    if (openAll) {
      pending = Promise.resolve(openAll.toggle());
    } else if (onChange) {
      pending = Promise.resolve(onChange(!checked));
    } else {
      const next = !checked;
      pending = bffPut<CurriculumPreferencesResponse>(PREFERENCES_PATH, {
        unlock_all: next,
      }).then((saved) => {
        setSelfOverride(saved.unlock_all);
        dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
      });
    }

    pending
      .catch((err) => {
        setLocalError(isSelfManaged ? bffErrorMessage(err) : DEFAULT_ERROR);
      })
      .finally(() => {
        inFlight.current = false;
        setLocalBusy(false);
      });
  };

  const describedBy =
    [showHint ? hintId : null, showInlineError && inlineError ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={cn("flex min-w-0 flex-col items-center gap-1.5", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={describedBy}
        disabled={isBusy || unloaded}
        data-testid="unlock-all-toggle"
        data-pending={isBusy || undefined}
        onClick={toggle}
        className={cn(
          "lg-glass-pill group inline-flex min-h-[44px] cursor-pointer items-center gap-3 pl-2.5 pr-4 text-[13.5px] font-medium text-[var(--ink)] transition-[background,border-color,box-shadow,transform,opacity] duration-180 ease-[var(--ease-spring)] hover:bg-[var(--glass-bg-hover)] active:scale-[0.985] disabled:cursor-progress disabled:opacity-75 motion-reduce:transition-none motion-reduce:active:scale-100",
          checked && "lg-glass-tint",
        )}
      >
        {/* Recessed translucent capsule track + specular liquid-lens thumb */}
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full border transition-[background,border-color,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
            checked
              ? "border-[var(--blue)]/55 bg-[var(--blue)] shadow-[inset_0_1px_2px_rgb(15_40_112_/_0.26),0_0_12px_-3px_color-mix(in_srgb,var(--blue)_55%,transparent)]"
              : "lg-glass-segment",
          )}
        >
          <span
            className={cn(
              "pointer-events-none block size-[18px] rounded-full bg-gradient-to-b from-white via-[#fcfcfa] to-[#eff1ee] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.98),0_1px_3px_rgb(15_23_42_/_0.28),0_2px_6px_-1px_rgb(15_23_42_/_0.18)] ring-[0.5px] ring-black/10 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              checked ? "translate-x-[22px]" : "translate-x-[2px]",
            )}
          />
        </span>

        <span className="leading-none tracking-[-0.01em]">{resolvedLabel}</span>
      </button>

      {showHint ? (
        <p id={hintId} className="text-center text-[12.5px] leading-snug text-[var(--muted)]">
          {hintText}
        </p>
      ) : null}

      {showInlineError && inlineError ? (
        <p
          id={errorId}
          role="alert"
          className="text-center text-[12.5px] font-medium leading-snug text-[var(--danger)]"
        >
          {inlineError}
        </p>
      ) : null}
    </div>
  );
}
