"use client";

// The seven courses as expandable Liquid Glass cards grouped under the 3 curriculum tracks.
// The course the learner is in opens automatically; the rest stay folded until they choose otherwise.

import { ChevronDown } from "lucide-react";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  courseBySlug,
  trackDotColor,
  trackGroupOf,
  type CourseCatalogEntry,
  type TrackGroupId,
} from "@/lib/curriculum/courseCatalog";
import { labHref, PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { lessonHref, plainTitle } from "@/lib/links";
import { LessonRow } from "./LessonRow";
import type { ListInfo } from "./listInfo";

const TRACK_DOT: Record<TrackGroupId, string> = {
  foundations: "bg-fin-equity",
  "corporate-finance": "bg-fin-debt",
  "valuation-investing": "bg-fin-growth",
};

function Fold({
  id,
  open,
  onFound,
  children,
}: {
  id: string;
  open: boolean;
  onFound: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    // React only knows hidden as on or off. This value lets the browser's own search find a lesson in a folded course.
    el.setAttribute("hidden", "until-found");
    el.addEventListener("beforematch", onFound);
    return () => el.removeEventListener("beforematch", onFound);
  }, [open, onFound]);
  return (
    <div ref={box} id={id} hidden={!open}>
      {children}
    </div>
  );
}

function CourseRing({
  order,
  percent,
  completed,
  current,
}: {
  order: number;
  percent: number;
  completed: boolean;
  current: boolean;
}) {
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor = completed
    ? "var(--fin-cash)"
    : current
      ? "var(--blue)"
      : "var(--ink)";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
        current ? "bg-[var(--glass-tile-active-bg)]" : "bg-[var(--glass-tile-bg)]",
      )}
    >
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        fill="none"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="20"
          cy="20"
          r={radius}
          stroke="var(--glass-progress-track-bg)"
          strokeWidth="2.5"
        />
        {clamped > 0 ? (
          <circle
            cx="20"
            cy="20"
            r={radius}
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ "--ring-length": circumference } as CSSProperties}
            className="transition-[stroke-dashoffset] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span
        className={cn(
          "relative font-display text-[14px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
          completed
            ? "text-fin-cash-ink"
            : current
              ? "text-[var(--blue)]"
              : "text-[var(--ink)]",
        )}
      >
        {String(order).padStart(2, "0")}
      </span>
    </span>
  );
}

interface CourseProps {
  course: CourseCatalogEntry;
  open: boolean;
  isCurrent: boolean;
  setOpen: (slug: string, open: boolean) => void;
  info: ListInfo;
}

function Course({ course, open, isCurrent, setOpen, info }: CourseProps) {
  const id = useId();
  const onFound = useCallback(() => setOpen(course.slug, true), [course.slug, setOpen]);
  const doneCount = info.doneCount(course.lessons.map((l) => l.id));
  const completed = course.lessonCount > 0 && doneCount >= course.lessonCount;
  const percent =
    course.lessonCount > 0 ? Math.round((doneCount / course.lessonCount) * 100) : 0;

  return (
    <section
      className={cn(
        "course lg-glass-card !border-0 scroll-mt-[76px] overflow-hidden rounded-[18px] transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
        isCurrent &&
          "ring-1 ring-[var(--blue)]/35 shadow-[0_0_0_0.5px_color-mix(in_srgb,var(--blue)_30%,transparent),0_14px_34px_-16px_color-mix(in_srgb,var(--blue)_28%,transparent)]",
      )}
      data-course={course.slug}
      aria-labelledby={`${id}t`}
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(course.slug, !open)}
          className="group flex w-full cursor-pointer items-start gap-3.5 px-4 py-4 text-left transition-colors duration-150 hover:bg-[var(--fill-soft)] motion-reduce:transition-none sm:gap-4 sm:px-5"
        >
          <CourseRing
            order={course.order}
            percent={percent}
            completed={completed}
            current={isCurrent}
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <b
                id={`${id}t`}
                data-course-content=""
                className="font-display text-[19px] font-semibold leading-[1.2] tracking-[-0.018em] text-[var(--ink)] transition-colors group-hover:text-[var(--blue)]"
              >
                {course.title}
              </b>
              <span className="inline-flex shrink-0 items-center gap-2">
                <em className="not-italic text-[13px] font-medium tabular-nums text-[var(--muted)]">
                  {LESSONS.count(doneCount, course.lessonCount)}
                </em>
                <ChevronDown
                  size={17}
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                    open && "rotate-180 text-[var(--ink)]",
                  )}
                />
              </span>
            </span>
            <span
              data-course-content=""
              className="mt-1 block text-[14px] leading-[1.45] text-[var(--muted)]"
            >
              {COURSE_QUESTIONS[course.slug]}
            </span>
            <span aria-hidden="true" className="lg-glass-progress-track mt-3 block h-1.5 w-full">
              <span
                className={cn(
                  "lg-glass-progress-fill block motion-reduce:transition-none",
                  completed && "!bg-fin-cash",
                )}
                style={{ width: `${percent}%` }}
              />
            </span>
          </span>
        </button>
      </h3>
      <Fold id={id} open={open} onFound={onFound}>
        <ul className="course-lessons lg-glass-divider flex flex-col gap-1 border-t !px-2.5 !pb-3.5 !pt-2 sm:!px-3.5">
          {course.lessons.map((l) => {
            const lab = PRACTICE_LABS.find((x) => x.after === l.id);
            return [
              <li key={l.id}>
                <LessonRow
                  id={l.id}
                  title={l.name}
                  line={plainTitle(l.title)}
                  href={lessonHref(l.id)}
                  info={info}
                />
              </li>,
              lab ? (
                <li key={lab.id} className="my-0.5">
                  <LessonRow
                    id={lab.id}
                    title={LAB_TITLES[lab.id]}
                    href={labHref(lab.id)}
                    tag={LESSONS.practice}
                    isLab
                    info={info}
                  />
                </li>
              ) : null,
            ];
          })}
        </ul>
      </Fold>
    </section>
  );
}

const nothingToWatch = () => () => undefined;
/** /learn?course=valuation opens that course, for links from other pages and old addresses. */
const askedFor = (): string | null =>
  courseBySlug(new URLSearchParams(window.location.search).get("course") ?? "")?.slug ?? null;

export const CourseList = memo(function CourseList({ info }: { info: ListInfo }) {
  const asked = useSyncExternalStore(nothingToWatch, askedFor, () => null);
  const current = COURSE_CATALOG.find((c) => c.lessons.some((l) => l.id === info.hereId));
  const start = asked ?? current?.slug ?? COURSE_CATALOG[0].slug;
  // Once someone has opened or folded a course, the list stays the way they left it.
  const [chosen, setChosen] = useState<Readonly<Record<string, boolean>> | null>(null);
  const setOpen = useCallback(
    (slug: string, open: boolean) => setChosen((c) => ({ ...(c ?? { [start]: true }), [slug]: open })),
    [start],
  );
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked) list.current?.querySelector(`[data-course="${asked}"]`)?.scrollIntoView({ block: "start" });
  }, [asked]);
  return (
    <div ref={list} className="flex flex-col gap-3.5">
      {COURSE_CATALOG.map((c, index) => {
        const prevGroup = index > 0 ? COURSE_CATALOG[index - 1]?.trackGroupId : null;
        const trackGroup = c.trackGroupId !== prevGroup ? trackGroupOf(c.trackGroupId) : null;
        return (
          <Fragment key={c.slug}>
            {trackGroup ? (
              <div className={cn("flex items-center gap-3 px-1", index === 0 ? "pt-0.5" : "pt-3")}>
                <span className="inline-flex shrink-0 items-center gap-2 text-[12px] font-semibold tracking-[-0.005em] text-[var(--muted)]">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: trackDotColor(trackGroup.id) }}
                    className={cn("size-2 rounded-full", TRACK_DOT[trackGroup.id])}
                  />
                  <span>{trackGroup.label}</span>
                </span>
                <span aria-hidden="true" className="lg-glass-divider h-px flex-1 border-t" />
              </div>
            ) : null}
            <Course
              course={c}
              open={chosen ? (chosen[c.slug] ?? false) : c.slug === start}
              isCurrent={current?.slug === c.slug}
              setOpen={setOpen}
              info={info}
            />
          </Fragment>
        );
      })}
    </div>
  );
});
