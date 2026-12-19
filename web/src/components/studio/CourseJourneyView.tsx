"use client";

// The /learn 7-course journey map: docked 52px .lg-glass-bar header, translucent Liquid Glass hero
// with sculpted progress bar + mini progress ring, explicit resume CTA, segmented course filters,
// 3-track course list, and Liquid Glass Unlock All switch wired live to /api/curriculum.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  FileCheck2,
  GraduationCap,
  History,
  LockOpen,
  Network,
  Sparkles,
} from "lucide-react";
import { JourneyLoadingSkeleton } from "@/app/learn/JourneyLoadingSkeleton";
import type { AuthMenuItem } from "@/components/auth/AuthNavControl";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import {
  dispatchPreferencesChanged,
  onPreferencesChanged,
} from "@/components/chrome/preferencesEvent";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { LESSON_ROW } from "@/copy/lessons";
import { BRAND, ERRORS, NAV, stepOf } from "@/copy/strings";
import type {
  CurriculumOverviewResponse,
  CurriculumPreferencesResponse,
} from "@/generated/api";
import { bffErrorMessage, bffGet, bffPut, isBffError } from "@/lib/bff";
import { cn } from "@/lib/cn";
import {
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  HISTORY_HREF,
  JOURNEY_HREF,
  MAP_HREF,
  PROGRESS_HREF,
  testHref,
} from "@/lib/curriculum/courseCatalog";
import {
  CourseJourneyList,
  buildJourneyCourses,
  isCourseInProgress,
  type JourneyCourseRow,
  type JourneyLessonRow,
} from "./CourseJourneyList";
import { UnlockAllToggle } from "./UnlockAllToggle";

const CURRICULUM_PATH = "/api/curriculum";
const PREFERENCES_PATH = "/api/curriculum/preferences";
const SIGN_IN_HREF = "/login?returnTo=%2Flearn";

type JourneyFilter = "all" | "in_progress" | "completed";

type LoadStatus = "loading" | "ready" | "auth_required" | "error";

interface ResumeTarget {
  course: JourneyCourseRow;
  lesson: JourneyLessonRow;
}

function HeroMiniProgressRing({
  percent,
  completed,
}: {
  percent: number;
  completed: boolean;
}) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      aria-hidden="true"
      className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--glass-tile-bg)] shadow-[var(--glass-tile-shadow)]"
    >
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="24"
          cy="24"
          r={radius}
          stroke="var(--glass-progress-track-bg)"
          strokeWidth="3"
        />
        {clamped > 0 ? (
          <circle
            cx="24"
            cy="24"
            r={radius}
            stroke={completed ? "var(--fin-cash)" : "var(--blue)"}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ "--ring-length": circumference } as CSSProperties}
            className="animate-ring-draw transition-[stroke-dashoffset] duration-500 ease-[var(--ease-spring)] motion-reduce:animate-none motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span className="relative font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
        {clamped}%
      </span>
    </div>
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

/** The learner's calm 7-course journey map at `/learn`. */
export function CourseJourneyView() {
  const searchParams = useSearchParams();
  const initialCourseSlug = searchParams?.get("course") ?? null;

  const [curriculum, setCurriculum] = useState<CurriculumOverviewResponse | null>(null);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [requestKey, setRequestKey] = useState(0);
  const [unlockPending, setUnlockPending] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState<JourneyFilter>("all");

  const ctaDetailId = useId();
  const curriculumRef = useRef<CurriculumOverviewResponse | null>(null);
  const skipNextPreferenceEventRef = useRef(false);

  useEffect(() => {
    curriculumRef.current = curriculum;
  }, [curriculum]);

  useEffect(() => {
    const controller = new AbortController();
    bffGet<CurriculumOverviewResponse>(CURRICULUM_PATH, { signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setCurriculum(data);
        setStatus("ready");
        setErrorMessage(null);
        setRefreshError(null);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        if (isBffError(err) && err.code === "auth_required") {
          setCurriculum(null);
          setStatus("auth_required");
          setErrorMessage(null);
          setRefreshError(null);
          return;
        }
        const message = bffErrorMessage(err);
        if (curriculumRef.current) {
          setRefreshError(message);
        } else {
          setStatus("error");
          setErrorMessage(message);
        }
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  // Keep progress and unlock state live on preference changes, tab focus, and BFCache restore.
  useEffect(() => {
    const triggerReload = () => setRequestKey((key) => key + 1);
    const unsubscribePreferences = onPreferencesChanged(() => {
      if (skipNextPreferenceEventRef.current) {
        skipNextPreferenceEventRef.current = false;
        return;
      }
      triggerReload();
    });
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) triggerReload();
    };
    window.addEventListener("focus", triggerReload);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      unsubscribePreferences();
      window.removeEventListener("focus", triggerReload);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const reload = useCallback(() => {
    if (!curriculumRef.current) {
      setStatus("loading");
      setErrorMessage(null);
    }
    setRefreshError(null);
    setRequestKey((key) => key + 1);
  }, []);

  const handleSetUnlockAll = useCallback(
    async (next: boolean) => {
      if (unlockPending) return;
      setUnlockPending(true);
      setUnlockError(null);
      try {
        const saved = await bffPut<CurriculumPreferencesResponse>(PREFERENCES_PATH, {
          unlock_all: next,
        });
        const fresh = await bffGet<CurriculumOverviewResponse>(CURRICULUM_PATH);
        setCurriculum(fresh);
        setStatus("ready");
        setRefreshError(null);
        skipNextPreferenceEventRef.current = true;
        dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
      } catch (err: unknown) {
        if (isBffError(err) && err.code === "auth_required") {
          setCurriculum(null);
          setStatus("auth_required");
          return;
        }
        setUnlockError(bffErrorMessage(err));
        throw err;
      } finally {
        setUnlockPending(false);
      }
    },
    [unlockPending],
  );

  const unlockAll = curriculum?.unlock_all ?? false;

  const handleToggleUnlockAll = useCallback(() => {
    void handleSetUnlockAll(!unlockAll).catch(() => undefined);
  }, [handleSetUnlockAll, unlockAll]);

  const handleEnableUnlockAll = useCallback(() => {
    void handleSetUnlockAll(true).catch(() => undefined);
  }, [handleSetUnlockAll]);

  const courses = useMemo(
    () => (curriculum ? buildJourneyCourses(curriculum) : []),
    [curriculum],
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
    courses.length > 0 && totalLessons > 0 && completedLessons >= totalLessons;
  const hasAnyProgress = useMemo(
    () =>
      courses.some(
        (course) =>
          course.completedCount > 0 ||
          course.lessons.some(
            (lesson) => lesson.completed || lesson.started || lesson.inProgressAssessmentId !== null,
          ),
      ),
    [courses],
  );
  const isNewLearner = !hasAnyProgress;
  const overallPercent =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  const resumeTarget = useMemo(
    () => findResumeTarget(courses, curriculum?.resume_session_id ?? null),
    [courses, curriculum?.resume_session_id],
  );
  const firstLessonHref = courses[0]?.lessons[0]?.href ?? FIRST_LESSON_HREF;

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

  const journeyMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "browse-curriculum",
        label: "Browse Curriculum",
        description: `Search all ${totalLessons} lessons by topic`,
        href: CURRICULUM_HREF,
        icon: <BookOpen className="h-3.5 w-3.5" />,
      },
      {
        id: "concept-map",
        label: "Concept Map",
        description: "How all seven courses connect",
        href: MAP_HREF,
        icon: <Network className="h-3.5 w-3.5" />,
      },
      {
        id: "progress",
        label: "Progress",
        description: "Courses, ideas, and quick refresh",
        href: PROGRESS_HREF,
        icon: <BarChart3 className="h-3.5 w-3.5" />,
      },
      {
        id: "history",
        label: "History",
        description: "Earlier lessons and short tests",
        href: HISTORY_HREF,
        icon: <History className="h-3.5 w-3.5" />,
      },
      {
        id: "valuation-workbench",
        label: "Valuation Workbench",
        description: "Interactive valuation model",
        href: BETA_VALUATOR_HREF,
        icon: <Calculator className="h-3.5 w-3.5" />,
      },
      {
        id: "unlock-all-lessons",
        label: "Unlock all lessons",
        description: unlockAll
          ? `All ${totalLessons} lessons open`
          : "Open lessons in any order",
        icon: <LockOpen className="h-3.5 w-3.5" />,
        active: unlockAll,
        disabled: unlockPending || !curriculum,
        separatorBefore: true,
        onSelect: handleToggleUnlockAll,
      },
    ],
    [curriculum, handleToggleUnlockAll, totalLessons, unlockAll, unlockPending],
  );

  if (status === "loading" && !curriculum) {
    return <JourneyLoadingSkeleton />;
  }

  const headerBar = (
    <header className="lg-glass-bar sticky top-0 z-30">
      <div className="mx-auto flex h-[52px] w-full max-w-[960px] items-center justify-between gap-2.5 px-4 sm:px-6">
        <Link
          href="/"
          aria-label={BRAND.homeLabel}
          className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5"
        >
          <DiversifiedLogo compact />
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          <nav aria-label={NAV.mainLabel} className="flex shrink-0 items-center gap-1">
            <Link
              href={CURRICULUM_HREF}
              className="lg-glass-pill hidden h-8 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink-2)] transition-[background,color] duration-150 hover:bg-[var(--glass-bg-hover)] hover:text-[var(--ink)] sm:inline-flex"
            >
              <BookOpen aria-hidden="true" className="size-3.5 shrink-0" />
              <span>Curriculum</span>
            </Link>

            <Link
              href={BETA_VALUATOR_HREF}
              aria-label="Valuation Workbench"
              className="lg-btn-glass h-8 gap-1.5 whitespace-nowrap px-2.5 text-[12.5px] font-medium text-[var(--ink)] sm:px-3 sm:text-[13px]"
            >
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full bg-[var(--fin-cash)]"
              />
              <span>Valuation</span>
            </Link>

            <Link
              href={MAP_HREF}
              aria-label={NAV.map}
              className="lg-btn-ghost hidden h-8 items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] min-[380px]:inline-flex sm:px-3 sm:text-[13px]"
            >
              <Network aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="hidden min-[520px]:inline">{NAV.map}</span>
            </Link>

            <Link
              href={PROGRESS_HREF}
              aria-label={NAV.progress}
              className="lg-btn-ghost inline-flex h-8 items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] sm:px-3 sm:text-[13px]"
            >
              <BarChart3 aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="hidden min-[440px]:inline">{NAV.progress}</span>
            </Link>
          </nav>

          <AuthOrThemeSlot
            variant="studio"
            returnTo={JOURNEY_HREF}
            extraMenuItems={journeyMenuItems}
          />
        </div>
      </div>
    </header>
  );

  if (status === "auth_required") {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        {headerBar}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-9 outline-none sm:px-6 sm:pt-12"
        >
          <section
            data-testid="lessons-sign-in"
            className="lg-glass-card max-w-[560px] space-y-4 rounded-[22px] p-6 sm:p-8"
          >
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
              Your course journey
            </h1>
            <p className="text-[15.5px] leading-relaxed text-[var(--ink-2)]">
              {ERRORS.signInRequired}
            </p>
            {/* Native <a> prevents Next.js Link prefetch from starting sign-in early. */}
            <a
              href={SIGN_IN_HREF}
              className="lg-btn-primary inline-flex h-11 items-center gap-2 px-6 text-[15px] font-medium"
            >
              <span>{NAV.signIn}</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </a>
          </section>
        </main>
      </div>
    );
  }

  if (status === "error" || !curriculum) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        {headerBar}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-9 outline-none sm:px-6 sm:pt-12"
        >
          <h1 className="sr-only">Your course journey</h1>
          <ErrorBanner
            title="We couldn't load your lessons"
            message={errorMessage ?? ERRORS.generic}
            onRetry={reload}
            className="max-w-[580px]"
          />
        </main>
      </div>
    );
  }

  const filterOptions: ReadonlyArray<{
    id: JourneyFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "All", count: courses.length },
    { id: "in_progress", label: "In progress", count: inProgressCount },
    { id: "completed", label: "Completed", count: completedCourses },
  ];

  const resumeStepText =
    resumeTarget &&
    resumeTarget.lesson.started &&
    resumeTarget.lesson.step !== null &&
    resumeTarget.lesson.beatCount > 0
      ? stepOf(resumeTarget.lesson.step, resumeTarget.lesson.beatCount)
      : null;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {headerBar}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-7 outline-none sm:px-6 sm:pt-9"
      >
        {/* Liquid Glass Journey Hero Card */}
        <section
          aria-label="Course journey summary"
          className="lg-glass-card relative overflow-hidden rounded-[22px] p-6 sm:p-8"
        >
          {/* Ambient radial accent glow behind hero glass */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, color-mix(in srgb, var(--blue) 22%, transparent) 0%, color-mix(in srgb, var(--fin-cash) 12%, transparent) 55%, transparent 75%)",
            }}
          />

          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-[13px] font-medium text-[var(--muted)]">
                {totalCourses} courses · {totalLessons} lessons · {totalTests} short tests
              </p>

              {unlockAll ? (
                <div className="lg-glass-pill lg-glass-tint inline-flex flex-wrap items-center gap-2 py-1 pl-3 pr-1.5 text-[12px] font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Free-explore mode · All {totalLessons} lessons open</span>
                  </span>
                  <button
                    type="button"
                    disabled={unlockPending}
                    onClick={handleToggleUnlockAll}
                    className="lg-btn-glass h-6 px-2.5 text-[11.5px] font-medium"
                  >
                    Guided order
                  </button>
                </div>
              ) : null}
            </div>

            <h1 className="mt-2.5 font-display text-[clamp(30px,5vw,44px)] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--ink)]">
              Your course journey
            </h1>

            {isNewLearner ? (
              <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-[var(--ink-2)]">
                Start with Accounting — no finance background needed. Every lesson teaches step by
                step and builds toward the next.
              </p>
            ) : null}

            {/* Mini progress ring + sculpted groove with 6 course-boundary dividers */}
            <div className="mt-5 flex items-center gap-4">
              <HeroMiniProgressRing percent={overallPercent} completed={allComplete} />
              <div className="min-w-0 flex-1">
                <p
                  data-testid="journey-summary"
                  className="text-[14.5px] font-medium leading-[1.45] text-[var(--ink-2)]"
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
                  className="lg-glass-progress-track mt-2.5 h-2.5 w-full"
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
            </div>

            {refreshError ? (
              <ErrorBanner
                title="Couldn't refresh your progress"
                message={refreshError}
                onRetry={reload}
                className="mt-5"
              />
            ) : null}

            {unlockError ? (
              <ErrorBanner
                title="Couldn't update that setting"
                message={unlockError}
                onRetry={handleToggleUnlockAll}
                className="mt-4"
              />
            ) : null}

            {/* Primary Sapphire Liquid Glass CTA */}
            {allComplete ? (
              <section
                aria-label="Journey complete"
                data-testid="journey-complete"
                className="lg-glass-tile mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[16px] border-fin-cash-border bg-fin-cash-bg/85 px-5 py-4"
              >
                <GraduationCap
                  aria-hidden="true"
                  className="size-7 shrink-0 text-fin-cash-ink"
                  strokeWidth={1.6}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.018em] text-[var(--ink)]">
                    All {totalCourses} courses complete
                  </p>
                  <p className="mt-1 text-[14px] leading-snug text-[var(--ink-2)]">
                    You finished every one of the {totalLessons} lessons. Each stays open to revisit
                    anytime.
                  </p>
                </div>
                <Link
                  href={firstLessonHref}
                  data-testid="journey-complete-action"
                  className="lg-btn-primary inline-flex h-10 items-center gap-2 px-4 text-[14px] font-medium"
                >
                  <span>Review from Course 1</span>
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </section>
            ) : resumeTarget ? (
              <div className="mt-6 flex flex-col items-start gap-2.5">
                <p
                  id={ctaDetailId}
                  className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] leading-snug text-[var(--muted)]"
                >
                  <span>Course {resumeTarget.course.order}</span>
                  <span aria-hidden="true">·</span>
                  <span data-course-content="">{resumeTarget.course.title}</span>
                  <span aria-hidden="true">·</span>
                  <span data-course-content="" className="text-[var(--ink-2)]">
                    {resumeTarget.lesson.title}
                  </span>
                  {resumeStepText ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{resumeStepText}</span>
                    </>
                  ) : null}
                </p>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={resumeTarget.lesson.href}
                    data-testid="journey-primary-cta"
                    aria-describedby={ctaDetailId}
                    className="lg-btn-primary inline-flex min-h-[46px] max-w-full items-center gap-2.5 px-5 py-2.5 text-left text-[15px] font-medium leading-snug tracking-[-0.012em]"
                  >
                    <span>{isNewLearner ? "Start Lesson 1" : "Continue"}</span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                  </Link>

                  {resumeTarget.lesson.inProgressAssessmentId ? (
                    <Link
                      href={testHref(resumeTarget.lesson.inProgressAssessmentId)}
                      className="lg-btn-glass inline-flex min-h-[46px] items-center gap-2 px-4 py-2.5 text-[14px] font-medium text-[var(--ink)]"
                    >
                      <FileCheck2 aria-hidden="true" className="size-4 shrink-0 text-[var(--blue)]" />
                      <span>{LESSON_ROW.finishTest}</span>
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Segmented Liquid Glass Course Filter Bar */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter courses"
            className="lg-glass-segment inline-flex items-center gap-1 rounded-full p-1"
          >
            {filterOptions.map((option) => {
              const active = courseFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCourseFilter(option.id)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none",
                    active
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                  )}
                >
                  <span>{option.label}</span>
                  {option.id === "all" ? (
                    <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      ({option.count})
                    </span>
                  ) : option.count > 0 ? (
                    <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {option.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {courseFilter !== "all" ? (
            <p className="text-[12.5px] tabular-nums text-[var(--muted)]">
              Showing {visibleCourses.length} of {courses.length} courses
            </p>
          ) : null}
        </div>

        {/* 7-Course Journey List OR Calm Filtered Empty State */}
        {visibleCourses.length === 0 ? (
          <div
            role="status"
            className="lg-glass-card mt-5 flex flex-col items-center rounded-[18px] px-6 py-10 text-center"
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
                className="lg-btn-glass h-9 px-4 text-[13.5px] font-medium"
              >
                Show all courses
              </button>
              {resumeTarget ? (
                <Link
                  href={resumeTarget.lesson.href}
                  className="lg-btn-primary inline-flex h-9 items-center gap-1.5 px-4 text-[13.5px] font-medium"
                >
                  <span>{isNewLearner ? "Start Lesson 1" : "Continue"}</span>
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <CourseJourneyList
            courses={visibleCourses}
            recommendedSessionId={curriculum.resume_session_id}
            unlockAll={unlockAll}
            initialCourseSlug={initialCourseSlug}
            onUnlockAll={!unlockAll ? handleEnableUnlockAll : undefined}
            unlockPending={unlockPending}
            className="mt-4"
          />
        )}

        {/* Quiet page-bottom Liquid Glass Unlock All switch */}
        <footer className="lg-glass-divider mt-12 flex flex-col items-center gap-4 border-t pt-7 text-center">
          <UnlockAllToggle
            enabled={unlockAll}
            onChange={handleSetUnlockAll}
            busy={unlockPending}
            totalLessons={totalLessons}
            showInlineError={false}
          />
        </footer>
      </main>
    </div>
  );
}
