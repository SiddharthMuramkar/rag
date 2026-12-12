"use client";

import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

/** Bring server progress into the browser once the WorkOS session is available. */
export function CourseProgressSession() {
  const { user } = useDiversifiedAuth();
  useCourseProgress({ serverSync: Boolean(user) });
  return null;
}
