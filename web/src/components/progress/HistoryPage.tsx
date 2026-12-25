// What someone did before the course was rewritten. Read-only Liquid Glass page shell around HistoryView.

import { HistoryView } from "@/app/history/HistoryView";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import { HISTORY } from "@/copy/history";
import { HISTORY_HREF } from "@/lib/curriculum/courseCatalog";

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
        className="mx-auto w-full max-w-[960px] flex-1 space-y-6 px-4 pb-20 pt-7 outline-none sm:px-6 sm:pt-9"
      >
        <section className="lg-glass-card relative overflow-hidden rounded-[22px] p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-[0.14] blur-3xl"
            style={{
              background:
                "radial-gradient(circle, var(--blue) 0%, var(--fin-cash) 60%, transparent 100%)",
            }}
          />
          <h1 className="relative font-display text-[clamp(1.75rem,3.6vw,2.25rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[var(--ink)]">
            {HISTORY.title}
          </h1>
        </section>

        <HistoryView />
      </main>
    </div>
  );
}
