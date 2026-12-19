import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BarChart3, BookOpen, ChevronLeft, Network } from "lucide-react";
import type { AuthMenuItem } from "@/components/auth/AuthNavControl";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { LiveConceptMapView } from "@/components/map/LiveConceptMapView";
import { MAP_COPY } from "@/copy/map";
import { BRAND, NAV } from "@/copy/strings";
import {
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  CURRICULUM_HREF,
  HISTORY_HREF,
  JOURNEY_HREF,
  MAP_HREF,
  PROGRESS_HREF,
} from "@/lib/curriculum/courseCatalog";

export const metadata: Metadata = {
  title: `${MAP_COPY.title} · Diversified`,
  description: MAP_COPY.intro,
  robots: { index: false, follow: false },
};

const MAP_MENU_ITEMS: AuthMenuItem[] = [
  {
    id: "lessons",
    label: NAV.lessons,
    description: `Back to your ${COURSE_STATS.courses}-course journey`,
    href: JOURNEY_HREF,
  },
  {
    id: "progress",
    label: NAV.progress,
    description: "Courses, briefs, and refresh queue",
    href: PROGRESS_HREF,
  },
  {
    id: "curriculum",
    label: "Browse Curriculum",
    description: `All ${COURSE_STATS.courses} courses and ${COURSE_STATS.lessons} lessons`,
    href: CURRICULUM_HREF,
  },
  {
    id: "valuation-workbench",
    label: "Valuation Workbench",
    description: "Interactive company valuation",
    href: BETA_VALUATOR_HREF,
  },
  {
    id: "history",
    label: "History",
    description: "Earlier course results",
    href: HISTORY_HREF,
  },
];

function MapLoadingFallback() {
  return (
    <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
      <p role="status" className="text-[16px] font-medium text-[var(--ink-2)]">
        {MAP_COPY.loading}
      </p>
    </div>
  );
}

// Static Next.js 16 shell (header + heading); live mastery loads in the browser
// through the signed BFF, so nothing here reads cookies or request data.
export default function MapPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-[52px] w-full max-w-[1160px] items-center justify-between gap-2.5 px-4 sm:px-6">
          <nav
            aria-label={NAV.mainLabel}
            className="flex min-w-0 flex-1 items-center justify-between gap-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={JOURNEY_HREF}
                className="lg-btn-ghost inline-flex h-8 shrink-0 items-center gap-1 px-2 text-[13px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                <ChevronLeft aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{NAV.lessons}</span>
              </Link>
              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--rule)]" />
              <Link
                href="/"
                aria-label={BRAND.homeLabel}
                className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5"
              >
                <DiversifiedLogo compact />
              </Link>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Link
                href={CURRICULUM_HREF}
                className="lg-glass-pill hidden h-8 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink-2)] transition-[background,color] duration-150 hover:bg-[var(--glass-bg-hover)] hover:text-[var(--ink)] sm:inline-flex"
              >
                <BookOpen aria-hidden="true" className="size-3.5 shrink-0" />
                <span>Curriculum</span>
              </Link>

              <Link
                href={BETA_VALUATOR_HREF}
                aria-label="Valuation Workbench"
                className="lg-btn-glass hidden h-8 gap-1.5 whitespace-nowrap px-2.5 text-[12.5px] font-medium text-[var(--ink)] min-[540px]:inline-flex sm:px-3 sm:text-[13px]"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[var(--fin-cash)]"
                />
                <span>Valuation</span>
              </Link>

              <Link
                href={MAP_HREF}
                aria-current="page"
                className="lg-glass-pill lg-glass-tint inline-flex h-8 items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-[var(--ink)] sm:px-3 sm:text-[13px]"
              >
                <Network aria-hidden="true" className="size-3.5 shrink-0 text-[var(--blue)]" />
                <span>{NAV.map}</span>
              </Link>

              <Link
                href={PROGRESS_HREF}
                className="lg-glass-pill hidden h-8 items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-[var(--ink-2)] transition-[background,color] duration-150 hover:bg-[var(--glass-bg-hover)] hover:text-[var(--ink)] min-[440px]:inline-flex sm:px-3 sm:text-[13px]"
              >
                <BarChart3 aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{NAV.progress}</span>
              </Link>
            </div>
          </nav>

          <AuthOrThemeSlot
            variant="studio"
            returnTo={MAP_HREF}
            extraMenuItems={MAP_MENU_ITEMS}
          />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1160px] flex-1 space-y-6 px-4 pb-20 pt-7 outline-none sm:px-6 sm:pt-9"
      >
        <section className="lg-glass-card relative overflow-hidden rounded-[22px] p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-[0.14] blur-3xl"
            style={{
              background:
                "radial-gradient(circle, var(--fin-structure) 0%, var(--blue) 60%, transparent 100%)",
            }}
          />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.25rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)]">
                {MAP_COPY.title}
              </h1>
              <p className="max-w-[60ch] text-[15.5px] leading-relaxed text-[var(--ink-2)]">
                {MAP_COPY.intro}
              </p>
            </div>
            <Link
              href={PROGRESS_HREF}
              className="lg-btn-glass inline-flex h-9 items-center gap-1.5 px-3.5 text-[13.5px] font-medium text-[var(--ink)]"
            >
              <span>{MAP_COPY.viewProgress}</span>
            </Link>
          </div>
        </section>

        <Suspense fallback={<MapLoadingFallback />}>
          <LiveConceptMapView />
        </Suspense>
      </main>
    </div>
  );
}
