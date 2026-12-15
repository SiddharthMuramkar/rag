import { ArrowUpRight, Check, Lock, Play } from "lucide-react";
import type { CourseJourneySummary } from "@/lib/a2ui/schemas";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import { cn } from "./cn";
import { STARTER_PROMPTS } from "./prompts";

type Props = {
  onPick: (prompt: string) => void;
  course?: CourseModule | null;
  journey?: CourseJourneySummary | null;
  isUnitCompleted?: (unitId: string) => boolean;
  onPickUnit?: (courseSlug: string, unit: LessonUnit) => void;
};

function isUnitLocked(
  journey: CourseJourneySummary | null | undefined,
  unitId: string,
): boolean {
  if (!journey) return false;
  for (const course of journey.courses) {
    const match = course.lessons.find((entry) => entry.lesson_id === unitId);
    if (match) return !match.unlocked;
  }
  return false;
}

/**
 * Empty-thread gallery inside Open Q&A mode.
 * Leads with course lessons when a course is selected, plus popular finance questions to explore.
 */
export function StarterGallery({
  onPick,
  course,
  journey = null,
  isUnitCompleted,
  onPickUnit,
}: Props) {
  return (
    <section aria-labelledby="starter-heading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <p className="text-[12.5px] font-medium text-[var(--blue)]">
          {course ? "Guided Course" : "Ask Prof. Damodaran's Course"}
        </p>
        <h2
          id="starter-heading"
          className="font-display text-[26px] font-semibold leading-[1.1] tracking-[-0.028em] text-[var(--ink)]"
        >
          {course ? course.title : "What would you like to explore?"}
        </h2>
        <p className="max-w-xl text-[14px] leading-relaxed text-[var(--muted)]">
          {course
            ? course.tagline
            : "Every explanation draws directly from Prof. Damodaran's NYU Stern lectures and slides, with interactive visuals alongside."}
        </p>
      </div>

      {/* Course-specific lessons */}
      {course ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-medium text-[var(--muted)]">
              Lessons in this course ({course.units.length})
            </p>
            <span className="text-[12px] text-[var(--muted)]">{course.estimatedHours}</span>
          </div>
          <ol className="flex flex-col gap-2">
            {course.units.map((unit) => {
              const done = isUnitCompleted?.(unit.id) ?? false;
              const locked = isUnitLocked(journey, unit.id);
              return (
                <li key={unit.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onPickUnit ? onPickUnit(course.slug, unit) : onPick(unit.prompt)
                    }
                    className={cn(
                      "group flex w-full cursor-pointer items-start justify-between gap-3 rounded-[14px] border bg-[var(--raised)] p-3.5 text-left transition-[background-color,border-color,opacity] duration-150 hover:border-[var(--line-strong)] hover:bg-[var(--wash)]",
                      done ? "border-[var(--rule)]" : "border-[var(--line)]",
                      locked && "opacity-75 hover:opacity-100 dark:border-dashed dark:border-[var(--rule)] dark:opacity-90",
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-medium tabular-nums",
                          done
                            ? "bg-fin-cash-bg text-fin-cash-ink dark:border dark:border-fin-cash-border"
                            : "border border-[var(--line)] bg-[var(--pane)] text-[var(--ink)]",
                        )}
                      >
                        {done ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : locked ? (
                          <Lock className="h-3 w-3 text-[var(--faint)] dark:text-[var(--muted)]" aria-label="Locked" />
                        ) : (
                          String(unit.order).padStart(2, "0")
                        )}
                      </span>
                      <div className="min-w-0">
                        <span className="block font-display text-[15.5px] font-semibold leading-snug text-[var(--ink)]">
                          {unit.title}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--muted)]">
                          {unit.summary}
                        </span>
                      </div>
                    </div>
                    <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--blue)]">
                      {!locked ? (
                        <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      ) : null}
                      <span className="hidden @sm:inline">{unit.duration}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {/* Six popular starter questions */}
      <div className="flex flex-col gap-2.5">
        {course ? (
          <p className="text-[12.5px] font-medium text-[var(--muted)]">
            Popular questions across courses
          </p>
        ) : null}

        <ul className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
          {STARTER_PROMPTS.map((starter) => (
            <li key={starter.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onPick(starter.prompt)}
                className="group flex h-full w-full min-w-0 cursor-pointer flex-col justify-between gap-2 rounded-[14px] border border-[var(--rule)] bg-[var(--raised)] p-3.5 text-left transition-[background-color,border-color] duration-150 hover:border-[var(--line-strong)] hover:bg-[var(--wash)]"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--blue)]">
                    {starter.topic}
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--faint)] transition-colors group-hover:text-[var(--ink)]"
                    aria-hidden="true"
                  />
                </div>
                <span className="font-display text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                  {starter.title}
                </span>
                <span className="line-clamp-2 break-words text-[13px] leading-relaxed text-[var(--muted)]">
                  {starter.prompt}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
