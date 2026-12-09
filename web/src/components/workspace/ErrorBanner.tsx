import type { ErrorEvent } from "@/lib/a2ui/schemas";
import { errorCopy } from "./errorCopy";

/** One banner per turn error. Only provider_unavailable offers Retry. */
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
      className="flex flex-col gap-3 rounded-md border border-negative/40 bg-negative/5 p-4 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-negative">{copy.title}</p>
        <p className="mt-1 break-words text-sm leading-relaxed text-foreground">{copy.body}</p>
      </div>
      {copy.showRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center rounded-full border border-negative px-3 text-sm font-medium text-negative transition-colors hover:bg-negative/10"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
