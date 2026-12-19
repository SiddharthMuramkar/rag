"use client";

// The 7-course journey list: grouped under 3 track dividers, translucent Liquid Glass cards
// with sculpted SVG progress rings around 01–07 numerals, controlled grid-row accordions,
// module subheadings when a course has multiple modules, and expandable locked previews.

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Check, ChevronDown, CircleDot, FileCheck2, FlaskConical, Lock, LockOpen } from "lucide-react";
import { currentStep } from "@/components/lessons/lessonsModel";
import { TEST_LABELS } from "@/copy/labels";
import { LESSON_ROW } from "@/copy/lessons";
import { stepOf } from "@/copy/strings";
import type { CurriculumOverviewResponse, SessionOverview } from "@/generated/api";
import { cn } from "@/lib/cn";
import {
  courseByTrackId,
  lessonHref,
  testHref,
  trackGroupOf,
  type TrackGroupId,
} from "@/lib/curriculum/courseCatalog";

export interface JourneyLessonRow {
  sessionId: string;
  displayIndex: number;
  title: string;
  summary: string;
  href: string;
  locked: boolean;
  completed: boolean;
  started: boolean;
  hasTest: boolean;
  beatCount: number;
  step: number | null;
  inProgressAssessmentId: string | null;
  lockedReason: string | null;
  previousTitle: string | null;
}

export interface JourneyModuleGroup {
  moduleId: string;
  title: string;
  lessons: readonly JourneyLessonRow[];
}

export interface JourneyLabRow {
  labId: string;
  title: string;
  summary: string;
  afterSessionId: string;
  isClassGate: boolean;
  enabled: boolean;
  unlocked: boolean;
  completed: boolean;
  lockedReason: string | null;
}

export interface JourneyCourseRow {
  trackId: string;
  slug: string;
  order: number;
  title: string;
  shortTitle: string;
  tagline: string;
  trackGroupId: TrackGroupId;
  prerequisiteTitle: string | null;
  locked: boolean;
  completed: boolean;
  completedCount: number;
  totalCount: number;
  testCount: number;
  modules: readonly JourneyModuleGroup[];
  lessons: readonly JourneyLessonRow[];
  labs: readonly JourneyLabRow[];
}

const TRACK_DOT: Record<TrackGroupId, string> = {
  foundations: "bg-fin-equity",
  "corporate-finance": "bg-fin-debt",
  "valuation-investing": "bg-fin-growth",
};

const PILL_CLASS =
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.3]";

const LESSON_ROW_CLASS =
  "flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[12px] px-3 py-2.5 text-left text-[14px] leading-snug sm:flex-nowrap";

function fallbackTrackGroup(trackNumber: number): TrackGroupId {
  if (trackNumber <= 3) return "foundations";
  if (trackNumber === 4) return "corporate-finance";
  return "valuation-investing";
}

function fallbackSlugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** "01" to "07": a course's number as the journey shows it. */
export function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

/** Build ordered 7-course journey rows from GET /api/curriculum + catalog metadata. */
export function buildJourneyCourses(data: CurriculumOverviewResponse): JourneyCourseRow[] {
  const sortedTracks = [...data.tracks].sort((a, b) => a.track.number - b.track.number);

  // Compute previous lesson titles across the full linear curriculum order.
  const orderedSessions: SessionOverview[] = sortedTracks.flatMap((track) =>
    [...track.modules]
      .sort((a, b) => a.module.order - b.module.order)
      .flatMap((mod) => [...mod.sessions].sort((a, b) => a.session.order - b.session.order)),
  );
  const previousTitleById = new Map<string, string | null>();
  orderedSessions.forEach((item, idx) => {
    previousTitleById.set(
      item.session.session_id,
      idx > 0 ? orderedSessions[idx - 1].session.title : null,
    );
  });

  return sortedTracks.map((track) => {
    const meta = courseByTrackId(track.track.track_id);
    const sortedModules = [...track.modules].sort((a, b) => a.module.order - b.module.order);

    let courseLessonIndex = 0;
    const modules: JourneyModuleGroup[] = sortedModules.map((mod) => {
      const sortedSessions = [...mod.sessions].sort((a, b) => a.session.order - b.session.order);
      const lessons: JourneyLessonRow[] = sortedSessions.map((entry) => {
        courseLessonIndex += 1;
        return {
          sessionId: entry.session.session_id,
          displayIndex: courseLessonIndex,
          title: entry.session.title,
          summary: entry.session.summary,
          href: lessonHref(entry.session.session_id),
          locked: !entry.unlocked,
          completed: entry.completed,
          started: entry.started,
          hasTest: entry.session.has_test,
          beatCount: entry.beat_count,
          step: currentStep(entry),
          inProgressAssessmentId: entry.in_progress_assessment_id,
          lockedReason: entry.unlocked ? null : entry.locked_reason,
          previousTitle: previousTitleById.get(entry.session.session_id) ?? null,
        };
      });
      return {
        moduleId: mod.module.module_id,
        title: mod.module.title,
        lessons,
      };
    });

    const lessons = modules.flatMap((mod) => mod.lessons);
    const labs: JourneyLabRow[] = (track.labs ?? []).map((lab) => ({
      labId: lab.lab_id,
      title: lab.title,
      summary: lab.summary,
      afterSessionId: lab.after_session_id,
      isClassGate: lab.is_class_gate,
      enabled: lab.enabled,
      unlocked: lab.unlocked,
      completed: lab.completed,
      lockedReason: lab.locked_reason ?? null,
    }));
    const testCount = lessons.filter((lesson) => lesson.hasTest).length;
    const completed = track.total_count > 0 && track.completed_count >= track.total_count;

    return {
      trackId: track.track.track_id,
      slug: meta?.slug ?? fallbackSlugOf(track.track.title),
      order: meta?.order ?? track.track.number,
      title: track.track.title,
      shortTitle: meta?.shortTitle ?? track.track.title,
      tagline: meta?.tagline ?? track.track.purpose,
      trackGroupId: meta?.trackGroupId ?? fallbackTrackGroup(track.track.number),
      prerequisiteTitle: meta?.prerequisiteTitle ?? null,
      locked: !track.unlocked,
      completed,
      completedCount: track.completed_count,
      totalCount: track.total_count,
      testCount,
      modules,
      lessons,
      labs,
    };
  });
}

export function isCourseInProgress(course: JourneyCourseRow): boolean {
  if (course.completed || course.locked) return false;
  return (
    course.completedCount > 0 ||
    course.lessons.some((lesson) => lesson.started || lesson.inProgressAssessmentId !== null)
  );
}

function CourseProgressRing({
  order,
  percent,
  completed,
  recommended,
  locked,
}: {
  order: number;
  percent: number;
  completed: boolean;
  recommended: boolean;
  locked: boolean;
}) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor = completed
    ? "var(--fin-cash)"
    : recommended
      ? "var(--blue)"
      : "var(--ink)";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
        locked
          ? "bg-[var(--glass-tile-bg)]"
          : recommended
            ? "bg-[var(--glass-tile-active-bg)]"
            : "bg-[var(--glass-tile-bg)]",
      )}
    >
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="22"
          cy="22"
          r={radius}
          stroke="var(--glass-progress-track-bg)"
          strokeWidth="2.75"
        />
        {clamped > 0 ? (
          <circle
            cx="22"
            cy="22"
            r={radius}
            stroke={strokeColor}
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ "--ring-length": circumference } as CSSProperties}
            className="animate-ring-draw transition-[stroke-dashoffset] duration-300 ease-[var(--ease-spring)] motion-reduce:animate-none motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span
        className={cn(
          "relative font-display text-[15px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
          locked
            ? "text-[var(--muted)]"
            : completed
              ? "text-fin-cash-ink"
              : recommended
                ? "text-[var(--blue)]"
                : "text-[var(--ink)]",
        )}
      >
        {courseNumber(order)}
      </span>
    </div>
  );
}

function CourseStatePill({
  course,
  recommended,
}: {
  course: JourneyCourseRow;
  recommended: boolean;
}) {
  if (course.completed) {
    return (
      <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
        <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
        Completed
      </span>
    );
  }
  if (course.locked) {
    return (
      <span
        className={cn(
          PILL_CLASS,
          "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--muted)]",
        )}
      >
        <Lock aria-hidden="true" className="size-3" strokeWidth={2} />
        Locked
      </span>
    );
  }
  if (isCourseInProgress(course)) {
    return (
      <span
        className={cn(PILL_CLASS, "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink")}
      >
        <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
        In progress
      </span>
    );
  }
  if (recommended) {
    return (
      <span className="lg-glass-pill lg-glass-tint inline-flex shrink-0 items-center whitespace-nowrap px-2.5 py-0.5 text-[11.5px] font-semibold leading-[1.3]">
        Up next
      </span>
    );
  }
  return (
    <span
      className={cn(
        PILL_CLASS,
        "border-[var(--glass-tile-border)] bg-[var(--glass-tile-bg)] text-[var(--ink-2)]",
      )}
    >
      Open
    </span>
  );
}

function LessonRow({
  lesson,
  next,
  courseOpen,
  onUnlockAll,
  unlockPending,
}: {
  lesson: JourneyLessonRow;
  next: boolean;
  courseOpen: boolean;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewId = useId();

  const isLocked = lesson.locked;
  const tabIndex = courseOpen ? undefined : -1;
  const hasInProgressTest = !isLocked && lesson.inProgressAssessmentId !== null;

  const recommendedAccentClass = next
    ? "relative bg-[var(--glass-tile-active-bg)] border border-[var(--glass-tile-active-border)] pl-4 before:pointer-events-none before:absolute before:inset-y-2 before:left-1.5 before:w-[3px] before:rounded-full before:bg-[var(--blue)] shadow-[var(--glass-tile-active-shadow)]"
    : "";

  const inProgressLabel =
    !lesson.completed && !isLocked && lesson.started
      ? lesson.step !== null && lesson.beatCount > 0
        ? `In progress · ${stepOf(lesson.step, lesson.beatCount)}`
        : "In progress"
      : null;

  const statusBadges = (
    <span className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
      {lesson.hasTest ? (
        <span className="lg-glass-pill inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
          <FileCheck2 aria-hidden="true" className="size-3 opacity-80" />
          <span>{TEST_LABELS.shortTest}</span>
        </span>
      ) : null}

      {lesson.completed ? (
        <span
          className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}
        >
          <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
          Done
        </span>
      ) : null}

      {inProgressLabel ? (
        <span
          className={cn(
            PILL_CLASS,
            "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
          )}
        >
          <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
          <span>{inProgressLabel}</span>
        </span>
      ) : null}

      {next && !lesson.completed ? (
        <span className="lg-glass-pill lg-glass-tint inline-flex shrink-0 items-center whitespace-nowrap px-2.5 py-0.5 text-[11.5px] font-semibold leading-[1.3]">
          Up next
        </span>
      ) : null}

      {isLocked ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
          <Lock
            aria-label="Locked"
            className="size-3.5 shrink-0 text-[var(--faint)]"
            strokeWidth={1.9}
          />
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 text-[var(--faint)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              previewOpen && "rotate-180 text-[var(--ink)]",
            )}
          />
        </span>
      ) : null}
    </span>
  );

  const leadingAndTitle = (
    <>
      <span className="w-6 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
        <span className="sr-only">Lesson</span> {lesson.displayIndex}
      </span>
      <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
        <span
          data-course-content=""
          className={cn(
            "block leading-snug",
            next
              ? "font-semibold text-[var(--ink)]"
              : isLocked
                ? "text-[var(--ink-2)]"
                : "font-medium text-[var(--ink)]",
          )}
        >
          {lesson.title}
        </span>
      </span>
    </>
  );

  const lockedReasonText =
    lesson.lockedReason ??
    (lesson.previousTitle
      ? `Finish ${lesson.previousTitle} to unlock.`
      : "Finish the earlier lesson to unlock.");

  return (
    <li
      data-testid={`journey-lesson-${lesson.sessionId}`}
      data-locked={String(lesson.locked)}
      data-completed={String(lesson.completed)}
      data-state={
        lesson.locked
          ? "locked"
          : lesson.completed
            ? "completed"
            : lesson.started
              ? "in_progress"
              : "open"
      }
    >
      {isLocked ? (
        <div
          className={cn(
            "rounded-[12px] border transition-[background-color,border-color] duration-180 motion-reduce:transition-none",
            previewOpen
              ? "lg-glass-tile border-[var(--glass-tile-border)]"
              : "border-transparent hover:border-[var(--glass-tile-border)] hover:bg-[var(--glass-tile-bg)]",
          )}
        >
          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={previewOpen}
            aria-controls={previewId}
            onClick={() => setPreviewOpen((prev) => !prev)}
            className={cn(LESSON_ROW_CLASS, "cursor-pointer")}
          >
            {leadingAndTitle}
            {statusBadges}
          </button>

          <div
            id={previewId}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-250 ease-[var(--ease-spring)] motion-reduce:transition-none",
              previewOpen
                ? "grid-rows-[1fr] opacity-100"
                : "pointer-events-none grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              {previewOpen ? (
                <div className="lg-glass-divider border-t px-3 pb-3 pt-2.5 sm:pl-12">
                  {lesson.summary ? (
                    <p
                      data-course-content=""
                      className="text-[13px] leading-relaxed text-[var(--ink-2)]"
                    >
                      {lesson.summary}
                    </p>
                  ) : null}

                  <p
                    data-course-content=""
                    className={cn(
                      "text-[12.5px] leading-snug text-[var(--muted)]",
                      lesson.summary && "mt-1.5",
                    )}
                  >
                    {lockedReasonText}
                  </p>

                  {onUnlockAll ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--muted)]">
                        Want to jump straight here?
                      </span>
                      <button
                        type="button"
                        tabIndex={tabIndex}
                        disabled={unlockPending}
                        onClick={onUnlockAll}
                        className="lg-btn-glass inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-medium"
                      >
                        <LockOpen aria-hidden="true" className="size-3" />
                        <span>Unlock all lessons</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : hasInProgressTest ? (
        <div
          className={cn(
            "rounded-[12px] transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
            next
              ? recommendedAccentClass
              : "border border-transparent hover:border-[var(--glass-tile-border)] hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          <div className={LESSON_ROW_CLASS}>
            <Link
              href={lesson.href}
              tabIndex={tabIndex}
              className="flex min-w-0 flex-1 items-center gap-x-3 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              {leadingAndTitle}
            </Link>
            {statusBadges}
          </div>
          <div className="px-3 pb-2.5 pl-12">
            <Link
              href={testHref(lesson.inProgressAssessmentId!)}
              tabIndex={tabIndex}
              className="lg-btn-glass inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-medium text-[var(--blue)]"
            >
              <FileCheck2 aria-hidden="true" className="size-3.5" />
              <span>{LESSON_ROW.finishTest}</span>
            </Link>
          </div>
        </div>
      ) : (
        <Link
          href={lesson.href}
          tabIndex={tabIndex}
          className={cn(
            LESSON_ROW_CLASS,
            "transition-[background-color,border-color,box-shadow,color] duration-150 motion-reduce:transition-none",
            next
              ? cn(recommendedAccentClass, "hover:brightness-[0.99]")
              : "border border-transparent hover:border-[var(--glass-tile-border)] hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          {leadingAndTitle}
          {statusBadges}
        </Link>
      )}
    </li>
  );
}

function LabMilestoneRow({
  lab,
  courseOpen,
}: {
  lab: JourneyLabRow;
  courseOpen: boolean;
}) {
  const tabIndex = courseOpen ? undefined : -1;
  const roleLabel = lab.isClassGate ? "Course milestone" : "Recommended";
  const statusPill = lab.completed ? (
    <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
      <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
      Done
    </span>
  ) : !lab.enabled ? (
    <span
      className={cn(
        PILL_CLASS,
        "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--muted)]",
      )}
    >
      Coming soon
    </span>
  ) : !lab.unlocked ? (
    <span
      className={cn(
        PILL_CLASS,
        "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--muted)]",
      )}
    >
      <Lock aria-hidden="true" className="size-3" strokeWidth={2} />
      Locked
    </span>
  ) : (
    <span className="lg-glass-pill lg-glass-tint inline-flex shrink-0 items-center whitespace-nowrap px-2.5 py-0.5 text-[11.5px] font-semibold leading-[1.3]">
      Open lab
    </span>
  );

  const rowBody = (
    <>
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--fin-structure-border,var(--rule))] bg-[var(--pane)] text-[var(--blue)]"
      >
        <FlaskConical className="size-3.5" />
      </span>
      <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
        <span data-course-content="" className="block font-medium leading-snug text-[var(--ink)]">
          {lab.title}
        </span>
        {lab.summary ? (
          <span
            data-course-content=""
            className="mt-0.5 block text-[12.5px] leading-snug text-[var(--muted)]"
          >
            {lab.summary}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
        <span className="lg-glass-pill inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 text-[11px] font-medium text-[var(--ink-2)]">
          {roleLabel}
        </span>
        {statusPill}
      </span>
    </>
  );

  const canOpen = lab.enabled && lab.unlocked;

  return (
    <li
      data-testid={`journey-lab-${lab.labId}`}
      data-gate={String(lab.isClassGate)}
      data-enabled={String(lab.enabled)}
      data-locked={String(!lab.unlocked)}
      data-completed={String(lab.completed)}
      className="my-1"
    >
      {canOpen ? (
        <Link
          href={`/learn/lab/${encodeURIComponent(lab.labId)}`}
          tabIndex={tabIndex}
          className={cn(
            LESSON_ROW_CLASS,
            "lg-glass-tile border border-[var(--glass-tile-border)] transition-[background-color,border-color] duration-150 hover:border-[var(--blue)]/50 hover:bg-[var(--glass-tile-hover)] motion-reduce:transition-none",
          )}
        >
          {rowBody}
        </Link>
      ) : (
        <div
          className={cn(
            LESSON_ROW_CLASS,
            "rounded-[12px] border border-dashed border-[var(--rule)] bg-[var(--pane)]/60",
          )}
        >
          {rowBody}
        </div>
      )}
    </li>
  );
}

function CourseCard({
  course,
  open,
  onToggle,
  recommendedSessionId,
  unlockAll,
  headingLevel,
  onUnlockAll,
  unlockPending,
  cardRef,
}: {
  course: JourneyCourseRow;
  open: boolean;
  onToggle: () => void;
  recommendedSessionId: string | null;
  unlockAll: boolean;
  headingLevel: 2 | 3;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
  cardRef?: (node: HTMLLIElement | null) => void;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const SubHeading = headingLevel === 2 ? "h3" : "h4";
  const titleId = useId();
  const panelId = useId();

  const isLocked = course.locked;
  const isRecommendedCourse =
    recommendedSessionId !== null &&
    course.lessons.some((lesson) => lesson.sessionId === recommendedSessionId);
  const progressText = `${course.completedCount} of ${course.totalCount}`;
  const percent =
    course.totalCount > 0 ? Math.round((course.completedCount / course.totalCount) * 100) : 0;
  const showModuleSubheadings = course.modules.length > 1;

  // Inside an unlocked course with locked follow-up lessons, show ONE inline hint before the first locked row.
  const firstLockedLessonId =
    !isLocked && !unlockAll
      ? (course.lessons.find((lesson) => lesson.locked)?.sessionId ?? null)
      : null;

  const labsByAfterSession = useMemo(() => {
    const grouped = new Map<string, JourneyLabRow[]>();
    const sessionIds = new Set(course.lessons.map((l) => l.sessionId));
    const trailing: JourneyLabRow[] = [];
    for (const lab of course.labs) {
      if (sessionIds.has(lab.afterSessionId)) {
        const list = grouped.get(lab.afterSessionId) ?? [];
        list.push(lab);
        grouped.set(lab.afterSessionId, list);
      } else {
        trailing.push(lab);
      }
    }
    return { grouped, trailing };
  }, [course.labs, course.lessons]);

  return (
    <li
      ref={cardRef}
      data-testid={`journey-course-${course.slug}`}
      data-locked={String(course.locked)}
      data-completed={String(course.completed)}
      className={cn(
        "lg-glass-card scroll-mt-[68px] overflow-hidden rounded-[18px] transition-[border-color,box-shadow,background-color] duration-200 motion-reduce:transition-none",
        isLocked
          ? "border-dashed bg-[color-mix(in_srgb,var(--glass-tile-bg)_72%,var(--wash)_28%)]"
          : isRecommendedCourse
            ? "ring-1 ring-[var(--blue)]/35 shadow-[0_0_0_0.5px_color-mix(in_srgb,var(--blue)_30%,transparent),0_14px_34px_-16px_color-mix(in_srgb,var(--blue)_28%,transparent)]"
            : undefined,
      )}
    >
      <div className="flex items-start gap-3.5 px-4 pb-3.5 pt-4 sm:gap-4 sm:px-5 sm:pt-5">
        <CourseProgressRing
          order={course.order}
          percent={percent}
          completed={course.completed}
          recommended={isRecommendedCourse}
          locked={isLocked}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Heading
                id={titleId}
                data-course-content=""
                className="font-display text-[20px] font-semibold leading-[1.2] tracking-[-0.018em] text-[var(--ink)]"
              >
                {course.title}
              </Heading>
              <CourseStatePill course={course} recommended={isRecommendedCourse} />
            </div>

            {isLocked ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--muted)]">
                <Lock aria-hidden="true" className="size-3 shrink-0 text-[var(--faint)]" />
                {course.prerequisiteTitle ? (
                  <span>
                    Unlocks after <span data-course-content="">{course.prerequisiteTitle}</span>
                  </span>
                ) : (
                  <span>Unlocks as you go</span>
                )}
              </span>
            ) : null}
          </div>

          {course.tagline ? (
            <p
              data-course-content=""
              className="mt-1 text-[13.5px] leading-[1.48] text-[var(--muted)]"
            >
              {course.tagline}
            </p>
          ) : null}

          <div className="mt-3.5 flex items-center gap-3">
            <div
              role="progressbar"
              aria-labelledby={titleId}
              aria-valuemin={0}
              aria-valuemax={course.totalCount}
              aria-valuenow={course.completedCount}
              aria-valuetext={progressText}
              className="lg-glass-progress-track h-1.5 min-w-0 flex-1"
            >
              <div
                className={cn(
                  "lg-glass-progress-fill motion-reduce:transition-none",
                  course.completed && "!bg-fin-cash",
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="shrink-0 text-[12px] tabular-nums text-[var(--muted)]">{progressText}</p>
          </div>
        </div>
      </div>

      {/* Controlled glass accordion toggle + smooth CSS grid-row transition */}
      <div className="lg-glass-divider border-t">
        <button
          type="button"
          data-testid={`journey-toggle-${course.slug}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft)] hover:text-[var(--ink)] motion-reduce:transition-none sm:px-5"
        >
          <span className="inline-flex items-center gap-2">
            <span className="sr-only" data-course-content="">
              {course.title}:
            </span>
            <span>{open ? "Hide lessons" : "Show lessons"}</span>
            <span className="font-mono text-[11.5px] font-normal tabular-nums text-[var(--muted)]">
              · {course.totalCount} {course.totalCount === 1 ? "lesson" : "lessons"}
              {course.labs.length > 0
                ? ` · ${course.labs.length} ${course.labs.length === 1 ? "lab" : "labs"}`
                : ""}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              open && "rotate-180 text-[var(--ink)]",
            )}
          />
        </button>

        <div
          id={panelId}
          aria-hidden={!open}
          inert={!open}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
            open
              ? "grid-rows-[1fr] opacity-100"
              : "pointer-events-none grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="px-2.5 pb-3.5 pt-1 sm:px-3.5">
              {course.modules.map((mod, modIndex) => (
                <div
                  key={mod.moduleId}
                  className={cn(showModuleSubheadings && modIndex > 0 && "mt-3")}
                >
                  {showModuleSubheadings ? (
                    <SubHeading
                      data-course-content=""
                      className="px-3 pb-1.5 pt-1 text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                    >
                      {mod.title}
                    </SubHeading>
                  ) : null}

                  <ol aria-labelledby={titleId} className="flex flex-col gap-1">
                    {mod.lessons.map((lesson) => (
                      <Fragment key={lesson.sessionId}>
                        {lesson.sessionId === firstLockedLessonId && onUnlockAll ? (
                          <li className="my-1.5">
                            <div className="lg-glass-tile flex flex-wrap items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-[12.5px] text-[var(--ink-2)]">
                              <span className="min-w-0 flex-1 leading-snug">
                                Finish the current lesson to unlock the rest — or unlock all
                                lessons anytime.
                              </span>
                              <button
                                type="button"
                                tabIndex={open ? undefined : -1}
                                disabled={unlockPending}
                                onClick={onUnlockAll}
                                className="lg-btn-glass inline-flex h-7 shrink-0 items-center gap-1.5 px-3 text-[12px] font-medium"
                              >
                                <LockOpen aria-hidden="true" className="size-3" />
                                <span>Unlock all lessons</span>
                              </button>
                            </div>
                          </li>
                        ) : null}

                        <LessonRow
                          lesson={lesson}
                          next={lesson.sessionId === recommendedSessionId}
                          courseOpen={open}
                          onUnlockAll={!unlockAll ? onUnlockAll : undefined}
                          unlockPending={unlockPending}
                        />
                        {(labsByAfterSession.grouped.get(lesson.sessionId) ?? []).map((lab) => (
                          <LabMilestoneRow key={lab.labId} lab={lab} courseOpen={open} />
                        ))}
                      </Fragment>
                    ))}
                  </ol>
                </div>
              ))}
              {labsByAfterSession.trailing.length > 0 ? (
                <ol aria-label="Real-World Labs" className="mt-2 flex flex-col gap-1">
                  {labsByAfterSession.trailing.map((lab) => (
                    <LabMilestoneRow key={lab.labId} lab={lab} courseOpen={open} />
                  ))}
                </ol>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

export interface CourseJourneyListProps {
  courses: readonly JourneyCourseRow[];
  recommendedSessionId?: string | null;
  unlockAll?: boolean;
  /** Optional ?course=<slug> query param to auto-expand and scroll to that course. */
  initialCourseSlug?: string | null;
  busy?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}

/**
 * Every course of the journey in order (01 to 07), grouped under 3 track chapters:
 * Foundations (1–3), Corporate Finance (4), Valuation & Investing (5–7).
 */
export function CourseJourneyList({
  courses,
  recommendedSessionId = null,
  unlockAll = false,
  initialCourseSlug = null,
  busy = false,
  headingLevel = 2,
  className,
  onUnlockAll,
  unlockPending = false,
}: CourseJourneyListProps) {
  const matchedInitialSlug = useMemo(() => {
    if (!initialCourseSlug) return null;
    const normalized = initialCourseSlug.trim().toLowerCase();
    const match = courses.find(
      (course) =>
        course.slug.toLowerCase() === normalized || course.trackId.toLowerCase() === normalized,
    );
    return match?.slug ?? null;
  }, [courses, initialCourseSlug]);

  const recommendedSlug = useMemo(() => {
    if (!recommendedSessionId) return null;
    return (
      courses.find((course) =>
        course.lessons.some((lesson) => lesson.sessionId === recommendedSessionId),
      )?.slug ?? null
    );
  }, [courses, recommendedSessionId]);

  const defaultOpenSlug = matchedInitialSlug ?? recommendedSlug ?? courses[0]?.slug ?? null;

  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});
  const courseRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const scrolledSlugRef = useRef<string | null>(null);

  useEffect(() => {
    if (!matchedInitialSlug || scrolledSlugRef.current === matchedInitialSlug) return;
    const node = courseRefs.current[matchedInitialSlug];
    if (!node) return;
    scrolledSlugRef.current = matchedInitialSlug;
    if (typeof node.scrollIntoView === "function") {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
    }
  }, [matchedInitialSlug]);

  const firstLockedCourseIndex = !unlockAll
    ? courses.findIndex((course) => course.locked)
    : -1;

  return (
    <ol
      aria-label="Courses in order"
      aria-busy={busy}
      data-journey="ready"
      className={cn("flex flex-col gap-3.5", className)}
    >
      {courses.map((course, index) => {
        const prevTrackGroupId = index > 0 ? courses[index - 1]?.trackGroupId : null;
        const showTrackHeader = course.trackGroupId !== prevTrackGroupId;
        const trackGroup = showTrackHeader ? trackGroupOf(course.trackGroupId) : null;
        const isOpen = manualOpen[course.slug] ?? course.slug === defaultOpenSlug;

        return (
          <Fragment key={course.trackId}>
            {index === firstLockedCourseIndex && onUnlockAll ? (
              <li className="pt-1">
                <div className="lg-glass-tile flex flex-wrap items-center justify-between gap-3 rounded-[14px] px-4 py-3 text-[13px] text-[var(--ink-2)]">
                  <span className="min-w-0 flex-1 leading-snug">
                    Courses open in guided order as you go — or unlock all lessons anytime to jump
                    straight to any topic.
                  </span>
                  <button
                    type="button"
                    disabled={unlockPending}
                    onClick={onUnlockAll}
                    className="lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3.5 text-[12.5px] font-medium text-[var(--ink)]"
                  >
                    <LockOpen aria-hidden="true" className="size-3.5" />
                    <span>Unlock all lessons</span>
                  </button>
                </div>
              </li>
            ) : null}

            {trackGroup ? (
              <li
                className={cn("flex items-center gap-3 px-1", index === 0 ? "pt-0.5" : "pt-3")}
              >
                <span className="inline-flex shrink-0 items-center gap-2 text-[12px] font-semibold tracking-[-0.005em] text-[var(--muted)]">
                  <span
                    aria-hidden="true"
                    className={cn("size-2 rounded-full", TRACK_DOT[trackGroup.id])}
                  />
                  <span>{trackGroup.label}</span>
                </span>
                <span aria-hidden="true" className="lg-glass-divider h-px flex-1 border-t" />
              </li>
            ) : null}

            <CourseCard
              course={course}
              open={isOpen}
              onToggle={() =>
                setManualOpen((prev) => ({
                  ...prev,
                  [course.slug]: !isOpen,
                }))
              }
              recommendedSessionId={recommendedSessionId}
              unlockAll={unlockAll}
              headingLevel={headingLevel}
              onUnlockAll={!unlockAll ? onUnlockAll : undefined}
              unlockPending={unlockPending}
              cardRef={(node) => {
                courseRefs.current[course.slug] = node;
              }}
            />
          </Fragment>
        );
      })}
    </ol>
  );
}
