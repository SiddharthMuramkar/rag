// "Worth a quick refresh": ideas due for another look. Names and a link back
// to the lesson only. Never a date, a day count or a countdown.

import Link from "next/link";
import { classLabel, PROGRESS_COPY } from "@/copy/progress";
import { lessonHref } from "@/components/assessment/reviewLinks";
import type { RefreshRow } from "./progressModel";

export function RefreshList({ rows }: { rows: readonly RefreshRow[] }) {
  return (
    <section aria-labelledby="progress-refresh" data-testid="progress-refresh" className="space-y-4">
      <div className="space-y-1">
        <h2 id="progress-refresh" className="font-display text-[22px] font-semibold text-[var(--ink)]">
          {PROGRESS_COPY.refreshHeading}
        </h2>
        <p className="text-[16px] text-[var(--ink-2)]">
          {rows.length > 0 ? PROGRESS_COPY.refreshIntro : PROGRESS_COPY.refreshEmpty}
        </p>
      </div>
      {rows.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4"
            >
              <div className="space-y-0.5">
                <p className="text-[14px] text-[var(--ink-2)]">{classLabel(row.classNumber)}</p>
                <p data-course-content="" className="text-[17px] font-semibold text-[var(--ink)]">
                  {row.name}
                </p>
              </div>
              {row.lessonId ? (
                <Link
                  href={lessonHref(row.lessonId)}
                  className="self-start text-[16px] font-medium text-[var(--blue)] underline-offset-4 hover:underline"
                >
                  {PROGRESS_COPY.revisit}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
