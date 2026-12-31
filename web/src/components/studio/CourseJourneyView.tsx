"use client";

// The /learn 7-course journey home: signed-in Liquid Glass header, translucent hero card with
// SVG progress ring, sculpted progress bar, Up next row & primary CTA, segmented course filters
// alongside live lesson search, 3-track expandable course cards, Valuation Workbench card,
// bottom Unlock All toggle, and calm inline offline/sign-in recovery banner.

import "@/components/look/look.css";
import "@/components/lessons/lessons.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Calculator,
  FileCheck2,
  FlaskConical,
  GraduationCap,
  History,
  LockOpen,
  LogIn,
  RotateCw,
  WifiOff,
} from "lucide-react";
import type { AuthMenuItem } from "@/components/auth/AccountMenuItem";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { FindLesson, FoundLessons } from "@/components/lessons/FindLesson";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";
import { useListInfo } from "@/components/lessons/listInfo";
import { useLessonMemory } from "@/components/lessons/useLesson";
import { useProgress } from "@/components/lessons/useProgress";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { LESSON_STATUS_LABELS } from "@/copy/glass/labels";
import { JOURNEY_COPY, LESSON_ROW, RESUME_CARD } from "@/copy/glass/lessons";
import { stepOf } from "@/copy/glass/strings";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import type { StepNumber } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import {
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  FIRST_LESSON_ID,
  HISTORY_HREF,
  JOURNEY_HREF,
  NOTEBOOK_HREF,
  NOTEBOOK_REVIEW_HREF,
  VALUE_HREF,
  testHref,
} from "@/lib/curriculum/courseCatalog";
import { labHref } from "@/lib/curriculum/practiceLabs";
import { STEPS_PER_LESSON } from "@/lib/glassAdapters";
import { practiceNow, whereNext, type Progress } from "@/lib/progress";
import {
  CourseJourneyList,
  buildJourneyCoursesFromProgress,
  isCourseInProgress,
  type JourneyCourseRow,
  type JourneyLessonRow,
} from "./CourseJourneyList";
import { UnlockAllToggle } from "./UnlockAllToggle";

type JourneyFilter = "all" | "in_progress" | "completed";

interface ResumeTarget {
  course: JourneyCourseRow;
  lesson: JourneyLessonRow;
}

/** How long to wait for initial progress before offering Lesson 1 anyway so a slow backend never blocks. */
const PATIENCE_MS = 1000;

function subscribeNoop(): () => void {
  return () => undefined;
}

function readUrlCourseParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("course");
}

function PrimaryCtaLabel({ label }: { label: string }) {
  const opening = useOpening();
  return (
    <>
      <span>{opening ? LESSONS.opening : label}</span>
      {opening ? (
        <i
          className="lessons-wait inline-block size-2.5 shrink-0 animate-pulse rounded-full bg-current motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      )}
    </>
  );
}

function findResumeTarget(
  courses: readonly JourneyCourseRow[],
  resumeSessionId: string | null,
): ResumeTarget | null {
  if (resumeSessionId) {
    for (const course of courses) {
      const lesson = course.lessons.find((entry) => entry.sessionId === resumeSessionId);
      if (lesson) return { course, lesson };
    }
  }
  const firstCourse = courses[0];
  const firstLesson = firstCourse?.lessons[0];
  if (firstCourse && firstLesson) return { course: firstCourse, lesson: firstLesson };
  return null;
}

/** The learner's 7-course Liquid Glass journey home at `/learn`. */
export function CourseJourneyView() {
  const { enabled: authEnabled, user } = useDiversifiedAuth();
  const searchParams = useSearchParams();
  const urlCourse = useSyncExternalStore(subscribeNoop, readUrlCourseParam, () => null);
  const initialCourseSlug = searchParams?.get("course") ?? urlCourse ?? null;

  const view = useProgress();
  const { progress, contact, retry } = view;
  const info = useListInfo(view);

  const [courseFilter, setCourseFilter] = useState<JourneyFilter>("all");
  const [typed, setTyped] = useState("");
  const searched = useDeferredValue(typed);
  const finding = searched.trim() !== "";
  const [patienceElapsed, setPatienceElapsed] = useState(false);

  const ctaDetailId = useId();
  const workbenchHeadingId = useId();
  const catalogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setPatienceElapsed(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);

  const offline = contact === "lost";
  const awaitingInitial = contact === "asking" && progress === null && !patienceElapsed;

  // Determine the lesson this learner is on so we can also read any fresher step saved on this device.
  const recommendedSessionId = useMemo(
    () => (progress ? whereNext(progress) : FIRST_LESSON_ID),
    [progress],
  );
  const resumeMemory = useLessonMemory(recommendedSessionId ?? FIRST_LESSON_ID);

  const localResumeStep: StepNumber | null = useMemo(() => {
    if (!recommendedSessionId || !resumeMemory || resumeMemory.place === 4) return null;
    const active =
      resumeMemory.place > 1 ||
      resumeMemory.furthest > 1 ||
      Object.keys(resumeMemory.answers).length > 0;
    if (!active) return null;
    return Math.min(Math.max(resumeMemory.place, resumeMemory.furthest), STEPS_PER_LESSON) as StepNumber;
  }, [recommendedSessionId, resumeMemory]);

  // Merge any fresher local step on the active lesson into progress so hero & course cards stay in lockstep.
  const effectiveProgress: Progress | null = useMemo(() => {
    if (!progress) return null;
    if (
      !recommendedSessionId ||
      localResumeStep === null ||
      progress.done.includes(recommendedSessionId)
    ) {
      return progress;
    }
    const existing = progress.steps[recommendedSessionId];
    if (existing !== undefined && existing >= localResumeStep) return progress;
    return {
      ...progress,
      steps: {
        ...progress.steps,
        [recommendedSessionId]: localResumeStep,
      },
    };
  }, [progress, recommendedSessionId, localResumeStep]);

  const courses = useMemo(
    () => buildJourneyCoursesFromProgress(effectiveProgress, { offline }),
    [effectiveProgress, offline],
  );

  const totalCourses = courses.length > 0 ? courses.length : COURSE_STATS.courses;
  const totalLessons = useMemo(() => {
    if (courses.length === 0) return COURSE_STATS.lessons;
    return courses.reduce((sum, course) => sum + course.totalCount, 0);
  }, [courses]);
  const totalTests = useMemo(() => {
    if (courses.length === 0) return COURSE_STATS.tests;
    return courses.reduce((sum, course) => sum + course.testCount, 0);
  }, [courses]);
  const completedLessons = useMemo(
    () => courses.reduce((sum, course) => sum + course.completedCount, 0),
    [courses],
  );
  const completedCourses = useMemo(
    () => courses.filter((course) => course.completed).length,
    [courses],
  );
  const allComplete =
    effectiveProgress !== null && totalLessons > 0 && completedLessons >= totalLessons;
  const hasAnyProgress = useMemo(
    () =>
      localResumeStep !== null ||
      courses.some(
        (course) =>
          course.completedCount > 0 ||
          course.lessons.some(
            (lesson) =>
              lesson.completed || lesson.started || lesson.inProgressAssessmentId !== null,
          ),
      ),
    [courses, localResumeStep],
  );
  const isNewLearner = !hasAnyProgress;
  const overallPercent =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  // Confirmed backend/device unlock-all state opens rows; switch state follows useUnlockAllPreference.
  const confirmedUnlockAll = effectiveProgress?.openAll ?? false;
  const unlockAllChecked = info.openAll.on ?? confirmedUnlockAll;
  const { on: openAllOn, busy: openAllBusy, error: openAllError, toggle: toggleOpenAll } =
    info.openAll;

  const handleEnableUnlockAll = useCallback(() => {
    if (openAllOn === false && !openAllBusy) {
      toggleOpenAll();
    }
  }, [openAllBusy, openAllOn, toggleOpenAll]);

  const handleType = useCallback(
    (text: string) => {
      const top = catalogRef.current?.getBoundingClientRect().top ?? 0;
      if (!typed.trim() && text.trim() && (top < 0 || top > window.innerHeight * 0.35)) {
        catalogRef.current?.scrollIntoView({ block: "start" });
      }
      setTyped(text);
    },
    [typed],
  );

  const resumeTarget = useMemo(
    () => (allComplete ? null : findResumeTarget(courses, recommendedSessionId)),
    [allComplete, courses, recommendedSessionId],
  );
  const firstLessonHref = courses[0]?.lessons[0]?.href ?? FIRST_LESSON_HREF;

  const effectiveResumeStep: StepNumber | null = useMemo(() => {
    if (!resumeTarget) return null;
    if (localResumeStep !== null && resumeTarget.lesson.sessionId === recommendedSessionId) {
      return Math.max(resumeTarget.lesson.step ?? 1, localResumeStep) as StepNumber;
    }
    return resumeTarget.lesson.started ? (resumeTarget.lesson.step ?? 1) : null;
  }, [localResumeStep, recommendedSessionId, resumeTarget]);

  const resumeStepText =
    effectiveResumeStep !== null ? stepOf(effectiveResumeStep, STEPS_PER_LESSON) : null;

  const halfTest = effectiveProgress?.halfTest ?? null;
  const optionalPractice = useMemo(
    () =>
      effectiveProgress && effectiveResumeStep === null ? practiceNow(effectiveProgress) : null,
    [effectiveProgress, effectiveResumeStep],
  );

  // Proportional course-boundary tick positions across the sculpted hero progress groove.
  const courseTickPercents = useMemo(() => {
    if (totalLessons <= 0 || courses.length <= 1) return [];
    const ticks: number[] = [];
    let running = 0;
    for (let i = 0; i < courses.length - 1; i += 1) {
      running += courses[i].totalCount;
      ticks.push((running / totalLessons) * 100);
    }
    return ticks;
  }, [courses, totalLessons]);

  const inProgressCount = useMemo(
    () => courses.filter((course) => isCourseInProgress(course)).length,
    [courses],
  );

  const visibleCourses = useMemo(() => {
    if (courseFilter === "in_progress") {
      return courses.filter((course) => isCourseInProgress(course));
    }
    if (courseFilter === "completed") {
      return courses.filter((course) => course.completed);
    }
    return courses;
  }, [courseFilter, courses]);

  const signedIn = authEnabled && user !== null;
  const journeyMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "browse-curriculum",
        label: "Browse curriculum",
        description: `Search all ${totalLessons} lessons by topic`,
        href: CURRICULUM_HREF,
        icon: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "notebook",
        label: "Notebook",
        description: "Saved widgets, formulas, and review",
        href: NOTEBOOK_HREF,
        icon: <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "history",
        label: "History",
        description: "Earlier lessons and short tests",
        href: HISTORY_HREF,
        icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "valuation-workbench",
        label: "Valuation workbench",
        description: "Interactive valuation model",
        href: VALUE_HREF,
        icon: <Calculator className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "unlock-all-lessons",
        label: JOURNEY_COPY.unlockAllLabel,
        description: unlockAllChecked
          ? `All ${totalLessons} lessons open`
          : "Open lessons in any order",
        icon: <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />,
        active: unlockAllChecked,
        disabled: openAllBusy || openAllOn === null,
        separatorBefore: true,
        onSelect: toggleOpenAll,
      },
    ],
    [openAllBusy, openAllOn, toggleOpenAll, totalLessons, unlockAllChecked],
  );

  const filterOptions: ReadonlyArray<{
    id: JourneyFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: JOURNEY_COPY.filterAll, count: courses.length },
    { id: "in_progress", label: JOURNEY_COPY.filterInProgress, count: inProgressCount },
    { id: "completed", label: JOURNEY_COPY.filterCompleted, count: completedCourses },
  ];

  return (
    <div className="pl flex min-h-dvh flex-col !bg-[var(--paper)] text-[var(--ink)]">
      <LearnerHeader
        current="lessons"
        returnTo={JOURNEY_HREF}
        extraMenuItems={signedIn ? journeyMenuItems : undefined}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-16 pt-5 outline-none sm:px-6 sm:pt-7"
      >
        {/* Calm journey hero: title, one progress line, one primary action */}
        <section
          aria-label="Course journey summary"
          data-testid="journey-hero"
          className="lg-glass-card rounded-[18px] px-5 py-5 sm:px-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h1 className="font-display text-[26px] font-semibold leading-[1.15] tracking-[-0.024em] text-[var(--ink)] sm:text-[29px]">
              {JOURNEY_COPY.heading}
            </h1>
            <p className="text-[12.5px] text-[var(--muted)]">
              {totalCourses} courses · {totalLessons} lessons · {totalTests} short tests
            </p>
          </div>

          {confirmedUnlockAll ? (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-[var(--muted)]">
              <span>Free-explore mode · All {totalLessons} lessons open</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                disabled={openAllBusy}
                onClick={toggleOpenAll}
                className="relative cursor-pointer text-[var(--ink-2)] underline underline-offset-[3px] hover:text-[var(--ink)] after:absolute after:-inset-x-2 after:-inset-y-[14px] after:content-[''] disabled:cursor-progress disabled:opacity-70"
              >
                Guided order
              </button>
            </p>
          ) : null}

          {isNewLearner && !awaitingInitial ? (
            <p className="mt-1.5 text-[14px] leading-snug text-[var(--ink-2)]">
              Start with Accounting — no finance background needed. Every lesson has 3 short steps
              and a <span className="whitespace-nowrap">5-question</span> short test.
            </p>
          ) : awaitingInitial ? (
            <div
              aria-hidden="true"
              className="mt-1.5 h-[20px] w-72 max-w-full animate-pulse rounded bg-[var(--rule)]/60 motion-reduce:animate-none"
            />
          ) : null}

          {/* One calm progress line */}
          <div className="mt-3.5">
            <p
              data-testid="journey-summary"
              className="text-[13px] leading-snug text-[var(--ink-2)]"
            >
              {completedLessons} of {totalLessons} lessons complete · {completedCourses} of{" "}
              {totalCourses} courses complete
            </p>

            <div
              role="progressbar"
              aria-label="Overall course journey progress"
              aria-valuemin={0}
              aria-valuemax={totalLessons}
              aria-valuenow={completedLessons}
              aria-valuetext={`${overallPercent}% complete`}
              className="lg-glass-progress-track mt-2 h-1.5 w-full"
            >
              <div
                className={cn(
                  "lg-glass-progress-fill motion-reduce:transition-none",
                  allComplete && "!bg-fin-cash",
                )}
                style={{ width: `${overallPercent}%` }}
              />
              {courseTickPercents.map((tick) => (
                <span
                  key={tick}
                  aria-hidden="true"
                  style={{ left: `${tick}%` }}
                  className="pointer-events-none absolute inset-y-0 w-px bg-[var(--paper)]/70 dark:bg-[var(--paper)]/45"
                />
              ))}
            </div>
          </div>

          {openAllError ? (
            <ErrorBanner
              title="Couldn't update that setting"
              message={openAllError}
              onRetry={toggleOpenAll}
              className="mt-4"
            />
          ) : null}

          {/* Up next + the one primary action */}
          {awaitingInitial ? (
            <div className="mt-4 flex flex-wrap items-center gap-3" aria-busy="true">
              <p
                role="status"
                className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--muted)]"
              >
                <i
                  className="lessons-wait inline-block size-2 shrink-0 rounded-full bg-[var(--blue)]"
                  aria-hidden="true"
                />
                <span>{LESSONS.finding}</span>
              </p>
              <div
                aria-hidden="true"
                className="ml-auto h-11 w-36 animate-pulse rounded-full bg-[var(--rule)]/75 motion-reduce:animate-none"
              />
            </div>
          ) : allComplete ? (
            <section
              aria-label="Journey complete"
              data-testid="journey-complete"
              className="lg-glass-divider mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t pt-4"
            >
              <GraduationCap
                aria-hidden="true"
                className="size-6 shrink-0 text-fin-cash-ink"
                strokeWidth={1.6}
              />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[17px] font-semibold leading-tight tracking-[-0.016em] text-[var(--ink)]">
                  All {totalCourses} courses complete
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-[var(--ink-2)]">
                  You finished every one of the {totalLessons} lessons. Each stays open to revisit
                  anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={NOTEBOOK_REVIEW_HREF}
                  data-testid="journey-complete-action"
                  className="lg-btn-primary inline-flex min-h-[44px] items-center gap-2 px-4 text-[14px] font-medium"
                >
                  <span>Open your Notebook</span>
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
                <LessonLink
                  href={firstLessonHref}
                  className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 px-4 text-[14px] font-medium text-[var(--ink)]"
                >
                  <span>Review from Course 1</span>
                </LessonLink>
                {halfTest ? (
                  <Link
                    href={testHref(halfTest.test)}
                    data-testid="journey-finish-test"
                    className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 px-4 text-[14px] font-medium text-[var(--ink)]"
                  >
                    <FileCheck2 aria-hidden="true" className="size-4 shrink-0 text-[var(--blue)]" />
                    <span>{LESSON_ROW.finishTest}</span>
                  </Link>
                ) : null}
              </div>
            </section>
          ) : resumeTarget ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <p
                id={ctaDetailId}
                data-testid="journey-up-next"
                className="min-w-0 flex-1 basis-[260px] text-[13px] leading-snug text-[var(--muted)]"
              >
                <span className="font-semibold text-[var(--ink)]">{LESSON_STATUS_LABELS.next}</span>
                <span aria-hidden="true"> · </span>
                <span>Course {resumeTarget.course.order}</span>
                <span aria-hidden="true"> · </span>
                <span data-course-content="">{resumeTarget.course.title}</span>
                <span aria-hidden="true"> · </span>
                <span data-course-content="" className="font-medium text-[var(--ink-2)]">
                  {resumeTarget.lesson.title}
                </span>
                {resumeStepText ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{resumeStepText}</span>
                  </>
                ) : null}
              </p>

              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                {halfTest ? (
                  <Link
                    href={testHref(halfTest.test)}
                    data-testid="journey-finish-test"
                    className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 px-4 text-[14px] font-medium text-[var(--ink)]"
                  >
                    <FileCheck2 aria-hidden="true" className="size-4 shrink-0 text-[var(--blue)]" />
                    <span>{LESSON_ROW.finishTest}</span>
                  </Link>
                ) : null}
                <LessonLink
                  href={resumeTarget.lesson.href}
                  eager
                  data-testid="journey-primary-cta"
                  aria-describedby={ctaDetailId}
                  className="lg-btn-primary inline-flex min-h-[44px] max-w-full items-center gap-2 px-5 text-left text-[14.5px] font-medium leading-snug tracking-[-0.012em]"
                >
                  <PrimaryCtaLabel
                    label={isNewLearner ? "Start learning" : RESUME_CARD.continueAction}
                  />
                </LessonLink>
              </div>

              {optionalPractice ? (
                <div
                  data-testid="journey-practice-offer"
                  className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--ink-2)]"
                >
                  <FlaskConical
                    aria-hidden="true"
                    className="size-4 shrink-0 text-[var(--muted)]"
                  />
                  <span>{LESSONS.practiceFirst}</span>
                  <Link
                    href={labHref(optionalPractice.id)}
                    data-course-content=""
                    className="font-semibold text-[var(--blue-deep)] underline decoration-[color-mix(in_srgb,var(--blue)_45%,transparent)] underline-offset-[3px]"
                  >
                    {LAB_TITLES[optionalPractice.id] ?? optionalPractice.title}
                  </Link>
                  <span className="text-[12px] text-[var(--muted)]">
                    {JOURNEY_COPY.optionalLabBadge}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Controls bar: Segmented Liquid Glass Filter Pills + Lesson Search */}
        <section ref={catalogRef} aria-label="All courses and search" className="mt-5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Filter courses"
              className="lg-glass-segment flex w-full flex-wrap items-center gap-1 rounded-2xl p-1 min-[375px]:flex-nowrap min-[375px]:rounded-full sm:inline-flex sm:w-fit sm:max-w-full"
            >
              {filterOptions.map((option) => {
                const active = !finding && courseFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (typed) setTyped("");
                      setCourseFilter(option.id);
                    }}
                    className={cn(
                      "relative inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[13px] font-medium transition-[background,border-color,color,box-shadow] duration-150 after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] motion-reduce:transition-none min-[375px]:px-2.5 sm:flex-none sm:px-3.5",
                      active
                        ? "lg-glass-segment-active text-[var(--ink)]"
                        : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                    )}
                  >
                    <span>{option.label}</span>
                    {option.id === "all" || option.count > 0 ? (
                      <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                        {option.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="w-full sm:w-[290px] md:w-[320px]">
              <FindLesson typed={typed} onType={handleType} className="!mt-0" />
            </div>
          </div>

          {!finding && courseFilter !== "all" ? (
            <p className="mt-2.5 text-[12.5px] tabular-nums text-[var(--muted)]">
              Showing {visibleCourses.length} of {courses.length} courses
            </p>
          ) : null}

          {contact === "lost" ? (
            <div
              data-testid="journey-connection-banner"
              role="alert"
              className="lg-glass-card mt-3 flex flex-col gap-3 rounded-[16px] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <span
                  aria-hidden="true"
                  className="lg-glass-pill flex size-8 shrink-0 items-center justify-center text-[var(--ink-2)]"
                >
                  <WifiOff className="size-4" />
                </span>
                <p className="min-w-0 text-[14px] leading-snug text-[var(--ink-2)]">
                  {progress ? LESSONS.lost : LESSONS.lostNew}
                </p>
              </div>
              <button
                type="button"
                onClick={retry}
                className="lg-btn-glass inline-flex min-h-[44px] w-fit shrink-0 cursor-pointer items-center gap-1.5 self-start px-4 text-[13.5px] font-medium text-[var(--ink)] sm:self-auto"
              >
                <RotateCw aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{LESSONS.tryAgain}</span>
              </button>
            </div>
          ) : contact === "signedOut" ? (
            <div
              data-testid="journey-connection-banner"
              data-signed-out=""
              role="alert"
              className="lg-glass-card mt-3 flex flex-col gap-3 rounded-[16px] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <p className="min-w-0 flex-1 text-[14px] leading-snug text-[var(--ink-2)]">
                {LESSONS.signedOut}
              </p>
              {/* A plain link: a prefetch must never start the sign-in flow early. */}
              <a
                href={`/login?returnTo=${encodeURIComponent(JOURNEY_HREF)}`}
                className="lg-btn-primary inline-flex min-h-[44px] w-fit shrink-0 items-center gap-1.5 self-start px-4 text-[13.5px] font-medium text-white no-underline sm:self-auto"
              >
                <LogIn aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{LESSONS.signIn}</span>
              </a>
            </div>
          ) : null}

          {/* Search results OR 7-Course Journey List OR Calm Filtered Empty State */}
          {finding ? (
            <FoundLessons typed={searched} info={info} className="mt-4" />
          ) : visibleCourses.length === 0 ? (
            <div
              role="status"
              className="lg-glass-card mt-4 flex flex-col items-center rounded-[16px] px-6 py-8 text-center"
            >
              <p className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                {courseFilter === "completed"
                  ? "No completed courses yet."
                  : "No courses in progress yet."}
              </p>
              <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-[var(--muted)]">
                {courseFilter === "completed"
                  ? "Finish every lesson in a course to mark it complete and see it here."
                  : `Start your first lesson to track progress across all ${totalCourses} courses.`}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setCourseFilter("all")}
                  className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium"
                >
                  Show all courses
                </button>
                {resumeTarget ? (
                  <LessonLink
                    href={resumeTarget.lesson.href}
                    className="lg-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13.5px] font-medium"
                  >
                    <span>{isNewLearner ? "Start learning" : RESUME_CARD.continueAction}</span>
                    <ArrowRight aria-hidden="true" className="size-3.5" />
                  </LessonLink>
                ) : null}
              </div>
            </div>
          ) : (
            <CourseJourneyList
              courses={visibleCourses}
              recommendedSessionId={recommendedSessionId}
              unlockAll={confirmedUnlockAll}
              initialCourseSlug={initialCourseSlug}
              busy={awaitingInitial}
              progressSteps={effectiveProgress?.steps}
              onUnlockAll={
                !confirmedUnlockAll && openAllOn === false ? handleEnableUnlockAll : undefined
              }
              unlockPending={openAllBusy}
              className="mt-3"
            />
          )}
        </section>

        {/* Valuation Workbench card pointing to /value (no Concept Map card or /map link) */}
        {!finding ? (
          <section
            aria-labelledby={workbenchHeadingId}
            data-testid="valuation-workbench-card"
            className="lg-glass-card mt-6 flex flex-col items-start justify-between gap-3 rounded-[16px] px-5 py-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center text-[var(--muted)]"
              >
                <Calculator className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-[var(--muted)]">{LESSONS.further}</p>
                <h2
                  id={workbenchHeadingId}
                  className="mt-0.5 font-display text-[17px] font-semibold leading-snug tracking-[-0.016em] text-[var(--ink)]"
                >
                  Valuation Workbench
                </h2>
                <p className="mt-0.5 max-w-xl text-[13px] leading-snug text-[var(--muted)]">
                  {LESSONS.valueText}
                </p>
              </div>
            </div>

            <Link
              href={VALUE_HREF}
              className="lg-btn-glass inline-flex min-h-[44px] shrink-0 items-center gap-2 px-4 text-[13.5px] font-medium text-[var(--ink)]"
            >
              <span>{LESSONS.value}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </section>
        ) : null}

        {/* Quiet page-bottom Liquid Glass Unlock All switch (not while search results are showing) */}
        {!finding ? (
        <footer className="lg-glass-divider mt-8 flex flex-col items-center gap-3 border-t pt-5 text-center">
          <UnlockAllToggle
            openAll={info.openAll}
            totalLessons={totalLessons}
            label={JOURNEY_COPY.unlockAllLabel}
            hint={
              unlockAllChecked
                ? JOURNEY_COPY.unlockAllOn
                : `Open all ${totalLessons} lessons in any order, or keep guided order.`
            }
            showInlineError={false}
          />
        </footer>
        ) : null}
      </main>
    </div>
  );
}
