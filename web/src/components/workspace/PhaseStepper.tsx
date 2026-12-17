import type { Phase } from "@/lib/a2ui/schemas";

const PHASE_LABELS: Record<Phase, string> = {
  retrieving: "Reading the lesson…",
  reranking: "Finding key ideas…",
  generating: "Writing an explanation…",
  composing_ui: "Preparing your visual…",
};

/**
 * Gentle plain-English streaming status driven by the 4 SSE wire phases
 * (`retrieving`, `reranking`, `generating`, `composing_ui`).
 * Preserves `data-phase` and `aria-live="polite"`, and unmounts cleanly once `status !== "streaming"`.
 */
export function PhaseStepper({
  phase,
  status,
}: {
  phase: Phase | null;
  status: "streaming" | "done" | "error";
}) {
  if (status !== "streaming") return null;

  const activePhase: Phase = phase ?? "retrieving";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Answer progress"
      data-phase={activePhase}
      data-state="current"
      className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--muted)]"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full bg-[var(--blue)] motion-safe:animate-pulse"
      />
      <span>{PHASE_LABELS[activePhase]}</span>
    </div>
  );
}
