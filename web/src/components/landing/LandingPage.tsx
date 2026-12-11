import Link from "next/link";
import type { CSSProperties } from "react";
import {
  BookOpen,
  Calculator,
  Columns2,
  FileSpreadsheet,
  GitBranch,
  GraduationCap,
  Grid2x2,
  Layers,
  PlayCircle,
  Sigma,
} from "lucide-react";
import {
  ClosingBrandMark,
  DiversifiedAppMark,
  DiversifiedLogo,
  StudioDeviceIcon,
  StudioPillLink,
  VisionPill,
} from "@/components/brand/BrandMark";
import { CALCULATOR_PRESET_NAMES, WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { ArchitecturePairRow } from "./ArchitecturePairRow";
import { CurriculumBoard } from "./CurriculumBoard";
import { HeroStudioPreview } from "./HeroStudioPreview";
import { PrimitivesShowcase } from "./PrimitivesShowcase";
import { SiteHeader } from "./SiteHeader";

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

const CAPABILITY_PILLS = [
  { label: "RAG Tutor", icon: BookOpen, href: "#how-it-works" },
  { label: "WACC & DCF", icon: Calculator, href: "#widgets" },
  { label: "Sensitivity", icon: Grid2x2, href: "#widgets" },
  { label: "Slide Deck", icon: Layers, href: "#toolkit" },
  { label: "Quiz Engine", icon: GraduationCap, href: "#toolkit" },
  { label: "Life Cycle", icon: GitBranch, href: "/learn/corporate-life-cycle" },
] as const;

const TOOLKIT_ITEMS = [
  {
    title: "Valuation Calculators",
    body: `${CALCULATOR_PRESET_NAMES.length} live engines (WACC, CAPM Beta, DCF Terminal Value, NPV/IRR, Debt Trade-Off, TVM PV/FV, Bond Valuation, FCFF Reinvestment, Custom) with scenario follow-ups.`,
    icon: Calculator,
    accent: "#8ab0ff",
  },
  {
    title: "Sensitivity Matrices",
    body: "Two-way WACC vs. terminal growth heatmaps spotlighting the base case and convexity.",
    icon: Grid2x2,
    accent: "#b080f6",
  },
  {
    title: "Formula Breakdowns",
    body: "Publication-grade KaTeX equations paired with explicit variable and unit ledgers.",
    icon: Sigma,
    accent: "#ff8b5d",
  },
  {
    title: "Post-Class Quizzes",
    body: "Real Damodaran drills with instant grading, rationales, and one-click Explain Further prompts.",
    icon: GraduationCap,
    accent: "#3dd68c",
  },
  {
    title: "Corporate Life Cycle Map",
    body: "Six-stage company evolution linking financing mix, cash flow, and valuation levers.",
    icon: GitBranch,
    accent: "#e070b4",
  },
  {
    title: "Financial Comparison Tables",
    body: "Tabular-nums sheets comparing FCFF vs. FCFE, ratings spreads, and accounting reconciliations.",
    icon: FileSpreadsheet,
    accent: "#8ab0ff",
  },
  {
    title: "Slide Decks & Excerpts",
    body: "Browse cited course slide renders with stepping and side-by-side retrieved excerpt comparison.",
    icon: Columns2,
    accent: "#b080f6",
  },
  {
    title: "Timestamped Lectures",
    body: "Video deep links paired with citation cards whose Inspect action jumps directly to the source chunk.",
    icon: PlayCircle,
    accent: "#3dd68c",
  },
] as const;

const CAPABILITY_PILL_CLASS =
  "inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-[13px] font-medium leading-none text-[var(--ink-2)] transition-[background-color,color,border-color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] sm:py-2";

export function LandingPage() {
  // The course-first frame (v2 SPEC 9.1): the counts and the two ends of the path are the curriculum's own.
  const totalCourses = COURSE_MODULES.length;
  const totalUnits = getTotalUnitCount();
  const firstCourse = COURSE_MODULES[0];
  const lastCourse = COURSE_MODULES[COURSE_MODULES.length - 1];

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          {/* ── PANE 1A: HERO EDITORIAL PITCH PANE ───────────────────────── */}
          <section
            aria-label="Diversified overview"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4.25rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              {/* Top Brand + Eyebrow Row */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <DiversifiedLogo orientation="vertical" compact />

                <div className="flex flex-wrap items-center gap-2.5">
                  <VisionPill href="#curriculum">
                    {totalCourses} classes · {totalUnits} lessons · one path
                  </VisionPill>
                  <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none tracking-[0.02em] text-[var(--muted)]">
                    RAG Tutor + A2UI v1.0
                  </span>
                </div>
              </div>

              {/* 12-Col Hero Headline + Pitch Row */}
              <div className="mt-8 grid grid-cols-1 gap-y-7 min-[1101px]:grid-cols-12 min-[1101px]:items-end min-[1101px]:gap-x-6">
                <div className="@container min-w-0 min-[1101px]:col-span-7">
                  <h1
                    className="rex-stagger-in font-display text-[clamp(3.25rem,15cqi,7.5rem)] font-semibold leading-[0.92] tracking-[-0.041em] text-[var(--ink)]"
                    style={staggerStyle(0)}
                  >
                    <span className="block">Master finance,</span>
                    <span className="block">interactively.</span>
                  </h1>
                </div>

                <div className="flex flex-col items-start min-[1101px]:col-span-5">
                  <p
                    className="rex-stagger-in text-[18px] leading-[1.48] tracking-[-0.014em] text-[var(--ink-2)] min-[761px]:text-[20px]"
                    style={staggerStyle(1)}
                  >
                    One guided path through {totalCourses} Damodaran classes, from {firstCourse.title} to{" "}
                    {lastCourse.title}: a grounded tutor on the left, a live widget on the right, and a Mastery
                    Test that opens the next lesson.
                  </p>

                  <div className="mt-6 rex-cta-group rex-stagger-in" style={staggerStyle(2)}>
                    <StudioPillLink href="/learn" variant="primary" showBars>
                      Start learning
                    </StudioPillLink>
                    <StudioPillLink href="#curriculum" variant="secondary">
                      See the {totalCourses}-class path
                    </StudioPillLink>
                  </div>

                  <div
                    className="rex-stagger-in mt-4 text-[13.5px] leading-[1.4]"
                    style={staggerStyle(3)}
                  >
                    <p className="font-medium text-[var(--ink)]">
                      {totalCourses} classes · {totalUnits} lessons · one path, in order
                    </p>
                    <p className="text-[var(--muted)]">
                      Grounded RAG answers + {WIDGET_NAMES.length} live A2UI widgets. Local progress
                      saved.
                    </p>
                  </div>
                </div>
              </div>

              {/* Quiet Capability Quick-Jump Pill Rail */}
              <div className="mt-8 border-t border-[var(--rule)] pt-6">
                <nav
                  aria-label="Core studio capabilities"
                  className="flex flex-wrap items-center gap-2"
                >
                  {CAPABILITY_PILLS.map(({ label, icon: Icon, href }) =>
                    href.startsWith("/") ? (
                      <Link key={label} href={href} className={CAPABILITY_PILL_CLASS}>
                        <Icon
                          className="h-[15px] w-[15px] shrink-0"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </Link>
                    ) : (
                      <a key={label} href={href} className={CAPABILITY_PILL_CLASS}>
                        <Icon
                          className="h-[15px] w-[15px] shrink-0"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </a>
                    ),
                  )}
                </nav>
              </div>
            </div>
          </section>

          {/* ── PANE 1B: ATMOSPHERIC WALLPAPER GLASS STUDIO STAGE PANE ───── */}
          <div className="rex-pane rex-wallpaper-hero px-3 py-6 sm:px-6 sm:py-10 lg:px-[var(--pane-inset)] lg:py-12">
            <HeroStudioPreview />
          </div>

          {/* ── PANE 2: DARK-SCOPED PRIMITIVES & SVG CHAIN PANE ──────────── */}
          <PrimitivesShowcase />

          {/* ── PANE 3: 2-UP SUBGRID ARCHITECTURE & WIDGET EXPLORER ROW ──── */}
          <ArchitecturePairRow />

          {/* ── PANE 4: DARK-SCOPED STUDIO TOOLKIT ICON GRID ─────────────── */}
          <section
            id="toolkit"
            aria-label="Complete studio toolkit"
            className="rex-pane scoped-capsules scroll-mt-[72px] px-[var(--pane-inset)] py-[clamp(3rem,5.5vw,4.75rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              {/* Header Row */}
              <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
                <div className="max-w-[48rem]">
                  <VisionPill href="/learn">Complete Studio Toolkit</VisionPill>

                  <div className="rex-lead-in mt-5 font-display text-[clamp(24px,3vw,34px)] leading-[1.22] tracking-[-0.028em] text-[#a7aea4]">
                    <h2 className="rex-lead-head font-display text-[clamp(24px,3vw,34px)] font-medium tracking-[-0.028em] text-[#ececea]">
                      Every finance model you need, rendered on demand.
                    </h2>
                    <p className="font-normal">
                      When an explanation calls for valuation math, sensitivity convexity, cited
                      slides, or practice drills, the tutor mounts interactive A2UI v1.0 widgets
                      directly in the right pane.
                    </p>
                  </div>
                </div>

                <StudioDeviceIcon size={52} className="hidden sm:inline-block" />
              </div>

              {/* 4x2 Minimal 1px-Stroke Icon Matrix */}
              <ul className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {TOOLKIT_ITEMS.map(({ title, body, icon: Icon, accent }) => (
                  <li key={title} className="flex flex-col items-start">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-white/[0.10] bg-white/[0.04]"
                    >
                      <Icon
                        className="h-[18px] w-[18px]"
                        strokeWidth={1.35}
                        style={{ color: accent }}
                      />
                    </span>
                    <h3 className="mt-4 font-display text-[17.5px] font-medium leading-[1.25] tracking-[-0.018em] text-[#ececea]">
                      {title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.55] text-[#a7aea4]">{body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* ── PANE 5: 7-CLASS SEQUENTIAL JOURNEY BOARD PANE ────────────── */}
          <div className="rex-curriculum-pane">
            <CurriculumBoard />
          </div>

          {/* ── PANE 6: OBSIDIAN DARK-SCOPED CLOSING LAUNCH PANE ─────────── */}
          <section
            aria-label="Start learning call to action"
            className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3.75rem,7vw,6.25rem)]"
          >
            {/* Subtle top iridescent ambient hairline and radial glow */}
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

                <VisionPill href="/learn">Ready in your browser · No setup</VisionPill>

                <h2 className="mt-5 font-display text-[clamp(42px,6.8vw,96px)] font-semibold leading-[0.95] tracking-[-0.04em]">
                  <span className="block text-[#ececea]">Stop skimming slides.</span>
                  <span className="block bg-[linear-gradient(135deg,#8ab0ff,#b080f6_52%,#e070b4)] bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                    Start modeling finance.
                  </span>
                </h2>

                <div className="mt-8 rex-cta-group">
                  <StudioPillLink href="#curriculum" variant="secondary">
                    See the {totalCourses}-class path
                  </StudioPillLink>
                  <StudioPillLink href="/learn" variant="primary" mirror showBars>
                    Start your journey
                  </StudioPillLink>
                </div>
              </div>

              <ClosingBrandMark className="hidden lg:block" />
            </div>
          </section>
        </div>
      </main>

      {/* ── DUAL-TIER EDITORIAL + SINGLE-ROW JETBRAINS MONO FOOTER ───────── */}
      <footer className="px-[var(--pane-gap)] pb-6 pt-0">
        <div className="rex-pane px-[var(--pane-inset)] py-12 lg:py-14">
          <div className="mx-auto w-full max-w-[1240px]">
            <h2 className="sr-only">Site navigation</h2>
            {/* Upper 12-Col Editorial Grid */}
            <div className="grid grid-cols-1 gap-10 min-[1101px]:grid-cols-12">
              {/* Brand Column */}
              <div className="flex flex-col gap-5 min-[1101px]:col-span-4">
                <DiversifiedLogo orientation="vertical" compact />
                <p className="max-w-[300px] text-[14px] leading-[1.55] text-[var(--muted)]">
                  Systematic corporate finance and valuation education, grounded in Professor Aswath
                  Damodaran&apos;s public course archive.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-2)]">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#3dd68c]"
                      aria-hidden="true"
                    />
                    <span>RAG Pipeline · Grounded</span>
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-2)]">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#b080f6]"
                      aria-hidden="true"
                    />
                    <span>A2UI Engine · {WIDGET_NAMES.length} Widgets</span>
                  </span>
                </div>
              </div>

              {/* 4 Structured Link Columns */}
              <nav
                aria-label="Footer"
                className="grid grid-cols-2 gap-8 min-[641px]:grid-cols-4 min-[1101px]:col-span-8"
              >
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">Foundations</h3>
                  <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                    <li>
                      <Link
                        href="/learn/accounting"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Accounting 101
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/statistics"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Statistics 101
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/foundations-of-finance"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Foundations of Finance
                      </Link>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">Corporate Finance</h3>
                  <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                    <li>
                      <Link
                        href="/learn/corporate-finance"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Corporate Finance
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/corporate-finance?lesson=cf-04-cost-of-debt-and-wacc"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Cost of Capital &amp; WACC
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/corporate-finance?lesson=cf-05-investment-returns-npv-irr"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        NPV &amp; IRR
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/corporate-finance?lesson=cf-08-dividend-policy-returning-cash"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Dividend Policy
                      </Link>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">Valuation &amp; Investing</h3>
                  <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                    <li>
                      <Link
                        href="/learn/valuation"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Valuation
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/investment-philosophies"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Investment Philosophies
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/corporate-life-cycle"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        The Corporate Life Cycle
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/learn/valuation?lesson=val-08-real-options-synergy-acquisitions"
                        className="transition-colors hover:text-[var(--ink)]"
                      >
                        Real Options &amp; Acquisitions
                      </Link>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">Studio</h3>
                  <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                    <li>
                      <Link href="/learn" className="transition-colors hover:text-[var(--ink)]">
                        Your {totalCourses}-Class Journey
                      </Link>
                    </li>
                    <li>
                      <a href="#curriculum" className="transition-colors hover:text-[var(--ink)]">
                        Curriculum Board
                      </a>
                    </li>
                    <li>
                      <a href="#widgets" className="transition-colors hover:text-[var(--ink)]">
                        A2UI Widget Catalog
                      </a>
                    </li>
                    <li>
                      <a href="#how-it-works" className="transition-colors hover:text-[var(--ink)]">
                        Two-Pane Pedagogy
                      </a>
                    </li>
                  </ul>
                </div>
              </nav>
            </div>

            {/* Bottom Single-Row JetBrains Mono Hairline Bar */}
            <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-5 font-mono text-[12px] text-[var(--muted)]">
              <p>Diversified · Interactive Finance &amp; Valuation Tutor</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <span className="tabular-nums">
                  {totalCourses} Classes · {totalUnits} Lessons
                </span>
                <span className="text-[var(--ink-2)]">diversified.study</span>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
