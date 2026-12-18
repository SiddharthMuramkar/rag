import type { Metadata } from "next";
import { AppHeader } from "@/components/chrome/AppHeader";
import { ProgressDashboard } from "@/components/progress/ProgressDashboard";
import { PROGRESS_COPY } from "@/copy/progress";

export const metadata: Metadata = {
  title: `${PROGRESS_COPY.title} · Diversified`,
  description: PROGRESS_COPY.intro,
  robots: { index: false, follow: false },
};

// Static shell (header + heading); progress loads in the browser through the
// signed BFF, so nothing here reads cookies or request data.
export default function ProgressPage() {
  return (
    <div className="min-h-dvh bg-[var(--pane)] text-[var(--ink)]">
      <AppHeader variant="app" active="progress" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[880px] space-y-8 px-4 pb-24 pt-8 outline-none sm:px-6 sm:pt-12"
      >
        <div className="space-y-2">
          <h1 className="font-display text-[34px] font-semibold tracking-tight text-[var(--ink)]">
            {PROGRESS_COPY.title}
          </h1>
          <p className="text-[17px] text-[var(--ink-2)]">{PROGRESS_COPY.intro}</p>
        </div>
        <ProgressDashboard />
      </main>
    </div>
  );
}
