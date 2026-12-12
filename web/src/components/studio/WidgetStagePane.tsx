"use client";

import {
  BookOpen,
  Calculator,
  Compass,
  FileSearch,
  GraduationCap,
  Maximize2,
  Minimize2,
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

const STAGE_CAPABILITIES = [
  { label: "Live calculators", icon: Calculator },
  { label: "Interactive charts", icon: Compass },
  { label: "Practice checks", icon: GraduationCap },
] as const;

type BodyProps = {
  selectedTurn: Turn | null;
  sourceCount: number;
  sourcesOpen: boolean;
  onOpenSources: () => void;
  activeCourse: CourseModule | null;
  onTriggerPrompt?: (prompt: string) => void;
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
  /** Keeps internal widget `[data-experiment]` footers hidden throughout Lesson Flow. */
  hideInternalExperiment?: boolean;
  /** Desktop / compact-landscape expand/restore toggle for dense financial models and assessments. */
  maximized?: boolean;
  onToggleMaximize?: () => void;
  /** Whether to show the sticky bottom-right Sources pill (hidden on mobile where dock/header hosts Sources). */
  showSourcesPill?: boolean;
};

/**
 * Right Pane visual canvas:
 * Renders the active turn's interactive visual on elevated surfaces, with a floating
 * top-right expand/restore orb (desktop & compact landscape split) and a sticky bottom-right
 * "Sources (N)" Liquid Glass pill on desktop.
 */
export function WidgetStageBody({
  selectedTurn,
  sourceCount,
  sourcesOpen,
  onOpenSources,
  activeCourse,
  lessonContext = null,
  stageTop,
  widgetNote,
  stageOverride,
  emptyState,
  hideInternalExperiment = false,
  maximized = false,
  onToggleMaximize,
  showSourcesPill = true,
}: BodyProps) {
  const hasVisual = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const activePhase = selectedTurn?.phase ?? "retrieving";
  const showSourcesFootnote = showSourcesPill && sourceCount > 0 && !stageOverride;
  const showExpandButton = Boolean(onToggleMaximize) && (hasVisual || Boolean(stageOverride));
  const suppressInnerExperiment = hideInternalExperiment || Boolean(stageTop);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Whisper-quiet floating expand/restore Liquid Glass orb (desktop & compact landscape 812px+) */}
      {showExpandButton && onToggleMaximize ? (
        <button
          type="button"
          data-testid="stage-maximize-toggle"
          aria-label={maximized ? "Restore split view" : "Expand visual stage"}
          title={maximized ? "Restore split view" : "Expand visual stage"}
          onClick={onToggleMaximize}
          className="lg-btn-icon absolute right-3 top-3 z-20 hidden h-11 w-11 opacity-80 transition-opacity [@media(hover:hover)]:hover:opacity-100 focus-visible:opacity-100 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:inline-flex lg:right-3.5 lg:top-3.5 lg:inline-flex lg:h-8 lg:w-8"
        >
          {maximized ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      ) : null}

      <div className="studio-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2.5 sm:p-4 @md:p-5">
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-4",
            showSourcesFootnote && "pb-2",
          )}
        >
          {stageTop ? (
            <div className={cn(showExpandButton && "lg:pr-11 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:pr-12")}>{stageTop}</div>
          ) : null}

          {stageOverride ? (
            stageOverride
          ) : !selectedTurn && emptyState !== undefined ? (
            emptyState
          ) : !selectedTurn ? (
            /* Calm Open Q&A visual canvas preview (no competing prompt cards) */
            <div className="flex flex-1 flex-col justify-center py-2">
              <div className="rounded-[18px] border border-[var(--rule)] bg-[var(--raised)] p-6 shadow-[0_1px_2px_rgba(24,29,22,0.03)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
                <p className="text-[12px] font-medium text-[var(--blue)]">
                  {activeCourse ? activeCourse.title : "Visual stage"}
                </p>
                <h2 className="mt-1.5 font-display text-[23px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
                  {activeCourse
                    ? `Explore ${activeCourse.title} visually.`
                    : "Explore concepts visually here."}
                </h2>
                <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--muted)]">
                  Pick a question or ask anything on the left. Interactive calculators, charts,
                  tables, and practice checks open right here alongside the explanation.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {STAGE_CAPABILITIES.map(({ label, icon: Icon }) => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-2)]"
                    >
                      <Icon className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : hasVisual ? (
            /*
              Keyed by the turn so a new or simpler visual enters with a subtle fade.
              Keep `[&_[data-experiment]]:hidden` active throughout Lesson Flow so internal
              widget experiment footers never pop back up after interaction.
            */
            <div
              key={selectedTurn.id}
              className="flex min-w-0 flex-col gap-4 transition-opacity duration-300 ease-out starting:opacity-0 motion-reduce:transition-none"
            >
              {widgetNote ? (
                <div className={cn(showExpandButton && !stageTop && "lg:pr-11")}>{widgetNote}</div>
              ) : null}
              <section
                aria-label="Interactive visual"
                className={cn(
                  "flex min-w-0 flex-col gap-4",
                  suppressInnerExperiment && "[&_[data-experiment]]:hidden",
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
          ) : selectedTurn.status === "streaming" || selectedTurn.status === "resuming" ? (
            <div
              role="status"
              aria-live="polite"
              className="flex min-w-0 flex-col gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.03)]"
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
                <div className="grid grid-cols-1 gap-2.5 @sm:grid-cols-3">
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
            <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5">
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
            <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5">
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

        {/* Floating sticky bottom-right Sources pill on desktop (mobile uses bottom dock / landscape header) */}
        {showSourcesFootnote ? (
          <div className="pointer-events-none sticky bottom-3 z-20 mt-auto hidden justify-end self-end pt-3 lg:flex">
            <button
              type="button"
              data-testid="sources-trigger"
              aria-expanded={sourcesOpen}
              aria-controls={EVIDENCE_DRAWER_ID}
              onClick={onOpenSources}
              className="lg-glass-pill pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 [@media(hover:hover)]:hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              <span>Sources ({sourceCount})</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
