import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { COURSE_MODULES, getAllCourseSlugs, getCourseBySlug } from "@/lib/curriculum/curriculum";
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
    title: `${course.title} — Diversified`,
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
      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[var(--paper)] pl-[max(1rem,var(--safe-left))] pr-[max(1rem,var(--safe-right))] pt-[max(3.5rem,var(--safe-top))] pb-[max(3.5rem,var(--safe-bottom))] text-[var(--ink)] outline-none sm:px-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50 blur-3xl max-md:blur-none"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--blue) 18%, transparent) 0%, color-mix(in srgb, var(--fin-growth) 10%, transparent) 55%, transparent 75%)",
          }}
        />

        <section
          aria-label="Course not found"
          className="lg-glass-sheet relative w-full max-w-[580px] p-7 text-center sm:p-9"
        >
          <div className="flex justify-center">
            <Link href="/" aria-label="Back to Diversified home" className="rounded-full px-1 py-0.5">
              <DiversifiedLogo />
            </Link>
          </div>

          <p className="mt-7 text-[12.5px] font-semibold text-[var(--muted)]">Course not found</p>
          <h1 className="mt-2 font-display text-[clamp(28px,4.5vw,36px)] font-semibold leading-tight tracking-[-0.03em] text-[var(--ink)]">
            We couldn&apos;t find that course.
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-[15px] leading-relaxed text-[var(--ink-2)]">
            Jump directly into any of the {COURSE_MODULES.length} courses below, or return to your
            course journey.
          </p>

          <nav
            aria-label="Available courses"
            className="mt-6 flex flex-wrap items-center justify-center gap-2"
          >
            {COURSE_MODULES.map((item) => (
              <Link
                key={item.slug}
                href={`/learn/${item.slug}`}
                className="lg-glass-pill inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-[12.5px] font-medium text-[var(--ink)] transition-[background,transform] duration-150 [@media(hover:hover)]:hover:bg-[var(--glass-bg-hover)] active:scale-[0.98] motion-reduce:transition-none sm:h-8 sm:min-h-0 sm:px-3"
              >
                <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  {String(item.order).padStart(2, "0")}
                </span>
                <span>{item.title}</span>
              </Link>
            ))}
          </nav>

          <div className="lg-glass-divider mt-7 flex flex-wrap items-center justify-center gap-2.5 border-t pt-6">
            <Link
              href="/learn"
              className="lg-btn-primary min-h-[44px] gap-2 px-5 text-[14px] font-medium sm:h-10 sm:min-h-0"
            >
              <span>Open your course journey</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link
              href="/curriculum"
              className="lg-btn-glass min-h-[44px] px-4 text-[14px] font-medium sm:h-10 sm:min-h-0"
            >
              Browse Curriculum
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <LearnStudioClient fixedModule={course.slug} />;
}
