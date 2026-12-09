import type { ErrorEvent } from "@/lib/a2ui/schemas";
import { errorCopy } from "./errorCopy";

/** Swiss alert banner per turn error. Only provider_unavailable offers Retry. */
export function ErrorBanner({
  error,
  onRetry,
}: {
  error: ErrorEvent;
  onRetry: () => void;
}) {
  const copy = errorCopy(error);
  return (
    <div
      role="alert"
      data-error-kind={error.kind}
      className="flex flex-col gap-3 rounded-[8px] border border-[var(--danger)]/45 bg-[var(--danger)]/5 p-3.5 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-medium uppercase tracking-[0.06em] text-[var(--danger)]">
          {copy.title}
        </p>
        <p className="mt-1 break-words text-[13.5px] leading-relaxed text-[var(--ink)]">
          {copy.body}
        </p>
      </div>
      {copy.showRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center rounded-[7px] border border-[var(--danger)] bg-[var(--paper)] px-3 text-[13px] font-semibold text-[var(--danger)] transition-colors duration-[140ms] hover:bg-[var(--danger)]/10"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
