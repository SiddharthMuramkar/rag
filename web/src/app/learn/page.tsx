import type { Metadata } from "next";
import { LessonsPage } from "@/components/lessons/LessonsPage";
import { LESSONS } from "@/copy/lessons";

export const metadata: Metadata = {
  title: LESSONS.metaTitle,
  description: LESSONS.metaDescription,
  robots: { index: false, follow: false },
};

// Everything here is known when the site is built, so the whole course list is on screen at once. What this learner has
// done is filled in by the browser.
export default function LearnPage() {
  return <LessonsPage />;
}
