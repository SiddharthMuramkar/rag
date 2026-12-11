"use client";

import {
  ArrowUpRight,
  BookOpen,
  Calculator,
  Compass,
  FileSearch,
  GraduationCap,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/workspace/cn";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID, type Phase } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import type { CourseModule } from "@/lib/curriculum/curriculum";
import { EVIDENCE_DRAWER_ID } from "./SourcesSheet";
import { LessonWidgetProvider, type LessonWidgetContextValue } from "./WidgetInteractionBar";

export { EVIDENCE_DRAWER_ID };

const PHASE_COPY: Record<Phase, { title: string; detail: string }> = {
  retrieving: {
    title: "Reading the lesson…",
    detail: "Finding the right notes and examples from Prof. Damodaran's course.",
  },
  reranking: {
    title: "Finding key ideas…",
    detail: "Selecting the clearest lecture passages for this concept.",
  },
  generating: {
    title: "Writing an explanation…",
    detail: "Putting together a clear, step-by-step reply on the left.",
  },
  composing_ui: {
    title: "Preparing your visual…",
    detail: "Setting up an interactive visual you can explore right here.",
  },
};

const QUICK_VISUAL_EXAMPLES = [
  {
    label: "Cost of Capital & Valuation",
    caption: "Explore discount rates and company value live",
    icon: Calculator,
    prompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
  },
  {
    label: "Company Life Cycle",
    caption: "See how financing shifts from start-up to maturity",
    icon: Compass,
    prompt:
      "How do a firm's financing and dividend choices change as it moves through the corporate life cycle?",
  },
  {
    label: "Practice Check",
    caption: "Try a real NYU Stern exam question",
    icon: GraduationCap,
    prompt:
      "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
  },
] as const;

type BodyProps = {
  selectedTurn: Turn | null;
  sourceCount: number;
  sourcesOpen: boolean;
  onOpenSources: () => void;
  activeCourse: CourseModule | null;
  onTriggerPrompt: (prompt: string) => void;
  /** Inside a lesson: the lesson and step the interactive visual reports to. */
  lessonContext?: LessonWidgetContextValue | null;
  /** Shown above the visual, e.g. the "Try this experiment" callout. */
  stageTop?: ReactNode;
  /** Shown directly over the active turn's visual (e.g. "Simpler view" note or pending state). */
  widgetNote?: ReactNode;
  /** Shown instead of the selected turn's visual, e.g. the mastery test. */
  stageOverride?: ReactNode;
  /** Shown instead of the default empty stage when there is no turn yet. */
  emptyState?: ReactNode;
};

/**
 * Right Pane visual canvas:
 * Renders the active turn's interactive visual cleanly on a crisp solid surface,
 * with a whisper-quiet bottom-right "Sources (N)" trigger opening `SourcesSheet`.
 */
export function WidgetStageBody({
  selectedTurn,
  sourceCount,
  sourcesOpen,
  onOpenSources,
  activeCourse,
  onTriggerPrompt,
  lessonContext = null,
  stageTop,
  widgetNote,
  stageOverride,
  emptyState,
}: BodyProps) {
  const hasVisual = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const activePhase = selectedTurn?.phase ?? "retrieving";
  const showSourcesFootnote = sourceCount > 0 && !stageOverride;

  return (
    <div className="studio-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto p-4 @md:p-5">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {stageTop}
        {stageOverride ? (
          stageOverride
        ) : !selectedTurn && emptyState ? (
          emptyState
        ) : !selectedTurn ? (
          <div className="flex flex-col gap-5 py-2">
            <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.03)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
              <h2 className="font-display text-[23px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
                {activeCourse
                  ? `Explore ${activeCourse.title} visually.`
                  : "Explore this lesson's visual here."}
              </h2>
              <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--muted)]">
                Ask any finance question on the left to open interactive calculators, charts,
                tables, slides, and practice checks right alongside the explanation.
              </p>
            </div>

            <div>
              <p className="mb-2.5 text-[12px] font-medium text-[var(--muted)]">
                Try an interactive example
              </p>
              <div className="grid grid-cols-1 gap-2.5 @lg:grid-cols-3">
                {QUICK_VISUAL_EXAMPLES.map(({ label, caption, icon: Icon, prompt }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onTriggerPrompt(prompt)}
                    className="group flex cursor-pointer flex-col items-start justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5 text-left shadow-[0_1px_2px_rgba(24,29,22,0.03)] transition-[background-color,border-color,box-shadow,transform] duration-[220ms] ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:border-[var(--line)] hover:shadow-[0_10px_24px_-16px_rgba(24,29,22,0.18)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 dark:hover:shadow-[0_12px_28px_-16px_rgba(0,0,0,0.6)]"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--fill-soft)] text-[var(--ink-2)] transition-colors duration-[180ms] group-hover:bg-[var(--blue-wash)] group-hover:text-[var(--blue)]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-[var(--faint)] transition-[color,transform] duration-[180ms] group-hover:-translate-y-px group-hover:translate-x-px group-hover:text-[var(--ink)] motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </div>
                    <div>
                      <span className="block font-display text-[15px] font-semibold leading-snug text-[var(--ink)]">
                        {label}
                      </span>
                      <span className="mt-1 block text-[12px] leading-snug text-[var(--muted)]">
                        {caption}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : hasVisual ? (
          /*
            Keyed by the turn so a new or simpler visual enters with a subtle fade instead of popping in.
            When `stageTop` (ExperimentBanner) is shown above, hide any duplicate `[data-experiment]`
            prompt rendered inside the card so the learner sees "Try this experiment" once.
          */
          <div
            key={selectedTurn.id}
            className="flex min-w-0 flex-col gap-4 transition-opacity duration-300 ease-out motion-reduce:transition-none starting:opacity-0"
          >
            {widgetNote}
            <section
              aria-label="Interactive visual"
              className={cn(
                "flex min-w-0 flex-col gap-4",
                stageTop ? "[&_[data-experiment]]:hidden" : undefined,
              )}
            >
              {lessonContext ? (
                <LessonWidgetProvider value={lessonContext}>
                  <RagSurface processor={selectedTurn.processor} surfaceId={WIDGETS_SURFACE_ID} />
                </LessonWidgetProvider>
              ) : (
                <RagSurface processor={selectedTurn.processor} surfaceId={WIDGETS_SURFACE_ID} />
              )}
            </section>
          </div>
        ) : selectedTurn.status === "streaming" ? (
          <div
            role="status"
            aria-live="polite"
            className="flex min-w-0 flex-col gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.03)]"
          >
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--blue)] motion-safe:animate-pulse"
              />
              <h3 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                {PHASE_COPY[activePhase].title}
              </h3>
            </div>
            <p className="-mt-2 text-[13.5px] leading-relaxed text-[var(--muted)]">
              {PHASE_COPY[activePhase].detail}
            </p>

            {/* Calm visual skeleton preview */}
            <div className="flex min-w-0 flex-col gap-3 pt-1" aria-hidden="true">
              <div className="grid grid-cols-1 gap-2.5 @xs:grid-cols-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="min-w-0 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3"
                  >
                    <div className="h-2.5 w-3/5 max-w-14 rounded-full bg-[var(--track)] motion-safe:animate-pulse" />
                    <div className="mt-2.5 h-5 w-4/5 max-w-20 rounded-[6px] bg-[var(--dim)]/60 motion-safe:animate-pulse" />
                  </div>
                ))}
              </div>
              <div className="min-w-0 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3 w-1/2 max-w-36 rounded-full bg-[var(--track)] motion-safe:animate-pulse" />
                  <div className="h-4 w-1/4 max-w-16 rounded-full bg-[var(--track)] motion-safe:animate-pulse" />
                </div>
                <div className="mt-4 flex h-28 items-end gap-3 border-b border-[var(--rule)] px-2 pb-2">
                  <div className="h-[46%] flex-1 rounded-t-[6px] bg-[var(--track)] motion-safe:animate-pulse" />
                  <div className="h-[68%] flex-1 rounded-t-[6px] bg-[var(--dim)]/65 motion-safe:animate-pulse" />
                  <div className="h-[58%] flex-1 rounded-t-[6px] bg-[var(--track)] motion-safe:animate-pulse" />
                  <div className="h-[88%] flex-1 rounded-t-[6px] bg-[var(--blue)]/25 motion-safe:animate-pulse" />
                  <div className="h-[74%] flex-1 rounded-t-[6px] bg-[var(--track)] motion-safe:animate-pulse" />
                </div>
              </div>
            </div>
          </div>
        ) : selectedTurn.answer?.refusal ? (
          <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
            <p className="text-[12px] font-medium text-[var(--muted)]">Outside this course</p>
            <h3 className="mt-1 font-display text-[19px] font-semibold text-[var(--ink)]">
              No visual for this question
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--muted)]">
              This question isn&apos;t covered in Prof. Damodaran&apos;s course notes. Try asking
              about one of the 7 courses or clearing a topic filter.
            </p>
          </div>
        ) : (
          <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
            <div className="flex items-center gap-2 text-[var(--muted)]">
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              <span className="text-[12px] font-medium">Written explanation</span>
            </div>
            <h3 className="mt-2 font-display text-[19px] font-semibold text-[var(--ink)]">
              No interactive visual for this reply
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--muted)]">
              Ask for a step-by-step calculation, comparison, chart, or practice check to explore
              it interactively here.
            </p>
          </div>
        )}
      </div>

      {/* Whisper-quiet Sources trigger tucked in the bottom-right corner */}
      {showSourcesFootnote ? (
        <div className="mt-4 flex justify-end pt-1">
          <button
            type="button"
            data-testid="sources-trigger"
            aria-expanded={sourcesOpen}
            aria-controls={EVIDENCE_DRAWER_ID}
            onClick={onOpenSources}
            className="lg-glass-pill inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
            <span>Sources ({sourceCount})</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
