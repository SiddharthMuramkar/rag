"use client";

// Signed-in /progress shell: Liquid Glass LearnerHeader + centered 960px main column
// hosting ProgressDashboard (zero Concept Map / /map chrome).

import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { PROGRESS_HREF } from "@/lib/curriculum/courseCatalog";
import { ProgressDashboard } from "./ProgressDashboard";

export function ProgressPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <LearnerHeader current="progress" returnTo={PROGRESS_HREF} />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 space-y-6 px-4 pb-20 pt-7 outline-none sm:px-6 sm:pt-9"
      >
        <ProgressDashboard />
      </main>
    </div>
  );
}
