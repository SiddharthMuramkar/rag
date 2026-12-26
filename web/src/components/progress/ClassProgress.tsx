// "Your courses": one Liquid Glass progress row per course ("Course 1 · Accounting",
// "4 of 12 lessons done") with a recessed glass progress bar and link to /learn?course=<slug>.
// Rendered inside a `.lg-glass-card` panel by ProgressDashboard.

import { useId } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classLabel, lessonsDone, PROGRESS_COPY } from "@/copy/glass/progress";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  JOURNEY_HREF,
  courseByTrackId,
  courseJourneyHref,
} from "@/lib/curriculum/courseCatalog";
import type { ClassBar as AdapterClassBar } from "@/lib/glassAdapters";

export interface ClassProgressBar extends AdapterClassBar {
  slug?: string;
  href?: string;
}

export interface ClassProgressProps {
  bars: readonly ClassProgressBar[];
  className?: string;
}

function resolveCourseHref(bar: ClassProgressBar): string {
  if (bar.href) return bar.href;
  const slug =
    bar.slug ??
    courseByTrackId(bar.key)?.slug ??
    COURSE_CATALOG.find((course) => course.courseNumber === bar.number)?.slug;
  return slug ? courseJourneyHref(slug) : JOURNEY_HREF;
}

function ClassRow({ bar }: { bar: ClassProgressBar }) {
  const titleId = useId();
  const doneText = lessonsDone(bar.done, bar.total);
  const percent = Math.max(0, Math.min(100, Math.round(bar.percent)));
  const href = resolveCourseHref(bar);

  return (
    <li className="py-1.5 first:pt-0 last:pb-0">
      <div className="relative -mx-2.5 space-y-1 rounded-[12px] px-2.5 py-1 transition-colors hover:bg-[var(--glass-tile-hover)]">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-4 sm:gap-y-1">
          <Link
            id={titleId}
            href={href}
            className="group -my-1.5 inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-sm py-2 text-[15px] font-semibold text-[var(--ink)] transition-colors hover:text-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] after:absolute after:inset-0 after:rounded-[12px] sm:self-auto"
          >
            <span>{`${classLabel(bar.number)} · `}</span>
            <span data-course-content="">{bar.title}</span>
            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--blue)] motion-reduce:transition-none"
            />
          </Link>
          <p className="text-[13.5px] tabular-nums text-[var(--ink-2)]">{doneText}</p>
        </div>
        <div
          role="progressbar"
          aria-labelledby={titleId}
          aria-valuemin={0}
          aria-valuemax={bar.total}
          aria-valuenow={bar.done}
          aria-valuetext={doneText}
          className="lg-glass-progress-track h-2 w-full"
        >
          <div
            className="lg-glass-progress-fill motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </li>
  );
}

export function ClassProgress({ bars, className }: ClassProgressProps) {
  return (
    <section
      aria-labelledby="progress-classes"
      data-testid="progress-classes"
      className={cn("space-y-2.5", className)}
    >
      <h2
        id="progress-classes"
        className="font-display text-[17px] font-semibold text-[var(--ink)]"
      >
        {PROGRESS_COPY.classesHeading}
      </h2>
      {bars.length > 0 ? (
        <ul className="divide-y divide-[var(--glass-divider-color)]">
          {bars.map((bar) => (
            <ClassRow key={bar.key} bar={bar} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
