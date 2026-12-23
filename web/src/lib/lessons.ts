// The authored lessons, shipped inside the web build. One small file per lesson, loaded only when needed.

import type { StepLesson } from "@/generated/lesson-steps";
import { LESSON_SLUGS } from "@/generated/lessons";
import { lessonSlug } from "./links";

export { LESSON_SLUGS };

/** Load one lesson, or null when it has not been written yet. */
export async function loadLesson(slugOrId: string): Promise<StepLesson | null> {
  const slug = lessonSlug(slugOrId);
  if (!LESSON_SLUGS.includes(slug)) return null;
  const file = (await import(`@/generated/lessons/${slug}.json`)) as { default: unknown };
  return file.default as StepLesson;
}

export interface StepOutline { title: string; goal: string }

/** The three step titles and goals of every lesson, by slug. One small file, loaded only by pages that list lessons. */
export async function loadOutline(): Promise<Readonly<Record<string, readonly StepOutline[]>>> {
  const raw = (await import("@/generated/lesson-outline.json")).default as unknown as Record<string, Array<[string, string]>>;
  return Object.fromEntries(Object.entries(raw).map(([slug, steps]) => [slug, steps.map(([title, goal]) => ({ title, goal }))]));
}
