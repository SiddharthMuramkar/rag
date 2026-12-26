// "Worth a quick refresh": ideas due for another look, linking directly to `?step=1`.
// Never shows dates, day counts, countdowns, or raw identifiers.
// Rendered inside a `.lg-glass-card` panel by ProgressDashboard.

import { LessonLink } from "@/components/lessons/LessonLink";
import { classLabel, PROGRESS_COPY } from "@/copy/glass/progress";
import { cn } from "@/lib/cn";
import { stepHref } from "@/lib/links";
import type { RefreshRow } from "./progressModel";

export type RefreshListRow = Omit<RefreshRow, "lessonTitle" | "href"> & {
  lessonTitle?: string | null;
  href?: string | null;
};

export interface RefreshListProps {
  rows: readonly RefreshListRow[];
  className?: string;
}

export function RefreshList({ rows, className }: RefreshListProps) {
  return (
    <section
      aria-labelledby="progress-refresh"
      data-testid="progress-refresh"
      className={cn("space-y-4", className)}
    >
      <div className="space-y-1">
        <h2
          id="progress-refresh"
          className="font-display text-[22px] font-semibold text-[var(--ink)]"
        >
          {PROGRESS_COPY.refreshHeading}
        </h2>
        <p className="text-[16px] text-[var(--ink-2)]">
          {rows.length > 0 ? PROGRESS_COPY.refreshIntro : PROGRESS_COPY.refreshEmpty}
        </p>
      </div>
      {rows.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => {
            const href = row.href ?? (row.lessonId ? stepHref(row.lessonId, 1) : null);
            const showLessonTitle = Boolean(row.lessonTitle && row.lessonTitle !== row.name);
            return (
              <li
                key={row.key}
                className="lg-glass-tile flex flex-col justify-between gap-3 rounded-[14px] p-4"
              >
                <div className="space-y-1">
                  <p className="text-[14px] text-[var(--ink-2)]">
                    {classLabel(row.classNumber)}
                    {showLessonTitle ? (
                      <>
                        {" · "}
                        <span data-course-content="">{row.lessonTitle}</span>
                      </>
                    ) : null}
                  </p>
                  <p
                    data-course-content=""
                    className="text-[17px] font-semibold leading-snug text-[var(--ink)]"
                  >
                    {row.name}
                  </p>
                </div>
                {href ? (
                  <LessonLink
                    href={href}
                    className="self-start text-[15.5px] font-medium text-[var(--blue)] underline-offset-4 hover:underline"
                  >
                    {PROGRESS_COPY.revisit}
                  </LessonLink>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
