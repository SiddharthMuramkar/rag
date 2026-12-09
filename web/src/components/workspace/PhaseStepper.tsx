import { PHASES, type Phase } from "@/lib/a2ui/schemas";
import { cn } from "./cn";

type StepState = "complete" | "current" | "upcoming";

const STEP_LABELS: Record<Phase, string> = {
  retrieving: "Retrieving",
  reranking: "Reranking",
  generating: "Generating",
  composing_ui: "Composing Widgets",
};

/**
 * Phase stepper driven by turn.phase. Steps before the current phase are complete, the
 * current one is marked with aria-current, and later steps are upcoming. A finished turn
 * (status "done") shows every step complete. Before the first phase event, the first step
 * is current.
 */
export function PhaseStepper({
  phase,
  status,
}: {
  phase: Phase | null;
  status: "streaming" | "done" | "error";
}) {
  const currentIndex =
    status === "done" ? PHASES.length : phase === null ? 0 : PHASES.indexOf(phase);
  const currentLabel =
    currentIndex < PHASES.length ? STEP_LABELS[PHASES[currentIndex]] : "Complete";

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Answer progress" className="flex flex-wrap items-center gap-x-2 gap-y-2">
        {PHASES.map((step, index) => {
          const state: StepState =
            index < currentIndex ? "complete" : index === currentIndex ? "current" : "upcoming";
          return (
            <li
              key={step}
              data-phase={step}
              data-state={state}
              aria-current={state === "current" ? "step" : undefined}
              className="flex min-w-0 items-center gap-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[0.65rem] tabular-nums",
                  state === "complete" && "border-accent bg-accent text-accent-foreground",
                  state === "current" &&
                    "border-brass bg-highlight text-foreground motion-safe:animate-pulse",
                  state === "upcoming" && "border-border text-muted-foreground",
                )}
              >
                {index + 1}
              </span>
              <span
                className={cn(
                  "text-sm",
                  state === "upcoming" ? "text-muted-foreground" : "text-foreground",
                  state === "current" && "font-medium",
                )}
              >
                {STEP_LABELS[step]}
              </span>
              {index < PHASES.length - 1 ? (
                <span aria-hidden="true" className="mx-1 hidden h-px w-6 bg-border sm:block" />
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {status === "error" ? "Stopped." : `Current step: ${currentLabel}`}
      </p>
    </div>
  );
}
