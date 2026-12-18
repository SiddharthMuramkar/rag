import { COURSE_OUTLINE, COURSE_TOTALS, type CourseOutlineTrack } from "@/generated/courseOutline";
import { CLASS_BLURBS, COURSE } from "@/copy/landing";
import { AbbrevText } from "./AbbrevText";
import { CARD_CLASS, LandingSection } from "./Section";

function classBlurb(track: CourseOutlineTrack): string {
  const blurb = CLASS_BLURBS[track.id];
  if (!blurb) throw new Error(`Missing landing description for class ${track.id}`);
  return blurb;
}

function ClassCard({ track, position }: { track: CourseOutlineTrack; position: number }) {
  return (
    <li className={CARD_CLASS} data-testid="course-class">
      <div className="flex items-baseline gap-3">
        <span
          aria-hidden="true"
          className="font-display text-[15px] font-semibold tabular-nums text-[var(--muted)]"
        >
          {position}
        </span>
        <h3
          data-course-content
          className="font-display text-[20px] font-semibold leading-[1.25] text-[var(--ink)]"
        >
          <AbbrevText text={track.title} />
        </h3>
      </div>
      <p className="mt-2 text-[15.5px] leading-[1.6] text-[var(--ink-2)]">{classBlurb(track)}</p>
      <p className="mt-3 text-[14px] font-medium text-[var(--muted)]" data-testid="course-class-counts">
        {COURSE.counts(track.lessonCount, track.testCount)}
      </p>
      <details className="group mt-3">
        <summary className="inline-flex min-h-[32px] cursor-pointer items-center py-1 text-[14.5px] font-medium text-[var(--ink)] underline-offset-4 hover:underline">
          {COURSE.showLessons}
        </summary>
        <ol
          data-course-content
          className="mt-3 list-decimal space-y-1.5 pl-6 text-[15px] leading-[1.5] text-[var(--ink-2)]"
        >
          {track.lessons.map((lesson) => (
            <li key={lesson.id}>
              <AbbrevText text={lesson.title} />
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

export function CourseSection() {
  return (
    <LandingSection
      id="course"
      heading={COURSE.heading}
      intro={COURSE.intro(COURSE_TOTALS.tracks, COURSE_TOTALS.lessons)}
    >
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {COURSE_OUTLINE.map((track, index) => (
          <ClassCard key={track.id} track={track} position={index + 1} />
        ))}
      </ol>
    </LandingSection>
  );
}
