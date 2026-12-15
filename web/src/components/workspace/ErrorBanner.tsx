"use client";

import { AlertCircle } from "lucide-react";
import { useEffect } from "react";
import type { ErrorEvent } from "@/lib/a2ui/schemas";
import { errorCopy } from "./errorCopy";

/** Calm learner-facing error alert. Logs raw technical diagnostics to the console only. */
export function ErrorBanner({
  error,
  onRetry,
}: {
  error: ErrorEvent;
  onRetry?: () => void;
}) {
  const copy = errorCopy(error);

  useEffect(() => {
    console.error("[Diversified]", error.kind, error.message);
  }, [error.kind, error.message]);

  return (
    <div
      role="alert"
      data-error-kind={error.kind}
      className="flex flex-col gap-3 rounded-[14px] border border-[var(--danger)]/35 bg-[var(--danger)]/5 p-3.5 dark:border-[var(--danger)]/40 dark:bg-[color-mix(in_srgb,var(--danger)_12%,var(--raised))] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]"
        />
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-[var(--danger)]">{copy.title}</p>
          <p className="mt-0.5 break-words text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            {copy.body}
          </p>
        </div>
      </div>
      {copy.showRetry && onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--danger)]/40 bg-[var(--paper)] px-3.5 text-[13px] font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger)]/10 dark:bg-[var(--raised)] dark:hover:bg-[color-mix(in_srgb,var(--danger)_18%,var(--raised))]"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
