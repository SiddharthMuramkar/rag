import type { Metadata } from "next";
import { Suspense } from "react";
import { LearnStudioClient } from "./LearnStudioClient";
import { StudioLoadingSkeleton } from "./StudioLoadingSkeleton";

// The bare /learn is the 7-class journey map; with a course, lesson, prompt or mode it is the Lesson Studio.
export const metadata: Metadata = {
  title: "Your Course Journey — Diversified",
  description:
    "Seven finance classes and 45 lessons taken in order, each with a grounded AI tutor, live interactive widgets and a mastery test.",
};

export default function LearnPage() {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnStudioClient />
    </Suspense>
  );
}
