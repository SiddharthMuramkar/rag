import type { Metadata } from "next";
import {
  Award,
  BookOpen,
  GraduationCap,
  HelpCircle,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import {
  ClosingBrandMark,
  StudioPillLink,
  VisionPill,
} from "@/components/brand/BrandMark";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { ProductManifesto } from "@/components/landing/ProductManifesto";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

export const metadata: Metadata = {
  title: "How It Works — Learn Finance Step by Step · Diversified",
  description:
    "See how Diversified turns Prof. Aswath Damodaran's NYU Stern finance curriculum into calm 25-minute interactive lessons with visual models, plain-English explanations, and real exam checks.",
};

const HERO_STATS: readonly PageHeroStat[] = [
  {
    label: "Complete Sequence",
    value: "7 Courses",
    detail: "Complete NYU Stern sequence from Accounting to Business Life Cycles",
  },
  {
    label: "Guided Pace",
    value: "45 Lessons",
    detail: "Bite-sized ~25-minute guided lessons in clear order",
  },
  {
    label: "Mastery Checks",
    value: "559 Exam Questions",
    detail: "Real post-class NYU Stern mastery checks with explanations",
  },
  {
    label: "Course Accuracy",
    value: "100% Grounded",
    detail: "Every answer comes directly from Prof. Damodaran's course notes — never guessed",
  },
] as const;

interface LessonBeat {
  step: string;
  duration: string;
  title: string;
  body: string;
  example: string;
  icon: LucideIcon;
  tone: {
    badge: string;
    icon: string;
  };
}

const LESSON_BEATS: readonly LessonBeat[] = [
  {
    step: "1",
    duration: "~4 min",
    title: "Warm welcome & everyday hook",
    body: "Every lesson begins with a relatable business question — never a dense textbook definition — so you immediately see why the topic matters in real life.",
    example: "Example: \"Why can a growing, profitable business still run short on cash?\"",
    icon: BookOpen,
    tone: {
      badge: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
      icon: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
    },
  },
  {
    step: "2",
    duration: "~10 min",
    title: "Interactive model you manipulate",
    body: "Beside your tutor sits a clean, live visual model. Adjust everyday numbers yourself and watch cash flows, compounding, or company value respond right away.",
    example: "Example: Drag annual return from 7% to 10% and watch 20 years of growth double.",
    icon: SlidersHorizontal,
    tone: {
      badge: "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink",
      icon: "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink",
    },
  },
  {
    step: "3",
    duration: "~5 min",
    title: 'Tap "I don\'t understand" for a simpler angle',
    body: "Whenever an idea feels heavy, tap one button. Your tutor drops the technical language and switches to a warm everyday analogy — like running a neighborhood coffee shop.",
    example: "You stay in control of the pace — never rushed, never talked down to.",
    icon: HelpCircle,
    tone: {
      badge: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
      icon: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
    },
  },
  {
    step: "4",
    duration: "~6 min",
    title: "Real exam check with instant feedback",
    body: "Wrap up with real post-class questions from Prof. Damodaran's NYU Stern exams. Score 75% or higher to unlock the next lesson, or jump straight back to any idea you missed.",
    example: "Every answer explains why — so confidence comes from real understanding.",
    icon: Award,
    tone: {
      badge: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
      icon: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
    },
  },
] as const;

export default function HowItWorksPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          {/* ── SECTION 1: PLAIN-ENGLISH HERO + 4 CALM HUMAN STATS ──────── */}
          <PageHeroBand
            crumb="How It Works"
            eyebrow="Calm, Guided Finance Learning"
            title="A calmer way to"
            titleAccent="truly learn finance."
            lead="Built on Prof. Aswath Damodaran's four decades of teaching at NYU Stern — turned into bite-sized 25-minute interactive lessons that explain clearly, adapt when you're stuck, and check your understanding along the way."
            stats={HERO_STATS}
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: "/learn/accounting",
              showBars: true,
            }}
            secondaryAction={{
              label: "Browse the 7 courses",
              href: "/curriculum",
            }}
          />

          {/* ── SECTION 2: INSIDE ONE 25-MINUTE LESSON ──────────────────── */}
          <section
            aria-labelledby="lesson-walkthrough-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="max-w-[46rem]">
                <VisionPill>Inside One 25-Minute Lesson</VisionPill>
                <h2
                  id="lesson-walkthrough-heading"
                  className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                >
                  Four calm beats from first question to real confidence.
                </h2>
                <p className="mt-3 text-[16px] leading-[1.58] text-[var(--ink-2)]">
                  Every lesson follows the same steady, predictable rhythm — so you can finish a
                  complete finance concept over morning coffee without feeling overwhelmed.
                </p>
              </div>

              <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
                {LESSON_BEATS.map(({ step, duration, title, body, example, icon: Icon, tone }) => (
                  <li
                    key={step}
                    className="flex flex-col justify-between gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${tone.icon}`}
                          >
                            <Icon className="h-4 w-4" strokeWidth={1.9} />
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${tone.badge}`}
                          >
                            Step {step}
                          </span>
                        </div>
                        <span className="font-mono text-[12px] tabular-nums text-[var(--muted)]">
                          {duration}
                        </span>
                      </div>

                      <h3 className="mt-4 font-display text-[20px] font-semibold leading-[1.22] tracking-[-0.02em] text-[var(--ink)]">
                        {title}
                      </h3>
                      <p className="mt-2 text-[14.5px] leading-[1.58] text-[var(--ink-2)]">
                        {body}
                      </p>
                    </div>

                    <p className="rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 text-[13px] leading-[1.5] text-[var(--muted)]">
                      {example}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* ── SECTION 3: WHY THIS WORKS BETTER THAN CHATGPT OR YOUTUBE ── */}
          <ProductManifesto showHowItWorksLink={false} />

          {/* ── SECTION 4: ABOUT PROF. DAMODARAN & NYU STERN + CALM CTA ─── */}
          <section
            aria-labelledby="about-damodaran-heading"
            className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3rem,6vw,5rem)]"
          >
            <div className="mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-10 lg:flex-row lg:items-center">
              <div className="max-w-[720px]">
                <VisionPill>About the Curriculum</VisionPill>

                <h2
                  id="about-damodaran-heading"
                  className="mt-4 font-display text-[clamp(30px,4.2vw,52px)] font-semibold leading-[1.04] tracking-[-0.034em] text-[#f2f2f0]"
                >
                  Built on Prof. Aswath Damodaran&apos;s NYU Stern teaching.
                </h2>

                <div className="mt-4 flex flex-col gap-3.5 text-[15.5px] leading-[1.62] text-[#c6cac3]">
                  <p>
                    Known worldwide as the &ldquo;Dean of Valuation,&rdquo; Professor Aswath
                    Damodaran has taught corporate finance and valuation at New York
                    University&apos;s Stern School of Business for over four decades — earning NYU
                    Stern&apos;s Professor of the Year award multiple times.
                  </p>
                  <p>
                    For years, he has generously published his class lectures, slides, and
                    post-class exams openly for learners everywhere. Diversified brings those seven
                    courses together in clear order — pairing his explanations with interactive
                    visuals and a personal finance tutor that stays faithful to his teaching.
                  </p>
                </div>

                <div className="mt-5 inline-flex items-start gap-2.5 rounded-[12px] border border-white/10 bg-white/[0.04] px-4 py-3 text-[13.5px] leading-[1.5] text-[#c6cac3]">
                  <GraduationCap
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#8ab0ff]"
                    aria-hidden="true"
                  />
                  <span>
                    Independent financial education only — never stock tips, market predictions, or
                    personal investment advice. Free to start with your email.
                  </span>
                </div>

                <div className="rex-cta-group mt-7">
                  <StudioPillLink href="/learn/accounting" variant="primary" mirror showBars>
                    Start Course 1: Accounting
                  </StudioPillLink>
                  <StudioPillLink href="/curriculum" variant="secondary">
                    Explore all 45 lessons
                  </StudioPillLink>
                </div>
              </div>

              <ClosingBrandMark surface="glass" className="hidden lg:block" />
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
