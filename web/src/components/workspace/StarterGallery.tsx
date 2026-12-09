import { ArrowUpRight, Check, Play } from "lucide-react";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import { cn } from "./cn";
import { STARTER_PROMPTS } from "./prompts";

type Props = {
  onPick: (prompt: string) => void;
  course?: CourseModule | null;
  isUnitCompleted?: (unitId: string) => boolean;
  onPickUnit?: (courseSlug: string, unit: LessonUnit) => void;
};

/**
 * Empty-thread gallery inside the Left Pane.
 * When studying a specific course, leads with its sequential syllabus units;
 * always keeps the six grounded starter prompts one click away.
 */
export function StarterGallery({ onPick, course, isUnitCompleted, onPickUnit }: Props) {
  return (
    <section aria-labelledby="starter-heading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--blue)]">
          {course ? `${course.code} · Guided Course` : "Diversified Tutor"}
        </p>
        <h2
          id="starter-heading"
          className="font-display text-[28px] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
        >
          {course ? course.title : "Where should we start?"}
        </h2>
        <p className="max-w-xl text-[14px] leading-relaxed text-[var(--muted)]">
          {course
            ? course.tagline
            : "Every explanation is grounded strictly in Damodaran's course slides and lectures. Interactive widgets and citations render live in the right pane."}
        </p>
      </div>

      {/* Course-specific sequential lesson units */}
      {course ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
              Sequential Lesson Units ({course.units.length})
            </p>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              {course.estimatedHours}
            </span>
          </div>
          <ol className="flex flex-col gap-2">
            {course.units.map((unit) => {
              const done = isUnitCompleted?.(unit.id) ?? false;
              return (
                <li key={unit.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onPickUnit ? onPickUnit(course.slug, unit) : onPick(unit.prompt)
                    }
                    className={cn(
                      "group flex w-full items-start justify-between gap-3 rounded-[8px] border bg-[var(--paper)] p-3.5 text-left transition-colors duration-[140ms] hover:border-[var(--ink)] hover:bg-[var(--wash)]",
                      done ? "border-[var(--rule)]" : "border-[var(--line)]",
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] font-mono text-[11px] font-medium",
                          done
                            ? "bg-[var(--positive)]/15 text-[var(--positive)]"
                            : "border border-[var(--line)] bg-[var(--wash)] text-[var(--ink)]",
                        )}
                      >
                        {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : `0${unit.order}`}
                      </span>
                      <div className="min-w-0">
                        <span className="block font-display text-[16px] font-semibold leading-snug text-[var(--ink)]">
                          {unit.title}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--muted)]">
                          {unit.summary}
                        </span>
                      </div>
                    </div>
                    <span className="mt-1 inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[var(--blue)]">
                      <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      <span className="hidden @sm:inline">{unit.duration}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {/* Six grounded starter prompts */}
      <div className="flex flex-col gap-2.5">
        {course ? (
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
            Quick Cross-Course Prompts
          </p>
        ) : null}

        <ul className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
          {STARTER_PROMPTS.map((starter) => (
            <li key={starter.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onPick(starter.prompt)}
                className="group flex h-full w-full min-w-0 flex-col justify-between gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] p-3.5 text-left transition-colors duration-[140ms] hover:border-[var(--ink)] hover:bg-[var(--wash)]"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--blue)]">
                    {starter.topic}
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--faint)] transition-colors group-hover:text-[var(--ink)]"
                    aria-hidden="true"
                  />
                </div>
                <span className="font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                  {starter.title}
                </span>
                <span className="break-words text-[13px] leading-relaxed text-[var(--muted)]">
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
