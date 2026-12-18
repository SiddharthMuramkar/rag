import type { Metadata } from "next";
import { Suspense } from "react";
import { CourseJourneyView } from "@/components/studio/CourseJourneyView";
import { LESSONS_PAGE } from "@/copy/lessons";
import { JourneyLoadingSkeleton } from "./JourneyLoadingSkeleton";

export const metadata: Metadata = {
  title: LESSONS_PAGE.metaTitle,
  description: LESSONS_PAGE.metaDescription,
  robots: { index: false, follow: false },
};

// Static shell wrapped in Suspense; the 7-course journey loads in the browser
// through the signed BFF, so nothing here reads cookies or request data.
export default function LearnPage() {
  return (
    <Suspense fallback={<JourneyLoadingSkeleton />}>
      <CourseJourneyView />
    </Suspense>
  );
}
