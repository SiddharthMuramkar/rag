"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { CourseJourneyList, journeyCourseRows, lessonHref } from "@/components/studio/CourseJourneyList";
import { UnlockAllToggle } from "@/components/studio/UnlockAllToggle";
import { RAG_API_BASE } from "@/lib/a2ui/actions";
import { FacetsResponseSchema } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount, type CourseModule } from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

// The Lesson Flow link of a lesson (`/learn/{courseSlug}?lesson={lessonId}`) is the journey list's, kept here for
// the code that imports it from the board.
export { lessonHref };

/**
 * Where a course is entered: its first lesson not yet mastered, else its first. The board lists every lesson and
 * no longer has a per-course button, so nothing here calls it; it stays for the code that imports it.
 */
export function courseEntryHref(course: CourseModule, isMastered: (lessonId: string) => boolean): string {
  const lesson = course.units.find((unit) => !isMastered(unit.id)) ?? course.units[0];
  return lesson ? lessonHref(course.slug, lesson.id) : `/learn/${course.slug}`;
}

/**
 * The landing page's curriculum section: the same 7-class journey as /learn (v2 SPEC 9.1), numbered 01 to 07,
 * with the learner's progress and what is open, from the server's journey. The page is also read with no backend
 * running: then the list is the static curriculum, every lesson a link and nothing said to be locked. The live
 * chunk total comes from /api/rag/api/corpus/facets when it answers.
 */
export function CurriculumBoard() {
  const headingId = useId();
  const auth = useDiversifiedAuth();
  // When WorkOS auth is enforced, wait until a learner is signed in before hitting protected /api/rag endpoints
  // so signed-out landing visitors never trigger noisy 401 console errors. Offline/test mode (enabled === false)
  // keeps syncing directly.
  const canSyncWithServer = !auth.enabled || (!auth.loading && auth.user !== null);

  const [totalLiveChunks, setTotalLiveChunks] = useState<number | null>(null);
  const { journey, journeyStatus, lessonState, unlockAllMode, setUnlockAllMode } = useCourseProgress({
    serverSync: canSyncWithServer,
  });

  useEffect(() => {
    if (!canSyncWithServer) return;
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
        setTotalLiveChunks(parsed.data.modules.reduce((sum, mod) => sum + mod.total_chunks, 0));
      } catch {
        // Offline or backend stopped — static curriculum counts still show cleanly.
      }
    })();
    return () => controller.abort();
  }, [canSyncWithServer]);

  const visibleLiveChunks = canSyncWithServer ? totalLiveChunks : null;
  const totalCourses = journey?.total_courses ?? COURSE_MODULES.length;
  const totalLessons = journey?.total_lessons ?? getTotalUnitCount();
  const firstCourse = COURSE_MODULES[0];

  return (
    <section
      id="curriculum"
      aria-labelledby={headingId}
      className="scroll-mt-[96px] pt-[var(--section)]"
    >
      <div className="swiss-wrap">
        <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

        {/* Two-tone Swiss 12-col section head */}
        <div className="mt-10 grid grid-cols-1 gap-y-5 min-[1101px]:grid-cols-12 min-[1101px]:gap-x-5">
          <h2
            id={headingId}
            className="font-display text-[clamp(36px,5.2vw,60px)] font-semibold leading-[1.02] tracking-[-0.032em] min-[1101px]:col-span-8"
          >
            <span className="block text-[var(--faint)]">
              {totalCourses} classes, {totalLessons} lessons.
            </span>
            <span className="block text-[var(--ink)]">One path, in order.</span>
          </h2>
          <p className="max-w-[560px] text-[18px] leading-[1.5] text-[var(--muted)] min-[1101px]:col-span-4 min-[1101px]:pt-2">
            Start with Class 1{firstCourse ? `, ${firstCourse.title},` : ""} and take each lesson in turn. Every
            lesson goes concept by concept into a graded Mastery Test: passing it opens the next lesson, and
            finishing a class opens the next class.
          </p>
        </div>

        {/* Journey link, live corpus memo, and the Unlock All switch once the server has said what is open */}
        <div className="mt-12 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 lg:mt-14">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/learn" className={swissButtonClass("quiet-sm")}>
              Open the journey map
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <p className="hidden font-mono text-[12.5px] text-[var(--muted)] min-[641px]:block">
              {totalCourses} classes · {totalLessons} lessons
              {visibleLiveChunks !== null
                ? ` · ${visibleLiveChunks.toLocaleString()} indexed chunks`
                : " · Grounded Damodaran corpus"}
            </p>
          </div>
          {/* Without a journey nothing is shown as locked, so there is nothing to unlock. */}
          {journey ? <UnlockAllToggle checked={unlockAllMode} onChange={setUnlockAllMode} /> : null}
        </div>

        <CourseJourneyList
          courses={journeyCourseRows(journey, lessonState)}
          recommendedLessonId={journey?.recommended_lesson_id ?? null}
          unknownLessons="link"
          busy={journeyStatus === "loading"}
          headingLevel={3}
          className="mt-6 min-[1101px]:grid min-[1101px]:grid-cols-2 min-[1101px]:items-start min-[1101px]:gap-4"
        />
      </div>
    </section>
  );
}
