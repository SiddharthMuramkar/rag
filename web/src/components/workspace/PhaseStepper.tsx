import { Check } from "lucide-react";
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
 * Swiss mono phase stepper driven by turn.phase. Preserves data-phase, data-state,
 * aria-current="step", and aria-label="Answer progress".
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
    <div className="flex flex-col gap-1.5">
      <ol aria-label="Answer progress" className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {PHASES.map((step, index) => {
          const state: StepState =
            index < currentIndex ? "complete" : index === currentIndex ? "current" : "upcoming";
          return (
            <li
              key={step}
              data-phase={step}
              data-state={state}
              aria-current={state === "current" ? "step" : undefined}
              className="flex min-w-0 items-center gap-1.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border font-mono text-[10px] tabular-nums",
                  state === "complete" &&
                    "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]",
                  state === "current" &&
                    "border-[var(--blue)] bg-[var(--blue-wash)] font-semibold text-[var(--blue)] motion-safe:animate-pulse",
                  state === "upcoming" &&
                    "border-[var(--rule)] bg-[var(--paper)] text-[var(--faint)]",
                )}
              >
                {state === "complete" ? <Check className="h-2.5 w-2.5" strokeWidth={2.6} /> : index + 1}
              </span>
              <span
                className={cn(
                  "font-mono text-[11.5px]",
                  state === "upcoming" ? "text-[var(--faint)]" : "text-[var(--ink-2)]",
                  state === "current" && "font-medium text-[var(--ink)]",
                )}
              >
                {STEP_LABELS[step]}
              </span>
              {index < PHASES.length - 1 ? (
                <span aria-hidden="true" className="hidden h-px w-3 bg-[var(--rule)] @sm:block" />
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
