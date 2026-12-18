"use client";

// Shown when the backend says this lesson is not open yet (403).
// Centered PR #57 Liquid Glass card pointing to the prerequisite lesson,
// "Back to your lessons" (/learn), and an "Unlock all lessons" button.

import Link from "next/link";
import { ArrowLeft, ArrowRight, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import type { CurriculumPreferencesResponse } from "@/generated/api";
import { bffPut } from "@/lib/bff";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { ERRORS } from "@/copy/strings";
import { LESSON_PAGE, LOCKED } from "@/copy/lesson";
import { lessonHref, previousOutlineLesson } from "./lessonOutline";

export interface LockedLessonProps {
  sessionId: string;
  /** Optional retry hook invoked right after unlocking all lessons. */
  onRetry?: () => void;
}

export function LockedLesson({ sessionId, onRetry }: LockedLessonProps) {
  const previous = previousOutlineLesson(sessionId);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  async function handleUnlockAll() {
    if (unlocking) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      const response = await bffPut<CurriculumPreferencesResponse>(
        "/api/curriculum/preferences",
        { unlock_all: true },
      );
      dispatchPreferencesChanged({ unlock_all: response.unlock_all });
      onRetry?.();
    } catch {
      setUnlockError("Could not update lesson access. Try again.");
    } finally {
      setUnlocking(false);
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-12">
      <section
        role="alert"
        data-testid="locked-lesson"
        className="lg-glass-card w-full max-w-[540px] space-y-5 rounded-[24px] p-6 sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="lg-glass-tile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)]"
          >
            <Lock className="h-4 w-4" />
          </span>
          <p className="text-[12.5px] font-medium text-[var(--muted)]">Locked lesson</p>
        </div>

        {previous ? (
          <>
            <h1 className="font-display text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--ink)]">
              {LOCKED.opensAfter}{" "}
              <span data-course-content="">{previous.title}</span>
            </h1>

            <p className="text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
              Each lesson builds on the ideas before it. Start with the earlier lesson, or unlock
              all lessons to explore freely.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href={lessonHref(previous.id)}
                className="lg-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-5 text-[14.5px] font-semibold"
              >
                <span>{LOCKED.goToPrevious}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>

              <Link
                href={JOURNEY_HREF}
                className="lg-btn-glass inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-[14px] font-medium text-[var(--ink)]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Back to your lessons</span>
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              {ERRORS.lessonLocked}
            </h1>

            <p className="text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
              {LOCKED.fallbackBody}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href={JOURNEY_HREF}
                className="lg-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-5 text-[14.5px] font-semibold"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{LESSON_PAGE.backToLessons}</span>
              </Link>
            </div>
          </>
        )}

        <div className="lg-glass-divider border-t pt-4">
          <button
            type="button"
            data-testid="locked-lesson-unlock-all"
            disabled={unlocking}
            onClick={() => void handleUnlockAll()}
            className="lg-btn-glass inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full px-4 text-[13.5px] font-medium text-[var(--ink)] disabled:opacity-55"
          >
            <LockOpen className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" aria-hidden="true" />
            <span>{unlocking ? "Unlocking…" : "Unlock all lessons"}</span>
          </button>
          {unlockError ? (
            <p className="mt-2 text-[13px] text-[var(--danger)]">{unlockError}</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
