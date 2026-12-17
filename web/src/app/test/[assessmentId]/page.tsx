"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { AssessmentSurface } from "@/components/assessment/AssessmentSurface";

function TestAssessmentInner() {
  const params = useParams<{ assessmentId: string }>();
  const raw = params?.assessmentId;
  const assessmentId = typeof raw === "string" ? decodeURIComponent(raw) : "";

  if (!assessmentId) {
    return (
      <main className="mx-auto max-w-[720px] p-8 text-[14px] text-[var(--ink-2)]">
        Missing assessment identifier.
      </main>
    );
  }

  return <AssessmentSurface assessmentId={assessmentId} />;
}

export default function TestAssessmentPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[720px] p-8 text-[14px] text-[var(--ink-2)]">
          Loading isolated assessment…
        </main>
      }
    >
      <TestAssessmentInner />
    </Suspense>
  );
}
