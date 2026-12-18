import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CLASS_BLURBS, COURSE, LESSONS_HREF, OUTCOMES } from "@/copy/landing";
import { COURSE_OUTLINE, COURSE_TOTALS, type CourseOutlineTrack } from "@/generated/courseOutline";
import { cn } from "@/lib/cn";
import { AbbrevText } from "./AbbrevText";
import { CARD_CLASS, LandingSection } from "./Section";

function classBlurb(track: CourseOutlineTrack): string {
  const blurb = CLASS_BLURBS[track.id];
  if (!blurb) throw new Error(`Missing landing description for class ${track.id}`);
  return blurb;
}

function classOutcome(track: CourseOutlineTrack): string {
  const outcome = OUTCOMES[track.id];
  if (!outcome) throw new Error(`Missing outcome for class ${track.id}`);
  return outcome;
}

function ClassCard({
  track,
  position,
  wide,
}: {
  track: CourseOutlineTrack;
  position: number;
  wide: boolean;
}) {
  const stepNumber = String(position).padStart(2, "0");
  return (
    <li
      data-testid="course-class"
      className={cn(
        CARD_CLASS,
        "flex flex-col justify-between gap-4",
        wide && "md:col-span-2",
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="public-num font-mono text-[13px] font-semibold text-[var(--muted)]"
            >
              {stepNumber}
            </span>
            {position === 1 ? (
              <span className="inline-flex items-center rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-0.5 text-[12px] font-medium leading-[1.3] text-[var(--fin-cash-ink)]">
                {COURSE.startHere}
              </span>
            ) : null}
          </div>
          <p
            data-testid="course-class-counts"
            className="public-num font-mono text-[12.5px] font-medium text-[var(--muted)]"
          >
            {COURSE.counts(track.lessonCount, track.testCount)}
          </p>
        </div>

        <h3
          data-course-content=""
          className="mt-3 font-display text-[20px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--ink)]"
        >
          <AbbrevText text={track.title} />
        </h3>

        <p
          className={cn(
            "mt-2 text-[15.5px] leading-[1.6] text-[var(--ink-2)]",
            wide && "max-w-[66ch]",
          )}
        >
          {classBlurb(track)}
        </p>

        <p
          className={cn(
            "mt-2.5 text-[14.5px] leading-[1.55] text-[var(--muted)]",
            wide && "max-w-[66ch]",
          )}
        >
          {classOutcome(track)}
        </p>
      </div>

      <div className="border-t border-[var(--rule)] pt-2">
        <Link
          href={`${LESSONS_HREF}#class-${position}`}
          className="group inline-flex min-h-[44px] w-fit max-w-full items-center gap-1.5 rounded-md text-[14.5px] font-medium text-[var(--ink)] underline-offset-4 transition-colors hover:text-[var(--blue)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        >
          <span>{COURSE.viewClass(track.lessonCount)}</span>
          <ArrowRight
            className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </Link>
      </div>
    </li>
  );
}

export function CourseSection() {
  const exploreLabel = COURSE.exploreAll(COURSE_TOTALS.lessons);

  return (
    <LandingSection
      id="course"
      divider
      heading={COURSE.heading}
      intro={COURSE.intro(COURSE_TOTALS.tracks, COURSE_TOTALS.lessons)}
      headerAction={
        <Link
          href={LESSONS_HREF}
          className="lg-btn-glass group inline-flex min-h-[44px] h-[44px] w-fit max-w-full items-center justify-center gap-2 px-5 text-[15px] font-medium text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] max-[420px]:h-auto max-[420px]:whitespace-normal max-[420px]:py-2.5 max-[420px]:text-center"
        >
          <span>{exploreLabel}</span>
          <ArrowRight
            className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </Link>
      }
    >
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {COURSE_OUTLINE.map((track, index) => (
          <ClassCard
            key={track.id}
            track={track}
            position={index + 1}
            wide={index === COURSE_OUTLINE.length - 1 && COURSE_OUTLINE.length % 2 === 1}
          />
        ))}
      </ol>
    </LandingSection>
  );
}
