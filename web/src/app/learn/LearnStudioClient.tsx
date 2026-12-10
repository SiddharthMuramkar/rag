"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CourseJourneyView } from "@/components/studio/CourseJourneyView";
import { RagWorkspace } from "@/components/workspace/RagWorkspace";
import { JOURNEY_HREF, OPEN_QA_HREF } from "@/lib/course/routes";
import type { StudioMode } from "@/lib/course/types";

/** The `?mode=` query value, when it names a studio mode. */
export function studioModeParam(value: string | null): StudioMode | null {
  return value === "course" || value === "qa" ? value : null;
}

/**
 * Whether `/learn` shows the 7-class journey map (v2 SPEC 9.1): the bare page, with no course, lesson, prompt or
 * mode asked for. Anything else opens the studio.
 */
export function showsJourney(fixedModule: string | undefined, params: { get(name: string): string | null }): boolean {
  if (fixedModule) return false;
  return ["module", "lesson", "prompt", "mode"].every((name) => !params.get(name));
}

/**
 * This page's own query. Next keeps a page the learner left mounted but hidden (cacheComponents), and its
 * navigation hooks then report the address of the page in view. Read live, the journey map left behind would
 * turn into a second, hidden studio as soon as a lesson's URL carried `?lesson=`. So the query is followed only
 * while the address is the path this page was opened at, and kept as it was while another page is in view.
 */
function useOwnSearchParams(): URLSearchParams {
  const pathname = usePathname();
  const liveQuery = useSearchParams().toString();
  const [own, setOwn] = useState({ pathname, query: liveQuery });
  if (pathname === own.pathname && liveQuery !== own.query) setOwn({ pathname, query: liveQuery });
  return useMemo(() => new URLSearchParams(own.query), [own.query]);
}

export function LearnStudioClient({ fixedModule }: { fixedModule?: string }) {
  const router = useRouter();
  const searchParams = useOwnSearchParams();

  if (showsJourney(fixedModule, searchParams)) return <CourseJourneyView />;

  const initialModule = fixedModule ?? searchParams.get("module");
  const initialPrompt = searchParams.get("prompt");
  const initialLessonId = searchParams.get("lesson");
  const initialMode = studioModeParam(searchParams.get("mode"));

  return (
    <RagWorkspace
      initialModule={initialModule}
      initialPrompt={initialPrompt}
      initialLessonId={initialLessonId}
      initialMode={initialMode}
      onNavigateCourse={(slug, mode) => {
        // Open Q&A stays Open Q&A on the other course's page; a course page opens in Lesson Flow by default.
        // Without a course, Open Q&A is the all-courses studio: the bare /learn is the journey map.
        const query = mode === "qa" ? "?mode=qa" : "";
        router.push(slug ? `/learn/${slug}${query}` : OPEN_QA_HREF);
      }}
      onOpenJourney={() => router.push(JOURNEY_HREF)}
      onLessonChange={(courseSlug, lessonId) => {
        const query = `?lesson=${encodeURIComponent(lessonId)}`;
        if (fixedModule && fixedModule !== courseSlug) {
          // Another course's page: navigate there, and that page opens the lesson.
          router.push(`/learn/${courseSlug}${query}`);
          return true;
        }
        // The same page: keep the lesson in the URL (reload and share) without a navigation.
        window.history.replaceState(null, "", `${window.location.pathname}${query}`);
        return false;
      }}
    />
  );
}
