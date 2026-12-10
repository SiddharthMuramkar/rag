"use client";

import Link from "next/link";
import { ArrowUpRight, Award, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/components/workspace/cn";
import { RAG_API_BASE } from "@/lib/a2ui/actions";
import { FacetsResponseSchema } from "@/lib/a2ui/schemas";
import {
  COURSE_MODULES,
  COURSE_TRACKS,
  getCoursesByTrack,
  getTotalUnitCount,
  type CourseModule,
  type TrackId,
} from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

/** The Lesson Flow link of a lesson: its course's studio page, opened on the lesson. */
export function lessonHref(courseSlug: string, lessonId: string): string {
  return `/learn/${courseSlug}?lesson=${encodeURIComponent(lessonId)}`;
}

/** Where "Start course" / "Continue course" leads: the first lesson not yet mastered, else the first. */
export function courseEntryHref(course: CourseModule, isMastered: (lessonId: string) => boolean): string {
  const lesson = course.units.find((unit) => !isMastered(unit.id)) ?? course.units[0];
  return lesson ? lessonHref(course.slug, lesson.id) : `/learn/${course.slug}`;
}

/**
 * Swiss Work-Order Board adaptation for Diversified's 3-track, 7-course curriculum.
 * Fetches live chunk counts per module from /api/rag/api/corpus/facets when online,
 * and falls back cleanly to static curriculum totals when offline.
 */
export function CurriculumBoard() {
  const [activeTrack, setActiveTrack] = useState<TrackId>("foundations");
  const [chunkCounts, setChunkCounts] = useState<Record<string, number>>({});
  const [totalLiveChunks, setTotalLiveChunks] = useState<number | null>(null);
  const { courseProgress, lessonState } = useCourseProgress();
  const isMastered = (lessonId: string) => lessonState(lessonId)?.mastered ?? false;

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${RAG_API_BASE}/corpus/facets`, {
          headers: { accept: "application/json" },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const parsed = FacetsResponseSchema.safeParse(await res.json());
        if (!parsed.success) return;
        const map: Record<string, number> = {};
        let sum = 0;
        for (const mod of parsed.data.modules) {
          map[mod.slug] = mod.total_chunks;
          sum += mod.total_chunks;
        }
        setChunkCounts(map);
        setTotalLiveChunks(sum);
      } catch {
        // Offline or backend stopped — static curriculum counts still show cleanly.
      }
    })();
    return () => controller.abort();
  }, []);

  const visibleCourses = getCoursesByTrack(activeTrack);
  const totalUnits = getTotalUnitCount();

  return (
    <section
      id="curriculum"
      aria-labelledby="curriculum-heading"
      className="scroll-mt-[96px] pt-[var(--section)]"
    >
      <div className="swiss-wrap">
        <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

        {/* Two-tone Swiss 12-col section head */}
        <div className="mt-10 grid grid-cols-1 gap-y-5 min-[1101px]:grid-cols-12 min-[1101px]:gap-x-5">
          <h2
            id="curriculum-heading"
            className="font-display text-[clamp(36px,5.2vw,60px)] font-semibold leading-[1.02] tracking-[-0.032em] min-[1101px]:col-span-8"
          >
            <span className="block text-[var(--faint)]">Seven finance courses.</span>
            <span className="block text-[var(--ink)]">One systematic path.</span>
          </h2>
          <p className="max-w-[560px] text-[18px] leading-[1.5] text-[var(--muted)] min-[1101px]:col-span-4 min-[1101px]:pt-2">
            Start from accounting and time value of money, or jump directly into MBA valuation.
            Every lesson flows concept by concept into a graded mastery test, and the tutor stays scoped
            to its exact syllabus.
          </p>
        </div>

        {/* Track tab bar + live corpus memo status */}
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 lg:mt-14">
          <div
            role="tablist"
            aria-label="Curriculum tracks"
            className="flex flex-wrap items-center gap-2"
          >
            {COURSE_TRACKS.map((track) => {
              const count = getCoursesByTrack(track.id).length;
              const selected = track.id === activeTrack;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTrack(track.id)}
                  className={cn(
                    "inline-flex h-[38px] items-center gap-2 rounded-[8px] border pl-4 pr-[15px] text-[14.5px] font-medium leading-none transition-colors duration-[140ms]",
                    selected
                      ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
                      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]",
                  )}
                >
                  <span>{track.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[12.5px] tabular-nums",
                      selected ? "text-[var(--on-fill-muted)]" : "text-[var(--muted)]",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="hidden font-mono text-[12.5px] text-[var(--muted)] min-[641px]:block">
            {COURSE_MODULES.length} courses · {totalUnits} lessons
            {totalLiveChunks !== null
              ? ` · ${totalLiveChunks.toLocaleString()} indexed chunks`
              : " · Grounded Damodaran corpus"}
          </p>
        </div>

        {/* Course Cards Grid (mobile horizontal scroll-snap strip per spec) */}
        <div
          key={activeTrack}
          role="tabpanel"
          aria-label={`${COURSE_TRACKS.find((t) => t.id === activeTrack)?.label ?? ""} courses`}
          className="no-scrollbar mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 min-[641px]:grid min-[641px]:grid-cols-2 min-[641px]:gap-5 min-[641px]:overflow-visible min-[641px]:pb-0 min-[1101px]:grid-cols-3 xl:grid-cols-4"
        >
          {visibleCourses.map((course, idx) => {
            const progress = courseProgress(course.slug);
            // A course teaches from one or more corpus modules (Corporate Finance and Valuation from four each).
            const counted = course.corpusModules.filter((module) => module in chunkCounts);
            const liveChunks =
              counted.length > 0 ? counted.reduce((sum, module) => sum + (chunkCounts[module] ?? 0), 0) : undefined;
            return (
              <article
                key={course.slug}
                style={{ animationDelay: `${idx * 35}ms` }}
                className="animate-order-filed group flex min-w-[285px] snap-start flex-col justify-between rounded-[8px] border border-[var(--line)] bg-[var(--paper)] transition-colors duration-[160ms] hover:border-[var(--ink)] min-[641px]:min-w-0"
              >
                <div>
                  {/* Mono Header */}
                  <div className="flex items-center justify-between px-[18px] pb-[14px] pt-[15px]">
                    <span className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--ink)]">
                      {course.code}
                    </span>
                    <span className="font-mono text-[12px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      {course.level}
                    </span>
                  </div>

                  {/* Title & Tagline */}
                  <div className="px-[18px]">
                    <h3 className="font-display text-[21px] font-semibold leading-[1.22] tracking-[-0.018em] text-[var(--ink)] max-[640px]:text-[19px]">
                      {course.title}
                    </h3>
                    <p className="mt-2.5 text-[14px] leading-[1.5] text-[var(--muted)]">
                      {course.tagline}
                    </p>
                  </div>

                  {/* Mono Work-Order Meta Rows */}
                  <dl className="mt-5 space-y-1.5 px-[18px] font-mono text-[12px] leading-[1.5]">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--muted)]">Syllabus</dt>
                      <dd className="tabular-nums text-[var(--ink)]">
                        {course.units.length} lessons · {course.estimatedHours}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--muted)]">Progress</dt>
                      <dd className="tabular-nums text-[var(--ink)]">
                        {progress.completed} / {progress.total} done
                      </dd>
                    </div>
                    {liveChunks !== undefined ? (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-[var(--muted)]">Corpus</dt>
                        <dd className="tabular-nums text-[var(--ink)]">
                          {liveChunks.toLocaleString()} chunks
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {/* Micro Progress Track */}
                  <div className="mt-3 px-[18px]">
                    <div className="h-[3px] w-full overflow-hidden rounded-[2px] bg-[var(--track)]">
                      <div
                        className="h-full rounded-[2px] bg-[var(--ink)] transition-[width] duration-200"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Hairline Divider + Outcome + Launch Link */}
                <div className="mt-5 border-t border-[var(--rule)] px-[18px] pb-[18px] pt-4">
                  <p className="flex items-start gap-2 text-[14px] leading-[1.45] text-[var(--ink-2)]">
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
                      strokeWidth={2.4}
                      aria-hidden="true"
                    />
                    <span>{course.outcome}</span>
                  </p>

                  <ol aria-label={`${course.title} lessons`} className="mt-4 flex flex-col gap-1">
                    {course.units.map((unit) => {
                      const mastered = isMastered(unit.id);
                      return (
                        <li key={unit.id}>
                          <Link
                            href={lessonHref(course.slug, unit.id)}
                            className="flex items-start gap-2 rounded-[6px] px-1.5 py-1 text-[13px] leading-snug text-[var(--ink-2)] transition-colors duration-[140ms] hover:bg-[var(--wash)] hover:text-[var(--ink)]"
                          >
                            <span className="mt-px w-4 shrink-0 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                              {unit.order}
                            </span>
                            <span className="min-w-0 flex-1">{unit.title}</span>
                            {mastered ? (
                              <Award
                                className="mt-px h-3.5 w-3.5 shrink-0 text-fin-cash-ink"
                                aria-label="Mastered"
                              />
                            ) : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ol>

                  <Link
                    href={courseEntryHref(course, isMastered)}
                    className="mt-4 inline-flex w-full items-center justify-between rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[13.5px] font-semibold text-[var(--ink)] transition-colors duration-[140ms] hover:border-[var(--ink)] hover:bg-[var(--wash)]"
                  >
                    <span>
                      {progress.completed > 0 ? "Continue course" : "Start course"}
                    </span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
