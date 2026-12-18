// Quiet placeholder while the lessons load. Renders the same markup on the
// server and in the browser, so it is safe to hydrate.

import { LESSONS_PAGE } from "@/copy/lessons";

const BLOCK = "animate-pulse rounded-2xl bg-[var(--fill-soft)] motion-reduce:animate-none";

export function LessonsSkeleton() {
  return (
    <div data-testid="lessons-loading" role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">{LESSONS_PAGE.loading}</span>
      <div aria-hidden="true" className={`${BLOCK} h-[188px] rounded-3xl`} />
      {[0, 1, 2, 3].map((index) => (
        <div key={index} aria-hidden="true" className={`${BLOCK} h-[92px]`} />
      ))}
    </div>
  );
}
