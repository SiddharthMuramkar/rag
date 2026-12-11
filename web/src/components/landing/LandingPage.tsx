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
import {
  ClosingBrandMark,
  DiversifiedAppMark,
  DiversifiedLogo,
  StudioPillLink,
  VisionPill,
} from "@/components/brand/BrandMark";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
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

const PLAIN_COURSE_TAKEAWAYS: Readonly<Record<string, string>> = {
  accounting:
    "Read income statements, balance sheets, and cash flows without getting fooled by accounting illusions.",
  statistics:
    "Understand averages, real market risk, and why rare crashes happen far more often than people expect.",
  "foundations-of-finance":
    "Master the time value of money, compounding, inflation, and how bonds and stocks are priced.",
  "corporate-finance":
    "Judge how companies invest cash, borrow safely, and decide how much money to return to owners.",
  valuation:
    "Turn any company's real-world story into an honest estimate of what the business is worth.",
  "investment-philosophies":
    "Compare value, growth, momentum, and index investing against decades of real evidence and costs.",
  "corporate-life-cycle":
    "Put everything together to judge any company at its real stage, from young start-up to mature leader.",
};

const GRADUATION_COMPETENCIES: readonly string[] = [
  "Read any company's financial statements and separate real cash from accounting noise.",
  "Tell whether a business or stock is priced fairly, cheaply, or optimistically based on its fundamentals.",
  "Evaluate loans, projects, and long-term savings using time value of money, inflation, and real risk.",
  "Judge whether leadership is investing wisely, borrowing safely, and returning cash responsibly.",
  "Choose a calm, evidence-backed investing philosophy that fits your time horizon and temperament.",
] as const;

const INCLUDED_HIGHLIGHTS: readonly string[] = [
  "All 7 NYU Stern courses in clear order",
  "45 interactive ~25-minute lessons",
  "559 real exam questions with explanations",
  "Progress saved automatically across devices",
] as const;

export function LandingPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalLessons = getTotalUnitCount();
  const firstCourse = COURSE_MODULES[0];

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          {/* ── PANE 1: HERO PITCH + AUTO-SCROLLING LIQUID GLASS STORY ───── */}
          <section
            aria-label="Diversified overview"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4.25rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <DiversifiedLogo orientation="vertical" compact />
                <VisionPill href="/curriculum">
                  Prof. Aswath Damodaran&apos;s NYU Stern Curriculum · Made Interactive
                </VisionPill>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-y-7 min-[1101px]:grid-cols-12 min-[1101px]:items-end min-[1101px]:gap-x-8">
                <div className="@container min-w-0 min-[1101px]:col-span-7">
                  <h1
                    className="rex-stagger-in font-display text-[clamp(3rem,13.5cqi,6.75rem)] font-semibold leading-[0.94] tracking-[-0.04em] text-[var(--ink)]"
                    style={staggerStyle(0)}
                  >
                    <span className="block">Understand money,</span>
                    <span className="block">business, and value.</span>
                  </h1>
                </div>

                <div className="flex flex-col items-start min-[1101px]:col-span-5">
                  <p
                    className="rex-stagger-in text-[17.5px] leading-[1.52] tracking-[-0.012em] text-[var(--ink-2)] min-[761px]:text-[19.5px]"
                    style={staggerStyle(1)}
                  >
                    Step-by-step interactive courses built on NYU Stern&apos;s legendary finance
                    curriculum, designed for everyday learners. Plain-English explanations, hands-on
                    visuals, and real exam checks — zero finance background needed.
                  </p>

                  <div className="rex-cta-group rex-stagger-in mt-6" style={staggerStyle(2)}>
                    <StudioPillLink href="/learn/accounting" variant="primary" showBars>
                      Start Course 1: {firstCourse.title}
                    </StudioPillLink>
                    <StudioPillLink href="/curriculum" variant="secondary">
                      Browse the {totalCourses} courses
                    </StudioPillLink>
                  </div>

                  <p
                    className="rex-stagger-in mt-4 text-[13.5px] font-medium text-[var(--muted)]"
                    style={staggerStyle(3)}
                  >
                    {totalCourses} courses · {totalLessons} bite-sized lessons · ~25 min each
                  </p>
                </div>
              </div>
            </div>
          </section>

          <div className="rex-pane rex-wallpaper-hero px-3 py-6 sm:px-6 sm:py-10 lg:px-[var(--pane-inset)] lg:py-12">
            <HeroStoryShowcase />
          </div>

          {/* ── PANE 2: WHY LEARN FINANCE & EVERYDAY SKILLS ──────────────── */}
          <section
            aria-labelledby="why-finance-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="max-w-[48rem]">
                <VisionPill>Why Learn Finance</VisionPill>
                <h2
                  id="why-finance-heading"
                  className="mt-4 font-display text-[clamp(28px,3.8vw,46px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                >
                  Finance isn&apos;t just for Wall Street. It&apos;s how the world around you works.
                </h2>
                <p className="mt-3 text-[16.5px] leading-[1.58] text-[var(--ink-2)]">
                  Whether you run a business, invest your savings, manage a team budget, or simply
                  want to read financial news without feeling lost — knowing how money, risk, and
                  value work sharpens decisions you make every day.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {EVERYDAY_SKILLS.map(({ title, body, icon: Icon, tone }) => (
                  <article
                    key={title}
                    className="flex items-start gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6"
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
              <div className="mt-6 flex flex-col gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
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
                  href="/learn/accounting"
                  className="inline-flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-75"
                >
                  <span>Try Lesson 1</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          {/* ── PANE 3: WHY DIVERSIFIED VS. CHATGPT & YOUTUBE + HONESTY ─── */}
          <ProductManifesto />

          {/* ── PANE 4: ACTIVE LEARNING, TESTED AT EVERY STEP ────────────── */}
          <GoldenLoopStrip />

          {/* ── PANE 5: 7-COURSE ROADMAP & GRADUATION COMPETENCIES ───────── */}
          <section
            aria-labelledby="roadmap-heading"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
                <div className="max-w-[44rem]">
                  <VisionPill href="/curriculum">Complete 7-Course Path</VisionPill>
                  <h2
                    id="roadmap-heading"
                    className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
                  >
                    Seven courses, in order. From day one to real fluency.
                  </h2>
                </div>

                <Link
                  href="/curriculum"
                  className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--ink-2)] transition-[border-color,background-color,color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
                >
                  <span>Explore all {totalLessons} lessons</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </Link>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                {/* 7-Course Numbered Roadmap */}
                <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
                  {COURSE_MODULES.map((course) => (
                    <li key={course.slug}>
                      <Link
                        href={`/learn/${course.slug}`}
                        className="group flex h-full flex-col justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 transition-[border-color,box-shadow] duration-150 hover:border-[var(--line-strong)] hover:shadow-xs motion-reduce:transition-none"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--muted)]">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
                                {course.order}
                              </span>
                              <span>Course {course.order}</span>
                            </span>
                            <span className="font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                              {course.units.length} lessons · ~{course.estimatedHours}
                            </span>
                          </div>
                          <h3 className="mt-3 font-display text-[18.5px] font-semibold leading-[1.22] tracking-[-0.02em] text-[var(--ink)]">
                            {course.title}
                          </h3>
                          <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                            {PLAIN_COURSE_TAKEAWAYS[course.slug] ?? course.tagline}
                          </p>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--ink)] transition-opacity group-hover:opacity-75">
                          <span>Open course</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>

                {/* Concrete Graduation Competencies */}
                <aside
                  aria-label="What you will be able to do after completing all 7 courses"
                  className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-6 lg:col-span-4"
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

                  <div className="mt-6 border-t border-[var(--rule)] pt-4">
                    <Link
                      href="/curriculum"
                      className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-75"
                    >
                      <span>Explore all {totalLessons} lessons</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </aside>
              </div>
            </div>
          </section>

          {/* ── PANE 6: TRANSPARENT VALUE & CALM CLOSING CTA ─────────────── */}
          <section
            aria-label="Value and getting started"
            className="flex flex-col gap-[var(--pane-gap)]"
          >
            {/* Honest Value & Access Card */}
            <div className="rex-pane px-[var(--pane-inset)] py-[clamp(2rem,3.8vw,3.25rem)]">
              <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7">
                  <VisionPill>Clear, Honest Value</VisionPill>
                  <h2 className="mt-4 font-display text-[clamp(26px,3.2vw,38px)] font-semibold leading-[1.1] tracking-[-0.028em] text-[var(--ink)]">
                    MBA-level finance clarity — without the tuition or 200-hour slog.
                  </h2>
                  <p className="mt-3 max-w-[58ch] text-[15.5px] leading-[1.6] text-[var(--ink-2)]">
                    An NYU Stern MBA-level finance education distilled into ~22 focused hours —
                    instead of $80,000 tuition or 200+ hours of unguided videos. Free to start with
                    your email — no credit card required.
                  </p>
                </div>

                <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6 lg:col-span-5">
                  <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                    Included when you start
                  </p>
                  <ul className="mt-3.5 flex flex-col gap-2.5">
                    {INCLUDED_HIGHLIGHTS.map((item) => (
                      <li key={item} className="flex items-center gap-2.5 text-[14px] text-[var(--ink-2)]">
                        <Check
                          className="h-4 w-4 shrink-0 text-fin-cash-ink"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Closing CTA Band */}
            <div className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3.5rem,6.5vw,5.75rem)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(138,176,255,0.45)_26%,rgba(176,128,246,0.48)_52%,rgba(224,112,180,0.4)_76%,transparent)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[280px]"
                style={{
                  background:
                    "radial-gradient(60% 100% at 50% 0%, rgba(138, 176, 255, 0.14) 0%, rgba(176, 128, 246, 0.09) 42%, rgba(224, 112, 180, 0.04) 68%, transparent 100%)",
                }}
              />

              <div className="relative mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-12 lg:flex-row lg:items-center">
                <div className="max-w-[780px]">
                  <DiversifiedAppMark size={52} className="mb-6 lg:hidden" />

                  <VisionPill href="/learn">
                    Free to start · No credit card required
                  </VisionPill>

                  <h2 className="mt-5 font-display text-[clamp(38px,6.2vw,84px)] font-semibold leading-[1.06] tracking-[-0.036em]">
                    <span className="block text-[var(--ink)]">Start Lesson 1 today.</span>
                    <span className="block pb-[0.14em] -mb-[0.14em] bg-[linear-gradient(135deg,#8ab0ff,#b080f6_52%,#e070b4)] bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                      No finance background required.
                    </span>
                  </h2>

                  <div className="rex-cta-group mt-8">
                    <StudioPillLink href="/learn/accounting" variant="primary" mirror showBars>
                      Start Course 1: {firstCourse.title}
                    </StudioPillLink>
                    <StudioPillLink href="/curriculum" variant="secondary">
                      Browse the full curriculum
                    </StudioPillLink>
                  </div>
                </div>

                <ClosingBrandMark surface="glass" className="hidden lg:block" />
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
