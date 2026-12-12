"use client";

// The widget-to-tutor loop (SPEC 6.2). A widget describes the learner's latest hands-on move as an
// InteractionReport; WidgetInteractionBar shows it as a colored strip ("You adjusted Debt ratio to 45% →
// WACC fell to 7.82%") and, inside a lesson, offers "Share with Tutor →", which emits
// report_widget_interaction with the context the course action takes (_COURSE_CONTEXT_KEYS in
// ragbot/a2ui_composer.py): lessonId, stepId, widget, interactionType, summary, inputs, outputs and
// baselineOutputs.
//
// The lesson comes from LessonWidgetProvider, which the lesson studio wraps around a concept step's widgets.
// In free-form chat there is no lesson, so the strip shows the change without the button: the action needs a
// lesson and a concept step, and the server would refuse it without them.

import { createContext, useContext, useState, type ReactNode } from "react";
import { Check, Loader2, Send } from "lucide-react";
import {
  INTERACTION_KEY_MAX_CHARS,
  INTERACTION_MAX_ENTRIES,
  INTERACTION_TEXT_MAX_CHARS,
  REPORT_SUMMARY_MAX_CHARS,
  type AssessmentResult,
  type InteractionType,
  type WidgetName,
} from "@/lib/a2ui/schemas";
import {
  buttonClass,
  cn,
  finColor,
  type FinAccent,
  type WidgetActionHandler,
} from "@/components/widgets/shared";

export type LessonWidgetContextValue = {
  /** The lesson the widgets belong to. */
  lessonId: string;
  /** The concept step the widgets illustrate (report_widget_interaction and remediate_concept act on it). */
  stepId: string;
  /** Graded mastery tests by assessment id (POST /api/course/assessment/grade), for LessonAssessmentCard. */
  assessmentResults?: Readonly<Record<string, AssessmentResult>>;
  /** Opens the next lesson; LessonAssessmentCard offers it after a passed test. */
  onContinue?: () => void;
  /** True while the tutor is currently responding to a turn or widget share. */
  busy?: boolean;
  /** Reports mastery-test completion count (answered / total) for Dynamic Island & status pills. */
  onQuizProgress?: (answered: number, total: number) => void;
  /** Switches mobile split pane back to Tutor after sharing a widget interaction. */
  onViewTutorReply?: () => void;
};

const LessonWidgetContext = createContext<LessonWidgetContextValue | null>(null);

/** Puts the widgets below it inside a lesson step, which turns on "Share with Tutor →". */
export function LessonWidgetProvider({
  value,
  children,
}: {
  value: LessonWidgetContextValue;
  children: ReactNode;
}) {
  return <LessonWidgetContext.Provider value={value}>{children}</LessonWidgetContext.Provider>;
}

/** The enclosing lesson step, or null in free-form chat. */
export function useLessonWidget(): LessonWidgetContextValue | null {
  return useContext(LessonWidgetContext);
}

export type InteractionInputValue = number | string | boolean;
export type InteractionOutputValue = number | string | null;

/** A learner's hands-on move with a widget, in the terms the tutor needs to respond to it. */
export type InteractionReport = {
  widget: WidgetName;
  interactionType: InteractionType;
  /** One plain sentence: what the learner changed and what happened. */
  summary: string;
  inputs: Record<string, InteractionInputValue>;
  outputs: Record<string, InteractionOutputValue>;
  /** The outputs before the change (the lesson's values), so the tutor can compare. */
  baselineOutputs?: Record<string, InteractionOutputValue>;
};

function boundedText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function boundedMap<T>(
  map: Record<string, unknown>,
  read: (value: unknown) => T | undefined,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, raw] of Object.entries(map)) {
    if (Object.keys(out).length >= INTERACTION_MAX_ENTRIES) break;
    if (key.length < 1 || key.length > INTERACTION_KEY_MAX_CHARS) continue;
    const value = read(raw);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

const readInput = (value: unknown): InteractionInputValue | undefined => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") return boundedText(value, INTERACTION_TEXT_MAX_CHARS);
  return undefined;
};

const readOutput = (value: unknown): InteractionOutputValue | undefined => {
  if (value === null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return boundedText(value, INTERACTION_TEXT_MAX_CHARS);
  return undefined;
};

/**
 * The report_widget_interaction context for a report: the exact keys the course action takes, with every
 * bound applied (a summary of at most REPORT_SUMMARY_MAX_CHARS, finite numbers only, texts of at most
 * INTERACTION_TEXT_MAX_CHARS, keys of 1 to INTERACTION_KEY_MAX_CHARS, at most INTERACTION_MAX_ENTRIES per
 * map), so the server never refuses it for its shape.
 */
export function interactionContext(
  lesson: Pick<LessonWidgetContextValue, "lessonId" | "stepId">,
  report: InteractionReport,
): Record<string, unknown> {
  const summary = boundedText(report.summary.replace(/\s+/g, " ").trim(), REPORT_SUMMARY_MAX_CHARS);
  const context: Record<string, unknown> = {
    lessonId: lesson.lessonId,
    stepId: lesson.stepId,
    widget: report.widget,
    interactionType: report.interactionType,
    summary: summary || "Explored this visual",
    inputs: boundedMap(report.inputs, readInput),
    outputs: boundedMap(report.outputs, readOutput),
  };
  if (report.baselineOutputs) {
    context.baselineOutputs = boundedMap(report.baselineOutputs, readOutput);
  }
  return context;
}

function reportKey(report: InteractionReport): string {
  return JSON.stringify(report);
}

export type WidgetInteraction = {
  report: InteractionReport | null;
  /** True inside a lesson with an action handler: "Share with Tutor →" can send the report. */
  canShare: boolean;
  /** The current report has been sent. A new move makes a new report, which can be sent again. */
  shared: boolean;
  /** Sends `override` or the current report; false when it cannot (no lesson, no handler, no report). */
  share: (override?: InteractionReport) => boolean;
};

/**
 * Tracks the sharing of a widget's current report. The widget derives `report` from its own state on every
 * render (null while nothing has changed), so the strip always describes the latest move.
 */
export function useWidgetInteraction(
  report: InteractionReport | null,
  onAction?: WidgetActionHandler,
): WidgetInteraction {
  const lesson = useLessonWidget();
  const [sharedKey, setSharedKey] = useState<string | null>(null);
  const canShare = lesson !== null && onAction !== undefined;
  const share = (override?: InteractionReport): boolean => {
    const target = override ?? report;
    if (lesson === null || onAction === undefined || target === null) return false;
    onAction("report_widget_interaction", interactionContext(lesson, target));
    setSharedKey(reportKey(target));
    return true;
  };
  return {
    report,
    canShare: canShare && report !== null,
    shared: report !== null && sharedKey === reportKey(report),
    share,
  };
}

/**
 * The strip a widget shows once the learner has interacted with it: the summary of the move and, inside a
 * lesson, the button that sends it to the tutor. Renders nothing before the first interaction.
 */
export function WidgetInteractionBar({
  interaction,
  accent,
  shareLabel = "Share with Tutor",
  secondaryAction,
  className,
}: {
  interaction: WidgetInteraction;
  accent: FinAccent;
  shareLabel?: string;
  /** Optional inline Reset/Clear control kept mounted in the unified dock to prevent stacked footers. */
  secondaryAction?: ReactNode;
  className?: string;
}) {
  const lesson = useLessonWidget();
  const { report, canShare, shared } = interaction;
  const responding = shared && lesson?.busy === true;
  if (report === null && !secondaryAction) return null;
  return (
    <div
      data-interaction-bar={report ? report.interactionType : undefined}
      className={cn(
        report
          ? "fin-action-dock flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5"
          : "flex flex-wrap items-center justify-end gap-2",
        className,
      )}
      style={report ? { ["--fin-dock-accent" as string]: finColor(accent) } : undefined}
    >
      {report !== null ? (
        <>
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: finColor(accent) }}
          />
          <p
            aria-live="polite"
            data-interaction-summary=""
            className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-[var(--ink)]"
          >
            {report.summary}
          </p>
        </>
      ) : null}
      {secondaryAction || canShare ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {secondaryAction}
          {canShare ? (
            <>
              <button
                type="button"
                disabled={shared}
                aria-busy={responding ? "true" : undefined}
                onClick={() => interaction.share()}
                className={buttonClass(
                  "primary",
                  "min-h-[44px] h-auto shrink-0 py-2 text-[13px] @md:min-h-8 @md:py-1 @md:text-[12.5px]",
                )}
              >
                {responding ? (
                  <>
                    <Loader2 aria-hidden className="size-3.5 animate-spin" />
                    Tutor is responding…
                  </>
                ) : shared ? (
                  <>
                    <Check aria-hidden className="size-3.5" />
                    Sent to tutor
                  </>
                ) : (
                  <>
                    <Send aria-hidden className="size-3.5" />
                    {shareLabel} <span aria-hidden>→</span>
                  </>
                )}
              </button>
              {shared && !responding && lesson?.onViewTutorReply ? (
                <button
                  type="button"
                  data-testid="view-tutor-reply-btn"
                  onClick={lesson.onViewTutorReply}
                  className={buttonClass(
                    "secondary",
                    "min-h-[44px] h-auto shrink-0 py-2 text-[13px] lg:hidden",
                  )}
                >
                  View tutor reply <span aria-hidden>→</span>
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
