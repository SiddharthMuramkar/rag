import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, useId } from "react";
import {
  ArrowLeft,
  BookOpen,
  CloudCheck,
  GraduationCap,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LoginCardActions } from "@/components/auth/LoginCardActions";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { isAuthEnforced, isInlineMagicAuthConfigured } from "@/lib/auth/config";

export const metadata: Metadata = {
  title: "Sign in — Diversified",
  description:
    "Sign in to Diversified Lesson Studio with your email and a 6-digit one-time code.",
};

type LoginSearchParams = Promise<{
  returnTo?: string | string[];
  error?: string | string[];
}>;

const ACCOUNT_BENEFITS = [
  {
    icon: GraduationCap,
    title: "7 Sequential Finance Classes (45 Lessons)",
    detail: "From Accounting through The Corporate Life Cycle, structured in order from Damodaran's corpus.",
  },
  {
    icon: Sparkles,
    title: 'Adaptive "I Don\'t Understand" Visual Tutor',
    detail: "Swaps dense models for clear step-by-step visual breakdowns whenever a concept clicks slowly.",
  },
  {
    icon: Layers,
    title: "17 Pure-SVG Live Financial Labs",
    detail: "Interactive WACC & DCF calculators, sensitivity heatmaps, formula ledgers, and cited course slides.",
  },
  {
    icon: CloudCheck,
    title: "Graded Mastery Tests & Cross-Device Cloud Sync",
    detail: "Pass >= 75% to unlock the next lesson, with progress saved securely across every device.",
  },
] as const;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function LoginActionsSkeleton() {
  return (
    <div className="mt-7 flex flex-col gap-3" aria-hidden="true">
      <div className="h-[48px] w-full motion-safe:animate-pulse rounded-full bg-[var(--fill-soft)]" />
      <div className="h-[44px] w-full motion-safe:animate-pulse rounded-full bg-[var(--fill-soft)] opacity-70" />
    </div>
  );
}

async function LoginActionsResolver({ searchParams }: { searchParams: LoginSearchParams }) {
  const params = await searchParams;
  const mode = !isAuthEnforced() || isInlineMagicAuthConfigured() ? "inline" : "redirect";
  return (
    <LoginCardActions
      mode={mode}
      returnTo={firstParam(params.returnTo)}
      error={firstParam(params.error)}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  const headingId = useId();

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="rex-glass-nav flex h-[54px] items-center justify-between border-b border-[var(--rule)] px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Back to Diversified home"
          className="inline-flex items-center rounded-full px-1 py-0.5 transition-opacity duration-[200ms] hover:opacity-85 motion-reduce:transition-none"
        >
          <DiversifiedLogo compact />
        </Link>
        <ThemeToggle />
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 outline-none sm:px-6 sm:py-12"
      >
        <div className="rex-pane grid w-full max-w-[920px] grid-cols-1 border border-[var(--rule)] shadow-[0_22px_56px_-28px_rgba(16,18,15,0.22)] dark:shadow-[0_28px_68px_-24px_rgba(0,0,0,0.68)] lg:grid-cols-[1.08fr_1fr]">
          {/* Left Value Panel */}
          <aside
            aria-label="What your free account unlocks"
            className="scoped-obsidian relative flex flex-col justify-between gap-7 overflow-hidden p-5 sm:p-9 lg:p-10"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full opacity-30 blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(138, 176, 255, 0.55) 0%, rgba(176, 128, 246, 0.35) 52%, transparent 74%)",
              }}
            />

            <div className="relative">
              <DiversifiedLogo orientation="vertical" compact />

              <p className="mt-6 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
                What your free account unlocks
              </p>

              <ul className="mt-5 flex flex-col gap-4">
                {ACCOUNT_BENEFITS.map(({ icon: Icon, title, detail }) => (
                  <li key={title} className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.1] bg-white/[0.05] text-[var(--blue)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold leading-snug text-[var(--ink)]">
                        {title}
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-[1.45] text-[var(--muted)]">
                        {detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative border-t border-[var(--rule)] pt-5">
              <p className="flex items-start gap-2 text-[12.5px] leading-[1.5] text-[var(--ink-2)]">
                <ShieldCheck
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--positive)]"
                  aria-hidden="true"
                />
                <span>
                  Pure Damodaran finance education — zero spam, zero stock tips, zero hallucinated
                  advice.
                </span>
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-[var(--ink-2)] transition-colors duration-150 hover:text-[var(--ink)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to home</span>
                </Link>
                <Link
                  href="/curriculum"
                  className="inline-flex items-center gap-1.5 text-[var(--ink-2)] transition-colors duration-150 hover:text-[var(--ink)]"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Browse syllabus first</span>
                </Link>
              </div>
            </div>
          </aside>

          {/* Right Auth Card */}
          <section
            aria-labelledby={headingId}
            className="flex flex-col justify-center bg-[var(--paper)] p-5 sm:p-9 lg:p-10"
          >
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
              Passwordless sign-in · Email + 6-digit code
            </p>

            <h1
              id={headingId}
              className="mt-2.5 font-display text-[clamp(28px,3.2vw,34px)] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)]"
            >
              Sign in to Lesson Studio
            </h1>

            <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
              Enter your email address and confirm the one-time code to access all 7 interactive
              finance classes, sync Mastery Test unlocks across devices, and study with the grounded
              RAG tutor.
            </p>

            <Suspense fallback={<LoginActionsSkeleton />}>
              <LoginActionsResolver searchParams={searchParams} />
            </Suspense>
          </section>
        </div>
      </main>
    </div>
  );
}
