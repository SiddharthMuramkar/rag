import type { Metadata } from "next";
import { Suspense } from "react";
import { JourneyLoadingSkeleton } from "./JourneyLoadingSkeleton";
import { LearnStudioClient } from "./LearnStudioClient";

// The bare /learn is the 7-class journey map; with a course, lesson, prompt or mode it is the Lesson Studio.
export const metadata: Metadata = {
  title: "Your Course Journey — Diversified",
  description:
    "Seven NYU Stern finance courses and 45 interactive lessons taught visually by your personal tutor, each ending with a mastery check.",
};

export default function LearnPage() {
  return (
    <Suspense fallback={<JourneyLoadingSkeleton />}>
      <LearnStudioClient />
    </Suspense>
  );
}
