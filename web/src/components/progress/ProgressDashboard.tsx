"use client";

// /progress dashboard: Liquid Glass hero with progress stats & next-step CTA,
// "Your courses" (ClassProgress), "What you know" (WhatYouKnow fed by abilities.ts),
// "Worth a quick refresh" (RefreshList), "Decision Brief timeline" (DecisionBriefTimeline),
// optional legacy /history pointer, and offline/signed-out recovery.

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";
import { LostContact } from "@/components/lessons/LostContact";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { lessonsDone, PROGRESS_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import { LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import {
  HISTORY_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
} from "@/lib/curriculum/courseCatalog";
import { lessonHref, signInHref } from "@/lib/links";
import { whereNext, type Progress } from "@/lib/progress";
import { ClassProgress } from "./ClassProgress";
import { DecisionBriefTimeline } from "./DecisionBriefTimeline";
import {
  buildProgressDashboardModel,
  LESSON_TITLE_MAP,
  type ProgressDashboardModel,
} from "./progressModel";
import { RefreshList } from "./RefreshList";
import { useProgressData } from "./useProgressData";
import { WhatYouKnow } from "./WhatYouKnow";

const SIGN_IN_HREF = signInHref(PROGRESS_HREF);

function NextLessonLabel({ label }: { label: string }) {
  const opening = useOpening();
  return (
    <>
      <span>{opening ? LESSONS.opening : label}</span>
      <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
    </>
  );
}

function HeroCard({
  progress,
  model,
}: {
  progress: Progress | null;
  model: ProgressDashboardModel | null;
}) {
  const nextLessonId = progress ? whereNext(progress) : null;
  const nextLessonTitle = nextLessonId ? (LESSON_TITLE_MAP.get(nextLessonId) ?? null) : null;
  const nextIsBegun = Boolean(nextLessonId && progress?.steps[nextLessonId] !== undefined);
  const coursesStarted = model ? model.classBars.filter((bar) => bar.done > 0).length : 0;
  const overallText = model ? lessonsDone(model.completedLessons, model.totalLessons) : "";
  const overallWidth = model ? Math.max(0, Math.min(100, model.overallPercent)) : 0;

  return (
    <section
      data-testid="progress-hero"
      className="lg-glass-card relative overflow-hidden rounded-[22px] p-6 sm:p-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-[0.14] blur-3xl"
        style={{
          background:
            "radial-gradient(circle, var(--blue) 0%, var(--fin-cash) 60%, transparent 100%)",
        }}
      />

      <div className="relative space-y-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.25rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)]">
              {PROGRESS_COPY.title}
            </h1>
            <p className="max-w-[58ch] text-[15.5px] leading-relaxed text-[var(--ink-2)]">
              {PROGRESS_COPY.intro}
            </p>
            {model && model.completedLessons > 0 && nextLessonTitle ? (
              <p className="text-[14px] text-[var(--muted)]">
                Up next:{" "}
                <span data-course-content="" className="font-medium text-[var(--ink-2)]">
                  {nextLessonTitle}
                </span>
              </p>
            ) : null}
          </div>

          {model ? (
            model.completedLessons > 0 && nextLessonId ? (
              <LessonLink
                href={lessonHref(nextLessonId)}
                eager
                className="lg-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 self-start px-5 text-[15px] font-medium sm:self-auto"
              >
                <NextLessonLabel label={nextIsBegun ? LESSONS.carryOn : LESSONS.startNext} />
              </LessonLink>
            ) : (
              <Link
                href={JOURNEY_HREF}
                className="lg-btn-glass inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 self-start px-4 text-[14.5px] font-medium text-[var(--ink)] sm:self-auto"
              >
                <span>{PROGRESS_COPY.goToLessons}</span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-[var(--muted)]" />
              </Link>
            )
          ) : null}
        </div>

        {model ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-3">
              <div className="lg-glass-tile rounded-[14px] px-4 py-3">
                <p className="text-[13px] font-medium text-[var(--ink-2)]">Lessons</p>
                <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="font-display text-[24px] font-semibold leading-tight text-[var(--ink)]">
                    {model.completedLessons}
                  </span>{" "}
                  <span className="text-[14px] text-[var(--ink-2)]">
                    {`of ${model.totalLessons}`}
                  </span>
                </p>
              </div>

              <div className="lg-glass-tile rounded-[14px] px-4 py-3">
                <p className="text-[13px] font-medium text-[var(--ink-2)]">Short tests</p>
                <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="font-display text-[24px] font-semibold leading-tight text-[var(--ink)]">
                    {model.testsTaken}
                  </span>{" "}
                  <span className="text-[14px] text-[var(--ink-2)]">taken</span>
                </p>
              </div>

              <div className="lg-glass-tile rounded-[14px] px-4 py-3">
                <p className="text-[13px] font-medium text-[var(--ink-2)]">Courses</p>
                <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="font-display text-[24px] font-semibold leading-tight text-[var(--ink)]">
                    {coursesStarted}
                  </span>{" "}
                  <span className="text-[14px] text-[var(--ink-2)]">
                    {`of ${model.classBars.length} started`}
                  </span>
                </p>
              </div>
            </div>

            {model.totalLessons > 0 ? (
              <div
                role="progressbar"
                aria-label="Overall course progress"
                aria-valuemin={0}
                aria-valuemax={model.totalLessons}
                aria-valuenow={model.completedLessons}
                aria-valuetext={overallText}
                className="lg-glass-progress-track h-2 w-full"
              >
                <div
                  className="lg-glass-progress-fill motion-reduce:transition-none"
                  style={{ width: `${overallWidth}%` }}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function LoadingSkeleton() {
  return (
    <div
      aria-busy="true"
      className="lg-glass-card rounded-[20px] p-5 sm:p-7"
    >
      <p role="status" className="text-[16px] font-medium text-[var(--ink-2)]">
        {PROGRESS_COPY.loading}
      </p>
      <div aria-hidden="true" className="mt-5 space-y-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="h-4 w-48 animate-pulse rounded bg-[var(--fill-soft-hover)] motion-reduce:animate-none" />
              <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--fill-soft-hover)] motion-reduce:animate-none" />
            </div>
            <div className="h-2.5 w-full animate-pulse rounded-full bg-[var(--fill-soft-hover)] motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SignedOutCard() {
  return (
    <section className="lg-glass-card rounded-[20px] p-6 sm:p-7">
      <p
        role="alert"
        data-signed-out=""
        className="max-w-[54ch] text-[16px] leading-relaxed text-[var(--ink-2)]"
      >
        {LESSONS.signedOut}
      </p>
      {/* Plain anchor: a prefetch must never trigger the sign-in flow early. */}
      <a
        href={SIGN_IN_HREF}
        className="lg-btn-primary mt-4 inline-flex min-h-[44px] items-center justify-center px-5 text-[15px] font-medium"
      >
        {LESSONS.signIn}
      </a>
    </section>
  );
}

export function ProgressDashboard() {
  const { progress, contact, outline, extras, retry } = useProgressData();
  const outOfReach = contact === "lost" || contact === "signedOut";

  const model = useMemo<ProgressDashboardModel | null>(() => {
    if (!progress || !outline) return null;
    return buildProgressDashboardModel({
      progress,
      mastery: extras?.mastery ?? null,
      briefs: extras?.briefs ?? null,
      outline,
    });
  }, [progress, outline, extras]);

  const showRefresh = Boolean(
    model && extras !== null && (extras.mastery !== null || model.refreshRows.length > 0),
  );
  const showBriefs = Boolean(model && extras !== null && extras.briefs !== null);

  return (
    <>
      <HeroCard progress={progress} model={model} />

      {!progress && outOfReach ? (
        contact === "signedOut" ? (
          <SignedOutCard />
        ) : (
          <ErrorBanner
            title={PROGRESS_COPY.errorTitle}
            message={PROGRESS.unreached}
            onRetry={retry}
            retryLabel={PROGRESS.tryAgain}
            className="max-w-[580px]"
          />
        )
      ) : !model ? (
        <LoadingSkeleton />
      ) : (
        <div className="space-y-6">
          <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
            <ClassProgress bars={model.classBars} />
          </div>

          <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
            <WhatYouKnow
              courses={model.learnedCourses}
              firstLesson={model.firstLesson}
              lessonTitles={LESSON_TITLE_MAP}
            />
          </div>

          {showRefresh ? (
            <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
              <RefreshList rows={model.refreshRows} />
            </div>
          ) : null}

          {showBriefs ? (
            <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
              <DecisionBriefTimeline
                rows={model.decisionBriefRows}
                anchorTicker={model.anchorTicker}
              />
            </div>
          ) : null}

          {extras?.hasLegacyHistory ? (
            <p className="pt-2 text-[14px] text-[var(--muted)]">
              Looking for results from an earlier version of the course?{" "}
              <Link
                href={HISTORY_HREF}
                className="font-medium text-[var(--ink-2)] underline underline-offset-4 transition-colors hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
              >
                {HISTORY.title}
              </Link>
            </p>
          ) : null}
        </div>
      )}

      {progress ? <LostContact progress={progress} contact={contact} retry={retry} /> : null}
    </>
  );
}
