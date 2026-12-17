"use client";

import { useEffect } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { watchCourseProgressSignOut } from "@/lib/curriculum/progressSignOut";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

/** Bring server progress into the browser once the WorkOS session is available. */
export function CourseProgressSession() {
  const { user } = useDiversifiedAuth();
  useCourseProgress({ serverSync: Boolean(user) });
  const userId = user?.id;
  useEffect(() => {
    if (userId) return watchCourseProgressSignOut(userId);
  }, [userId]);
  return null;
}
