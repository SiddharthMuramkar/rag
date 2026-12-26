import Link from "next/link";
import type { CSSProperties } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  FileText,
  Scale,
  TrendingUp,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { HERO } from "@/copy/glass/landing";
import type { StepLesson } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  COURSE_STATS,
  courseJourneyHref,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
} from "@/lib/curriculum/courseCatalog";
import { ClosingCtaBand } from "./ClosingCtaBand";
import { GoldenLoopStrip } from "./GoldenLoopStrip";
import { HeroStoryShowcase } from "./hero/HeroStoryShowcase";
import { ProductManifesto } from "./ProductManifesto";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

interface EverydaySkill {
  title: string;
  body: string;
  icon: LucideIcon;
  tone: string;
}

const EVERYDAY_SKILLS: readonly EverydaySkill[] = [
  {
    title: "Read company reports with confidence",
    body: "Tell the difference between real cash in the bank and accounting illusions before trusting an earnings headline or financial news clip.",
    icon: FileText,
    tone: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  },
  {
    title: "Know what a business is actually worth",
    body: "Stop guessing from stock charts or hot tips. Connect a company's real-world story, growth, and cash flows to a fair price.",
    icon: Scale,
    tone: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
  },
  {
    title: "Weigh risk, debt, and long-term choices",
    body: "Understand borrowing, interest rates, inflation, and compounding when judging a business loan, major purchase, or retirement plan.",
    icon: TrendingUp,
    tone: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
  },
  {
    title: "Choose an investing approach backed by evidence",
    body: "See what decades of market data actually say about value, growth, momentum, and low-cost indexing — and avoid costly mistakes.",
    icon: Compass,
    tone: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  },
] as const;

const GRADUATION_COMPETENCIES: readonly string[] = [
  "Read any company's financial statements and separate real cash from accounting noise.",
  "Tell whether a business or stock is priced fairly, cheaply, or optimistically based on its fundamentals.",
  "Evaluate loans, projects, and long-term savings using time value of money, inflation, and real risk.",
  "Judge whether leadership is investing wisely, borrowing safely, and returning cash responsibly.",
  "Choose a calm investing philosophy backed by evidence that fits your time horizon and temperament.",
] as const;

export interface LandingPageProps {
  /** Primary lesson for visitors to explore inside the hero showcase. */
  tried?: StepLesson;
  /** Additional real lessons whose interactive pictures populate the hero showcase tabs. */
  showcaseLessons?: readonly StepLesson[];
}

export function LandingPage({ tried, showcaseLessons }: LandingPageProps = {}) {
  const firstCourse = COURSE_CATALOG[0];
  const [eyebrowLead, ...eyebrowRest] = HERO.eyebrow.split(" · ");
  const eyebrowSuffix = eyebrowRest.length > 0 ? `· ${eyebrowRest.join(" · ")}` : "";

  const includedHighlights = [
    `All ${COURSE_STATS.courses} structured finance courses in clear order`,
    `${COURSE_STATS.lessons} guided lessons of ${COURSE_STATS.stepsPerLesson} steps (${COURSE_STATS.pictures} interactive pictures)`,
    `${COURSE_STATS.tests} five-question short tests (${COURSE_STATS.questions} questions, ${COURSE_STATS.professorQuestions} Prof. Damodaran's own)`,
    "Progress saved automatically across devices",
  ] as const;

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          {/* ── PANE 1: HERO PITCH + AUTO-SCROLLING LIQUID GLASS STORY ───── */}
          <section
            aria-label="Diversified overview"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(1rem,1.4vw,1.25rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <VisionPill href={HOW_IT_WORKS_HREF}>
                {eyebrowLead}
                {eyebrowSuffix ? (
                  <>
                    {" "}
                    <span className="max-[479px]:sr-only">{eyebrowSuffix}</span>
                  </>
                ) : null}
              </VisionPill>

              <div className="mt-3 grid grid-cols-1 gap-y-6 min-[1101px]:grid-cols-12 min-[1101px]:items-start min-[1101px]:gap-x-10">
                <div className="min-w-0 min-[1101px]:col-span-6">
                  <h1
                    className="rex-stagger-in font-display text-[clamp(2rem,3.8vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-[var(--ink)] [text-wrap:balance]"
                    style={staggerStyle(0)}
                  >
                    <span className="block">{HERO.titleLines[0]}</span>
                    <span className="block">{HERO.titleLines[1]}</span>
                  </h1>
                </div>

                <div className="flex flex-col items-start min-[1101px]:col-span-6">
                  <p
                    className="rex-stagger-in max-w-[62ch] text-[15.5px] leading-[1.55] tracking-[-0.006em] [text-wrap:balance] text-[var(--ink-2)] min-[761px]:text-[16px]"
                    style={staggerStyle(1)}
                  >
                    Step-by-step interactive courses built on Prof. Aswath Damodaran&apos;s public
                    finance curriculum, designed for everyday learners. Plain-English explanations,
                    hands-on visuals, and Prof. Damodaran&apos;s practice questions — zero finance
                    background needed.
                  </p>

                  <div className="rex-cta-group rex-stagger-in mt-3" style={staggerStyle(2)}>
                    <StudioPillLink href={FIRST_LESSON_HREF} variant="primary" showBars>
                      Start Course 1:{" "}
                      <span data-course-content="">{firstCourse?.title ?? "Accounting"}</span>
                    </StudioPillLink>
                    <StudioPillLink href={CURRICULUM_HREF} variant="secondary">
                      Browse the {COURSE_STATS.courses} courses
                    </StudioPillLink>
                  </div>

                  <p
                    className="rex-stagger-in mt-2 text-[13px] font-medium text-[var(--muted)]"
                    style={staggerStyle(3)}
                  >
                    {COURSE_STATS.courses} courses · {COURSE_STATS.lessons} lessons of{" "}
                    {COURSE_STATS.stepsPerLesson} steps · {COURSE_STATS.tests} short tests
                  </p>
                </div>
              </div>
            </div>
          </section>

          <div className="rex-pane rex-wallpaper-hero px-3 py-4 sm:px-6 sm:py-6 lg:px-[var(--pane-inset)] lg:py-4">
            <HeroStoryShowcase tried={tried} showcaseLessons={showcaseLessons} />
          </div>

          {/* ── PANE 2: WHY LEARN FINANCE & EVERYDAY SKILLS ──────────────── */}
          <section
            aria-labelledby="why-finance-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2rem,3.4vw,3rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="max-w-[48rem]">
                <p className="text-[12.5px] font-medium text-[var(--muted)]">Why Learn Finance</p>
                <h2
                  id="why-finance-heading"
                  className="mt-2.5 font-display text-[clamp(26px,3vw,38px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                >
                  Finance isn&apos;t just for Wall Street. It&apos;s how the world around you works.
                </h2>
                <p className="mt-3 text-[15.5px] leading-[1.58] text-[var(--ink-2)]">
                  Whether you run a business, invest your savings, manage a team budget, or simply
                  want to read financial news without feeling lost — knowing how money, risk, and
                  value work sharpens decisions you make every day.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {EVERYDAY_SKILLS.map(({ title, body, icon: Icon, tone }) => (
                  <article
                    key={title}
                    className="flex items-start gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:p-5"
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border ${tone}`}
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-[18.5px] font-semibold leading-[1.25] tracking-[-0.018em] text-[var(--ink)]">
                        {title}
                      </h3>
                      <p className="mt-1.5 text-[14.5px] leading-[1.58] text-[var(--ink-2)]">
                        {body}
                      </p>
                    </div>
                  </article>
                ))}
              </div>

              {/* Calm "Is this for me?" Reassurance Strip */}
              <div className="mt-6 flex flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-5 py-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                  >
                    <UserCheck className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <p className="text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
                    <strong className="font-semibold text-[var(--ink)]">Is this for me?</strong>{" "}
                    Zero math or finance prerequisites required. Built for curious beginners,
                    founders, managers, and everyday investors — every lesson builds gently on the
                    one before it.
                  </p>
                </div>
                <Link
                  href={FIRST_LESSON_HREF}
                  className="group relative inline-flex max-[899px]:min-h-11 shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-75 after:content-[''] after:absolute after:-inset-y-3 after:inset-x-0"
                >
                  <span>Try Lesson 1</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </section>

          {/* ── PANE 3: WHY DIVERSIFIED + HONESTY DEMO (#how-it-works) ──── */}
          <ProductManifesto id="how-it-works" />

          {/* ── PANE 4: ACTIVE LEARNING, TESTED AT EVERY STEP ────────────── */}
          <GoldenLoopStrip />

          {/* ── PANE 5: 7-COURSE ROADMAP & GRADUATION COMPETENCIES ───────── */}
          <section
            aria-labelledby="roadmap-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2rem,3.4vw,3rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
                <div className="max-w-[44rem]">
                  <p className="text-[12.5px] font-medium text-[var(--muted)]">
                    Complete {COURSE_STATS.courses}-Course Path
                  </p>
                  <h2
                    id="roadmap-heading"
                    className="mt-2.5 font-display text-[clamp(26px,3vw,38px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                  >
                    Seven courses, in order. From day one to real fluency.
                  </h2>
                </div>

                <Link
                  href={CURRICULUM_HREF}
                  className="lg-btn-glass group h-[38px] max-[899px]:h-11 gap-2 px-4 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-y-1.5 after:inset-x-0"
                >
                  <span>Explore all {COURSE_STATS.lessons} lessons</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </Link>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* 7-Course Numbered Roadmap — Course 7 spans full width as capstone */}
                <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
                  {COURSE_CATALOG.map((course, index) => {
                    const isCapstone = index === COURSE_CATALOG.length - 1;
                    return (
                      <li key={course.slug} className={cn(isCapstone && "sm:col-span-2")}>
                        <Link
                          href={courseJourneyHref(course.slug)}
                          className="group flex h-full flex-col justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] transition-[border-color,box-shadow,transform] duration-[180ms] ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_8px_24px_-12px_rgba(24,29,22,0.16)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] dark:hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.09),0_10px_28px_-12px_rgba(0,0,0,0.55)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--muted)]">
                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
                                  {course.order}
                                </span>
                                <span>
                                  Course {course.order}
                                  {isCapstone ? " · Capstone" : ""}
                                </span>
                              </span>
                              <span className="font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                                {course.lessonCount} lessons
                                {course.testCount > 0 ? ` · ${course.testCount} tests` : ""}
                              </span>
                            </div>
                            <h3
                              data-course-content=""
                              className="mt-3 font-display text-[18.5px] font-semibold leading-[1.22] tracking-[-0.02em] text-[var(--ink)]"
                            >
                              {course.title}
                            </h3>
                            <p
                              data-course-content=""
                              className={cn(
                                "mt-1.5 text-[13.5px] leading-[1.55] text-[var(--ink-2)]",
                                isCapstone && "max-w-[66ch]",
                              )}
                            >
                              {course.tagline}
                            </p>
                          </div>

                          <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--muted)] transition-colors group-hover:text-[var(--ink)]">
                            <span>Open course</span>
                            <ArrowRight
                              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                              aria-hidden="true"
                            />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>

                {/* Concrete Graduation Competencies — sticky beside 7-course grid */}
                <aside
                  aria-label="What you will be able to do after completing all 7 courses"
                  className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-6 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] lg:sticky lg:top-[74px] lg:col-span-4"
                >
                  <p className="text-[12px] font-semibold text-fin-cash-ink">
                    Your finished toolkit
                  </p>
                  <h3 className="mt-1.5 font-display text-[21px] font-semibold leading-[1.2] tracking-[-0.022em] text-[var(--ink)]">
                    When you finish, you will be able to&hellip;
                  </h3>

                  <ul className="mt-5 flex flex-col gap-3.5">
                    {GRADUATION_COMPETENCIES.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                        >
                          <Check className="h-3 w-3" strokeWidth={2.5} />
                        </span>
                        <span className="text-[14px] leading-[1.52] text-[var(--ink-2)]">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            </div>
          </section>

          {/* ── PANE 6: UNIFIED OBSIDIAN CLOSING CTA BAND ────────────────── */}
          <ClosingCtaBand
            ariaLabel="Getting started"
            eyebrow="Start from zero · Sign in with Google"
            eyebrowHref={JOURNEY_HREF}
            title="Start Lesson 1 today."
            titleGradient="No finance background required."
            description={
              <p>
                Prof. Aswath Damodaran&apos;s public finance curriculum distilled into{" "}
                {COURSE_STATS.courses} structured courses, {COURSE_STATS.lessons} guided lessons of{" "}
                {COURSE_STATS.stepsPerLesson} steps, and {COURSE_STATS.tests} short tests — sign in
                with Google to save your progress as you go.
              </p>
            }
            highlights={includedHighlights}
            primaryAction={{
              label: `Start Course 1: ${firstCourse?.title ?? "Accounting"}`,
              href: FIRST_LESSON_HREF,
              showBars: true,
            }}
            secondaryAction={{
              label: "Browse the full curriculum",
              href: CURRICULUM_HREF,
            }}
          />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
