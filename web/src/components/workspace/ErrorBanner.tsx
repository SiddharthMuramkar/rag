"use client";

import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";

/** Calm learner-facing error alert styled in PR #57 Liquid Glass. */
export function ErrorBanner({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 rounded-[14px] border border-[var(--danger)]/35 bg-[var(--danger)]/5 p-3.5 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]"
        />
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-[var(--danger)]">{title}</p>
          <p className="mt-0.5 break-words text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            {message}
          </p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="lg-btn-glass h-8 shrink-0 border-[var(--danger)]/40 px-3.5 text-[13px] font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10"
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
