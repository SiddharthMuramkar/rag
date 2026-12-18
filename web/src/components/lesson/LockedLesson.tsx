"use client";

// Shown when the backend says this lesson is not open yet (403). Lessons open
// in course order, so the way forward is the lesson just before this one.

import Link from "next/link";
import { ERRORS } from "@/copy/strings";
import { LESSON_PAGE, LOCKED } from "@/copy/lesson";
import { lessonHref, previousOutlineLesson } from "./lessonOutline";

export interface LockedLessonProps {
  sessionId: string;
}

export function LockedLesson({ sessionId }: LockedLessonProps) {
  const previous = previousOutlineLesson(sessionId);

  return (
    <section
      role="alert"
      data-testid="locked-lesson"
      className="mx-auto mt-10 w-full max-w-[560px] space-y-4 rounded-[24px] border border-[var(--line)] bg-[var(--pane)] p-6 shadow-[var(--shadow-sm)] sm:p-8"
    >
      {previous ? (
        <>
          <h1 className="font-display text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--ink)]">
            {LOCKED.opensAfter} <span data-course-content>{previous.title}</span>
          </h1>
          <Link
            href={lessonHref(previous.id)}
            className="lg-btn-primary inline-flex min-h-[44px] items-center rounded-full px-5 text-[15px] font-semibold"
          >
            {LOCKED.goToPrevious}
          </Link>
        </>
      ) : (
        <>
          <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            {ERRORS.lessonLocked}
          </h1>
          <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">{LOCKED.fallbackBody}</p>
          <Link
            href="/learn"
            className="lg-btn-primary inline-flex min-h-[44px] items-center rounded-full px-5 text-[15px] font-semibold"
          >
            {LESSON_PAGE.backToLessons}
          </Link>
        </>
      )}
    </section>
  );
}
