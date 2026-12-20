"use client";

export type VisualErrorCode = "VALIDATION_FAILED" | "COMPOSITION_ERROR" | "RENDER_ERROR";

export interface VisualErrorCardProps {
  code: VisualErrorCode;
  surfaceId?: string | null;
  details?: readonly string[];
}

/**
 * Calm, plain-English fallback rendered whenever a visual fails schema validation,
 * composition checks, or throws while rendering. Technical diagnostics stay strictly
 * on data-* attributes so zero internal jargon leaks to the learner screen.
 */
export function VisualErrorCard({ code, surfaceId, details = [] }: VisualErrorCardProps) {
  return (
    <div
      role="alert"
      data-visual-error={code}
      data-visual-surface={surfaceId ?? ""}
      data-visual-error-details={details.join(" | ")}
      className="rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-3.5 text-[14px] leading-[1.55] text-[var(--fin-risk-ink)]"
    >
      This visual couldn&apos;t load. Try again.
    </div>
  );
}
