"use client";

// Single-column "Worth another look" review list for Notebook Tab 3.
// Supports inline FormulaRecallCard expansion for formula_recall items, inline answer-stripped
// step_check choices (PUT /api/classroom/{session_id}/progress omitting `positions`),
// shaky short-test revisit rows, and legacy static `rows`.
// Never shows dates, day counts, countdowns, or raw identifiers.

import { useCallback, useMemo, useState } from "react";
import { LessonLink } from "@/components/lessons/LessonLink";
import { afterYouCan, goalsOf } from "@/components/progress/abilities";
import { FormulaRecallCard } from "@/components/vault/FormulaRecallCard";
import { classLabel, PROGRESS_COPY } from "@/copy/glass/progress";
import { NOTEBOOK } from "@/copy/notebook";
import { PROGRESS } from "@/copy/progress";
import type { IdeaToRefresh } from "@/generated/api";
import { bffPut, isBffError } from "@/lib/bff";
import { cn } from "@/lib/cn";
import type { Outline } from "@/lib/findLessons";
import { stepHref } from "@/lib/links";
import { LESSON_TITLE_MAP, type RefreshRow } from "./progressModel";

export type RefreshListRow = Omit<RefreshRow, "lessonTitle" | "href"> & {
  lessonTitle?: string | null;
  href?: string | null;
};

export interface RefreshListProps {
  /** Raw due items from `/api/mastery` (`due_for_refresh`), ranked by the unified scheduler. */
  ideas?: readonly IdeaToRefresh[];
  /** Lesson IDs where a recent short test had gaps (merged after `ideas` without duplicates). */
  shakySessionIds?: readonly string[];
  /** Optional lesson step outline for plain-English goal wording on shaky rows. */
  outline?: Outline | null;
  /** Legacy static row list (used when `ideas` is omitted). */
  rows?: readonly RefreshListRow[];
  /** Invoked when a formula recall or inline step check completes so Tab 3 refreshes. */
  onItemCleared?: () => void;
  /** Suppress the section heading when rendered under a parent heading. */
  hideHeading?: boolean;
  className?: string;
}

type ReviewEntry =
  | {
      kind: "idea";
      key: string;
      idea: IdeaToRefresh;
      classNumber: number;
      lessonTitle: string | null;
    }
  | {
      kind: "row";
      key: string;
      row: RefreshListRow;
    };

function inferClassNumber(lessonId: string | null): number {
  if (!lessonId) return 1;
  const match = lessonId.match(/^session\.(\d+)_/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1 && parsed <= 7) return parsed;
  }
  return 1;
}

function buildReviewEntries(
  ideas: readonly IdeaToRefresh[] | undefined,
  shakySessionIds: readonly string[] | undefined,
  outline: Outline | null | undefined,
  rows: readonly RefreshListRow[] | undefined,
): ReviewEntry[] {
  if (ideas === undefined && shakySessionIds === undefined) {
    return (rows ?? []).map((row) => ({ kind: "row", key: row.key, row }));
  }

  const entries: ReviewEntry[] = [];
  const seenKeys = new Set<string>();
  const coveredStepSessions = new Set<string>();

  for (let index = 0; index < (ideas ?? []).length; index += 1) {
    const idea = (ideas ?? [])[index];
    const key =
      idea.action_kind === "formula_recall" && idea.formula_id
        ? `formula:${idea.formula_id}`
        : `idea:${idea.concept_id}:${idea.introduced_in_session_id ?? index}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    if (idea.introduced_in_session_id && idea.action_kind === "step_check") {
      coveredStepSessions.add(idea.introduced_in_session_id);
    }

    entries.push({
      kind: "idea",
      key,
      idea,
      classNumber: inferClassNumber(idea.introduced_in_session_id),
      lessonTitle: idea.introduced_in_session_id
        ? (LESSON_TITLE_MAP.get(idea.introduced_in_session_id) ?? null)
        : null,
    });
  }

  for (const sessionId of shakySessionIds ?? []) {
    if (coveredStepSessions.has(sessionId)) continue;
    const key = `shaky:${sessionId}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const lessonTitle = LESSON_TITLE_MAP.get(sessionId) ?? null;
    const goalRest = outline ? afterYouCan(goalsOf(sessionId, outline)[0] ?? "") : null;
    entries.push({
      kind: "row",
      key,
      row: {
        key,
        name: goalRest ? PROGRESS.stillAsk(goalRest) : (lessonTitle ?? NOTEBOOK.review.revisitLesson),
        lessonTitle,
        classNumber: inferClassNumber(sessionId),
        lessonId: sessionId,
        href: stepHref(sessionId, 1),
      },
    });
  }

  return entries;
}

/** Pure item count helper so Notebook Tab 3 knows whether to auto-open disclosures below. */
export function countActiveReviewItems(
  ideas: readonly IdeaToRefresh[] | undefined,
  shakySessionIds: readonly string[] | undefined,
): number {
  return buildReviewEntries(ideas, shakySessionIds, null, undefined).length;
}

interface StepCheckFeedback {
  choiceIndex: number;
  reply: string;
  cleared: boolean;
  error: string | null;
}

export function RefreshList({
  ideas,
  shakySessionIds,
  outline,
  rows,
  onItemCleared,
  hideHeading = false,
  className,
}: RefreshListProps) {
  const entries = useMemo(
    () => buildReviewEntries(ideas, shakySessionIds, outline, rows),
    [ideas, outline, rows, shakySessionIds],
  );
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [stepCheckState, setStepCheckState] = useState<Record<string, StepCheckFeedback>>({});

  const handleStepChoice = useCallback(
    async (entryKey: string, sessionId: string, step: number, choiceIndex: number, reply: string) => {
      if (submittingKey === entryKey) return;
      setSubmittingKey(entryKey);
      setStepCheckState((prev) => ({
        ...prev,
        [entryKey]: { choiceIndex, reply, cleared: false, error: null },
      }));

      try {
        // Omit `positions` so backend treats this lone answer as an explicit recall check.
        await bffPut(`/api/classroom/${encodeURIComponent(sessionId)}/progress`, {
          answers: { [String(step)]: choiceIndex },
        });
        setStepCheckState((prev) => ({
          ...prev,
          [entryKey]: { choiceIndex, reply, cleared: true, error: null },
        }));
        onItemCleared?.();
      } catch (err: unknown) {
        setStepCheckState((prev) => ({
          ...prev,
          [entryKey]: {
            choiceIndex,
            reply,
            cleared: false,
            error: isBffError(err) ? err.message : NOTEBOOK.review.checkError,
          },
        }));
      } finally {
        setSubmittingKey((current) => (current === entryKey ? null : current));
      }
    },
    [onItemCleared, submittingKey],
  );

  return (
    <section
      aria-labelledby={hideHeading ? undefined : "progress-refresh"}
      aria-label={hideHeading ? NOTEBOOK.review.heading : undefined}
      data-testid="progress-refresh"
      className={cn("space-y-3", className)}
    >
      {!hideHeading ? (
        <div className="space-y-1">
          <h2
            id="progress-refresh"
            className="font-display text-[17px] font-semibold text-[var(--ink)]"
          >
            {PROGRESS_COPY.refreshHeading}
          </h2>
          <p className="text-[14px] text-[var(--ink-2)]">
            {entries.length > 0 ? NOTEBOOK.review.intro : NOTEBOOK.review.empty}
          </p>
        </div>
      ) : entries.length === 0 ? (
        <p className="text-[14.5px] text-[var(--ink-2)]">{NOTEBOOK.review.empty}</p>
      ) : null}

      {entries.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => {
            if (entry.kind === "row") {
              const { row } = entry;
              const href = row.href ?? (row.lessonId ? stepHref(row.lessonId, 1) : null);
              const showLessonTitle = Boolean(row.lessonTitle && row.lessonTitle !== row.name);
              return (
                <li
                  key={entry.key}
                  className="lg-glass-card flex flex-col gap-1.5 rounded-[14px] px-4 py-3.5"
                >
                  <p className="text-[12.5px] text-[var(--ink-2)]">
                    {classLabel(row.classNumber)}
                    {showLessonTitle ? (
                      <>
                        {" · "}
                        <span data-course-content="">{row.lessonTitle}</span>
                      </>
                    ) : null}
                  </p>
                  <p
                    data-course-content=""
                    className="text-[15px] font-semibold leading-snug text-[var(--ink)]"
                  >
                    {row.name}
                  </p>
                  {href ? (
                    <LessonLink
                      href={href}
                      className="inline-flex min-h-[44px] items-center self-start text-[14px] font-medium text-[var(--blue)] underline-offset-4 hover:underline"
                    >
                      {PROGRESS_COPY.revisit}
                    </LessonLink>
                  ) : null}
                </li>
              );
            }

            const { idea, classNumber, lessonTitle } = entry;
            const isFormula = idea.action_kind === "formula_recall" && Boolean(idea.formula_id);
            const hasStepCheck =
              idea.action_kind === "step_check" &&
              Boolean(idea.step_question && idea.introduced_in_session_id && idea.step);
            const expanded = expandedKey === entry.key;
            const lessonLinkHref = idea.introduced_in_session_id
              ? stepHref(idea.introduced_in_session_id, idea.step ?? 1)
              : null;
            const showLessonTitle = Boolean(lessonTitle && lessonTitle !== idea.name);
            const checkFeedback = stepCheckState[entry.key];

            return (
              <li
                key={entry.key}
                data-testid="review-item"
                data-action-kind={idea.action_kind}
                className="lg-glass-card space-y-3 rounded-[14px] px-4 py-3.5"
              >
                <div className="space-y-1">
                  <p className="text-[12.5px] text-[var(--ink-2)]">
                    {classLabel(classNumber)}
                    {showLessonTitle ? (
                      <>
                        {" · "}
                        <span data-course-content="">{lessonTitle}</span>
                      </>
                    ) : null}
                  </p>
                  <p
                    data-course-content=""
                    className="text-[15.5px] font-semibold leading-snug text-[var(--ink)]"
                  >
                    {idea.name}
                  </p>
                  {idea.has_active_misconception ? (
                    <p
                      data-course-content={idea.misconception_summary ? "" : undefined}
                      className="text-[13px] leading-snug text-[var(--fin-debt-ink)]"
                    >
                      {idea.misconception_summary ?? NOTEBOOK.review.misconceptionCue}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isFormula ? (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setExpandedKey(expanded ? null : entry.key)}
                      className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
                    >
                      {expanded ? NOTEBOOK.review.closeCheck : NOTEBOOK.review.practiceFormula}
                    </button>
                  ) : hasStepCheck ? (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setExpandedKey(expanded ? null : entry.key)}
                      className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
                    >
                      {expanded ? NOTEBOOK.review.closeCheck : NOTEBOOK.review.quickCheck}
                    </button>
                  ) : null}

                  {lessonLinkHref ? (
                    <LessonLink
                      href={lessonLinkHref}
                      className="lg-btn-ghost inline-flex min-h-[44px] items-center px-3 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                    >
                      {isFormula || hasStepCheck
                        ? NOTEBOOK.review.openLesson
                        : PROGRESS_COPY.revisit}
                    </LessonLink>
                  ) : null}
                </div>

                {expanded && isFormula && idea.formula_id ? (
                  <FormulaRecallCard
                    formulaId={idea.formula_id}
                    formulaName={idea.name}
                    initialStage={idea.due_stage ?? "auto"}
                    onCompleted={() => {
                      onItemCleared?.();
                    }}
                    onClose={() => setExpandedKey(null)}
                  />
                ) : null}

                {expanded &&
                hasStepCheck &&
                idea.step_question &&
                idea.introduced_in_session_id &&
                idea.step ? (
                  <div
                    data-testid="inline-step-check"
                    className="lg-glass-tile space-y-3 rounded-[12px] border border-[var(--glass-border)] p-3.5"
                  >
                    <p
                      data-course-content=""
                      className="text-[14.5px] leading-relaxed text-[var(--ink)]"
                    >
                      {idea.step_question.prompt}
                    </p>
                    <div className="flex flex-col gap-2">
                      {idea.step_question.choices.map((choice, choiceIdx) => {
                        const chosen = checkFeedback?.choiceIndex === choiceIdx;
                        const busy = submittingKey === entry.key;
                        return (
                          <button
                            key={`${entry.key}-choice-${choiceIdx}`}
                            type="button"
                            disabled={busy}
                            aria-pressed={chosen}
                            onClick={() =>
                              void handleStepChoice(
                                entry.key,
                                idea.introduced_in_session_id as string,
                                idea.step as number,
                                choiceIdx,
                                choice.reply,
                              )
                            }
                            className={cn(
                              "lg-btn-glass flex min-h-[44px] w-full items-center justify-start rounded-[12px] px-4 py-2.5 text-left text-[14px] font-medium text-[var(--ink)]",
                              chosen && "border-[var(--blue)] bg-[var(--blue-wash)]",
                            )}
                          >
                            <span data-course-content="">{choice.text}</span>
                          </button>
                        );
                      })}
                    </div>

                    {checkFeedback ? (
                      <div
                        role="status"
                        aria-live="polite"
                        className="space-y-1.5 rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper)]/75 px-3.5 py-2.5"
                      >
                        <p
                          data-course-content=""
                          className="text-[14px] leading-relaxed text-[var(--ink)]"
                        >
                          {checkFeedback.reply}
                        </p>
                        {checkFeedback.cleared ? (
                          <p className="text-[12.5px] text-[var(--fin-cash-ink)]">
                            {NOTEBOOK.review.clearedStatus}
                          </p>
                        ) : null}
                        {checkFeedback.error ? (
                          <p role="alert" className="text-[13px] text-[var(--fin-risk-ink)]">
                            {checkFeedback.error}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
