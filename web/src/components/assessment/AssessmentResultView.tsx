"use client";

// Plain-English result of a short test: pass celebration or calm review list,
// skills checked, and per-question feedback cards. Zero numeric percentages or IDs.

import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CircleCheck, CircleX, LockOpen, RotateCcw } from "lucide-react";
import type { AssessmentItemView, AssessmentResultView as ResultData } from "@/generated/api";
import type { ItemGrade } from "@/generated/domain";
import { COURSE_OUTLINE } from "@/generated/courseOutline";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { RESULT_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import { buildReviewLinks, lessonHref } from "./reviewLinks";

export interface AssessmentResultViewProps {
  result: ResultData;
  items?: readonly AssessmentItemView[];
  retaking: boolean;
  onRetake: () => void;
}

const GROWTH_ACCENT = { "--fin-card-accent": "var(--fin-growth)" } as CSSProperties;
const CASH_ACCENT = { "--fin-card-accent": "var(--fin-cash)" } as CSSProperties;
const PASS_RING_RADIUS = 18;
const PASS_RING_CIRCUMFERENCE = 2 * Math.PI * PASS_RING_RADIUS;
const PASS_RING_STYLE = { "--ring-length": `${PASS_RING_CIRCUMFERENCE}` } as CSSProperties;
const BTN_PRIMARY =
  "lg-btn-primary inline-flex h-10 items-center justify-center gap-2 px-5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-60";
const BTN_GLASS =
  "lg-btn-glass inline-flex h-10 items-center justify-center gap-1.5 px-5 text-[14px] font-medium";

function PassRingEmblem() {
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true" focusable="false" className="size-11">
      <circle cx="22" cy="22" r={PASS_RING_RADIUS} stroke="currentColor" strokeOpacity={0.2} strokeWidth="3" />
      <circle
        cx="22"
        cy="22"
        r={PASS_RING_RADIUS}
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={PASS_RING_CIRCUMFERENCE}
        strokeDashoffset={0}
        transform="rotate(-90 22 22)"
        style={PASS_RING_STYLE}
        className="animate-ring-draw"
      />
      <path d="M14.5 22.5L19.5 27.5L29.5 16.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function resolveLessonTitle(sessionId: string): string | null {
  for (const track of COURSE_OUTLINE) {
    const lesson = track.lessons.find((entry) => entry.id === sessionId);
    if (lesson) return lesson.title;
  }
  return null;
}

function buildQuestionIndex(items?: readonly AssessmentItemView[]) {
  const map = new Map<string, { number: number; prompt: string }>();
  items?.forEach((item, idx) => map.set(item.item_id, { number: idx + 1, prompt: item.prompt }));
  return map;
}

function stripRubricPoints(text: string): string {
  return text.replace(/\s*\(\d+\s*\/\s*\d+(?:\s*(?:pts?|points?))?\)/gi, "").trim();
}

function criterionNotes(grade: ItemGrade): string[] {
  const main = stripRubricPoints(grade.justification);
  const notes: string[] = [];
  for (const criterion of grade.criterion_scores) {
    const text = stripRubricPoints(criterion.justification);
    if (text && text !== main && !notes.includes(text)) notes.push(text);
  }
  return notes;
}

function ItemFeedbackCard({ grade, number, prompt }: { grade: ItemGrade; number: number; prompt?: string }) {
  const notes = criterionNotes(grade);
  const summary = stripRubricPoints(grade.justification);
  const tone = grade.correct
    ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
    : "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink";
  return (
    <li className="fin-metric-tile flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="fin-pill-glass border-[var(--glass-border)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--muted)]">
          Question {number}
        </span>
        <span className={cn("fin-pill-glass inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[12px] font-semibold", tone)}>
          {grade.correct ? <CircleCheck aria-hidden="true" className="size-3.5 shrink-0" /> : <CircleX aria-hidden="true" className="size-3.5 shrink-0" />}
          {grade.correct ? "Correct" : "Not quite"}
        </span>
      </div>
      {prompt ? <p data-course-content="" className="text-[14.5px] font-medium leading-snug text-[var(--ink)]">{prompt}</p> : null}
      {summary || notes.length > 0 ? (
        <div
          data-feedback={grade.correct ? "correct" : "missed"}
          className={cn(
            "rounded-[10px] border px-3.5 py-2.5",
            grade.correct ? "border-fin-cash-border bg-fin-cash-bg" : "border-fin-risk-border bg-fin-risk-bg",
          )}
        >
          {summary ? <div data-course-content=""><MarkdownAnswer text={summary} size="sm" /></div> : null}
          {notes.length > 0 ? (
            <ul className="mt-2 space-y-1 border-t border-[var(--line)] pt-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
              {notes.map((note, idx) => (
                <li key={idx} data-course-content="">{note}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function AssessmentResultView({ result, items, retaking, onRetake }: AssessmentResultViewProps) {
  const reviews = result.passed ? [] : buildReviewLinks(result);
  const nextTitle = result.next_session_id
    ? (result.next_session_title?.trim() || resolveLessonTitle(result.next_session_id))
    : null;
  const questionIndex = buildQuestionIndex(items);
  const heroTone = result.passed
    ? "border-fin-cash-border/60 bg-fin-cash-bg/35"
    : "border-fin-debt-border/60 bg-fin-debt-bg/35";
  const heroInk = result.passed ? "text-fin-cash-ink" : "text-fin-debt-ink";
  const heroBody = result.passed
    ? `${RESULT_COPY.passedBody}${result.next_session_id && nextTitle ? ` ${RESULT_COPY.nextLessonOpen}` : ""}`
    : "Look over the notes below, then try a fresh set of questions whenever you're ready.";

  return (
    <div data-testid="test-result" className="space-y-6">
      <section
        aria-labelledby="result-heading"
        data-result={result.passed ? "passed" : "review"}
        className={cn("lg-glass-card relative flex flex-col gap-5 overflow-hidden rounded-[20px] border p-5 sm:p-6", heroTone)}
      >
        {result.passed ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-44 rounded-t-[20px] bg-[radial-gradient(110%_100%_at_18%_0%,color-mix(in_srgb,var(--fin-cash)_20%,transparent),transparent_68%),radial-gradient(90%_100%_at_55%_0%,color-mix(in_srgb,var(--fin-cash)_12%,transparent),transparent_72%)]"
          />
        ) : null}

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="relative flex shrink-0 items-center justify-center self-start">
            {result.passed ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-3 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--fin-cash)_30%,transparent)_0%,transparent_72%)]"
              />
            ) : null}
            <div aria-hidden="true" className={cn("fin-score-medallion relative flex size-14 shrink-0 items-center justify-center rounded-full border", heroTone, heroInk)}>
              {result.passed ? <PassRingEmblem /> : <RotateCcw className="size-6" />}
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 id="result-heading" className={cn("font-display text-[24px] font-semibold leading-snug tracking-[-0.02em] sm:text-[28px]", heroInk)}>
              {result.passed ? RESULT_COPY.passed : RESULT_COPY.notYet}
            </h2>
            <p className="text-[15.5px] leading-[1.6] text-[var(--ink-2)]">{heroBody}</p>
          </div>
        </div>

        {result.passed && result.next_session_id ? (
          <div className="lg-glass-tile relative flex min-w-0 flex-col gap-1 rounded-[14px] px-4 py-3">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-fin-cash-ink">
              <LockOpen aria-hidden="true" className="size-3.5 shrink-0" />
              <span>Unlocked next</span>
            </p>
            <p className="text-[15px] font-medium leading-snug text-[var(--ink)]">
              {nextTitle ? <span data-course-content="">{nextTitle}</span> : RESULT_COPY.nextLessonOpen}
            </p>
          </div>
        ) : null}

        <div className="relative flex flex-wrap items-center gap-3">
          {result.passed && result.next_session_id ? (
            <Link href={lessonHref(result.next_session_id)} className={BTN_PRIMARY}>
              {nextTitle ? (
                <>
                  {RESULT_COPY.nextLessonPrefix}
                  <span data-course-content="">{nextTitle}</span>
                </>
              ) : (
                "Continue to next lesson"
              )}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          ) : null}
          {result.passed ? null : (
            <button type="button" disabled={retaking} onClick={onRetake} className={BTN_PRIMARY}>
              <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
              {retaking ? RESULT_COPY.retaking : RESULT_COPY.retake}
            </button>
          )}
          <Link href="/learn" className={result.passed && !result.next_session_id ? BTN_PRIMARY : BTN_GLASS}>
            {RESULT_COPY.backToLessons}
          </Link>
        </div>
      </section>

      {reviews.length > 0 ? (
        <ul aria-labelledby="result-heading" className="space-y-3">
          {reviews.map((review) => (
            <li key={review.key} className="fin-metric-tile flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-debt-ink" />
                <p data-course-content="" className="text-[14.5px] leading-[1.55] text-[var(--ink)]">{review.summary}</p>
              </div>
              <Link
                href={review.href}
                className="lg-btn-glass inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-3.5 text-[13px] font-medium text-[var(--blue)]"
              >
                {review.toStep ? RESULT_COPY.reviewStep : RESULT_COPY.reviewLesson}
                <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {result.objective_outcomes.length > 0 ? (
        <section
          aria-labelledby="skills-heading"
          className="fin-widget-card flex flex-col gap-3.5 p-5"
          style={result.passed ? CASH_ACCENT : GROWTH_ACCENT}
        >
          <h3 id="skills-heading" className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
            {RESULT_COPY.skillsChecked}
          </h3>
          <ul className="space-y-2.5">
            {result.objective_outcomes.map((outcome) => (
              <li key={outcome.objective_id} className="fin-metric-tile flex items-start gap-3 px-3.5 py-3 text-[14.5px] leading-[1.55]">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-bold",
                    outcome.passed
                      ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                      : "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink",
                  )}
                >
                  {outcome.passed ? "✓" : "✗"}
                </span>
                <span className="sr-only">
                  {outcome.passed ? RESULT_COPY.skillPassed : RESULT_COPY.skillNotYet}:{" "}
                </span>
                <span data-course-content="" className="text-[var(--ink)]">{outcome.statement}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {result.item_grades.length > 0 ? (
        <section aria-labelledby="feedback-heading" className="fin-widget-card flex flex-col gap-3.5 p-5" style={GROWTH_ACCENT}>
          <h3 id="feedback-heading" className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
            Question feedback
          </h3>
          <ul aria-labelledby="feedback-heading" className="space-y-3">
            {result.item_grades.map((grade, idx) => {
              const meta = questionIndex.get(grade.item_id);
              return (
                <ItemFeedbackCard
                  key={grade.item_id}
                  grade={grade}
                  number={meta?.number ?? idx + 1}
                  prompt={meta?.prompt}
                />
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
