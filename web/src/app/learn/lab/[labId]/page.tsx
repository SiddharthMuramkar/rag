"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { StudioLoadingSkeleton } from "@/app/learn/StudioLoadingSkeleton";
import { LabShell } from "@/components/labs/LabShell";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";

function decodeLabId(raw: string | string[] | undefined): string {
  if (typeof raw !== "string") return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function LearnLabInner() {
  const params = useParams<{ labId: string }>();
  const labId = decodeLabId(params?.labId);

  if (!labId) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center gap-4 px-6 py-12"
      >
        <p role="alert" className="text-[16px] text-[var(--ink)]">
          We could not find that real-world lab.
        </p>
        <Link
          href={JOURNEY_HREF}
          className="inline-flex w-fit rounded-full bg-[var(--emerald-deep,#106b4f)] px-5 py-2.5 text-[14px] font-semibold text-white"
        >
          Back to lessons
        </Link>
      </main>
    );
  }

  return <LabShell key={labId} labId={labId} />;
}

export default function LearnLabPage() {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnLabInner />
    </Suspense>
  );
}
