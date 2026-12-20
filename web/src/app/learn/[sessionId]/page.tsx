"use client";

// One lesson. The id comes from the URL; an optional ?beat= deep link jumps to
// that step once the lesson starts. Reading search params needs <Suspense>.
// Loading uses the two-pane Liquid Glass skeleton; missing lesson uses a Liquid Glass bar.

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StudioLoadingSkeleton } from "@/app/learn/StudioLoadingSkeleton";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { parseRungParam } from "@/components/lesson/ladderControls";
import { LessonShell } from "@/components/lesson/LessonShell";
import { LESSON_PAGE } from "@/copy/lesson";
import { BRAND, NAV } from "@/copy/strings";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";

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
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-30 h-[52px] shrink-0">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <nav aria-label={NAV.mainLabel} className="flex min-w-0 items-center gap-3">
            <Link
              href={JOURNEY_HREF}
              aria-label={LESSON_PAGE.backToLessons}
              className="lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
              <span>{NAV.backToLessons}</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--glass-border)]" />
            <Link
              href="/"
              aria-label={BRAND.homeLabel}
              className="inline-flex min-w-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              <DiversifiedLogo compact />
            </Link>
          </nav>

          <div className="flex shrink-0 items-center">
            <AuthOrThemeSlot variant="studio" returnTo={JOURNEY_HREF} />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}

function LearnSessionInner() {
  const params = useParams<{ sessionId: string }>();
  const searchParams = useSearchParams();
  const sessionId = decodeId(params?.sessionId);
  const initialBeatId = searchParams.get("beat");
  const initialConceptId = searchParams.get("concept");
  const initialRung = parseRungParam(searchParams.get("rung"));

  if (!sessionId) {
    return (
      <PlainFrame>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[560px] space-y-4 p-8">
          <p role="alert" className="text-[16px] text-[var(--ink)]">
            {LESSON_PAGE.missingLesson}
          </p>
          <Link
            href={JOURNEY_HREF}
            className="lg-btn-primary inline-flex min-h-[44px] items-center rounded-full px-5 text-[15px] font-semibold"
          >
            {LESSON_PAGE.backToLessons}
          </Link>
        </main>
      </PlainFrame>
    );
  }

  // Keyed by lesson so moving to the next lesson starts fresh.
  return (
    <LessonShell
      key={sessionId}
      sessionId={sessionId}
      initialBeatId={initialBeatId}
      initialConceptId={initialConceptId}
      initialRung={initialRung}
    />
  );
}

export default function LearnSessionPage() {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnSessionInner />
    </Suspense>
  );
}
