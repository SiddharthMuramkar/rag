"use client";

// The finish line: what they can now do, one question from an earlier lesson, and one clear next step.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStart } from "@/components/shorttest/useStart";
import { WRAP_UP } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { PictureRef, StepAnswer } from "@/generated/classroom";
import type { StepLesson } from "@/generated/lesson-steps";
import { bffPut } from "@/lib/bff";
import { classroomPath } from "@/lib/finishLesson";
import { lessonHref, notebookHref, practiceHref, testHref } from "@/lib/links";
import { useOffline } from "@/lib/useOffline";
import { Question } from "./Question";
import type { Classroom } from "./useClassroom";
import { useOtherStep } from "./useOtherStep";

export interface NextLesson { id: string; title: string }
/** A practice on a real company that belongs after this lesson. */
export interface PracticeOffer { id: string; title: string; minutes: number }

const PRIMARY = "lg-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-[15px] font-semibold disabled:opacity-50";
const SECONDARY = "lg-btn-glass inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-[15px] font-medium text-[var(--ink)] disabled:opacity-50";

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function OneFromEarlier({ pick, onSay }: { pick: PictureRef; onSay: (words: string) => void }) {
  const other = useOtherStep(pick);
  const [answer, setAnswer] = useState<StepAnswer | undefined>();
  if (!other) return null;
  const { question } = other.step;
  const onAnswer = (choice: number) => {
    setAnswer((a) => ({ choice, correct: question.choices[choice].correct ?? false, tries: (a?.tries ?? 0) + 1 }));
    void bffPut(`${classroomPath(pick.session_id)}/progress`, { answers: { [String(pick.step)]: choice } }).catch(() => undefined);
  };
  return (
    <div className="mt-6 space-y-2">
      <p className="text-[12.5px] font-medium text-[var(--muted)]">{PLAYER.warmup}</p>
      <Question question={question} answer={answer} onAnswer={onAnswer} onSay={onSay} />
    </div>
  );
}

export interface WrapUpProps {
  lesson: StepLesson;
  room: Classroom;
  next: NextLesson | null;
  practice?: PracticeOffer | null;
  onSay: (words: string) => void;
}

export function WrapUp({ lesson, room, next, practice, onSay }: WrapUpProps) {
  const router = useRouter();
  const { offline, onNavigate } = useOffline();
  // The test opens once step 3 is saved. A quick tap can get here before that save does.
  const test = useStart(lesson.session_id, async () => { if (!room.finished) await bffPut(`${classroomPath(lesson.session_id)}/progress`, { step: 3 }); });
  const opening = test.state === "opening";
  // Every lesson ends with a test. Only the server can say this one doesn't.
  const hasTest = room.view?.has_test ?? true;
  const heading = hasTest ? WRAP_UP.readyTitle : WRAP_UP.finished;
  const earnedFormulaCount = lesson.steps.filter((s) => s.formula != null).length;
  useEffect(() => { router.prefetch(testHref("next")); }, [router]); // every test shares one empty page, so it can be ready before the tap
  return (
    <>
      <section
        data-testid="wrap-up-card"
        aria-label={heading}
        className="lg-glass-card mt-5 space-y-5 rounded-[20px] p-5 sm:p-6"
      >
        <ul className="space-y-3" data-course-content="">
          {lesson.steps.map((s) => (
            <li key={s.step} className="flex items-start gap-3 text-[15.5px] leading-[1.5] text-[var(--ink)]">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
              >
                <CheckIcon />
              </span>
              <span>{s.goal}</span>
            </li>
          ))}
        </ul>

        <div className="lg-glass-divider space-y-3 border-t pt-4">
          <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]">{heading}</h3>
          <div className="flex flex-wrap items-center gap-2.5">
            {hasTest ? (
              <button
                type="button"
                className={PRIMARY}
                disabled={opening}
                onClick={() => void test.start()}
              >
                {opening ? PLAYER.openingTest : PLAYER.takeTest}
              </button>
            ) : null}
            {next ? (
              <Link
                className={hasTest ? SECONDARY : PRIMARY}
                href={lessonHref(next.id)}
                onNavigate={onNavigate}
              >
                <span>{PLAYER.nextLesson}</span>
                <ArrowRightIcon />
              </Link>
            ) : null}
            {!next && !hasTest ? (
              <p className="text-[15px] leading-[1.55] text-[var(--ink-2)]">{PLAYER.allDone}</p>
            ) : null}
          </div>
          {hasTest ? (
            <p className="text-[13.5px] leading-[1.5] text-[var(--muted)]">{PLAYER.testNote}</p>
          ) : null}
          {test.state === "failed" ? (
            <p
              className="rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[14px] leading-[1.45] text-[var(--fin-risk-ink)]"
              role="alert"
            >
              {PLAYER.testError}
            </p>
          ) : null}
          {offline ? (
            <p
              className="rounded-[14px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-3.5 py-2.5 text-[14px] leading-[1.45] text-[var(--fin-debt-ink)]"
              role="alert"
            >
              {PLAYER.offline}
            </p>
          ) : null}
        </div>

        {earnedFormulaCount > 0 ? (
          <div
            data-testid="wrap-up-formulas"
            className="lg-glass-divider flex flex-wrap items-center justify-between gap-2 border-t pt-3.5 text-[14px] leading-[1.5] text-[var(--ink-2)]"
          >
            <p>{PLAYER.wrapFormulasNote(earnedFormulaCount)}</p>
            <Link
              href={notebookHref({ tab: "formulas" })}
              data-testid="wrap-up-formulas-link"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 font-medium text-[var(--blue-deep)] underline-offset-[3px] hover:underline"
            >
              <span>{PLAYER.viewFormulasInNotebook}</span>
              <ArrowRightIcon />
            </Link>
          </div>
        ) : null}
      </section>

      {practice ? (
        <div
          data-testid="practice-offer"
          className="lg-glass-card mt-5 space-y-3 rounded-[20px] p-4 sm:p-5"
        >
          <p className="text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
            {PLAYER.practice(practice.minutes)}
          </p>
          <div>
            <Link
              href={practiceHref(practice.id)}
              className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-[14.5px] font-medium text-[var(--ink)]"
            >
              <span data-course-content="">{practice.title}</span>
              <ArrowRightIcon />
            </Link>
          </div>
        </div>
      ) : null}

      {room.warmup ? <OneFromEarlier pick={room.warmup} onSay={onSay} /> : null}
    </>
  );
}
