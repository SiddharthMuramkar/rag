import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight, Compass } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { CurriculumExplorer } from "@/components/landing/CurriculumExplorer";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { cn } from "@/components/workspace/cn";
import {
  COURSE_MODULES,
  getTotalEstimatedHours,
  getTotalUnitCount,
} from "@/lib/curriculum/curriculum";

export const metadata: Metadata = {
  title: "Curriculum — 7 Interactive Finance Courses · Diversified",
  description:
    "Explore all 7 sequential finance courses and 45 guided lessons built on Prof. Aswath Damodaran's NYU Stern curriculum — from reading financial statements to valuing a business.",
};

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

export default function CurriculumPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();
  const totalHours = getTotalEstimatedHours();

  const stats = [
    {
      label: "Courses",
      value: String(totalCourses),
      detail: "From Accounting to Business Life Cycles",
    },
    {
      label: "Lessons",
      value: String(totalLessons),
      detail: "Bite-sized ~25-minute guided lessons",
    },
    {
      label: "Total Time",
      value: `~${totalHours} hrs`,
      detail: "Self-paced, saved across devices",
    },
    {
      label: "Prerequisites",
      value: "None",
      detail: "Built for beginners — or jump ahead anytime",
    },
  ] as const;

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <section
            aria-label="Curriculum overview"
            className="rex-pane relative overflow-hidden px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,4rem)]"
          >
            {/* Soft ambient radial wash behind hero Liquid Glass stats rail */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-45 blur-3xl max-md:blur-none"
              style={{
                background:
                  "radial-gradient(circle, color-mix(in srgb, var(--blue) 22%, transparent) 0%, color-mix(in srgb, var(--fin-growth) 14%, transparent) 55%, transparent 75%)",
              }}
            />

            <div className="relative mx-auto w-full max-w-[1240px]">
              {/* Top Breadcrumb + Eyebrow Pill */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav
                  aria-label="Breadcrumb"
                  className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"
                >
                  <Link
                    href="/"
                    className="inline-flex min-h-[44px] items-center transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0"
                  >
                    Home
                  </Link>
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
                  <span className="font-medium text-[var(--ink)]">Curriculum</span>
                </nav>

                <VisionPill>One Guided Path · Zero Prerequisites</VisionPill>
              </div>

              {/* 12-Col Editorial Headline + Pitch Row */}
              <div className="mt-8 grid grid-cols-1 gap-y-6 min-[1024px]:grid-cols-12 min-[1024px]:items-end min-[1024px]:gap-x-8">
                <div className="min-w-0 min-[1024px]:col-span-7">
                  <h1
                    className="rex-stagger-in font-display text-[clamp(2rem,7.2vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.038em] text-[var(--ink)]"
                    style={staggerStyle(0)}
                  >
                    <span className="block">Seven courses, in order.</span>
                    <span className="mt-1 block text-[var(--muted)]">
                      From reading a balance sheet to valuing a business.
                    </span>
                  </h1>
                </div>

                <div className="flex flex-col items-start min-[1024px]:col-span-5">
                  <p
                    className="rex-stagger-in text-[16.5px] leading-[1.55] tracking-[-0.01em] text-[var(--ink-2)] min-[761px]:text-[18px]"
                    style={staggerStyle(1)}
                  >
                    Preview every course, lesson, and hands-on topic before you begin. Start at
                    Course 1 with zero finance background, or unlock all lessons anytime if you
                    already know the basics.
                  </p>

                  <div className="rex-cta-group rex-stagger-in mt-6" style={staggerStyle(2)}>
                    <StudioPillLink href="/learn/accounting" variant="primary" showBars>
                      Start Course 1: Accounting
                    </StudioPillLink>
                    <Link
                      href="/learn"
                      className="lg-btn-glass h-[46px] gap-2 px-5 text-[15px] font-medium tracking-[-0.015em] whitespace-nowrap max-[440px]:h-auto max-[440px]:min-h-[44px] max-[440px]:whitespace-normal max-[440px]:py-2.5 max-[440px]:text-center"
                    >
                      <Compass aria-hidden="true" className="size-4 text-[var(--blue)]" />
                      <span>Open Course Journey</span>
                    </Link>
                    <Link
                      href="/how-it-works"
                      className="lg-btn-ghost min-h-[44px] px-3.5 text-[14px] font-medium sm:h-[40px] sm:min-h-0"
                    >
                      How It Works
                    </Link>
                  </div>
                </div>
              </div>

              {/* Unified Liquid Glass Stats Rail */}
              <dl
                className="lg-glass-card rex-stagger-in mt-8 grid grid-cols-2 overflow-hidden rounded-[18px] sm:grid-cols-4 sm:divide-x sm:divide-[var(--glass-divider-color)]"
                style={staggerStyle(3)}
              >
                {stats.map((stat, idx) => (
                  <div
                    key={stat.label}
                    className={cn(
                      "flex flex-col gap-1 px-4 py-3.5 sm:px-5 sm:py-4",
                      idx >= 2 && "border-t border-[var(--glass-divider-color)] sm:border-t-0",
                      idx % 2 === 1 && "border-l border-[var(--glass-divider-color)] sm:border-l-0",
                    )}
                  >
                    <dt className="text-[12px] font-medium text-[var(--muted)]">{stat.label}</dt>
                    <dd className="font-display text-[22px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] tabular-nums sm:text-[24px]">
                      {stat.value}
                    </dd>
                    <dd className="text-[12.5px] leading-[1.4] text-[var(--muted)]">
                      {stat.detail}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <CurriculumExplorer />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
