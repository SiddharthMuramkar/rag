import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { getAllCourseSlugs, getCourseBySlug } from "@/lib/curriculum/curriculum";
import { LearnStudioClient } from "../LearnStudioClient";
import { StudioLoadingSkeleton } from "../StudioLoadingSkeleton";

export function generateStaticParams(): Array<{ module: string }> {
  return getAllCourseSlugs().map((module) => ({ module }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ module: string }>;
}): Promise<Metadata> {
  const { module } = await params;
  const course = getCourseBySlug(module);
  if (!course) {
    return {
      title: "Course not found — Diversified",
    };
  }
  return {
    title: `${course.title} — Diversified Studio`,
    description: course.tagline,
  };
}

export default function LearnModulePage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  return (
    <Suspense fallback={<StudioLoadingSkeleton />}>
      <LearnModuleContent params={params} />
    </Suspense>
  );
}

/** Reads the dynamic slug inside Suspense so client navigations keep an instant shell. */
async function LearnModuleContent({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  const course = getCourseBySlug(module);

  if (!course) {
    return (
      <div
        id="main-content"
        tabIndex={-1}
        className="flex min-h-dvh flex-col items-center justify-center bg-[var(--paper)] px-6 py-16 text-center text-[var(--ink)] outline-none"
      >
        <DiversifiedLogo />
        <p className="mt-8 font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--muted)]">
          404 · Unknown course slug
        </p>
        <h1 className="mt-2 font-display text-[36px] font-semibold leading-tight tracking-[-0.03em]">
          Course “{module}” was not found.
        </h1>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
          Choose one of the 13 indexed courses in the Lesson Studio or return to the Diversified
          curriculum board.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/learn" className={swissButtonClass("primary-sm")}>
            Open All Courses Studio
          </Link>
          <Link href="/#curriculum" className={swissButtonClass("quiet-sm")}>
            Browse Curriculum
          </Link>
        </div>
      </div>
    );
  }

  return <LearnStudioClient fixedModule={course.slug} />;
}
