"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { LessonWorkspace } from "@/components/lesson/LessonWorkspace";

function LearnSessionInner() {
  const params = useParams<{ sessionId: string }>();
  const searchParams = useSearchParams();
  const raw = params?.sessionId;
  const sessionId = typeof raw === "string" ? decodeURIComponent(raw) : "";
  const initialBeatId = searchParams.get("beat");

  if (!sessionId) {
    return (
      <main className="mx-auto max-w-[720px] p-8 text-[14px] text-[var(--ink-2)]">
        Missing session identifier.
      </main>
    );
  }

  return <LessonWorkspace sessionId={sessionId} initialBeatId={initialBeatId} />;
}

export default function LearnSessionPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[720px] p-8 text-[14px] text-[var(--ink-2)]">
          Loading lesson session…
        </main>
      }
    >
      <LearnSessionInner />
    </Suspense>
  );
}
