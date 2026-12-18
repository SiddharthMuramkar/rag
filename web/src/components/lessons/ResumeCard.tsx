// The one big call to action at the top of the Lessons home:
// "Continue where you left off", "Start your first lesson", or a calm
// completion line once every lesson is done.

import Link from "next/link";
import { useId } from "react";
import { RESUME_CARD } from "@/copy/lessons";
import { stepOf } from "@/copy/strings";
import { lessonHref, type ResumeModel } from "./lessonsModel";

const CARD_CLASS =
  "rounded-3xl border border-[var(--rule)] bg-[var(--paper)] p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:p-8";

export function ResumeCard({ resume }: { resume: ResumeModel }) {
  const headingId = useId();

  if (resume.kind === "done") {
    return (
      <section data-testid="resume-card" data-kind="done" aria-labelledby={headingId} className={CARD_CLASS}>
        <h2 id={headingId} className="text-[22px] font-semibold text-[var(--ink)]">
          {RESUME_CARD.doneHeading}
        </h2>
        <p className="mt-2 text-[16px] text-[var(--ink-2)]">{RESUME_CARD.doneLine}</p>
      </section>
    );
  }

  const { lesson, classTitle } = resume;
  const isContinue = resume.kind === "continue";
  const step = isContinue ? resume.step : null;

  return (
    <section
      data-testid="resume-card"
      data-kind={resume.kind}
      aria-labelledby={headingId}
      className={CARD_CLASS}
    >
      <h2 id={headingId} className="text-[15px] font-medium text-[var(--muted)]">
        {isContinue ? RESUME_CARD.continueHeading : RESUME_CARD.firstHeading}
      </h2>
      <p data-course-content className="mt-3 text-[15px] text-[var(--ink-2)]">
        {classTitle}
      </p>
      <p data-course-content className="mt-1 text-[24px] font-semibold leading-tight text-[var(--ink)]">
        {lesson.session.title}
      </p>
      {step !== null ? (
        <p className="mt-2 text-[15px] text-[var(--muted)]">{stepOf(step, lesson.beat_count)}</p>
      ) : null}
      <Link
        href={lessonHref(lesson.session.session_id)}
        className="lg-btn-primary mt-6 h-12 min-w-[160px] px-8 text-[17px] font-semibold"
      >
        {isContinue ? RESUME_CARD.continueAction : RESUME_CARD.startAction}
      </Link>
    </section>
  );
}
