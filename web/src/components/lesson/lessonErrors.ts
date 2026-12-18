// Turn BFF errors into plain learner copy, and read the "lesson not open yet" detail.

import { isBffError } from "@/lib/bff";

export interface LockedInfo {
  reason: string | null;
  missing: readonly string[];
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/** Sign-in, offline and not-found errors keep the shared copy; anything else uses `fallback`. */
export function plainError(error: unknown, fallback: string): string {
  if (isBffError(error) && error.code !== "server" && error.code !== "bad_request") {
    return error.message;
  }
  return fallback;
}

export function lockedFrom(error: unknown): LockedInfo | null {
  if (!isBffError(error) || error.code !== "lesson_locked") return null;
  const detail = error.detail as { locked_reason?: unknown; missing_prerequisites?: unknown };
  const reason = typeof detail?.locked_reason === "string" ? detail.locked_reason : null;
  const missing = Array.isArray(detail?.missing_prerequisites)
    ? detail.missing_prerequisites.filter((item): item is string => typeof item === "string")
    : [];
  return { reason, missing };
}
