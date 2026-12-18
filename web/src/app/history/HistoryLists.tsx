// Presentational lists for /history. Titles are course text (data-course-content).

import {
  bestScore,
  HISTORY_COPY,
  lastScore,
  scoreOf,
  triesLabel,
} from "@/copy/progress";
import type { History } from "./HistoryView";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const percentFormat = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 });

const SECTION_CLASS = "rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-7";
const HEADING_CLASS = "font-display text-[22px] font-semibold text-[var(--ink)]";
const ROW_CLASS = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3";
const META_CLASS = "flex flex-wrap gap-x-3 text-[15px] text-[var(--ink-2)]";
const PAGER_CLASS = "lg-btn-glass h-11 px-5 text-[16px] font-medium";

type Lesson = History["lessons"][number];
type Attempt = History["attempts"][number];

function lessonStatus(lesson: Lesson): string {
  if (lesson.mastered) return HISTORY_COPY.mastered;
  if (lesson.finished) return HISTORY_COPY.finished;
  if (lesson.started) return HISTORY_COPY.started;
  return HISTORY_COPY.notStarted;
}

export function HistoryLessons({ lessons }: { lessons: readonly Lesson[] }) {
  return (
    <section aria-labelledby="history-lessons" className={SECTION_CLASS}>
      <h2 id="history-lessons" className={HEADING_CLASS}>
        {HISTORY_COPY.lessonsHeading}
      </h2>
      {lessons.length === 0 ? (
        <p className="mt-2 text-[16px] text-[var(--ink-2)]">{HISTORY_COPY.empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--rule)]">
          {lessons.map((lesson) => (
            <li key={lesson.lesson_id} className={ROW_CLASS}>
              <div>
                <p data-course-content="" className="text-[17px] font-medium text-[var(--ink)]">
                  {lesson.title}
                </p>
                <p className="text-[15px] text-[var(--ink-2)]">{lessonStatus(lesson)}</p>
              </div>
              <div className={META_CLASS}>
                <span>{triesLabel(lesson.attempts)}</span>
                {lesson.attempts > 0 ? <span>{bestScore(percentFormat.format(lesson.best_score))}</span> : null}
                {lesson.last_score !== null ? <span>{lastScore(percentFormat.format(lesson.last_score))}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HistoryAttempts({
  attempts,
  firstPage,
  onNewer,
  onOlder,
}: {
  attempts: readonly Attempt[];
  firstPage: boolean;
  onNewer: (() => void) | null;
  onOlder: (() => void) | null;
}) {
  return (
    <section aria-labelledby="history-attempts" className={SECTION_CLASS}>
      <h2 id="history-attempts" className={HEADING_CLASS}>
        {HISTORY_COPY.attemptsHeading}
      </h2>
      {attempts.length === 0 ? (
        <p className="mt-2 text-[16px] text-[var(--ink-2)]">
          {firstPage ? HISTORY_COPY.empty : HISTORY_COPY.emptyPage}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--rule)]">
          {attempts.map((attempt) => {
            const score = attempt.score === null ? null : scoreOf(attempt.score, attempt.max_score);
            return (
              <li key={attempt.assessment_id} className={ROW_CLASS}>
                <div>
                  <p data-course-content="" className="text-[17px] font-medium text-[var(--ink)]">
                    {attempt.title}
                  </p>
                  <time dateTime={attempt.submitted_at} className="text-[15px] text-[var(--ink-2)]">
                    {dateFormat.format(new Date(attempt.submitted_at))}
                  </time>
                </div>
                <div className={META_CLASS}>
                  {score ? <span>{score}</span> : null}
                  {attempt.passed !== null ? (
                    <span>{attempt.passed ? HISTORY_COPY.passed : HISTORY_COPY.needsReview}</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {onNewer || onOlder ? (
        <nav aria-label={HISTORY_COPY.pagesLabel} className="mt-4 flex gap-2">
          {onNewer ? (
            <button type="button" className={PAGER_CLASS} onClick={onNewer}>
              {HISTORY_COPY.newer}
            </button>
          ) : null}
          {onOlder ? (
            <button type="button" className={PAGER_CLASS} onClick={onOlder}>
              {HISTORY_COPY.older}
            </button>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
