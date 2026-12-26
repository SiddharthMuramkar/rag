"use client";

// The short test: a 52px Liquid Glass header bar, centered title, and whichever of its four
// states fits (loading, something in the way, taking it, or results).

import "@/components/look/look.css";
import "./shorttest.css";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { TEST_COPY } from "@/copy/glass/assessment";
import { BRAND, NAV } from "@/copy/glass/strings";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { lessonHref, LESSONS_HREF, testHref } from "@/lib/links";
import { InTheWay, Loading, MissingTest } from "./InTheWay";
import { Results } from "./Results";
import { Taking } from "./Taking";
import { useShortTest } from "./useShortTest";

export interface FrameProps {
  lesson: string | null;
  title?: string;
  sessionTitle?: string | null;
  returnTo?: string;
  children: ReactNode;
}

export function Frame({ lesson, title = T.title, sessionTitle = null, returnTo, children }: FrameProps) {
  return (
    <div className="pl st-page">
      <header className="lg-glass-bar sticky top-0 z-30 h-[52px] shrink-0">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <nav aria-label={NAV.mainLabel} className="flex min-w-0 items-center gap-3">
            <Link
              href={lesson ? lessonHref(lesson) : LESSONS_HREF}
              aria-label={lesson ? T.back : T.lessons}
              className="st-back lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
              <span>{lesson ? T.backShort : NAV.backToLessons}</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--glass-border)]" />
            <Link
              href="/"
              aria-label={BRAND.homeLabel}
              className="inline-flex min-h-[44px] min-w-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              <DiversifiedLogo compact />
            </Link>
          </nav>

          <div className="flex shrink-0 items-center">
            <AuthOrThemeSlot variant="studio" returnTo={returnTo} />
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {sessionTitle ? (
          <div className="st-heading-wrap">
            <h1 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)] sm:text-[24px]">
              {TEST_COPY.headingPrefix}
              <span data-course-content="">{sessionTitle}</span>
            </h1>
          </div>
        ) : (
          <h1 className="sr-only">{title}</h1>
        )}

        {children}
      </main>
    </div>
  );
}

function OneTest({ id }: { id: string }) {
  const room = useShortTest(id);
  const { test, result, trouble, lesson } = room;
  const about = result ?? test;
  const sessionTitle = trouble ? null : (about?.session_title ?? null);
  return (
    <Frame
      lesson={about?.session_id ?? lesson}
      title={about?.session_title ?? T.title}
      sessionTitle={sessionTitle}
      returnTo={testHref(id)}
    >
      {trouble ? <InTheWay room={room} /> : result ? <Results result={result} /> : test ? <Taking room={room} test={test} /> : <Loading />}
    </Frame>
  );
}

export function ShortTestPage() {
  const params = useParams<{ assessmentId: string }>();
  const raw = typeof params?.assessmentId === "string" ? params.assessmentId : "";
  const id = raw ? decodeURIComponent(raw) : "";
  if (!id) {
    return (
      <Frame lesson={null}>
        <MissingTest />
      </Frame>
    );
  }
  return <OneTest key={id} id={id} />;
}

/** What shows for the instant before the address is known. */
export const ShortTestSoon = () => (
  <Frame lesson={null}>
    <Loading />
  </Frame>
);
