"use client";

// Delegating entry point for /learn: renders the restored Liquid Glass CourseJourneyView.

import { CourseJourneyView } from "@/components/studio/CourseJourneyView";

export { CourseJourneyView };

export function LessonsPage() {
  return <CourseJourneyView />;
}
