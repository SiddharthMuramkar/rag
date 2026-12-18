import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight, ChevronRight, Cloud, Compass, LockOpen, Target } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { ClosingCtaBand } from "@/components/landing/ClosingCtaBand";
import { CurriculumExplorer } from "@/components/landing/CurriculumExplorer";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { cn } from "@/lib/cn";
import {
  COURSE_STATS,
  FIRST_LESSON_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
} from "@/lib/curriculum/courseCatalog";

const PAGE_TITLE = "Curriculum — 7 Interactive Finance Courses | Diversified";
const PAGE_DESCRIPTION = `${COURSE_STATS.lessons} guided lessons and ${COURSE_STATS.tests} short tests across ${COURSE_STATS.courses} Damodaran finance courses — from reading financial statements to valuing a business.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/curriculum" },
  openGraph: {
    siteName: "Diversified",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "/curriculum",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

export default function CurriculumPage() {
  const stats = [
    {
      label: "Courses",
      value: String(COURSE_STATS.courses),
      detail: "From Accounting to The Corporate Life Cycle",
    },
    {
      label: "Lessons",
      value: String(COURSE_STATS.lessons),
      detail: "Step-by-step guided interactive lessons",
    },
    {
      label: "Short Tests",
      value: String(COURSE_STATS.tests),
      detail: "Quick checks to confirm what you learned",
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

      <main id="main-content" tabIndex={-1} className="rex-pane-stack outline-none">
        <section
          aria-label="Curriculum overview"
          className="rex-pane relative overflow-hidden px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,4rem)]"
        >
          {/* Soft ambient radial wash behind hero Liquid Glass stats rail */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-45 blur-3xl"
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
                <Link href="/" className="transition-colors hover:text-[var(--ink)]">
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
                  className="rex-stagger-in font-display text-[clamp(2.5rem,5.2vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.038em] text-[var(--ink)]"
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
                  Preview every course, lesson, and hands-on topic before you begin. Start at Course
                  1 with zero finance background, or unlock all lessons anytime if you already know
                  the basics.
                </p>

                <div className="rex-cta-group rex-stagger-in mt-6" style={staggerStyle(2)}>
                  <StudioPillLink href={FIRST_LESSON_HREF} variant="primary" showBars>
                    Start Course 1: Accounting
                  </StudioPillLink>
                  <Link
                    href={JOURNEY_HREF}
                    className="lg-btn-glass h-[46px] gap-2 px-5 text-[15px] font-medium tracking-[-0.015em]"
                  >
                    <Compass aria-hidden="true" className="size-4 text-[var(--blue)]" />
                    <span>Open Your Course List</span>
                  </Link>
                  <Link
                    href={HOW_IT_WORKS_HREF}
                    className="lg-btn-ghost h-[40px] px-3.5 text-[14px] font-medium"
                  >
                    See How It Works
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
                  <dd className="text-[12.5px] leading-[1.4] text-[var(--muted)]">{stat.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <CurriculumExplorer />

        {/* Dark Liquid Glass Progression Guide */}
        <section
          aria-labelledby="progression-guide-heading"
          className="rex-pane scoped-dark relative overflow-hidden px-[var(--pane-inset)] py-12 lg:py-16"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 left-1/3 h-72 w-96 rounded-full opacity-40 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, color-mix(in srgb, var(--blue) 32%, transparent) 0%, color-mix(in srgb, var(--fin-growth) 18%, transparent) 55%, transparent 78%)",
            }}
          />

          <div className="relative mx-auto w-full max-w-[1240px]">
            <div className="max-w-[46rem]">
              <VisionPill href={JOURNEY_HREF}>How Progress Works</VisionPill>
              <h2
                id="progression-guide-heading"
                className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
              >
                Start gently from Course 1 — or jump ahead anytime.
              </h2>
              <p className="mt-3 text-[16px] leading-[1.58] text-[var(--ink-2)]">
                Diversified organizes Prof. Aswath Damodaran&apos;s NYU Stern finance curriculum
                into {COURSE_STATS.courses} calm, self-paced courses ({COURSE_STATS.lessons} guided
                lessons and {COURSE_STATS.tests} short tests) with interactive tools and clear
                explanations — built for lasting clarity, never stock tips.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                    <Target aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Beginner-friendly order by default
                  </h3>
                </div>
                <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                  Begin with{" "}
                  <strong className="font-medium text-[var(--ink)]">Course 1 · Accounting</strong>{" "}
                  with zero prerequisites. Each lesson builds step by step into a short test so you
                  know an idea has stuck before moving on.
                </p>
              </div>

              <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--blue)]">
                    <Compass aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Review only what you missed
                  </h3>
                </div>
                <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                  Miss a question on a short test and Diversified points you straight back to that
                  exact topic. Whenever an idea feels heavy, tap{" "}
                  <strong className="font-medium text-[var(--ink)]">
                    &ldquo;I don&apos;t understand&rdquo;
                  </strong>{" "}
                  for a simpler everyday explanation.
                </p>
              </div>

              <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--ink)]">
                    <LockOpen aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Jump ahead whenever you want
                  </h3>
                </div>
                <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                  Already comfortable with accounting or financial basics? Turn on{" "}
                  <strong className="font-medium text-[var(--ink)]">Unlock all lessons</strong>{" "}
                  inside{" "}
                  <Link
                    href={JOURNEY_HREF}
                    className="underline underline-offset-4 hover:text-[var(--ink)]"
                  >
                    your course list
                  </Link>{" "}
                  anytime to open all {COURSE_STATS.lessons} lessons and jump straight into
                  Valuation or The Corporate Life Cycle.
                </p>
              </div>

              <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                    <Cloud aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Progress saved automatically
                  </h3>
                </div>
                <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                  Sign in with Google and your completed lessons and short test results stay
                  automatically synced across all your devices.
                </p>
              </div>
            </div>

            <div className="lg-glass-divider mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-7">
              <div className="rex-cta-group">
                <StudioPillLink href={FIRST_LESSON_HREF} variant="primary" showBars>
                  Start Course 1: Accounting
                </StudioPillLink>
                <StudioPillLink href={JOURNEY_HREF} variant="secondary">
                  Open Your Course List
                </StudioPillLink>
              </div>

              <Link
                href={HOW_IT_WORKS_HREF}
                className="inline-flex min-h-[28px] items-center gap-1.5 py-1 text-[13.5px] font-medium text-[var(--ink-2)] transition-colors hover:text-[var(--ink)]"
              >
                <span>See how a lesson works</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </div>
          </div>
        </section>

        <ClosingCtaBand
          eyebrow="Start Today"
          eyebrowHref={FIRST_LESSON_HREF}
          title="Start at Course 1."
          titleGradient="Build lasting financial fluency."
          description={
            <p>
              Work through {COURSE_STATS.lessons} guided lessons and {COURSE_STATS.tests} short
              tests across {COURSE_STATS.courses} connected courses — at your own pace, with
              interactive tools and a guided tutor beside every step.
            </p>
          }
          highlights={[
            "Zero finance prerequisites required",
            `${COURSE_STATS.lessons} guided lessons across ${COURSE_STATS.courses} courses`,
            `${COURSE_STATS.tests} short tests with clear explanations`,
            "Unlock all lessons anytime from your course list",
          ]}
          primaryAction={{
            label: "Start Course 1: Accounting",
            href: FIRST_LESSON_HREF,
            showBars: true,
          }}
          secondaryAction={{
            label: "See How It Works",
            href: HOW_IT_WORKS_HREF,
          }}
          headingSize="editorial"
        />
      </main>

      <SiteFooter />
    </div>
  );
}
