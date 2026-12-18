"use client";

// The four showcase chapters. Lesson text is wrapped in data-course-content: it is
// course-authored and shown exactly as a learner meets it inside a lesson.

import TimeValueLine from "@widgets/TimeValueLine";
import { MessageCircleQuestion } from "lucide-react";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { SHOWCASE } from "@/copy/landing";
import { PLAIN_ENGLISH, SEE_IT_MOVE, SHORT_CHECK, SIMPLER } from "./heroChapters";

function ClassTag({ className }: { className: string }) {
  return (
    <p className="text-[12.5px] font-medium text-[var(--muted)]">
      {SHOWCASE.fromClassBefore} <span data-course-content>{className}</span>{" "}
      {SHOWCASE.fromClassAfter}
    </p>
  );
}

function Caption({ children }: { children: string }) {
  return <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">{children}</p>;
}

export function PlainEnglishPanel({ caption }: { caption: string }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Caption>{caption}</Caption>
      <article className="flex flex-1 flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5">
        <ClassTag className={PLAIN_ENGLISH.className} />
        <div data-course-content>
          <h3 className="mt-2 font-display text-[19px] font-semibold leading-[1.3] text-[var(--ink)]">
            {PLAIN_ENGLISH.stepTitle}
          </h3>
          <p className="mt-2 text-[16px] leading-[1.65] text-[var(--ink)]">
            {PLAIN_ENGLISH.paragraph}
          </p>
        </div>
      </article>
    </div>
  );
}

export function SeeItMovePanel({ caption }: { caption: string }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Caption>{caption}</Caption>
      <div className="max-h-[340px] overflow-y-auto rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3 sm:max-h-[380px]">
        <ClassTag className={SEE_IT_MOVE.className} />
        <div data-course-content className="mt-2">
          <TimeValueLine props={SEE_IT_MOVE.props} interactive reportEvents={false} />
        </div>
      </div>
    </div>
  );
}

export function SimplerPanel({ caption }: { caption: string }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Caption>{caption}</Caption>
      <article className="flex flex-1 flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5">
        <ClassTag className={SIMPLER.className} />
        <div>
          <p className="text-[12.5px] font-semibold text-[var(--muted)]">{SHOWCASE.lessonSays}</p>
          <p data-course-content className="mt-1 text-[15.5px] leading-[1.6] text-[var(--ink)]">
            {SIMPLER.lessonLine}
          </p>
        </div>
        <p
          aria-hidden="true"
          className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1 text-[13px] font-medium text-[var(--ink-2)]"
        >
          <MessageCircleQuestion aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
          {SHOWCASE.dontGetIt}
        </p>
        <div className="rounded-[12px] bg-[var(--fill-soft)] p-4">
          <p className="text-[12.5px] font-semibold text-[var(--muted)]">{SHOWCASE.simpler}</p>
          <p data-course-content className="mt-1 text-[16px] leading-[1.65] text-[var(--ink)]">
            {SIMPLER.simplerLine}
          </p>
        </div>
      </article>
    </div>
  );
}

export function ShortCheckPanel({ caption }: { caption: string }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Caption>{caption}</Caption>
      <article className="flex flex-1 flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5">
        <ClassTag className={SHORT_CHECK.className} />
        <div>
          <p className="text-[12.5px] font-semibold text-[var(--muted)]">{SHOWCASE.quickCheck}</p>
          <p data-course-content className="mt-1 text-[16px] leading-[1.65] text-[var(--ink)]">
            {SHORT_CHECK.prompt}
          </p>
        </div>
        <p className="text-[14px] leading-[1.6] text-[var(--ink-2)]">{SHOWCASE.answerHint}</p>
        <p className="border-t border-[var(--rule)] pt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
          {SHOWCASE.testShare(COURSE_TOTALS.tests, COURSE_TOTALS.lessons)}
        </p>
      </article>
    </div>
  );
}
