// What counts as having been here before the course was rewritten.

import type { LegacyHistory, LegacyLesson } from "@/generated/api";

/** The old records also name lessons someone could see and never opened. */
export const opened = (l: LegacyLesson): boolean => l.started || l.attempts > 0;

export const wasHereBefore = (h: LegacyHistory): boolean => h.attempts.length > 0 || h.lessons.some(opened);
