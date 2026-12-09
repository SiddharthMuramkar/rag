import Link from "next/link";
import {
  BookOpen,
  Calculator,
  Check,
  Columns2,
  FileSpreadsheet,
  GitBranch,
  Grid2x2,
  GraduationCap,
  Layers,
  PlayCircle,
  ShieldCheck,
  Sigma,
} from "lucide-react";
import {
  ClosingBrandMark,
  DiversifiedBarsIcon,
  DiversifiedLogo,
  StudioDeviceIcon,
  swissButtonClass,
} from "@/components/brand/BrandMark";
import { getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { CurriculumBoard } from "./CurriculumBoard";
import { HeroStudioPreview } from "./HeroStudioPreview";
import { SiteHeader } from "./SiteHeader";

const ROSTER_ITEMS = [
  { label: "RAG Tutor", icon: BookOpen, href: "#how-it-works" },
  { label: "WACC & DCF", icon: Calculator, href: "#widgets" },
  { label: "Sensitivity", icon: Grid2x2, href: "#widgets" },
  { label: "Slide Deck", icon: Layers, href: "#widgets" },
  { label: "Quiz Engine", icon: GraduationCap, href: "#widgets" },
  { label: "Life Cycle", icon: GitBranch, href: "#widgets" },
] as const;

const PEDAGOGY_CELLS = [
  {
    title: "Strict grounding, honest refusals",
    body: "Every sentence traces back to indexed course slides, transcripts, or images. Off-corpus questions trigger a clean refusal instead of hallucinated formulas.",
    visual: (
      <div
        aria-hidden="true"
        className="flex h-[56px] items-center gap-2"
      >
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--blue)]" />
          100% cited
        </span>
        <span className="inline-flex items-center rounded-[6px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-1 font-mono text-[11px] text-[var(--muted)]">
          0 hallucinations
        </span>
      </div>
    ),
  },
  {
    title: "Four-stage transparent retrieval",
    body: "Watch each answer progress live through hybrid vector retrieval, neural reranking, grounded synthesis, and A2UI widget composition.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-1.5">
        {["01", "02", "03", "04"].map((n, i) => (
          <div key={n} className="flex items-center gap-1.5">
            <span
              className={
                i < 3
                  ? "inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--fill)] font-mono text-[10.5px] font-medium text-[var(--on-fill)]"
                  : "inline-flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--blue)] bg-[var(--blue-wash)] font-mono text-[10.5px] font-medium text-[var(--blue)]"
              }
            >
              {n}
            </span>
            {i < 3 ? <span className="h-px w-2.5 bg-[var(--line)]" /> : null}
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "Resizable two-pane studio",
    body: "Keep the conversation anchored on the left while live widgets and slides adapt fluidly on the right. Drag the center handle to any aspect ratio.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-2">
        <div className="flex h-10 w-28 items-center gap-1 rounded-[7px] border border-[var(--line)] bg-[var(--wash)] p-1">
          <div className="h-full w-[44%] rounded-[4px] border border-[var(--rule)] bg-[var(--paper)]" />
          <div className="h-4 w-[2px] rounded-full bg-[var(--blue)]" />
          <div className="h-full flex-1 rounded-[4px] border border-[var(--rule)] bg-[var(--paper)]" />
        </div>
        <span className="font-mono text-[11px] text-[var(--muted)]">45 · 55</span>
      </div>
    ),
  },
  {
    title: "Scope by course or media kind",
    body: "Filter retrieval down to a single Damodaran course or narrow specifically to slide decks, lecture transcripts, or visual chart descriptions.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center">
        <div className="inline-flex rounded-[6px] bg-[var(--track)] p-0.5 font-mono text-[11px]">
          <span className="rounded-[5px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 font-medium text-[var(--ink)]">
            All
          </span>
          <span className="px-2 py-1 text-[var(--muted)]">Slide</span>
          <span className="px-2 py-1 text-[var(--muted)]">Video</span>
          <span className="px-2 py-1 text-[var(--muted)]">Image</span>
        </div>
      </div>
    ),
  },
] as const;

const WIDGET_CELLS = [
  {
    title: "Valuation Calculators",
    body: "Six live financial engines — WACC, CAPM Beta, DCF Terminal Value, NPV/IRR, Debt Trade-Off, and Custom — with scenario follow-ups back to the tutor.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] flex-col justify-center gap-2">
        <div className="flex items-center justify-between font-mono text-[11px]">
          <span className="text-[var(--muted)]">WACC</span>
          <span className="font-semibold text-[var(--ink)]">8.42%</span>
        </div>
        <div className="h-[3px] w-full rounded-full bg-[var(--track)]">
          <div className="h-full w-2/3 rounded-full bg-[var(--ink)]" />
        </div>
      </div>
    ),
  },
  {
    title: "Sensitivity Matrices",
    body: "Two-way WACC vs. terminal growth heatmaps that spotlight the base case and reveal valuation convexity at a glance.",
    visual: (
      <div aria-hidden="true" className="grid h-[56px] w-28 grid-cols-4 gap-1 py-2">
        {[15, 25, 35, 50, 20, 40, 60, 30].map((opacity, i) => (
          <span
            key={i}
            className="rounded-[3px] border border-[var(--blue)]/25"
            style={{
              backgroundColor: `color-mix(in srgb, var(--blue) ${opacity}%, var(--paper))`,
            }}
          />
        ))}
      </div>
    ),
  },
  {
    title: "Formula Breakdowns",
    body: "Publication-grade KaTeX equations paired with clean variable ledgers so every symbol, unit, and assumption stays explicit.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center">
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-1.5 font-mono text-[12px] text-[var(--ink)]">
          <Sigma className="h-3.5 w-3.5 text-[var(--blue)]" />
          EV = FCFF / (r − g)
        </span>
      </div>
    ),
  },
  {
    title: "Post-Class Quizzes",
    body: "Interactive multiple-choice drills pulled from real Damodaran quizzes with instant grading, rationales, and one-click tutoring follow-ups.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] flex-col justify-center gap-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--ink)]">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] bg-[var(--positive)]/15 text-[var(--positive)]">
            <Check className="h-3 w-3" />
          </span>
          <span>Market value weights</span>
        </div>
        <div className="h-1.5 w-32 rounded-full bg-[var(--track)]" />
      </div>
    ),
  },
  {
    title: "Corporate Life Cycle Map",
    body: "Interactive six-stage company evolution from start-up to decline, linking financing mix, cash flow, and valuation levers.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((step) => (
          <span
            key={step}
            className={
              step === 4
                ? "h-2.5 w-6 rounded-full bg-[var(--ink)]"
                : "h-2.5 w-2.5 rounded-full bg-[var(--dim)]"
            }
          />
        ))}
      </div>
    ),
  },
  {
    title: "Financial Comparison Tables",
    body: "Tabular-nums comparison sheets with highlighted focal columns for FCFF vs. FCFE, ratings spreads, and accounting reconciliations.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-2">
        <FileSpreadsheet className="h-5 w-5 text-[var(--ink-2)]" strokeWidth={1.6} />
        <div className="space-y-1">
          <div className="h-1.5 w-20 rounded-full bg-[var(--ink)]" />
          <div className="h-1.5 w-14 rounded-full bg-[var(--dim)]" />
        </div>
      </div>
    ),
  },
  {
    title: "Slide Decks & Excerpt Compare",
    body: "Browse cited course slide renders with next/previous stepping and compare retrieved excerpts side-by-side in the right pane.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-2">
        <Columns2 className="h-5 w-5 text-[var(--ink-2)]" strokeWidth={1.6} />
        <span className="rounded-[5px] border border-[var(--line)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
          Slide 18 / 42
        </span>
      </div>
    ),
  },
  {
    title: "Lecture Videos & Chunk Jump",
    body: "Timestamped lecture deep links paired with citation cards whose Inspect button jumps straight to the source chunk without extra requests.",
    visual: (
      <div aria-hidden="true" className="flex h-[56px] items-center gap-2">
        <PlayCircle className="h-5 w-5 text-[var(--blue)]" strokeWidth={1.7} />
        <span className="font-mono text-[11.5px] text-[var(--ink-2)]">14:22 · Session 06</span>
      </div>
    ),
  },
] as const;

export function LandingPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        {/* ── 1. HERO ──────────────────────────────────────────────────── */}
        <section className="pt-12 min-[761px]:pt-[72px] min-[1101px]:pt-[92px]">
          <div className="swiss-wrap">
            {/* 6-item monochrome capability roster */}
            <nav
              aria-label="Core studio capabilities"
              className="mb-10 flex flex-wrap items-center gap-x-7 gap-y-4 lg:mb-12"
            >
              {ROSTER_ITEMS.map(({ label, icon: Icon, href }) => (
                <a
                  key={label}
                  href={href}
                  className="group inline-flex flex-col items-start gap-2 text-[var(--muted)] transition-colors duration-[140ms] hover:text-[var(--ink)]"
                >
                  <Icon className="h-[22px] w-[22px]" strokeWidth={1.6} aria-hidden="true" />
                  <span className="text-[13.5px] font-medium leading-[1.2]">{label}</span>
                </a>
              ))}
            </nav>

            {/* 12-col Hero Head */}
            <div className="grid grid-cols-1 gap-y-7 min-[1101px]:grid-cols-12 min-[1101px]:items-end min-[1101px]:gap-x-5">
              <div className="@container min-w-0 min-[1101px]:col-span-8">
                <h1 className="font-display text-[clamp(3.25rem,15cqi,7.5rem)] font-semibold leading-[0.92] tracking-[-0.041em] text-[var(--ink)]">
                  <span className="block">Master finance,</span>
                  <span className="block">interactively.</span>
                </h1>
              </div>

              <div className="flex flex-col items-start min-[1101px]:col-span-4">
                <p className="max-w-[400px] text-[19px] leading-[1.42] tracking-[-0.014em] text-[var(--ink-2)] min-[761px]:text-[21px]">
                  A grounded RAG course tutor on the left, live financial calculators and cited
                  slides on the right — across every Damodaran syllabus.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link href="/learn" className={swissButtonClass("primary-lg")}>
                    <DiversifiedBarsIcon size={17} />
                    <span>Start learning</span>
                  </Link>
                  <a href="#curriculum" className={swissButtonClass("quiet-lg")}>
                    Browse 13 courses
                  </a>
                </div>

                <div className="mt-4 text-[14px] leading-[1.35]">
                  <p className="text-[var(--ink)]">
                    13 systematic courses · {getTotalUnitCount()} guided units
                  </p>
                  <p className="text-[var(--muted)]">
                    Grounded RAG answers + 10 live A2UI widgets. Local progress saved.
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive 2-Pane Hero App Frame */}
            <HeroStudioPreview />
          </div>
        </section>

        {/* ── 2. INTRODUCING STUDIO ────────────────────────────────────── */}
        <section id="how-it-works" className="scroll-mt-[96px] pt-[var(--section)]">
          <div className="swiss-wrap">
            <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

            <div className="mt-12 grid grid-cols-1 gap-y-8 min-[1101px]:grid-cols-12 min-[1101px]:items-end min-[1101px]:gap-x-5">
              <div className="min-[1101px]:col-span-8">
                <h2 className="font-display text-[clamp(48px,8.5vw,122px)] font-semibold leading-[0.93] tracking-[-0.04em] text-[var(--ink)]">
                  Introducing
                  <br />
                  <span className="inline-flex flex-wrap items-center gap-3 sm:gap-4">
                    <span>Diversified.</span>
                    <StudioDeviceIcon
                      size={58}
                      className="h-[42px] w-[42px] sm:h-[58px] sm:w-[58px]"
                    />
                  </span>
                </h2>
              </div>

              <div className="flex flex-col items-start min-[1101px]:col-span-4">
                <p className="text-[18px] font-semibold leading-[1.35] text-[var(--ink)]">
                  Tutor on the left. Live models on the right.
                </p>
                <p className="mt-3 max-w-[420px] text-[15px] leading-[1.55] text-[var(--muted)]">
                  Reading static PDFs never built valuation intuition. Diversified turns 400+
                  lectures and slide decks into a resizable split studio: ask a question or step
                  through a unit on the left, while calculators, matrices, quizzes, and cited
                  slides render live on the right.
                </p>
                <div className="mt-6">
                  <Link href="/learn/valuation-online" className={swissButtonClass("primary-lg")}>
                    <DiversifiedBarsIcon size={17} />
                    <span>Open Valuation Studio</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 3. PEDAGOGY & GROUNDING GRID (4-col hairline grid) ───────── */}
        <section className="pt-[var(--section)]">
          <div className="swiss-wrap">
            <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

            <div className="mt-10 grid grid-cols-1 gap-y-5 min-[1101px]:grid-cols-12 min-[1101px]:gap-x-5">
              <h2 className="font-display text-[clamp(36px,5vw,60px)] font-semibold leading-[1.02] tracking-[-0.032em] text-[var(--ink)] min-[1101px]:col-span-8">
                Grounded in the syllabus,
                <br />
                built for real fluency.
              </h2>
              <p className="max-w-[560px] text-[18px] leading-[1.5] text-[var(--muted)] min-[1101px]:col-span-4 min-[1101px]:pt-2">
                Hybrid search, neural reranking, and strict source citations keep every tutor reply
                faithful to the course material.
              </p>
            </div>

            <ul className="mt-14 grid grid-cols-1 gap-px bg-[var(--rule)] min-[641px]:grid-cols-2 min-[1101px]:grid-cols-4">
              {PEDAGOGY_CELLS.map((cell) => (
                <li
                  key={cell.title}
                  className="flex flex-col bg-[var(--paper)] px-0 py-7 min-[641px]:px-6 min-[1101px]:first:pl-0 min-[1101px]:last:pr-0"
                >
                  {cell.visual}
                  <h3 className="mt-5 font-display text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)]">
                    {cell.title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-[1.5] text-[var(--muted)]">{cell.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── 4. 10 A2UI WIDGETS SHOWCASE (2×4 hairline grid) ──────────── */}
        <section id="widgets" className="scroll-mt-[96px] pt-[var(--section)]">
          <div className="swiss-wrap">
            <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

            <div className="mt-10 grid grid-cols-1 gap-y-5 min-[1101px]:grid-cols-12 min-[1101px]:gap-x-5">
              <h2 className="font-display text-[clamp(36px,5vw,60px)] font-semibold leading-[1.02] tracking-[-0.032em] text-[var(--ink)] min-[1101px]:col-span-8">
                Every model you need,
                <br />
                rendered on demand.
              </h2>
              <p className="max-w-[560px] text-[18px] leading-[1.5] text-[var(--muted)] min-[1101px]:col-span-4 min-[1101px]:pt-2">
                When an explanation calls for math, sensitivity, slides, or practice, the RAG
                pipeline composes interactive A2UI v1.0 widgets directly into the right pane.
              </p>
            </div>

            <ul className="mt-14 grid grid-cols-1 gap-px bg-[var(--rule)] min-[641px]:grid-cols-2 min-[1101px]:grid-cols-4">
              {WIDGET_CELLS.map((cell) => (
                <li
                  key={cell.title}
                  className="flex flex-col bg-[var(--paper)] px-0 py-7 min-[641px]:px-6"
                >
                  {cell.visual}
                  <h3 className="mt-5 font-display text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)]">
                    {cell.title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-[1.5] text-[var(--muted)]">{cell.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── 5. SYSTEMATIC 3-TRACK CURRICULUM BOARD ───────────────────── */}
        <CurriculumBoard />

        {/* ── 6. HOT-PINK CLOSING BAND (#ed438b) ───────────────────────── */}
        <section
          aria-label="Start learning call to action"
          className="mt-[var(--section)] w-full bg-[var(--pink)] py-24 lg:py-[136px]"
        >
          <div className="swiss-wrap flex flex-col items-start justify-between gap-12 lg:flex-row lg:items-center">
            <div className="max-w-[820px]">
              <h2 className="font-display text-[clamp(46px,7.5vw,110px)] font-semibold leading-[0.95] tracking-[-0.04em]">
                <span className="block text-[#0b0d12]">Stop skimming slides.</span>
                <span className="block text-white">Start modeling finance.</span>
              </h2>

              <div className="mt-8">
                <Link
                  href="/learn"
                  className="group inline-flex h-[54px] items-center gap-2.5 rounded-[8px] bg-[#0b0d12] pl-[22px] pr-[24px] text-[16.5px] font-semibold leading-none text-white transition-colors duration-[140ms] hover:bg-[#22262f] active:bg-black"
                >
                  <DiversifiedBarsIcon size={17} />
                  <span>Enter Lesson Studio</span>
                </Link>
              </div>
            </div>

            <ClosingBrandMark className="hidden lg:block" />
          </div>
        </section>
      </main>

      {/* ── 7. SWISS FOOTER ────────────────────────────────────────────── */}
      <footer className="pb-10 pt-20">
        <div className="swiss-wrap">
          <div className="h-px w-full bg-[var(--rule)]" aria-hidden="true" />

          <div className="mt-12 grid grid-cols-1 gap-10 min-[1101px]:grid-cols-12">
            {/* Brand column */}
            <div className="flex flex-col gap-5 min-[1101px]:col-span-4">
              <DiversifiedLogo compact />
              <p className="max-w-[300px] text-[14px] leading-[1.55] text-[var(--muted)]">
                Systematic corporate finance and valuation education, grounded in Professor Aswath
                Damodaran&apos;s public course archive.
              </p>

              <div className="space-y-2 text-[12px]">
                <div className="flex items-center gap-2 font-mono text-[var(--muted)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--positive)]"
                    aria-hidden="true"
                  />
                  <span>RAG Pipeline</span>
                  <span className="text-[var(--ink)]">Grounded</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[var(--muted)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full border border-[var(--blue)] bg-transparent"
                    aria-hidden="true"
                  />
                  <span>A2UI Engine</span>
                  <span className="text-[var(--ink)]">10 Widgets</span>
                </div>
              </div>
            </div>

            {/* Structured link columns */}
            <div className="grid grid-cols-2 gap-8 min-[641px]:grid-cols-4 min-[1101px]:col-span-8">
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Foundations</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link href="/learn/accounting" className="hover:text-[var(--ink)]">
                      Accounting 101
                    </Link>
                  </li>
                  <li>
                    <Link href="/learn/statistics" className="hover:text-[var(--ink)]">
                      Statistics 101
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/foundations-of-finance"
                      className="hover:text-[var(--ink)]"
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
                      href="/learn/corporate-finance-online"
                      className="hover:text-[var(--ink)]"
                    >
                      Corp Finance Online
                    </Link>
                  </li>
                  <li>
                    <Link href="/learn/corporate-life-cycle" className="hover:text-[var(--ink)]">
                      Corporate Life Cycle
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-finance-mba-2025"
                      className="hover:text-[var(--ink)]"
                    >
                      MBA Spring 2025
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/corporate-finance-exec-2016"
                      className="hover:text-[var(--ink)]"
                    >
                      Executive Seminar
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Valuation</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link href="/learn/valuation-online" className="hover:text-[var(--ink)]">
                      Valuation Online
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/learn/investment-philosophies"
                      className="hover:text-[var(--ink)]"
                    >
                      Investment Philosophies
                    </Link>
                  </li>
                  <li>
                    <Link href="/learn/valuation-mba-2025" className="hover:text-[var(--ink)]">
                      Valuation MBA 2025
                    </Link>
                  </li>
                  <li>
                    <Link href="/learn/standalone-videos" className="hover:text-[var(--ink)]">
                      Standalone Cases
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">Studio</h3>
                <ul className="mt-4 space-y-3 text-[14px] text-[var(--muted)]">
                  <li>
                    <Link href="/learn" className="hover:text-[var(--ink)]">
                      All Courses Studio
                    </Link>
                  </li>
                  <li>
                    <a href="#curriculum" className="hover:text-[var(--ink)]">
                      Curriculum Board
                    </a>
                  </li>
                  <li>
                    <a href="#widgets" className="hover:text-[var(--ink)]">
                      A2UI Widget Catalog
                    </a>
                  </li>
                  <li>
                    <a href="#how-it-works" className="hover:text-[var(--ink)]">
                      Two-Pane Pedagogy
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-6 text-[13px] text-[var(--muted)]">
            <p>Diversified · Interactive Finance &amp; Valuation Tutor</p>
            <p className="font-mono text-[12px]">diversified.study</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
