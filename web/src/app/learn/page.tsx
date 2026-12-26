import type { Metadata } from "next";
import { Suspense } from "react";
import { CourseJourneyView } from "@/components/studio/CourseJourneyView";
import { LESSONS_PAGE } from "@/copy/glass/lessons";
import { JourneyLoadingSkeleton } from "./JourneyLoadingSkeleton";

export const metadata: Metadata = {
  title: LESSONS_PAGE.metaTitle,
  description: LESSONS_PAGE.metaDescription,
  robots: { index: false, follow: false },
};

// Static shell wrapped in Suspense; the 7-course journey hydrates in the browser
// through the signed BFF without reading cookies or request data at build time.
export default function LearnPage() {
  return (
    <Suspense fallback={<JourneyLoadingSkeleton />}>
      <CourseJourneyView />
    </Suspense>
  );
}
