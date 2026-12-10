"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { RagWorkspace } from "@/components/workspace/RagWorkspace";
import type { StudioMode } from "@/lib/course/types";

/** The `?mode=` query value, when it names a studio mode. */
export function studioModeParam(value: string | null): StudioMode | null {
  return value === "course" || value === "qa" ? value : null;
}

export function LearnStudioClient({ fixedModule }: { fixedModule?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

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
        const query = mode === "qa" && slug ? "?mode=qa" : "";
        router.push(slug ? `/learn/${slug}${query}` : "/learn");
      }}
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
