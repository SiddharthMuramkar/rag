"use client";

// One lesson. The id comes from the URL; an optional ?beat= deep link jumps to
// that step once the lesson starts. Reading search params needs <Suspense>.
// Every state shows the one header; the loading and missing states use the
// app header because there is no lesson title yet.

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AppHeader } from "@/components/chrome/AppHeader";
import { LessonShell } from "@/components/lesson/LessonShell";
import { LESSON_PAGE } from "@/copy/lesson";

function decodeId(raw: string | string[] | undefined): string {
  if (typeof raw !== "string") return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function PlainFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader variant="app" active="lessons" />
      {children}
    </div>
  );
}

function LearnSessionInner() {
  const params = useParams<{ sessionId: string }>();
  const searchParams = useSearchParams();
  const sessionId = decodeId(params?.sessionId);
  const initialBeatId = searchParams.get("beat");

  if (!sessionId) {
    return (
      <PlainFrame>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[560px] space-y-4 p-8">
          <p role="alert" className="text-[16px] text-[var(--ink)]">
            {LESSON_PAGE.missingLesson}
          </p>
          <Link href="/learn" className="lg-btn-primary inline-flex min-h-[44px] items-center rounded-full px-5 text-[15px] font-semibold">
            {LESSON_PAGE.backToLessons}
          </Link>
        </main>
      </PlainFrame>
    );
  }

  // Keyed by lesson so moving to the next lesson starts fresh.
  return <LessonShell key={sessionId} sessionId={sessionId} initialBeatId={initialBeatId} />;
}

export default function LearnSessionPage() {
  return (
    <Suspense
      fallback={
        <PlainFrame>
          <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center p-8">
            <p role="status" className="text-[15px] text-[var(--muted)]">
              {LESSON_PAGE.opening}
            </p>
          </main>
        </PlainFrame>
      }
    >
      <LearnSessionInner />
    </Suspense>
  );
}
