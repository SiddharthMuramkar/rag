import type { Metadata } from "next";
import { Suspense } from "react";
import { LearnStudioClient } from "./LearnStudioClient";
import { StudioLoadingSkeleton } from "./StudioLoadingSkeleton";

// The bare /learn is the 7-class journey map; with a course, lesson, prompt or mode it is the Lesson Studio.
export const metadata: Metadata = {
  title: "Your Course Journey — Diversified",
  description:
    "Seven NYU Stern finance courses and 45 interactive lessons taught visually by your personal tutor, each ending with a mastery check.",
};

export default function LearnPage() {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnStudioClient />
    </Suspense>
  );
}
