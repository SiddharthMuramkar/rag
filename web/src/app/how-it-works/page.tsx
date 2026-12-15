import type { Metadata } from "next";
import {
  Award,
  BookOpen,
  GraduationCap,
  HelpCircle,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { ClosingCtaBand } from "@/components/landing/ClosingCtaBand";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { HonestyDemo } from "@/components/landing/ProductManifesto";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export const metadata: Metadata = {
  title: "How It Works — Learn Finance Step by Step · Diversified",
  description:
    "See how Diversified turns Prof. Aswath Damodaran's NYU Stern finance curriculum into calm 25-minute interactive lessons with visual models, plain-English explanations, and real exam checks.",
};

interface LessonBeat {
  step: string;
  duration: string;
  title: string;
  body: string;
  example: string;
  icon: LucideIcon;
  iconTone: string;
}

const LESSON_BEATS: readonly LessonBeat[] = [
  {
    step: "1",
    duration: "~4 min",
    title: "Warm welcome & everyday hook",
    body: "Every lesson begins with a relatable business question — never a dense textbook definition — so you immediately see why the topic matters in real life.",
    example: "Example: \"Why can a growing, profitable business still run short on cash?\"",
    icon: BookOpen,
    iconTone:
      "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink dark:border-[var(--line)] dark:bg-[var(--pane)] dark:text-[var(--blue)]",
  },
  {
    step: "2",
    duration: "~10 min",
    title: "Interactive model you manipulate",
    body: "Beside your tutor sits a clean, live visual model. Adjust everyday numbers yourself and watch cash flows, compounding, or company value respond right away.",
    example: "Example: Drag annual return from 7% to 10% and watch 20 years of growth double.",
    icon: SlidersHorizontal,
    iconTone:
      "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink dark:border-[var(--line)] dark:bg-[var(--pane)] dark:text-[var(--blue)]",
  },
  {
    step: "3",
    duration: "~5 min",
    title: 'Tap "I don\'t understand" for a simpler angle',
    body: "Whenever an idea feels heavy, tap one button. Your tutor drops the technical language and switches to a warm everyday analogy — like running a neighborhood coffee shop.",
    example: "You stay in control of the pace — never rushed, never talked down to.",
    icon: HelpCircle,
    iconTone:
      "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink dark:border-[var(--line)] dark:bg-[var(--pane)] dark:text-[var(--blue)]",
  },
  {
    step: "4",
    duration: "~6 min",
    title: "Real exam check with instant feedback",
    body: "Wrap up with real post-class questions from Prof. Damodaran's NYU Stern exams. Score 75% or higher to unlock the next lesson, or jump straight back to any idea you missed.",
    example: "Every answer explains why — so confidence comes from real understanding.",
    icon: Award,
    iconTone:
      "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink dark:border-[var(--line)] dark:bg-[var(--pane)] dark:text-[var(--blue)]",
  },
] as const;

export default function HowItWorksPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();

  const heroStats: readonly PageHeroStat[] = [
    {
      label: "Courses",
      value: String(totalCourses),
      detail: "Complete NYU Stern sequence from Accounting to Business Life Cycles",
    },
    {
      label: "Guided Lessons",
      value: String(totalLessons),
      detail: "Bite-sized ~25-minute lessons in clear order",
    },
    {
      label: "Exam Questions",
      value: "559",
      detail: "Real post-class NYU Stern mastery checks with explanations",
    },
    {
      label: "Course Grounding",
      value: "100%",
      detail: "Every explanation comes directly from Prof. Damodaran's course notes",
    },
  ];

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
            stats={heroStats}
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: "/learn/accounting",
              showBars: true,
            }}
            secondaryAction={{
              label: `Browse the ${totalCourses} courses`,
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
                <p className="text-[12.5px] font-medium text-[var(--muted)]">
                  Inside One 25-Minute Lesson
                </p>
                <h2
                  id="lesson-walkthrough-heading"
                  className="mt-2.5 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                >
                  Four calm beats from first question to real confidence.
                </h2>
                <p className="mt-3 text-[16px] leading-[1.58] text-[var(--ink-2)]">
                  Every lesson follows the same steady, predictable rhythm — so you can finish a
                  complete finance concept over morning coffee without feeling overwhelmed.
                </p>
              </div>

              <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
                {LESSON_BEATS.map(({ step, duration, title, body, example, icon: Icon, iconTone }) => (
                  <li
                    key={step}
                    className="flex flex-col justify-between gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--raised)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[var(--shadow-card-subtle)] sm:p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${iconTone}`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.9} />
                        </span>
                        <span className="font-mono text-[12px] tabular-nums text-[var(--muted)]">
                          Step {step} · {duration}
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

          {/* ── SECTION 3: INTERACTIVE HONESTY DEMO ─────────────────────── */}
          <HonestyDemo showHowItWorksLink={false} headingLevel="h2" />

          {/* ── SECTION 4: ABOUT PROF. DAMODARAN & NYU STERN + CALM CTA ─── */}
          <ClosingCtaBand
            eyebrow="About the Curriculum"
            headingSize="editorial"
            title="Built on Prof. Aswath Damodaran's NYU Stern teaching."
            description={
              <>
                <p>
                  Known worldwide as the &ldquo;Dean of Valuation,&rdquo; Professor Aswath Damodaran
                  has taught corporate finance and valuation at New York University&apos;s Stern
                  School of Business for over four decades — earning NYU Stern&apos;s Professor of
                  the Year award multiple times.
                </p>
                <p>
                  For years, he has generously published his class lectures, slides, and post-class
                  exams openly for learners everywhere. Diversified brings those {totalCourses}{" "}
                  courses together in clear order — pairing his explanations with interactive
                  visuals and a personal finance tutor that stays faithful to his teaching.
                </p>
              </>
            }
            note={
              <>
                <GraduationCap
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--blue)]"
                  aria-hidden="true"
                />
                <span>
                  Independent financial education only — never stock tips, market predictions, or
                  personal investment advice. Free to start · Sign in with Google.
                </span>
              </>
            }
            primaryAction={{
              label: "Start Course 1: Accounting",
              href: "/learn/accounting",
              showBars: true,
            }}
            secondaryAction={{
              label: `Explore all ${totalLessons} lessons`,
              href: "/curriculum",
            }}
          />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
