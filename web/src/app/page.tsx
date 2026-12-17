import Link from "next/link";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { CurriculumOverview } from "@/components/curriculum/CurriculumOverview";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { MasteryLevel } from "@/generated/domain";
import { isOfflineAuthBypassEnabled } from "@/lib/auth/config";

const MASTERY_STAGES: readonly { level: MasteryLevel; summary: string }[] = [
  { level: "unseen", summary: "Not taught yet" },
  { level: "introduced", summary: "Taught and acknowledged in a beat" },
  { level: "working", summary: "Demonstrated inside lesson checks and interactive widgets" },
  { level: "solid", summary: "Certified on the isolated assessment surface with no tutor" },
];

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1120px] items-center justify-between gap-4 px-5">
          <Link href="/" className="inline-flex items-center">
            <DiversifiedLogo compact />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/map"
              className="rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
            >
              Concept Map
            </Link>
            {isOfflineAuthBypassEnabled() ? (
              <>
                <Link
                  href="/dev/retrieval"
                  className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                >
                  /dev/retrieval
                </Link>
                <Link
                  href="/dev/widgets"
                  className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                >
                  /dev/widgets
                </Link>
                <Link
                  href="/dev/traces"
                  className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                >
                  /dev/traces
                </Link>
                <Link
                  href="/dev/items"
                  className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                >
                  /dev/items
                </Link>
              </>
            ) : null}
            <ThemeToggle />
            <AuthNavControl
              variant="header"
              extraMenuItems={[{ id: "history", label: "History", href: "/history" }]}
            />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-12 px-5 py-12 outline-none"
      >
        <section className="max-w-[740px] space-y-4">
          <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[var(--muted)]">
            Zero to operational competence
          </p>
          <h1 className="font-display text-[clamp(30px,4.5vw,48px)] font-semibold leading-[1.08] tracking-[-0.032em]">
            Learn finance from real filings, one self-contained beat at a time.
          </h1>
          <p className="text-[16px] leading-[1.6] text-[var(--ink-2)]">
            Diversified teaches accounting, discounting, risk, and valuation from actual zero
            using interactive models and isolated mastery checks — no timers, no pressure, and
            exact resume wherever you stop.
          </p>
        </section>

        <section aria-labelledby="tracks-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="tracks-heading"
              className="font-display text-[22px] font-semibold tracking-[-0.02em]"
            >
              Seven Damodaran classes
            </h2>
            <span className="font-mono text-[12px] text-[var(--muted)]">
              Linear progression · 163 sessions · 136 tests
            </span>
          </div>

          <CurriculumOverview />
        </section>

        <section aria-labelledby="mastery-heading" className="space-y-3 border-t border-[var(--rule)] pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2
              id="mastery-heading"
              className="font-display text-[18px] font-semibold tracking-[-0.015em]"
            >
              Evidence-backed mastery
            </h2>
            <Link
              href="/map"
              className="font-mono text-[12px] text-[var(--blue)] hover:underline"
            >
              Open Concept Map &amp; mastery ledger →
            </Link>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MASTERY_STAGES.map((stage) => (
              <div
                key={stage.level}
                className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-4 py-3"
              >
                <dt className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--ink)]">
                  {stage.level}
                </dt>
                <dd className="mt-1 text-[13px] leading-[1.5] text-[var(--ink-2)]">
                  {stage.summary}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
