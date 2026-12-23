import type { Metadata } from "next";
import { Suspense } from "react";
import { StagedLesson } from "@/components/dev/StagedLesson";

export const metadata: Metadata = { title: "Lesson check · Diversified", robots: { index: false, follow: false } };

export default function LessonCheckPage() {
  return (
    <Suspense>
      <StagedLesson />
    </Suspense>
  );
}
