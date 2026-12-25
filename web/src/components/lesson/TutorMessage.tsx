"use client";

// One exchange in the tutor conversation: optional editorial step header,
// Liquid Glass learner bubble, frosted tutor card, and optional concept pills.

import type { ClassroomTurn } from "@/generated/classroom";
import type { StepClip } from "@/generated/lesson-steps";
import { stepOf } from "@/copy/glass/strings";
import {
  LearnerBubble,
  TutorMessage as ThreadTurn,
  type TutorMessageProps as ThreadTurnProps,
} from "@/components/player/Thread";

export interface StepHeaderMeta {
  index: number;
  total: number;
  title: string;
  isCurrent: boolean;
  hasVisual: boolean;
}

export interface TutorMessageProps extends ThreadTurnProps {
  turn: ClassroomTurn;
  own?: StepClip | null;
  /** Optional editorial header shown on the first turn of each lesson step. */
  stepMeta?: StepHeaderMeta | null;
  /** Optional concept ids shown as clickable Liquid Glass pills below the reply. */
  concepts?: readonly string[];
  onOpenConcept?: (conceptId: string) => void;
}

/** Turn a course idea id into words for its chip ("concept.free_cash_flow" -> "free cash flow"). */
export function conceptChipLabel(conceptId: string): string {
  return conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

export { LearnerBubble };

export function TutorMessage({
  turn,
  last = false,
  own,
  onAsk,
  onClip,
  onLook,
  stepMeta = null,
  concepts,
  onOpenConcept,
}: TutorMessageProps) {
  const uniqueConcepts = concepts ? Array.from(new Set(concepts)) : [];

  return (
    <div className="grid min-w-0 gap-4">
      {stepMeta ? (
        <div className="flex flex-col gap-1 border-b border-[var(--rule)] pb-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--muted)]">
            <span className="tabular-nums">{stepOf(stepMeta.index, stepMeta.total)}</span>
            {stepMeta.isCurrent && stepMeta.hasVisual ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--blue)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--blue)]" />
                <span>On stage</span>
              </span>
            ) : null}
          </div>
          <h2
            data-course-content=""
            className="font-display text-[20px] font-semibold leading-[1.28] tracking-[-0.02em] text-[var(--ink)]"
          >
            {stepMeta.title}
          </h2>
        </div>
      ) : null}

      <ThreadTurn
        turn={turn}
        last={last}
        own={own}
        onAsk={onAsk}
        onClip={onClip}
        onLook={onLook}
      />

      {uniqueConcepts.length > 0 && onOpenConcept ? (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {uniqueConcepts.map((conceptId) => (
            <button
              key={conceptId}
              type="button"
              onClick={() => onOpenConcept(conceptId)}
              data-testid="term-chip"
              data-course-content=""
              className="lg-glass-pill lg-pill inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center px-3.5 py-1.5 text-[13px] font-medium text-[var(--blue)] transition-colors hover:[background:var(--glass-bg-hover)] hover:text-[var(--ink)] forced-colors:border-[1.5px] forced-colors:border-[ButtonText] motion-reduce:transition-none"
            >
              {conceptChipLabel(conceptId)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
