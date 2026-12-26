import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Cloud, Compass, LockOpen, Target } from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { ClosingCtaBand } from "@/components/landing/ClosingCtaBand";
import { CurriculumExplorer } from "@/components/landing/CurriculumExplorer";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { BRAND } from "@/copy/glass/strings";
import {
  COURSE_STATS,
  FIRST_LESSON_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
} from "@/lib/curriculum/courseCatalog";

const PAGE_TITLE = `Curriculum — ${COURSE_STATS.courses} Interactive Finance Courses | ${BRAND.name}`;
const PAGE_DESCRIPTION = `${COURSE_STATS.lessons} guided lessons of ${COURSE_STATS.stepsPerLesson} steps, ${COURSE_STATS.pictures} interactive pictures, and ${COURSE_STATS.tests} short tests across ${COURSE_STATS.courses} Damodaran finance courses — from reading financial statements to valuing a business.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/curriculum" },
  openGraph: {
    siteName: BRAND.name,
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

const HERO_STATS: readonly PageHeroStat[] = [
  {
    label: "Courses",
    value: String(COURSE_STATS.courses),
    detail: "From Accounting to The Corporate Life Cycle",
  },
  {
    label: "Lessons",
    value: String(COURSE_STATS.lessons),
    detail: `Step-by-step guided lessons, ${COURSE_STATS.stepsPerLesson} steps each`,
  },
  {
    label: "Short Tests",
    value: String(COURSE_STATS.tests),
    detail: `5-question checks (${COURSE_STATS.questions} questions total)`,
  },
  {
    label: "Interactive Pictures",
    value: String(COURSE_STATS.pictures),
    detail: `Hands-on pictures across ${COURSE_STATS.pictureKinds} kinds`,
  },
];

export default function CurriculumPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader at="curriculum" />

      <main id="main-content" tabIndex={-1} className="rex-pane-stack outline-none">
        <PageHeroBand
          crumb="Curriculum"
          eyebrow="One Guided Path · Zero Prerequisites"
          title="Seven courses, in order."
          titleAccent="From reading a balance sheet to valuing a business."
          lead="Preview every course, lesson, and hands-on topic before you begin. Start at Course 1 with zero finance background, or unlock all lessons anytime if you already know the basics."
          ambientGlow
          compact
          statsVariant="glass"
          stats={HERO_STATS}
          primaryAction={{
            label: "Start Course 1: Accounting",
            href: FIRST_LESSON_HREF,
            showBars: true,
          }}
          secondaryAction={{
            label: "Open Your Course List",
            href: JOURNEY_HREF,
            icon: <Compass aria-hidden="true" className="size-4 text-[var(--blue)]" />,
          }}
          tertiaryAction={{
            label: "See How It Works",
            href: HOW_IT_WORKS_HREF,
          }}
        />

        <CurriculumExplorer />

        {/* Dark Liquid Glass Progression Guide */}
        <section
          aria-labelledby="progression-guide-heading"
          className="rex-pane scoped-dark relative overflow-hidden px-[var(--pane-inset)] py-9 lg:py-11"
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
              <VisionPill
                href={JOURNEY_HREF}
                className="relative after:content-[''] after:absolute after:-inset-y-[10px] after:inset-x-0"
              >
                How Progress Works
              </VisionPill>
              <h2
                id="progression-guide-heading"
                className="mt-4 font-display text-[clamp(24px,2.7vw,34px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
              >
                Start gently from Course 1 — or jump ahead anytime.
              </h2>
              <p className="mt-2.5 text-[15px] leading-[1.58] text-[var(--ink-2)]">
                {BRAND.name} organizes Prof. Aswath Damodaran&apos;s public finance curriculum into{" "}
                {COURSE_STATS.courses} calm, self-paced courses ({COURSE_STATS.lessons} guided
                lessons of {COURSE_STATS.stepsPerLesson} steps, {COURSE_STATS.pictures} interactive
                pictures, and {COURSE_STATS.tests} short tests) with clear explanations — built for
                lasting clarity, never stock tips.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="lg-glass-card rounded-[16px] p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                    <Target aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Beginner-friendly order by default
                  </h3>
                </div>
                <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                  Begin with{" "}
                  <strong className="font-medium text-[var(--ink)]">Course 1 · Accounting</strong>{" "}
                  with zero prerequisites. Each lesson builds through {COURSE_STATS.stepsPerLesson}{" "}
                  guided steps into a 5-question short test so you know an idea has stuck before
                  moving on.
                </p>
              </div>

              <div className="lg-glass-card rounded-[16px] p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--blue)]">
                    <Compass aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Review only what you missed
                  </h3>
                </div>
                <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                  Miss a question on a short test and {BRAND.name} points you straight back to that
                  exact topic. Whenever an idea feels heavy, tap{" "}
                  <strong className="font-medium text-[var(--ink)]">
                    &ldquo;I don&apos;t understand&rdquo;
                  </strong>{" "}
                  for a simpler everyday explanation.
                </p>
              </div>

              <div className="lg-glass-card rounded-[16px] p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--ink)]">
                    <LockOpen aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Jump ahead whenever you want
                  </h3>
                </div>
                <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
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

              <div className="lg-glass-card rounded-[16px] p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                    <Cloud aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Progress saved automatically
                  </h3>
                </div>
                <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                  Sign in with Google and your completed lessons and short test results stay
                  automatically synced across all your devices.
                </p>
              </div>
            </div>

            <div className="lg-glass-divider mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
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
                className="relative inline-flex min-h-[28px] items-center gap-1.5 py-1 text-[13.5px] font-medium text-[var(--ink-2)] transition-colors hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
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
              Work through {COURSE_STATS.lessons} guided lessons, {COURSE_STATS.pictures}{" "}
              interactive pictures across {COURSE_STATS.pictureKinds} kinds, and{" "}
              {COURSE_STATS.tests} five-question short tests ({COURSE_STATS.questions} questions,{" "}
              {COURSE_STATS.professorQuestions} of them Prof. Damodaran&apos;s own) across{" "}
              {COURSE_STATS.courses} connected courses — at your own pace, with a guided tutor
              beside every step.
            </p>
          }
          highlights={[
            "Zero finance prerequisites required",
            `${COURSE_STATS.lessons} guided lessons of ${COURSE_STATS.stepsPerLesson} steps across ${COURSE_STATS.courses} courses`,
            `${COURSE_STATS.pictures} interactive pictures across ${COURSE_STATS.pictureKinds} kinds`,
            `${COURSE_STATS.tests} short tests (${COURSE_STATS.questions} questions, ${COURSE_STATS.professorQuestions} Prof. Damodaran's own)`,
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
