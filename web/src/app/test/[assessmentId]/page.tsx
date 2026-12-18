"use client";

// One short test. Every state shows the one app header: AssessmentSurface
// draws its own; the loading and missing states draw it here.

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { AppHeader } from "@/components/chrome/AppHeader";
import { AssessmentSurface } from "@/components/assessment/AssessmentSurface";
import { TEST_COPY } from "@/copy/assessment";

function PlainFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader variant="app" />
      {children}
    </div>
  );
}

function TestPageInner() {
  const params = useParams<{ assessmentId: string }>();
  const raw = params?.assessmentId;
  const assessmentId = typeof raw === "string" ? decodeURIComponent(raw) : "";

  if (!assessmentId) {
    return (
      <PlainFrame>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[760px] space-y-4 px-5 py-10 text-[17px] text-[var(--ink-2)]">
          <p role="alert">{TEST_COPY.missing}</p>
          <Link href="/learn" className="font-medium text-[var(--blue)] underline">
            {TEST_COPY.backToLessons}
          </Link>
        </main>
      </PlainFrame>
    );
  }

  return <AssessmentSurface key={assessmentId} assessmentId={assessmentId} />;
}

export default function TestPage() {
  return (
    <Suspense
      fallback={
        <PlainFrame>
          <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[760px] px-5 py-10 text-[17px] text-[var(--ink-2)]">
            <p role="status">{TEST_COPY.loading}</p>
          </main>
        </PlainFrame>
      }
    >
      <TestPageInner />
    </Suspense>
  );
}
