import type { Metadata } from "next";
import { Suspense } from "react";
import { LearnStudioClient } from "./LearnStudioClient";
import { StudioLoadingSkeleton } from "./StudioLoadingSkeleton";

export const metadata: Metadata = {
  title: "Lesson Studio — Diversified",
  description:
    "Interactive two-pane corporate finance and valuation studio with grounded RAG tutoring and live A2UI widgets.",
};

export default function LearnPage() {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnStudioClient />
    </Suspense>
  );
}
