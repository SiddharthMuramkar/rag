// One lesson inside a class on the Lessons home. Open lessons link to the
// lesson; locked lessons are plain text with the reason in plain words.

import Link from "next/link";
import { Check } from "lucide-react";
import { LESSON_STATUS_LABELS, TEST_LABELS, type LessonStatus } from "@/copy/labels";
import { LESSON_ROW } from "@/copy/lessons";
import { ERRORS } from "@/copy/strings";
import { cn } from "@/lib/cn";
import { lessonHref, testHref, type LessonItem } from "./lessonsModel";

const PILL_CLASS: Readonly<Record<LessonStatus, string>> = {
  done: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
  next: "border-[var(--blue)]/30 bg-[var(--blue)]/10 text-[var(--blue)]",
  locked: "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--muted)]",
};

function StatusPill({ status }: { status: LessonStatus }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium",
        PILL_CLASS[status],
      )}
    >
      {LESSON_STATUS_LABELS[status]}
      {status === "done" ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : null}
    </span>
  );
}

function LockedReason({ previousTitle }: { previousTitle: string | null }) {
  if (previousTitle === null) return <p className="text-[14px] text-[var(--muted)]">{ERRORS.lessonLocked}</p>;
  return (
    <p className="text-[14px] text-[var(--muted)]">
      {LESSON_ROW.opensAfterPrefix} <span data-course-content>{previousTitle}</span>
    </p>
  );
}

export function LessonRow({ item }: { item: LessonItem }) {
  const { lesson, status, previousTitle } = item;
  const { session } = lesson;
  const locked = status === "locked";
  const testId = lesson.in_progress_assessment_id;

  return (
    <li
      data-testid="lesson-row"
      data-status={status}
      className="flex items-start gap-3 border-t border-[var(--rule)] px-4 py-3.5 first:border-t-0 sm:px-5"
    >
      <div className="min-w-0 flex-1 space-y-1">
        {locked ? (
          <p data-course-content className="text-[16px] font-medium text-[var(--muted)]">
            {session.title}
          </p>
        ) : (
          <Link
            href={lessonHref(session.session_id)}
            data-course-content
            className="inline-flex min-h-[28px] items-center py-0.5 text-[16px] font-medium text-[var(--ink)] underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
          >
            {session.title}
          </Link>
        )}
        {session.has_test ? (
          <p className="text-[14px] text-[var(--muted)]">{TEST_LABELS.endsWithTest}</p>
        ) : null}
        {locked ? <LockedReason previousTitle={previousTitle} /> : null}
        {testId !== null && !locked ? (
          <p>
            <Link
              href={testHref(testId)}
              className="inline-flex min-h-[28px] items-center text-[14px] font-medium text-[var(--blue)] underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              {LESSON_ROW.finishTest}
            </Link>
          </p>
        ) : null}
      </div>
      <StatusPill status={status} />
    </li>
  );
}
