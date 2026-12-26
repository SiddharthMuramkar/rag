// What someone did before the course was rewritten. Read-only Liquid Glass page shell around HistoryView.

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { HistoryView } from "@/app/history/HistoryView";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { HISTORY } from "@/copy/history";
import { HISTORY_HREF, PROGRESS_HREF } from "@/lib/curriculum/courseCatalog";

export function HistoryPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <LearnerHeader
        current="history"
        returnTo={HISTORY_HREF}
        className="learner-head"
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 space-y-4 px-4 pb-14 pt-6 outline-none sm:px-6 sm:pt-8"
      >
        <Link
          href={PROGRESS_HREF}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-2)] no-underline hover:text-[var(--ink)]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>Progress</span>
        </Link>

        <section className="lg-glass-card relative overflow-hidden rounded-[18px] px-4 py-5 sm:px-5 sm:py-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-32 w-32 rounded-full opacity-[0.1] blur-3xl"
            style={{
              background:
                "radial-gradient(circle, var(--blue) 0%, var(--fin-cash) 60%, transparent 100%)",
            }}
          />
          <h1 className="relative font-display text-[clamp(1.4rem,2.6vw,1.75rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)]">
            {HISTORY.title}
          </h1>
        </section>

        <HistoryView />
      </main>
    </div>
  );
}
